/**
 * Looks up where each tour runs on paths, tracks and roads (data/wegtypen.json) and
 * which marks on the trees lead along it (data/wegzeichen.json). Also saves all marked
 * trails around the tours for the map (data/wanderwege.json).
 *
 * Part of npm run enrich, which does nothing if all tours are done. Otherwise it looks
 * up all of them again with a single request. `node scripts/way-types.ts --all` always does.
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
import { parseMark } from '../src/marks.ts';
import { formatSections, readTracks } from './import-tour.ts';
import { joinWays, markSections, type MarkedStep, type Trail } from './trail-marks.ts';

const OVERPASS_URL = process.env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter';
const TYPES_FILE = 'data/wegtypen.json';
const MARKS_FILE = 'data/wegzeichen.json';
const TRAILS_FILE = 'data/wanderwege.json';
const ATTEMPTS = 4;
/** Around each tour, in degrees. About one kilometre, so that the map also shows the trails nearby. */
const MARGIN = 0.012;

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
  trails?: Trail[];
}

type Point = [x: number, y: number];
type Segment = [Point, Point, Way];

/** A piece of a tour and the way it follows, if there is one on the map */
interface Step {
  km: number;
  way?: Way;
}

const PATHS = ['path', 'footway', 'steps', 'bridleway'];
const typeOf = (highway: string): WayType =>
  (PATHS.includes(highway) ? 'pfad' : highway === 'track' ? 'forstweg' : 'strasse');

/** Cuts a track into short steps and finds the way for each. */
export function matchWays(lines: Position[][], ways: Way[]): Step[] {
  // Flat coordinates in metres, which is exact enough for the size of a tour
  const latitude = lines[0]![0]![1]!;
  const stretch = Math.cos((latitude * Math.PI) / 180);
  const toMetres = (p: Position): Point => [p[0]! * 111_195 * stretch, p[1]! * 111_195];
  const cellOf = ([x, y]: Point) => [Math.floor(x / CELL), Math.floor(y / CELL)] as const;

  const grid = new Map<string, Set<Segment>>();
  for (const way of ways) {
    const { points } = way;
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [toMetres(points[i - 1]!), toMetres(points[i]!)];
      const segment: Segment = [a, b, way];
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)) || 1;
      for (let s = 0; s <= steps; s++) {
        const key = cellOf(between(a, b, s / steps)).join();
        grid.set(key, (grid.get(key) ?? new Set()).add(segment));
      }
    }
  }

  const result: Step[] = [];
  for (const line of lines) {
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [toMetres(line[i - 1]!), toMetres(line[i]!)];
      const km = distanceKm(line[i - 1]!, line[i]!);
      const steps = Math.ceil(km / STEP_KM);
      for (let s = 0; s < steps; s++) {
        const point = between(a, b, (s + 0.5) / steps);
        const [column, row] = cellOf(point);
        let best: { cost: number; way?: Way } = { cost: Infinity };
        for (const x of [column - 1, column, column + 1]) {
          for (const y of [row - 1, row, row + 1]) {
            for (const [from, to, way] of grid.get(`${x},${y}`) ?? []) {
              const distance = distanceToSegment(point, from, to);
              const cost = distance + ACROSS_METRES * (1 - alignment(a, b, from, to));
              if (distance <= MAX_METRES && cost < best.cost) best = { cost, way };
            }
          }
        }
        result.push({ km: km / steps, way: best.way });
      }
    }
  }
  return result;
}

