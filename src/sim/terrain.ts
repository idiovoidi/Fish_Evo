import { clamp, fbm, smoothstep, valueNoise } from './math.ts';

/** Y of the water surface. */
export const SURFACE = 32;
/** Radius of the circular arena creatures live in. */
export const ARENA_RADIUS = 48;

/**
 * Analytic seabed height. The simulation and the terrain mesh share it, so
 * nothing ever needs a raycast: fish clear dunes, crabs hug them, food settles.
 */
export function terrainHeight(x: number, z: number): number {
  const wx = x + (fbm(x * 0.03 + 10, z * 0.03, 2, 3) - 0.5) * 16;
  const wz = z + (fbm(x * 0.03, z * 0.03 + 20, 2, 5) - 0.5) * 16;
  const hills = Math.pow(fbm(wx * 0.02, wz * 0.02, 4, 1), 1.8) * 11;
  // A reef knoll just off centre gives the scene something to look at.
  const knoll = Math.exp(-((x + 5) ** 2 + (z - 4) ** 2) / 190) * (3.2 + valueNoise(x * 0.16, z * 0.16, 8) * 2.4);
  const rim = smoothstep(50, 120, Math.hypot(x, z));
  return hills * 0.8 + knoll + rim * rim * 15;
}

/**
 * 0..1 density of the kelp forest. Drives where kelp is planted and how well
 * it hides fish from sharks.
 */
export function kelpDensity(x: number, z: number): number {
  const patch = smoothstep(0.52, 0.7, fbm(x * 0.045 + 3, z * 0.045 - 7, 2, 11));
  // Leave a clearing around the reef knoll.
  const awayFromKnoll = smoothstep(20, 31, Math.hypot(x + 5, z - 4));
  const inside = 1 - smoothstep(ARENA_RADIUS + 2, ARENA_RADIUS + 14, Math.hypot(x, z));
  return clamp(patch * awayFromKnoll * inside, 0, 1);
}
