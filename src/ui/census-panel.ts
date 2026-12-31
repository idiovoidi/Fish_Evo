import { GENES, normalised, SELECTED_GENES, type GeneName } from '../sim/genome.ts';
import { census, geneMean } from '../sim/history.ts';
import type { World } from '../sim/world.ts';
import { drawLine, drawSpread, FISH_COLOR, SHARK_COLOR } from './charts.ts';
import { duration, h, text } from './dom.ts';

const TRADEOFFS: Partial<Record<GeneName, string>> = {
  size: 'Big fish store more energy and are harder to swallow, but cost more to run and are easier to spot.',
  speed: 'Fast fish win races for food and outrun sharks, but swimming hard burns far more energy.',
  metabolism: 'A fast metabolism means growing up, turning and breeding sooner, and also starving and dying sooner.',
  sense: 'Sharp senses find food and sharks from further away. Eyes and brains use energy.',
  sociability: 'Schooling fish confuse sharks and warn each other, but compete for the same food.',
  vividness: 'Bright fish attract mates. They also attract sharks.'
};

/** Left panel: how many there are, what kills them, and how their genes are shifting. */
export class CensusPanel {
  readonly element: HTMLElement;
  private readonly fishCount = h('strong');
  private readonly sharkCount = h('strong');
  private readonly fishChart = h('canvas', { class: 'chart', height: 46 });
  private readonly sharkChart = h('canvas', { class: 'chart short', height: 26 });
  private readonly span = h('span');
  private readonly facts = { stages: h('dd'), generation: h('dd'), births: h('dd'), starved: h('dd'), eaten: h('dd'), old: h('dd') };
  private readonly genes: { name: GeneName; value: HTMLElement; canvas: HTMLCanvasElement; row: HTMLElement }[] = [];
  private readonly history = h('canvas', { class: 'chart' });
  private readonly historyNote = h('p', { class: 'note' });
  private open: GeneName | null = null;
  /** 0..1 across the population charts while the pointer is over them. */
  private hover: number | null = null;
  private world: World | null = null;

  constructor() {
    const charts = h('div', { class: 'charts' },
      h('div', { class: 'count' }, h('i', { class: 'key fish' }), h('span', {}, 'Fish'), this.fishCount), this.fishChart,
      h('div', { class: 'count' }, h('i', { class: 'key shark' }), h('span', {}, 'Sharks'), this.sharkCount), this.sharkChart,
      h('div', { class: 'axis' }, h('span', {}, 'Start'), this.span));
    charts.addEventListener('pointermove', (e) => {
      const box = this.fishChart.getBoundingClientRect();
      this.hover = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
      if (this.world) this.update(this.world);
    });
    charts.addEventListener('pointerleave', () => { this.hover = null; });

    const fact = (label: string, dd: HTMLElement) => h('div', {}, h('dt', {}, label), dd);
    const f = this.facts;
    const geneList = h('div', { class: 'genes' });
    for (const name of SELECTED_GENES) {
      const value = h('span', { class: 'value' });
      const canvas = h('canvas', { class: 'spread' });
      const row = h('button', { type: 'button', class: 'gene', title: TRADEOFFS[name] ?? '', aria: { expanded: 'false' } },
        h('span', { class: 'label' }, GENES[name].label), canvas, value);
      row.onclick = () => this.toggle(name);
      geneList.append(row);
      this.genes.push({ name, value, canvas, row });
    }

    this.element = h('section', { class: 'panel census', aria: { label: 'Population and genes' } },
      charts,
      h('dl', { class: 'facts' },
        fact('Fry, adult, elder', f.stages), fact('Average generation', f.generation), fact('Born', f.births),
        fact('Starved', f.starved), fact('Eaten', f.eaten), fact('Old age', f.old)),
      h('h2', {}, 'Gene pool'),
      geneList,
      h('p', { class: 'legend' }, h('i', { class: 'tick now' }), 'average now', h('i', { class: 'tick then' }), 'founders'));
  }

  private toggle(name: GeneName) {
    this.open = this.open === name ? null : name;
    this.history.remove();
    this.historyNote.remove();
    for (const g of this.genes) {
      const on = g.name === this.open;
      g.row.setAttribute('aria-expanded', String(on));
      if (on) {
        this.historyNote.textContent = TRADEOFFS[name] ?? '';
        g.row.after(this.history, this.historyNote);
      }
    }
    if (this.world) this.update(this.world);
  }

  update(world: World) {
    this.world = world;
    const { samples } = world.history;
    const cursor = this.hover === null ? null : Math.round(this.hover * (samples.length - 1));
    const at = cursor === null ? null : samples[cursor];
    text(this.fishCount, String(at ? at.fish : world.livingFish));
    text(this.sharkCount, String(at ? at.sharks : world.livingSharks));
    text(this.span, at ? `at ${duration(at.time)}` : duration(world.time));
    drawLine(this.fishChart, samples.map((s) => s.fish), { color: FISH_COLOR, cursor });
    drawLine(this.sharkChart, samples.map((s) => s.sharks), { color: SHARK_COLOR, cursor });

    const c = census(world);
    text(this.facts.stages, `${c.fry}, ${c.adults}, ${c.elders}`);
    text(this.facts.generation, c.generation.toFixed(1));
    text(this.facts.births, String(world.births));
    text(this.facts.starved, String(world.deaths.starved));
    text(this.facts.eaten, String(world.deaths.eaten));
    text(this.facts.old, String(world.deaths['old age']));

    const living = world.fish.filter((f) => f.deadFor < 0);
    for (const g of this.genes) {
      drawSpread(g.canvas, living.map((f) => normalised(g.name, f.genome[g.name])), normalised(g.name, world.founderMeans[g.name] ?? 0));
      const mean = geneMean(world, g.name);
      text(g.value, mean === null ? 'none' : mean.toFixed(GENES[g.name].digits));
    }
    if (this.open) {
      const name = this.open;
      const values = samples.map((s) => s.genes[name]);
      const founders = world.founderMeans[name] ?? 0;
      // Zoom to the data so slow drifts show, but not so far that noise looks like a trend.
      const lo = Math.min(founders, ...values), hi = Math.max(founders, ...values);
      const span = Math.max((hi - lo) * 1.25, (GENES[name].max - GENES[name].min) * 0.2);
      const middle = (lo + hi) / 2;
      drawLine(this.history, values, { color: FISH_COLOR, range: [middle - span / 2, middle + span / 2], reference: founders });
    }
  }
}
