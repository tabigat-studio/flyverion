import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { TRAINING, type Field, type FieldRunway } from '../geo/airports';
import { createAirfield } from './airfield';
import { createEarth } from './earth/earth';
import { createScenery } from './scenery';
import { createSky, type TimeOfDay } from './sky';
import { pbr, surfaces, textureSet } from './textures';
import { createWater } from './water';

const TILE_M = 40;

/** Runways of the chosen field on real terrain; flat drawn ground until it loads or when offline. */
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

  const airfield = createAirfield(scene, lowDetail);
  const scenery = createScenery(scene, lowDetail);
  const water = createWater(scene);
  const earth = createEarth(scene, lowDetail);

  const setField = (field: Field, primary: FieldRunway): void => {
    airfield.build(field, primary);
    scenery.place(field);
    water.setField(field);
    earth.setField(field);
  };
  setField(TRAINING, TRAINING.runways[0]!);

  const setTime = (time: TimeOfDay): void => {
    sky.set(time);
    scenery.setNight(time === 'night');
  };
  setTime('day');

  return {
    sky,
    shadows,
    water,
    earth,
    setTime,
    setField,
    get reflected() {
      return [sky.dome, sky.disc, ...scenery.reflected, ...airfield.meshes];
    },
    /** Keeps shadows, the endless ground and the PAPI relative to the aircraft. */
    follow(position: Vector3): void {
      sun.position.copyFrom(position.subtract(sun.direction.scale(80)));
      // Moving by whole texture tiles is invisible, so the ground never runs out.
      ground.position.x = Math.round(position.x / TILE_M) * TILE_M;
      ground.position.z = Math.round(position.z / TILE_M) * TILE_M;
      airfield.update(position);
      earth.follow(position.x, position.y, position.z);
      ground.setEnabled(!earth.active);
      scenery.setVisible(!earth.active);
      // Real terrain is visible much further than the drawn ground.
      scene.fogDensity = earth.active ? 0.000028 : 0.00009;
    },
  };
}
export type World = ReturnType<typeof createWorld>;
