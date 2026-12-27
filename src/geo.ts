// Also used by scripts/import-tour.ts, so this file must not import anything from the app
import type { Position } from 'geojson';

export type LngLat = [number, number];

const EARTH_RADIUS_KM = 6371;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
export const toLngLat = (p: Position): LngLat => [p[0]!, p[1]!];

/** Great-circle distance in kilometres (haversine). */
export function distanceKm(a: Position, b: Position): number {
  const [lng1, lat1] = toLngLat(a);
  const [lng2, lat2] = toLngLat(b);
  const h =
    Math.sin(toRadians(lat2 - lat1) / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(toRadians(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Where a track comes closest to a place: how far away that is, and how far along the track. */
export function closestPoint(lines: Position[][], place: LngLat): { distanceKm: number; atKm: number } {
  // Flat coordinates in kilometres around the place, which is exact enough at this scale
  const kmPerDegree = toRadians(EARTH_RADIUS_KM);
  const stretch = Math.cos(toRadians(place[1]));
  const project = (p: Position) => [(p[0]! - place[0]) * kmPerDegree * stretch, (p[1]! - place[1]) * kmPerDegree] as const;

  let best = { distanceKm: Infinity, atKm: 0 };
  let km = 0;
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = project(line[i - 1]!);
      const [bx, by] = project(line[i]!);
      const [dx, dy] = [bx - ax, by - ay];
      const length = Math.hypot(dx, dy);
      // Share of the way from a to b at which the place is closest
      const share = length > 0 ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / length ** 2)) : 0;
      const distance = Math.hypot(ax + share * dx, ay + share * dy);
      if (distance < best.distanceKm) best = { distanceKm: distance, atKm: km + share * length };
      km += length;
    }
  }
  return best;
}
