import {
  CRAB, DAY_SECONDS, defaultConditions, FISH, FOOD, SHARK, STEP, type Conditions
} from './config.ts';
import type { Crab, DeathCause, Fish, Pellet, Shark } from './entities.ts';
import { sharkTraits, fishTraits } from './entities.ts';
import { founderGenome, SELECTED_GENES, type Genome } from './genome.ts';
import { Grid } from './grid.ts';
import { geneMean, History } from './history.ts';
import { smoothstep, TAU } from './math.ts';
import { Rng } from './rng.ts';
import { arrivalSystem } from './systems/arrivals.ts';
import { crabSystem } from './systems/crabs.ts';
import { fishSystem } from './systems/fish.ts';
import { foodSystem } from './systems/food.ts';
import { sharkSystem } from './systems/sharks.ts';
import { ARENA_RADIUS, SURFACE, terrainHeight } from './terrain.ts';

export type WorldEventType =
  | 'eat' | 'birth' | 'death' | 'kill' | 'pup' | 'shark-death' | 'fish-arrive' | 'shark-arrive';

export interface WorldEvent {
  type: WorldEventType;
  x: number; y: number; z: number;
  id?: number;
  count?: number;
}

type FishInit = Partial<Fish> & { genome: Genome; x: number; y: number; z: number };

/**
 * The whole ecosystem. Knows nothing about rendering or the DOM, advances only
 * through `step()`, and draws every random number from its own seeded source,
 * so a seed (or a snapshot) always plays out the same way.
 */
export class World {
  readonly seed: number;
  rng: Rng;
  conditions: Conditions = defaultConditions();

  fish: Fish[] = [];
  sharks: Shark[] = [];
  crabs: Crab[] = [];
  pellets: Pellet[] = [];

  readonly fishById = new Map<number, Fish>();
  readonly pelletById = new Map<number, Pellet>();
  readonly fishGrid = new Grid<Fish>();
  readonly pelletGrid = new Grid<Pellet>();

  tick = 0;
  /** Seconds simulated. */
  time = 0;
  /** Time of day, 0..24. */
  hour = 9;
  nextId = 1;
  foodDebt = 0;
  fishAbsent = 0;
  sharksAbsent = 0;

  births = 0;
  deaths: Record<DeathCause, number> = { starved: 0, eaten: 0, 'old age': 0 };
  /** Gene averages of the founding fish, for comparison. */
  founderMeans: Record<string, number> = {};
  history = new History();

  /** Notified of things worth showing. Never affects the simulation. */
  onEvent: ((event: WorldEvent) => void) | null = null;

  constructor(seed: number, populate = true) {
    this.seed = seed >>> 0;
    this.rng = new Rng(this.seed);
    if (populate) this.populate();
  }

  private populate() {
    for (let i = 0; i < FISH.founders.schools; i++) {
      // A few schools start over the reef knoll, where the camera opens.
      const near = i % 2 ? undefined : { x: -5 + this.rng.range(-11, 11), z: 4 + this.rng.range(-11, 11) };
      this.addSchool(FISH.founders.perSchool, i / FISH.founders.schools, near);
    }
    for (let i = 0; i < SHARK.founders; i++) this.addShark({ age: this.rng.range(110, 260) });
    for (let i = 0; i < CRAB.count; i++) this.addCrab();
    for (let i = 0; i < 40; i++) {
      const p = this.randomSpot(ARENA_RADIUS - 8);
      this.addPellet(p.x, this.rng.range(10, SURFACE - 3), p.z);
    }
    for (const g of SELECTED_GENES) this.founderMeans[g] = geneMean(this, g) ?? 0;
    this.history.record(this);
  }

  // ---- Stepping -------------------------------------------------------------

  /** Advances the world by exactly one STEP. */
  step() {
    const dt = STEP;
    this.tick++;
    this.time = this.tick * dt;
    if (this.conditions.dayFlows) this.hour = (this.hour + (dt / DAY_SECONDS) * 24) % 24;

    this.fishGrid.rebuild(this.fish);
    foodSystem(this, dt);
    this.pelletGrid.rebuild(this.pellets);
    fishSystem(this, dt);
    // Births and removals have changed the list the sharks are about to search.
    this.fishGrid.rebuild(this.fish);
    sharkSystem(this, dt);
    crabSystem(this, dt);
    arrivalSystem(this, dt);
    if (this.tick % 30 === 0) this.history.record(this);
  }

  /** 0 at night, 1 through the middle of the day. */
  get daylight(): number {
    return smoothstep(-0.12, 0.45, Math.sin(((this.hour - 6) / 24) * TAU));
  }

  get livingFish(): number {
    let n = 0;
    for (const f of this.fish) if (f.deadFor < 0) n++;
    return n;
  }

  get livingSharks(): number {
    let n = 0;
    for (const s of this.sharks) if (s.deadFor < 0) n++;
    return n;
  }

  emit(event: WorldEvent) {
    this.onEvent?.(event);
  }

  // ---- Population -------------------------------------------------------------

