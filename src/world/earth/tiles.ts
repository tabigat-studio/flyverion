/** Web Mercator tile maths and elevation sampling. No rendering here, so it can be tested. */
import { geodeticToEnu } from '../../geo/wgs84';
import type { Field, FieldRunway } from '../../geo/airports';

export interface LatLon { latDeg: number; lonDeg: number }
export interface Tile { z: number; x: number; y: number }

const DEG = Math.PI / 180;
const EQUATOR_M = 40_075_017;
export const MAX_ZOOM = 14;
export const ROOT_ZOOM = 9;

export const tileKey = ({ z, x, y }: Tile): string => `${z}/${x}/${y}`;

/** Fractional tile coordinates of a point. */
export function tileOf({ latDeg, lonDeg }: LatLon, z: number): [number, number] {
  const n = 2 ** z;
  const lat = latDeg * DEG;
  return [((lonDeg + 180) / 360) * n, ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n];
}

export function latLonOf(tx: number, ty: number, z: number): LatLon {
  const n = 2 ** z;
  return { latDeg: Math.atan(Math.sinh(Math.PI * (1 - (2 * ty) / n))) / DEG, lonDeg: (((tx / n) * 360 + 360) % 360) - 180 };
}

export const children = ({ z, x, y }: Tile): Tile[] =>
  [0, 1, 2, 3].map((i) => ({ z: z + 1, x: x * 2 + (i % 2), y: y * 2 + (i >> 1) }));

/** East and north of a point in the flat frame of the field. */
export function toLocal(origin: LatLon, p: LatLon): [number, number] {
  const e = geodeticToEnu({ ...p, heightM: 0 }, { ...origin, heightM: 0 });
  return [e.east, e.north];
}

/** Inverse of {@link toLocal}. */
export function fromLocal(origin: LatLon, east: number, north: number): LatLon {
  const mPerLat = 111_320;
  const mPerLon = mPerLat * Math.cos(origin.latDeg * DEG);
  let p = { latDeg: origin.latDeg + north / mPerLat, lonDeg: origin.lonDeg + east / mPerLon };
  for (let i = 0; i < 3; i++) {
    const [e, n] = toLocal(origin, p);
    p = { latDeg: p.latDeg + (north - n) / mPerLat, lonDeg: p.lonDeg + (east - e) / mPerLon };
  }
  return p;
}

export const tileWidthM = (latDeg: number, z: number): number => (EQUATOR_M * Math.cos(latDeg * DEG)) / 2 ** z;

/** Terrarium encoding of the AWS Terrain Tiles. */
export const decodeTerrarium = (r: number, g: number, b: number): number => r * 256 + g + b / 256 - 32768;

/** Samples a square RGBA elevation image into a (segments+1)² grid, rows north to south. */
export function heightGrid(rgba: Uint8ClampedArray, size: number, segments: number): Float32Array {
  const grid = new Float32Array((segments + 1) ** 2);
  for (let row = 0; row <= segments; row++) {
    const py = Math.min(size - 1, Math.round((row / segments) * size));
    for (let col = 0; col <= segments; col++) {
      const px = Math.min(size - 1, Math.round((col / segments) * size));
      const i = (py * size + px) * 4;
      grid[row * (segments + 1) + col] = decodeTerrarium(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    }
  }
  return grid;
}

/**
 * Height of a grid cell at fractions (u east, v south) of the tile, using the same two triangles
 * per cell as the mesh, so that the wheels touch exactly what is drawn.
 */
export function sampleGrid(grid: Float32Array, segments: number, u: number, v: number): number {
  const gx = Math.max(0, Math.min(segments - 1e-6, u * segments));
  const gy = Math.max(0, Math.min(segments - 1e-6, v * segments));
  const col = Math.floor(gx);
  const row = Math.floor(gy);
  const [fx, fy] = [gx - col, gy - row];
  const at = (c: number, r: number): number => grid[r * (segments + 1) + c]!;
  // Diagonal from the north-east to the south-west corner.
  return fx + fy <= 1
    ? at(col, row) + (at(col + 1, row) - at(col, row)) * fx + (at(col, row + 1) - at(col, row)) * fy
    : at(col + 1, row + 1) + (at(col, row + 1) - at(col + 1, row + 1)) * (1 - fx) + (at(col + 1, row) - at(col + 1, row + 1)) * (1 - fy);
}

/** Distance in metres from a point to a runway centre line. */
export function runwayDistance({ start, end }: FieldRunway, east: number, north: number): number {
  const [dx, dy] = [end[0] - start[0], end[1] - start[1]];
  const t = Math.max(0, Math.min(1, ((east - start[0]) * dx + (north - start[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(east - start[0] - t * dx, north - start[1] - t * dy);
}

/**
 * Terrain height relative to the field, metres. Runways are modelled flat at the field elevation,
 * so the ground is levelled around them and blends into the real relief further out.
 */
export function groundHeight(field: Field, elevationM: number, east: number, north: number, flatM = 150): number {
  // The elevation data includes the sea floor; the sea itself is flat.
  const surface = Math.max(elevationM, Math.min(0, field.elevationM));
  let nearest = Infinity;
  for (const r of field.runways) nearest = Math.min(nearest, runwayDistance(r, east, north));
  const t = Math.max(0, Math.min(1, (nearest - flatM) / 450));
  return (surface - field.elevationM) * t * t * (3 - 2 * t);
}
