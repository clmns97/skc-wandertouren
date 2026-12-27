import type { Position } from 'geojson';
import { distanceKm } from './geo';

// Picked to stay distinguishable from each other on the green map, also with
// colour blindness. That limits them to six, so several tours share each one.
const COLORS = ['#1f7ae0', '#c92a2a', '#5b1f8f', '#e8780c', '#d63fa0', '#4a2c0f'];

/** Size of the squares in which two tours count as close, in degrees of latitude (about 200 m) */
const CELL = 0.0018;
const STEP_KM = 0.05;
/** Neighbours in the list should differ as well, but tours that share paths matter more */
const LIST_NEIGHBOUR = 5;

/** The squares of a grid that a tour passes through. */
function cellsOf(lines: Position[][]): Set<string> {
  const cells = new Set<string>();
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const steps = Math.ceil(distanceKm(a, b) / STEP_KM) || 1;
      for (let s = 0; s <= steps; s++) {
        const [lng, lat] = [0, 1].map((k) => a[k]! + ((b[k]! - a[k]!) * s) / steps) as [number, number];
        // Degrees of longitude are about a third shorter here
        cells.add(`${Math.floor(lng / (CELL * 1.5))},${Math.floor(lat / CELL)}`);
      }
    }
  }
  return cells;
}

/**
 * Gives each tour a colour so that tours running close together differ as far as
 * possible: the one with the most company chooses first, then all may switch
 * again until nobody gains from it.
 */
export function assignColors(tours: Position[][][]): string[] {
  const cells = tours.map(cellsOf);
  const closeness = cells.map((a, i) =>
    cells.map((b, j) => {
      if (i === j) return 0;
      const shared = [...a].filter((cell) => b.has(cell)).length;
      return shared + (Math.abs(i - j) === 1 ? LIST_NEIGHBOUR : 0);
    }),
  );

  const chosen: (number | undefined)[] = tours.map(() => undefined);
  const costs = (tour: number) =>
    COLORS.map((_, color) => {
      const same = closeness[tour]!.filter((_, other) => other !== tour && chosen[other] === color);
      // With equal company, the colour used least wins
      return same.reduce((sum, weight) => sum + weight, 0) + same.length / 100;
    });
  const pickBest = (tour: number) => {
    const cost = costs(tour);
    const best = cost.indexOf(Math.min(...cost));
    const current = chosen[tour];
    if (current !== undefined && cost[best]! >= cost[current]!) return false;
    chosen[tour] = best;
    return true;
  };

  const company = closeness.map((row) => row.reduce((sum, weight) => sum + weight, 0));
  const order = tours.map((_, i) => i).sort((a, b) => company[b]! - company[a]!);
  // Every switch lowers the total cost, so this ends
  while (order.filter(pickBest).length > 0);
  return chosen.map((color) => COLORS[color!]!);
}
