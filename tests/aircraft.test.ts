import { describe, expect, it } from 'vitest';
import { c172s } from '../src/aircraft/definitions/c172s';
import { AircraftRegistry, validateAircraft } from '../src/aircraft/registry';

describe('AircraftRegistry', () => {
  it('registers and returns an aircraft', () => {
    const registry = new AircraftRegistry();
    registry.register(c172s);
    expect(registry.get('c172s')).toBe(c172s);
    expect(registry.list()).toHaveLength(1);
  });

  it('rejects duplicates and unknown ids', () => {
    const registry = new AircraftRegistry();
    registry.register(c172s);
    expect(() => registry.register(c172s)).toThrow(/already/);
    expect(() => registry.get('a320')).toThrow(/Unknown/);
  });

  it('reports invalid data', () => {
    expect(validateAircraft({ ...c172s, category: 'glider' })).toContain('a glider has no engine');
    expect(validateAircraft({ ...c172s, mass: { emptyKg: 900, maxTakeoffKg: 800 } })).toContain('MTOW must exceed empty mass');
  });
});
