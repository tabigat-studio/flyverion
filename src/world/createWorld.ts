import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { Scene } from '@babylonjs/core/scene';

const HORIZON = new Color3(0.72, 0.82, 0.9);

export interface World {
  shadows: ShadowGenerator;
  /** Keeps the shadow-casting light centred on the aircraft. */
  follow(position: Vector3): void;
}

/** A flat training area with one 1200 m runway heading north. Not yet a real place. */
export function createWorld(scene: Scene, lowDetail: boolean): World {
  scene.clearColor = new Color4(HORIZON.r, HORIZON.g, HORIZON.b, 1);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00009;
  scene.fogColor = HORIZON;
  scene.imageProcessingConfiguration.toneMappingEnabled = true;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = 1.1;

  const hemi = new HemisphericLight('sky-light', Vector3.Up(), scene);
  hemi.intensity = 0.65;
  hemi.groundColor = new Color3(0.25, 0.27, 0.2);
  const sun = new DirectionalLight('sun', new Vector3(-0.5, -0.75, 0.35).normalize(), scene);
  sun.intensity = 1.9;
  sun.autoUpdateExtends = false;
  sun.orthoLeft = sun.orthoBottom = -12;
  sun.orthoRight = sun.orthoTop = 12;
  sun.shadowMinZ = 1;
  sun.shadowMaxZ = 120;
  const shadows = new ShadowGenerator(lowDetail ? 512 : 2048, sun);
  shadows.usePercentageCloserFiltering = true;
  shadows.bias = 0.002;
  shadows.normalBias = 0.02;

  // Sky dome: gradient texture, also captured once for reflections on paint and glass.
  const gradient = new DynamicTexture('sky', { width: 4, height: 256 }, scene, true);
  const sg = gradient.getContext() as unknown as CanvasRenderingContext2D;
  const ramp = sg.createLinearGradient(0, 0, 0, 256);
  ramp.addColorStop(0, '#2a5fae');
  ramp.addColorStop(0.42, '#8fb8e4');
  ramp.addColorStop(0.5, '#d3e2ee');
  ramp.addColorStop(0.53, '#7d8772');
  ramp.addColorStop(1, '#4a5240');
  sg.fillStyle = ramp;
  sg.fillRect(0, 0, 4, 256);
  gradient.update(false);
  const sky = CreateSphere('sky', { diameter: 30000, segments: 24, sideOrientation: 1 }, scene);
  const skyMaterial = new StandardMaterial('sky', scene);
  skyMaterial.emissiveTexture = gradient;
  skyMaterial.disableLighting = true;
  skyMaterial.backFaceCulling = false;
  sky.material = skyMaterial;
  sky.infiniteDistance = true;
  sky.applyFog = false;
  const probe = new ReflectionProbe('env', 64, scene);
  probe.renderList!.push(sky);
  probe.refreshRate = 0;
  scene.environmentTexture = probe.cubeTexture;
  scene.environmentIntensity = 0.7;

  const flat = (name: string, color: Color3): StandardMaterial => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = color;
    m.specularColor = Color3.Black();
    return m;
  };

  // Deterministic noise so that height and speed can be judged from the ground.
  let seed = 7;
  const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const speckle = (name: string, base: string, tones: string[], count: number, size: number): DynamicTexture => {
    const t = new DynamicTexture(name, { width: 512, height: 512 }, scene, true);
    const g = t.getContext() as unknown as CanvasRenderingContext2D;
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < count; i++) {
      g.fillStyle = tones[Math.floor(random() * tones.length)]!;
      g.fillRect(random() * 512, random() * 512, 1 + random() * size, 1 + random() * size);
    }
    t.update();
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  };

  const grass = flat('grass', Color3.White());
  const grassTexture = speckle('grass', '#4c6b33', ['#557539', '#43602d', '#5e7c3c', '#6b7a3a'], 2600, 26);
  grassTexture.uScale = grassTexture.vScale = 120;
  grass.diffuseTexture = grassTexture;
  const ground = CreateGround('ground', { width: 24000, height: 24000 }, scene);
  ground.material = grass;
  ground.receiveShadows = true;

  const asphalt = flat('asphalt', Color3.White());
  const asphaltTexture = speckle('asphalt', '#34363a', ['#3b3d41', '#2d2f33', '#43454a'], 5000, 4);
  asphaltTexture.uScale = 2;
  asphaltTexture.vScale = 60;
  asphalt.diffuseTexture = asphaltTexture;
  asphalt.zOffset = -4;
  asphalt.zOffsetUnits = -4;
  const paint = flat('paint', new Color3(0.92, 0.92, 0.88));
  paint.zOffset = -8;
  const strip = (name: string, width: number, depth: number, x: number, z: number, y: number, material: StandardMaterial): void => {
    const mesh = CreateGround(name, { width, height: depth }, scene);
    mesh.position.set(x, y, z);
    mesh.material = material;
    mesh.receiveShadows = true;
  };
  // Offsets are large enough to avoid z-fighting when seen from a distance.
  strip('runway', 30, 1200, 0, 550, 0.012, asphalt);
  for (let z = 40; z < 1080; z += 50) strip('centre', 0.6, 30, 0, z, 0.024, paint);
  for (const z of [-30, 1130]) for (let x = -11; x <= 11; x += 3.2) strip('threshold', 1.6, 24, x, z, 0.024, paint);
  for (const x of [-13.8, 13.8]) strip('edge', 0.5, 1190, x, 550, 0.024, paint);

  const scatter = (mesh: ReturnType<typeof CreateBox>, count: number, make: () => Matrix): void => {
    for (let i = 0; i < count; i++) mesh.thinInstanceAdd(make(), i === count - 1);
    mesh.alwaysSelectAsActiveMesh = true;
  };
  const spot = (): [number, number] => {
    for (;;) {
      const x = (random() - 0.5) * 6000;
      const z = (random() - 0.5) * 6000 + 500;
      if (Math.abs(x) > 90 || z < -300 || z > 1400) return [x, z];
    }
  };
  const tree = CreateCylinder('tree', { diameterTop: 0, diameterBottom: 5, height: 9, tessellation: 7 }, scene);
  tree.material = flat('tree', new Color3(0.14, 0.26, 0.12));
  scatter(tree, lowDetail ? 500 : 1600, () => {
    const [x, z] = spot();
    const s = 0.6 + random();
    return Matrix.Compose(new Vector3(s, s, s), Quaternion.Identity(), new Vector3(x, 4.5 * s, z));
  });
  const house = CreateBox('house', { size: 1 }, scene);
  house.material = flat('house', new Color3(0.72, 0.62, 0.52));
  scatter(house, 160, () => {
    const [x, z] = spot();
    const h = 4 + random() * 5;
    return Matrix.Compose(new Vector3(8 + random() * 10, h, 8 + random() * 10), Quaternion.Identity(), new Vector3(x, h / 2, z));
  });
  const hangar = CreateCylinder('hangar', { diameter: 16, height: 24, tessellation: 24, arc: 0.5 }, scene);
  hangar.material = flat('hangar', new Color3(0.62, 0.65, 0.68));
  hangar.material.backFaceCulling = false;
  hangar.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  hangar.position.set(-55, 0, 120);
  for (const z of [160, 200]) hangar.createInstance(`hangar-${z}`).position.set(-55, 0, z);

  return {
    shadows,
    follow(position) {
      sun.position.copyFrom(position.subtract(sun.direction.scale(50)));
    },
  };
}
