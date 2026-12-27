// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { filterRoutes, openFilters } from './filters';
import { parseRoute } from './gpx';
import { slopeRuns } from './slope';

const parse = (gpx: string, titel = '') => parseRoute(gpx, '/a.gpx', { id: 'a', titel }, 'Tour 1');
const track = (segments: string) =>
  `<gpx xmlns="http://www.topografix.com/GPX/1/1" version="1.1"><trk>${segments}</trk></gpx>`;
const point = (lat: number, lon: number, ele?: number) =>
  `<trkpt lat="${lat}" lon="${lon}">${ele === undefined ? '' : `<ele>${ele}</ele>`}</trkpt>`;
const segment = (...points: string[]) => `<trkseg>${points.join('')}</trkseg>`;

describe('parseRoute', () => {
  it('reads name, length and elevation', () => {
    const gpx = track(segment(point(48, 7, 100), point(48.01, 7, 150), point(48.02, 7, 120), point(48.03, 7, 130)));
    const route = parse(gpx, 'Test');
    expect(route.name).toBe('Test');
    expect(route.length).toBeCloseTo(3.34, 2);
    expect(route.elevationGain).toBe(60);
    expect([route.minElevation, route.maxElevation]).toEqual([100, 150]);
    expect(route.start).toEqual([7, 48]);
    expect(route.profile).toHaveLength(4);
  });

  it('does not count the gap between segments as distance', () => {
    const gpx = track(segment(point(48, 7, 1), point(48.01, 7, 1)) + segment(point(49, 7, 1), point(49.01, 7, 1)));
    expect(parse(gpx).length).toBeCloseTo(2.22, 2);
  });

  it('handles missing names and elevation', () => {
    const route = parse(track(segment(point(48, 7), point(48.01, 7))));
    expect(route.name).toBe('Tour 1');
    expect(route.minElevation).toBeNull();
    expect(route.profile).toEqual([]);
  });

  it('ignores waypoints, even if they come first', () => {
    const gpx = track(segment(point(48, 7, 1), point(48.01, 7, 1))).replace('<trk>', '<wpt lat="1" lon="1"/><trk>');
    const route = parse(gpx);
    expect(route.lines).toHaveLength(1);
  });

  it('rejects broken and empty files', () => {
    expect(() => parse('<gpx><trk>')).toThrow('Invalid GPX');
    expect(() => parse(track(''))).toThrow('no track');
  });
});

it('includes long routes in the default filters', () => {
  const short = parse(track(segment(point(48, 7, 1), point(48.01, 7, 1))));
  const long = parse(track(segment(point(48, 7, 0), point(49, 7, 3210))));
  const bounds = openFilters([short, long]);
  expect(filterRoutes([short, long], bounds)).toEqual([short, long]);
  expect(filterRoutes([short, long], { ...bounds, length: [0, 5] })).toEqual([short]);
});

it('splits the profile by steepness without gaps', () => {
  const gpx = track(segment(point(48, 7, 100), point(48.01, 7, 300), point(48.02, 7, 300)));
  const runs = slopeRuns(parse(gpx).profile);
  expect(runs.length).toBeGreaterThan(1);
  for (let i = 1; i < runs.length; i++) expect(runs[i]!.points[0]).toBe(runs[i - 1]!.points.at(-1));
});

it('filters by category and loops', () => {
  const fromHut = parse(track(segment(point(47.9874, 7.0441, 1), point(47.9874, 7.09, 1))));
  const byCar = parse(track(segment(point(48, 7, 1), point(48.01, 7, 1), point(48, 7, 1))));
  expect([fromHut.category, byCar.category]).toEqual(['ab-der-huette', 'mit-anfahrt']);
  const open = openFilters([fromHut, byCar]);
  expect(filterRoutes([fromHut, byCar], { ...open, category: 'ab-der-huette' })).toEqual([fromHut]);
  expect(filterRoutes([fromHut, byCar], { ...open, loopsOnly: true })).toEqual([byCar]);
});

it('finds places along the way', () => {
  // From the hut past the Col du Platzerwasel, up the Lauchenkopf and back the same way
  const there = [point(47.9874, 7.0441, 1), point(47.9695, 7.0429, 1), point(47.9562, 7.0395, 1)];
  const { stops } = parse(track(segment(...there, ...there.slice(0, 2).reverse())));
  expect(stops.map(({ place }) => place.name)).toEqual(['Col du Platzerwasel', 'Lauchenkopf']);
  expect(stops[0]!.km).toBeCloseTo(1.99, 1);
});

it('estimates the walking time only if none is known', () => {
  // 4.45 km and 300 m up: 1:07 h for the distance and half of 1:00 h for the height
  const gpx = track(segment(point(48, 7, 0), point(48.04, 7, 300)));
  expect(parse(gpx)).toMatchObject({ walkingMinutes: 95, timeEstimated: true });
  const recorded = parseRoute(gpx, '', { id: 'a', gehzeitMinuten: 70 }, '');
  expect(recorded).toMatchObject({ walkingMinutes: 70, timeEstimated: false });
});
