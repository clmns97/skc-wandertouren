/** Finds out which marks on the trees lead along a tour. Used by scripts/way-types.ts. */
import type { Position } from 'geojson';
import type { MarkSection } from '../src/trails.ts';

/** A piece of a tour and the marked trails that run along it */
export interface MarkedStep {
  km: number;
  trails: Trail[];
}

export interface Trail {
  symbol: string;
  name?: string;
}

/** Marks missing for less than this are missing in the data, not in the forest */
const GAP_KM = 0.1;
/** Trails that share less than this with the tour only cross it */
const MIN_KM = 0.2;

/**
 * The marks to follow from start to end. Where several trails run together, it takes
 * the one that leads furthest, so that one has to look for a new mark as rarely as possible.
 */
export function markSections(steps: MarkedStep[]): MarkSection[] {
  const ends = steps.map(((km) => (step: MarkedStep) => (km += step.km))(0));
  const startOf = (i: number) => (i > 0 ? ends[i - 1]! : 0);

  // Stretches of the tour on which a mark can be followed
  const stretches: { symbol: string; from: number; to: number }[] = [];
  for (const symbol of new Set(steps.flatMap(({ trails }) => trails.map((trail) => trail.symbol)))) {
    const own: typeof stretches = [];
    steps.forEach(({ trails }, i) => {
      if (!trails.some((trail) => trail.symbol === symbol)) return;
      const last = own.at(-1);
      if (last && startOf(i) - ends[last.to]! < GAP_KM) last.to = i;
      else own.push({ symbol, from: i, to: i });
    });
    stretches.push(...own.filter(({ from, to }) => ends[to]! - startOf(from) >= MIN_KM));
  }

  const sections: { symbol: string | null; from: number; to: number }[] = [];
  for (let i = 0; i < steps.length; ) {
    const here = stretches.filter(({ from, to }) => from <= i && i <= to);
    const best = here.reduce<(typeof here)[number] | null>((a, b) => (a && a.to >= b.to ? a : b), null);
    const next = Math.min(steps.length, ...stretches.map(({ from }) => from).filter((from) => from > i));
    const to = best ? best.to : next - 1;
    const previous = sections.at(-1);
    // Too short to be worth a line of its own
    if (previous && (previous.symbol === (best?.symbol ?? null) || ends[to]! - startOf(i) < MIN_KM)) previous.to = to;
    else sections.push({ symbol: best?.symbol ?? null, from: i, to });
    i = to + 1;
  }
  // The same at the start, where there is no previous one
  if (sections.length > 1 && ends[sections[0]!.to]! < MIN_KM) sections.splice(0, 2, { ...sections[1]!, from: 0 });

  return sections.map(({ symbol, from, to }) => {
    const end = Math.round(ends[to]! * 1000) / 1000;
    const name = symbol && commonName(steps.slice(from, to + 1), symbol);
    return name ? [symbol, end, name] : [symbol, end];
  });
}

/** The name of the trail with this mark, if it applies to most of the steps. */
function commonName(steps: MarkedStep[], symbol: string): string | undefined {
  const lengths = new Map<string, number>();
  let total = 0;
  for (const { km, trails } of steps) {
    total += km;
    const names = new Set(trails.flatMap((trail) => (trail.symbol === symbol && trail.name ? [trail.name] : [])));
    for (const name of names) lengths.set(name, (lengths.get(name) ?? 0) + km);
  }
  const [name, length] = [...lengths].sort((a, b) => b[1] - a[1])[0] ?? ['', 0];
  return length > total / 2 ? name : undefined;
}

export interface MarkedWay {
  /** Symbols, separated by blanks */
  marks: string;
  points: Position[];
}

/** Joins ways with the same marks end to end, so that the map can space the signs evenly. */
export function joinWays(ways: MarkedWay[]): MarkedWay[] {
  const joined = new Set<MarkedWay>();
  const byEnd = new Map<string, Set<MarkedWay>>();
  const endsOf = ({ marks, points }: MarkedWay) => [points[0]!, points.at(-1)!].map((point) => `${marks} ${point.join()}`);
  const add = (way: MarkedWay) => {
    joined.add(way);
    for (const end of endsOf(way)) byEnd.set(end, (byEnd.get(end) ?? new Set()).add(way));
  };
  const remove = (way: MarkedWay) => {
    joined.delete(way);
    for (const end of endsOf(way)) byEnd.get(end)!.delete(way);
  };
  for (let way of ways) {
    for (const atStart of [true, false]) {
      const [start, end] = endsOf(way);
      const other = [...(byEnd.get(atStart ? start! : end!) ?? [])][0];
      if (!other || start === end) continue;
      remove(other);
      const points = atStart ? [...way.points].reverse() : way.points;
      const rest = endsOf(other)[0] === (atStart ? start : end) ? other.points : [...other.points].reverse();
      way = { marks: way.marks, points: [...points, ...rest.slice(1)] };
      // The free end of the first join is now at the start
      if (atStart) way.points.reverse();
    }
    add(way);
  }
  return [...joined];
}
