import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import type { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';
import type { AircraftDefinition } from '../aircraft/types';

/** Babylon axes here: x = east, y = up, z = north. 1 unit = 1 m. */
export function createScene(engine: Engine, canvas: HTMLCanvasElement, aircraft: AircraftDefinition): Scene {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.52, 0.71, 0.9, 1);

  const camera = new ArcRotateCamera('camera', -Math.PI / 2.6, 1.25, 26, new Vector3(0, 1.5, 0), scene);
  camera.lowerRadiusLimit = 12;
  camera.upperRadiusLimit = 400;
  camera.upperBetaLimit = Math.PI / 2 - 0.02;
  camera.maxZ = 20000;
  // Portrait screens: keep the horizontal field of view so the wings stay in frame.
  const fitCamera = (): void => {
    const portrait = canvas.clientHeight > canvas.clientWidth;
    camera.fovMode = portrait ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
  };
  fitCamera();
  engine.onResizeObservable.add(fitCamera);
  camera.attachControl(canvas, true);

  new HemisphericLight('sky', new Vector3(0, 1, 0), scene).intensity = 0.7;
  new DirectionalLight('sun', new Vector3(-0.4, -1, 0.3), scene).intensity = 0.8;

  const material = (name: string, color: Color3): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    return m;
  };

  CreateGround('grass', { width: 4000, height: 4000 }, scene).material = material('grass', new Color3(0.24, 0.38, 0.2));

  const runway = CreateGround('runway', { width: 30, height: 1200 }, scene);
  runway.position.set(0, 0.03, 500);
  runway.material = material('asphalt', new Color3(0.14, 0.15, 0.16));

  const paint = material('paint', new Color3(0.92, 0.92, 0.9));
  for (let z = -60; z < 1080; z += 50) {
    const mark = CreateGround(`centerline-${z}`, { width: 0.6, height: 30 }, scene);
    mark.position.set(0, 0.06, z);
    mark.material = paint;
  }

  createPlaceholderAircraft(scene, aircraft, material('placeholder', new Color3(0.9, 0.55, 0.15)));
  return scene;
}

/** TEMPORARY stand-in at real scale. Replaced by a Blender GLB model in stage 2. */
function createPlaceholderAircraft(scene: Scene, a: AircraftDefinition, material: StandardMaterial): void {
  const root = new TransformNode('aircraft-placeholder', scene);
  const { wingSpanM, lengthM, heightM } = a.dimensions;
  const part = (name: string, width: number, height: number, depth: number, y: number, z: number): void => {
    const mesh = CreateBox(name, { width, height, depth }, scene);
    mesh.position.set(0, y, z);
    mesh.material = material;
    mesh.parent = root;
  };
  part('fuselage', 1.1, 1.3, lengthM, 1.4, 0);
  part('wing', wingSpanM, 0.18, 1.5, 2.1, 0.6);
  part('stabilizer', 3.4, 0.12, 0.9, 1.6, -lengthM / 2 + 0.5);
  part('fin', 0.12, heightM - 1.4, 1.0, 1.4 + (heightM - 1.4) / 2, -lengthM / 2 + 0.5);
  part('gear', 2.4, 0.5, 0.5, 0.35, 0.3);
}
