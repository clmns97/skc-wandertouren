/**
 * Adds GPX files to the site without personal data:
 *
 *   npm run import -- ~/Downloads/tour.gpx [more.gpx …] [--geplant]
 *
 * Only the track itself (position and elevation) is written to data/. The walking
 * time is calculated from the timestamps first and saved in data/touren.json.
 * A file with several tracks, as exported from Garmin Explore, becomes one tour each.
 */
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';
import { distanceKm } from '../src/geo.ts';
import type { RouteInfo } from '../src/gpx.ts';
import type { WaySection } from '../src/ways.ts';

/** Anything slower counts as a break */
const MIN_WALKING_KMH = 1;

interface TrackPoint {
  lat: string;
  lon: string;
  ele: string | undefined;
  time: number;
}

/** Komoot puts its tour number into the file name. Other files use their name, without any date. */
export function tourId(path: string): string {
  const name = basename(path).replace(/\.gpx$/i, '');
  const komootNumber = name.match(/(?:^|_)(\d{6,})(?:_|$)/)?.[1];
  const slug = name
    .replace(/\d{4}-\d{2}-\d{2}/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, '-')
    .replace(/^-|-$/g, '');
  const id = komootNumber ?? slug;
  if (!id) throw new Error(`${path}: please rename the file, its name contains only a date`);
  return id;
}

interface Track {
  name: string;
  segments: TrackPoint[][];
}

export function readTracks(gpxText: string): Track[] {
  const doc = new (new JSDOM().window.DOMParser)().parseFromString(gpxText, 'text/xml');
  return [...doc.querySelectorAll('trk, rte')]
    .map((track) => ({
      name: track.querySelector(':scope > name')?.textContent?.trim() ?? '',
      segments: readSegments(track),
    }))
    .filter(({ segments }) => segments.length > 0);
}

function readSegments(track: Element): TrackPoint[][] {
  return (track.localName === 'rte' ? [track] : [...track.querySelectorAll('trkseg')])
    .map((segment) =>
      [...segment.querySelectorAll('trkpt, rtept')].map((point) => ({
        lat: point.getAttribute('lat')!,
        lon: point.getAttribute('lon')!,
        ele: point.querySelector('ele')?.textContent?.trim(),
        time: Date.parse(point.querySelector('time')?.textContent ?? ''),
      })),
    )
    .filter((points) => points.length > 1);
}

/** Minutes with and without breaks, or nothing if the file contains no times. */
export function walkingTimes(segments: TrackPoint[][]): { gehzeitMinuten?: number; gesamtzeitMinuten?: number } {
  let walking = 0;
  for (const points of segments) {
    for (let i = 1; i < points.length; i++) {
      const [a, b] = [points[i - 1]!, points[i]!];
      const hours = (b.time - a.time) / 3_600_000;
      const km = distanceKm([Number(a.lon), Number(a.lat)], [Number(b.lon), Number(b.lat)]);
      if (hours > 0 && km / hours >= MIN_WALKING_KMH) walking += hours;
    }
  }
  if (walking === 0) return {};
  const times = segments.flat().map((p) => p.time);
  return {
    gehzeitMinuten: Math.round(walking * 60),
    gesamtzeitMinuten: Math.round((times.at(-1)! - times[0]!) / 60_000),
  };
}

/** Writes a new file with nothing but the track, so that no other data can slip through. */
export function cleanGpx(segments: TrackPoint[][]): string {
  const lines = segments.map((points) => {
    const inner = points.map(
      ({ lat, lon, ele }) => `<trkpt lat="${lat}" lon="${lon}">${ele ? `<ele>${ele}</ele>` : ''}</trkpt>`,
    );
    return `<trkseg>\n${inner.join('\n')}\n</trkseg>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="SKC Wandertouren" xmlns="http://www.topografix.com/GPX/1/1">
<trk>
${lines.join('\n')}
</trk>
</gpx>
`;
}

/** The content of data/wegtypen.json or data/wegzeichen.json, with one line per tour. */
export function formatSections(tours: Record<string, unknown[]>): string {
  const lines = Object.entries(tours).map(([id, sections]) => `  ${JSON.stringify(id)}: ${JSON.stringify(sections)}`);
  return lines.length > 0 ? `{\n${lines.join(',\n')}\n}\n` : '{}\n';
}

function main(args: string[]) {
  const planned = args.includes('--geplant');
  const files = args.filter((arg) => !arg.startsWith('--'));
  if (files.length === 0) throw new Error('Usage: npm run import -- <file.gpx> [--geplant]');

  const data = new URL('../data/', import.meta.url);
  const listFile = new URL('touren.json', data);
  const tours: RouteInfo[] = JSON.parse(readFileSync(listFile, 'utf8'));
  const wayTypesFile = new URL('wegtypen.json', data);
  const wayTypes: Record<string, WaySection[]> = JSON.parse(readFileSync(wayTypesFile, 'utf8'));

  for (const file of files) {
    const tracks = readTracks(readFileSync(file, 'utf8'));
    if (tracks.length === 0) throw new Error(`${file}: contains no track`);

    tracks.forEach(({ name, segments }, i) => {
      const id = tracks.length > 1 ? `${tourId(file)}-${i + 1}` : tourId(file);
      const times = walkingTimes(segments);
      // The breaks of a planned tour are made up, like its other times
      if (planned) delete times.gesamtzeitMinuten;

      const known = tours.find((tour) => tour.id === id);
      if (known) Object.assign(known, times);
      else tours.push({ id, titel: '', beschreibung: '', schwierigkeit: '', ...(planned && { geplant: true }), ...times });

      const target = new URL(`${id}.gpx`, data);
      const verb = existsSync(target) ? 'Updated' : 'Added';
      writeFileSync(target, cleanGpx(segments));
      // These belong to the old track, so npm run enrich has to make them again
      rmSync(new URL(`previews/${id}.webp`, data), { force: true });
      delete wayTypes[id];
      console.log(`${verb} data/${id}.gpx from "${name}". Set its title and description in data/touren.json.`);
    });
    writeFileSync(listFile, `${JSON.stringify(tours, null, 2)}\n`);
    writeFileSync(wayTypesFile, formatSections(wayTypes));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
