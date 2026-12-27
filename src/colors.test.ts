import { expect, it } from 'vitest';
import { assignColors } from './colors';

const track = (lng: number) => [[[lng, 48], [lng, 48.05]]];

it('gives tours on the same path different colours', () => {
  const colors = assignColors([track(7), track(8), track(7), track(9), track(7), track(7), track(10), track(7), track(7)]);
  const together = [0, 2, 4, 5, 7, 8].map((i) => colors[i]);
  expect(new Set(together).size).toBe(6);
});

it('shares colours when there are more tours than colours', () => {
  const colors = assignColors(Array.from({ length: 12 }, () => track(7)));
  expect(new Set(colors).size).toBe(6);
  for (const color of colors) expect(colors.filter((c) => c === color)).toHaveLength(2);
});
