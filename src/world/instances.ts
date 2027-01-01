import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';

export interface Placement {
  position: [number, number, number];
  scale?: [number, number, number];
  yaw?: number;
  color?: [number, number, number];
}

/** Draws every placement of one mesh in a single draw call (thin instances). */
export function instance(mesh: Mesh, placements: Placement[]): Mesh {
  const matrices = new Float32Array(placements.length * 16);
  placements.forEach((p, i) => {
    Matrix.Compose(
      Vector3.FromArray(p.scale ?? [1, 1, 1]),
      Quaternion.RotationAxis(Vector3.Up(), p.yaw ?? 0),
      Vector3.FromArray(p.position),
    ).copyToArray(matrices, i * 16);
  });
  mesh.thinInstanceSetBuffer('matrix', matrices, 16, true);
  if (placements.some((p) => p.color)) {
    const colors = new Float32Array(placements.length * 4);
    placements.forEach((p, i) => colors.set([...(p.color ?? [1, 1, 1]), 1], i * 4));
    mesh.thinInstanceSetBuffer('color', colors, 4, true);
  }
  mesh.thinInstanceRefreshBoundingInfo();
  mesh.alwaysSelectAsActiveMesh = true;
  return mesh;
}
