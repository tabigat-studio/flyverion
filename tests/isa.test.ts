import { describe, expect, it } from 'vitest';
import { isa } from '../src/atmosphere/isa';

describe('ISA', () => {
  // Reference values: ICAO standard atmosphere tables.
  it.each([
    [0, 288.15, 101325, 1.225],
    [5000, 255.65, 54020, 0.7361],
    [11000, 216.65, 22632, 0.3639],
    [15000, 216.65, 12045, 0.1937],
  ])('matches tables at %i m', (h, t, p, rho) => {
    const air = isa(h);
    expect(air.temperatureK).toBeCloseTo(t, 2);
    expect(Math.abs(air.pressurePa - p) / p).toBeLessThan(0.001);
    expect(Math.abs(air.densityKgM3 - rho) / rho).toBeLessThan(0.001);
  });

  it('rejects invalid altitude', () => {
    expect(() => isa(Number.NaN)).toThrow(RangeError);
    expect(() => isa(30000)).toThrow(RangeError);
  });
});
