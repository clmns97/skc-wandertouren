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
  type ExpressionSpecification,
  type IControl,
  type LineLayerSpecification,
  type MapLayerMouseEvent,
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
import trailsUrl from '../data/wanderwege.json?url';
import { markSvg, parseMark } from './marks';
import type { ColorRun } from './slope';

setWorkerUrl(workerUrl);

// Both services are free and need no API key
const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';
const TERRAIN_URL = 'https://tiles.mapterhorn.com/tilejson.json';
const TERRAIN_TILES = 'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp';

const ARROW_COLOR = '#1d2b3d';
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
  /** Shows a route, and its variants dashed. */
  showRoute(route: Route, variants: Route[]): void;
  /** Highlights some of the routes in the overview. */
  highlightRoutes(routes: Route[]): void;
  /** Marks a position on the route, or clears the mark. */
  highlightPosition(lngLat: LngLat | null): void;
  /** Colours the shown route by steepness. */
  /** Draws coloured stretches over the route. None leave it in its own colour. */
  colorRoute(runs: ColorRun[]): void;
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
function addPlaces(map: MapLibreMap, ...otherToggles: HTMLElement[]): Marker[] {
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
  const group = el('div', { className: 'maplibregl-ctrl place-toggles' }, ...buttons, ...otherToggles);
  map.addControl({ onAdd: () => group, onRemove: () => group.remove() }, 'top-left');

  // From far away the places would only cover the tours
  const updateZoom = () => map.getContainer().classList.toggle('far', map.getZoom() < MIN_PLACES_ZOOM);
  map.on('zoom', updateZoom);
  updateZoom();
  return all;
}

/** Shows all marked trails with their signs. They are loaded only when someone wants to see them. */
function trailsButton(map: MapLibreMap): HTMLButtonElement {
  const button = el(
    'button',
    { type: 'button', className: 'place-toggle', title: 'Markierte Wanderwege mit ihren Wegzeichen' },
    icon('schild'),
    'Wanderwege',
  );
  button.setAttribute('aria-pressed', 'false');
  let loading: Promise<void> | undefined;
  button.addEventListener('click', async () => {
    const visible = button.getAttribute('aria-pressed') !== 'true';
    button.setAttribute('aria-pressed', String(visible));
    try {
      await (loading ??= addTrails(map));
    } catch (error) {
      console.error('Could not load trails:', error);
      loading = undefined;
      button.setAttribute('aria-pressed', 'false');
      return;
    }
    // It may have been pressed again while loading
    const visibility = button.getAttribute('aria-pressed') === 'true' ? 'visible' : 'none';
    for (const layer of TRAIL_LAYERS) map.setLayoutProperty(layer, 'visibility', visibility);
  });
  return button;
}

const TRAIL_LAYERS = ['trail-casing', 'trail-line', 'trail-signs'];

async function addTrails(map: MapLibreMap) {
  const response = await fetch(trailsUrl);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const trails: FeatureCollection = await response.json();
  // Trails with several marks show all of them, but the line has the colour of the first
  const combinations = new Set(trails.features.map(({ properties }) => String(properties!.marks)));
  await Promise.all(
    [...combinations].map(async (marks) => {
      const image = new Image();
      image.src = `data:image/svg+xml,${encodeURIComponent(markSvg(marks.split(' '), 40))}`;
      await image.decode();
      map.addImage(`marks ${marks}`, image, { pixelRatio: 2 });
    }),
  );
  for (const { properties } of trails.features) {
    properties!.color = parseMark(properties!.marks.split(' ')[0])?.color;
  }

  map.addSource('trails', { type: 'geojson', data: trails });
  // Below the tours
  const line = (id: string, paint: LineLayerSpecification['paint']) =>
    map.addLayer(
      { id, type: 'line', source: 'trails', minzoom: 10, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint },
      'variant-casing',
    );
  // Faint from far away, where they would hide the tours
  const byZoom = (far: number, near: number): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 11.5, far, 13, near];
  line('trail-casing', { 'line-color': '#fff', 'line-width': 3.5, 'line-opacity': byZoom(0, 0.7) });
  line('trail-line', { 'line-color': ['get', 'color'], 'line-width': byZoom(1, 1.75), 'line-opacity': byZoom(0.45, 1) });
  map.addLayer(
    {
      id: 'trail-signs',
      type: 'symbol',
      source: 'trails',
      minzoom: 12,
      layout: {
        'symbol-placement': 'line',
        'symbol-spacing': 160,
        'icon-image': ['concat', 'marks ', ['get', 'marks']],
        // Upright, like on the trees
        'icon-rotation-alignment': 'viewport',
        'icon-padding': 6,
      },
    },
    'route-arrows',
  );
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
  map.addSource('color-runs', { type: 'geojson', data: NOTHING });
  map.addSource('variants', { type: 'geojson', data: NOTHING });
  const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
  const color: ExpressionSpecification = ['get', 'color'];
  const line = (id: string, color: string | ExpressionSpecification, width: number) =>
    map.addLayer(
      { id, type: 'line', source: 'routes', layout, paint: { 'line-color': color, 'line-width': width } },
      beforeId,
    );

  // Variants lie below the route, so they show only where they leave it
  const variantLine = (id: string, paint: LineLayerSpecification['paint']) =>
    map.addLayer({ id, type: 'line', source: 'variants', layout, paint }, beforeId);
  variantLine('variant-casing', { 'line-color': '#fff', 'line-width': 5, 'line-opacity': 0.8 });
  variantLine('variant-line', { 'line-color': color, 'line-width': 2.5, 'line-dasharray': [1.5, 2] });
  variantLine('variant-hit', { 'line-color': '#000', 'line-opacity': 0, 'line-width': 20 });

  line('route-casing', '#fff', 8);
  line('route-line', color, 4.5);
  line('hover-casing', '#fff', 10);
  line('hover-line', color, 6);
  map.addLayer(
    {
      id: 'color-runs',
      type: 'line',
      source: 'color-runs',
      layout,
      paint: { 'line-color': color, 'line-width': 5 },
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
      properties: { routeId: route.id, color: route.color },
    })),
  };
}

