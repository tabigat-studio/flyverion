/** Real airports and runways from OurAirports (public domain), placed on a flat local plane. */
import { geodeticToEnu } from './wgs84';

/** le ident, lat, lon, he ident, lat, lon, width in metres. */
export type RawRunway = [string, number, number, string, number, number, number];
/** code, IATA, name, city, country, lat, lon, elevation in feet, runways. */
export type Airport = [string, string, string, string, string, number, number, number, RawRunway[]];

/** Local metres: x east, z north. `from` and `to` are the painted numbers at each end. */
export interface FieldRunway { from: string; to: string; start: [number, number]; end: [number, number]; width: number }

export interface Field {
  /** Empty for the fictional training field. */
  code: string;
  name: string;
  /** Where the local frame sits on Earth. The fictional training field has none. */
  origin?: { latDeg: number; lonDeg: number };
  elevationM: number;
  /** Runways of the chosen airport come first. */
  runways: FieldRunway[];
  ownRunways: number;
}

export const TRAINING: Field = {
  code: '', name: 'Учебное поле', elevationM: 0, ownRunways: 1,
  runways: [{ from: '36', to: '18', start: [0, -50], end: [0, 1150], width: 30 }],
};

const NEIGHBOUR_M = 15_000;

export function fieldFor(airport: Airport, all: Airport[]): Field {
  const [code, , name, , , lat, lon, elevationFt] = airport;
  const origin = { latDeg: lat, lonDeg: lon, heightM: 0 };
  const local = (latDeg: number, lonDeg: number): [number, number] => {
    const p = geodeticToEnu({ latDeg, lonDeg, heightM: 0 }, origin);
    return [p.east, p.north];
  };
  const runways = (a: Airport): FieldRunway[] => a[8].map(([from, lat1, lon1, to, lat2, lon2, width]) => (
    { from, to, start: local(lat1, lon1), end: local(lat2, lon2), width }));
  const own = runways(airport);
  // Nearby airports are drawn too, so there is somewhere to fly to.
  const near = all.filter((a) => a !== airport && Math.abs(a[5] - lat) < 0.2 && Math.hypot(...local(a[5], a[6])) < NEIGHBOUR_M);
  return { code, name, origin: { latDeg: lat, lonDeg: lon }, elevationM: elevationFt * 0.3048, runways: [...own, ...near.flatMap(runways)], ownRunways: own.length };
}

export const lengthM = (r: FieldRunway): number => Math.hypot(r.end[0] - r.start[0], r.end[1] - r.start[1]);
/** True heading from start to end, degrees. */
export const headingDeg = (r: FieldRunway): number =>
  ((Math.atan2(r.end[0] - r.start[0], r.end[1] - r.start[1]) * 180) / Math.PI + 360) % 360;

const reversed = (r: FieldRunway): FieldRunway => ({ from: r.to, to: r.from, start: r.end, end: r.start, width: r.width });

/** Runway ends of the chosen airport, longest runway first. */
export function departures(field: Field): FieldRunway[] {
  return field.runways.slice(0, field.ownRunways).sort((a, b) => lengthM(b) - lengthM(a)).flatMap((r) => [r, reversed(r)]);
}

/** Where the aircraft stands before take-off: a short way in from the chosen threshold. */
export function lineUp(field: Field, ident: string): { runway: FieldRunway; north: number; east: number; headingDeg: number } {
  const ends = departures(field);
  const runway = ends.find((r) => r.from === ident) ?? ends[0]!;
  const heading = headingDeg(runway);
  const rad = (heading * Math.PI) / 180;
  return { runway, east: runway.start[0] + 50 * Math.sin(rad), north: runway.start[1] + 50 * Math.cos(rad), headingDeg: heading };
}

/** Exact code first, then codes that start with the text, then names and cities. */
export function search(all: Airport[], text: string, limit = 8): Airport[] {
  const q = text.trim().toLowerCase();
  if (q.length < 2) return [];
  const score = (a: Airport): number => {
    const code = a[0].toLowerCase();
    if (code === q || a[1].toLowerCase() === q) return 0;
    if (a[3].toLowerCase() === q) return 1;
    if (code.startsWith(q)) return 2;
    return a[2].toLowerCase().includes(q) || a[3].toLowerCase().includes(q) ? 3 : -1;
  };
  // The list is ordered by airport size, and the sort keeps that order within one score.
  return all.map((a) => [score(a), a] as const).filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, a]) => a);
}

export const loadAirports = async (): Promise<Airport[]> => (await import('./airports.json')).default as unknown as Airport[];
