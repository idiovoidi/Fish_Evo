import { SHARK } from '../config.ts';
import { fishTraits, sharkTraits, type Fish, type Shark } from '../entities.ts';
import { clamp, distance, lerp } from '../math.ts';
import { speedOf, steer, swim } from '../steering.ts';
import { kelpDensity, SURFACE, terrainHeight } from '../terrain.ts';
import type { World } from '../world.ts';
import { conspicuousness } from './fish.ts';

const THINK_EVERY = 10;
const DEATH_SECONDS = 14;
const SPRINT_RANGE = 10;
const KELP_TOP = 11;
/** Schoolmates within this range of the target spoil a shark's aim. */
const CONFUSION_RADIUS = 4;

const seen: Fish[] = [];
const crowd: Fish[] = [];

export function sharkSystem(world: World, dt: number) {
  const count = world.sharks.length;
  for (let i = 0; i < count; i++) {
    const s = world.sharks[i];
    if (s.deadFor >= 0) sink(s, dt);
    else live(world, s, dt);
  }
  world.removeSharks((s) => s.deadFor > DEATH_SECONDS);
}

function sink(s: Shark, dt: number) {
  s.deadFor += dt;
  s.vx *= 1 - dt;
  s.vz *= 1 - dt;
  s.vy += (-1 - s.vy) * dt;
  s.x += s.vx * dt;
  s.z += s.vz * dt;
  s.y = Math.max(terrainHeight(s.x, s.z) + 0.5, s.y + s.vy * dt);
}

function live(world: World, s: Shark, dt: number) {
  s.age += dt;
  s.cooldown = Math.max(0, s.cooldown - dt);
  s.biteTimer = Math.max(0, s.biteTimer - dt);
  s.energy -= sharkTraits.burn(s, speedOf(s)) * dt;
  if (s.energy <= 0 || s.age > SHARK.lifespan) {
    s.deadFor = 0;
    s.mood = 'dying';
    world.emit({ type: 'shark-death', x: s.x, y: s.y, z: s.z });
    return;
  }

  const energy = sharkTraits.energyFraction(s);
  if (energy < SHARK.hungryBelow) s.hungry = true;
  if (energy > SHARK.fullAbove) s.hungry = false;

  if ((world.tick + s.id) % THINK_EVERY === 0) {
    s.preyId = s.hungry && s.mood !== 'recovering' ? choosePrey(world, s) : 0;
    maybePup(world, s, energy);
  }

  const cruise = s.speed * 0.42;
  const prey = s.preyId ? world.fishById.get(s.preyId) : undefined;

  if (prey && prey.deadFor < 0 && s.mood !== 'recovering') {
    const d = distance(s, prey) || 0.01;
    let speed = s.speed * 0.6;
    s.mood = 'hunting';
    if (d < SPRINT_RANGE) {
      s.mood = 'sprinting';
      s.stamina -= dt;
      speed = s.speed * lerp(0.8, 1, sharkTraits.growth(s));
      if (s.stamina <= 0) { s.mood = 'recovering'; s.preyId = 0; }
    }
    // Aim where the fish is going to be.
    const lead = Math.min(0.7, d / Math.max(speed, 1));
    const tx = prey.x + prey.vx * lead - s.x;
    const ty = prey.y + prey.vy * lead - s.y;
    const tz = prey.z + prey.vz * lead - s.z;
    const t = Math.hypot(tx, ty, tz) || 1;
    steer(s, (tx / t) * speed, (ty / t) * speed, (tz / t) * speed, 15, dt);
    if (d < SHARK.biteRange + sharkTraits.scale(s) * 0.45 && s.biteTimer <= 0) bite(world, s, prey);
  } else {
    if (s.mood !== 'recovering') s.mood = 'patrolling';
    s.stamina = Math.min(SHARK.sprintSeconds, s.stamina + (SHARK.sprintSeconds / SHARK.recoverSeconds) * dt);
    if (s.stamina >= SHARK.sprintSeconds) s.mood = 'patrolling';

    s.heading += world.rng.gaussian() * 0.45 * Math.sqrt(dt);
    const ground = terrainHeight(s.x, s.z);
    const depth = lerp(ground + 6, SURFACE - 8, 0.5 + 0.5 * Math.sin(world.time * 0.05 + s.id));
    s.climb = clamp((depth - s.y) * 0.05, -0.3, 0.3);
    steer(s, Math.cos(s.heading) * cruise, s.climb * cruise, Math.sin(s.heading) * cruise, 3.5, dt);
    const actual = Math.atan2(s.vz, s.vx);
    s.heading += Math.atan2(Math.sin(actual - s.heading), Math.cos(actual - s.heading)) * 1.5 * dt;
  }
  swim(s, 1.4 + sharkTraits.scale(s) * 0.4, dt);
}

/** Nearest fish, discounted by how hard it is to make out. */
function choosePrey(world: World, s: Shark): number {
  let best = 1, id = 0;
  const reach = SHARK.detection * 1.5;
  for (const f of world.fishGrid.near(s, reach, seen)) {
    if (f.deadFor >= 0) continue;
    const cover = f.y - terrainHeight(f.x, f.z) < KELP_TOP ? kelpDensity(f.x, f.z) : 0;
    const visibleAt = SHARK.detection * conspicuousness(f, cover) * lerp(0.75, 1, world.daylight);
    // Sticking with the current target beats dithering between two.
    const score = (distance(s, f) / visibleAt) * (f.id === s.preyId ? 0.7 : 1);
    if (score < best) { best = score; id = f.id; }
  }
  return id;
}

function bite(world: World, s: Shark, prey: Fish) {
  s.biteTimer = SHARK.biteCooldown;
  let mates = 0;
  for (const o of world.fishGrid.near(prey, CONFUSION_RADIUS, crowd)) if (o !== prey && o.deadFor < 0) mates++;
  const confusion = Math.pow(0.78, Math.min(mates, 10));
  const size = fishTraits.scale(prey);
  const grip = clamp(1.25 - size * 0.35, 0.35, 1);
  if (!world.rng.chance(SHARK.biteChance * confusion * grip)) {
    prey.alarm = 1;
    return;
  }
  s.energy = Math.min(sharkTraits.capacity(s), s.energy + SHARK.mealEnergy * lerp(0.35, 1, size));
  s.kills++;
  s.preyId = 0;
  world.killFish(prey, 'eaten');
  // Swallowed whole: skip the slow sink.
  prey.deadFor = Infinity;
}

function maybePup(world: World, s: Shark, energy: number) {
  if (!sharkTraits.isAdult(s) || s.cooldown > 0 || energy < SHARK.breedAbove) return;
  if (world.sharks.length >= SHARK.maxCount) return;
  if (world.livingFish < world.sharks.length * SHARK.preyPerShark) return;
  s.energy *= 1 - SHARK.pupCost;
  s.cooldown = SHARK.breedCooldown;
  s.offspring++;
  const vary = (value: number, [lo, hi]: [number, number]) =>
    clamp(value + world.rng.gaussian() * 0.05 * world.conditions.mutation * (hi - lo), lo, hi);
  const pup = world.addShark({
    x: s.x, y: s.y, z: s.z,
    size: vary(s.size, SHARK.size),
    speed: vary(s.speed, SHARK.speed),
    generation: s.generation + 1
  });
  pup.energy = sharkTraits.capacity(pup) * 0.7;
  world.emit({ type: 'pup', x: s.x, y: s.y, z: s.z });
}
