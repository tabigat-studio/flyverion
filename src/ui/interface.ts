import type { Telemetry } from '../aircraft/physics/flightModel';
import { departures, lengthM, search, type Airport, type Field } from '../geo/airports';
import type { Actions, Input } from '../controls/input';
import { saveSettings, type Profile, type Settings } from '../controls/settings';
import type { ControlState } from '../controls/state';
import { button, el } from './dom';
import { createRudder, createStick, createThrottle } from './touchControls';

export interface InterfaceOptions {
  root: HTMLElement;
  input: Input;
  controls: ControlState;
  settings: Settings;
  actions: Actions;
  onSettings(): void;
  onSound(): boolean;
  airports: AirportChoice;
}

export interface AirportChoice {
  load(): Promise<Airport[]>;
  current(): Field;
  goTo(code: string, runway: string): void;
}

export interface Interface {
  update(t: Telemetry, flapDeg: number, running: boolean, camera: string): void;
  crash(reason: string | null): void;
  message(text: string): void;
}

export function createInterface(o: InterfaceOptions): Interface {
  const { root, input, controls, settings, actions } = o;

  const value = (label: string): [HTMLElement, HTMLElement] => {
    const number = el('b', '', ['0']);
    return [el('div', 'cell', [el('span', '', [label]), number]), number];
  };
  const cells = ['СКОРОСТЬ уз', 'ВЫСОТА фт', 'ВЕРТ. фт/мин', 'КУРС', 'ОБОРОТЫ', 'ЗАКРЫЛКИ', 'ТРИММЕР'].map(value);
  const readout = el('div', 'readout', cells.map((c) => c[0]));
  const hint = el('div', 'hint');
  const toast = el('div', 'toast');
  toast.hidden = true;

  const engine = button('Запуск', () => actions.engine());
  const parking = button('Стоянка', () => actions.parking());
  const camera = button('Камера', () => actions.camera());
  const sound = button('Звук вкл', () => (sound.textContent = o.onSound() ? 'Звук выкл' : 'Звук вкл'));
  const panel = settingsPanel(o);
  const airports = airportPanel(o.airports);
  const menu = button('Меню', () => {
    airports.panel.hidden = true;
    panel.hidden = !panel.hidden;
  });
  const places = button('Аэропорт', () => {
    panel.hidden = true;
    airports.toggle();
  });
  const top = el('div', 'topbar', [engine, camera, places, sound, menu]);

  const brake = el('button', 'brake', ['ТОРМОЗ']);
  brake.type = 'button';
  brake.addEventListener('pointerdown', (e) => {
    brake.setPointerCapture(e.pointerId);
    input.touch.brake = true;
  });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    brake.addEventListener(end, () => (input.touch.brake = false));
  }
  const throttle = createThrottle((v) => (controls.throttle = v));
  const trim = (d: number): void => {
    controls.trim = Math.max(-1, Math.min(1, controls.trim + d));
  };
  const side = el('div', 'side', [
    button('Закрылки ▼', () => actions.flaps(1)),
    button('Закрылки ▲', () => actions.flaps(-1)),
    button('Триммер ▲', () => trim(0.08)),
    button('Триммер ▼', () => trim(-0.08)),
    parking,
    brake,
  ]);
  const flightStick = el('div', 'flight-stick', [createStick(input.touch), createRudder(input.touch)]);
  const power = el('div', 'power', [throttle.root, side]);
  const deck = el('div', 'deck', [flightStick, power]);
  deck.dataset.side = settings.stickSide;

  const crashText = el('p');
  const crashBox = el('div', 'crash', [el('h2', '', ['Авария']), crashText, button('Начать заново', () => actions.reset())]);
  crashBox.hidden = true;

  root.replaceChildren(readout, top, hint, toast, deck, panel, airports.panel, crashBox);

  let toastTimer = 0;
  return {
    update(t, flapDeg, running, cameraName) {
      const values = [
        t.iasKt.toFixed(0), t.altitudeFt.toFixed(0), (Math.round(t.verticalSpeedFpm / 10) * 10).toString(),
        `${t.headingDeg.toFixed(0).padStart(3, '0')}°`, t.rpm.toFixed(0), `${flapDeg.toFixed(0)}°`, `${Math.round(controls.trim * 100)}`,
      ];
      cells.forEach(([, node], i) => (node.textContent = values[i]!));
      throttle.show(controls.throttle);
      engine.textContent = running ? 'Стоп двиг.' : 'Запуск';
      parking.classList.toggle('on', controls.parkingBrake);
      camera.textContent = `Камера: ${cameraName}`;
      deck.dataset.side = settings.stickSide;
      hint.textContent = t.stalled ? 'СВАЛИВАНИЕ — опустите нос, дайте газ'
        : !running && t.onGround ? '1. Нажмите «Запуск» (клавиша E)'
        : controls.parkingBrake && t.onGround ? '2. Снимите «Стоянку» (P)'
        : t.onGround && t.groundSpeedMs < 8 && controls.throttle < 0.9 ? '3. Дайте полный газ (W)'
        : t.onGround ? '4. На скорости 55 уз мягко потяните штурвал на себя (↓)'
        : '';
      hint.classList.toggle('danger', t.stalled);
      hint.hidden = hint.textContent === '';
    },
    crash(reason) {
      crashBox.hidden = reason === null;
      crashText.textContent = reason ?? '';
    },
    message(text) {
      toast.textContent = text;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => (toast.hidden = true), 4000);
    },
  };
}

