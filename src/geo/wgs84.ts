/** WGS84 geodetic <-> ECEF conversions and a local East-North-Up frame. */
export const WGS84_A = 6378137;
export const WGS84_F = 1 / 298.257223563;
const E2 = WGS84_F * (2 - WGS84_F);
const DEG = Math.PI / 180;

export interface Geodetic { latDeg: number; lonDeg: number; heightM: number }
export interface Vec3 { x: number; y: number; z: number }
export interface Enu { east: number; north: number; up: number }

export function geodeticToEcef({ latDeg, lonDeg, heightM }: Geodetic): Vec3 {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  const n = WGS84_A / Math.sqrt(1 - E2 * Math.sin(lat) ** 2);
  return {
    x: (n + heightM) * Math.cos(lat) * Math.cos(lon),
    y: (n + heightM) * Math.cos(lat) * Math.sin(lon),
    z: (n * (1 - E2) + heightM) * Math.sin(lat),
  };
}

/** Position of `target` in the tangent frame at `origin`; keeps render coordinates small. */
export function geodeticToEnu(target: Geodetic, origin: Geodetic): Enu {
  const t = geodeticToEcef(target);
  const o = geodeticToEcef(origin);
  const dx = t.x - o.x;
  const dy = t.y - o.y;
  const dz = t.z - o.z;
  const lat = origin.latDeg * DEG;
  const lon = origin.lonDeg * DEG;
  return {
    east: -Math.sin(lon) * dx + Math.cos(lon) * dy,
    north: -Math.sin(lat) * Math.cos(lon) * dx - Math.sin(lat) * Math.sin(lon) * dy + Math.cos(lat) * dz,
    up: Math.cos(lat) * Math.cos(lon) * dx + Math.cos(lat) * Math.sin(lon) * dy + Math.sin(lat) * dz,
  };
}
