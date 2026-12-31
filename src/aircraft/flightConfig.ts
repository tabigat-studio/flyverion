/** Per-type physical configuration. A new aeroplane adds its own file; the solver is shared. */
export interface GearPoint {
  name: string;
  /** Tyre contact point from the CG, body axes: x forward, y right, z down (m). */
  pos: [number, number, number];
  spring: number;
  damper: number;
  steerMaxRad: number;
  brake: boolean;
}

export interface ControlSurface {
  maxUpRad: number;
  maxDownRad: number;
  /** Change of section angle of attack per radian of deflection. */
  effectiveness: number;
}

export interface Surface {
  name: string;
  /** Aerodynamic centre from the CG, body axes (m). */
  pos: [number, number, number];
  areaM2: number;
  incidenceRad: number;
  dihedralRad: number;
  zeroLiftRad: number;
  liftSlope: number;
  clMax: number;
  cd0: number;
  kind: 'wing' | 'htail' | 'fin';
  control?: 'aileron' | 'elevator' | 'rudder';
  flapped?: boolean;
}

export interface FlightConfig {
  massKg: number;
  inertia: { x: number; y: number; z: number };
  wingSpanM: number;
  wingAreaM2: number;
  aspectRatio: number;
  oswald: number;
  cm0: number;
  chordM: number;
  fuselage: { cdFrontM2: number; cdSideM2: number; cdTopM2: number };
  surfaces: Surface[];
  aileron: ControlSurface;
  elevator: ControlSurface;
  rudder: ControlSurface;
  flapStepsDeg: number[];
  /** Section lift added and drag area added at full flap. */
  flapDeltaCl: number;
  flapDeltaCd: number;
  engine: { maxPowerW: number; ratedRpm: number; idleRpm: number; inertia: number };
  prop: { diameterM: number; ct: [number, number, number]; cp: [number, number, number] };
  gear: GearPoint[];
  /** Points that must never touch the ground. */
  structure: [number, number, number][];
  maxSinkOnTouchdownMs: number;
}