function toRunFeatures(runs: ColorRun[]): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: runs.map(({ color, points }) => ({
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
  let otherVariants: Route[] = [];
  let colorRuns: ColorRun[] = [];
  let hovered: string[] = [];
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
    // With all variants, so that the map stays in place when switching between them
    map.fitBounds(boundsOf([...shown, ...otherVariants]), {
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
    map.getSource<GeoJSONSource>('variants')?.setData(toFeatures(otherVariants));
    map.getSource<GeoJSONSource>('color-runs')?.setData(toRunFeatures(colorRuns));
    map.setLayoutProperty('route-arrows', 'visibility', detail ? 'visible' : 'none');
  };

  const setHovered = (ids: string[]) => {
    hovered = ids;
    if (!ready) return;
    map.setPaintProperty('route-line', 'line-width', detail ? 4.5 : 3);
    map.setPaintProperty('route-casing', 'line-width', detail ? 8 : 5);
    for (const layer of ['hover-casing', 'hover-line']) {
      map.setFilter(layer, ['in', ['get', 'routeId'], ['literal', ids]]);
    }
    // The other tours step back
    for (const layer of ['route-casing', 'route-line']) {
      map.setPaintProperty(layer, 'line-opacity', ids.length > 0 ? 0.3 : 1);
    }
  };

  map.once('style.load', () => {
    localizeLabels(map);
    addHikingLayers(map);
    addRouteLayers(map);
    placeMarkers = addPlaces(map, trailsButton(map));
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
    if (detail || !id || (hovered.length === 1 && hovered[0] === id)) return;
    map.getCanvas().style.cursor = 'pointer';
    setHovered([id]);
    onHover(id);
  });
  map.on('mouseleave', 'route-hit', () => {
    map.getCanvas().style.cursor = '';
    if (detail) return;
    setHovered([]);
    onHover(null);
  });
  map.on('click', 'route-hit', ({ features }) => {
    const id = features?.[0]?.properties.routeId;
    if (!detail && id) onSelect(id);
  });

  const variantAt = ({ point, features }: MapLayerMouseEvent): string | undefined => {
    const onRoute = map.queryRenderedFeatures(point, { layers: ['route-line'] }).length > 0;
    return onRoute ? undefined : features?.[0]?.properties.routeId;
  };
  map.on('mousemove', 'variant-hit', (event) => {
    map.getCanvas().style.cursor = variantAt(event) ? 'pointer' : '';
  });
  map.on('mouseleave', 'variant-hit', () => {
    map.getCanvas().style.cursor = '';
  });
  map.on('click', 'variant-hit', (event) => {
    const id = variantAt(event);
    if (id) onSelect(id);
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
      otherVariants = [];
      startPin.remove();
      endPin.remove();
      setHovered([]);
      draw();
      if (options.fit) fit();
    },
    showRoute(route, variants) {
      shown = [route];
      otherVariants = variants.filter((variant) => variant !== route);
      detail = route;
      map.getCanvas().style.cursor = '';
      setHovered([]);
      // The hut has its own marker
      if (route.isLoop || route.endsAtHut) endPin.remove();
      else endPin.setLngLat(route.end).addTo(map);
      if (route.category === 'ab-der-huette') startPin.remove();
      else startPin.setLngLat(route.start).addTo(map);
      draw();
      fit();
    },
    highlightRoutes: (routes) => setHovered(routes.map((route) => route.id)),
    highlightPosition(lngLat) {
      if (lngLat) position.setLngLat(lngLat).addTo(map);
      else position.remove();
    },
    colorRoute(runs) {
      colorRuns = runs;
      if (ready) map.getSource<GeoJSONSource>('color-runs')?.setData(toRunFeatures(runs));
    },
  };
}

/** The hiking map without labels and controls, for the images made by scripts/previews.ts. */
export async function createPreviewMap(container: HTMLElement): Promise<MapLibreMap> {
  const map = new MapLibreMap({
    container,
    style: STYLE_URL,
    interactive: false,
    attributionControl: false,
    fadeDuration: 0,
    canvasContextAttributes: { preserveDrawingBuffer: true },
  });
  await map.once('style.load');
  addHikingLayers(map);
  for (const layer of map.getStyle().layers) {
    if (layer.type === 'symbol') map.setLayoutProperty(layer.id, 'visibility', 'none');
  }
  return map;
}
