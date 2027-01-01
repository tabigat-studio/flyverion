/**
 * Real terrain and satellite imagery, free and without accounts:
 * elevation from AWS Open Data "Terrain Tiles", imagery from EOxCloudless 2016 (CC BY 4.0).
 * Attribution is shown on screen and listed in docs/ATTRIBUTION.md.
 */
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { Field } from '../../geo/airports';
import {
  children, fromLocal, groundHeight, heightGrid, latLonOf, MAX_ZOOM, ROOT_ZOOM, sampleGrid, tileKey, tileOf,
  tileWidthM, toLocal, type LatLon, type Tile,
} from './tiles';

const IMAGERY = (t: Tile): string => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${t.z}/${t.y}/${t.x}.jpg`;
const ELEVATION = (t: Tile): string => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${t.z}/${t.x}/${t.y}.png`;

const VIEW_M = 45_000;
const PARALLEL = 6;
const KEEP_MS = 30_000;

interface Node {
  tile: Tile;
  /** Flat-frame centre and size, metres. */
  east: number;
  north: number;
  size: number;
  state: 'wanted' | 'loading' | 'ready' | 'failed';
  retryAt: number;
  mesh?: Mesh;
  /** Heights as drawn, relative to the field. */
  grid?: Float32Array;
  usedAt: number;
}

