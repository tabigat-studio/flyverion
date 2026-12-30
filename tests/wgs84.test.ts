import { Cartesian3 } from 'cesium';
import { describe, expect, it } from 'vitest';
import { geodeticToEcef, geodeticToEnu } from '../src/geo/wgs84';

describe('WGS84', () => {
  it.each([
    [0, 0, 0],
    [43.352, 77.04, 681],
    [-33.95, 151.18, 6],
    [64.13, -21.94, 10000],
    [90, 0, 0],
  ])('agrees with CesiumJS at %f, %f', (latDeg, lonDeg, heightM) => {
    const ours = geodeticToEcef({ latDeg, lonDeg, heightM });
    const cesium = Cartesian3.fromDegrees(lonDeg, latDeg, heightM);
    expect(ours.x).toBeCloseTo(cesium.x, 3);
    expect(ours.y).toBeCloseTo(cesium.y, 3);
    expect(ours.z).toBeCloseTo(cesium.z, 3);
  });

  it('builds an East-North-Up frame', () => {
    const origin = { latDeg: 45, lonDeg: 10, heightM: 100 };
    const north = geodeticToEnu({ latDeg: 45.001, lonDeg: 10, heightM: 100 }, origin);
    const east = geodeticToEnu({ latDeg: 45, lonDeg: 10.001, heightM: 100 }, origin);
    const up = geodeticToEnu({ ...origin, heightM: 600 }, origin);
    expect(north.north).toBeCloseTo(111.13, 1);
    expect(Math.abs(north.east)).toBeLessThan(0.001);
    expect(east.east).toBeCloseTo(78.85, 1);
    expect(up.up).toBeCloseTo(500, 6);
  });
});
