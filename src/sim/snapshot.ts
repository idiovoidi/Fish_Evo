import type { Conditions } from './config.ts';
import type { Crab, DeathCause, Fish, Pellet, Shark } from './entities.ts';
import { GENE_NAMES } from './genome.ts';
import type { Sample } from './history.ts';
import { World } from './world.ts';

export const SNAPSHOT_VERSION = 1;

export interface Snapshot {
  app: 'fish-evo';
  version: number;
  seed: number;
  rngState: number;
  tick: number;
  time: number;
  hour: number;
  nextId: number;
  foodDebt: number;
  fishAbsent: number;
  sharksAbsent: number;
  births: number;
  deaths: Record<DeathCause, number>;
  founderMeans: Record<string, number>;
  conditions: Conditions;
  history: { interval: number; samples: Sample[] };
  fish: Fish[];
  sharks: Shark[];
  crabs: Crab[];
  pellets: Pellet[];
}

/** A plain-JSON copy of the world. Restoring it resumes the exact same future. */
export function save(world: World): Snapshot {
  return structuredClone({
    app: 'fish-evo' as const,
    version: SNAPSHOT_VERSION,
    seed: world.seed,
    rngState: world.rng.state,
    tick: world.tick,
    time: world.time,
    hour: world.hour,
    nextId: world.nextId,
    foodDebt: world.foodDebt,
    fishAbsent: world.fishAbsent,
    sharksAbsent: world.sharksAbsent,
    births: world.births,
    deaths: world.deaths,
    founderMeans: world.founderMeans,
    conditions: world.conditions,
    history: { interval: world.history.interval, samples: world.history.samples },
    // Swallowed fish are only waiting to be swept up, and their timer isn't valid JSON.
    fish: world.fish.filter((f) => Number.isFinite(f.deadFor)),
    sharks: world.sharks,
    crabs: world.crabs,
    pellets: world.pellets
  });
}

export function restore(data: unknown): World {
  const s = structuredClone(validate(data));
  const world = new World(s.seed, false);
  world.rng.state = s.rngState;
  const { tick, time, hour, nextId, foodDebt, fishAbsent, sharksAbsent, births } = s;
  Object.assign(world, { tick, time, hour, nextId, foodDebt, fishAbsent, sharksAbsent, births });
  Object.assign(world.deaths, s.deaths);
  Object.assign(world.founderMeans, s.founderMeans);
  Object.assign(world.conditions, s.conditions);
  world.history.interval = s.history.interval;
  world.history.samples = s.history.samples;
  world.fish.push(...s.fish);
  world.sharks.push(...s.sharks);
  world.crabs.push(...s.crabs);
  world.pellets.push(...s.pellets);
  for (const f of world.fish) world.fishById.set(f.id, f);
  for (const p of world.pellets) world.pelletById.set(p.id, p);
  return world;
}

/** Rejects anything that isn't a usable save, with a message fit to show the player. */
function validate(data: unknown): Snapshot {
  const s = data as Snapshot;
  if (!s || typeof s !== 'object' || s.app !== 'fish-evo') throw new Error('That is not a Fish Evo save file.');
  if (s.version !== SNAPSHOT_VERSION) throw new Error(`This save uses format ${s.version}, which this version cannot open.`);

  const numbers = [s.seed, s.rngState, s.tick, s.time, s.hour, s.nextId, s.foodDebt, s.births];
  const lists = [s.fish, s.sharks, s.crabs, s.pellets, s.history?.samples];
  const ok = numbers.every(Number.isFinite)
    && lists.every(Array.isArray)
    && [...s.fish, ...s.sharks, ...s.crabs, ...s.pellets].every((b) => [b.id, b.x, b.y, b.z].every(Number.isFinite))
    && s.fish.every((f) => f.genome && GENE_NAMES.every((g) => Number.isFinite(f.genome[g])));
  if (!ok) throw new Error('This save file is damaged.');
  return s;
}
