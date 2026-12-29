import type { Position } from 'geojson';
import places from '../data/orte.json';
import { formatNumber } from './format';
import { closestPoint, distanceKm, type LngLat } from './geo';

export const PLACE_TYPES = {
  'skc-huette': 'Vereinshütte',
  huette: 'Hütte',
  gipfel: 'Gipfel',
  pass: 'Pass',
  aussicht: 'Aussichtspunkt',
  see: 'See',
  wasserfall: 'Wasserfall',
  einkehr: 'Einkehr',
  parkplatz: 'Parkplatz',
} as const;
export type PlaceType = keyof typeof PLACE_TYPES;

/** An entry of data/orte.json. */
export interface Place {
  typ: PlaceType;
  name: string;
  lat: number;
  lon: number;
  /** Metres */
  hoehe?: number;
  beschreibung?: string;
  link?: string;
}

/** A place that a tour passes. */
export interface Stop {
  place: Place;
  km: number;
}

const ON_ROUTE_KM = 0.075;
/** Lakes are listed by their centre, and paths follow the shore */
const LAKE_KM = 0.25;
const PARKING_KM = 0.5;

export const PLACES = places as Place[];
export const positionOf = ({ lon, lat }: Place): LngLat => [lon, lat];
/** For example "Gipfel · 1.363 m". */
export const placeDetails = ({ typ, hoehe }: Place) =>
  PLACE_TYPES[typ] + (hoehe ? ` · ${formatNumber(hoehe)} m` : '');
export const HUT = PLACES.find(({ typ }) => typ === 'skc-huette')!;

/** Places along a tour. Leaves out the club's hut and car parks, which matter only at the start and end. */
export function stopsAlong(lines: Position[][]): Stop[] {
  return PLACES.filter(({ typ }) => typ !== 'skc-huette' && typ !== 'parkplatz')
    .map((place) => ({ place, closest: closestPoint(lines, positionOf(place)) }))
    .filter(({ place, closest }) => closest.distanceKm <= (place.typ === 'see' ? LAKE_KM : ON_ROUTE_KM))
    .map(({ place, closest }) => ({ place, km: closest.atKm }))
    .sort((a, b) => a.km - b.km);
}

export function parkingNear(position: LngLat): Place | undefined {
  const distance = (place: Place) => distanceKm(positionOf(place), position);
  return PLACES.filter((place) => place.typ === 'parkplatz' && distance(place) <= PARKING_KM).sort(
    (a, b) => distance(a) - distance(b),
  )[0];
}
