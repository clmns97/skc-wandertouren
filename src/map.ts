import {
  addProtocol,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  ScaleControl,
  setWorkerUrl,
  type GeoJSONSource,
  type IControl,
} from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import mlcontour from 'maplibre-contour';
import type { FeatureCollection } from 'geojson';
import { el, icon } from './dom';
import { formatNumber } from './format';
import type { LngLat } from './geo';
import type { Route } from './gpx';
import { HUT, PLACE_TYPES, PLACES, positionOf, type Place, type PlaceType } from './places';
import { slopeRuns } from './slope';

setWorkerUrl(workerUrl);

// Both services are free and need no API key
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const TERRAIN_URL = 'https://tiles.mapterhorn.com/tilejson.json';
const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';

const ARROW_COLOR = '#1d2b3d';
// Too many tours for a colour each: all look the same until one is pointed at
const ROUTE_COLOR = '#1f5fbf';
const HOVER_COLOR = '#d9480f';
const PITCH_3D = 60;
const MIN_PLACES_ZOOM = 11.5;
const NOTHING: FeatureCollection = { type: 'FeatureCollection', features: [] };

const GERMAN_CONTROLS = {
  'AttributionControl.ToggleAttribution': 'Quellenangaben ein- oder ausblenden',
  'Map.Title': 'Karte',
  'Marker.Title': 'Position auf der Route',
  'Popup.Close': 'Schließen',
  'NavigationControl.ResetBearing': 'Ziehen zum Drehen, Klicken zum Einnorden',
  'NavigationControl.ZoomIn': 'Vergrößern',
  'NavigationControl.ZoomOut': 'Verkleinern',
};

export interface RouteMap {
  showOverview(routes: Route[], options: { fit: boolean }): void;
  showRoute(route: Route): void;
  /** Highlights one of the routes in the overview. */
  highlightRoute(route: Route | null): void;
  /** Marks a position on the route, or clears the mark. */
  highlightPosition(lngLat: LngLat | null): void;
  /** Colours the shown route by steepness. */
  setSlopeVisible(visible: boolean): void;
}

function buttonControl(...buttons: HTMLButtonElement[]): IControl {
  const group = el('div', { className: 'maplibregl-ctrl maplibregl-ctrl-group' }, ...buttons);
  return { onAdd: () => group, onRemove: () => group.remove() };
}

function placeMarker(place: Place): Marker {
  const label = `${PLACE_TYPES[place.typ]}: ${place.name}`;
  const element = el('button', { type: 'button', className: `place ${place.typ}`, title: label }, icon(place.typ));
  element.setAttribute('aria-label', label);

  const details = [PLACE_TYPES[place.typ], place.hoehe && `${formatNumber(place.hoehe)} m`].filter(Boolean).join(' · ');
  const content = el(
    'div',
    {},
    el('strong', {}, place.name),
    el('p', { className: 'muted' }, details),
    place.beschreibung && el('p', {}, place.beschreibung),
    place.link && el('a', { href: place.link, target: '_blank', rel: 'noopener' }, 'Zur Website'),
  );
  return new Marker({ element, anchor: 'bottom' })
    .setLngLat(positionOf(place))
    .setPopup(new Popup({ offset: 28 }).setDOMContent(content));
}

/** Buttons that show or hide groups of places. The club's hut is always visible. */
function addPlaces(map: MapLibreMap): Marker[] {
  const hut = placeMarker(HUT).addTo(map);
  const all = [hut];
  const groups: { label: string; types: PlaceType[]; visible: boolean }[] = [
    // Off at first, because the map already labels summits, passes and lakes
    { label: 'Gipfel & Seen', types: ['gipfel', 'pass', 'aussicht', 'see', 'wasserfall'], visible: false },
    { label: 'Einkehr', types: ['einkehr', 'huette'], visible: true },
    { label: 'Parken', types: ['parkplatz'], visible: false },
  ];
  const buttons = groups.map(({ label, types, visible }) => {
    const markers = PLACES.filter(({ typ }) => types.includes(typ)).map(placeMarker);
    all.push(...markers);
    const button = el('button', { type: 'button', className: 'place-toggle' }, icon(types[0]!), label);
    const show = (on: boolean) => {
      button.setAttribute('aria-pressed', String(on));
      for (const marker of markers) on ? marker.addTo(map) : marker.remove();
    };
    button.addEventListener('click', () => show(button.getAttribute('aria-pressed') !== 'true'));
    show(visible);
    return button;
  });
  const group = el('div', { className: 'maplibregl-ctrl place-toggles' }, ...buttons);
  map.addControl({ onAdd: () => group, onRemove: () => group.remove() }, 'top-left');

  // From far away the places would only cover the tours
  const updateZoom = () => map.getContainer().classList.toggle('far', map.getZoom() < MIN_PLACES_ZOOM);
  map.on('zoom', updateZoom);
  updateZoom();
  return all;
}

