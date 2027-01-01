import { describe, expect, it } from 'vitest';
import { FlightModel } from '../src/aircraft/physics/flightModel';
import { neutralControls } from '../src/controls/state';
import { c172sFlight } from '../src/aircraft/definitions/c172sFlight';
import { aerodynamics } from '../src/aircraft/physics/aerodynamics';
import { clamp } from '../src/aircraft/physics/math';
import { assist } from '../src/controls/assist';
import { airborne, holdBank, holdPitch, run, setup, speedPilot } from './pilot';

const none = { aileronR: 0, aileronL: 0, elevator: 0, rudder: 0, flapRad: 0 };
const lift = (speed: number, alphaDeg: number): number => {
  const a = (alphaDeg * Math.PI) / 180;
  return -aerodynamics(c172sFlight, {
    velocity: [speed * Math.cos(a), 0, speed * Math.sin(a)], rates: [0, 0, 0], density: 1.225,
    deflections: none, slipstream: 0, heightAboveGroundM: 500,
  }).force[2];
};

describe('C172S flight behaviour', () => {
  it('1: stands still on its wheels without sinking', () => {
    const { fm, c } = setup();
    run(fm, c, 20);
    const t = fm.telemetry();
    expect(fm.crashed).toBeNull();
    expect(t.onGround).toBe(true);
    expect(Math.abs(t.heightAglM)).toBeLessThan(0.12);
    expect(t.groundSpeedMs).toBeLessThan(0.02);
    expect(Math.abs(t.pitchDeg)).toBeLessThan(2);
  });

  it('2: engine starts, idles and stops; static RPM matches the POH band', () => {
    const { fm, c } = setup();
    fm.engine.start();
    run(fm, c, 8);
    expect(fm.engine.state.running).toBe(true);
    expect(fm.engine.state.rpm).toBeGreaterThan(550);
    expect(fm.engine.state.rpm).toBeLessThan(900);
    c.throttle = 1;
    run(fm, c, 8);
    expect(fm.engine.state.rpm).toBeGreaterThan(2250);
    expect(fm.engine.state.rpm).toBeLessThan(2450);
    fm.engine.stop();
    run(fm, c, 20);
    expect(fm.engine.state.rpm).toBeLessThan(50);
  });

  it('3: thrust accelerates the aircraft, a dead engine does not', () => {
    const speed = (start: boolean): number => {
      const { fm, c } = setup();
      if (start) fm.engine.start();
      run(fm, c, 4);
      c.parkingBrake = false;
      c.throttle = 1;
      run(fm, c, 10);
      return fm.telemetry().groundSpeedMs;
    };
    expect(speed(true)).toBeGreaterThan(12);
    expect(speed(false)).toBeLessThan(0.1);
  });

  it('4: lift grows with speed and angle of attack and drops past the stall', () => {
    expect(lift(40, 4) / lift(20, 4)).toBeCloseTo(4, 0);
    expect(lift(40, 8)).toBeGreaterThan(lift(40, 4) * 1.3);
    expect(lift(40, 25)).toBeLessThan(lift(40, 14));
  });

  it('5: takes off (flaps 10°, full power before brake release)', () => {
    const { fm, c } = setup();
    fm.engine.start();
    c.flaps = 1;
    c.throttle = 1;
    run(fm, c, 8);
    c.parkingBrake = false;
    const start = fm.position[0];
    let roll = 0;
    let liftoff = 0;
    run(fm, c, 60, (t) => {
      if (t.iasKt > 51) holdPitch(fm, c, t, 9);
      holdBank(fm, c, t, 0);
      if (!t.onGround && t.heightAglM > 0.5 && !liftoff) {
        liftoff = t.iasKt;
        roll = fm.position[0] - start;
      }
      return t.heightAglM < 60;
    });
    expect(fm.crashed).toBeNull();
    expect(fm.telemetry().heightAglM).toBeGreaterThan(59);
    expect(liftoff).toBeGreaterThan(48);
    expect(liftoff).toBeLessThan(70);
    expect(roll).toBeGreaterThan(200);
    expect(roll).toBeLessThan(450); // POH: 293 m at maximum weight
  });

  it('6: elevator controls pitch', () => {
    for (const input of [0.4, -0.4]) {
      const { fm, c } = airborne(50);
      c.pitch = input;
      run(fm, c, 1);
      expect(Math.sign(fm.rates[1])).toBe(Math.sign(input));
    }
  });

  it('7: ailerons control roll', () => {
    for (const input of [0.5, -0.5]) {
      const { fm, c } = airborne(50);
      c.roll = input;
      run(fm, c, 1);
      expect(fm.telemetry().rollDeg * input).toBeGreaterThan(5);
    }
  });

  it('8: rudder controls yaw', () => {
    for (const input of [0.6, -0.6]) {
      const { fm, c } = airborne(50);
      c.yaw = input;
      run(fm, c, 1);
      expect(Math.sign(fm.rates[2])).toBe(Math.sign(input));
    }
  });

  it('9: turns when banked', () => {
    const { fm, c } = airborne(52, 600, 0.8);
    run(fm, c, 20, (t) => {
      holdBank(fm, c, t, 30);
      holdPitch(fm, c, t, 4);
    });
    const heading = fm.telemetry().headingDeg;
    expect(heading).toBeGreaterThan(90);
    expect(heading).toBeLessThan(300);
    expect(fm.crashed).toBeNull();
  });

  it.each([
    [0, 53],
    [3, 48],
  ])('10: stalls with flap step %i near %i kt', (flaps, pohKt) => {
    const { fm, c } = airborne(35, 900, 0);
    c.flaps = flaps;
    fm.deflections.flapRad = (flaps * 10 * Math.PI) / 180;
    let pitch = 3;
    let stallKt = 0;
    run(fm, c, 60, (t) => {
      pitch += 0.012;
      holdPitch(fm, c, t, pitch);
      holdBank(fm, c, t, 0);
      if (t.stalled) stallKt = t.iasKt;
      return !t.stalled;
    });
    expect(Math.abs(stallKt - pohKt)).toBeLessThan(5);
  });

  it('11: climbs at Vy close to the POH and descends at idle', () => {
    const { fm, c } = airborne(38, 300, 1);
    const pilot = speedPilot(fm, c, 74);
    run(fm, c, 60, pilot);
    const from = -fm.position[2];
    run(fm, c, 30, pilot);
    const fpm = (-fm.position[2] - from) * 2 * 3.28084;
    expect(fpm).toBeGreaterThan(600);
    expect(fpm).toBeLessThan(850);
    c.throttle = 0;
    run(fm, c, 30, pilot);
    expect(fm.telemetry().verticalSpeedFpm).toBeLessThan(-400);
  });

  it('12–14: lands on the gear, then the brakes stop it', () => {
    const { fm, c } = airborne(33, 120, 0.3);
    c.flaps = 3;
    fm.deflections.flapRad = Math.PI / 6;
    let integral = 0;
    run(fm, c, 120, (t) => {
      const flare = t.heightAglM < 7;
      const targetSink = flare ? -60 - Math.max(0, t.heightAglM) * 45 : -450;
      integral = clamp(integral + (targetSink - t.verticalSpeedFpm) * 0.0004, -8, 10);
      holdPitch(fm, c, t, clamp(integral + (targetSink - t.verticalSpeedFpm) * 0.006, -8, 9));
      holdBank(fm, c, t, 0);
      c.throttle = flare ? 0 : clamp(0.3 + (64 - t.iasKt) * 0.05, 0, 0.8);
      return !t.onGround;
    });
    expect(fm.crashed).toBeNull();
    expect(fm.telemetry().onGround).toBe(true);

    c.throttle = 0;
    c.pitch = 0;
    c.roll = 0;
    c.yaw = 0;
    c.brake = 1;
    const before = fm.telemetry().groundSpeedMs;
    run(fm, c, 3);
    expect(fm.telemetry().groundSpeedMs).toBeLessThan(before - 4);
    run(fm, c, 30);
    expect(fm.telemetry().groundSpeedMs).toBeLessThan(0.1);
    expect(fm.crashed).toBeNull();
  });

  it('stays numerically stable from slow flight to fast, with gusts', () => {
    for (const speed of [30, 45, 60, 75]) {
      const { fm, c } = airborne(speed, 800);
      fm.wind.speedMs = 8;
      fm.wind.fromDeg = 270;
      fm.wind.turbulenceMs = 2;
      run(fm, c, 30, (t) => {
        const a = assist({ ...c, pitch: 0, roll: 0, yaw: 0 }, t, fm.rates);
        Object.assign(c, { pitch: a.pitch, roll: a.roll, yaw: a.yaw });
      });
      expect(fm.crashed).toBeNull();
      expect(Math.abs(fm.telemetry().rollDeg)).toBeLessThan(25);
      expect([...fm.rates, ...fm.velocity].every(Number.isFinite)).toBe(true);
    }
  });

  it('a hard touchdown is reported as a crash', () => {
    const { fm, c } = airborne(30, 6, 0);
    fm.velocity = [30, 0, 7];
    run(fm, c, 3);
    expect(fm.crashed).not.toBeNull();
  });
});

describe('field elevation', () => {
  it('shows altitude above sea level and thins the air at a high airport', () => {
    const climbRpm = (elevationM: number): { alt: number; rpm: number } => {
      const fm = new FlightModel(c172sFlight);
      fm.fieldElevationM = elevationM;
      fm.reset();
      const alt = fm.telemetry().altitudeFt;
      fm.engine.start();
      const controls = { ...neutralControls(), throttle: 1, brake: 1 };
      for (let i = 0; i < 240 * 8; i++) fm.step(controls);
      return { alt, rpm: fm.engine.state.rpm };
    };
    const sea = climbRpm(0);
    const denver = climbRpm(1655);
    expect(sea.alt).toBeCloseTo(0, 0);
    expect(denver.alt).toBeCloseTo(5430, -1);
    expect(denver.rpm).toBeLessThan(sea.rpm);
  });
});
