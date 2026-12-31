import type { FlightConfig, Surface } from '../flightConfig';
import { add, clamp, cross, type V3 } from './math';

export interface Deflections {
  /** radians, positive = trailing edge down */
  aileronR: number;
  aileronL: number;
  elevator: number;
  /** radians, positive = trailing edge right */
  rudder: number;
  flapRad: number;
}

export interface AeroInput {
  velocity: V3; // air-relative, body axes
  rates: V3;
  density: number;
  deflections: Deflections;
  slipstream: number;
  heightAboveGroundM: number;
}

export interface AeroResult {
  force: V3;
  moment: V3;
  alphaRad: number;
  betaRad: number;
  stalled: boolean;
}

/** Lift blends from the linear range into a separated flat plate around the stall. */
function coefficients(s: Surface, alpha: number, clMax: number): { cl: number; cd: number; stalled: boolean } {
  const a = alpha - s.zeroLiftRad;
  const stallAngle = clMax / s.liftSlope;
  const excess = Math.abs(a) - stallAngle;
  const blend = clamp(excess / 0.14, 0, 1);
  const plate = 2 * Math.sin(a) * Math.cos(a) * 0.9;
  const linear = clamp(s.liftSlope * a, -clMax, clMax);
  return {
    cl: linear * (1 - blend) + plate * blend,
    cd: s.cd0 + blend * 1.3 * Math.sin(a) ** 2,
    stalled: excess > 0,
  };
}

export function aerodynamics(cfg: FlightConfig, input: AeroInput): AeroResult {
  const { velocity, rates, density, deflections: def } = input;
  let force: V3 = [0, 0, 0];
  let moment: V3 = [0, 0, 0];
  let stalled = false;
  let wingLiftArea = 0;
  let wingArea = 0;

  const [u, v, w] = velocity;
  const speed = Math.hypot(u, v, w);
  const flapShare = def.flapRad / ((cfg.flapStepsDeg.at(-1)! * Math.PI) / 180);
  // Ground effect reduces induced drag close to the runway.
  const hb = Math.max(input.heightAboveGroundM, 0.3) / cfg.wingSpanM;
  const groundEffect = (16 * hb) ** 2 / (1 + (16 * hb) ** 2);

  for (const s of cfg.surfaces) {
    const local = add(velocity, cross(rates, s.pos));
    const side = Math.sign(s.pos[1]) || 1;
    if (s.kind !== 'wing') local[0] += input.slipstream;
    // Unit normal of the surface, towards its "underside".
    const normal: V3 = s.kind === 'fin' ? [0, 1, 0] : [0, side * Math.sin(s.dihedralRad), Math.cos(s.dihedralRad)];
    const un = local[0];
    const wn = local[1] * normal[1] + local[2] * normal[2];
    const q2 = un * un + wn * wn;
    if (q2 < 1e-4) continue;

    let alpha = Math.atan2(wn, un) + s.incidenceRad;
    let clMax = s.clMax;
    let cdExtra = 0;
    if (s.control === 'aileron') alpha += cfg.aileron.effectiveness * (side > 0 ? def.aileronR : def.aileronL);
    if (s.control === 'elevator') alpha += cfg.elevator.effectiveness * def.elevator;
    if (s.control === 'rudder') alpha -= cfg.rudder.effectiveness * def.rudder;
    if (s.kind === 'htail' && wingArea > 0) alpha -= 0.09 * (wingLiftArea / wingArea); // downwash
    let zeroShift = 0;
    if (s.flapped) {
      zeroShift = (cfg.flapDeltaCl * flapShare) / s.liftSlope;
      clMax += cfg.flapDeltaCl * flapShare;
      cdExtra = cfg.flapDeltaCd * flapShare;
    }

    const c = coefficients(s, alpha + zeroShift, clMax);
    let cd = c.cd + cdExtra;
    if (s.kind === 'wing') {
      cd += (groundEffect * c.cl * c.cl) / (Math.PI * cfg.aspectRatio * cfg.oswald);
      wingLiftArea += c.cl * s.areaM2;
      wingArea += s.areaM2;
      stalled ||= c.stalled;
    }

    const V = Math.sqrt(q2);
    const qS = 0.5 * density * q2 * s.areaM2;
    const lift = qS * c.cl;
    const drag = qS * cd;
    const along = (lift * wn) / V - (drag * un) / V;
    const across = (-lift * un) / V - (drag * wn) / V;
    const f: V3 = [along, across * normal[1], across * normal[2]];
    force = add(force, f);
    moment = add(moment, cross(s.pos, f));
  }

  const half = 0.5 * density;
  force = add(force, [
    -half * cfg.fuselage.cdFrontM2 * u * Math.abs(u),
    -half * cfg.fuselage.cdSideM2 * v * Math.abs(v),
    -half * cfg.fuselage.cdTopM2 * w * Math.abs(w),
  ]);
  // Wing section pitching moment.
  moment = add(moment, [0, half * u * Math.abs(u) * cfg.wingAreaM2 * cfg.chordM * (cfg.cm0 - 0.06 * flapShare), 0]);

  return {
    force,
    moment,
    alphaRad: speed > 1 ? Math.atan2(w, u) : 0,
    betaRad: speed > 1 ? Math.asin(clamp(v / speed, -1, 1)) : 0,
    stalled: stalled && speed > 10,
  };
}
