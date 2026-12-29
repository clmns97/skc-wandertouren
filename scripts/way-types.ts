/**
 * Looks up where each tour runs on paths, tracks and roads, and saves it in
 * data/wegtypen.json. Part of npm run enrich, which skips tours that are done.
 * Use `node scripts/way-types.ts --all` to look up all of them again.
 *
 * The ways come from OpenStreetMap through the public Overpass API. If its server is
 * down, set OVERPASS_URL to another one from
 * https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Position } from 'geojson';
import { distanceKm } from '../src/geo.ts';
import type { WaySection, WayType } from '../src/ways.ts';
import { formatWayTypes, readTracks } from './import-tour.ts';

const OVERPASS_URL = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
const FILE = 'data/wegtypen.json';
const ATTEMPTS = 4;
const PAUSE_MS = 5000;

const STEP_KM = 0.015;
/** Shorter sections are mostly crossings and junctions, so they join a neighbour */
const MIN_SECTION_KM = 0.05;
/** Further away than this, the tour does not follow the way */
const MAX_METRES = 30;
/** Added to the distance of a way that runs across the tour instead of along it */
const ACROSS_METRES = 25;
/** Size of the squares in which ways are looked up. Must not be smaller than MAX_METRES. */
const CELL = 60;

export interface Way {
  highway: string;
  points: Position[];
}

type Point = [x: number, y: number];
type Segment = [Point, Point, highway: string];

const PATHS = ['path', 'footway', 'steps', 'bridleway'];
const typeOf = (highway: string): WayType =>
  (PATHS.includes(highway) ? 'pfad' : highway === 'track' ? 'forstweg' : 'strasse');

/** The types of ways along a track, in order. */
export function waySections(lines: Position[][], ways: Way[]): WaySection[] {
  // Flat coordinates in metres, which is exact enough for the size of a tour
  const latitude = lines[0]![0]![1]!;
  const stretch = Math.cos((latitude * Math.PI) / 180);
  const toMetres = (p: Position): Point => [p[0]! * 111_195 * stretch, p[1]! * 111_195];
  const cellOf = ([x, y]: Point) => [Math.floor(x / CELL), Math.floor(y / CELL)] as const;

  const grid = new Map<string, Set<Segment>>();
  for (const { highway, points } of ways) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [toMetres(points[i - 1]!), toMetres(points[i]!)];
      const segment: Segment = [a, b, highway];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)) || 1;
      for (let s = 0; s <= steps; s++) {
        const key = cellOf(between(a, b, s / steps)).join();
        grid.set(key, (grid.get(key) ?? new Set()).add(segment));
      }
    }
  }

  const runs: { type: WayType; km: number }[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [toMetres(line[i - 1]!), toMetres(line[i]!)];
      const km = distanceKm(line[i - 1]!, line[i]!);
      const steps = Math.ceil(km / STEP_KM);
      for (let s = 0; s < steps; s++) {
        const point = between(a, b, (s + 0.5) / steps);
        const [column, row] = cellOf(point);
        let best = { cost: Infinity, highway: '' };
        for (const x of [column - 1, column, column + 1]) {
          for (const y of [row - 1, row, row + 1]) {
            for (const [from, to, highway] of grid.get(`${x},${y}`) ?? []) {
              const distance = distanceToSegment(point, from, to);
              const cost = distance + ACROSS_METRES * (1 - alignment(a, b, from, to));
              if (distance <= MAX_METRES && cost < best.cost) best = { cost, highway };
            }
          }
        }
        const type = best.highway ? typeOf(best.highway) : 'unbekannt';
        if (runs.at(-1)?.type === type) runs.at(-1)!.km += km / steps;
        else runs.push({ type, km: km / steps });
      }
    }
  }
  joinShortRuns(runs);
  let end = 0;
  return runs.map(({ type, km }) => [type, Math.round((end += km) * 1000) / 1000]);
}

