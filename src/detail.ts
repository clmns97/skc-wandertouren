import { el, icon } from './dom';
import { formatDecimal, formatDuration, formatNumber } from './format';
import type { Route } from './gpx';
import { markSvg, parseMark } from './marks';
import { HUT, parkingNear, PLACE_TYPES, type Place, type PlaceType, type Stop } from './places';
import { difficultyBadge, stat, subtitle, tourHref, walkingStat } from './overview';
import { markSectionsOf, type MarkSection } from './trails';
import { wayTypeSection } from './ways';

function shareButton(): HTMLElement {
  const label = el('span', {}, 'Link kopieren');
  label.setAttribute('aria-live', 'polite');
  const button = el('button', { type: 'button', className: 'button' }, icon('link'), label);
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.href);
      label.textContent = 'Link kopiert';
    } catch {
      label.textContent = 'Kopieren nicht möglich';
    }
    setTimeout(() => (label.textContent = 'Link kopieren'), 2000);
  });
  return button;
}

function directions(place: Place): HTMLElement {
  const href = `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lon}`;
  return el('p', { className: 'muted' }, `${place.name} · `, el('a', { href, target: '_blank', rel: 'noopener' }, 'Anfahrt planen'));
}

function waypoint(marker: HTMLElement, title: string, km: number, ...notes: (Node | string | undefined)[]): HTMLElement {
  return el(
    'li',
    {},
    marker,
    el('div', {}, el('strong', {}, title), ...notes),
    el('span', { className: 'muted' }, `${formatDecimal(km)} km`),
  );
}

const pin = (letter: 'A' | 'B') => el('span', { className: `pin pin-${letter.toLowerCase()}` }, letter);

const placeIcon = (type: PlaceType) => el('span', { className: `stop ${type}` }, icon(type));

function stopWaypoint({ place, km }: Stop): HTMLElement {
  const details = [PLACE_TYPES[place.typ], place.hoehe && `${formatNumber(place.hoehe)} m`].filter(Boolean).join(' · ');
  return waypoint(placeIcon(place.typ), place.name, km, el('p', { className: 'muted' }, details));
}

/** Tells which mark to follow from this kilometre on. */
function markWaypoint([symbol, end, name]: MarkSection, start: number): HTMLElement {
  const mark = symbol ? parseMark(symbol) : undefined;
  const sign = el('span', { className: 'mark' });
  if (symbol && mark) sign.innerHTML = markSvg([symbol]);
  const length = `${formatDecimal(end - start)} km`;
  const row = waypoint(
    sign,
    mark?.label ?? 'Kein Wegzeichen bekannt',
    start,
    el('p', { className: 'muted' }, mark ? [name, `${length} folgen`].filter(Boolean).join(' · ') : length),
  );
  row.className = 'mark-row';
  return row;
}

/** Places and marks along the tour, in order. */
function alongTheWay(route: Route): HTMLElement[] {
  const marks = markSectionsOf(route.id).map((section, i, all) => {
    const km = all[i - 1]?.[1] ?? 0;
    return { km, row: markWaypoint(section, km) };
  });
  const stops = route.stops.map((stop) => ({ km: stop.km, row: stopWaypoint(stop) }));
  return [...marks, ...stops].sort((a, b) => a.km - b.km).map(({ row }) => row);
}

/** The tour from start to end, with the places it passes and the marks to follow. */
function course(route: Route): HTMLElement {
  const fromHut = route.category === 'ab-der-huette';
  const startParking = fromHut ? undefined : parkingNear(route.start);
  const endParking = route.isLoop || route.endsAtHut ? undefined : parkingNear(route.end);
  // The same marker as on the map
  const startMarker = () => (fromHut ? placeIcon(HUT.typ) : pin('A'));
  return el(
    'ol',
    { className: 'waypoints' },
    waypoint(startMarker(), fromHut ? HUT.name : 'Startpunkt', 0, startParking && directions(startParking)),
    ...alongTheWay(route),
    route.isLoop
      ? waypoint(startMarker(), `Zurück ${fromHut ? 'an der Hütte' : 'am Start'}`, route.length)
      : waypoint(
          route.endsAtHut ? placeIcon(HUT.typ) : pin('B'),
          route.endsAtHut ? HUT.name : 'Zielpunkt',
          route.length,
          el('p', { className: 'muted' }, 'Rückfahrt nötig'),
          endParking && directions(endParking),
        ),
  );
}

/** Links to the variants of a tour, to compare and switch between them. */
function variantSwitch(route: Route, variants: Route[]): HTMLElement {
  const links = variants.map((variant) => {
    const link = el(
      'a',
      { href: tourHref(variant) },
      el('strong', {}, variant.variant ?? variant.name),
      el('span', {}, `${formatDecimal(variant.length)} km · ${formatNumber(variant.elevationGain)} m ↑`),
    );
    if (variant === route) link.ariaCurrent = 'page';
    return link;
  });
  return el('nav', { className: 'variants', ariaLabel: 'Varianten' }, ...links);
}

/** `backHref` leads to the overview with the category the visitor came from. */
export function renderDetail(route: Route, variants: Route[], backHref: string): HTMLElement {
  const facts: [string, string][] = [];
  facts.push([route.timeEstimated ? 'Gehzeit (geschätzt)' : 'Gehzeit', formatDuration(route.walkingMinutes)]);
  if (route.totalMinutes) facts.push(['Mit Pausen', formatDuration(route.totalMinutes)]);
  if (route.maxElevation !== null) facts.push(['Höchster Punkt', `${formatNumber(route.maxElevation)} m`]);
  if (route.minElevation !== null) facts.push(['Tiefster Punkt', `${formatNumber(route.minElevation)} m`]);

  return el(
    'div',
    {},
    el('a', { className: 'back', href: backHref }, icon('back'), 'Alle Touren'),
    el('p', { className: 'muted' }, subtitle(route)),
    el('h1', {}, route.name, difficultyBadge(route)),
    variants.length > 1 && variantSwitch(route, variants),
    el(
      'p',
      { className: 'stats' },
      walkingStat(route),
      stat('distance', 'Länge', `${formatNumber(route.length)} km`),
      !route.timeEstimated &&
        stat('speed', 'Tempo ohne Pausen', `${formatDecimal(route.length / (route.walkingMinutes / 60))} km/h`),
      stat('up', 'Anstieg', `${formatNumber(route.elevationGain)} m`),
      stat('down', 'Abstieg', `${formatNumber(route.elevationLoss)} m`),
    ),
    el(
      'div',
      { className: 'actions' },
      el(
        'a',
        {
          className: 'button primary',
          href: route.gpxUrl,
          download: `${route.name.replace(/\s+/g, '_')}.gpx`,
        },
        icon('download'),
        'GPX herunterladen',
      ),
      shareButton(),
    ),
    route.description && el('p', { className: 'description' }, route.description),
    el('h2', {}, 'Tourenverlauf'),
    course(route),
    markSectionsOf(route.id).length > 0 &&
      el('p', { className: 'muted source' }, 'Wegzeichen laut OpenStreetMap. Vor Ort können sie abweichen.'),
    wayTypeSection(route.id),
    facts.length > 0 && el('h2', {}, 'Tourdetails'),
    el('dl', {}, ...facts.map(([term, value]) => el('div', {}, el('dt', {}, term), el('dd', {}, value)))),
  );
}
