import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import type { AircraftModel } from './AircraftModel';

/** Spins with engine RPM; at high RPM the blades give way to a motion-blur disc. */
export class AircraftPropeller {
  private angle = 0;
  private readonly disc: Mesh;
  private readonly material: StandardMaterial;

  constructor(scene: Scene, private readonly model: AircraftModel) {
    this.disc = CreateDisc('prop-disc', { radius: 0.965, tessellation: 48, sideOrientation: Mesh.DOUBLESIDE }, scene);
    this.material = new StandardMaterial('prop-disc', scene);
    this.material.diffuseColor = new Color3(0.08, 0.08, 0.09);
    this.material.specularColor = Color3.Black();
    this.disc.material = this.material;
    this.disc.parent = model.airframe;
    this.disc.position.set(0, 0, 2.19);
  }

  update(dt: number, rpm: number): void {
    this.angle = (this.angle + (rpm / 60) * Math.PI * 2 * dt) % (Math.PI * 2);
    const q = Quaternion.RotationAxis(Vector3.Forward(), this.angle);
    const blur = Math.min(1, Math.max(0, (rpm - 500) / 700));
    this.disc.isVisible = blur > 0;
    this.material.alpha = 0.22 * blur;
    for (const level of this.model.levels) {
      const prop = level.node('propeller');
      if (!prop) continue;
      prop.rotationQuaternion = q;
      for (const child of prop.getChildMeshes()) {
        if (child.name.startsWith('blade')) child.visibility = 1 - blur * 0.85;
      }
    }
  }
}
