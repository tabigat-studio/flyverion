import type { Telemetry } from '../aircraft/physics/flightModel';
import { clamp, type V3 } from '../aircraft/physics/math';
import type { ControlState } from './state';

/**
 * Beginner aid and test pilot: the stick commands bank and pitch attitude instead of surface deflection.
 * It only writes the same control inputs a pilot would; the physics is unchanged.
 */
export function assist(input: ControlState, t: Telemetry, rates: V3): ControlState {
  // Tail strike protection while rotating and flaring: the tail touches at about 14° of pitch.
  const ceiling = (9 - t.pitchDeg) * 0.15 - rates[1] * 0.9;
  if (t.onGround) {
    return { ...input, pitch: clamp(Math.min(input.pitch + input.trim * 0.5, ceiling), -1, 1), trim: 0 };
  }
  const targetBank = input.roll * 30;
  // Close to the ground a released stick flares: the nose is held a few degrees higher.
  const flare = clamp((5 - t.heightAglM) / 5, 0, 1) * (t.verticalSpeedFpm < 0 ? 4 : 0);
  const targetPitch = clamp(3 + flare + input.pitch * 12 + input.trim * 8, -10, t.heightAglM < 3 ? 9 : 15);
  // Protects against the stall: no more nose-up demand at high angle of attack.
  const limit = t.alphaDeg > 11 ? (t.alphaDeg - 11) * 0.12 : 0;
  return {
    ...input,
    trim: 0,
    roll: clamp((targetBank - t.rollDeg) * 0.04 - rates[0] * 0.5, -1, 1),
    pitch: clamp((targetPitch - t.pitchDeg) * 0.07 - rates[1] * 0.9 + Math.abs(Math.sin((t.rollDeg * Math.PI) / 180)) * 0.2 - limit, -1, 1),
    yaw: clamp(input.yaw + t.betaDeg * 0.08 - rates[2] * 0.3, -1, 1),
  };
}
