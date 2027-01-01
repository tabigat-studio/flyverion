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
import { loadSettings, saveSettings } from './controls/settings';
import { neutralControls } from './controls/state';
import { fieldFor, lengthM, lineUp, loadAirports, TRAINING, type Airport, type Field } from './geo/airports';
import { createCredits } from './ui/credits';
import { createInterface } from './ui/interface';
import { inLake } from './world/scenery';
import { createWorld } from './world/createWorld';
import { createEffects, type Quality } from './world/effects';
import { surfaces, textureSet } from './world/textures';
import { AircraftLights } from './aircraft/view/AircraftLights';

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
  model.applySkin(textureSet(scene, 'skin', surfaces.skin, mobile ? 256 : 512, 1.4));
  const lamps = new AircraftLights(scene, model.airframe);
  const propeller = new AircraftPropeller(scene, model);
  const animation = new AircraftAnimation(model);
  const instruments = new AircraftPanel(scene, model.airframe);
  const credits = createCredits(document.body);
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
      const start = lineUp(field, settings.runway);
      fm.groundHeightM = 0;
      fm.reset(start.north, start.east, start.headingDeg);
      Object.assign(controls, neutralControls());
      input.release();
      ui.crash(null);
    },
  };
  const input = new Input(controls, actions);
  let field: Field = TRAINING;
  let airports: Airport[] = [];
  const getAirports = async (): Promise<Airport[]> => (airports.length ? airports : (airports = await loadAirports()));
  const effects = createEffects(scene, camera.camera, world, () => [...model.levels.flatMap((l) => l.meshes), ...lamps.meshes]);
  let autoQuality: Quality = mobile ? 'medium' : 'high';
  let applied = '';
  const applyGraphics = (): void => {
    const quality = settings.quality === 'auto' ? autoQuality : settings.quality;
    world.water.setWet(settings.wetRunway);
    const key = `${quality}/${settings.grade}/${settings.timeOfDay}`;
    if (key === applied) return;
    applied = key;
    world.setTime(settings.timeOfDay);
    effects.apply({ quality, grade: settings.grade });
  };
  const applyWeather = (): void => {
    applyGraphics();
    fm.wind.speedMs = settings.windKt * 0.514444;
    fm.wind.fromDeg = settings.windFromDeg;
    fm.wind.turbulenceMs = settings.turbulence;
  };
  const ui = createInterface({
    root: hud, input, controls, settings, actions, onSettings: applyWeather,
    onSound: () => (audio.muted = !audio.muted),
    airports: { load: getAirports, current: () => field, goTo: (code, runway) => void goTo(code, runway) },
  });
  /** Builds the chosen airport and puts the aircraft on its runway. */
  const goTo = async (code: string, runway: string): Promise<void> => {
    const all = code ? await getAirports() : [];
    const airport = all.find((a) => a[0] === code);
    field = airport ? fieldFor(airport, all) : TRAINING;
    const start = lineUp(field, runway);
    Object.assign(settings, { airport: field.code, runway: start.runway.from });
    saveSettings(settings);
    world.setField(field, start.runway);
    fm.fieldElevationM = field.elevationM;
    actions.reset();
    applied = ''; // the water reflects the new runway lights
    applyGraphics();
    ui.message(`${field.code} ${field.name} · полоса ${start.runway.from} · ${Math.round(lengthM(start.runway))} м`.trim());
  };
  applyWeather();
  if (settings.airport) await goTo(settings.airport, settings.runway).catch(() => ui.message('Не удалось загрузить аэропорт.'));
  if (settings.profile === 'gyro' || settings.profile === 'hybrid') ui.message('Для гироскопа откройте меню и нажмите «Включить гироскоп».');
  for (const gesture of ['pointerdown', 'keydown'] as const) window.addEventListener(gesture, () => audio.unlock());

  let accumulator = 0;
  let wasCrashed = false;
  let slowSeconds = 0;
  engine.runRenderLoop(() => {
    // Cap the step so a background tab does not jump ahead when it returns.
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.1);
    input.update(dt, settings);
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      const commands = settings.profile === 'assisted' ? assist(controls, fm.telemetry(), fm.rates) : controls;
      fm.groundHeightM = world.earth.heightAt(fm.position[1], fm.position[0]);
      fm.step(commands);
      accumulator -= FIXED_DT;
    }
    const t = fm.telemetry();
    // The lake is drawn on flat ground; touching down on it must not behave like a runway.
    if (!field.code && !fm.crashed && t.onGround && inLake(fm.position[0], fm.position[1])) fm.crashed = 'Касание воды';
    model.airframe.position.copyFrom(toScene(fm.position));
    model.airframe.rotationQuaternion = attitudeToScene(fm.attitude);
    animation.update(dt, fm, controls.yaw);
    propeller.update(dt, t.rpm);
    instruments.update(dt, t);
    camera.update(dt);
    model.updateLod(camera.camera.position);
    world.follow(model.airframe.position);
    credits.hidden = !world.earth.active;
    audio.update(t.rpm, controls.throttle, t.iasKt, t.stalled);
    ui.update(t, (fm.deflections.flapRad * 180) / Math.PI, fm.engine.state.running, CAMERA_NAMES[camera.mode]);
    if (!!fm.crashed !== wasCrashed) {
      wasCrashed = !!fm.crashed;
      ui.crash(fm.crashed);
    }
    lamps.update(dt, fm.engine.state.running, !t.onGround, settings.timeOfDay === 'night');
    scene.render();

    // In automatic mode, step the graphics down when the device cannot keep up.
    slowSeconds = engine.getFps() < 24 && !document.hidden ? slowSeconds + dt : 0;
    if (settings.quality === 'auto' && slowSeconds > 6 && autoQuality !== 'low') {
      autoQuality = autoQuality === 'high' ? 'medium' : 'low';
      slowSeconds = 0;
      applyGraphics();
      ui.message('Графика упрощена для плавности. Изменить можно в меню.');
    }
  });
  window.addEventListener('resize', () => engine.resize());

  // Read-only hook for automated browser tests.
  if (location.hash === '#debug') Object.assign(window, { flyverion: { fm, controls, camera, goTo, world } });
}

const canvas = document.querySelector<HTMLCanvasElement>('#scene');
const hud = document.querySelector<HTMLElement>('#hud');
if (!canvas || !hud) throw new Error('Missing #scene or #hud');
start(canvas, hud).catch((error: unknown) => {
  hud.textContent = 'Не удалось запустить симулятор. Нужен браузер с поддержкой WebGL.';
  console.error(error);
});
