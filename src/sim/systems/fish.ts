import { FISH } from '../config.ts';
import { fishTraits, type Fish, type Pellet } from '../entities.ts';
import { inherit } from '../genome.ts';
import { clamp, distance, distanceSq, hueDistance, lerp } from '../math.ts';
import { speedOf, steer, swim } from '../steering.ts';
import { terrainHeight } from '../terrain.ts';
import type { World } from '../world.ts';

const NEIGHBOUR_RADIUS = 6.5;
const MAX_NEIGHBOURS = 14;
/** Fish re-plan (food, mates) every this many steps, staggered by id. */
const THINK_EVERY = 8;
const DEATH_SECONDS = 9;
const CRUISE_DEPTH: [number, number] = [6, 25];

const neighbours: Fish[] = [];
const candidates: Fish[] = [];
const food: Pellet[] = [];

export function fishSystem(world: World, dt: number) {
  const { fish } = world;
  // Newborns are appended while we iterate; they start acting next step.
  const count = fish.length;
  for (let i = 0; i < count; i++) {
    const f = fish[i];
    if (f.deadFor >= 0) sink(f, dt);
    else live(world, f, dt);
  }
  world.removeFish((f) => f.deadFor > DEATH_SECONDS);
}

function sink(f: Fish, dt: number) {
  f.deadFor += dt;
  f.vx *= 1 - 1.5 * dt;
  f.vz *= 1 - 1.5 * dt;
  f.vy += (-0.8 - f.vy) * dt;
  f.x += f.vx * dt;
  f.z += f.vz * dt;
  f.y = Math.max(terrainHeight(f.x, f.z) + 0.25, f.y + f.vy * dt);
}

function live(world: World, f: Fish, dt: number) {
  f.age += dt;
  f.cooldown = Math.max(0, f.cooldown - dt);
  f.energy -= fishTraits.burn(f, speedOf(f)) * dt;
  if (f.energy <= 0) return world.killFish(f, 'starved');
  if (f.age > fishTraits.lifespan(f.genome)) return world.killFish(f, 'old age');

  if ((world.tick + f.id) % THINK_EVERY === 0) think(world, f);

  const top = fishTraits.topSpeed(f);
  const scale = fishTraits.scale(f);
  const accel = fishTraits.acceleration(f);
  const near = world.fishGrid.near(f, NEIGHBOUR_RADIUS, neighbours);

  // ---- Fear: seen directly, or caught from schoolmates.
  let fx = 0, fy = 0, fz = 0;
  const alarmRadius = 5 + f.genome.sense * 0.75;
  for (const s of world.sharks) {
    const d = distance(f, s);
    if (d > alarmRadius || s.deadFor >= 0) continue;
    const threat = (1 - d / alarmRadius) * (s.hungry ? 1 : 0.45);
    f.alarm = Math.max(f.alarm, Math.min(1, threat * 1.8));
    // Dodge sideways off the shark's line as well as straight away from it.
    const lead = 0.35;
    fx += ((f.x - s.x - s.vx * lead) / (d + 0.1)) * threat;
    fy += ((f.y - s.y - s.vy * lead) / (d + 0.1)) * threat * 0.6;
    fz += ((f.z - s.z - s.vz * lead) / (d + 0.1)) * threat;
  }

  // ---- Schooling.
  let cx = 0, cy = 0, cz = 0, ax = 0, ay = 0, az = 0, sx = 0, sy = 0, sz = 0, n = 0;
  let caught = 0;
  const space = 1 + scale * 0.9;
  for (let i = 0; i < near.length && n < MAX_NEIGHBOURS; i++) {
    const o = near[i];
    if (o === f || o.deadFor >= 0) continue;
    const dx = f.x - o.x, dy = f.y - o.y, dz = f.z - o.z;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.01;
    n++;
    cx += o.x; cy += o.y; cz += o.z;
    ax += o.vx; ay += o.vy; az += o.vz;
    if (d < space) {
      const w = (space - d) / space / d;
      sx += dx * w; sy += dy * w; sz += dz * w;
    }
    caught = Math.max(caught, o.alarm);
  }
  f.alarm = Math.max(f.alarm - 0.55 * dt, caught * 0.82 * f.genome.sociability);

  const fleeing = f.alarm > 0.3;
  const energy = fishTraits.energyFraction(f);
  const pellet = f.foodId ? world.pelletById.get(f.foodId) : undefined;
  const mate = f.mateId ? world.fishById.get(f.mateId) : undefined;

  // ---- Blend the urges into one wanted direction.
  f.heading += world.rng.gaussian() * 0.9 * Math.sqrt(dt);
  f.climb += (world.rng.gaussian() * 0.5 - f.climb * 0.4) * Math.sqrt(dt) * 0.4;
  const ground = terrainHeight(f.x, f.z);
  let wx = Math.cos(f.heading) * 0.7;
  let wz = Math.sin(f.heading) * 0.7;
  let wy = clamp(f.climb, -0.35, 0.35);
  if (f.y > CRUISE_DEPTH[1]) wy -= 0.4;
  if (f.y < ground + CRUISE_DEPTH[0] * 0.6) wy += 0.35;

  if (n > 0) {
    const social = lerp(0.25, 1, f.genome.sociability) * (fleeing ? 0.6 : lerp(0.35, 1, energy));
    const speed = Math.hypot(ax, ay, az) || 1;
    wx += ((cx / n - f.x) * 0.22 + (ax / speed) * 1.1) * social;
    wy += ((cy / n - f.y) * 0.16 + (ay / speed) * 0.7) * social;
    wz += ((cz / n - f.z) * 0.22 + (az / speed) * 1.1) * social;
  }

  let throttle = 0.42;
  if (fleeing) {
    f.mood = 'fleeing';
    wx = wx * 0.4 + fx * 5; wy = wy * 0.4 + fy * 5; wz = wz * 0.4 + fz * 5;
    throttle = lerp(0.75, 1, f.alarm);
  } else if (mate) {
    f.mood = 'courting';
    const d = distance(f, mate) || 1;
    wx = wx * 0.3 + ((mate.x - f.x) / d) * 2;
    wy = wy * 0.3 + ((mate.y - f.y) / d) * 2;
    wz = wz * 0.3 + ((mate.z - f.z) / d) * 2;
    throttle = 0.62;
    if (d < 1.2 + scale) breed(world, f, mate);
  } else if (pellet) {
    f.mood = 'foraging';
    const urge = lerp(3.4, 1.4, energy);
    const d = distance(f, pellet) || 1;
    wx = wx * 0.35 + ((pellet.x - f.x) / d) * urge;
    wy = wy * 0.35 + ((pellet.y - f.y) / d) * urge;
    wz = wz * 0.35 + ((pellet.z - f.z) / d) * urge;
    throttle = lerp(0.92, 0.55, energy);
    if (d < 0.55 + scale * 0.6) eat(world, f, pellet);
  } else {
    f.mood = energy < 0.5 ? 'foraging' : 'schooling';
    if (energy < 0.5) throttle = 0.52;
  }

  const len = Math.hypot(wx, wy, wz) || 1;
  const v = (top * throttle) / len;
  steer(f, wx * v + sx * 4, wy * v + sy * 3, wz * v + sz * 4, fleeing ? accel * 1.6 : accel * 0.7, dt);
  swim(f, 0.7 + scale * 0.4, dt);

  // Keep the wander heading in step with where it actually goes.
  const actual = Math.atan2(f.vz, f.vx);
  f.heading += Math.atan2(Math.sin(actual - f.heading), Math.cos(actual - f.heading)) * 1.2 * dt;
}

