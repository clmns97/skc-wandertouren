import wayTypes from '../data/wegtypen.json';
import { el } from './dom';
import { formatDecimal } from './format';

const WAY_TYPES = {
  pfad: { label: 'Pfad', color: '#1f8a5b' },
  forstweg: { label: 'Forst- und Feldweg', color: '#d98a12' },
  strasse: { label: 'Straße', color: '#5a6fb0' },
  unbekannt: { label: 'Nicht kartiert', color: '#aab2bd' },
};
type WayType = keyof typeof WAY_TYPES;

/** Kilometres of a tour on each type of way. Types that do not occur are left out. */
export type WayTypes = Partial<Record<WayType, number>>;

const MIN_KM = 0.05;

/** A bar with the share of each type of way, or nothing if scripts/way-types.ts has not run for the tour. */
export function wayTypeSection(routeId: string): HTMLElement | undefined {
  const known = (wayTypes as Record<string, WayTypes>)[routeId];
  if (!known) return undefined;
  const parts = (Object.keys(WAY_TYPES) as WayType[])
    .map((type) => ({ ...WAY_TYPES[type], km: known[type] ?? 0 }))
    .filter(({ km }) => km >= MIN_KM);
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
