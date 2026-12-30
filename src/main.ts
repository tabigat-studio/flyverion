import { Engine } from '@babylonjs/core/Engines/engine';
import { c172s } from './aircraft/definitions/c172s';
import { AircraftRegistry } from './aircraft/registry';
import { isa } from './atmosphere/isa';
import { createScene } from './scene/createScene';
import { renderHud } from './ui/hud';

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const hud = document.querySelector<HTMLElement>('#hud');
if (!canvas || !hud) throw new Error('Missing #scene or #hud');

const registry = new AircraftRegistry();
registry.register(c172s);
const aircraft = registry.get('c172s');

try {
  const engine = new Engine(canvas, true, { adaptToDeviceRatio: true });
  const scene = createScene(engine, canvas, aircraft);
  renderHud(hud, aircraft, isa(0));
  engine.runRenderLoop(() => scene.render());
  window.addEventListener('resize', () => engine.resize());
} catch (error) {
  hud.textContent = 'Не удалось запустить 3D-графику. Нужен браузер с поддержкой WebGL.';
  console.error(error);
}
