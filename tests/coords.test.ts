import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { describe, expect, it } from 'vitest';
import { rotate, type Quat, type V3 } from '../src/aircraft/physics/math';
import { attitudeToScene, toScene } from '../src/aircraft/view/coords';

/** The drawn model has its nose on local +z, right wing on +x and roof on +y. */
const drawn = (q: Quat, local: Vector3): Vector3 =>
  Vector3.TransformNormal(local, Matrix.Compose(Vector3.One(), attitudeToScene(q), Vector3.Zero()));

const yaw = (deg: number): Quat => [Math.cos((deg * Math.PI) / 360), 0, 0, Math.sin((deg * Math.PI) / 360)];
const pitch = (deg: number): Quat => [Math.cos((deg * Math.PI) / 360), 0, Math.sin((deg * Math.PI) / 360), 0];
const roll = (deg: number): Quat => [Math.cos((deg * Math.PI) / 360), Math.sin((deg * Math.PI) / 360), 0, 0];

describe('aircraft attitude on screen', () => {
  const axes: [string, Vector3, V3][] = [
    ['nose', new Vector3(0, 0, 1), [1, 0, 0]],
    ['right wing', new Vector3(1, 0, 0), [0, 1, 0]],
    ['roof', new Vector3(0, 1, 0), [0, 0, -1]],
  ];
  for (const [name, q] of Object.entries({ north: yaw(0), east: yaw(90), 'heading 345': yaw(345), 'nose up': pitch(20), 'right bank': roll(30) })) {
    it(`points where the physics says: ${name}`, () => {
      for (const [, local, body] of axes) {
        expect(Vector3.Distance(drawn(q, local), toScene(rotate(q, body)))).toBeLessThan(1e-6);
      }
    });
  }
});
