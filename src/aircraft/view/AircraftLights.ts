import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { glow } from '../../world/lights';

/** Navigation lights, beacon (engine running), wing strobes (airborne) and the landing light (night). */
export class AircraftLights {
  readonly meshes: AbstractMesh[] = [];
  private readonly beacon: AbstractMesh;
  private readonly strobes: AbstractMesh[];
  private readonly landing: SpotLight;
  private clock = 0;

  constructor(scene: Scene, airframe: TransformNode) {
    const lamp = (name: string, color: Color3, x: number, y: number, z: number, size = 0.09): AbstractMesh => {
      const m = CreateSphere(name, { diameter: size, segments: 8 }, scene);
      m.material = glow(scene, name, color);
      m.parent = airframe;
      m.position.set(x, y, z);
      this.meshes.push(m);
      return m;
    };
    // Model axes: x right, y up, z forward.
    lamp('nav-right', new Color3(0.05, 1, 0.3), 5.55, 1.09, 0.2);
    lamp('nav-left', new Color3(1, 0.05, 0.05), -5.55, 1.09, 0.2);
    lamp('nav-tail', new Color3(1, 1, 1), 0, 0.13, -5.58);
    this.beacon = lamp('beacon', new Color3(1, 0.1, 0.05), 0, 1.5, -5.0, 0.13);
    this.strobes = [-1, 1].map((s) => lamp(`strobe-${s}`, new Color3(1, 1, 1), s * 5.55, 1.09, -0.05, 0.12));
    this.landing = new SpotLight('landing-light', new Vector3(0, 0, 2.4), new Vector3(0, -0.12, 1), 0.8, 8, scene);
    this.landing.parent = airframe;
    this.landing.intensity = 0;
    this.landing.range = 250;
  }

  update(dt: number, running: boolean, airborne: boolean, night: boolean): void {
    this.clock = (this.clock + dt) % 1.2;
    this.beacon.setEnabled(running && this.clock < 0.18);
    const flash = airborne && (this.clock % 0.6) < 0.06;
    for (const s of this.strobes) s.setEnabled(flash);
    this.landing.intensity = night && running ? 900 : 0;
  }
}