function terrainButton(map: MapLibreMap): HTMLButtonElement {
  const button = el('button', { type: 'button', className: 'text-button', title: '3D-Gelände ein- oder ausschalten' }, '3D');
  button.setAttribute('aria-pressed', 'false');
  button.addEventListener('click', () => {
    const enable = !map.getTerrain();
    map.setTerrain(enable ? { source: 'terrain' } : null);
    map.easeTo(enable ? { pitch: PITCH_3D } : { pitch: 0, bearing: 0 });
    button.setAttribute('aria-pressed', String(enable));
  });
  return button;
}

/**
 * The base style prefers English names. Use German ones for countries, states and
 * cities, and local ones for everything else, because those are on the signs.
 */
function localizeLabels(map: MapLibreMap) {
  for (const layer of map.getStyle().layers) {
    if (layer.type !== 'symbol') continue;
    const textField = JSON.stringify(layer.layout?.['text-field'] ?? '');
    if (!textField.includes('["get","name_en"]')) continue;

    const local = JSON.parse(textField.replaceAll('["get","name_en"]', '["get","name"]'));
    const useGerman = /^label_(country|state|city)/.test(layer.id);
    map.setLayoutProperty(layer.id, 'text-field', useGerman ? ['coalesce', ['get', 'name:de'], local] : local);
  }
}

/** Turns the general-purpose base style into a hiking map. */
function addHikingLayers(map: MapLibreMap) {
  const elevationTiles = { type: 'raster-dem', url: TERRAIN_URL, encoding: 'terrarium', tileSize: 512 } as const;
  // MapLibre recommends separate sources for terrain and hillshade
  map.addSource('terrain', elevationTiles);
  map.addSource('hillshade', elevationTiles);

  // Contour lines are calculated in the browser from the same elevation tiles
  const contours = new mlcontour.DemSource({ url: TERRAIN_TILES, encoding: 'terrarium', maxzoom: 12, worker: true });
  contours.setupMaplibre({ addProtocol });
  map.addSource('contours', {
    type: 'vector',
    tiles: [
      contours.contourProtocolUrl({
        // Zoom level: [minor lines, major lines] in metres
        thresholds: { 11: [100, 500], 13: [50, 250], 14: [20, 100] },
        elevationKey: 'ele',
        levelKey: 'level',
        contourLayer: 'contours',
      }),
    ],
    maxzoom: 15,
  });

  // Below water, roads and labels
  const beforeId = map.getLayer('waterway_tunnel') ? 'waterway_tunnel' : undefined;
  map.addLayer(
    {
      id: 'hillshade',
      type: 'hillshade',
      source: 'hillshade',
      paint: { 'hillshade-exaggeration': 0.3, 'hillshade-shadow-color': '#4a4238' },
    },
    beforeId,
  );
  map.addLayer(
    {
      id: 'contour-lines',
      type: 'line',
      source: 'contours',
      'source-layer': 'contours',
      minzoom: 11,
      paint: {
        'line-color': '#8a6a45',
        'line-opacity': 0.45,
        'line-width': ['case', ['>', ['get', 'level'], 0], 1, 0.5],
      },
    },
    beforeId,
  );
  map.addLayer({
    id: 'contour-labels',
    type: 'symbol',
    source: 'contours',
    'source-layer': 'contours',
    minzoom: 13,
    filter: ['>', ['get', 'level'], 0],
    layout: {
      'symbol-placement': 'line',
      'text-field': ['to-string', ['get', 'ele']],
      'text-font': ['Noto Sans Regular'],
      'text-size': 10,
    },
    paint: { 'text-color': '#7a5a38', 'text-halo-color': '#fff', 'text-halo-width': 1 },
  });

  if (!map.getSource('openmaptiles')) return;

  // The base style shows paths only when zoomed in far, although its tiles contain them earlier
  if (map.getLayer('road_path_pedestrian')) map.setLayoutProperty('road_path_pedestrian', 'visibility', 'none');
  map.addLayer(
    {
      id: 'hiking-paths',
      type: 'line',
      source: 'openmaptiles',
      'source-layer': 'transportation',
      minzoom: 12,
      filter: ['match', ['get', 'class'], ['path', 'track'], true, false],
      paint: {
        'line-color': ['match', ['get', 'class'], 'track', '#8f7a5c', '#9b4a2f'],
        'line-width': ['interpolate', ['linear'], ['zoom'], 12, 0.7, 14, 1.2, 17, 2.5],
        'line-dasharray': [3, 1.5],
      },
    },
    map.getLayer('road_motorway_link') ? 'road_motorway_link' : undefined,
  );
  // Summits are missing as well
  map.addLayer({
    id: 'peaks',
    type: 'symbol',
    source: 'openmaptiles',
    'source-layer': 'mountain_peak',
    minzoom: 10,
    layout: {
      'text-field': [
        'concat',
        '▲\n',
        ['coalesce', ['get', 'name'], ''],
        ['case', ['has', 'ele'], ['concat', '\n', ['to-string', ['get', 'ele']], ' m'], ''],
      ],
      'text-font': ['Noto Sans Regular'],
      'text-size': 11,
      // The triangle sits on the summit, right below the marker of a place
      'text-anchor': 'top',
      'text-offset': [0, -0.4],
      'symbol-sort-key': ['get', 'rank'],
    },
    paint: { 'text-color': '#4c3a26', 'text-halo-color': '#fff', 'text-halo-width': 1.2 },
  });
}

