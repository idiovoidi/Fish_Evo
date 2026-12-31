import { FISH, SHARK, STEP } from './sim/config.ts';
import { SELECTED_GENES } from './sim/genome.ts';
import type { Vec3 } from './sim/math.ts';
import { restore, save } from './sim/snapshot.ts';
import { World, type WorldEvent } from './sim/world.ts';
import type { Stage } from './scene/stage.ts';
import { SPEEDS } from './ui/controls.ts';
import { download, h } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import { radiusOf } from './ui/pointer.ts';
import type { Selection } from './ui/inspector.ts';

/** Frames longer than this (tab in the background) are cut short rather than caught up on. */
const MAX_FRAME = 0.1;
/** Time allowed for simulation per frame, so fast-forward slows down instead of freezing. */
const STEP_BUDGET_MS = 14;

const randomSeed = () => Math.floor(Math.random() * 1_000_000);

/** Connects the world, the stage and the interface, and runs the main loop. */
export class App {
  world: World;
  readonly stage: Stage;
  readonly hud: Hud;
  paused = false;
  speed = 1;
  selection: Selection | null = null;
  private following = false;
  private readonly canvas: HTMLCanvasElement;
  /** Simulated seconds owed since the last step; always less than one STEP. */
  private owed = 0;
  private last = performance.now();

