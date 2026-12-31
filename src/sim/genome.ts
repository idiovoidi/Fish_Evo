import { clamp, lerp, wrap01 } from './math.ts';
import type { Rng } from './rng.ts';

/**
 * Every gene pulls in two directions, so no value is simply "best":
 *
 *  size         more reserves and safer from bites   | costs more to run, easier to spot
 *  speed        wins food races and escapes sharks   | swimming cost rises with speed squared
 *  metabolism   grows up, breeds and turns faster    | burns energy and dies younger
 *  sense        finds food and sharks from further   | brains and eyes cost energy
 *  sociability  schools confuse sharks, share alarms | schoolmates compete for the same food
 *  vividness    attracts mates                       | sharks see it from further away
 *
 * hue and pattern carry no cost. Fish prefer mates of a similar hue, so
 * separate colour lines can form and drift apart.
 */
export interface Genome {
  size: number;
  speed: number;
  metabolism: number;
  sense: number;
  sociability: number;
  vividness: number;
  hue: number;
  pattern: number;
}

export type GeneName = keyof Genome;

export interface GeneSpec {
  label: string;
  min: number;
  max: number;
  /** Range the founding fish are drawn from. */
  founders: [number, number];
  /** Wraps around instead of clamping (hue). */
  circular?: boolean;
  digits: number;
}

export const GENES: Record<GeneName, GeneSpec> = {
  size: { label: 'Size', min: 0.5, max: 2, founders: [0.8, 1.25], digits: 2 },
  speed: { label: 'Speed', min: 3, max: 12, founders: [5, 8], digits: 1 },
  metabolism: { label: 'Metabolism', min: 0.5, max: 1.8, founders: [0.85, 1.2], digits: 2 },
  sense: { label: 'Senses', min: 3, max: 18, founders: [7, 11], digits: 1 },
  sociability: { label: 'Sociability', min: 0, max: 1, founders: [0.3, 0.8], digits: 2 },
  vividness: { label: 'Vividness', min: 0, max: 1, founders: [0.3, 0.75], digits: 2 },
  hue: { label: 'Hue', min: 0, max: 1, founders: [0, 1], circular: true, digits: 2 },
  pattern: { label: 'Pattern', min: 0, max: 1, founders: [0, 1], digits: 2 }
};

export const GENE_NAMES = Object.keys(GENES) as GeneName[];
/** Genes under selection, in display order. */
export const SELECTED_GENES: GeneName[] = ['size', 'speed', 'metabolism', 'sense', 'sociability', 'vividness'];

/** Per-gene mutation spread, as a fraction of the gene's full range. */
const MUTATION_SIGMA = 0.022;
const LEAP_CHANCE = 0.04;
const LEAP_SCALE = 4;

function settle(name: GeneName, value: number): number {
  const g = GENES[name];
  return g.circular ? wrap01(value) : clamp(value, g.min, g.max);
}

export function founderGenome(rng: Rng, hue?: number): Genome {
  const genome = {} as Genome;
  for (const name of GENE_NAMES) genome[name] = rng.range(...GENES[name].founders);
  // A school shares a hue, give or take.
  if (hue !== undefined) genome.hue = wrap01(hue + rng.gaussian() * 0.025);
  return genome;
}

/**
 * Mostly particulate: each gene usually comes whole from one parent, which
 * keeps variation in the population for selection to act on.
 */
export function inherit(a: Genome, b: Genome, rng: Rng, mutationScale = 1): Genome {
  const child = {} as Genome;
  for (const name of GENE_NAMES) {
    const g = GENES[name];
    const roll = rng.next();
    let value = roll < 0.4 ? a[name] : roll < 0.8 ? b[name] : blend(name, a[name], b[name], rng.next());
    const leap = rng.chance(LEAP_CHANCE) ? LEAP_SCALE : 1;
    value += rng.gaussian() * MUTATION_SIGMA * leap * mutationScale * (g.max - g.min);
    child[name] = settle(name, value);
  }
  return child;
}

function blend(name: GeneName, a: number, b: number, t: number): number {
  if (!GENES[name].circular) return lerp(a, b, t);
  let d = b - a;
  if (d > 0.5) d -= 1;
  if (d < -0.5) d += 1;
  return a + d * t;
}

/** Gene value as 0..1 across its full range. */
export function normalised(name: GeneName, value: number): number {
  const g = GENES[name];
  return (value - g.min) / (g.max - g.min);
}

/** Display colour, 0..1 RGB: vividness sets how saturated and bright the hue is. */
export function bodyColor(genome: Pick<Genome, 'hue' | 'vividness'>): [number, number, number] {
  const s = lerp(0.16, 0.9, genome.vividness);
  const v = lerp(0.5, 1, genome.vividness);
  const channel = (n: number) => {
    const k = (n + genome.hue * 6) % 6;
    return v - v * s * clamp(Math.min(k, 4 - k), 0, 1);
  };
  return [channel(5), channel(3), channel(1)];
}
