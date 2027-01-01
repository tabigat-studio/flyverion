import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { rotate, type Quat, type V3 } from '../physics/math';

/** North-East-Down to Babylon (x east, y up, z north). */
export const toScene = ([n, e, d]: V3): Vector3 => new Vector3(e, -d, n);

export function attitudeToScene(q: Quat): Quaternion {
  // FromLookDirectionLH turns local -z to the given direction, while the model nose is on +z.
  return Quaternion.FromLookDirectionLH(toScene(rotate(q, [-1, 0, 0])), toScene(rotate(q, [0, 0, -1])));
}
