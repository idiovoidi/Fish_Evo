import { FISH, SHARK } from './config.ts';
import type { Genome } from './genome.ts';
import { clamp, lerp } from './math.ts';

/** Shared by everything that moves. All fields are plain data, so entities serialise as-is. */
export interface Body {
  id: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
}

export type DeathCause = 'starved' | 'eaten' | 'old age';
export type FishMood = 'schooling' | 'foraging' | 'fleeing' | 'courting' | 'dying';
export type LifeStage = 'fry' | 'adult' | 'elder';

export interface Fish extends Body {
  genome: Genome;
  energy: number;
  age: number;
  generation: number;
  parents: [number, number] | null;
  offspring: number;
  /** Seconds until it can breed again. */
  cooldown: number;
  /** 0..1 fear. Spreads through a school faster than the shark does. */
  alarm: number;
  mood: FishMood;
  /** Heading it drifts towards when nothing else is going on. */
  heading: number;
  climb: number;
  foodId: number;
  mateId: number;
  /** Seconds since death, or -1 while alive. */
  deadFor: number;
  cause: DeathCause | null;
}

export type SharkMood = 'patrolling' | 'hunting' | 'sprinting' | 'recovering' | 'dying';

export interface Shark extends Body {
  size: number;
  speed: number;
  energy: number;
  age: number;
  generation: number;
  offspring: number;
  kills: number;
  cooldown: number;
  biteTimer: number;
  /** Sprint seconds left before it has to recover. */
  stamina: number;
  mood: SharkMood;
  hungry: boolean;
  heading: number;
  climb: number;
  preyId: number;
  deadFor: number;
}

export interface Crab extends Body {
  scale: number;
  heading: number;
  rest: number;
}

export interface Pellet extends Body {
  /** Seconds since it reached the seabed; 0 while sinking. */
  settled: number;
  energy: number;
}

/** What a genome means for one fish right now. */
export const fishTraits = {
  capacity: (g: Genome) => FISH.capacity * g.size,
  maturity: (g: Genome) => FISH.maturity / Math.sqrt(g.metabolism),
  lifespan: (g: Genome) => FISH.lifespan / Math.sqrt(g.metabolism),
  /** 0.4 at birth to 1 at maturity. */
  growth: (f: Fish) => lerp(0.4, 1, clamp(f.age / fishTraits.maturity(f.genome), 0, 1)),
  scale: (f: Fish) => f.genome.size * fishTraits.growth(f),
  topSpeed: (f: Fish) => f.genome.speed * lerp(0.75, 1, fishTraits.growth(f)),
  acceleration: (f: Fish) => (9 + 9 * f.genome.metabolism) / Math.sqrt(fishTraits.scale(f)),
  energyFraction: (f: Fish) => clamp(f.energy / fishTraits.capacity(f.genome), 0, 1),
  stage: (f: Fish): LifeStage => {
    if (f.age < fishTraits.maturity(f.genome)) return 'fry';
    return f.age > fishTraits.lifespan(f.genome) * FISH.elderAt ? 'elder' : 'adult';
  },
  /** Energy per second at a given swimming speed. */
  burn: (f: Fish, speed: number) => {
    const g = f.genome;
    const scale = fishTraits.scale(f);
    const body = Math.pow(scale, 0.7);
    const base = (FISH.basalCost * body + FISH.senseCost * g.sense * Math.sqrt(scale)) * g.metabolism;
    const swim = FISH.swimCost * speed * speed * body;
    const elder = fishTraits.stage(f) === 'elder' ? FISH.elderCost : 1;
    return (base + swim) * elder;
  }
};

export const sharkTraits = {
  capacity: (s: Shark) => SHARK.capacity * (s.size / 2),
  growth: (s: Shark) => lerp(0.55, 1, clamp(s.age / SHARK.maturity, 0, 1)),
  scale: (s: Shark) => s.size * sharkTraits.growth(s),
  energyFraction: (s: Shark) => clamp(s.energy / sharkTraits.capacity(s), 0, 1),
  isAdult: (s: Shark) => s.age >= SHARK.maturity,
  burn: (s: Shark, speed: number) =>
    (SHARK.basalCost + SHARK.swimCost * speed * speed) * Math.pow(sharkTraits.scale(s) / 2, 0.75)
};
