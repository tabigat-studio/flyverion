import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { c172sFlight } from './aircraft/definitions/c172sFlight';
import { FIXED_DT, FlightModel } from './aircraft/physics/flightModel';
import { AircraftAnimation } from './aircraft/view/AircraftAnimation';
import { AircraftAudio } from './aircraft/view/AircraftAudio';
import { AircraftCamera, CAMERA_NAMES } from './aircraft/view/AircraftCamera';
import { AircraftModel } from './aircraft/view/AircraftModel';
import { AircraftPanel } from './aircraft/view/AircraftPanel';
import { AircraftPropeller } from './aircraft/view/AircraftPropeller';
import { attitudeToScene, toScene } from './aircraft/view/coords';
import { assist } from './controls/assist';
import { Input, type Actions } from './controls/input';
import { loadSettings } from './controls/settings';
import { neutralControls } from './controls/state';
import { createInterface } from './ui/interface';
import { createWorld } from './world/createWorld';

async function start(canvas: HTMLCanvasElement, hud: HTMLElement): Promise<void> {
  const mobile = matchMedia('(pointer: coarse)').matches;
  const engine = new Engine(canvas, true, { stencil: true, adaptToDeviceRatio: false });
  // Cap the pixel ratio: phone screens would otherwise render several times more pixels.
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 2));
  const scene = new Scene(engine);
  const world = createWorld(scene, mobile);

  hud.textContent = 'Загрузка самолёта…';
  const model = await AircraftModel.load(scene, mobile);
  for (const level of model.levels) {
    for (const mesh of level.meshes) {
      mesh.receiveShadows = false;
      world.shadows.addShadowCaster(mesh, false);
    }
  }
  const propeller = new AircraftPropeller(scene, model);
  const animation = new AircraftAnimation(model);
  const instruments = new AircraftPanel(scene, model.airframe);
  const camera = new AircraftCamera(scene, canvas, model.airframe);
  const audio = new AircraftAudio();

  const fm = new FlightModel(c172sFlight);
  const controls = neutralControls();
  const settings = loadSettings();

  const actions: Actions = {
    engine: () => (fm.engine.state.running || fm.engine.state.cranking > 0 ? fm.engine.stop() : !fm.crashed && fm.engine.start()),
    camera: () => void camera.next(),
    flaps: (d) => (controls.flaps = Math.max(0, Math.min(c172sFlight.flapStepsDeg.length - 1, controls.flaps + d))),
    parking: () => (controls.parkingBrake = !controls.parkingBrake),
    reset: () => {
      fm.reset();
      Object.assign(controls, neutralControls());
      ui.crash(null);
    },
  };
  const input = new Input(controls, actions);
  const applyWeather = (): void => {
    fm.wind.speedMs = settings.windKt * 0.514444;
    fm.wind.fromDeg = settings.windFromDeg;
    fm.wind.turbulenceMs = settings.turbulence;
  };
  const ui = createInterface({
    root: hud, input, controls, settings, actions, onSettings: applyWeather,
    onSound: () => (audio.muted = !audio.muted),
  });
  applyWeather();
  if (settings.profile === 'gyro' || settings.profile === 'hybrid') ui.message('Для гироскопа откройте меню и нажмите «Включить гироскоп».');
  for (const gesture of ['pointerdown', 'keydown'] as const) window.addEventListener(gesture, () => audio.unlock());

  let accumulator = 0;
  let wasCrashed = false;
  engine.runRenderLoop(() => {
    // Cap the step so a background tab does not jump ahead when it returns.
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    input.update(dt, settings);
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      const commands = settings.profile === 'assisted' ? assist(controls, fm.telemetry(), fm.rates) : controls;
      fm.step(commands);
      accumulator -= FIXED_DT;
    }
    const t = fm.telemetry();
    model.airframe.position.copyFrom(toScene(fm.position));
    model.airframe.rotationQuaternion = attitudeToScene(fm.attitude);
    animation.update(dt, fm, controls.yaw);
    propeller.update(dt, t.rpm);
    instruments.update(dt, t);
    camera.update(dt);
    model.updateLod(camera.camera.position);
    world.follow(model.airframe.position);
    audio.update(t.rpm, controls.throttle, t.iasKt, t.stalled);
    ui.update(t, (fm.deflections.flapRad * 180) / Math.PI, fm.engine.state.running, CAMERA_NAMES[camera.mode]);
    if (!!fm.crashed !== wasCrashed) {
      wasCrashed = !!fm.crashed;
      ui.crash(fm.crashed);
    }
    scene.render();
  });
  window.addEventListener('resize', () => engine.resize());

  // Read-only hook for automated browser tests.
  if (location.hash === '#debug') Object.assign(window, { flyverion: { fm, controls, camera } });
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const hud = document.querySelector<HTMLElement>('#hud');
if (!canvas || !hud) throw new Error('Missing #scene or #hud');
start(canvas, hud).catch((error: unknown) => {
  hud.textContent = 'Не удалось запустить симулятор. Нужен браузер с поддержкой WebGL.';
  console.error(error);
});