/** The slower decisions: which pellet to go for, and who to court. */
function think(world: World, f: Fish) {
  const energy = fishTraits.energyFraction(f);

  f.foodId = 0;
  if (energy < FISH.forageBelow) {
    let best = Infinity;
    for (const p of world.pelletGrid.near(f, f.genome.sense, food)) {
      const d = distanceSq(f, p);
      if (d < best && p.energy > 0) { best = d; f.foodId = p.id; }
    }
  }

  f.mateId = 0;
  if (!canBreed(f) || world.fish.length >= FISH.maxCount) return;
  let best = 0.12;
  for (const o of world.fishGrid.near(f, FISH.mateRadius, candidates)) {
    if (o === f || !canBreed(o)) continue;
    const score = attraction(f, o) - Math.sqrt(distanceSq(f, o)) * 0.02;
    if (score > best) { best = score; f.mateId = o.id; }
  }
}

export function canBreed(f: Fish): boolean {
  return f.deadFor < 0 && f.cooldown <= 0 && f.alarm < 0.3
    && f.age >= fishTraits.maturity(f.genome)
    && fishTraits.energyFraction(f) > FISH.breedAbove;
}

/** Fish like bright partners, but mostly their own colour. */
export function attraction(chooser: Fish, other: Fish): number {
  const likeness = Math.exp(-((hueDistance(chooser.genome.hue, other.genome.hue) / 0.16) ** 2));
  return likeness * lerp(0.15, 1.3, other.genome.vividness);
}

function breed(world: World, a: Fish, b: Fish) {
  if (!canBreed(a) || !canBreed(b)) { a.mateId = 0; return; }
  // The partner has a say too, so dull fish are turned down more often.
  if (!world.rng.chance(clamp(attraction(b, a) * 1.3, 0, 1))) {
    a.mateId = 0;
    a.cooldown = 5;
    return;
  }
  let gift = 0;
  for (const p of [a, b]) {
    const given = fishTraits.capacity(p.genome) * FISH.broodCost;
    p.energy -= given;
    gift += given;
    p.cooldown = FISH.breedCooldown / p.genome.metabolism;
    p.mateId = 0;
  }
  const brood = world.rng.int(1, 3);
  for (let i = 0; i < brood; i++) {
    const genome = inherit(a.genome, b.genome, world.rng, world.conditions.mutation);
    const child = world.addFish({
      genome,
      x: (a.x + b.x) / 2 + world.rng.range(-0.8, 0.8),
      y: (a.y + b.y) / 2 + world.rng.range(-0.5, 0.5),
      z: (a.z + b.z) / 2 + world.rng.range(-0.8, 0.8),
      energy: Math.min(fishTraits.capacity(genome), gift / brood),
      generation: Math.max(a.generation, b.generation) + 1,
      parents: [a.id, b.id]
    });
    child.vx = a.vx; child.vy = a.vy; child.vz = a.vz;
    a.offspring++;
    b.offspring++;
  }
  world.births += brood;
  world.emit({ type: 'birth', x: a.x, y: a.y, z: a.z, count: brood });
}

function eat(world: World, f: Fish, p: Pellet) {
  if (p.energy <= 0) return;
  f.energy = Math.min(fishTraits.capacity(f.genome), f.energy + p.energy);
  p.energy = 0;
  f.foodId = 0;
  world.emit({ type: 'eat', x: p.x, y: p.y, z: p.z, id: f.id });
}

/** How visible a fish is to a shark: 1 is an average fish in open water. */
export function conspicuousness(f: Fish, cover: number): number {
  const body = Math.pow(fishTraits.scale(f), 0.4);
  return lerp(0.35, 1.6, f.genome.vividness) * body * (1 - 0.5 * cover);
}

