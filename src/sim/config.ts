/** Simulation step, seconds. Everything advances in steps of exactly this size. */
export const STEP = 1 / 30;

export const FISH = {
  founders: { schools: 7, perSchool: 7 },
  /** Hard ceiling to protect the frame rate; food normally limits numbers far below it. */
  maxCount: 320,
  /** Energy a size-1 fish can store. Scales with size. */
  capacity: 100,
  /** Energy per second for a size-1, metabolism-1 fish just staying alive. */
  basalCost: 0.44,
  /** Multiplied by speed squared. */
  swimCost: 0.0175,
  /** Per unit of sense radius, per second. */
  senseCost: 0.021,
  lifespan: 330,
  maturity: 45,
  /** Fraction of lifespan after which a fish is an elder and burns more. */
  elderAt: 0.75,
  elderCost: 1.25,
  /** Fraction of full energy above which a fish looks for a mate. */
  breedAbove: 0.72,
  /** Fraction of its capacity each parent hands to the brood. */
  broodCost: 0.3,
  breedCooldown: 24,
  mateRadius: 12,
  /** Below this fraction of energy a fish stops schooling to look for food. */
  forageBelow: 0.88
};

export const SHARK = {
  founders: 2,
  maxCount: 12,
  capacity: 100,
  basalCost: 1.05,
  swimCost: 0.006,
  detection: 21,
  biteRange: 1.5,
  biteChance: 0.72,
  /** Seconds between bites. */
  biteCooldown: 1.6,
  sprintSeconds: 3.6,
  recoverSeconds: 5,
  /** Starts hunting below, stops above. */
  hungryBelow: 0.7,
  fullAbove: 0.92,
  /** Energy from a size-1 adult fish. */
  mealEnergy: 36,
  breedAbove: 0.88,
  pupCost: 0.55,
  /** Sharks are territorial: no pups unless there are this many fish per shark. */
  preyPerShark: 18,
  breedCooldown: 120,
  maturity: 100,
  lifespan: 780,
  speed: [7, 14] as [number, number],
  size: [1.4, 3] as [number, number]
};

export const FOOD = {
  /** Pellets per second at midday with abundance 1. */
  perSecond: 4.1,
  energy: 34,
  maxCount: 320,
  /** Share of food that arrives in drifting blooms rather than scattered. */
  bloomShare: 0.75,
  blooms: 3,
  bloomRadius: 8,
  sinkSpeed: [0.5, 1.1] as [number, number],
  /** Seconds a pellet lasts once it reaches the seabed. */
  settledLife: 22
};

export const CRAB = { count: 14, speed: 1.6, sight: 9 };

export const DAY_SECONDS = 300;

export const RESCUE = {
  /** With arrivals on, a new school swims in when fish drop below this. */
  minFish: 6,
  fishDelay: 40,
  /** Prey needed before a wandering shark is drawn to an empty reef. */
  preyForShark: 45,
  sharkDelay: 70
};

/** Conditions the player can change while the world runs. */
export interface Conditions {
  /** Multiplier on food supply. */
  abundance: number;
  /** Multiplier on mutation size. */
  mutation: number;
  /** Newcomers arrive when fish or sharks die out. */
  arrivals: boolean;
  /** Whether the time of day advances. */
  dayFlows: boolean;
}

export const defaultConditions = (): Conditions => ({
  abundance: 1, mutation: 1, arrivals: true, dayFlows: true
});
