import tourInfo from '../data/touren.json';
import { assignColors } from './colors';
import { parseRoute, type Route, type RouteInfo, type UncolouredRoute } from './gpx';
import { groupVariants } from './variants';

const gpxFiles = import.meta.glob<string>('../data/*.gpx', {
  eager: true,
  query: '?url',
  import: 'default',
});

async function loadRoute(info: RouteInfo, index: number): Promise<UncolouredRoute> {
  const url = gpxFiles[`../data/${info.id}.gpx`];
  if (!url) throw new Error('GPX file is missing');
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return parseRoute(await response.text(), url, info, `Tour ${index + 1}`);
}

/**
 * Loads all routes in the order of data/touren.json, each together with its variants.
 * A route that fails is logged and skipped.
 */
export async function loadRoutes(): Promise<Route[][]> {
  const tours = tourInfo as RouteInfo[];
  const results = await Promise.allSettled(tours.map(loadRoute));
  const routes = results.flatMap((result, i) => {
    if (result.status === 'fulfilled') return [result.value];
    console.error(`Could not load tour ${tours[i]!.id}:`, result.reason);
    return [];
  });
  // Variants run together for the most part, so they share a colour
  const groups = groupVariants(routes);
  const colors = assignColors(groups.map((variants) => variants.flatMap((route) => route.lines)));
  return groups.map((variants, i) => variants.map((route) => ({ ...route, color: colors[i]! })));
}
