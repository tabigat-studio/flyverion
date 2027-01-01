import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { instance, type Placement } from './instances';

export function glow(scene: Scene, name: string, color: Color3): StandardMaterial {
  const m = new StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = color;
  return m;
}

/** Runway edge, threshold and end lights plus a working four-box PAPI (3° glide path). */
export function createRunwayLights(scene: Scene) {
  const lamps = (name: string, color: Color3, at: Placement[]): Mesh => {
    const bulb = CreateSphere(name, { diameter: 0.42, segments: 6 }, scene);
    bulb.material = glow(scene, name, color);
    return instance(bulb, at);
  };
  const row = (z: number, from: number, to: number): Placement[] =>
    Array.from({ length: Math.round((to - from) / 3) + 1 }, (_, i) => ({ position: [from + i * 3, 0.25, z] }));
  const edges: Placement[] = [];
  for (let z = -40; z <= 1140; z += 40) edges.push({ position: [-16, 0.3, z] }, { position: [16, 0.3, z] });
  const meshes = [
    lamps('edge-lights', new Color3(1, 0.93, 0.7), edges),
    lamps('threshold-lights', new Color3(0.1, 1, 0.35), row(-47, -15, 15)),
    lamps('end-lights', new Color3(1, 0.08, 0.05), row(1147, -15, 15)),
  ];

  const red = new Color3(1, 0.05, 0.03);
  const white = new Color3(1, 0.97, 0.9);
  const PAPI_Z = 160;
  // Outer box first: it turns white at the lowest angle last.
  const papi = [3.5, 3.17, 2.83, 2.5].map((limit, i) => {
    const box = CreateBox(`papi-${i}`, { width: 1.3, height: 0.5, depth: 0.4 }, scene);
    box.position.set(-21 - (3 - i) * 4, 0.45, PAPI_Z);
    box.material = glow(scene, `papi-${i}`, white);
    meshes.push(box);
    return { limit, material: box.material as StandardMaterial };
  });

  return {
    meshes,
    update(aircraft: Vector3): void {
      const distance = Math.max(1, PAPI_Z - aircraft.z);
      const angle = (Math.atan2(aircraft.y, distance) * 180) / Math.PI;
      for (const light of papi) light.material.emissiveColor = angle > light.limit ? white : red;
    },
  };
}