/** The types of ways along a track, in order. */
export function waySections(steps: Step[]): WaySection[] {
  const runs: { type: WayType; km: number }[] = [];
  for (const { km, way } of steps) {
    const type = way ? typeOf(way.highway) : 'unbekannt';
    if (runs.at(-1)?.type === type) runs.at(-1)!.km += km;
    else runs.push({ type, km });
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

type Box = [south: number, west: number, north: number, east: number];

/** Joins boxes that overlap, so that nothing is asked for twice. */
function joinBoxes(boxes: Box[]): Box[] {
  const joined: Box[] = [];
  for (let box of boxes) {
    let other: number;
    while ((other = joined.findIndex((b) => b[0] <= box[2] && box[0] <= b[2] && b[1] <= box[3] && box[1] <= b[3])) >= 0) {
      const [b] = joined.splice(other, 1) as [Box];
      box = [Math.min(b[0], box[0]), Math.min(b[1], box[1]), Math.max(b[2], box[2]), Math.max(b[3], box[3])];
    }
    joined.push(box);
  }
  return joined;
}

interface OsmWay {
  type: 'way';
  id: number;
  tags: { highway: string };
  geometry: { lat: number; lon: number }[];
}
interface OsmRoute {
  type: 'relation';
  tags: { 'osmc:symbol': string; name?: string; ref?: string };
  members: { type: string; ref: number }[];
}

/** All ways around the tours, with the marked trails that use them. */
async function fetchWays(tours: Position[][][]): Promise<Way[]> {
  const boxes = tours.map((lines): Box => {
    const points = lines.flat();
    const [lngs, lats] = [points.map((p) => p[0]!), points.map((p) => p[1]!)];
    return [Math.min(...lats) - MARGIN, Math.min(...lngs) - MARGIN, Math.max(...lats) + MARGIN, Math.max(...lngs) + MARGIN];
  });
  const areas = joinBoxes(boxes).map((box) => `way[highway](${box.map((n) => n.toFixed(4)).join()});`);
  const query =
    `[out:json][timeout:120];(${areas.join('')})->.ways;.ways out tags geom;` +
    'rel(bw.ways)[route~"^(hiking|foot)$"]["osmc:symbol"];out body;';

  const elements = await askOverpass(query);
  const ways = new Map(
    elements
      .filter((element) => element.type === 'way')
      .map(({ id, tags, geometry }) => {
        const points = geometry.map(({ lat, lon }) => [lon, lat]);
        return [id, { highway: tags.highway, points, trails: [] as Trail[] }];
      }),
  );
  for (const element of elements) {
    if (element.type !== 'relation' || !parseMark(element.tags['osmc:symbol'])) continue;
    const { 'osmc:symbol': symbol, name, ref } = element.tags;
    for (const member of element.members) {
      if (member.type === 'way') ways.get(member.ref)?.trails.push({ symbol, name: ref?.startsWith('GR') ? ref : name });
    }
  }
  return [...ways.values()];
}

async function askOverpass(query: string): Promise<(OsmWay | OsmRoute)[]> {
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: { 'User-Agent': 'hiking-map-script' },
      body: new URLSearchParams({ data: query }),
    }).catch(() => null); // no connection
    if (response?.ok) {
      const { elements, remark } = (await response.json()) as { elements: (OsmWay | OsmRoute)[]; remark?: string };
      // Overpass reports a query that ran out of time as a success with half the data
      if (remark) throw new Error(`Overpass: ${remark}`);
      return elements;
    }
    if (attempt === ATTEMPTS) throw new Error(`Overpass did not answer (${response?.status ?? 'no connection'}). Try again later.`);
    // The server limits how much one can ask for at a time
    await new Promise((resolve) => setTimeout(resolve, attempt * 10_000));
  }
}

/** The marked trails as GeoJSON, with one line per feature. */
function formatTrails(ways: Way[]): string {
  const round = (n: number) => Math.round(n * 1e5) / 1e5;
  const marked = ways.flatMap(({ points, trails = [] }) => {
    const marks = [...new Set(trails.map(({ symbol }) => symbol))].sort().join(' ');
    return marks ? [{ marks, points: points.map((p) => p.map(round)) }] : [];
  });
  const features = joinWays(marked).map(({ marks, points }) =>
    JSON.stringify({ type: 'Feature', properties: { marks }, geometry: { type: 'LineString', coordinates: points } }),
  );
  return `{"type":"FeatureCollection","features":[\n${features.join(',\n')}\n]}\n`;
}

async function main(all: boolean) {
  const tours: { id: string }[] = JSON.parse(readFileSync('data/touren.json', 'utf8'));
  const [types, marks] = [TYPES_FILE, MARKS_FILE].map((file) => JSON.parse(readFileSync(file, 'utf8')));
  if (!all && tours.every(({ id }) => types[id] && marks[id])) return;

  const tracks = tours.map(({ id }) =>
    readTracks(readFileSync(`data/${id}.gpx`, 'utf8')).flatMap(({ segments }) =>
      segments.map((points) => points.map((p) => [Number(p.lon), Number(p.lat)])),
    ),
  );
  console.log('Looking up ways and marked trails in OpenStreetMap …');
  const ways = await fetchWays(tracks);
  const matched = tours.map(({ id }, i) => [id, matchWays(tracks[i]!, ways)] as const);
  const toMarked = ({ km, way }: Step): MarkedStep => ({ km, trails: way?.trails ?? [] });
  writeFileSync(TYPES_FILE, formatSections(Object.fromEntries(matched.map(([id, steps]) => [id, waySections(steps)]))));
  writeFileSync(
    MARKS_FILE,
    formatSections(Object.fromEntries(matched.map(([id, steps]) => [id, markSections(steps.map(toMarked))]))),
  );
  writeFileSync(TRAILS_FILE, formatTrails(ways));
  console.log(`Done for ${tours.length} tours`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    await main(process.argv.includes('--all'));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
