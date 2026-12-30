import type { AircraftDefinition } from '../types';

export const c172s: AircraftDefinition = {
  id: 'c172s',
  name: 'Cessna 172S Skyhawk',
  category: 'piston',
  dimensions: { wingSpanM: 11.0, lengthM: 8.28, heightM: 2.72, wingAreaM2: 16.17 },
  mass: { emptyKg: 767, maxTakeoffKg: 1157 },
  engine: { count: 1, maxPowerKw: 134 },
  source: {
    note: 'Approximate published C172S figures; to be checked against the POH before the flight model uses them.',
    verified: false,
  },
};
