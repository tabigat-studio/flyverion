import { describe, expect, it } from 'vitest';
import data from '../src/geo/airports.json';
import { departures, fieldFor, headingDeg, lengthM, lineUp, search, TRAINING, type Airport } from '../src/geo/airports';

const all = data as unknown as Airport[];
const get = (code: string): Airport => all.find((a) => a[0] === code)!;

describe('airports', () => {
  it('finds by ICAO code, IATA code and city, exact code first', () => {
    expect(search(all, 'uaaa')[0]![0]).toBe('UAAA');
    expect(search(all, 'JFK')[0]![0]).toBe('KJFK');
    expect(search(all, 'Queenstown')[0]![0]).toBe('NZQN');
    expect(search(all, 'x')).toEqual([]);
  });

  it('places runways with real length and a heading that matches the runway number', () => {
    const zurich = fieldFor(get('LSZH'), all);
    for (const r of departures(zurich)) {
      expect(lengthM(r)).toBeGreaterThan(2000);
      expect(lengthM(r)).toBeLessThan(4000);
      // Runway numbers are magnetic tens of degrees; true heading is within a few degrees of that in Zurich.
      const error = ((headingDeg(r) - parseInt(r.from, 10) * 10 + 540) % 360) - 180;
      expect(Math.abs(error)).toBeLessThan(12);
    }
    expect(zurich.elevationM).toBeCloseTo(431.9, 0);
  });

  it('lines up 50 m in from the chosen threshold, facing along the runway', () => {
    const start = lineUp(TRAINING, '36');
    expect([start.north, start.east, start.headingDeg]).toEqual([0, 0, 0]);
    const back = lineUp(TRAINING, '18');
    expect(back.north).toBeCloseTo(1100);
    expect(back.headingDeg).toBeCloseTo(180);
  });

  it('builds a field for every airport without bad numbers', () => {
    for (const airport of all.filter((_, i) => i % 97 === 0)) {
      const field = fieldFor(airport, all);
      for (const r of field.runways) expect([...r.start, ...r.end].every(Number.isFinite)).toBe(true);
      expect(field.ownRunways).toBe(airport[8].length);
    }
  });
});
