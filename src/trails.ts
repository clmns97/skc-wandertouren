import wegzeichen from '../data/wegzeichen.json';

/** A mark to follow, the kilometre of the tour up to which it leads, and the name of the trail. No mark is known where it is null. */
export type MarkSection = [symbol: string | null, endKm: number, name?: string];

/** Empty if scripts/way-types.ts has not run for the tour. */
export const markSectionsOf = (routeId: string) =>
  (wegzeichen as unknown as Record<string, MarkSection[]>)[routeId] ?? [];