/** Starts with the shortest one and gives it the type of its longer neighbour. */
function joinShortRuns(runs: { type: WayType; km: number }[]) {
  while (runs.length > 1) {
    const shortest = runs.reduce((min, run, i) => (run.km < runs[min]!.km ? i : min), 0);
    if (runs[shortest]!.km >= MIN_SECTION_KM) return;
    const [before, after] = [runs[shortest - 1], runs[shortest + 1]];
    const { type } = (before?.km ?? 0) > (after?.km ?? 0) ? before! : after!;
    // Both neighbours can have this type, and then all three become one
    const first = before?.type === type ? shortest - 1 : shortest;
    const last = after?.type === type ? shortest + 1 : shortest;
    const km = runs.slice(first, last + 1).reduce((sum, run) => sum + run.km, 0);
    runs.splice(first, last - first + 1, { type, km });
  }
}

const between = (a: Point, b: Point, share: number): Point => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
];

function distanceToSegment(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const share = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
  const closest = between(a, b, Math.min(1, Math.max(0, share)));
  return Math.hypot(p[0] - closest[0], p[1] - closest[1]);
}

/** 1 for parallel lines, 0 for lines at a right angle. */
function alignment(a: Point, b: Point, c: Point, d: Point): number {
  const [ux, uy, vx, vy] = [b[0] - a[0], b[1] - a[1], d[0] - c[0], d[1] - c[1]];
  return Math.abs(ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1);
}

async function fetchWays(lines: Position[][]): Promise<Way[]> {
  const points = lines.flat();
  const [lngs, lats] = [points.map((p) => p[0]!), points.map((p) => p[1]!)];
  const margin = 0.002;
  const box = [Math.min(...lats) - margin, Math.min(...lngs) - margin, Math.max(...lats) + margin, Math.max(...lngs) + margin];
  const query = `[out:json][timeout:60][bbox:${box.map((n) => n.toFixed(4)).join()}];way[highway];out tags geom;`;

  for (let attempt = 1; ; attempt++) {
    const response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'User-Agent': 'hiking-map-script' },
      body: new URLSearchParams({ data: query }),
    }).catch(() => null); // no connection
    if (response?.ok) {
      const { elements, remark } = (await response.json()) as {
        elements: { tags: { highway: string }; geometry: { lat: number; lon: number }[] }[];
        remark?: string;
      };
      // Overpass reports a query that ran out of time as a success with half the data
      if (remark) throw new Error(`Overpass: ${remark}`);
      return elements.map(({ tags, geometry }) => ({
        highway: tags.highway,
        points: geometry.map(({ lat, lon }) => [lon, lat]),
      }));
    }
    if (attempt === ATTEMPTS) throw new Error(`Overpass did not answer (${response?.status ?? 'no connection'}). Try again later.`);
    // The server limits how much one can ask for at a time
    await new Promise((resolve) => setTimeout(resolve, attempt * 10_000));
  }
}

async function main(all: boolean) {
  const tours: { id: string }[] = JSON.parse(readFileSync('data/touren.json', 'utf8'));
  const known: Record<string, WaySection[]> = all ? {} : JSON.parse(readFileSync(FILE, 'utf8'));
  for (const { id } of tours) {
    if (known[id]) continue;
    const tracks = readTracks(readFileSync(`data/${id}.gpx`, 'utf8'));
    const lines = tracks.flatMap(({ segments }) => segments.map((points) => points.map((p) => [Number(p.lon), Number(p.lat)])));
    known[id] = waySections(lines, await fetchWays(lines));
    // In the order of touren.json, and without tours that are gone
    const sorted = Object.fromEntries(tours.flatMap((tour) => (known[tour.id] ? [[tour.id, known[tour.id]!]] : [])));
    writeFileSync(FILE, formatWayTypes(sorted));
    console.log(`Way types of ${id}: ${known[id].length} sections`);
    // Goes easy on the free server
    await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.includes('--all'));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