  constructor(stage: Stage, canvas: HTMLCanvasElement, root: HTMLElement) {
    this.stage = stage;
    this.canvas = canvas;
    const wanted = Number(new URLSearchParams(location.search).get('seed') || NaN);
    this.world = this.adopt(new World(Number.isFinite(wanted) ? wanted : randomSeed()));
    this.hud = new Hud(this, root, canvas);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) stage.rig.drift = false;
    window.addEventListener('keydown', (e) => this.key(e));
  }

  start() {
    this.last = performance.now();
    this.stage.engine.runRenderLoop(() => this.frame(performance.now()));
  }

  private frame(now: number) {
    const dt = Math.min(MAX_FRAME, (now - this.last) / 1000);
    this.last = now;
    let simulated = 0;
    if (!this.paused) {
      simulated = dt * this.speed;
      this.owed += simulated;
      const deadline = performance.now() + STEP_BUDGET_MS;
      while (this.owed >= STEP) {
        this.world.step();
        this.owed -= STEP;
        if (performance.now() > deadline) this.owed %= STEP;
      }
    }
    this.checkSelection();
    this.stage.render(this.world, this.owed, dt, simulated);
    this.hud.update(now);
  }

  private key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const target = e.target as HTMLElement;
    // Space should still press a focused button, and arrows should move a slider.
    if (e.key === ' ' && target.closest('button, input')) return;
    const speed = SPEEDS[Number(e.key) - 1];
    if (speed) this.setSpeed(speed);
    else if (e.key === ' ') { e.preventDefault(); this.togglePause(); }
    else if (e.key.toLowerCase() === 'f') this.feed();
    else if (e.key.toLowerCase() === 'h') this.toggleInterface();
    else if (e.key === 'Escape' && !this.hud.controls.closeMenus()) this.select(null);
  }

  // ---- Time ---------------------------------------------------------------------

  togglePause() {
    this.paused = !this.paused;
    this.hud.controls.sync();
  }

  setSpeed(speed: number) {
    this.speed = speed;
    this.paused = false;
    this.hud.controls.sync();
  }

  setHour(hour: number) {
    this.world.hour = hour % 24;
  }

  // ---- Touching the world ---------------------------------------------------------

  feed() {
    const t = this.stage.rig.camera.target;
    this.feedAt({ x: t.x, y: Math.min(t.y + 5, 28), z: t.z });
  }

  feedAt(p: Vec3) {
    this.world.dropFood(p.x, p.y, p.z);
  }

  addSchool() {
    if (this.world.fish.length + FISH.founders.perSchool > FISH.maxCount) return this.hud.say('The reef is full of fish');
    this.world.addSchool(FISH.founders.perSchool);
    this.hud.say('A new school swims in');
  }

  addShark() {
    if (this.world.sharks.length >= SHARK.maxCount) return this.hud.say('There are enough sharks');
    this.world.addShark();
    this.hud.say('A shark swims in');
  }

  // ---- Selection ------------------------------------------------------------------

  select(selection: Selection | null) {
    this.selection = selection;
    this.setFollowing(this.following && selection !== null);
    this.hud.inspector.show(selection, this.world);
  }

  toggleFollow() {
    this.setFollowing(!this.following);
  }

  private setFollowing(on: boolean) {
    this.following = on;
    const s = this.selection;
    this.stage.rig.follow(on && s ? () => s.body : null, s ? 5 + radiusOf(s) * 5 : undefined);
    this.hud.inspector.setFollowing(on);
  }

  /** Lets go of a creature once its body is gone. */
  private checkSelection() {
    const s = this.selection;
    if (!s || s.kind === 'crab') return;
    if (s.kind === 'fish' && this.world.fishById.get(s.body.id) !== s.body) {
      if (s.body.cause === 'eaten') this.hud.say(`Fish #${s.body.id} was eaten`);
      this.select(null);
    } else if (s.kind === 'shark' && !this.world.sharks.includes(s.body)) this.select(null);
  }

  // ---- Worlds ---------------------------------------------------------------------

  private adopt(world: World): World {
    world.onEvent = (e) => this.onEvent(e);
    const url = new URL(location.href);
    url.searchParams.set('seed', String(world.seed));
    history.replaceState(null, '', url);
    return world;
  }

  private replace(world: World) {
    this.select(null);
    this.world = this.adopt(world);
    this.owed = 0;
    this.stage.creatures.reset();
    this.hud.controls.sync();
  }

  newWorld(seed = randomSeed()) {
    // Settings are the player's, so they carry over.
    const { conditions } = this.world;
    this.replace(new World(seed));
    Object.assign(this.world.conditions, conditions);
    this.hud.controls.sync();
    this.hud.say(`World ${seed}`);
  }

  saveFile() {
    download(`fish-evo-${this.world.seed}-${Math.round(this.world.time)}s.json`,
      new Blob([JSON.stringify(save(this.world))], { type: 'application/json' }));
  }

  openFile() {
    const input = h('input', { type: 'file', accept: '.json,application/json' });
    input.onchange = () => { if (input.files?.[0]) void this.load(input.files[0]); };
    input.click();
  }

  async load(file: File) {
    try {
      let data: unknown;
      try { data = JSON.parse(await file.text()); } catch { throw new Error('That is not a Fish Evo save file.'); }
      this.replace(restore(data));
      this.hud.say('Save opened');
    } catch (error) {
      this.hud.say(error instanceof Error ? error.message : 'That file could not be opened.');
    }
  }

  exportHistory() {
    const rows = this.world.history.samples.map((s) =>
      [s.time.toFixed(0), s.fish, s.sharks, ...SELECTED_GENES.map((g) => s.genes[g].toFixed(4))].join(','));
    const csv = [['seconds', 'fish', 'sharks', ...SELECTED_GENES.map((g) => `mean_${g}`)].join(','), ...rows].join('\n');
    download(`fish-evo-${this.world.seed}.csv`, new Blob([csv], { type: 'text/csv' }));
  }

  picture() {
    this.canvas.toBlob((blob) => { if (blob) download(`fish-evo-${Date.now()}.png`, blob); });
  }

  toggleInterface() {
    this.hud.toggle();
  }

  private onEvent(e: WorldEvent) {
    this.stage.creatures.onEvent(e);
    if (e.type === 'pup') this.hud.say('A shark pup is born');
    else if (e.type === 'shark-arrive') this.hud.say('A shark has found the reef');
    else if (e.type === 'fish-arrive') this.hud.say('A new school has found the empty reef');
    else if (e.type === 'shark-death') this.hud.say('A shark has died');
  }
}