/** A white disc with a dark chevron, pointing right. */
function arrowImage(): ImageData {
  const size = 32;
  const context = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d')!;
  context.fillStyle = '#fff';
  context.beginPath();
  context.arc(size / 2, size / 2, size / 2 - 1, 0, 2 * Math.PI);
  context.fill();
  context.strokeStyle = ARROW_COLOR;
  context.lineWidth = 4;
  context.lineCap = context.lineJoin = 'round';
  context.stroke(new Path2D('M13 9l7 7-7 7'));
  return context.getImageData(0, 0, size, size);
}

function addRouteLayers(map: MapLibreMap) {
  // Routes lie below all labels, so that names stay readable
  const beforeId = map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id;
  map.addSource('routes', { type: 'geojson', data: NOTHING });
  map.addSource('slope', { type: 'geojson', data: NOTHING });
  const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
  const line = (id: string, color: string, width: number) =>
    map.addLayer(
      { id, type: 'line', source: 'routes', layout, paint: { 'line-color': color, 'line-width': width } },
      beforeId,
    );

  line('route-casing', '#fff', 8);
  line('route-line', ROUTE_COLOR, 4.5);
  line('hover-casing', '#fff', 10);
  line('hover-line', HOVER_COLOR, 6);
  map.addLayer(
    {
      id: 'slope-line',
      type: 'line',
      source: 'slope',
      layout: { ...layout, visibility: 'none' },
      paint: { 'line-color': ['get', 'color'], 'line-width': 5 },
    },
    beforeId,
  );
  map.addImage('route-arrow', arrowImage(), { pixelRatio: 2 });
  map.addLayer({
    id: 'route-arrows',
    type: 'symbol',
    source: 'routes',
    layout: {
      'symbol-placement': 'line',
      'symbol-spacing': 140,
      'icon-image': 'route-arrow',
      'icon-allow-overlap': true,
      'icon-ignore-placement': true,
      visibility: 'none',
    },
  });
  // Thin lines are hard to hit, so an invisible wide one takes the pointer
  map.addLayer({
    id: 'route-hit',
    type: 'line',
    source: 'routes',
    layout,
    paint: { 'line-color': '#000', 'line-opacity': 0, 'line-width': 20 },
  });
}

function toFeatures(routes: Route[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: routes.map((route) => ({
      type: 'Feature',
      geometry: { type: 'MultiLineString', coordinates: route.lines },
      properties: { routeId: route.id },
    })),
  };
}

function toSlopeFeatures(route: Route): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: slopeRuns(route.profile).map(({ color, points }) => ({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates: points.map((p) => p.lngLat) },
      properties: { color },
    })),
  };
}

function boundsOf(routes: Route[]): LngLatBounds {
  const bounds = new LngLatBounds();
  for (const point of routes.flatMap((route) => route.lines.flat())) bounds.extend([point[0]!, point[1]!]);
  return bounds;
}

