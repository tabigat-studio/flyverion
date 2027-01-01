import type { TouchAxes } from '../controls/input';
import { el } from './dom';

/** Spring-centred pad. Pointer capture keeps each finger on its own control (multitouch). */
function pad(className: string, label: string, onMove: (x: number, y: number) => void): HTMLElement {
  const knob = el('div', 'knob');
  const root = el('div', className, [knob]);
  root.setAttribute('aria-label', label);
  let id: number | null = null;
  const move = (e: PointerEvent): void => {
    const box = root.getBoundingClientRect();
    let x = ((e.clientX - box.left) / box.width) * 2 - 1;
    let y = ((e.clientY - box.top) / box.height) * 2 - 1;
    x = Math.max(-1, Math.min(1, x));
    y = Math.max(-1, Math.min(1, y));
    knob.style.left = `${50 + x * 38}%`;
    knob.style.top = `${50 + (box.height > box.width * 0.6 ? y * 38 : 0)}%`;
    onMove(x, y);
  };
  const release = (e: PointerEvent): void => {
    if (e.pointerId !== id) return;
    id = null;
    knob.style.left = knob.style.top = '50%';
    onMove(0, 0);
  };
  root.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    root.setPointerCapture(id);
    move(e);
  });
  root.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
  root.addEventListener('pointerup', release);
  root.addEventListener('pointercancel', release);
  return root;
}

export function createStick(axes: TouchAxes): HTMLElement {
  return pad('stick', 'Штурвал', (x, y) => {
    axes.roll = x;
    axes.pitch = y; // pulling the stick down raises the nose
  });
}
export function createRudder(axes: TouchAxes): HTMLElement {
  return pad('rudder', 'Руль направления', (x) => (axes.yaw = x));
}

export function createThrottle(onChange: (value: number) => void): { root: HTMLElement; show(value: number): void } {
  const fill = el('div', 'fill');
  const text = el('span', '', ['0%']);
  const root = el('div', 'throttle', [fill, text]);
  root.setAttribute('aria-label', 'Газ');
  let id: number | null = null;
  const move = (e: PointerEvent): void => {
    const box = root.getBoundingClientRect();
    onChange(Math.max(0, Math.min(1, (box.bottom - 6 - e.clientY) / (box.height - 12))));
  };
  root.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    id = e.pointerId;
    root.setPointerCapture(id);
    move(e);
  });
  root.addEventListener('pointermove', (e) => e.pointerId === id && move(e));
  root.addEventListener('pointerup', () => (id = null));
  root.addEventListener('pointercancel', () => (id = null));
  return {
    root,
    show(value) {
      fill.style.height = `${value * 100}%`;
      text.textContent = `ГАЗ ${Math.round(value * 100)}%`;
    },
  };
}
