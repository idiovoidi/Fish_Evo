import { CRAB } from '../config.ts';
import { ARENA_RADIUS, terrainHeight } from '../terrain.ts';
import type { World } from '../world.ts';

/** Crabs tidy up: they wander until food settles nearby, then walk over and eat it. */
export function crabSystem(world: World, dt: number) {
  for (const c of world.crabs) {
    if (c.rest > 0) {
      c.rest -= dt;
      c.vx *= 1 - 6 * dt;
      c.vz *= 1 - 6 * dt;
    } else {
      if (world.rng.chance(0.05 * dt)) c.rest = world.rng.range(2, 6);
      let best = CRAB.sight ** 2;
      let tx = 0, tz = 0, found = false;
      for (const p of world.pellets) {
        if (p.settled <= 0 || p.energy <= 0) continue;
        const d = (p.x - c.x) ** 2 + (p.z - c.z) ** 2;
        if (d < 0.7) { p.energy = 0; c.rest = 1.5; continue; }
        if (d < best) { best = d; tx = p.x; tz = p.z; found = true; }
      }
      if (found) c.heading = Math.atan2(tz - c.z, tx - c.x);
      else c.heading += world.rng.gaussian() * 0.8 * Math.sqrt(dt);
      if (Math.hypot(c.x, c.z) > ARENA_RADIUS - 4) c.heading = Math.atan2(-c.z, -c.x);
      const k = Math.min(1, 4 * dt);
      c.vx += (Math.cos(c.heading) * CRAB.speed - c.vx) * k;
      c.vz += (Math.sin(c.heading) * CRAB.speed - c.vz) * k;
    }
    c.x += c.vx * dt;
    c.z += c.vz * dt;
    c.y = terrainHeight(c.x, c.z);
  }
}