export function createMap(
  container: HTMLElement,
  onHover: (id: string | null) => void,
  onSelect: (id: string) => void,
): RouteMap {
  const map = new MapLibreMap({
    container,
    style: STYLE_URL,
    center: [7.04, 47.98],
    zoom: 9,
    maxPitch: 75,
    locale: GERMAN_CONTROLS,
  });

  let ready = false;
  let shown: Route[] = [];
  let detail: Route | null = null;
  let slopeVisible = false;
  let hovered: string | null = null;
  let placeMarkers: Marker[] = [];

  const pin = (letter: string) =>
    new Marker({ element: el('div', { className: `pin pin-${letter.toLowerCase()}` }, letter) });
  const startPin = pin('A');
  const endPin = pin('B');
  const position = new Marker({ element: el('div', { className: 'position-marker' }) });

  const fit = () => {
    if (!ready || shown.length === 0) return;
    // The profile below the map may just have appeared
    map.resize();
    map.fitBounds(boundsOf(shown), {
      padding: { top: 90, right: 70, bottom: 70, left: 50 },
      maxZoom: 15,
      // Not the current pitch, which may be halfway through switching 3D on or off
      pitch: map.getTerrain() ? PITCH_3D : 0,
      bearing: map.getTerrain() ? map.getBearing() : 0,
    });
  };

  const draw = () => {
    if (!ready) return;
    for (const marker of placeMarkers) marker.getPopup()?.remove();
    map.getSource<GeoJSONSource>('routes')?.setData(toFeatures(shown));
    map.getSource<GeoJSONSource>('slope')?.setData(detail ? toSlopeFeatures(detail) : NOTHING);
    map.setLayoutProperty('route-arrows', 'visibility', detail ? 'visible' : 'none');
    map.setLayoutProperty('slope-line', 'visibility', detail && slopeVisible ? 'visible' : 'none');
  };

  const setHovered = (id: string | null) => {
    hovered = id;
    if (!ready) return;
    map.setPaintProperty('route-line', 'line-width', detail ? 4.5 : 3);
    map.setPaintProperty('route-casing', 'line-width', detail ? 8 : 5);
    for (const layer of ['hover-casing', 'hover-line']) {
      map.setFilter(layer, ['==', ['get', 'routeId'], id ?? '']);
    }
    // The other tours step back
    for (const layer of ['route-casing', 'route-line']) {
      map.setPaintProperty(layer, 'line-opacity', id ? 0.35 : 1);
    }
  };

  map.once('style.load', () => {
    localizeLabels(map);
    addHikingLayers(map);
    addRouteLayers(map);
    placeMarkers = addPlaces(map);
    ready = true;
    setHovered(hovered);

    const fitButton = el('button', { type: 'button', title: 'Ganze Tour zeigen' }, icon('fit'));
    fitButton.setAttribute('aria-label', 'Ganze Tour zeigen');
    fitButton.addEventListener('click', fit);
    map.addControl(buttonControl(fitButton, terrainButton(map)), 'top-right');
    map.addControl(new NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new ScaleControl());

    draw();
    fit();
  });

  map.on('mousemove', 'route-hit', ({ features }) => {
    const id = features?.[0]?.properties.routeId ?? null;
    if (detail || id === hovered) return;
    map.getCanvas().style.cursor = 'pointer';
    setHovered(id);
    onHover(id);
  });
  map.on('mouseleave', 'route-hit', () => {
    map.getCanvas().style.cursor = '';
    if (detail) return;
    setHovered(null);
    onHover(null);
  });
  map.on('click', 'route-hit', ({ features }) => {
    const id = features?.[0]?.properties.routeId;
    if (!detail && id) onSelect(id);
  });

  map.on('error', ({ error }) => {
    console.error('Map error:', error);
    // Single missing tiles are harmless, a missing style leaves the map blank
    if (!ready && !container.querySelector('.map-error')) {
      container.append(el('p', { className: 'map-error' }, 'Die Karte konnte nicht geladen werden.'));
    }
  });

  return {
    showOverview(routes, options) {
      shown = routes;
      detail = null;
      startPin.remove();
      endPin.remove();
      setHovered(null);
      draw();
      if (options.fit) fit();
    },
    showRoute(route) {
      shown = [route];
      detail = route;
      map.getCanvas().style.cursor = '';
      setHovered(null);
      if (route.isLoop) endPin.remove();
      else endPin.setLngLat(route.end).addTo(map);
      // The hut has its own marker
      if (route.category === 'ab-der-huette') startPin.remove();
      else startPin.setLngLat(route.start).addTo(map);
      draw();
      fit();
    },
    highlightRoute: (route) => setHovered(route?.id ?? null),
    highlightPosition(lngLat) {
      if (lngLat) position.setLngLat(lngLat).addTo(map);
      else position.remove();
    },
    setSlopeVisible(visible) {
      slopeVisible = visible;
      draw();
    },
  };
}
