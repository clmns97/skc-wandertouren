import type { Route } from './gpx';

type Grouped = Pick<Route, 'group'>;

/** Puts the variants of a tour together, at the place of the first one. Other tours stay alone. */
export function groupVariants<T extends Grouped>(routes: T[]): T[][] {
  const groups = new Map<string | T, T[]>();
  for (const route of routes) {
    const key = route.group ?? route;
    groups.set(key, [...(groups.get(key) ?? []), route]);
  }
  return [...groups.values()];
}
