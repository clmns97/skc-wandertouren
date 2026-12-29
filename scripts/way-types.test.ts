import { expect, it } from 'vitest';
import tours from '../data/touren.json';
import known from '../data/wegtypen.json';
import { matchWays, waySections } from './way-types';

const M = 1 / 111_195; // one metre of latitude in degrees
const track = [[[7, 48], [7, 48 + 1000 * M]]];

it('finds the ways that a track follows', () => {
  const ways = [
    { highway: 'path', points: [[7, 48], [7, 48 + 600 * M]] },
    { highway: 'track', points: [[7, 48 + 600 * M], [7, 48 + 900 * M]] },
  ];
  const sections = waySections(matchWays(track, ways));
  expect(sections.map(([type]) => type)).toEqual(['pfad', 'forstweg', 'unbekannt']);
  [0.6, 0.9, 1].forEach((end, i) => expect(sections[i]![1]).toBeCloseTo(end, 1));
});

it('is not misled by roads that it crosses', () => {
  const path = { highway: 'path', points: [[7 + 5 * M, 48], [7 + 5 * M, 48 + 1000 * M]] };
  const road = { highway: 'tertiary', points: [[6.99, 48 + 500 * M], [7.01, 48 + 500 * M]] };
  expect(waySections(matchWays(track, [road, path]))).toEqual([['pfad', 1]]);
});

it('leaves out very short sections', () => {
  const ways = [
    { highway: 'path', points: [[7, 48], [7, 48 + 500 * M]] },
    { highway: 'service', points: [[7, 48 + 500 * M], [7, 48 + 530 * M]] },
    { highway: 'path', points: [[7, 48 + 530 * M], [7, 48 + 1000 * M]] },
  ];
  expect(waySections(matchWays(track, ways))).toEqual([['pfad', 1]]);
});

it('knows only tours that exist', () => {
  const ids = tours.map((tour) => tour.id);
  for (const id of Object.keys(known)) expect(ids).toContain(id);
});
