import type { App } from '../app.ts';
import { FISH_LENGTH, FISH_SCALE, SHARK_SCALE } from '../scene/creatures.ts';
import { fishTraits, sharkTraits } from '../sim/entities.ts';
import type { Vec3 } from '../sim/math.ts';
import { h, percent, text } from './dom.ts';
import { describe, type Selection } from './inspector.ts';

const CLICK_SLOP = 6;

/** World-space radius a creature occupies on screen. */
export function radiusOf(s: Selection): number {
  if (s.kind === 'fish') return fishTraits.scale(s.body) * FISH_SCALE * FISH_LENGTH * 1.25;
  return s.kind === 'shark' ? sharkTraits.scale(s.body) * SHARK_SCALE * 1.9 : s.body.scale * 0.8;
}

/** Hover labels, click to inspect, click on water to feed, and the ring around the selection. */
export class Pointer {
  readonly tooltip = h('div', { class: 'tooltip', hidden: true });
  readonly ring = h('div', { class: 'ring', hidden: true });
  private readonly app: App;
  private readonly mouse = { x: 0, y: 0, over: false, held: false };
  private hoverDue = 0;

  constructor(app: App, canvas: HTMLCanvasElement) {
    this.app = app;
    let from = { x: 0, y: 0 };
    canvas.addEventListener('pointerdown', (e) => { from = { x: e.offsetX, y: e.offsetY }; this.mouse.held = true; });
    window.addEventListener('pointerup', () => { this.mouse.held = false; });
    canvas.addEventListener('pointerup', (e) => {
      if (Math.hypot(e.offsetX - from.x, e.offsetY - from.y) > CLICK_SLOP) return;
      if (e.button === 2) return app.select(null);
      if (e.button !== 0) return;
      const hit = this.pick(e.offsetX, e.offsetY, e.pointerType === 'touch' ? 26 : 12);
      if (hit) app.select(hit);
      else if (app.selection) app.select(null);
      else app.feedAt(app.stage.rig.pointAt(e.offsetX, e.offsetY));
    });
    canvas.addEventListener('pointermove', (e) => {
      Object.assign(this.mouse, { x: e.offsetX, y: e.offsetY, over: e.pointerType === 'mouse' });
    });
    canvas.addEventListener('pointerleave', () => { this.mouse.over = false; });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /** The creature under a point, forgiving by `slack` pixels. Nearer ones win ties. */
  pick(x: number, y: number, slack: number): Selection | null {
    let best: Selection | null = null, bestScore = Infinity;
    const consider = (s: Selection) => {
      const p = this.app.stage.rig.project(s.body as Vec3);
      if (!p || p.distance > 90) return;
      const reach = Math.max(slack, radiusOf(s) * p.scale * 0.75);
      const d = Math.hypot(p.x - x, p.y - y);
      const score = d + p.distance * 0.3;
      if (d < reach && score < bestScore) { best = s; bestScore = score; }
    };
    const { world } = this.app;
    for (const body of world.fish) if (Number.isFinite(body.deadFor)) consider({ kind: 'fish', body });
    for (const body of world.sharks) consider({ kind: 'shark', body });
    for (const body of world.crabs) consider({ kind: 'crab', body });
    return best;
  }

  update(now: number, canvas: HTMLCanvasElement) {
    this.track();
    if (now < this.hoverDue) return;
    this.hoverDue = now + 70;
    const hit = this.mouse.over && !this.mouse.held ? this.pick(this.mouse.x, this.mouse.y, 8) : null;
    canvas.style.cursor = hit ? 'pointer' : 'default';
    this.tooltip.hidden = !hit;
    if (!hit) return;
    const name = { fish: 'Fish', shark: 'Shark', crab: 'Crab' }[hit.kind];
    const energy = hit.kind === 'fish' ? `, ${percent(fishTraits.energyFraction(hit.body))} energy`
      : hit.kind === 'shark' ? `, ${percent(sharkTraits.energyFraction(hit.body))} energy` : '';
    text(this.tooltip, `${name}, ${describe(hit)}${energy}`);
    const left = Math.min(this.mouse.x + 14, canvas.clientWidth - this.tooltip.offsetWidth - 8);
    this.tooltip.style.transform = `translate(${left}px, ${this.mouse.y + 16}px)`;
  }

  private track() {
    const s = this.app.selection;
    const p = s && this.app.stage.rig.project(s.body);
    this.ring.hidden = !p;
    if (!s || !p) return;
    const size = Math.max(28, Math.min(420, radiusOf(s) * p.scale * 2.5));
    this.ring.style.width = this.ring.style.height = `${size}px`;
    this.ring.style.transform = `translate(${p.x - size / 2}px, ${p.y - size / 2}px)`;
  }
}
