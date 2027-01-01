import type { FlightConfig } from '../flightConfig';
import { clamp } from './math';

const SEA_LEVEL_DENSITY = 1.225;

export interface EngineState {
  rpm: number;
  running: boolean;
  /** Seconds of starter left. */
  cranking: number;
}

/** Piston engine driving a fixed-pitch propeller. RPM follows the torque balance. */
export class AircraftEngine {
  state: EngineState = { rpm: 0, running: false, cranking: 0 };
  constructor(private readonly cfg: FlightConfig) {}

  start(): void {
    if (!this.state.running) this.state.cranking = 1.5;
  }
  stop(): void {
    this.state.running = false;
    this.state.cranking = 0;
  }

  /** Advances RPM and returns propeller thrust (N) and reaction torque (Nm). */
  step(dt: number, throttle: number, airspeed: number, density: number): { thrustN: number; torqueNm: number } {
    const { engine, prop } = this.cfg;
    const s = this.state;
    const n = s.rpm / 60;
    const d = prop.diameterM;
    const j = clamp(n > 1 ? airspeed / (n * d) : 2, 0, 1.4);
    const poly = (c: [number, number, number]): number => c[0] + c[1] * j + c[2] * j * j;
    const thrustN = s.rpm > 60 ? poly(prop.ct) * density * n * n * d ** 4 : 0;
    const propTorque = s.rpm > 1 ? (Math.max(poly(prop.cp), 0.008) * density * n * n * d ** 5) / (2 * Math.PI) : 0;

    const omega = (s.rpm * Math.PI) / 30;
    const ratedOmega = (engine.ratedRpm * Math.PI) / 30;
    let torque = -8 - 0.02 * omega; // friction
    if (s.running) {
      const altitudeFactor = clamp(1.132 * (density / SEA_LEVEL_DENSITY) - 0.132, 0, 1.1);
      const full = (engine.maxPowerW / ratedOmega) * altitudeFactor;
      const idleShare = 0.065 + 0.00045 * Math.max(0, engine.idleRpm - s.rpm);
      // Full torque fades out above the red line.
      const limiter = clamp(1 - (s.rpm - engine.ratedRpm) / 250, 0, 1);
      torque += full * (idleShare + (1 - idleShare) * clamp(throttle, 0, 1)) * limiter;
    }
    if (s.cranking > 0) {
      s.cranking -= dt;
      if (s.rpm < 350) torque += 90;
      if (s.cranking <= 0) s.running = true;
    }
    const next = omega + ((torque - propTorque) / engine.inertia) * dt;
    s.rpm = (Math.max(0, next) * 30) / Math.PI;
    if (s.running && s.rpm < 200) s.running = false;
    return { thrustN, torqueNm: s.rpm > 60 ? propTorque : 0 };
  }
}
