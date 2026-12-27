import tourInfo from '../data/touren.json';
import { assignColors } from './colors';
import { parseRoute, type Route, type RouteInfo, type UncolouredRoute } from './gpx';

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

/** Loads all routes in the order of data/touren.json. A route that fails is logged and skipped. */
export async function loadRoutes(): Promise<Route[]> {
  const tours = tourInfo as RouteInfo[];
  const results = await Promise.allSettled(tours.map(loadRoute));
  const routes = results.flatMap((result, i) => {
    if (result.status === 'fulfilled') return [result.value];
    console.error(`Could not load tour ${tours[i]!.id}:`, result.reason);
    return [];
  });
  const colors = assignColors(routes.map((route) => route.lines));
  return routes.map((route, i) => ({ ...route, color: colors[i]! }));
}
