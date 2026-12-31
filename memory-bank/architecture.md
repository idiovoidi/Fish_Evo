# Architecture

Last updated for version 3.0. See the README for controls and how evolution works.

## Layers

| Layer | Folder | Knows about |
| --- | --- | --- |
| Simulation | `src/sim` | Nothing else. No Babylon, no DOM, runs in Node |
| Scene | `src/scene` | Reads the simulation, draws it with Babylon.js |
| Interface | `src/ui` | Reads the simulation, calls actions on `App` |
| App | `src/app.ts` | Owns the current `World`, connects the layers, runs the loop |

Dependencies point one way: `ui` and `scene` may import from `sim`, never the reverse.

## Simulation

ECSY was removed in 3.0. It gave no type checking, and four kinds of entity did not need a component registry. Entities are now plain typed objects and systems are plain functions.

`World.step()` advances exactly 1/30 s, in this order:

1. Time of day
2. `foodSystem`: spawn, sink and expire pellets
3. `fishSystem`: energy, age, fear, schooling, foraging, courtship, breeding
4. `sharkSystem`: hunting, biting, pups, starvation
5. `crabSystem`: eat settled food
6. `arrivalSystem`: newcomers when a species has died out
7. History sample, once a second

Rules:

- All randomness comes from `world.rng`.
- All state is plain data on `World`, so `snapshot.ts` can save it. New state must be added there too.
- Neighbour searches go through `Grid`, which is rebuilt after its list changes.
- `world.onEvent` reports births, kills and so on to the view. Nothing in the simulation may depend on it.

## Data

- `Fish { id, position, velocity, genome, energy, age, generation, parents, offspring, cooldown, alarm, mood, heading, climb, foodId, mateId, deadFor, cause }`
- `Shark { id, position, velocity, size, speed, energy, age, generation, offspring, kills, cooldown, biteTimer, stamina, mood, hungry, heading, climb, preyId, deadFor }`
- `Crab { id, position, velocity, scale, heading, rest }`
- `Pellet { id, position, velocity, settled, energy }`
- `Genome { size, speed, metabolism, sense, sociability, vividness, hue, pattern }`

Energy is the only vital stat: it covers both hunger and health. Entities refer to each other by id, never by reference.

## Scene

- `underwater.ts` holds the one lighting model (sun, caustics, absorption, haze). Every material uses it, so new objects match automatically.
- `scenery.ts` is the material for everything fixed or simple. `swimmer.ts` is for fish and sharks.
- Moving things are drawn in one call per kind with thin instances, rewritten each frame.
- The scene keeps its own smoothed poses in `creatures.ts`, separate from the simulation.

## Saves

JSON with a `version` field. Files with another version or damaged data are refused with a readable message.
