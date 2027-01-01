import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Camera } from '@babylonjs/core/Cameras/camera';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';

export const CAMERA_MODES = ['chase', 'cockpit', 'side', 'front', 'free'] as const;
export type CameraMode = (typeof CAMERA_MODES)[number];
export const CAMERA_NAMES: Record<CameraMode, string> = {
  chase: 'Сзади', cockpit: 'Кабина', side: 'Сбоку', front: 'Спереди', free: 'Свободная',
};

/** Pilot eye point, model axes (right, up, forward). */
const EYE = new Vector3(-0.25, 0.72, -0.34);
const BASE_YAW: Record<CameraMode, number> = { chase: 0, cockpit: 0, side: Math.PI / 2, front: Math.PI, free: 0 };

export class AircraftCamera {
  readonly camera: FreeCamera;
  mode: CameraMode = 'chase';
  private yaw = 0;
  private pitch = 0;
  private distance = 16;
  private heading = 0;

  constructor(private readonly scene: Scene, canvas: HTMLCanvasElement, private readonly target: TransformNode) {
    this.camera = new FreeCamera('camera', new Vector3(0, 4, -16), scene);
    this.camera.maxZ = 100000;
    this.camera.inputs.clear();
    this.bindGestures(canvas);
  }

  setMode(mode: CameraMode): void {
    this.mode = mode;
    this.yaw = 0;
    this.pitch = 0;
  }
  next(): CameraMode {
    this.setMode(CAMERA_MODES[(CAMERA_MODES.indexOf(this.mode) + 1) % CAMERA_MODES.length]!);
    return this.mode;
  }

  private bindGestures(canvas: HTMLCanvasElement): void {
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      pinch = 0;
    });
    canvas.addEventListener('pointermove', (e) => {
      const last = pointers.get(e.pointerId);
      if (!last) return;
      if (pointers.size === 1) {
        this.yaw += (e.clientX - last.x) * 0.006;
        this.pitch = Math.max(-1.2, Math.min(1.2, this.pitch + (e.clientY - last.y) * 0.004));
      }
      last.x = e.clientX;
      last.y = e.clientY;
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0 && d > 0) this.zoom(pinch / d);
        pinch = d;
      }
    });
    const release = (e: PointerEvent): void => {
      pointers.delete(e.pointerId);
      pinch = 0;
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    canvas.addEventListener('wheel', (e) => this.zoom(Math.exp(e.deltaY * 0.001)), { passive: true });
  }

  private zoom(factor: number): void {
    this.distance = Math.max(8, Math.min(200, this.distance * factor));
  }

  update(dt: number): void {
    const cam = this.camera;
    const engine = this.scene.getEngine();
    cam.fovMode = engine.getRenderHeight() > engine.getRenderWidth() ? Camera.FOVMODE_HORIZONTAL_FIXED : Camera.FOVMODE_VERTICAL_FIXED;
    const attitude = this.target.rotationQuaternion ?? Quaternion.Identity();
    const matrix = Matrix.Compose(Vector3.One(), attitude, this.target.position);

    if (this.mode === 'cockpit') {
      cam.fov = 1.15;
      cam.minZ = 0.05;
      cam.position.copyFrom(Vector3.TransformCoordinates(EYE, matrix));
      // Look a little down so the instruments and the horizon are both visible.
      const look = Quaternion.RotationYawPitchRoll(this.yaw, 0.13 + this.pitch, 0);
      cam.rotationQuaternion = attitude.multiply(look);
      return;
    }

    cam.fov = 0.85;
    cam.minZ = 0.5;
    const forward = Vector3.TransformNormal(Vector3.Forward(), matrix);
    if (this.mode !== 'free' && Math.hypot(forward.x, forward.z) > 0.2) {
      const wanted = Math.atan2(forward.x, forward.z);
      const diff = Math.atan2(Math.sin(wanted - this.heading), Math.cos(wanted - this.heading));
      this.heading += diff * Math.min(1, dt * 3);
    }
    const yaw = (this.mode === 'free' ? 0 : this.heading) + BASE_YAW[this.mode] + this.yaw;
    const elevation = Math.max(-0.3, Math.min(1.4, 0.2 + this.pitch));
    const offset = new Vector3(
      -Math.sin(yaw) * Math.cos(elevation), Math.sin(elevation), -Math.cos(yaw) * Math.cos(elevation),
    ).scale(this.distance);
    cam.position.copyFrom(this.target.position.add(offset));
    cam.position.y = Math.max(cam.position.y, 0.6);
    cam.rotationQuaternion = null;
    cam.setTarget(this.target.position.add(new Vector3(0, 1, 0)));
  }
}
