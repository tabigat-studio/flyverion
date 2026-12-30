import type { AircraftDefinition } from '../aircraft/types';
import type { AirState } from '../atmosphere/isa';

export function renderHud(root: HTMLElement, aircraft: AircraftDefinition, air: AirState): void {
  const lines: Array<[string, string?]> = [
    [`${aircraft.name} — размах ${aircraft.dimensions.wingSpanM} м, MTOW ${aircraft.mass.maxTakeoffKg} кг`],
    [`ISA на уровне моря: ${(air.temperatureK - 273.15).toFixed(1)} °C, ${(air.pressurePa / 100).toFixed(0)} гПа, ${air.densityKgM3.toFixed(3)} кг/м³`],
    ['Модель самолёта временная. Физики полёта и управления пока нет.', 'warn'],
  ];
  const title = document.createElement('h1');
  title.textContent = 'FLYVERION';
  root.replaceChildren(
    title,
    ...lines.map(([text, className]) => {
      const p = document.createElement('p');
      p.textContent = text;
      if (className) p.className = className;
      return p;
    }),
  );
}
