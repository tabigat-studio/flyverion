import type { FlightConfig, Surface } from '../flightConfig';

const DEG = Math.PI / 180;

function wing(side: 1 | -1): Surface[] {
  // Four strips per half wing so that stall and roll damping vary along the span.
  const strips: Array<[number, number, number, Partial<Surface>]> = [
    [1.0, 2.20, 1.5, { flapped: true }],
    [2.4, 2.05, 1.0, { flapped: true }],
    [3.7, 2.00, 0.0, { control: 'aileron' }],
    [4.85, 1.835, -1.2, { control: 'aileron' }],
  ];
  return strips.map(([y, areaM2, incidence, extra], i) => ({
    name: `wing${side > 0 ? 'R' : 'L'}${i}`,
    pos: [-0.02, side * y, -0.93],
    areaM2,
    incidenceRad: incidence * DEG,
    dihedralRad: 1.7 * DEG,
    zeroLiftRad: -2 * DEG,
    liftSlope: 4.9,
    // The inner wing stalls first, so roll control survives into the stall.
    clMax: [1.5, 1.52, 1.62, 1.66][i]!,
    cd0: 0.009,
    kind: 'wing',
    ...extra,
  }));
}

/**
 * Cessna 172S. Masses, dimensions, engine and prop diameter follow the published POH/type data.
 * Inertias are literature values for the C172 (Roskam) and aerodynamic coefficients are engineering
 * estimates tuned against POH performance (tests/flight.test.ts). This is not certified flight data.
 */
export const c172sFlight: FlightConfig = {
  massKg: 1111,
  inertia: { x: 1285, y: 1825, z: 2667 },
  wingSpanM: 11,
  wingAreaM2: 16.17,
  aspectRatio: 7.45,
  oswald: 0.77,
  cm0: -0.04,
  chordM: 1.49,
  fuselage: { cdFrontM2: 0.34, cdSideM2: 2.6, cdTopM2: 3.0 },
  surfaces: [
    ...wing(1),
    ...wing(-1),
    { name: 'htailR', pos: [-4.75, 0.85, -0.2], areaM2: 1.7, incidenceRad: -2.5 * DEG, dihedralRad: 0, zeroLiftRad: 0, liftSlope: 3.9, clMax: 1.2, cd0: 0.008, kind: 'htail', control: 'elevator' },
    { name: 'htailL', pos: [-4.75, -0.85, -0.2], areaM2: 1.7, incidenceRad: -2.5 * DEG, dihedralRad: 0, zeroLiftRad: 0, liftSlope: 3.9, clMax: 1.2, cd0: 0.008, kind: 'htail', control: 'elevator' },
    { name: 'fin', pos: [-4.7, 0, -0.85], areaM2: 1.7, incidenceRad: 0, dihedralRad: 0, zeroLiftRad: 0, liftSlope: 3.1, clMax: 1.2, cd0: 0.008, kind: 'fin', control: 'rudder' },
  ],
  aileron: { maxUpRad: 20 * DEG, maxDownRad: 15 * DEG, effectiveness: 0.45 },
  elevator: { maxUpRad: 28 * DEG, maxDownRad: 23 * DEG, effectiveness: 0.55 },
  rudder: { maxUpRad: 16 * DEG, maxDownRad: 16 * DEG, effectiveness: 0.5 },
  flapStepsDeg: [0, 10, 20, 30],
  flapDeltaCl: 0.75,
  flapDeltaCd: 0.07,
  engine: { maxPowerW: 134000, ratedRpm: 2700, idleRpm: 650, inertia: 1.7 },
  prop: { diameterM: 1.93, ct: [0.1, -0.028, -0.058], cp: [0.059, 0.004, -0.034] },
  gear: [
    { name: 'nose', pos: [1.35, 0, 1.25], spring: 26000, damper: 3200, steerMaxRad: 10 * DEG, brake: false },
    { name: 'mainR', pos: [-0.3, 1.27, 1.25], spring: 42000, damper: 5600, steerMaxRad: 0, brake: true },
    { name: 'mainL', pos: [-0.3, -1.27, 1.25], spring: 42000, damper: 5600, steerMaxRad: 0, brake: true },
  ],
  structure: [
    [2.2, 0, 0.45], [2.19, 0, 0.96], [0.3, 5.5, -1.05], [0.3, -5.5, -1.05], [-5.5, 0, -0.1], [-4.8, 1.7, -0.2], [-4.8, -1.7, -0.2], [0, 0, 0.62], [-5.1, 0, -1.45],
  ],
  maxSinkOnTouchdownMs: 4,
};
