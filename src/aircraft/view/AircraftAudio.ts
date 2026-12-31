/** Synthesised engine, propeller, airflow and stall horn. No sampled recordings yet. */
export class AircraftAudio {
  private context?: AudioContext;
  private master?: GainNode;
  private engine?: { osc: OscillatorNode[]; gain: GainNode };
  private wind?: GainNode;
  private horn?: GainNode;
  muted = false;

  /** Browsers only allow sound after a user gesture. */
  unlock(): void {
    if (this.context) {
      void this.context.resume();
      return;
    }
    if (typeof AudioContext === 'undefined') return;
    const ctx = new AudioContext();
    this.context = ctx;
    this.master = ctx.createGain();
    this.master.connect(ctx.destination);
    const gain = (value: number, into: AudioNode): GainNode => {
      const g = ctx.createGain();
      g.gain.value = value;
      g.connect(into);
      return g;
    };
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;
    lowpass.connect(this.master);
    const engineGain = gain(0, lowpass);
    const osc = (['sawtooth', 'square', 'triangle'] as const).map((type) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.connect(engineGain);
      o.start();
      return o;
    });
    this.engine = { osc, gain: engineGain };

    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 600;
    band.Q.value = 0.5;
    this.wind = gain(0, this.master);
    noise.connect(band).connect(this.wind);
    noise.start();

    this.horn = gain(0, this.master);
    const horn = ctx.createOscillator();
    horn.type = 'square';
    horn.frequency.value = 740;
    horn.connect(this.horn);
    horn.start();
  }

  update(rpm: number, throttle: number, airspeedKt: number, stalled: boolean): void {
    if (!this.context || !this.master || !this.engine) return;
    const at = this.context.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, at, 0.05);
    const firing = Math.max(1, rpm / 30);
    [firing, firing * 0.5, firing * 1.005 * 2].forEach((f, i) => this.engine!.osc[i]!.frequency.setTargetAtTime(f, at, 0.05));
    this.engine.gain.gain.setTargetAtTime(rpm > 100 ? 0.12 + 0.18 * throttle : 0, at, 0.08);
    this.wind!.gain.setTargetAtTime(Math.min(0.5, (airspeedKt / 160) ** 2), at, 0.1);
    this.horn!.gain.setTargetAtTime(stalled ? 0.08 : 0, at, 0.02);
  }
}
