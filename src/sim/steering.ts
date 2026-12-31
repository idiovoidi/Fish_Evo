import type { Body } from './entities.ts';
import { ARENA_RADIUS, SURFACE, terrainHeight } from './terrain.ts';

const WALL_ZONE = 10;

/**
 * Turns the body towards a wanted velocity, limited by how hard it can accelerate.
 */
export function steer(b: Body, wx: number, wy: number, wz: number, acceleration: number, dt: number) {
  const dx = wx - b.vx, dy = wy - b.vy, dz = wz - b.vz;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d < 1e-6) return;
  const k = Math.min(1, (acceleration * dt) / d);
  b.vx += dx * k;
  b.vy += dy * k;
  b.vz += dz * k;
}

/**
 * Moves a swimmer, bending its path away from the arena edge, the surface and
 * rising ground before it gets there. `clearance` is the room it needs beneath it.
 */
export function swim(b: Body, clearance: number, dt: number) {
  const r = Math.hypot(b.x, b.z);
  const edge = r - (ARENA_RADIUS - WALL_ZONE);
  if (edge > 0) {
    const push = (edge / WALL_ZONE) ** 2 * 16 * dt;
    b.vx -= (b.x / r) * push;
    b.vz -= (b.z / r) * push;
  }
  const ceiling = b.y - (SURFACE - 4);
  if (ceiling > 0) b.vy -= ceiling * 5 * dt;

  const ahead = terrainHeight(b.x + b.vx * 0.8, b.z + b.vz * 0.8) + clearance;
  if (b.y < ahead) b.vy += (ahead - b.y) * 7 * dt;

  b.x += b.vx * dt;
  b.y += b.vy * dt;
  b.z += b.vz * dt;

  const after = Math.hypot(b.x, b.z);
  if (after > ARENA_RADIUS) {
    const nx = b.x / after, nz = b.z / after;
    b.x = nx * ARENA_RADIUS;
    b.z = nz * ARENA_RADIUS;
    const out = b.vx * nx + b.vz * nz;
    if (out > 0) { b.vx -= nx * out; b.vz -= nz * out; }
  }
  const floor = terrainHeight(b.x, b.z) + clearance * 0.6;
  if (b.y < floor) { b.y = floor; if (b.vy < 0) b.vy = 0; }
  if (b.y > SURFACE - 1) { b.y = SURFACE - 1; if (b.vy > 0) b.vy = 0; }
}

export const speedOf = (b: Body) => Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
