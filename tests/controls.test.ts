import { describe, expect, it } from 'vitest';
import { assist } from '../src/controls/assist';
import { tiltFromOrientation } from '../src/controls/gyro';
import { shape } from '../src/controls/settings';
import { airborne, run, setup } from './pilot';

describe('controls', () => {
  it('applies dead zone, sensitivity and limits', () => {
    expect(shape(0.05, 0.06, 1)).toBe(0);
    expect(shape(1, 0.06, 1)).toBeCloseTo(1);
    expect(shape(-1, 0.06, 1.8)).toBe(-1);
    expect(Math.abs(shape(0.5, 0.06, 1))).toBeLessThan(0.5);
  });

  it('maps phone tilt in both landscape directions', () => {
    // Phone held upright in landscape (top edge to the left).
    const level = tiltFromOrientation(0, -90, 90);
    expect(level.roll).toBeCloseTo(0);
    expect(level.pitch).toBeCloseTo(0);
    const flat = tiltFromOrientation(0, 0, 90);
    expect(flat.pitch).toBeCloseTo(-90); // screen facing up = stick fully forward before calibration
    expect(tiltFromOrientation(20, -90, 90).roll).not.toBeCloseTo(0);
    expect(tiltFromOrientation(0, 90, 270).pitch).toBeCloseTo(0);
  });

  it('assisted mode holds the wings level and stays clear of the stall', () => {
    const { fm, c } = airborne(45, 800, 0.2);
    let worst = 0;
    run(fm, c, 40, (t) => {
      const a = assist({ ...c, pitch: 1, roll: 0 }, t, fm.rates);
      Object.assign(c, { pitch: a.pitch, roll: a.roll, yaw: a.yaw });
      worst = Math.max(worst, t.alphaDeg);
    });
    expect(Math.abs(fm.telemetry().rollDeg)).toBeLessThan(15);
    expect(worst).toBeLessThan(17);
  });
});

describe('beginner take-off', () => {
  it('survives a full pull from brake release without a tail strike', () => {
    const { fm, c } = setup();
    fm.engine.start();
    run(fm, c, 8);
    c.parkingBrake = false;
    const pilot = { ...c, throttle: 1, pitch: 1, flaps: 1 };
    let highest = 0;
    run(fm, c, 60, (t) => {
      Object.assign(c, assist(pilot, t, fm.rates));
      highest = t.heightAglM;
      return t.heightAglM < 100;
    });
    expect(fm.crashed).toBeNull();
    expect(highest).toBeGreaterThan(90);
  });
});

describe('beginner landing', () => {
  it('touches down softly with the stick released and idle power near the ground', () => {
    const { fm, c } = airborne(34, 25, 0.25);
    c.flaps = 3;
    fm.deflections.flapRad = Math.PI / 6;
    const pilot = { ...c, pitch: 0 };
    let worstSink = 0;
    run(fm, c, 60, (t) => {
      pilot.throttle = t.heightAglM < 6 ? 0 : 0.3;
      Object.assign(c, assist(pilot, t, fm.rates));
      if (t.heightAglM < 1) worstSink = Math.min(worstSink, t.verticalSpeedFpm);
      return !t.onGround;
    });
    expect(fm.telemetry().onGround).toBe(true);
    expect(fm.crashed).toBeNull();
    expect(worstSink).toBeGreaterThan(-500);
  });
});
