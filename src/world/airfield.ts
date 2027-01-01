import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { VertexBuffer } from '@babylonjs/core/Buffers/buffer';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { headingDeg, lengthM, type Field, type FieldRunway } from '../geo/airports';
import { instance, type Placement } from './instances';
import { glow } from './lights';
import { pbr, surfaces, textureSet } from './textures';

/** A point `along` metres from the runway start and `right` metres to the right of its centre line. */
export function onRunway(r: FieldRunway, along: number, right: number): [number, number] {
  const a = (headingDeg(r) * Math.PI) / 180;
  return [r.start[0] + along * Math.sin(a) + right * Math.cos(a), r.start[1] + along * Math.cos(a) - right * Math.sin(a)];
}

/** Runway surfaces, paint, numbers, edge and threshold lights and two PAPI sets. Rebuilt per airport. */
export function createAirfield(scene: Scene, lowDetail: boolean) {
  const asphalt = pbr(scene, 'asphalt', textureSet(scene, 'asphalt', surfaces.asphalt, lowDetail ? 256 : 512));
  asphalt.zOffset = -4;
  asphalt.zOffsetUnits = -4;
  const paint = new StandardMaterial('runway-paint', scene);
  paint.diffuseColor = new Color3(0.92, 0.92, 0.88);
  paint.specularColor = Color3.Black();
  paint.zOffset = -8;
  const edgeGlow = glow(scene, 'edge-lights', new Color3(1, 0.93, 0.7));
  const startGlow = glow(scene, 'threshold-lights', new Color3(0.1, 1, 0.35));
  const endGlow = glow(scene, 'end-lights', new Color3(1, 0.08, 0.05));
  const red = new Color3(1, 0.05, 0.03);
  const white = new Color3(1, 0.97, 0.9);

  let built: Mesh[] = [];
  /** PAPI sets: where the boxes stand, which way the landing goes, and their lamps. */
  let papis: Array<{ x: number; z: number; dx: number; dz: number; lamps: Array<{ limit: number; material: StandardMaterial }> }> = [];

  const number = (text: string, r: FieldRunway): Mesh => {
    const texture = new DynamicTexture(`number-${text}`, { width: 128, height: 128 }, scene, true);
    texture.hasAlpha = true;
    const g = texture.getContext() as unknown as CanvasRenderingContext2D;
    g.fillStyle = '#eee';
    g.font = 'bold 70px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 64, 64, 124);
    texture.update();
    const material = new StandardMaterial(`number-${text}`, scene);
    material.diffuseTexture = texture;
    material.useAlphaFromDiffuseTexture = true;
    material.specularColor = Color3.Black();
    material.zOffset = -10;
    const size = Math.min(24, r.width * 0.7);
    const mesh = CreateGround(`number-${text}`, { width: size, height: size }, scene);
    const [x, z] = onRunway(r, 52, 0);
    mesh.position.set(x, 0.05, z);
    mesh.rotation.y = (headingDeg(r) * Math.PI) / 180;
    mesh.material = material;
    return mesh;
  };

  const build = (field: Field, primary: FieldRunway): void => {
    for (const mesh of built) {
      if (mesh.name.startsWith('number-')) mesh.material?.dispose(false, true);
      if (mesh.name.startsWith('papi-')) mesh.material?.dispose();
      mesh.dispose();
    }
    built = [];
    const strips: Placement[] = [];
    const edges: Placement[] = [];
    const starts: Placement[] = [];
    const ends: Placement[] = [];

    // The chosen direction is drawn in place of the same runway stored the other way round.
    const runways = field.runways.map((r) => (r.from === primary.to && r.to === primary.from ? primary : r));
    runways.forEach((r, index) => {
      const length = lengthM(r);
      const yaw = (headingDeg(r) * Math.PI) / 180;
      const ground = CreateGround(`runway-${index}`, { width: r.width, height: length }, scene);
      const [cx, cz] = onRunway(r, length / 2, 0);
      // Crossing runways sit a few millimetres apart so they do not flicker.
      ground.position.set(cx, 0.012 + (index % 5) * 0.002, cz);
      ground.rotation.y = yaw;
      const uv = ground.getVerticesData(VertexBuffer.UVKind)!;
      ground.setVerticesData(VertexBuffer.UVKind, uv.map((value, i) => value * (i % 2 ? length : r.width) / 10));
      ground.material = asphalt;
      ground.receiveShadows = true;
      built.push(ground);

      const strip = (width: number, depth: number, along: number, right: number): void => {
        const [x, z] = onRunway(r, along, right);
        strips.push({ position: [x, 0.03, z], scale: [width, 1, depth], yaw });
      };
      for (let d = 90; d < length - 90; d += 50) strip(0.6, 30, d, 0);
      for (const d of [20, length - 20]) for (let x = -r.width * 0.37; x <= r.width * 0.37; x += 3.2) strip(1.6, 24, d, x);
      for (const side of [-1, 1]) strip(0.5, length - 10, length / 2, side * (r.width / 2 - 1.2));

      const lamp = (list: Placement[], along: number, right: number): void => {
        const [x, z] = onRunway(r, along, right);
        list.push({ position: [x, 0.3, z] });
      };
      for (let d = 10; d < length; d += 50) for (const side of [-1, 1]) lamp(edges, d, side * (r.width / 2 + 1));
      for (let x = -r.width / 2; x <= r.width / 2; x += 3) {
        lamp(starts, 3, x);
        lamp(ends, length - 3, x);
      }
      if (index < field.ownRunways) built.push(number(r.from, r), number(r.to, { ...r, from: r.to, to: r.from, start: r.end, end: r.start }));
    });

    const paintPlane = CreateGround('marking', { width: 1, height: 1 }, scene);
    paintPlane.material = paint;
    paintPlane.receiveShadows = true;
    built.push(instance(paintPlane, strips));
    for (const [name, material, list] of [['edge-lights', edgeGlow, edges], ['threshold-lights', startGlow, starts], ['end-lights', endGlow, ends]] as const) {
      const bulb = CreateSphere(name, { diameter: 0.42, segments: 4 }, scene);
      bulb.material = material;
      built.push(instance(bulb, list));
    }

    const chosen = runways.find((r) => r === primary) ?? primary;
    const back: FieldRunway = { ...chosen, from: chosen.to, to: chosen.from, start: chosen.end, end: chosen.start };
    papis = [chosen, back].map((r, side) => {
      const yaw = (headingDeg(r) * Math.PI) / 180;
      const along = Math.min(250, lengthM(r) * 0.2);
      // Outer box first: it turns white at the lowest angle last.
      const lamps = [3.5, 3.17, 2.83, 2.5].map((limit, i) => {
        const box = CreateBox(`papi-${side}-${i}`, { width: 1.3, height: 0.5, depth: 0.4 }, scene);
        const [x, z] = onRunway(r, along, -(r.width / 2 + 6 + (3 - i) * 4));
        box.position.set(x, 0.45, z);
        box.rotation.y = yaw;
        const material = glow(scene, `papi-${side}-${i}`, white);
        box.material = material;
        built.push(box);
        return { limit, material };
      });
      const [x, z] = onRunway(r, along, 0);
      return { x, z, dx: Math.sin(yaw), dz: Math.cos(yaw), lamps };
    });
  };

  return {
    build,
    get meshes(): Mesh[] {
      return built;
    },
    update(aircraft: Vector3): void {
      for (const papi of papis) {
        const distance = Math.max(1, (papi.x - aircraft.x) * papi.dx + (papi.z - aircraft.z) * papi.dz);
        const angle = (Math.atan2(aircraft.y, distance) * 180) / Math.PI;
        for (const light of papi.lamps) light.material.emissiveColor = angle > light.limit ? white : red;
      }
    },
  };
}
