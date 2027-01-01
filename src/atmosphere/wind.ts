import type { V3 } from '../aircraft/physics/math';

/** Steady wind plus filtered random gusts. Deterministic for a given seed. */
export class Wind {
  /** Direction the wind comes FROM, degrees true. */
  fromDeg = 0;
  speedMs = 0;
  /** RMS gust speed, m/s. */
  turbulenceMs = 0;
  private gust: V3 = [0, 0, 0];
  private seed: number;

  constructor(seed = 1) {
    this.seed = seed;
  }

  private random(): number {
    this.seed = (this.seed * 48271) % 2147483647;
    return this.seed / 2147483647;
  }

  /** Air velocity in North-East-Down. */
  step(dt: number): V3 {
    const tau = 1.5;
    const k = Math.sqrt((2 * dt) / tau) * this.turbulenceMs;
    for (let i = 0; i < 3; i++) {
      const gauss = Math.sqrt(-2 * Math.log(this.random())) * Math.cos(2 * Math.PI * this.random());
      this.gust[i] = this.gust[i]! * (1 - dt / tau) + gauss * k;
    }
    const to = ((this.fromDeg + 180) * Math.PI) / 180;
    return [Math.cos(to) * this.speedMs + this.gust[0], Math.sin(to) * this.speedMs + this.gust[1], this.gust[2]];
  }
}
