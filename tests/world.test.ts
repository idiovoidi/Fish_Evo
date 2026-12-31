import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { FISH, STEP } from '../src/sim/config.ts';
import { fishTraits } from '../src/sim/entities.ts';
import { founderGenome, type Genome } from '../src/sim/genome.ts';
import { Grid } from '../src/sim/grid.ts';
import { distance } from '../src/sim/math.ts';
import { Rng } from '../src/sim/rng.ts';
import { restore, save } from '../src/sim/snapshot.ts';
import { ARENA_RADIUS, SURFACE, terrainHeight } from '../src/sim/terrain.ts';
import { World } from '../src/sim/world.ts';

const run = (world: World, seconds: number) => {
  for (let i = Math.round(seconds / STEP); i > 0; i--) world.step();
  return world;
};
const json = (world: World) => JSON.stringify(save(world));

/** An empty world with no food or arrivals, for staging one situation at a time. */
function stage(): World {
  const world = new World(7, false);
  world.conditions = { abundance: 0, mutation: 1, arrivals: false, dayFlows: false };
  return world;
}
const genome = (over: Partial<Genome> = {}): Genome => ({ ...founderGenome(new Rng(5)), ...over });
const midwater = (x = 0, z = 0) => ({ x, y: 18, z });

describe('reproducibility', () => {
  test('the same seed always plays out the same way', () => {
    assert.equal(json(run(new World(42), 90)), json(run(new World(42), 90)));
  });
  test('different seeds differ', () => {
    assert.notEqual(json(run(new World(1), 5)), json(run(new World(2), 5)));
  });
  test('a world restored from JSON resumes the identical future', () => {
    const original = run(new World(9), 70);
    const copy = restore(JSON.parse(json(original)));
    run(original, 60);
    run(copy, 60);
    assert.equal(json(copy), json(original));
  });
});

describe('saves', () => {
  test('saving does not hand out live references', () => {
    const world = new World(3);
    const shot = save(world);
    const before = JSON.stringify(shot);
    run(world, 5);
    assert.equal(JSON.stringify(shot), before);
  });
  test('bad files are refused with a readable message', () => {
    assert.throws(() => restore(null), /not a Fish Evo save/);
    assert.throws(() => restore({ hello: 1 }), /not a Fish Evo save/);
    assert.throws(() => restore({ ...save(new World(1)), version: 99 }), /format 99/);
    assert.throws(() => restore({ ...save(new World(1)), fish: 'x' }), /damaged/);
    const broken = save(new World(1));
    delete (broken.fish[0].genome as Partial<Genome>).speed;
    assert.throws(() => restore(broken), /damaged/);
  });
});

describe('physics', () => {
  test('creatures stay finite, inside the arena, above ground and below the surface', () => {
    const world = new World(11);
    for (let i = 0; i < 40; i++) {
      run(world, 3);
      for (const b of [...world.fish, ...world.sharks, ...world.crabs]) {
        assert.ok([b.x, b.y, b.z, b.vx, b.vy, b.vz].every(Number.isFinite));
        assert.ok(Math.hypot(b.x, b.z) <= ARENA_RADIUS + 0.5);
        assert.ok(b.y >= terrainHeight(b.x, b.z) - 1e-6 && b.y <= SURFACE);
      }
    }
  });
  test('grid search agrees with brute force', () => {
    const rng = new Rng(6);
    const points = Array.from({ length: 700 }, () => ({ x: rng.range(-60, 60), y: rng.range(-2, 36), z: rng.range(-60, 60) }));
    const grid = new Grid<(typeof points)[0]>();
    grid.rebuild(points);
    for (let i = 0; i < 60; i++) {
      const r = rng.range(1, 30);
      const got = new Set(grid.near(points[i], r, []));
      const want = points.filter((p) => distance(p, points[i]) <= r);
      assert.equal(got.size, want.length);
      assert.ok(want.every((p) => got.has(p)));
    }
  });
});

