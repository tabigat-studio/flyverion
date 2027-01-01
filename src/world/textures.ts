import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import type { Scene } from '@babylonjs/core/scene';

/**
 * PBR texture sets (albedo, normal, roughness) generated in code: no downloads and no third-party licences.
 * Every generator is periodic, so the textures tile without seams.
 */
export interface Sample {
  color: [number, number, number];
  height: number;
  roughness: number;
}
export type Surface = (u: number, v: number) => Sample;

export interface TextureSet {
  albedo: DynamicTexture;
  normal: DynamicTexture;
  /** roughness in G, metallic multiplier in B */
  orm: DynamicTexture;
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

/** Value noise with `cells` lattice points across the tile. */
export function noise(u: number, v: number, cells: number, seed: number): number {
  const x = u * cells;
  const y = v * cells;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = (x - x0) ** 2 * (3 - 2 * (x - x0));
  const fy = (y - y0) ** 2 * (3 - 2 * (y - y0));
  const at = (i: number, j: number): number => hash(((i % cells) + cells) % cells, ((j % cells) + cells) % cells, seed);
  const top = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
  const bottom = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
  return top + (bottom - top) * fy;
}

const mix = (a: [number, number, number], b: [number, number, number], t: number): [number, number, number] =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export const surfaces = {
  grass: (u: number, v: number): Sample => {
    const patch = noise(u, v, 6, 1) * 0.6 + noise(u, v, 23, 2) * 0.4;
    const blade = noise(u, v, 128, 3);
    const c = mix(mix([58, 88, 38], [112, 128, 55], patch), [40, 62, 28], blade * 0.45);
    return { color: c, height: blade * 0.8 + patch * 0.2, roughness: 0.93 };
  },
  asphalt: (u: number, v: number): Sample => {
    const stone = noise(u, v, 160, 4);
    const stain = noise(u, v, 7, 5);
    const g = 44 + stone * 34 - stain * 12;
    return { color: [g, g + 1, g + 4], height: stone, roughness: 0.78 + stain * 0.18 };
  },
  concrete: (u: number, v: number): Sample => {
    const grain = noise(u, v, 128, 6);
    const stain = noise(u, v, 9, 7);
    const joint = u % 0.25 < 0.006 || v % 0.25 < 0.006;
    const g = joint ? 90 : 148 + grain * 26 - stain * 22;
    return { color: [g, g - 2, g - 8], height: joint ? 0 : 0.6 + grain * 0.3, roughness: 0.85 };
  },
  corrugated: (u: number, v: number): Sample => {
    const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 24);
    const rust = Math.max(0, noise(u, v, 11, 8) - 0.62) * 2.2;
    return { color: mix([168, 176, 184], [128, 82, 52], rust), height: wave * 3, roughness: 0.42 + rust * 0.5 };
  },
  plaster: (u: number, v: number): Sample => {
    const n = noise(u, v, 96, 9);
    const g = 205 + n * 30;
    return { color: [g, g - 6, g - 16], height: n * 0.5, roughness: 0.9 };
  },
  roof: (u: number, v: number): Sample => {
    const row = (v * 14) % 1;
    const n = noise(u, v, 48, 10);
    return { color: mix([128, 58, 40], [88, 40, 32], n), height: row * 1.5, roughness: 0.75 };
  },
  /** Aircraft skin: panel joints and rivet rows. The albedo stays white so the paint colour is kept. */
  skin: (u: number, v: number): Sample => {
    const joint = u % 0.5 < 0.006 || v % 0.5 < 0.006;
    const near = (x: number): boolean => Math.abs((x % 0.5) - 0.028) < 0.006;
    const rivet = (near(u) && (v * 40) % 1 < 0.3) || (near(v) && (u * 40) % 1 < 0.3);
    const wear = noise(u, v, 12, 11);
    return {
      color: [255, 255, 255],
      height: joint ? -1.2 : rivet ? 0.7 : 0,
      roughness: joint ? 0.9 : 0.82 + wear * 0.36,
    };
  },
} satisfies Record<string, Surface>;

export function textureSet(scene: Scene, name: string, surface: Surface, size: number, bump = 2): TextureSet {
  const heights = new Float32Array(size * size);
  const albedoData = new ImageData(size, size);
  const ormData = new ImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const s = surface(x / size, y / size);
      heights[i] = s.height;
      albedoData.data.set([s.color[0], s.color[1], s.color[2], 255], i * 4);
      ormData.data.set([255, Math.min(1, s.roughness) * 255, 255, 255], i * 4);
    }
  }
  const normalData = new ImageData(size, size);
  const at = (x: number, y: number): number => heights[((y + size) % size) * size + ((x + size) % size)]!;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * bump;
      const dy = (at(x, y - 1) - at(x, y + 1)) * bump;
      const k = 127.5 / Math.hypot(dx, dy, 1);
      normalData.data.set([127.5 + dx * k, 127.5 + dy * k, 127.5 + k, 255], (y * size + x) * 4);
    }
  }
  const upload = (suffix: string, data: ImageData, gamma: boolean): DynamicTexture => {
    const t = new DynamicTexture(`${name}-${suffix}`, { width: size, height: size }, scene, true);
    (t.getContext() as unknown as CanvasRenderingContext2D).putImageData(data, 0, 0);
    t.gammaSpace = gamma;
    t.update(false);
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  };
  return { albedo: upload('albedo', albedoData, true), normal: upload('normal', normalData, false), orm: upload('orm', ormData, false) };
}

export function pbr(scene: Scene, name: string, set: TextureSet, tilesU = 1, tilesV = 1): PBRMaterial {
  const m = new PBRMaterial(name, scene);
  // Each set belongs to one material. DynamicTexture.clone() would not copy the canvas pixels.
  const { albedo, normal, orm } = set;
  for (const t of [albedo, normal, orm]) {
    t.uScale = tilesU;
    t.vScale = tilesV;
  }
  m.albedoTexture = albedo;
  m.bumpTexture = normal;
  m.metallicTexture = orm;
  m.useRoughnessFromMetallicTextureAlpha = false;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useMetallnessFromMetallicTextureBlue = true;
  m.metallic = 0;
  m.roughness = 1;
  return m;
}
