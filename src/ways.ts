import tourWays from '../data/wege.json';
import { el, swatch } from './dom';
import { formatDecimal } from './format';
import type { ProfilePoint } from './gpx';
import { colorRuns, type ColorRun } from './runs';

export const WAY_TYPES = {
  pfad: { label: 'Pfad', color: '#1f8a5b' },
  forstweg: { label: 'Forst- und Feldweg', color: '#d98a12' },
  strasse: { label: 'Straße', color: '#5a6fb0' },
  unbekannt: { label: 'Nicht kartiert', color: '#aab2bd' },
};
export type WayType = keyof typeof WAY_TYPES;

/** A type of way and the kilometre of the tour at which it ends. The next section starts there. */
export type WaySection = [type: WayType, endKm: number];

/** A mark to follow, the kilometre up to which it leads, and the name of the trail. No mark is known where it is null. */
export type MarkSection = [symbol: string | null, endKm: number, name?: string];

/** An entry of data/wege.json. */
export interface TourWays {
  typen: WaySection[];
  zeichen: MarkSection[];
}

/** Empty if scripts/way-types.ts has not run for the tour. */
export const waysOf = (routeId: string): TourWays =>
  (tourWays as unknown as Record<string, TourWays>)[routeId] ?? { typen: [], zeichen: [] };

/** Splits a profile exactly where the type of way changes, which may be between two of its points. */
export function wayRuns(profile: ProfilePoint[], sections: WaySection[]): ColorRun[] {
  if (sections.length === 0) return [];
  const withBorders = profile.flatMap((point, i) => {
    const previous = profile[i - 1];
    if (previous?.segment !== point.segment) return [point];
    const borders = sections.slice(0, -1).filter(([, end]) => previous.km < end && end < point.km);
    return [...borders.map(([, end]) => pointAt(end, previous, point)), point];
  });
  // The last section also takes what rounding leaves over
  return colorRuns(withBorders, ({ km }) => WAY_TYPES[(sections.find(([, end]) => km <= end) ?? sections.at(-1)!)[0]]);
}

function pointAt(km: number, a: ProfilePoint, b: ProfilePoint): ProfilePoint {
  const mix = (from: number, to: number) => from + ((to - from) * (km - a.km)) / (b.km - a.km);
  return {
    ...b,
    km,
    elevation: mix(a.elevation, b.elevation),
    lngLat: [mix(a.lngLat[0], b.lngLat[0]), mix(a.lngLat[1], b.lngLat[1])],
  };
}

/** A bar with the share of each type of way, or nothing if scripts/way-types.ts has not run for the tour. */
export function wayTypeSection(routeId: string): HTMLElement | undefined {
  const sections = waysOf(routeId).typen;
  if (sections.length === 0) return undefined;
  const lengths: Partial<Record<WayType, number>> = {};
  sections.forEach(([type, end], i) => {
    lengths[type] = (lengths[type] ?? 0) + end - (sections[i - 1]?.[1] ?? 0);
  });
  const parts = (Object.keys(WAY_TYPES) as WayType[])
    .map((type) => ({ ...WAY_TYPES[type], km: lengths[type] ?? 0 }))
    .filter(({ km }) => km > 0);
  const total = parts.reduce((sum, { km }) => sum + km, 0);

  const bar = el(
    'div',
    { className: 'way-bar' },
    ...parts.map(({ color, km }) => {
      const part = el('span');
      part.style.background = color;
      part.style.flexGrow = String(km);
      return part;
    }),
  );
  // The list below says the same in words
  bar.setAttribute('aria-hidden', 'true');
  const rows = parts.map(({ label, color, km }) => {
    const share = Math.round((100 * km) / total);
    return el(
      'li',
      {},
      swatch(color),
      label,
      el('span', { className: 'muted' }, `${share < 1 ? '< 1' : share} %`),
      el('strong', {}, `${formatDecimal(km)} km`),
    );
  });
  return el(
    'section',
    { className: 'way-types' },
    el('h2', {}, 'Wegtypen'),
    bar,
    el('ul', {}, ...rows),
    el('p', { className: 'muted' }, 'Quelle: OpenStreetMap'),
  );
}
