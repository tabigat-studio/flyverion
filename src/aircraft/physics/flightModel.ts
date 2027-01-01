import { isa } from '../../atmosphere/isa';
import { Wind } from '../../atmosphere/wind';
import type { ControlState } from '../../controls/state';
import type { ControlSurface, FlightConfig } from '../flightConfig';
import { aerodynamics, type Deflections } from './aerodynamics';
import { AircraftEngine } from './engine';
import { landingGear, type GearContact } from './landingGear';
import { add, clamp, cross, fromEuler, integrateQuat, rotate, scale, sub, toEuler, unrotate, type Quat, type V3 } from './math';

export const FIXED_DT = 1 / 240;
const G = 9.80665;

export interface Telemetry {
  iasKt: number;
  altitudeFt: number;
  verticalSpeedFpm: number;
  headingDeg: number;
  pitchDeg: number;
  rollDeg: number;
  alphaDeg: number;
  betaDeg: number;
  groundSpeedMs: number;
  heightAglM: number;
  rpm: number;
  onGround: boolean;
  stalled: boolean;
}

/** Six degree of freedom rigid body. World is local North-East-Down, body is x fwd, y right, z down. */
export class FlightModel {
  position: V3 = [0, 0, 0];
  velocity: V3 = [0, 0, 0]; // body axes, relative to the ground
  rates: V3 = [0, 0, 0];
  attitude: Quat = [1, 0, 0, 0];
  readonly engine: AircraftEngine;
  readonly wind = new Wind();
  contacts: GearContact[] = [];
  deflections: Deflections = { aileronR: 0, aileronL: 0, elevator: 0, rudder: 0, flapRad: 0 };
  crashed: string | null = null;
  groundHeightM = 0;
  /** Height of the local ground above sea level; affects air density and the altimeter. */
  fieldElevationM = 0;
  private alpha = 0;
  private beta = 0;
  private stalled = false;
  private airspeed = 0;

  constructor(readonly cfg: FlightConfig) {
    this.engine = new AircraftEngine(cfg);
    this.reset();
  }

  /** Puts the aircraft at rest on its wheels. */
  reset(north = 0, east = 0, headingDeg = 0): void {
    const height = this.cfg.gear[0]!.pos[2];
    const load = (this.cfg.massKg * G) / this.cfg.gear.reduce((s, g) => s + g.spring, 0);
    this.position = [north, east, -(this.groundHeightM + height - load)];
    this.velocity = [0, 0, 0];
    this.rates = [0, 0, 0];
    this.attitude = fromEuler(0, 0, (headingDeg * Math.PI) / 180);
    this.deflections = { aileronR: 0, aileronL: 0, elevator: 0, rudder: 0, flapRad: 0 };
    this.contacts = this.cfg.gear.map(() => ({ onGround: true, compressionM: load }));
    this.engine.stop();
    this.engine.state.rpm = 0;
    this.crashed = null;
  }

  private moveSurfaces(dt: number, c: ControlState): void {
    const toRad = (x: number, s: ControlSurface): number => (x >= 0 ? x * s.maxUpRad : x * s.maxDownRad);
    const slew = (current: number, target: number, rate: number): number => current + clamp(target - current, -rate * dt, rate * dt);
    const d = this.deflections;
    const roll = clamp(c.roll, -1, 1);
    const pitch = clamp(c.pitch + c.trim * 0.5, -1, 1);
    // Roll right: right aileron up (negative), left aileron down.
    d.aileronR = slew(d.aileronR, -toRad(roll, this.cfg.aileron), 1.5);
    d.aileronL = slew(d.aileronL, -toRad(-roll, this.cfg.aileron), 1.5);
    d.elevator = slew(d.elevator, -toRad(pitch, this.cfg.elevator), 1.5);
    d.rudder = slew(d.rudder, toRad(clamp(c.yaw, -1, 1), this.cfg.rudder), 1.5);
    const step = clamp(Math.round(c.flaps), 0, this.cfg.flapStepsDeg.length - 1);
    d.flapRad = slew(d.flapRad, (this.cfg.flapStepsDeg[step]! * Math.PI) / 180, 0.12);
  }

