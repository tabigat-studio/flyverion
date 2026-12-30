/** International Standard Atmosphere, troposphere and lower stratosphere (0–20 km geopotential). */
export interface AirState {
  temperatureK: number;
  pressurePa: number;
  densityKgM3: number;
}

const T0 = 288.15;
const P0 = 101325;
const LAPSE = 0.0065;
const G0 = 9.80665;
const R = 287.05287;
const TROPOPAUSE_M = 11000;

export function isa(altitudeM: number): AirState {
  if (!Number.isFinite(altitudeM) || altitudeM < -1000 || altitudeM > 20000) {
    throw new RangeError(`ISA altitude out of range: ${altitudeM}`);
  }
  const h = Math.min(altitudeM, TROPOPAUSE_M);
  let temperatureK = T0 - LAPSE * h;
  let pressurePa = P0 * (temperatureK / T0) ** (G0 / (R * LAPSE));
  if (altitudeM > TROPOPAUSE_M) {
    pressurePa *= Math.exp((-G0 * (altitudeM - TROPOPAUSE_M)) / (R * temperatureK));
  }
  return { temperatureK, pressurePa, densityKgM3: pressurePa / (R * temperatureK) };
}