async function bitmap(url: string): Promise<ImageBitmap> {
  const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return createImageBitmap(await response.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
}

export function createEarth(scene: Scene, lowDetail: boolean) {
  const segments = lowDetail ? 32 : 64;
  const maxZoom = lowDetail ? MAX_ZOOM - 1 : MAX_ZOOM;
  const reader = document.createElement('canvas');
  reader.width = reader.height = 256;
  const pixels = reader.getContext('2d', { willReadFrequently: true })!;

  let field: Field | null = null;
  let origin: LatLon = { latDeg: 0, lonDeg: 0 };
  let generation = 0;
  let loading = 0;
  let nextUpdate = 0;
  let active = false;
  const nodes = new Map<string, Node>();

  const dispose = (node: Node): void => {
    node.mesh?.dispose(false, true);
    node.mesh = undefined;
    node.grid = undefined;
  };

  const node = (tile: Tile): Node => {
    const key = tileKey(tile);
    let n = nodes.get(key);
    if (!n) {
      const centre = latLonOf(tile.x + 0.5, tile.y + 0.5, tile.z);
      const [east, north] = toLocal(origin, centre);
      n = { tile, east, north, size: tileWidthM(centre.latDeg, tile.z), state: 'wanted', retryAt: 0, usedAt: 0 };
      nodes.set(key, n);
    }
    return n;
  };

  const build = (n: Node, elevation: Float32Array, image: ImageBitmap): void => {
    const here = field!;
    const { tile } = n;
    const spacing = n.size / segments;
    const row = segments + 1;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const grid = new Float32Array(row * row);
    // Drawn slightly below the runway so that the two never fight for the same depth.
    const sink = Math.max(0.2, spacing * 0.01);
    for (let r = 0; r <= segments; r++) {
      for (let c = 0; c <= segments; c++) {
        const [east, north] = toLocal(origin, latLonOf(tile.x + c / segments, tile.y + r / segments, tile.z));
        const i = r * row + c;
        const height = groundHeight(here, elevation[i]!, east, north, Math.max(150, spacing * 1.5));
        grid[i] = height;
        positions.push(east, height === 0 ? -sink : height, north);
        uvs.push(c / segments, 1 - r / segments);
      }
    }
    for (let r = 0; r < segments; r++) {
      for (let c = 0; c < segments; c++) {
        const i = r * row + c;
        indices.push(i, i + row, i + 1, i + 1, i + row, i + row + 1);
      }
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    // Skirts hang from the edges and hide the cracks between levels of detail.
    const drop = Math.max(40, n.size * 0.03);
    const edges = [
      (k: number) => k,
      (k: number) => segments * row + segments - k,
      (k: number) => (segments - k) * row,
      (k: number) => k * row + segments,
    ];
    for (const edge of edges) {
      const base = positions.length / 3;
      for (let k = 0; k <= segments; k++) {
        const i = edge(k);
        positions.push(positions[i * 3]!, positions[i * 3 + 1]! - drop, positions[i * 3 + 2]!);
        uvs.push(uvs[i * 2]!, uvs[i * 2 + 1]!);
        normals.push(normals[i * 3]!, normals[i * 3 + 1]!, normals[i * 3 + 2]!);
      }
      for (let k = 0; k < segments; k++) indices.push(edge(k), base + k, edge(k + 1), edge(k + 1), base + k, base + k + 1);
    }
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    data.normals = normals;
    const mesh = new Mesh(`terrain-${tileKey(tile)}`, scene);
    data.applyToMesh(mesh);

    const texture = new DynamicTexture(`imagery-${tileKey(tile)}`, { width: image.width, height: image.height }, scene, true);
    (texture.getContext() as unknown as CanvasRenderingContext2D).drawImage(image, 0, 0);
    texture.update();
    texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 8;
    const material = new StandardMaterial(`imagery-${tileKey(tile)}`, scene);
    material.diffuseTexture = texture;
    // Satellite pictures are already lit by the sun; this keeps them from washing out.
    material.diffuseColor = new Color3(0.55, 0.55, 0.55);
    material.specularColor = Color3.Black();
    material.backFaceCulling = false;
    mesh.material = material;
    mesh.receiveShadows = tile.z >= MAX_ZOOM - 1;
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.setEnabled(false);
    n.mesh = mesh;
    n.grid = grid;
  };

  const load = async (n: Node): Promise<void> => {
    const started = generation;
    n.state = 'loading';
    loading++;
    try {
      const [dem, image] = await Promise.all([bitmap(ELEVATION(n.tile)), bitmap(IMAGERY(n.tile))]);
      if (started !== generation) return;
      pixels.drawImage(dem, 0, 0, 256, 256);
      build(n, heightGrid(pixels.getImageData(0, 0, 256, 256).data, 256, segments), image);
      n.state = 'ready';
      dem.close();
      image.close();
    } catch {
      // Offline or blocked: keep what is already drawn and try again later.
      n.state = 'failed';
      n.retryAt = performance.now() + 15_000;
    } finally {
      loading--;
    }
  };

  /** Chooses which tiles to show for the aircraft position and starts the missing ones. */
  const update = (x: number, height: number, z: number, now: number): void => {
    const here = fromLocal(origin, x, z);
    const [cx, cy] = tileOf(here, ROOT_ZOOM);
    const count = 2 ** ROOT_ZOOM;
    const reach = Math.ceil(VIEW_M / tileWidthM(here.latDeg, ROOT_ZOOM));
    const wanted: Array<{ n: Node; distance: number }> = [];
    const visible = new Set<Node>();
    const distanceTo = (n: Node): number =>
      Math.hypot(Math.max(0, Math.abs(x - n.east) - n.size / 2), Math.max(0, Math.abs(z - n.north) - n.size / 2), Math.max(0, height));

    const visit = (tile: Tile): void => {
      const n = node(tile);
      const distance = distanceTo(n);
      n.usedAt = now;
      if (n.state === 'wanted' || (n.state === 'failed' && now > n.retryAt)) wanted.push({ n, distance });
      if (tile.z < maxZoom && distance < n.size * 1.3) {
        const parts = children(tile);
        parts.forEach(visit);
        // A tile is replaced only when all four finer ones can be drawn, so there are no holes.
        if (parts.every((p) => covered(p))) return;
        for (const p of parts) hide(p);
      }
      if (n.state === 'ready') visible.add(n);
    };
    const covered = (tile: Tile): boolean => {
      const n = nodes.get(tileKey(tile))!;
      return visible.has(n) || (tile.z < maxZoom && children(tile).every((p) => nodes.has(tileKey(p)) && covered(p)));
    };
    const hide = (tile: Tile): void => {
      const n = nodes.get(tileKey(tile));
      if (!n) return;
      visible.delete(n);
      if (tile.z < maxZoom) children(tile).forEach(hide);
    };

    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const tile = { z: ROOT_ZOOM, x: (Math.floor(cx) + dx + count) % count, y: Math.floor(cy) + dy };
        if (tile.y >= 0 && tile.y < count && distanceTo(node(tile)) < VIEW_M) visit(tile);
      }
    }

    // Coarse tiles first, so the whole view fills quickly, then the nearest.
    wanted.sort((a, b) => a.n.tile.z - b.n.tile.z || a.distance - b.distance);
    for (const { n } of wanted.slice(0, Math.max(0, PARALLEL - loading))) void load(n);

    for (const [key, n] of nodes) {
      n.mesh?.setEnabled(visible.has(n));
      if (n.usedAt !== now && n.state !== 'loading' && now - n.usedAt > KEEP_MS) {
        dispose(n);
        nodes.delete(key);
      }
    }
    // Real ground replaces the drawn one only once the tile under the aircraft is there.
    const under = nodes.get(tileKey({ z: ROOT_ZOOM, x: Math.floor(cx), y: Math.floor(cy) }));
    active = !!under && covered(under.tile);
  };

  return {
    get active() {
      return active;
    },
    /** `null` turns the real world off (the fictional training field). */
    setField(next: Field | null): void {
      generation++;
      for (const n of nodes.values()) dispose(n);
      nodes.clear();
      active = false;
      nextUpdate = 0;
      // Web Mercator stops short of the poles.
      field = next?.origin && Math.abs(next.origin.latDeg) < 80 ? next : null;
      if (field) origin = field.origin!;
    },
    follow(x: number, height: number, z: number): void {
      const now = performance.now();
      if (!field || now < nextUpdate) return;
      nextUpdate = now + 250;
      update(x, height, z, now);
    },
    /** Height of the drawn terrain above the field, from the finest tile there is. */
    heightAt(east: number, north: number): number {
      if (!field || !active) return 0;
      const p = fromLocal(origin, east, north);
      for (let z = maxZoom; z >= ROOT_ZOOM; z--) {
        const [tx, ty] = tileOf(p, z);
        const n = nodes.get(tileKey({ z, x: Math.floor(tx), y: Math.floor(ty) }));
        if (n?.grid) return sampleGrid(n.grid, segments, tx % 1, ty % 1);
      }
      return 0;
    },
  };
}
export type Earth = ReturnType<typeof createEarth>;
