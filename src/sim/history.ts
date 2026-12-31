import { fishTraits } from './entities.ts';
import { SELECTED_GENES, type GeneName } from './genome.ts';
import type { World } from './world.ts';

const MAX_SAMPLES = 480;

export interface Sample {
  time: number;
  fish: number;
  sharks: number;
  genes: Record<string, number>;
}

/**
 * The whole run at a fixed memory cost: when the buffer fills, every other
 * sample is dropped and the sampling interval doubles.
 */
export class History {
  samples: Sample[] = [];
  interval = 1;

  record(world: World) {
    const last = this.samples[this.samples.length - 1];
    if (last && world.time - last.time < this.interval - 1e-6) return;
    const genes: Record<string, number> = {};
    for (const g of SELECTED_GENES) genes[g] = geneMean(world, g) ?? last?.genes[g] ?? 0;
    this.samples.push({ time: world.time, fish: world.livingFish, sharks: world.livingSharks, genes });
    if (this.samples.length > MAX_SAMPLES) {
      this.samples = this.samples.filter((_, i) => i % 2 === 0);
      this.interval *= 2;
    }
  }
}

export function geneMean(world: World, gene: GeneName): number | null {
  let sum = 0, n = 0;
  for (const f of world.fish) if (f.deadFor < 0) { sum += f.genome[gene]; n++; }
  return n ? sum / n : null;
}

export interface Census {
  fry: number;
  adults: number;
  elders: number;
  starving: number;
  meanEnergy: number;
  generation: number;
}

export function census(world: World): Census {
  const c: Census = { fry: 0, adults: 0, elders: 0, starving: 0, meanEnergy: 0, generation: 0 };
  let n = 0;
  for (const f of world.fish) {
    if (f.deadFor >= 0) continue;
    n++;
    const stage = fishTraits.stage(f);
    if (stage === 'fry') c.fry++;
    else if (stage === 'adult') c.adults++;
    else c.elders++;
    const e = fishTraits.energyFraction(f);
    if (e < 0.2) c.starving++;
    c.meanEnergy += e;
    c.generation += f.generation;
  }
  if (n) { c.meanEnergy /= n; c.generation /= n; }
  return c;
}
