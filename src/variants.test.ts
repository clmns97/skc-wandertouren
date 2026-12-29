import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { RouteInfo } from './gpx';
import { groupVariants } from './variants';

it('puts variants together at the place of the first one', () => {
  const tours = [
    { id: 'a', group: null },
    { id: 'b', group: 'x' },
    { id: 'x', group: null },
    { id: 'c', group: 'x' },
  ];
  expect(groupVariants(tours).map((variants) => variants.map(({ id }) => id))).toEqual([['a'], ['b', 'c'], ['x']]);
});

it('finds a name for every variant in touren.json', () => {
  const tours: RouteInfo[] = JSON.parse(readFileSync('data/touren.json', 'utf8'));
  const grouped = tours.filter((tour) => tour.gruppe || tour.variante);
  for (const { id, gruppe, variante } of grouped) {
    const others = grouped.filter((tour) => tour.id !== id && tour.gruppe === gruppe);
    expect(gruppe && variante, id).toBeTruthy();
    expect(others.length, `${id} is the only variant of ${gruppe}`).toBeGreaterThan(0);
    expect(others.map((tour) => tour.variante), id).not.toContain(variante);
  }
});
