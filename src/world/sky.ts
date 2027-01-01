import '@babylonjs/core/Engines/Extensions/engine.renderTargetCube';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { ReflectionProbe } from '@babylonjs/core/Probes/reflectionProbe';
import { Scene } from '@babylonjs/core/scene';

export type TimeOfDay = 'day' | 'sunset' | 'night';

interface Preset {
  /** Compass direction and height of the sun (moon at night), degrees. */
  azimuth: number;
  elevation: number;
  sun: Color3;
  sunIntensity: number;
  ambient: number;
  horizon: Color3;
  ramp: [string, string, string];
  disc: Color3;
  environment: number;
}

const PRESETS: Record<TimeOfDay, Preset> = {
  day: { azimuth: 325, elevation: 38, sun: new Color3(1, 0.96, 0.9), sunIntensity: 2.6, ambient: 0.55, horizon: new Color3(0.72, 0.82, 0.9), ramp: ['#2a5fae', '#8fb8e4', '#d3e2ee'], disc: new Color3(1, 0.95, 0.8), environment: 0.8 },
  sunset: { azimuth: 345, elevation: 7, sun: new Color3(1, 0.6, 0.32), sunIntensity: 2.4, ambient: 0.35, horizon: new Color3(0.86, 0.55, 0.38), ramp: ['#23305e', '#8a6488', '#f4a45c'], disc: new Color3(1, 0.62, 0.25), environment: 0.6 },
  night: { azimuth: 20, elevation: 32, sun: new Color3(0.55, 0.65, 0.9), sunIntensity: 0.5, ambient: 0.22, horizon: new Color3(0.035, 0.05, 0.09), ramp: ['#01030a', '#081026', '#141d33'], disc: new Color3(0.8, 0.85, 0.95), environment: 0.15 },
};

export function createSky(scene: Scene) {
  const hemi = new HemisphericLight('sky-light', Vector3.Up(), scene);
  const sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene);

  const gradient = new DynamicTexture('sky', { width: 2048, height: 1024 }, scene, true);
  const dome = CreateSphere('sky', { diameter: 180000, segments: 32, sideOrientation: Mesh.BACKSIDE }, scene);
  const domeMaterial = new StandardMaterial('sky', scene);
  domeMaterial.emissiveTexture = gradient;
  domeMaterial.disableLighting = true;
  domeMaterial.backFaceCulling = false;
  dome.material = domeMaterial;
  dome.infiniteDistance = true;
  dome.applyFog = false;
  dome.isPickable = false;

  const disc = CreateDisc('sun-disc', { radius: 1300, tessellation: 48 }, scene);
  const discMaterial = new StandardMaterial('sun-disc', scene);
  discMaterial.disableLighting = true;
  discMaterial.backFaceCulling = false;
  disc.material = discMaterial;
  disc.billboardMode = Mesh.BILLBOARDMODE_ALL;
  disc.infiniteDistance = true;
  disc.applyFog = false;

  const probe = new ReflectionProbe('env', 128, scene);
  probe.renderList!.push(dome);
  probe.refreshRate = 0;
  scene.environmentTexture = probe.cubeTexture;

  let time: TimeOfDay = 'day';
  const set = (next: TimeOfDay): void => {
    time = next;
    const p = PRESETS[next];
    const az = (p.azimuth * Math.PI) / 180;
    const el = (p.elevation * Math.PI) / 180;
    const toSun = new Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    sun.direction = toSun.scale(-1);
    sun.diffuse = p.sun;
    sun.intensity = p.sunIntensity;
    hemi.intensity = p.ambient;
    hemi.groundColor = new Color3(0.2, 0.22, 0.16);
    disc.position = toSun.scale(60000);
    discMaterial.emissiveColor = p.disc;
    disc.scaling.setAll(next === 'night' ? 0.45 : next === 'sunset' ? 1.3 : 0.8);

    const g = gradient.getContext() as unknown as CanvasRenderingContext2D;
    // Gradient and clouds are drawn in a 512x512 layout, stretched to the texture; stars use real pixels.
    g.setTransform(4, 0, 0, 2, 0, 0);
    const ramp = g.createLinearGradient(0, 0, 0, 512);
    ramp.addColorStop(0, p.ramp[0]);
    ramp.addColorStop(0.4, p.ramp[1]);
    ramp.addColorStop(0.5, p.ramp[2]);
    ramp.addColorStop(0.53, next === 'night' ? '#05070a' : '#7d8772');
    ramp.addColorStop(1, next === 'night' ? '#030405' : '#4a5240');
    g.fillStyle = ramp;
    g.fillRect(0, 0, 512, 512);
    let seed = 3;
    const random = (): number => (seed = (seed * 48271) % 2147483647) / 2147483647;
    if (next === 'night') {
      g.fillStyle = '#cfd8ea';
      g.setTransform(1, 0, 0, 1, 0, 0);
      for (let i = 0; i < 900; i++) g.fillRect(random() * 2048, random() * 480, 1.5, 1);
    } else {
      // Soft cloud puffs, painted on the dome. Decorative: they do not affect flight.
      for (let i = 0; i < 420; i++) {
        const x = random() * 512;
        const y = 150 + random() * 95;
        const r = 4 + random() * 16;
        const puff = g.createRadialGradient(x, y, 0, x, y, r);
        const tint = next === 'sunset' ? '255,190,150' : '255,255,255';
        puff.addColorStop(0, `rgba(${tint},${0.06 + random() * 0.1})`);
        puff.addColorStop(1, `rgba(${tint},0)`);
        g.fillStyle = puff;
        g.fillRect(x - r, y - r / 2, r * 2, r);
      }
    }
    gradient.update(false);

    scene.clearColor = new Color4(p.horizon.r, p.horizon.g, p.horizon.b, 1);
    scene.fogMode = Scene.FOGMODE_EXP2;
    scene.fogDensity = 0.00009;
    scene.fogColor = p.horizon;
    scene.environmentIntensity = p.environment;
    probe.cubeTexture.resetRefreshCounter();
  };

  return { sun, dome, disc, set, get time() { return time; } };
}
export type Sky = ReturnType<typeof createSky>;
