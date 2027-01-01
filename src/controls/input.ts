import { Gyro } from './gyro';
import { shape, type Settings } from './settings';
import type { ControlState } from './state';

export interface Actions {
  engine(): void;
  camera(): void;
  flaps(delta: number): void;
  parking(): void;
  reset(): void;
}

/** Stick, rudder and brake as set by the on-screen controls. */
export interface TouchAxes { roll: number; pitch: number; yaw: number; brake: boolean }

const clamp = (x: number, lo = -1, hi = 1): number => Math.min(hi, Math.max(lo, x));

/** Merges keyboard, mouse, gamepad or joystick, touch and tilt into one set of pilot commands. */
export class Input {
  readonly touch: TouchAxes = { roll: 0, pitch: 0, yaw: 0, brake: false };
  readonly gyro = new Gyro();
  mouseYoke = false;
  private readonly keys = new Set<string>();
  private readonly keyAxes = { roll: 0, pitch: 0, yaw: 0 };
  private mouse = { x: 0, y: 0 };
  private padButtons: boolean[] = [];
  private padThrottle: number | null = null;

  constructor(private readonly controls: ControlState, private readonly actions: Actions) {
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('mousemove', (e) => {
      this.mouse = { x: (e.clientX / window.innerWidth) * 2 - 1, y: (e.clientY / window.innerHeight) * 2 - 1 };
    });
  }

  /** Forgets everything held, used on restart. */
  release(): void {
    this.keys.clear();
    Object.assign(this.keyAxes, { roll: 0, pitch: 0, yaw: 0 });
    Object.assign(this.touch, { roll: 0, pitch: 0, yaw: 0, brake: false });
  }

  private keyDown(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    this.keys.add(e.code);
    if (e.repeat) return;
    const once: Record<string, () => void> = {
      KeyE: () => this.actions.engine(),
      KeyC: () => this.actions.camera(),
      KeyF: () => this.actions.flaps(1),
      KeyV: () => this.actions.flaps(-1),
      KeyP: () => this.actions.parking(),
      KeyR: () => this.actions.reset(),
      KeyM: () => (this.mouseYoke = !this.mouseYoke),
    };
    once[e.code]?.();
  }

  update(dt: number, settings: Settings): void {
    const c = this.controls;
    const held = (a: string, b: string): number => (this.keys.has(a) ? 1 : 0) - (this.keys.has(b) ? 1 : 0);
    const approach = (value: number, target: number): number => value + clamp(target - value, -3 * dt, 3 * dt);
    this.keyAxes.roll = approach(this.keyAxes.roll, held('ArrowRight', 'ArrowLeft'));
    this.keyAxes.pitch = approach(this.keyAxes.pitch, held('ArrowDown', 'ArrowUp'));
    this.keyAxes.yaw = approach(this.keyAxes.yaw, held('KeyD', 'KeyA'));
    c.throttle = clamp(c.throttle + held('KeyW', 'KeyS') * 0.5 * dt, 0, 1);
    c.trim = clamp(c.trim + held('KeyT', 'KeyG') * 0.25 * dt);

    let { roll, pitch, yaw } = this.keyAxes;
    let brake = this.keys.has('KeyB') || this.keys.has('Space') || this.touch.brake ? 1 : 0;

    // The on-screen stick stays usable until the tilt sensor really delivers data.
    const useStick = settings.profile !== 'gyro' || !this.gyro.active;
    if (useStick) {
      roll += shape(this.touch.roll, settings.deadZone, settings.sensitivity);
      pitch += shape(this.touch.pitch, settings.deadZone, settings.sensitivity);
    }
    yaw += this.touch.yaw;
    if (settings.profile === 'gyro' || settings.profile === 'hybrid' || (settings.profile === 'assisted' && this.gyro.active)) {
      const tilt = this.gyro.read();
      roll += shape(clamp(tilt.roll), settings.deadZone, settings.gyroSensitivity) * (settings.gyroInvertRoll ? -1 : 1);
      pitch += shape(clamp(tilt.pitch), settings.deadZone, settings.gyroSensitivity) * (settings.gyroInvertPitch ? -1 : 1);
    }
    if (this.mouseYoke) {
      roll += shape(this.mouse.x, settings.deadZone, settings.sensitivity);
      pitch += shape(this.mouse.y, settings.deadZone, settings.sensitivity);
    }

    const pad = navigator.getGamepads?.().find((p) => p?.connected);
    if (pad) {
      const axis = (i: number): number => shape(pad.axes[i] ?? 0, Math.max(0.08, settings.deadZone), settings.sensitivity);
      const standard = pad.mapping === 'standard';
      roll += axis(0);
      pitch += axis(1);
      yaw += axis(2);
      const pressed = pad.buttons.map((b) => b.pressed);
      const tapped = (i: number): boolean => !!pressed[i] && !this.padButtons[i];
      if (standard) {
        c.throttle = clamp(c.throttle + ((pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0)) * 0.6 * dt, 0, 1);
        if (pressed[0]) brake = 1;
        if (tapped(5)) this.actions.flaps(1);
        if (tapped(4)) this.actions.flaps(-1);
        if (tapped(3)) this.actions.camera();
        if (tapped(9)) this.actions.engine();
      } else if (pad.axes.length > 3) {
        // Flight sticks: the lever takes over only once it has been moved.
        const lever = (1 - (pad.axes[3] ?? 0)) / 2;
        if (this.padThrottle !== null && Math.abs(lever - this.padThrottle) > 0.02) c.throttle = clamp(lever, 0, 1);
        if (this.padThrottle === null || Math.abs(lever - this.padThrottle) > 0.02) this.padThrottle = lever;
        if (pressed[0]) brake = 1;
      }
      this.padButtons = pressed;
    }

    c.roll = clamp(roll);
    c.pitch = clamp(pitch);
    c.yaw = clamp(yaw);
    c.brake = brake;
  }
}
