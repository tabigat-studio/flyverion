export interface Tilt { roll: number; pitch: number }

/** Gravity direction in screen axes -> tilt angles in degrees. Pitch is positive when the top comes toward the pilot. */
export function tiltFromOrientation(betaDeg: number, gammaDeg: number, screenAngle: number): Tilt {
  const b = (betaDeg * Math.PI) / 180;
  const g = (gammaDeg * Math.PI) / 180;
  const [x, y, z] = [Math.cos(b) * Math.sin(g), -Math.sin(b), -Math.cos(b) * Math.cos(g)];
  const [sx, sy] = screenAngle === 90 ? [-y, x] : screenAngle === 270 || screenAngle === -90 ? [y, -x] : [x, y];
  const deg = 180 / Math.PI;
  return { roll: Math.atan2(sx, Math.hypot(sy, z)) * deg, pitch: Math.atan2(z, -sy) * deg };
}

type PermissionedEvent = { requestPermission?: () => Promise<'granted' | 'denied'> };

/** Optional tilt control. Never enabled without the user's action and permission. */
export class Gyro {
  private zero: Tilt | null = null;
  private filtered: Tilt = { roll: 0, pitch: 0 };
  private raw: Tilt = { roll: 0, pitch: 0 };
  active = false;
  received = false;

  private readonly onOrientation = (e: DeviceOrientationEvent): void => {
    if (e.beta === null || e.gamma === null) return;
    this.received = true;
    this.raw = tiltFromOrientation(e.beta, e.gamma, screen.orientation?.angle ?? 0);
    this.zero ??= this.raw;
    this.filtered.roll += (this.raw.roll - this.filtered.roll) * 0.25;
    this.filtered.pitch += (this.raw.pitch - this.filtered.pitch) * 0.25;
  };

  /** Must be called from a tap. Resolves false if the sensor cannot be used. */
  async enable(): Promise<boolean> {
    if (typeof DeviceOrientationEvent === 'undefined') return false;
    try {
      // Inside a claude.ai artifact the host has to grant motion access first.
      const host = (window as unknown as { claude?: { use(name: string): Promise<{ request(names: string[]): Promise<unknown> } | null> } }).claude;
      if (host) await (await host.use('permissions'))?.request(['motion']);
      const request = (DeviceOrientationEvent as unknown as PermissionedEvent).requestPermission;
      if (request && (await request()) !== 'granted') return false;
    } catch {
      return false;
    }
    this.disable();
    window.addEventListener('deviceorientation', this.onOrientation);
    this.active = true;
    await new Promise((resolve) => setTimeout(resolve, 800));
    if (!this.received) this.disable();
    return this.received;
  }

  disable(): void {
    window.removeEventListener('deviceorientation', this.onOrientation);
    this.active = false;
    this.received = false;
    this.zero = null;
  }

  calibrate(): void {
    this.zero = { ...this.raw };
    this.filtered = { ...this.raw };
  }

  /** -1..1 stick equivalents; 25° of tilt is full deflection. */
  read(): Tilt {
    if (!this.active || !this.zero) return { roll: 0, pitch: 0 };
    return { roll: (this.filtered.roll - this.zero.roll) / 25, pitch: (this.filtered.pitch - this.zero.pitch) / 25 };
  }
}
