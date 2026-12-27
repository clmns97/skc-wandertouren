import type { Category, Route } from './gpx';

type Filterable = Pick<Route, 'length' | 'elevationGain' | 'category' | 'isLoop'>;

export type Range = [min: number, max: number];

export interface Filters {
  /** null for all categories */
  category: Category | null;
  loopsOnly: boolean;
  length: Range;
  elevationGain: Range;
}

export const LENGTH_STEP = 0.5;
export const ELEVATION_STEP = 50;

const roundUp = (value: number, step: number) => Math.max(step, Math.ceil(value / step) * step);

/** Filters that every route matches, with ranges just wide enough. */
export function openFilters(routes: Filterable[]): Filters {
  return {
    category: null,
    loopsOnly: false,
    length: [0, roundUp(Math.max(0, ...routes.map((r) => r.length)), LENGTH_STEP)],
    elevationGain: [0, roundUp(Math.max(0, ...routes.map((r) => r.elevationGain)), ELEVATION_STEP)],
  };
}

const within = (value: number, [min, max]: Range) => value >= min && value <= max;

export function filterRoutes<T extends Filterable>(routes: T[], filters: Filters): T[] {
  return routes.filter(
    (r) =>
      (!filters.category || r.category === filters.category) &&
      (!filters.loopsOnly || r.isLoop) &&
      within(r.length, filters.length) &&
      within(r.elevationGain, filters.elevationGain),
  );
}
