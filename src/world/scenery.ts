import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { TRAINING, type Field } from '../geo/airports';
import { onRunway } from './airfield';
import { instance, type Placement } from './instances';
import { glow } from './lights';
import { pbr, surfaces, textureSet } from './textures';

export const LAKE = { x: 190, z: 420, width: 240, depth: 700 };

export const inLake = (north: number, east: number): boolean =>
  Math.abs(east - LAKE.x) < LAKE.width / 2 && Math.abs(north - LAKE.z) < LAKE.depth / 2;

/** Trees, grass tufts, houses, hangars and apron, drawn with instancing. */
export function createScenery(scene: Scene, lowDetail: boolean) {
  let seed = 7;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const size = lowDetail ? 256 : 512;
  let field = TRAINING;
  /** Distance in metres from a point to the nearest runway centre line. */
  const fromRunway = (x: number, z: number): number => field.runways.reduce((best, { start, end }) => {
    const [dx, dz] = [end[0] - start[0], end[1] - start[1]];
    const t = Math.max(0, Math.min(1, ((x - start[0]) * dx + (z - start[1]) * dz) / (dx * dx + dz * dz)));
    return Math.min(best, Math.hypot(x - start[0] - t * dx, z - start[1] - t * dz));
  }, Infinity);
  const free = (x: number, z: number, margin: number): boolean =>
    fromRunway(x, z) > margin
    && (field.code !== '' || (!(Math.abs(x - LAKE.x) < LAKE.width / 2 + 12 && Math.abs(z - LAKE.z) < LAKE.depth / 2 + 12)
      && !(x < -20 && x > -90 && z > 80 && z < 240)));
  const spot = (spread: number, margin: number): [number, number] => {
    for (;;) {
      const x = (random() - 0.5) * spread;
      const z = (random() - 0.5) * spread + (field.code ? 0 : 500);
      if (free(x, z, margin)) return [x, z];
    }
  };

  // Trees: trunk and two crown tiers, three draw calls in total.
  const leaf = new StandardMaterial('leaf', scene);
  leaf.diffuseColor = new Color3(0.17, 0.31, 0.13);
  leaf.specularColor = Color3.Black();
  const tier = (name: string, diameter: number, height: number): Mesh => {
    const cone = CreateCylinder(name, { diameterTop: 0, diameterBottom: diameter, height, tessellation: 9 }, scene);
    cone.material = leaf;
    return cone;
  };
  const trunk = CreateCylinder('trunk', { diameterTop: 0.35, diameterBottom: 0.6, height: 3, tessellation: 6 }, scene);
  const bark = new StandardMaterial('bark', scene);
  bark.diffuseColor = new Color3(0.25, 0.16, 0.09);
  bark.specularColor = Color3.Black();
  trunk.material = bark;
  const crowns = [tier('crown-low', 5.4, 6), tier('crown-top', 3.8, 5)];

  // Grass tufts beside the runway, for a sense of speed and height close to the ground.
  const tuft = new Mesh('tuft', scene);
  const data = new VertexData();
  data.positions = [];
  data.indices = [];
  for (let k = 0; k < 5; k++) {
    const a = (k * Math.PI) / 2.5;
    const [c, s] = [Math.cos(a) * 0.09, Math.sin(a) * 0.09];
    data.positions.push(-s, 0, c, s, 0, -c, c * 1.6, 0.22, s * 1.6);
    data.indices.push(k * 3, k * 3 + 1, k * 3 + 2);
  }
  data.normals = data.positions.map((_, i) => (i % 3 === 1 ? 1 : 0));
  data.applyToMesh(tuft);
  const blade = new StandardMaterial('tuft', scene);
  blade.diffuseColor = new Color3(0.15, 0.23, 0.09);
  blade.emissiveColor = new Color3(0.015, 0.022, 0.009);
  blade.specularColor = Color3.Black();
  blade.backFaceCulling = false;
  tuft.material = blade;
  // Houses with pitched roofs and windows.
  const walls = CreateBox('house', { size: 1 }, scene);
  walls.material = pbr(scene, 'plaster', textureSet(scene, 'plaster', surfaces.plaster, size));
  const roof = CreateCylinder('roof', { diameterTop: 0, diameterBottom: Math.SQRT2, height: 1, tessellation: 4 }, scene);
  roof.rotation.y = Math.PI / 4;
  roof.bakeCurrentTransformIntoVertices();
  roof.convertToFlatShadedMesh();
  roof.material = pbr(scene, 'roof', textureSet(scene, 'roof', surfaces.roof, size), 2, 2);
  const window = CreateBox('window', { width: 1.1, height: 1.3, depth: 0.12 }, scene);
  window.material = glow(scene, 'window', new Color3(0.1, 0.13, 0.17));
  // Hangars on a concrete apron.
  const apron = CreateGround('apron', { width: 62, height: 150 }, scene);
  apron.position.set(-48, 0.015, 160);
  apron.material = pbr(scene, 'concrete', textureSet(scene, 'concrete', surfaces.concrete, size), 3, 7);
  apron.material.zOffset = -3;
  apron.receiveShadows = true;
  const hangar = CreateCylinder('hangar', { diameter: 18, height: 24, tessellation: 32, arc: 0.5 }, scene);
  hangar.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  hangar.bakeCurrentTransformIntoVertices();
  const metal = pbr(scene, 'hangar', textureSet(scene, 'corrugated', surfaces.corrugated, size), 3, 1);
  metal.metallic = 0.6;
  metal.backFaceCulling = false;
  hangar.material = metal;
  instance(hangar, [110, 160, 210].map((z) => ({ position: [-70, 0, z] })));

  /** Scatters everything again, keeping the runways of the field clear. */
  const place = (next: Field): void => {
    field = next;
    seed = 7;
    const trees = Array.from({ length: lowDetail ? 900 : 3000 }, () => {
      const [x, z] = spot(6000, 90);
      const shade = 0.75 + random() * 0.55;
      return { x, z, s: 0.6 + random() * 0.9, yaw: random() * 6.3, color: [shade, shade * (0.9 + random() * 0.25), shade * 0.85] as [number, number, number] };
    });
    instance(trunk, trees.map((t) => ({ position: [t.x, 1.5 * t.s, t.z], scale: [t.s, t.s, t.s] })));
    [5, 7.8].forEach((y, i) => instance(crowns[i]!, trees.map((t) => (
      { position: [t.x, y * t.s, t.z], scale: [t.s, t.s, t.s], yaw: t.yaw, color: t.color }))));

    const main = field.runways[0]!;
    instance(tuft, Array.from({ length: lowDetail ? 2500 : 9000 }, () => {
      const side = random() < 0.5 ? -1 : 1;
      const s = 0.7 + random();
      const [x, z] = onRunway(main, -30 + random() * 700, side * (main.width / 2 + 2 + random() * 45));
      return { position: [x, 0, z], scale: [s, s, s], yaw: random() * 6.3 } as Placement;
    }).filter((p) => free(p.position[0], p.position[2], 18)));

    const houses = Array.from({ length: 170 }, () => {
      const [x, z] = spot(5200, 140);
      return { x, z, w: 8 + random() * 9, h: 3.5 + random() * 4, d: 8 + random() * 9 };
    });
    instance(walls, houses.map((h) => ({ position: [h.x, h.h / 2, h.z], scale: [h.w, h.h, h.d] })));
    instance(roof, houses.map((h) => ({ position: [h.x, h.h + 1.4, h.z], scale: [h.w * 1.1, 2.8, h.d * 1.1] })));
    instance(window, houses.flatMap((h) => [-0.28, 0.28].flatMap((k) => [-1, 1].map((side) => (
      { position: [h.x + k * h.w, h.h * 0.55, h.z + (side * h.d) / 2] } as Placement)))));

    // The lake, apron and hangars are fictional and belong to the training field only.
    apron.setEnabled(!field.code);
    hangar.setEnabled(!field.code);
  };

  const everything = [trunk, ...crowns, tuft, walls, roof, window];
  let visible = true;

  /** Meshes worth showing in water reflections. */
  const reflected = [...crowns, trunk, walls, roof, hangar];
  return {
    reflected,
    place,
    /** Invented trees and houses do not belong on the real Earth. */
    setVisible(next: boolean): void {
      if (next === visible) return;
      visible = next;
      for (const mesh of everything) mesh.setEnabled(next);
    },
    setNight(night: boolean): void {
      (window.material as StandardMaterial).emissiveColor = night ? new Color3(1, 0.78, 0.35) : new Color3(0.1, 0.13, 0.17);
    },
  };
}
