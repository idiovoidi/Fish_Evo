import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STEP } from '../src/sim/config.ts';
import { census } from '../src/sim/history.ts';
import { World } from '../src/sim/world.ts';

// Balance guard: a default reef must look after itself. If this fails after a
// tuning change, `npm run simulate` shows what the populations are doing.
for (const seed of [1, 2]) {
  test(`seed ${seed}: twelve minutes with no crash, no explosion and several generations`, () => {
    const world = new World(seed);
    let low = Infinity, high = 0, arrivals = 0;
    world.onEvent = (e) => { if (e.type === 'fish-arrive') arrivals++; };
    for (let i = 0; i < 720 / STEP; i++) {
      world.step();
      low = Math.min(low, world.livingFish);
      high = Math.max(high, world.livingFish);
    }
    assert.ok(low >= 25, `fell to ${low}`);
    assert.ok(high <= 260, `rose to ${high}`);
    assert.equal(arrivals, 0);
    assert.ok(world.livingSharks >= 1, 'sharks died out');
    assert.ok(census(world).generation > 5);
  });
}
