import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import hinges from '../../../assets/models/c172s.hinges.json';
import type { FlightModel } from '../physics/flightModel';
import type { AircraftModel } from './AircraftModel';

/** Moves control surfaces, nose wheel and wheels from the physics state. */
export class AircraftAnimation {
  private wheelAngle = 0;
  constructor(private readonly model: AircraftModel) {}

  update(dt: number, fm: FlightModel, steer: number): void {
    const d = fm.deflections;
    const t = fm.telemetry();
    if (t.onGround) this.wheelAngle = (this.wheelAngle + (t.groundSpeedMs / 0.2) * dt) % (Math.PI * 2);
    // Hinge axes are (right, up, forward); glTF local x points to the aircraft's left.
    const turn = (name: keyof typeof hinges, angle: number): void => {
      const [r, u, f] = hinges[name] as [number, number, number];
      this.set(name, new Vector3(-r, u, f), angle);
    };
    turn('aileron_r', d.aileronR);
    turn('aileron_l', d.aileronL);
    turn('flap_r', d.flapRad);
    turn('flap_l', d.flapRad);
    turn('elevator', d.elevator);
    turn('rudder', d.rudder);
    this.set('nosegear', Vector3.Up(), -steer * fm.cfg.gear[0]!.steerMaxRad);
    for (const wheel of ['wheel_r', 'wheel_l', 'wheel_n']) this.set(wheel, Vector3.Right(), this.wheelAngle);
  }

  private set(name: string, axis: Vector3, angle: number): void {
    const q = Quaternion.RotationAxis(axis, angle);
    for (const level of this.model.levels) {
      const node = level.node(name);
      if (node) node.rotationQuaternion = q;
    }
  }
}
