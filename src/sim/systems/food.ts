import { FOOD } from '../config.ts';
import type { Pellet } from '../entities.ts';
import { TAU } from '../math.ts';
import { ARENA_RADIUS, SURFACE, terrainHeight } from '../terrain.ts';
import type { World } from '../world.ts';

/** Blooms wander on slow, incommensurate loops so food is never in one place for long. */
export function bloomCentre(index: number, time: number) {
  const a = time * (0.011 + index * 0.0037) + index * 2.1;
  const r = ARENA_RADIUS * 0.62 * (0.55 + 0.45 * Math.sin(time * 0.0071 * (index + 1) + index));
  return { x: Math.cos(a) * r, z: Math.sin(a * 1.31) * r };
}

export function foodSystem(world: World, dt: number) {
  const { rng, conditions } = world;

  // Plankton follows the light, so less of it drifts down at night.
  world.foodDebt += FOOD.perSecond * conditions.abundance * (0.55 + 0.45 * world.daylight) * dt;
  while (world.foodDebt >= 1) {
    world.foodDebt -= 1;
    if (world.pellets.length >= FOOD.maxCount) continue;
    let x: number, z: number;
    if (rng.chance(FOOD.bloomShare)) {
      const c = bloomCentre(rng.int(0, FOOD.blooms - 1), world.time);
      x = c.x + rng.gaussian() * FOOD.bloomRadius * 0.5;
      z = c.z + rng.gaussian() * FOOD.bloomRadius * 0.5;
    } else {
      const a = rng.next() * TAU;
      const r = Math.sqrt(rng.next()) * (ARENA_RADIUS - 5);
      x = Math.cos(a) * r;
      z = Math.sin(a) * r;
    }
    world.addPellet(x, rng.range(14, SURFACE - 2), z);
  }

  for (const p of world.pellets) movePellet(p, world.time, dt);
  world.removePellets((p) => p.energy <= 0 || p.settled > FOOD.settledLife);
}

function movePellet(p: Pellet, time: number, dt: number) {
  const floor = terrainHeight(p.x, p.z) + 0.2;
  if (p.y <= floor) {
    p.y = floor;
    p.settled += dt;
    return;
  }
  // A lazy swirl carries sinking food sideways.
  p.x += Math.sin(time * 0.2 + p.y * 0.3 + p.id) * 0.35 * dt;
  p.z += Math.cos(time * 0.17 + p.y * 0.27 + p.id) * 0.35 * dt;
  p.y = Math.max(floor, p.y + p.vy * dt);
}
