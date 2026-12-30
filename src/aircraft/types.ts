export type AircraftCategory = 'piston' | 'airliner' | 'glider';

/** Static data of one aircraft type. SI units only. */
export interface AircraftDefinition {
  id: string;
  name: string;
  category: AircraftCategory;
  dimensions: { wingSpanM: number; lengthM: number; heightM: number; wingAreaM2: number };
  mass: { emptyKg: number; maxTakeoffKg: number };
  /** null for gliders. */
  engine: { count: number; maxPowerKw?: number; maxThrustKn?: number } | null;
  /** Where the numbers come from and whether they were checked against it. */
  source: { note: string; verified: boolean };
}