  private randomSpot(radius: number) {
    const a = this.rng.next() * TAU;
    const r = Math.sqrt(this.rng.next()) * radius;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  }

  addFish(init: FishInit): Fish {
    const { rng } = this;
    const heading = rng.next() * TAU;
    const pace = init.genome.speed * 0.4;
    const f: Fish = {
      id: this.nextId++,
      vx: Math.cos(heading) * pace, vy: 0, vz: Math.sin(heading) * pace,
      energy: fishTraits.capacity(init.genome) * rng.range(0.55, 0.85),
      age: 0, generation: 0, parents: null, offspring: 0,
      cooldown: 0, alarm: 0, mood: 'schooling',
      heading, climb: 0, foodId: 0, mateId: 0, deadFor: -1, cause: null,
      ...init
    };
    f.y = Math.max(f.y, terrainHeight(f.x, f.z) + 1.5);
    this.fish.push(f);
    this.fishById.set(f.id, f);
    return f;
  }

  /** A school of founders that share a hue. */
  addSchool(count: number, hue = this.rng.next(), centre?: { x: number; z: number }) {
    const c = centre ?? this.randomSpot(ARENA_RADIUS - 14);
    const y = this.rng.range(11, 22);
    for (let i = 0; i < count; i++) {
      const genome = founderGenome(this.rng, hue);
      this.addFish({
        genome,
        x: c.x + this.rng.gaussian() * 2.5, y: y + this.rng.gaussian(), z: c.z + this.rng.gaussian() * 2.5,
        // Mixed ages, so founders don't all breed and die in lockstep.
        age: this.rng.range(0.4, 2.6) * FISH.maturity,
        cooldown: this.rng.range(0, FISH.breedCooldown)
      });
    }
  }

  addShark(init: Partial<Shark> = {}): Shark {
    const { rng } = this;
    const c = this.randomSpot(ARENA_RADIUS - 6);
    const s: Shark = {
      id: this.nextId++,
      x: c.x, y: 18, z: c.z, vx: 0, vy: 0, vz: 0,
      size: rng.range(1.8, 2.3), speed: rng.range(9.5, 11),
      energy: 0, age: SHARK.maturity, generation: 0, offspring: 0, kills: 0,
      cooldown: SHARK.breedCooldown * 0.5, biteTimer: 0, stamina: SHARK.sprintSeconds,
      mood: 'patrolling', hungry: false, heading: rng.next() * TAU, climb: 0, preyId: 0, deadFor: -1,
      ...init
    };
    if (init.generation) { s.age = 0; s.cooldown = SHARK.breedCooldown; }
    if (!init.energy) s.energy = sharkTraits.capacity(s) * 0.75;
    this.sharks.push(s);
    return s;
  }

  addCrab() {
    const c = this.randomSpot(ARENA_RADIUS - 8);
    this.crabs.push({
      id: this.nextId++, x: c.x, y: terrainHeight(c.x, c.z), z: c.z, vx: 0, vy: 0, vz: 0,
      scale: this.rng.range(0.6, 1.1), heading: this.rng.next() * TAU, rest: 0
    });
  }

  addPellet(x: number, y: number, z: number): Pellet {
    const p: Pellet = {
      id: this.nextId++, x, y, z, vx: 0, vy: -this.rng.range(...FOOD.sinkSpeed), vz: 0,
      settled: 0, energy: FOOD.energy
    };
    this.pellets.push(p);
    this.pelletById.set(p.id, p);
    return p;
  }

  /** A handful of food around a point, as dropped by the player. */
  dropFood(x: number, y: number, z: number, count = 10) {
    // Clicking all day long shouldn't bury the reef in food.
    for (let i = 0; i < count && this.pellets.length < FOOD.maxCount + 150; i++) {
      this.addPellet(
        x + this.rng.gaussian() * 1.3,
        Math.min(SURFACE - 1, y + this.rng.gaussian() * 0.8),
        z + this.rng.gaussian() * 1.3
      );
    }
  }

  killFish(f: Fish, cause: DeathCause) {
    if (f.deadFor >= 0) return;
    f.deadFor = 0;
    f.cause = cause;
    f.mood = 'dying';
    f.alarm = 0;
    this.deaths[cause]++;
    this.emit({ type: cause === 'eaten' ? 'kill' : 'death', x: f.x, y: f.y, z: f.z, id: f.id });
  }

  removeFish(gone: (f: Fish) => boolean) {
    sweep(this.fish, gone, this.fishById);
  }

  removeSharks(gone: (s: Shark) => boolean) {
    sweep(this.sharks, gone);
  }

  removePellets(gone: (p: Pellet) => boolean) {
    sweep(this.pellets, gone, this.pelletById);
  }
}

/** In-place filter that preserves order, which keeps runs reproducible. */
function sweep<T extends { id: number }>(items: T[], gone: (item: T) => boolean, index?: Map<number, T>) {
  let kept = 0;
  for (const item of items) {
    if (gone(item)) index?.delete(item.id);
    else items[kept++] = item;
  }
  items.length = kept;
}
