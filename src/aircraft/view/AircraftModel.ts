import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { BaseTexture } from '@babylonjs/core/Materials/Textures/baseTexture';
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import '@babylonjs/loaders/glTF/2.0';
import lod1Url from '../../../assets/models/c172s_lod1.glb?url';
import lod0Url from '../../../assets/models/c172s.glb?url';

const LOD_DISTANCE_M = 60;

export interface ModelLevel {
  root: TransformNode;
  meshes: AbstractMesh[];
  node(name: string): TransformNode | undefined;
}

async function bytes(url: string): Promise<Uint8Array> {
  if (url.startsWith('data:')) {
    return Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Model download failed: ${response.status}`);
  return new Uint8Array(await response.arrayBuffer());
}

/** Loads the Blender-built GLB levels of detail under one airframe node. */
export class AircraftModel {
  readonly airframe: TransformNode;
  readonly levels: ModelLevel[] = [];

  private constructor(scene: Scene) {
    this.airframe = new TransformNode('airframe', scene);
  }

  static async load(scene: Scene, lowDetail: boolean): Promise<AircraftModel> {
    const model = new AircraftModel(scene);
    for (const url of lowDetail ? [lod1Url] : [lod0Url, lod1Url]) {
      const container = await LoadAssetContainerAsync(await bytes(url), scene, { pluginExtension: '.glb' });
      container.addAllToScene();
      const root = container.rootNodes[0] as TransformNode;
      root.parent = model.airframe;
      const nodes = new Map<string, TransformNode>();
      for (const n of [...container.transformNodes, ...container.meshes]) nodes.set(n.name, n as TransformNode);
      model.levels.push({ root, meshes: container.meshes, node: (name) => nodes.get(name) });
    }
    return model;
  }

  /** Adds panel joints, rivets and uneven gloss to the painted parts. */
  applySkin(set: { normal: BaseTexture; orm: BaseTexture }): void {
    const done = new Set<unknown>();
    for (const mesh of this.levels.flatMap((l) => l.meshes)) {
      const material = mesh.material;
      if (!(material instanceof PBRMaterial) || done.has(material) || !/^(paint_|metal)/.test(material.name)) continue;
      done.add(material);
      material.bumpTexture = set.normal;
      material.metallicTexture = set.orm;
      material.useRoughnessFromMetallicTextureAlpha = false;
      material.useRoughnessFromMetallicTextureGreen = true;
      material.useMetallnessFromMetallicTextureBlue = true;
    }
  }

  updateLod(cameraPosition: Vector3): void {
    if (this.levels.length < 2) return;
    const far = Vector3.Distance(cameraPosition, this.airframe.position) > LOD_DISTANCE_M;
    this.levels[0]!.root.setEnabled(!far);
    this.levels[1]!.root.setEnabled(far);
  }
}