function airportPanel(choice: AirportChoice): { panel: HTMLElement; toggle(): void } {
  const query = el('input');
  query.type = 'search';
  query.placeholder = 'Код или город латиницей: UAAA, Berlin';
  query.setAttribute('aria-label', 'Поиск аэропорта');
  const results = el('div', 'results');
  const runways = el('div', 'buttons');
  const title = el('p', 'note');
  const panel = el('div', 'panel', [el('h2', '', ['Аэропорт']), title, runways, query, results]);
  panel.hidden = true;

  const showCurrent = (): void => {
    const field = choice.current();
    title.textContent = `Сейчас: ${field.code} ${field.name}. Взлёт с полосы:`;
    runways.replaceChildren(...departures(field).map((r) => button(`${r.from} · ${Math.round(lengthM(r))} м`, () => {
      panel.hidden = true;
      choice.goTo(field.code, r.from);
    })));
  };
  const go = (code: string): void => {
    panel.hidden = true;
    query.value = '';
    results.replaceChildren();
    choice.goTo(code, '');
  };
  query.addEventListener('input', async () => {
    const all = await choice.load();
    const found = search(all, query.value);
    results.replaceChildren(...found.map(([code, iata, name, city, country]) =>
      button(`${code}${iata ? ` / ${iata}` : ''} · ${name} · ${city || country}`, () => go(code))));
    if (!found.length && query.value.trim().length >= 2) results.replaceChildren(el('p', 'note', ['Ничего не найдено.']));
  });
  panel.append(el('div', 'buttons', [button('Учебное поле', () => go('')), button('Закрыть', () => (panel.hidden = true))]),
    el('p', 'note', ['Полосы настоящие (OurAirports). Местность вокруг пока плоская и условная.']));
  return {
    panel,
    toggle() {
      panel.hidden = !panel.hidden;
      if (!panel.hidden) showCurrent();
    },
  };
}

