import { expect, it } from 'vitest';
import type { ProfilePoint } from './gpx';
import { wayRuns } from './ways';

const point = (km: number, segment = 0): ProfilePoint => ({
  km,
  elevation: 1000 + km * 100,
  slope: 10,
  lngLat: [7, 48 + km],
  segment,
});

it('splits the profile exactly where the type of way changes', () => {
  const runs = wayRuns([point(0), point(1), point(2)], [['pfad', 0.5], ['strasse', 0.75], ['forstweg', 1.99]]);
  expect(runs.map(({ label, points }) => [label, points.map(({ km }) => km)])).toEqual([
    ['Pfad', [0, 0.5]],
    ['Straße', [0.5, 0.75]],
    ['Forst- und Feldweg', [0.75, 1, 2]],
  ]);
  expect(runs[1]!.points[0]).toMatchObject({ elevation: 1050, lngLat: [7, 48.5] });
});

it('does not connect track segments', () => {
  const runs = wayRuns([point(0), point(1), point(1, 1), point(2, 1)], [['pfad', 2]]);
  expect(runs.map(({ points }) => points.length)).toEqual([2, 2]);
});

it('has no runs for a tour that was not looked up', () => {
  expect(wayRuns([point(0), point(1)], [])).toEqual([]);
});
