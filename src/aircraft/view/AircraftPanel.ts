import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { Telemetry } from '../physics/flightModel';

const W = 1024;
const H = 362;

/** Working six-pack style instruments drawn onto the cockpit panel. */
export class AircraftPanel {
  private readonly texture: DynamicTexture;
  private clock = 0;

  constructor(scene: Scene, airframe: TransformNode) {
    this.texture = new DynamicTexture('panel', { width: W, height: H }, scene, true);
    const material = new StandardMaterial('panel', scene);
    material.emissiveTexture = this.texture;
    material.diffuseColor = Color3.Black();
    material.specularColor = Color3.Black();
    const plane = CreatePlane('instruments', { width: 0.96, height: 0.34 }, scene);
    plane.material = material;
    plane.parent = airframe;
    plane.position.set(0, 0.14, 0.49);
  }

  update(dt: number, t: Telemetry): void {
    this.clock += dt;
    if (this.clock < 0.05) return;
    this.clock = 0;
    const g = this.texture.getContext() as unknown as CanvasRenderingContext2D;
    g.fillStyle = '#17181a';
    g.fillRect(0, 0, W, H);

    const dial = (x: number, y: number, label: string, value: string, fraction: number): void => {
      g.save();
      g.translate(x, y);
      g.fillStyle = '#050506';
      g.beginPath();
      g.arc(0, 0, 80, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#cfd3d6';
      g.lineWidth = 3;
      for (let i = 0; i < 10; i++) {
        g.rotate(Math.PI / 5);
        g.beginPath();
        g.moveTo(0, -76);
        g.lineTo(0, -64);
        g.stroke();
      }
      g.fillStyle = '#e9edf0';
      g.textAlign = 'center';
      g.font = '20px sans-serif';
      g.fillText(label, 0, -28);
      g.font = 'bold 30px sans-serif';
      g.fillText(value, 0, 46);
      g.rotate(fraction * Math.PI * 2);
      g.strokeStyle = '#ffffff';
      g.lineWidth = 6;
      g.beginPath();
      g.moveTo(0, 12);
      g.lineTo(0, -62);
      g.stroke();
      g.restore();
    };

    dial(110, 90, 'IAS kt', t.iasKt.toFixed(0), t.iasKt / 200);
    dial(486, 90, 'ALT ft', t.altitudeFt.toFixed(0), (t.altitudeFt % 1000) / 1000);
    dial(486, 270, 'VSI fpm', (Math.round(t.verticalSpeedFpm / 10) * 10).toString(), -0.25 + t.verticalSpeedFpm / 4000);
    dial(298, 270, 'HDG', t.headingDeg.toFixed(0).padStart(3, '0'), t.headingDeg / 360);
    dial(690, 270, 'RPM', t.rpm.toFixed(0), -0.375 + (t.rpm / 3000) * 0.75);
    dial(110, 270, 'SLIP', t.betaDeg.toFixed(0), t.betaDeg / 60);

    // attitude indicator
    g.save();
    g.translate(298, 90);
    g.beginPath();
    g.arc(0, 0, 80, 0, Math.PI * 2);
    g.clip();
    g.rotate((-t.rollDeg * Math.PI) / 180);
    const horizon = Math.max(-90, Math.min(90, t.pitchDeg * 3));
    g.fillStyle = '#2f78c4';
    g.fillRect(-200, -200, 400, 200 + horizon);
    g.fillStyle = '#7a4d26';
    g.fillRect(-200, horizon, 400, 200);
    g.strokeStyle = '#fff';
    g.lineWidth = 3;
    for (let p = -20; p <= 20; p += 5) {
      const y = horizon - p * 3;
      g.beginPath();
      g.moveTo(-(p % 10 ? 14 : 28), y);
      g.lineTo(p % 10 ? 14 : 28, y);
      g.stroke();
    }
    g.restore();
    g.strokeStyle = '#ffcc33';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(248, 90);
    g.lineTo(280, 90);
    g.lineTo(298, 104);
    g.lineTo(316, 90);
    g.lineTo(348, 90);
    g.stroke();
    this.texture.update();
  }
}
