import type { ProfilePoint } from './gpx';

/** Steepness classes, uphill and downhill alike. One hue from light to dark. */
export const SLOPE_CLASSES = [
  { below: 5, label: 'bis 5 %', color: '#e39a4f' },
  { below: 10, label: '5–10 %', color: '#cf6526' },
  { below: 20, label: '10–20 %', color: '#9c3a14' },
  { below: Infinity, label: 'über 20 %', color: '#5a2410' },
] as const;

const classOf = (slope: number) => SLOPE_CLASSES.findIndex(({ below }) => Math.abs(slope) < below);

export interface SlopeRun {
  color: string;
  points: ProfilePoint[];
}

/** Splits a profile into stretches of the same steepness. Neighbours share a point, so there are no gaps. */
export function slopeRuns(profile: ProfilePoint[]): SlopeRun[] {
  const runs: SlopeRun[] = [];
  let currentClass = -1;
  for (let i = 1; i < profile.length; i++) {
    const previous = profile[i - 1]!;
    const point = profile[i]!;
    if (previous.segment !== point.segment) {
      currentClass = -1;
      continue;
    }
    const nextClass = classOf(point.slope);
    if (nextClass !== currentClass) {
      runs.push({ color: SLOPE_CLASSES[nextClass]!.color, points: [previous] });
      currentClass = nextClass;
    }
    runs.at(-1)!.points.push(point);
  }
  return runs;
}