  /** One fixed step. Call with FIXED_DT. */
  step(c: ControlState, dt = FIXED_DT): void {
    const windNed = this.wind.step(dt);
    if (this.crashed) return;
    this.moveSurfaces(dt, c);

    const air = sub(this.velocity, unrotate(this.attitude, windNed));
    const altitude = -this.position[2];
    const density = isa(clamp(altitude + this.fieldElevationM, -500, 19000)).densityKgM3;
    this.airspeed = Math.hypot(...air);

    const { thrustN, torqueNm } = this.engine.step(dt, c.throttle, Math.max(0, air[0]), density);
    const half = Math.max(0, air[0]) / 2;
    const disc = (Math.PI * this.cfg.prop.diameterM ** 2) / 4;
    const slipstream = 1.2 * (Math.sqrt(half * half + Math.max(0, thrustN) / (2 * density * disc)) - half);

    const aero = aerodynamics(this.cfg, {
      velocity: air, rates: this.rates, density, deflections: this.deflections, slipstream,
      heightAboveGroundM: altitude - this.groundHeightM,
    });
    this.alpha = aero.alphaRad;
    this.beta = aero.betaRad;
    this.stalled = aero.stalled;

    const gear = landingGear(this.cfg, {
      positionNed: this.position, attitude: this.attitude, velocity: this.velocity, rates: this.rates,
      steer: clamp(c.yaw, -1, 1), brake: c.parkingBrake ? 1 : clamp(c.brake, 0, 1), groundHeightM: this.groundHeightM,
    });
    const touchedDown = !this.contacts.some((k) => k.onGround) && gear.contacts.some((k) => k.onGround);
    const sink = rotate(this.attitude, this.velocity)[2];
    this.contacts = gear.contacts;

    const gravity = unrotate(this.attitude, [0, 0, G]);
    const force = add(add(aero.force, gear.force), [thrustN, 0, 0]);
    const accel = sub(add(scale(force, 1 / this.cfg.massKg), gravity), cross(this.rates, this.velocity));

    const I = this.cfg.inertia;
    const [p, q, r] = this.rates;
    const m = add(add(aero.moment, gear.moment), [-torqueNm * 0.12, 0, 0]); // part of engine torque is rigged out
    const rateDot: V3 = [
      (m[0] - (I.z - I.y) * q * r) / I.x,
      (m[1] - (I.x - I.z) * r * p) / I.y,
      (m[2] - (I.y - I.x) * p * q) / I.z,
    ];

    this.velocity = add(this.velocity, scale(accel, dt));
    this.rates = add(this.rates, scale(rateDot, dt));
    this.attitude = integrateQuat(this.attitude, this.rates, dt);
    this.position = add(this.position, scale(rotate(this.attitude, this.velocity), dt));

    this.checkCrash(touchedDown, sink);
  }

  private checkCrash(touchedDown: boolean, sink: number): void {
    if (touchedDown && sink > this.cfg.maxSinkOnTouchdownMs) this.crash('Жёсткая посадка: шасси сломано');
    for (const point of this.cfg.structure) {
      if (add(this.position, rotate(this.attitude, point))[2] + this.groundHeightM > 0) {
        this.crash('Самолёт задел землю корпусом, крылом или винтом');
        break;
      }
    }
    if (!this.position.every(Number.isFinite)) this.crash('Ошибка расчёта');
  }

  private crash(reason: string): void {
    this.crashed ??= reason;
    this.engine.stop();
    this.engine.state.rpm = 0;
  }

  telemetry(): Telemetry {
    const e = toEuler(this.attitude);
    const ned = rotate(this.attitude, this.velocity);
    const altitude = -this.position[2];
    const density = isa(clamp(altitude + this.fieldElevationM, -500, 19000)).densityKgM3;
    const deg = 180 / Math.PI;
    const wheel = this.cfg.gear[0]!.pos[2];
    return {
      iasKt: this.airspeed * Math.sqrt(density / 1.225) * 1.943844,
      altitudeFt: (Math.max(0, altitude - wheel) + this.fieldElevationM) * 3.28084, // above sea level
      verticalSpeedFpm: -ned[2] * 196.85,
      headingDeg: (e.yaw * deg + 360) % 360,
      pitchDeg: e.pitch * deg,
      rollDeg: e.roll * deg,
      alphaDeg: this.alpha * deg,
      betaDeg: this.beta * deg,
      groundSpeedMs: Math.hypot(ned[0], ned[1]),
      heightAglM: altitude - this.groundHeightM - wheel,
      rpm: this.engine.state.rpm,
      onGround: this.contacts.some((k) => k.onGround),
      stalled: this.stalled && !this.contacts.some((k) => k.onGround),
    };
  }
}
