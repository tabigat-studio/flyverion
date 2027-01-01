import '@babylonjs/core/Engines/Extensions/engine.renderTarget';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { FresnelParameters } from '@babylonjs/core/Materials/fresnelParameters';
import { MirrorTexture } from '@babylonjs/core/Materials/Textures/mirrorTexture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Plane } from '@babylonjs/core/Maths/math.plane';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { LAKE } from './scenery';
import { textureSet, noise } from './textures';

/** A lake and an optional wet runway, both using one planar mirror. */
export function createWater(scene: Scene) {
  const ripples = textureSet(scene, 'ripples', (u, v) => ({
    color: [0, 0, 0], roughness: 0, height: noise(u, v, 16, 21) + noise(u, v, 48, 22) * 0.5,
  }), 256, 0.6).normal;
  ripples.uScale = 6;
  ripples.vScale = 18;
  ripples.level = 0.35;

  const lake = new StandardMaterial('lake', scene);
  lake.diffuseColor = new Color3(0.03, 0.09, 0.12);
  lake.specularColor = new Color3(0.6, 0.6, 0.6);
  lake.specularPower = 180;
  lake.bumpTexture = ripples;
  const lakeMesh = CreateGround('lake', { width: LAKE.width, height: LAKE.depth }, scene);
  lakeMesh.position.set(LAKE.x, 0.03, LAKE.z);
  lakeMesh.material = lake;
  lake.zOffset = -4;

  const wet = new StandardMaterial('wet', scene);
  wet.diffuseColor = Color3.Black();
  wet.specularColor = new Color3(0.3, 0.3, 0.3);
  wet.alpha = 0.55;
  const fresnel = new FresnelParameters();
  fresnel.bias = 0.12;
  fresnel.power = 3;
  fresnel.leftColor = Color3.White();
  fresnel.rightColor = Color3.Black();
  wet.opacityFresnelParameters = fresnel;
  const wetMesh = CreateGround('wet-runway', { width: 30, height: 1200 }, scene);
  wetMesh.position.set(0, 0.03, 550);
  wetMesh.material = wet;
  wet.zOffset = -6;
  wetMesh.setEnabled(false);

  let mirror: MirrorTexture | null = null;
  let list: AbstractMesh[] = [];
  return {
    setWet(on: boolean): void {
      wetMesh.setEnabled(on);
    },
    /** size 0 turns reflections off. */
    setReflections(size: number, meshes: AbstractMesh[]): void {
      mirror?.dispose();
      mirror = null;
      list = meshes;
      lake.reflectionTexture = wet.reflectionTexture = null;
      lake.emissiveColor = size ? Color3.Black() : new Color3(0.03, 0.06, 0.09);
      wet.alpha = size ? 0.55 : 0.2;
      if (!size) return;
      mirror = new MirrorTexture('mirror', size, scene, true);
      mirror.mirrorPlane = Plane.FromPositionAndNormal(new Vector3(0, 0.03, 0), new Vector3(0, -1, 0));
      mirror.renderList = list;
      mirror.level = 0.6;
      lake.reflectionTexture = wet.reflectionTexture = mirror;
    },
  };
}