describe('living and dying', () => {
  test('a fish without food starves, sinks and is removed', () => {
    const world = stage();
    const fish = world.addFish({ genome: genome(), ...midwater() });
    run(world, 200);
    assert.equal(fish.cause, 'starved');
    assert.equal(world.deaths.starved, 1);
    assert.equal(world.fish.length, 0);
    assert.equal(world.fishById.size, 0);
  });
  test('the dead do not swim', () => {
    const world = stage();
    const fish = world.addFish({ genome: genome(), ...midwater() });
    world.killFish(fish, 'starved');
    const y = fish.y;
    run(world, 4);
    assert.ok(fish.y < y);
    assert.ok(Math.hypot(fish.vx, fish.vz) < 0.1);
  });
  test('a hungry fish finds food, eats it and gains energy', () => {
    const world = stage();
    const fish = world.addFish({ genome: genome({ sense: 12 }), energy: 30, ...midwater() });
    world.addPellet(5, 18, 0);
    run(world, 6);
    assert.equal(world.pellets.length, 0);
    assert.ok(fish.energy > 45);
  });
  test('two well-fed adults of one colour breed; the brood is paid for by its parents', () => {
    const world = stage();
    const parents = [0, 1].map((i) => world.addFish({
      genome: genome({ hue: 0.5, vividness: 1 }), age: 80, energy: 999, ...midwater(i * 2)
    }));
    for (const p of parents) p.energy = fishTraits.capacity(p.genome);
    const before = parents[0].energy + parents[1].energy;
    for (let i = 0; i < 600 && world.births === 0; i++) world.step();
    assert.ok(world.births >= 1);
    const child = world.fish[2];
    assert.equal(child.generation, 1);
    assert.deepEqual([...child.parents!].sort(), parents.map((p) => p.id).sort());
    assert.ok(world.fish.reduce((s, f) => s + f.energy, 0) <= before + 1e-6, 'energy came from nowhere');
  });
  test('fish of opposite colours do not breed', () => {
    const world = stage();
    [0.1, 0.6].forEach((hue, i) => world.addFish({ genome: genome({ hue, vividness: 1 }), age: 80, energy: 80, ...midwater(i * 2) }));
    run(world, 15);
    assert.equal(world.births, 0);
  });
  test('a hungry shark hunts down prey and feeds on it', () => {
    const world = stage();
    for (let i = 0; i < 6; i++) world.addFish({ genome: genome({ speed: 4, sociability: 0 }), ...midwater(i * 3 - 8, 6) });
    const shark = world.addShark({ x: 0, y: 18, z: -6, energy: 50 });
    run(world, 40);
    assert.ok(shark.kills >= 1);
    assert.equal(world.deaths.eaten, shark.kills);
  });
  test('sharks starve without prey', () => {
    const world = stage();
    world.addShark();
    run(world, 200);
    assert.equal(world.sharks.length, 0);
  });
});

describe('gene trade-offs', () => {
  const burn = (over: Partial<Genome>, speed = 3) => {
    const world = stage();
    return fishTraits.burn(world.addFish({ genome: genome(over), age: 100, ...midwater() }), speed);
  };
  test('size, metabolism and senses all cost energy', () => {
    assert.ok(burn({ size: 1.6 }) > burn({ size: 0.8 }));
    assert.ok(burn({ metabolism: 1.5 }) > burn({ metabolism: 0.7 }));
    assert.ok(burn({ sense: 16 }) > burn({ sense: 5 }));
  });
  test('speed costs more than proportionally', () => {
    const swim = (v: number) => burn({}, v) - burn({}, 0);
    assert.ok(swim(8) > swim(4) * 3);
  });
  test('a fast metabolism buys earlier maturity with a shorter life', () => {
    const hot = genome({ metabolism: 1.6 }), cool = genome({ metabolism: 0.6 });
    assert.ok(fishTraits.maturity(hot) < fishTraits.maturity(cool));
    assert.ok(fishTraits.lifespan(hot) < fishTraits.lifespan(cool));
  });
});

describe('arrivals', () => {
  test('a school repopulates an empty reef only when arrivals are on', () => {
    const world = stage();
    run(world, 60);
    assert.equal(world.livingFish, 0);
    world.conditions.arrivals = true;
    run(world, 60);
    assert.ok(world.livingFish >= FISH.founders.perSchool);
  });
});

test('history covers the whole run in bounded memory', () => {
  const world = stage();
  run(world, 1500);
  const { samples } = world.history;
  assert.ok(samples.length <= 481);
  assert.ok(samples[0].time <= 2 && samples.at(-1)!.time > 1490);
});
