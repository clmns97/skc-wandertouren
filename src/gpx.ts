import { gpx } from '@tmcw/togeojson';
import type { Feature, Position } from 'geojson';
import { distanceKm, toLngLat, type LngLat } from './geo';
import { HUT, positionOf, stopsAlong, type Stop } from './places';


/** A track point with its distance from the start of the route. */
export interface ProfilePoint {
  km: number;
  elevation: number;
  /** Slope at this point in percent, negative downhill */
  slope: number;
  lngLat: LngLat;
  /** Number of the track segment; points of different segments are not connected */
  segment: number;
}

interface RouteStats {
  /** Kilometres */
  length: number;
  /** Metres */
  elevationGain: number;
  elevationLoss: number;
  /** null if the file contains no elevation data */
  minElevation: number | null;
  maxElevation: number | null;
  start: LngLat;
  end: LngLat;
  isLoop: boolean;
  profile: ProfilePoint[];
}

/** The keys are also used in the address of the page. */
export const CATEGORIES = {
  'ab-der-huette': 'Ab der Hütte',
  'mit-anfahrt': 'Mit Anfahrt',
} as const;
export type Category = keyof typeof CATEGORIES;

type Difficulty = 'leicht' | 'mittel' | 'schwer';

/** A tour in data/touren.json. Its track is in data/<id>.gpx. Empty values are ignored. */
export interface RouteInfo {
  id: string;
  titel?: string;
  /** Tours with the same group are variants of each other and share a card in the overview */
  gruppe?: string;
  /** Name of this variant, which needs a group */
  variante?: string;
  beschreibung?: string;
  schwierigkeit?: Difficulty | '';
  /** Planned in advance, so its walking time is an estimate */
  geplant?: boolean;
  /** Saved by the import script, because the published files contain no times */
  gehzeitMinuten?: number;
  gesamtzeitMinuten?: number;
}

export interface Route extends RouteStats {
  id: string;
  name: string;
  group: string | null;
  variant: string | null;
  description: string;
  difficulty: Difficulty | null;
  category: Category;
  endsAtHut: boolean;
  stops: Stop[];
  /** Without breaks */
  walkingMinutes: number;
  /** The walking time was not recorded on a real hike */
  timeEstimated: boolean;
  totalMinutes: number | null;
  /** Coordinates of each track segment */
  lines: Position[][];
  gpxUrl: string;
  /** Tells the tour apart on the map and in the list */
  color: string;
}

/** The colour depends on the other tours. */
export type UncolouredRoute = Omit<Route, 'color'>;

/** Start and end closer than this make a loop, and a start this close to the hut begins there */
const SAME_PLACE_KM = 0.3;
/** Slope is measured over this distance, because single GPS points are too noisy */
const SLOPE_WINDOW_KM = 0.1;


/** Track segments of a feature. Waypoints have none. */
function toLines({ geometry }: Feature): Position[][] {
  if (geometry?.type === 'LineString') return [geometry.coordinates];
  return geometry?.type === 'MultiLineString' ? geometry.coordinates : [];
}

/** Fills in the slope, measured across a window around each point. */
function addSlopes(profile: ProfilePoint[]) {
  let from = 0;
  let to = 0;
  for (const point of profile) {
    while (point.km - profile[from]!.km > SLOPE_WINDOW_KM / 2) from++;
    while (to < profile.length - 1 && profile[to]!.km - point.km < SLOPE_WINDOW_KM / 2) to++;
    // Where points are sparse, reach back one more so that the window is never empty
    const a = profile[Math.max(0, from - 1)]!;
    const b = profile[to]!;
    const metres = (b.km - a.km) * 1000;
    point.slope = metres > 0 ? ((b.elevation - a.elevation) / metres) * 100 : 0;
  }
}

function calculateStats(lines: Position[][]): RouteStats {
  const points = lines.flat();
  if (points.length === 0) throw new Error('GPX file contains no track or route');

  let km = 0;
  let gain = 0;
  let loss = 0;
  let previousElevation: number | null = null;
  const profile: ProfilePoint[] = [];

  lines.forEach((line, segment) => {
    line.forEach((point, i) => {
      // The gap between two segments was not recorded, so it does not count as distance
      if (i > 0) km += distanceKm(line[i - 1]!, point);

      const elevation = point[2];
      if (elevation === undefined || !Number.isFinite(elevation)) return;
      if (previousElevation !== null) {
        gain += Math.max(0, elevation - previousElevation);
        loss += Math.max(0, previousElevation - elevation);
      }
      previousElevation = elevation;
      profile.push({ km, elevation, slope: 0, lngLat: toLngLat(point), segment });
    });
  });
  addSlopes(profile);

  const elevations = profile.map((p) => p.elevation);
  const start = toLngLat(points[0]!);
  const end = toLngLat(points.at(-1)!);
  const hasElevation = profile.length > 0;

  return {
    length: Math.round(km * 100) / 100,
    elevationGain: Math.round(gain),
    elevationLoss: Math.round(loss),
    minElevation: hasElevation ? Math.round(Math.min(...elevations)) : null,
    maxElevation: hasElevation ? Math.round(Math.max(...elevations)) : null,
    start,
    end,
    isLoop: distanceKm(start, end) < SAME_PLACE_KM,
    profile,
  };
}

/**
 * Walking time without breaks after DIN 33466, as used for signposts: 4 km, 300 m up
 * or 500 m down take an hour each. The shorter of the times for distance and height
 * counts half. Rounded to 5 minutes.
 */
function estimateMinutes({ length, elevationGain, elevationLoss }: RouteStats): number {
  const distance = length / 4;
  const height = elevationGain / 300 + elevationLoss / 500;
  const hours = Math.max(distance, height) + Math.min(distance, height) / 2;
  return Math.round((hours * 60) / 5) * 5;
}

/** `fallbackName` is shown until the tour has a title. */
export function parseRoute(
  gpxText: string,
  gpxUrl: string,
  info: RouteInfo,
  fallbackName: string,
): UncolouredRoute {
  const doc = new DOMParser().parseFromString(gpxText, 'text/xml');
  const parserError = doc.querySelector('parsererror');
  if (parserError) throw new Error(`Invalid GPX: ${parserError.textContent}`);

  const lines = gpx(doc).features.flatMap(toLines);
  const stats = calculateStats(lines);
  return {
    id: info.id,
    name: info.titel || fallbackName,
    group: info.gruppe || null,
    variant: info.variante || null,
    description: info.beschreibung ?? '',
    difficulty: info.schwierigkeit || null,
    walkingMinutes: info.gehzeitMinuten ?? estimateMinutes(stats),
    timeEstimated: info.geplant || !info.gehzeitMinuten,
    totalMinutes: info.gesamtzeitMinuten ?? null,
    category: distanceKm(stats.start, positionOf(HUT)) < SAME_PLACE_KM ? 'ab-der-huette' : 'mit-anfahrt',
    endsAtHut: distanceKm(stats.end, positionOf(HUT)) <= SAME_PLACE_KM,
    stops: stopsAlong(lines),
    ...stats,
    lines,
    gpxUrl,
  };
}
