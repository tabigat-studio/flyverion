import { c172sFlight } from '../src/aircraft/definitions/c172sFlight';
import { FIXED_DT, FlightModel, type Telemetry } from '../src/aircraft/physics/flightModel';
import { clamp } from '../src/aircraft/physics/math';
import { neutralControls, type ControlState } from '../src/controls/state';

export function setup(): { fm: FlightModel; c: ControlState } {
  return { fm: new FlightModel(c172sFlight), c: neutralControls() };
}

export function run(fm: FlightModel, c: ControlState, seconds: number, pilot?: (t: Telemetry, time: number) => void | boolean): void {
  for (let i = 0; i < seconds / FIXED_DT; i++) {
    if (pilot && i % 4 === 0 && pilot(fm.telemetry(), i * FIXED_DT) === false) return;
    fm.step(c);
  }
}

/** Sets an aircraft already flying, engine running. */
export function airborne(speedMs: number, altitudeM = 600, throttle = 0.65): { fm: FlightModel; c: ControlState } {
  const { fm, c } = setup();
  c.parkingBrake = false;
  c.throttle = throttle;
  fm.position = [0, 0, -altitudeM];
  fm.velocity = [speedMs, 0, 0];
  fm.contacts = fm.cfg.gear.map(() => ({ onGround: false, compressionM: 0 }));
  fm.engine.state = { rpm: 2300, running: true, cranking: 0 };
  return { fm, c };
}

export function holdBank(fm: FlightModel, c: ControlState, t: Telemetry, bank: number): void {
  c.roll = clamp((bank - t.rollDeg) * 0.04 - fm.rates[0] * 0.5, -1, 1);
  c.yaw = clamp(t.betaDeg * 0.08 - fm.rates[2] * 0.3, -1, 1);
}

export function holdPitch(fm: FlightModel, c: ControlState, t: Telemetry, pitch: number): void {
  c.pitch = clamp((pitch - t.pitchDeg) * 0.08 - fm.rates[1] * 0.8, -1, 1);
}

/** Pitch for airspeed, the way climbs and glides are flown. */
export function speedPilot(fm: FlightModel, c: ControlState, targetKt: number): (t: Telemetry) => void {
  let trim = 0;
  return (t) => {
    trim = clamp(trim + (t.iasKt - targetKt) * 0.002, -12, 15);
    holdPitch(fm, c, t, clamp(trim + (t.iasKt - targetKt) * 0.4, -12, 16));
    holdBank(fm, c, t, 0);
  };
}
