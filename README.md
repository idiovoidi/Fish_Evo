# Fish Evo

![A reef with schools of fish, a shark passing behind them, and panels showing population and gene charts](docs/reef.jpg)

A living reef where fish evolve. They inherit genes, look for food, choose mates, school and flee. Sharks hunt them, breed when hunting is good and starve when it isn't. Nobody picks the winners: leave it running and the gene pool shifts to suit the conditions.

Everything is generated in code. There are no asset files, and it runs offline.

## Run it

Needs Node 22.18 or newer and a browser with WebGL 2.

```bash
npm install
npm run dev        # http://localhost:8090
npm run build      # typecheck and bundle into build/
npm test           # simulation tests
npm run simulate   # run the ecosystem in the terminal, for balancing
```

## Controls

| Input | Action |
| --- | --- |
| Drag, scroll, right-drag | Orbit, zoom, pan |
| Hover or click a creature | See what it is doing, or inspect it |
| Click open water | Drop food there |
| `Space` | Pause |
| `1` `2` `3` `4` | 1×, 2×, 4×, 8× speed |
| `F` | Feed what the camera is looking at |
| `H` | Hide the interface |
| `Esc` or right-click | Close the inspector |

**Conditions** changes the food supply and mutation rate, holds the time of day, and sets whether newcomers refill an empty reef. **World** starts a new reef, replays a seed, saves or opens a file, and exports the history as CSV. The seed is in the address bar, so a link reproduces a reef's starting point.

Click a gene in the **Gene pool** to see how its average has moved since the founders.

## How evolution works here

Every gene under selection helps in one way and hurts in another, so there is no best fish, only a best fish for the current conditions.

| Gene | Helps | Costs |
| --- | --- | --- |
| Size | Bigger energy store, harder to swallow | Burns more, easier to spot |
| Speed | Wins races for food, escapes sharks | Swimming cost rises with speed squared |
| Metabolism | Matures, breeds and turns sooner | Burns more, dies younger |
| Senses | Finds food and sharks from further off | Costs energy all the time |
| Sociability | Schools confuse sharks and spread alarm | Schoolmates compete for the same food |
| Vividness | Attracts mates | Attracts sharks |

Hue and pattern cost nothing. Fish prefer partners of a similar hue, so separate colour lines can persist and drift apart. You can see genes on the body: fast fish are slim, sharp-eyed fish have big eyes, and vivid fish have stronger markings and larger fins.

**Try it:** vividness shows the trade-off best. In 20-minute runs with four different seeds, average vividness fell every time sharks were present (from about 0.53 to 0.41). Without sharks it went up in some runs and down in others. To repeat that, compare `npm run simulate` with `npm run simulate -- --no-sharks`.

## Code map

```
src/
  sim/        the ecosystem. No rendering, no DOM, no unseeded randomness
    config.ts     every balance number
    genome.ts     genes, inheritance, mutation, body colour
    entities.ts   data types, and what a genome means for a fish
    world.ts      World: holds everything, advances with step()
    systems/      food, fish, sharks, crabs, arrivals
    snapshot.ts   save and restore
  scene/      Babylon.js. Reads the world and never changes it
    underwater.ts the lighting model shared by every material
    swimmer.ts    fish and shark shader, instanced drawing
    ...           seabed, reef, flora, water, camera, creatures
  ui/         HUD, charts, inspector, pointer handling
  app.ts      connects the three and runs the main loop
scripts/simulate.ts
tests/
```

Some things that help when changing it:

- **The simulation is deterministic.** It moves in fixed 1/30 s steps and takes all randomness from one seeded source. The same seed always plays out the same way, and a restored save continues exactly as the original would have. Use `world.rng` in `sim/`, never `Math.random()`.
- **Balance lives in `src/sim/config.ts`.** After changing it, run `npm run simulate`, then `npm test`, which checks that a default reef still sustains itself.
- **The seabed is a function**, `terrainHeight(x, z)`, shared by the mesh and the simulation. `kelpDensity(x, z)` works the same way: it places the kelp and also hides fish from sharks.
- **The console has `fishEvo`**, for example `fishEvo.world.fish`.
