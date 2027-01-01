/** Pilot commands, independent of the input device. */
export interface ControlState {
  /** -1..1, positive pulls the nose up */
  pitch: number;
  /** -1..1, positive rolls right */
  roll: number;
  /** -1..1, positive yaws right */
  yaw: number;
  /** -1..1 elevator trim, positive nose up */
  trim: number;
  throttle: number;
  brake: number;
  parkingBrake: boolean;
  /** index into the flap steps */
  flaps: number;
}

export const neutralControls = (): ControlState => ({
  pitch: 0, roll: 0, yaw: 0, trim: 0, throttle: 0, brake: 0, parkingBrake: true, flaps: 0,
});
