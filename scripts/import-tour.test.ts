import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import tours from '../data/touren.json';
import { cleanGpx, readTracks, tourId, walkingTimes } from './import-tour';

// 1.11 km in 15 min, a break of 1 h, 1.11 km in 15 min
const recording = `<gpx xmlns="http://www.topografix.com/GPX/1/1"><metadata><author><name>Jane</name></author></metadata>
  <wpt lat="1" lon="1"/><trk><name>Tour</name><trkseg>
  <trkpt lat="48.00" lon="7"><ele>100</ele><time>2020-01-01T09:00:00Z</time></trkpt>
  <trkpt lat="48.01" lon="7"><ele>300</ele><time>2020-01-01T09:15:00Z</time></trkpt>
  <trkpt lat="48.01" lon="7"><ele>300</ele><time>2020-01-01T10:15:00Z</time></trkpt>
  <trkpt lat="48.02" lon="7"><time>2020-01-01T10:30:00Z</time></trkpt>
  </trkseg></trk></gpx>`;

const segmentsOf = (gpx: string) => readTracks(gpx)[0]!.segments;

describe('import', () => {
  it('leaves breaks out of the walking time', () => {
    expect(walkingTimes(segmentsOf(recording))).toEqual({ gehzeitMinuten: 30, gesamtzeitMinuten: 90 });
  });

  it('keeps the track and nothing else', () => {
    const cleaned = cleanGpx(segmentsOf(recording));
    expect(cleaned).not.toMatch(/time|2020|Jane|author|wpt/);
    expect(cleaned.match(/<trkpt/g)).toHaveLength(4);
    expect(cleaned.match(/<ele>/g)).toHaveLength(3);
    expect(walkingTimes(segmentsOf(cleaned))).toEqual({});
  });

  it('reads several tracks as separate tours', () => {
    const track = recording.slice(recording.indexOf('<trk>'), recording.indexOf('</gpx>'));
    const tracks = readTracks(recording.replace('</gpx>', `${track.replace('Tour', 'Second')}</gpx>`));
    expect(tracks.map(({ name, segments }) => [name, segments.length])).toEqual([['Tour', 1], ['Second', 1]]);
  });

  it('starts outside of the test environment', () => {
    expect(spawnSync('node', ['scripts/import-tour.ts'], { encoding: 'utf8' }).stderr).toMatch(/^Usage/);
  });

  it('removes dates from file names', () => {
    expect(tourId('/x/2020-01-01_1234567890_Tour - komoot.gpx')).toBe('1234567890');
    expect(tourId('2020-01-01 Petit Ballon.gpx')).toBe('petit-ballon');
    expect(() => tourId('2020-01-01.gpx')).toThrow('rename');
  });
});

// Runs with every build, so that an original recording cannot be published by accident
describe('files in data/', () => {
  const files = readdirSync('data').filter((name) => /\.gpx$/i.test(name));

  it('belong to a tour in touren.json', () => {
    expect(files.sort()).toEqual(tours.map(({ id }) => `${id}.gpx`).sort());
  });

  it.each(files)('%s contains no times or other personal data', (name) => {
    expect(readFileSync(`data/${name}`, 'utf8')).not.toMatch(/<(time|author|metadata|name|desc|cmt)\b/);
  });
});
