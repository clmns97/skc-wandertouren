import type { ProfilePoint } from './gpx';

/** Steepness classes, uphill and downhill alike. One hue from light to dark. */
export const SLOPE_CLASSES = [
  { below: 5, label: 'bis 5 %', color: '#e39a4f' },
  { below: 10, label: '5–10 %', color: '#cf6526' },
  { below: 20, label: '10–20 %', color: '#9c3a14' },
  { below: Infinity, label: 'über 20 %', color: '#5a2410' },
] as const;

/** A stretch of a route with one colour. */
export interface ColorRun {
  label: string;
  color: string;
  points: ProfilePoint[];
}

/** Splits a profile where the class of its points changes. Neighbours share a point, so there are no gaps. */
export function colorRuns(
  profile: ProfilePoint[],
  classOf: (point: ProfilePoint) => { label: string; color: string },
): ColorRun[] {
  const runs: ColorRun[] = [];
  let current: object | null = null;
  profile.forEach((point, i) => {
    const previous = profile[i - 1];
    if (previous?.segment !== point.segment) {
      current = null;
      return;
    }
    const next = classOf(point);
    if (next !== current) runs.push({ label: next.label, color: next.color, points: [previous] });
    current = next;
    runs.at(-1)!.points.push(point);
  });
  return runs;
}

export const slopeRuns = (profile: ProfilePoint[]) =>
  colorRuns(profile, ({ slope }) => SLOPE_CLASSES.find(({ below }) => Math.abs(slope) < below)!);
