import wayTypes from '../data/wegtypen.json';
import { el } from './dom';
import { formatDecimal } from './format';
import type { ProfilePoint } from './gpx';
import type { ColorRun } from './slope';

export const WAY_TYPES = {
  pfad: { label: 'Pfad', color: '#1f8a5b' },
  forstweg: { label: 'Forst- und Feldweg', color: '#d98a12' },
  strasse: { label: 'Straße', color: '#5a6fb0' },
  unbekannt: { label: 'Nicht kartiert', color: '#aab2bd' },
};
export type WayType = keyof typeof WAY_TYPES;

/** A type of way and the kilometre of the tour at which it ends. The next section starts there. */
export type WaySection = [type: WayType, endKm: number];

/** Empty if scripts/way-types.ts has not run for the tour. */
export const waySectionsOf = (routeId: string) =>
  (wayTypes as unknown as Record<string, WaySection[]>)[routeId] ?? [];

/** Splits a profile where the type of way changes. Neighbours share a point, so there are no gaps. */
export function wayRuns(profile: ProfilePoint[], sections: WaySection[]): ColorRun[] {
  const runs: ColorRun[] = [];
  let section = 0;
  let open = false;
  const add = (from: ProfilePoint, to: ProfilePoint) => {
    if (!open) runs.push({ ...WAY_TYPES[sections[section]![0]], points: [from] });
    open = true;
    runs.at(-1)!.points.push(to);
  };
  if (sections.length === 0) return runs;
  for (let i = 1; i < profile.length; i++) {
    let previous = profile[i - 1]!;
    const point = profile[i]!;
    if (previous.segment !== point.segment) {
      open = false;
      continue;
    }
    // The last section also takes what rounding leaves over
    while (section < sections.length - 1 && sections[section]![1] < point.km) {
      const end = sections[section]![1];
      if (end > previous.km) {
        const border = pointBetween(previous, point, (end - previous.km) / (point.km - previous.km));
        add(previous, border);
        previous = border;
      }
      section++;
      open = false;
    }
    add(previous, point);
  }
  return runs;
}

function pointBetween(a: ProfilePoint, b: ProfilePoint, share: number): ProfilePoint {
  const mix = (from: number, to: number) => from + (to - from) * share;
  return {
    ...b,
    km: mix(a.km, b.km),
    elevation: mix(a.elevation, b.elevation),
    lngLat: [mix(a.lngLat[0], b.lngLat[0]), mix(a.lngLat[1], b.lngLat[1])],
  };
}

/** A bar with the share of each type of way, or nothing if scripts/way-types.ts has not run for the tour. */
export function wayTypeSection(routeId: string): HTMLElement | undefined {
  const sections = waySectionsOf(routeId);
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
    const swatch = el('span', { className: 'swatch' });
    swatch.style.background = color;
    const share = Math.round((100 * km) / total);
    return el(
      'li',
      {},
      swatch,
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
