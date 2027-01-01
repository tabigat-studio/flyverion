import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { createRunwayLights } from './lights';
import { createScenery } from './scenery';
import { createSky, type TimeOfDay } from './sky';
import { pbr, surfaces, textureSet } from './textures';
import { createWater } from './water';

const TILE_M = 40;

/** A flat training area with one 1200 m runway heading north. Not yet a real place. */
export function createWorld(scene: Scene, lowDetail: boolean) {
  const sky = createSky(scene);
  const sun = sky.sun;
  sun.autoUpdateExtends = false;
  sun.orthoLeft = sun.orthoBottom = -12;
  sun.orthoRight = sun.orthoTop = 12;
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 160;
  const shadows = new ShadowGenerator(lowDetail ? 512 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.normalBias = 0.02;

  const size = lowDetail ? 256 : 512;
  const ground = CreateGround('ground', { width: 24000, height: 24000 }, scene);
  ground.material = pbr(scene, 'grass', textureSet(scene, 'grass', surfaces.grass, size, 1.2), 24000 / TILE_M, 24000 / TILE_M);
  ground.receiveShadows = true;

  const runway = CreateGround('runway', { width: 30, height: 1200 }, scene);
  runway.position.set(0, 0.012, 550);
  runway.material = pbr(scene, 'asphalt', textureSet(scene, 'asphalt', surfaces.asphalt, size), 3, 120);
  runway.material.zOffset = -4;
  runway.material.zOffsetUnits = -4;
  runway.receiveShadows = true;

  const paint = new StandardMaterial('runway-paint', scene);
  paint.diffuseColor = new Color3(0.92, 0.92, 0.88);
  paint.specularColor = Color3.Black();
  paint.zOffset = -8;
  const strip = (width: number, depth: number, x: number, z: number): void => {
    const mesh = CreateGround('marking', { width, height: depth }, scene);
    mesh.position.set(x, 0.024, z);
    mesh.material = paint;
    mesh.receiveShadows = true;
  };
  for (let z = 40; z < 1080; z += 50) strip(0.6, 30, 0, z);
  for (const z of [-30, 1130]) for (let x = -11; x <= 11; x += 3.2) strip(1.6, 24, x, z);
  for (const x of [-13.8, 13.8]) strip(0.5, 1190, x, 550);

  const lights = createRunwayLights(scene);
  const scenery = createScenery(scene, lowDetail);
  const water = createWater(scene);

  const setTime = (time: TimeOfDay): void => {
    sky.set(time);
    scenery.setNight(time === 'night');
  };
  setTime('day');

  return {
    sky,
    shadows,
    water,
    setTime,
    reflected: [sky.dome, sky.disc, ...scenery.reflected, ...lights.meshes],
    /** Keeps shadows, the endless ground and the PAPI relative to the aircraft. */
    follow(position: Vector3): void {
      sun.position.copyFrom(position.subtract(sun.direction.scale(80)));
      // Moving by whole texture tiles is invisible, so the ground never runs out.
      ground.position.x = Math.round(position.x / TILE_M) * TILE_M;
      ground.position.z = Math.round(position.z / TILE_M) * TILE_M;
      lights.update(position);
    },
  };
}
export type World = ReturnType<typeof createWorld>;
