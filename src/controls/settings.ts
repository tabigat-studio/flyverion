export type Profile = 'assisted' | 'touch' | 'gyro' | 'hybrid';

export interface Settings {
  profile: Profile;
  sensitivity: number;
  deadZone: number;
  stickSide: 'left' | 'right';
  gyroSensitivity: number;
  gyroInvertPitch: boolean;
  gyroInvertRoll: boolean;
  windKt: number;
  windFromDeg: number;
  turbulence: number;
  quality: 'auto' | 'high' | 'medium' | 'low';
  timeOfDay: 'day' | 'sunset' | 'night';
  grade: 'natural' | 'cinema' | 'warm' | 'off';
  wetRunway: boolean;
  /** ICAO code of the chosen airport; empty for the training field. */
  airport: string;
  /** Number of the runway end to depart from; empty for the longest. */
  runway: string;
}

const KEY = 'flyverion.settings';
const defaults: Settings = {
  profile: 'assisted', sensitivity: 1, deadZone: 0.06, stickSide: 'left', gyroSensitivity: 1,
  gyroInvertPitch: false, gyroInvertRoll: false, windKt: 0, windFromDeg: 0, turbulence: 0,
  quality: 'auto', timeOfDay: 'day', grade: 'natural', wetRunway: false, airport: '', runway: '',
};

export function loadSettings(): Settings {
  try {
    return { ...defaults, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return { ...defaults };
  }
}
export function saveSettings(s: Settings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage can be unavailable; settings then last for this visit only
  }
}

/** Removes the dead zone, rescales the rest and applies sensitivity with a soft centre. */
export function shape(value: number, deadZone: number, sensitivity: number): number {
  const magnitude = Math.abs(value);
  if (magnitude <= deadZone) return 0;
  const x = Math.min(1, (magnitude - deadZone) / (1 - deadZone));
  return Math.sign(value) * Math.min(1, (0.6 * x + 0.4 * x * x * x) * sensitivity);
}
