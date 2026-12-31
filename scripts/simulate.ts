/**
 * Runs the ecosystem without a browser and prints how it went. For balancing.
 *   npm run simulate -- --minutes 20 --seeds 4 --abundance 1 --sharks 2
 */
import { parseArgs } from 'node:util';
import { STEP } from '../src/sim/config.ts';
import { SELECTED_GENES } from '../src/sim/genome.ts';
import { census, geneMean } from '../src/sim/history.ts';
import { World } from '../src/sim/world.ts';

const { values } = parseArgs({
  options: {
    minutes: { type: 'string', default: '20' },
    from: { type: 'string', default: '1' },
    seeds: { type: 'string', default: '3' },
    abundance: { type: 'string', default: '1' },
    'no-sharks': { type: 'boolean', default: false }
  }
});

const minutes = Number(values.minutes);
const first = Number(values.from);
for (let seed = first; seed < first + Number(values.seeds); seed++) {
  const world = new World(seed);
  world.conditions.abundance = Number(values.abundance);
  if (values['no-sharks']) world.sharks.length = 0;
  const arrivals = { fish: 0, sharks: 0 };
  world.onEvent = (e) => {
    if (e.type === 'fish-arrive') arrivals.fish++;
    if (e.type === 'shark-arrive') arrivals.sharks++;
  };
  const steps = Math.round((minutes * 60) / STEP);
  const curve: string[] = [];
  const started = performance.now();
  for (let i = 1; i <= steps; i++) {
    world.step();
    if (values['no-sharks']) world.sharksAbsent = 0;
    if (i % Math.round(steps / 16) === 0) curve.push(`${world.livingFish}/${world.livingSharks}`);
  }
  const ms = (performance.now() - started) / steps;
  const c = census(world);
  const genes = SELECTED_GENES.map((g) => `${g} ${world.founderMeans[g].toFixed(2)}>${(geneMean(world, g) ?? NaN).toFixed(2)}`);
  console.log(`seed ${seed}  ${ms.toFixed(3)} ms/step  births ${world.births}  deaths ${JSON.stringify(world.deaths)}  arrivals ${JSON.stringify(arrivals)}`);
  console.log(`  fish/sharks  ${curve.join(' ')}`);
  console.log(`  mean gen ${c.generation.toFixed(1)}  energy ${c.meanEnergy.toFixed(2)}  pellets ${world.pellets.length}`);
  console.log(`  ${genes.join('  ')}`);
}
