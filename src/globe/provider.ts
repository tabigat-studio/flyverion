import type { Geodetic } from '../geo/wgs84';

/**
 * Boundary between the simulator and the globe backend (CesiumJS, stage 4).
 * No implementation yet: see docs/adr/0001-rendering-babylon-cesium.md.
 */
export interface GlobeProvider {
  /** Terrain height above the WGS84 ellipsoid, or null while the tile is not loaded. */
  terrainHeightM(position: Geodetic): number | null;
  /** Lets the provider stream data around the aircraft. */
  update(position: Geodetic): void;
  dispose(): void;
}
