import { expect, it } from 'vitest';
import { joinWays, markSections } from './trail-marks';

const [RED, BLUE] = ['red:white:red_dot', 'blue:white:blue_dot'];
/** Steps of 50 m with the given marks */
const steps = (count: number, ...symbols: string[]) =>
  Array.from({ length: count }, () => ({ km: 0.05, trails: symbols.map((symbol) => ({ symbol })) }));

it('follows the mark that leads furthest', () => {
  const tour = [...steps(10, RED), ...steps(10, RED, BLUE), ...steps(10, BLUE), ...steps(10)];
  expect(markSections(tour)).toEqual([[RED, 1], [BLUE, 1.5], [null, 2]]);
});

it('ignores crossing trails and small gaps', () => {
  const tour = [...steps(10, RED), ...steps(1), ...steps(4, RED), ...steps(2, RED, BLUE), ...steps(4, RED)];
  expect(markSections(tour)).toEqual([[RED, 1.05]]);
  expect(markSections([...steps(2), ...steps(10, RED)])).toEqual([[RED, 0.6]]);
});

it('knows the name of a trail', () => {
  const tour = [...steps(2, RED), ...Array.from({ length: 8 }, () => ({ km: 0.05, trails: [{ symbol: RED, name: 'GR 5' }] }))];
  expect(markSections(tour)).toEqual([[RED, 0.5, 'GR 5']]);
});

it('joins ways with the same marks', () => {
  const way = (marks: string, ...lngs: number[]) => ({ marks, points: lngs.map((lng) => [lng, 48]) });
  const joined = joinWays([way('a', 1, 2), way('a', 4, 3), way('a', 2, 3), way('b', 4, 5)]);
  expect(joined).toHaveLength(2);
  const lngs = joined.find(({ marks }) => marks === 'a')!.points.map(([lng]) => lng!);
  expect(lngs.sort()).toEqual([1, 2, 3, 4]);
});