function settingsPanel(o: InterfaceOptions): HTMLElement {
  const { settings, input } = o;
  const changed = (): void => {
    saveSettings(settings);
    o.onSettings();
  };
  const row = (label: string, control: HTMLElement): HTMLElement => el('label', 'row', [el('span', '', [label]), control]);
  const select = (options: Array<[string, string]>, value: string, apply: (v: string) => void): HTMLSelectElement => {
    const s = el('select');
    for (const [v, text] of options) s.add(new Option(text, v, false, v === value));
    s.addEventListener('change', () => apply(s.value));
    return s;
  };
  type NumericKey = 'sensitivity' | 'deadZone' | 'gyroSensitivity' | 'windKt' | 'windFromDeg' | 'turbulence';
  const range = (key: NumericKey, min: number, max: number, step: number): HTMLInputElement => {
    const r = el('input');
    r.type = 'range';
    Object.assign(r, { min: String(min), max: String(max), step: String(step), value: String(settings[key]) });
    r.addEventListener('input', () => {
      settings[key] = Number(r.value);
      changed();
    });
    return r;
  };
  const check = (key: 'gyroInvertPitch' | 'gyroInvertRoll' | 'wetRunway'): HTMLInputElement => {
    const c = el('input');
    c.type = 'checkbox';
    c.checked = settings[key];
    c.addEventListener('change', () => {
      settings[key] = c.checked;
      changed();
    });
    return c;
  };

  const choice = <K extends 'quality' | 'timeOfDay' | 'grade'>(key: K, options: Array<[Settings[K], string]>): HTMLSelectElement =>
    select(options, settings[key], (v) => {
      settings[key] = v as Settings[K];
      changed();
    });

  const profile = select(
    [['assisted', 'С помощью (новичок)'], ['touch', 'Сенсор: джойстик'], ['gyro', 'Гироскоп'], ['hybrid', 'Джойстик + гироскоп']],
    settings.profile,
    (v) => {
      settings.profile = v as Profile;
      if (v === 'gyro' || v === 'hybrid') void useGyro();
      else input.gyro.disable();
      changed();
    },
  );
  const note = el('p', 'note');
  const useGyro = async (): Promise<void> => {
    note.textContent = 'Проверяю гироскоп…';
    const ok = await input.gyro.enable();
    note.textContent = ok ? 'Гироскоп включён. Держите телефон удобно и нажмите «Калибровать».'
      : 'Гироскоп здесь недоступен. Оставлено управление джойстиком.';
    if (!ok) {
      settings.profile = 'touch';
      profile.value = 'touch';
      changed();
    }
  };

  const panel = el('div', 'panel', [
    el('h2', '', ['Настройки']),
    row('Графика', choice('quality', [['auto', 'Авто'], ['high', 'Высокая'], ['medium', 'Средняя'], ['low', 'Низкая']])),
    row('Время суток', choice('timeOfDay', [['day', 'День'], ['sunset', 'Закат'], ['night', 'Ночь']])),
    row('Цвет', choice('grade', [['natural', 'Натуральный'], ['cinema', 'Кино'], ['warm', 'Тёплый'], ['off', 'Без коррекции']])),
    row('Мокрая полоса', check('wetRunway')),
    row('Профиль', profile),
    row('Чувствительность', range('sensitivity', 0.4, 1.8, 0.1)),
    row('Мёртвая зона', range('deadZone', 0, 0.25, 0.01)),
    row('Штурвал', select([['left', 'Слева'], ['right', 'Справа']], settings.stickSide, (v) => {
      settings.stickSide = v as Settings['stickSide'];
      changed();
    })),
    row('Чувств. гироскопа', range('gyroSensitivity', 0.4, 2, 0.1)),
    row('Инверсия тангажа', check('gyroInvertPitch')),
    row('Инверсия крена', check('gyroInvertRoll')),
    el('div', 'buttons', [
      button('Включить гироскоп', () => void useGyro()),
      button('Калибровать', () => input.gyro.calibrate()),
      button('Отключить', () => {
        input.gyro.disable();
        note.textContent = 'Гироскоп отключён.';
      }),
    ]),
    note,
    row('Ветер, уз', range('windKt', 0, 25, 1)),
    row('Ветер откуда, °', range('windFromDeg', 0, 350, 10)),
    row('Турбулентность', range('turbulence', 0, 3, 0.5)),
    el('p', 'note', ['Клавиши: стрелки — штурвал, A/D — педали, W/S — газ, F/V — закрылки, T/G — триммер, B — тормоз, P — стоянка, E — двигатель, C — камера, M — управление мышью, R — заново.']),
  ]);
  panel.append(el('div', 'buttons', [button('Начать заново', () => o.actions.reset()), button('Закрыть', () => (panel.hidden = true))]));
  panel.hidden = true;
  return panel;
}
