import { ColorCurves } from '@babylonjs/core/Materials/colorCurves';
import { ImageProcessingConfiguration } from '@babylonjs/core/Materials/imageProcessingConfiguration';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline';
import { VolumetricLightScatteringPostProcess } from '@babylonjs/core/PostProcesses/volumetricLightScatteringPostProcess';
import type { Scene } from '@babylonjs/core/scene';
import type { World } from './createWorld';

export type Quality = 'high' | 'medium' | 'low';
export type Grade = 'natural' | 'cinema' | 'warm' | 'off';

export interface GraphicsOptions {
  quality: Quality;
  grade: Grade;
}

/** Bloom, volumetric sun shafts, colour grading and reflections, sized by quality level. */
export function createEffects(scene: Scene, camera: Camera, world: World, aircraft: () => AbstractMesh[]) {
  let pipeline: DefaultRenderingPipeline | null = null;
  let shafts: VolumetricLightScatteringPostProcess | null = null;

  const grade = (name: Grade): void => {
    const ip = scene.imageProcessingConfiguration;
    const night = world.sky.time === 'night';
    ip.toneMappingEnabled = name !== 'off';
    ip.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    ip.exposure = name === 'off' ? 1 : night ? 1.5 : 1.15;
    ip.contrast = name === 'cinema' ? 1.25 : name === 'off' ? 1 : 1.1;
    const curves = new ColorCurves();
    if (name === 'cinema') {
      // teal shadows, warm highlights
      curves.shadowsHue = 200;
      curves.shadowsDensity = 45;
      curves.highlightsHue = 30;
      curves.highlightsDensity = 40;
      curves.globalSaturation = 8;
    } else if (name === 'warm') {
      curves.globalHue = 32;
      curves.globalDensity = 35;
      curves.globalSaturation = 14;
    } else {
      curves.globalSaturation = 12;
    }
    ip.colorCurvesEnabled = name !== 'off';
    ip.colorCurves = curves;
    ip.vignetteEnabled = name === 'cinema';
    ip.vignetteWeight = 2.2;
  };

  return {
    apply({ quality, grade: gradeName }: GraphicsOptions): void {
      shafts?.dispose(camera);
      pipeline?.dispose();
      shafts = null;
      pipeline = null;

      const engine = scene.getEngine();
      if (quality !== 'low') {
        shafts = new VolumetricLightScatteringPostProcess(
          'sun-shafts', { postProcessRatio: 1, passRatio: quality === 'high' ? 0.5 : 0.25 },
          camera, world.sky.disc, quality === 'high' ? 64 : 32, Texture.BILINEAR_SAMPLINGMODE, engine, false,
        );
        const day = world.sky.time === 'day';
        shafts.exposure = day ? 0.12 : world.sky.time === 'sunset' ? 0.28 : 0.1;
        shafts.weight = 0.55;
        shafts.decay = 0.965;
        shafts.density = 0.9;
      }
      pipeline = new DefaultRenderingPipeline('post', true, scene, [camera]);
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = quality !== 'low';
      pipeline.bloomThreshold = 0.82;
      pipeline.bloomWeight = world.sky.time === 'day' ? 0.2 : 0.55;
      pipeline.bloomKernel = quality === 'high' ? 64 : 32;
      pipeline.bloomScale = 0.5;
      grade(gradeName);
      world.water.setReflections(
        quality === 'high' ? 1024 : quality === 'medium' ? 384 : 0,
        [...world.reflected, ...aircraft()],
      );
    },
  };
}
