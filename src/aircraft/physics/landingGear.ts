import type { FlightConfig, GearPoint } from '../flightConfig';
import { add, clamp, cross, rotate, unrotate, type Quat, type V3 } from './math';

export interface GearContact {
  onGround: boolean;
  compressionM: number;
}

export interface GearResult {
  force: V3; // body
  moment: V3;
  contacts: GearContact[];
}

export interface GearInput {
  positionNed: V3;
  attitude: Quat;
  velocity: V3; // ground-relative, body axes
  rates: V3;
  steer: number; // -1..1
  brake: number; // 0..1
  groundHeightM: number;
}

/** Spring and damper struts with rolling, braking and cornering friction on a flat surface. */
export function landingGear(cfg: FlightConfig, input: GearInput): GearResult {
  let force: V3 = [0, 0, 0];
  let moment: V3 = [0, 0, 0];
  const contacts = cfg.gear.map((g: GearPoint): GearContact => {
    const world = add(input.positionNed, rotate(input.attitude, g.pos));
    const compression = world[2] + input.groundHeightM; // down is positive
    if (compression <= 0) return { onGround: false, compressionM: 0 };

    const vel = rotate(input.attitude, add(input.velocity, cross(input.rates, g.pos)));
    const normal = Math.max(0, g.spring * compression + g.damper * vel[2]);

    const forward = rotate(input.attitude, [1, 0, 0]);
    const heading = Math.atan2(forward[1], forward[0]) + g.steerMaxRad * input.steer;
    const [c, s] = [Math.cos(heading), Math.sin(heading)];
    const vLong = vel[0] * c + vel[1] * s;
    const vLat = -vel[0] * s + vel[1] * c;

    const muRoll = 0.025 + (g.brake ? 0.45 * input.brake : 0);
    // Friction ramps through zero speed so the parked aircraft does not jitter.
    const fLong = -muRoll * normal * clamp(vLong / 0.15, -1, 1);
    const fLat = -0.8 * normal * clamp(vLat / (0.6 + 0.04 * Math.abs(vLong)), -1, 1);

    const f = unrotate(input.attitude, [fLong * c - fLat * s, fLong * s + fLat * c, -normal]);
    force = add(force, f);
    moment = add(moment, cross(g.pos, f));
    return { onGround: true, compressionM: compression };
  });
  return { force, moment, contacts };
}
