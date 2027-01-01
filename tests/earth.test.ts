import { describe, expect, it } from 'vitest';
import { fieldFor, TRAINING, type Airport } from '../src/geo/airports';
import {
  children, decodeTerrarium, fromLocal, groundHeight, heightGrid, latLonOf, sampleGrid, tileOf, tileWidthM, toLocal,
} from '../src/world/earth/tiles';

const almaty = { latDeg: 43.3521, lonDeg: 77.0405 };

describe('map tiles', () => {
  it('converts between coordinates and tiles', () => {
    expect(tileOf({ latDeg: 0, lonDeg: 0 }, 1)).toEqual([1, 1]);
    const [x, y] = tileOf(almaty, 14);
    const back = latLonOf(x, y, 14);
    expect(back.latDeg).toBeCloseTo(almaty.latDeg, 8);
    expect(back.lonDeg).toBeCloseTo(almaty.lonDeg, 8);
    expect(children({ z: 9, x: 3, y: 5 })).toContainEqual({ z: 10, x: 7, y: 11 });
    expect(tileWidthM(0, 0)).toBeCloseTo(40_075_017);
  });

  it('inverts the local frame tens of kilometres away', () => {
    const p = fromLocal(almaty, 30_000, -45_000);
    const [east, north] = toLocal(almaty, p);
    expect(east).toBeCloseTo(30_000, 1);
    expect(north).toBeCloseTo(-45_000, 1);
  });

  it('decodes terrarium elevation', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(137, 219, 68)).toBeCloseTo(2523.266, 2);
    const rgba = new Uint8ClampedArray(4 * 4 * 4);
    for (let i = 0; i < rgba.length; i += 4) rgba.set([128, (i / 4) % 4, 0, 255], i);
    expect([...heightGrid(rgba, 4, 2)]).toEqual([0, 2, 3, 0, 2, 3, 0, 2, 3]);
  });

  it('samples the same triangles as the mesh', () => {
    const grid = new Float32Array([0, 10, 20, 100]);
    expect(sampleGrid(grid, 1, 0, 0)).toBe(0);
    expect(sampleGrid(grid, 1, 0.5, 0.5)).toBeCloseTo(15);
    expect(sampleGrid(grid, 1, 0.75, 0.75)).toBeCloseTo(57.5);
  });

  it('levels the ground at runways and follows the relief away from them', () => {
    const airport: Airport = ['TEST', '', 'Test', '', '', almaty.latDeg, almaty.lonDeg, 2000,
      [['09', almaty.latDeg, almaty.lonDeg, '27', almaty.latDeg, almaty.lonDeg + 0.03, 45]]];
    const field = fieldFor(airport, [airport]);
    expect(field.origin).toEqual(almaty);
    expect(groundHeight(field, 900, 500, 100)).toBe(0);
    expect(groundHeight(field, 900, 500, 5000)).toBeCloseTo(900 - field.elevationM);
    const blend = groundHeight(field, 900, 500, 375);
    expect(blend).toBeGreaterThan(0);
    expect(blend).toBeLessThan(900 - field.elevationM);
    // The sea floor is not a valley to fly into.
    expect(groundHeight(field, -3000, 500, 5000)).toBeCloseTo(-field.elevationM);
    expect(TRAINING.origin).toBeUndefined();
  });
});
