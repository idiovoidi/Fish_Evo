import { FISH, SHARK } from '../sim/config.ts';
import { fishTraits, sharkTraits, type Crab, type Fish, type Shark } from '../sim/entities.ts';
import { bodyColor, GENES, normalised, SELECTED_GENES } from '../sim/genome.ts';
import { geneMean } from '../sim/history.ts';
import type { World } from '../sim/world.ts';
import { cssColor, duration, h, percent, text } from './dom.ts';

export type Selection =
  | { kind: 'fish'; body: Fish }
  | { kind: 'shark'; body: Shark }
  | { kind: 'crab'; body: Crab };

const STAGE = { fry: 'Fry', adult: 'Adult', elder: 'Elder' };

/** One plain sentence on what a creature is up to. */
export function describe(s: Selection): string {
  if (s.kind === 'crab') return s.body.rest > 0 ? 'resting' : 'looking for scraps';
  if (s.kind === 'shark') {
    return { patrolling: 'patrolling', hunting: 'stalking prey', sprinting: 'chasing', recovering: 'catching its breath', dying: 'dead' }[s.body.mood];
  }
  if (s.body.mood === 'dying') return s.body.cause === 'starved' ? 'starved' : 'died of old age';
  return s.body.mood;
}

const SILHOUETTE = 'M4 32 C16 14 42 8 66 22 C74 26 80 28 84 28 L104 10 C100 24 100 40 104 54 L84 36 C80 36 74 38 66 42 C42 56 16 50 4 32 Z';

/** Right panel: everything about the selected creature. */
export class Inspector {
  readonly element = h('section', { class: 'panel inspector', hidden: true, aria: { label: 'Selected creature' } });
  private refresh: ((world: World) => void) | null = null;
  private readonly actions: { close: () => void; follow: () => void; select: (fish: Fish) => void };
  private readonly followButton: HTMLButtonElement;

  constructor(actions: Inspector['actions']) {
    this.actions = actions;
    this.followButton = h('button', { type: 'button', class: 'button', onclick: () => actions.follow() }, 'Follow');
  }

  setFollowing(on: boolean) {
    this.followButton.setAttribute('aria-pressed', String(on));
    this.followButton.textContent = on ? 'Following' : 'Follow';
  }

  show(selection: Selection | null, world: World) {
    this.element.hidden = !selection;
    this.refresh = null;
    if (!selection) return;
    const parts = selection.kind === 'fish' ? this.fish(selection.body, world)
      : selection.kind === 'shark' ? this.shark(selection.body)
        : this.crab(selection.body);
    this.element.replaceChildren(...parts, h('div', { class: 'actions' }, this.followButton,
      h('button', { type: 'button', class: 'button', onclick: () => this.actions.close() }, 'Close')));
    this.update(world);
  }

  update(world: World) {
    this.refresh?.(world);
  }

  private fish(f: Fish, world: World): HTMLElement[] {
    const color = cssColor(bodyColor(f.genome));
    const portrait = h('div', { class: 'portrait' });
    portrait.innerHTML = `<svg viewBox="0 0 108 64" aria-hidden="true"><path d="${SILHOUETTE}" fill="${color}"/><circle cx="22" cy="28" r="${2 + normalised('sense', f.genome.sense) * 3}" fill="#0a1b22"/></svg>`;
    const state = h('p', { class: 'state' });
    const energy = meter('Energy', FISH.breedAbove, 'Breeds above this mark');
    const age = meter('Age', FISH.elderAt, 'An elder past this mark');
    const offspring = h('dd');

    const genes = SELECTED_GENES.map((name) => {
      const average = h('i', { class: 'average' });
      const row = h('div', { class: 'trait' },
        h('span', { class: 'label' }, GENES[name].label),
        h('span', { class: 'track' }, average, at(h('i', { class: 'dot' }), normalised(name, f.genome[name]))),
        h('span', { class: 'value' }, f.genome[name].toFixed(GENES[name].digits)));
      return { name, average, row };
    });

    const family = h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Offspring'), offspring));
    if (f.parents) {
      const links = f.parents.map((id) => {
        const parent = world.fishById.get(id);
        return parent && parent.deadFor < 0
          ? h('button', { type: 'button', class: 'link', onclick: () => this.actions.select(parent) }, `#${id}`)
          : h('span', { title: 'No longer alive' }, `#${id}`);
      });
      family.append(h('div', {}, h('dt', {}, 'Parents'), h('dd', {}, links[0], ' and ', links[1])));
    }

    this.refresh = (w) => {
      const stage = fishTraits.stage(f);
      text(state, f.deadFor >= 0 ? `Generation ${f.generation}, ${describe({ kind: 'fish', body: f })}` : `${STAGE[stage]}, generation ${f.generation}, ${f.mood}`);
      energy.set(fishTraits.energyFraction(f), percent(fishTraits.energyFraction(f)), fishTraits.energyFraction(f) < 0.2);
      const span = fishTraits.lifespan(f.genome);
      age.set(f.age / span, `${duration(f.age)} of ${duration(span)}`);
      text(offspring, String(f.offspring));
      for (const g of genes) at(g.average, normalised(g.name, geneMean(w, g.name) ?? f.genome[g.name]));
    };
    return [
      h('header', {}, portrait, h('div', {}, h('h2', {}, `Fish #${f.id}`), state)),
      energy.element, age.element,
      h('h3', {}, 'Genes'), ...genes.map((g) => g.row),
      h('p', { class: 'legend' }, h('i', { class: 'tick now' }), 'population average'),
      family
    ];
  }

  private shark(s: Shark): HTMLElement[] {
    const state = h('p', { class: 'state' });
    const energy = meter('Energy', SHARK.hungryBelow, 'Hunts below this mark');
    const age = meter('Age');
    const kills = h('dd'), pups = h('dd');
    this.refresh = () => {
      text(state, `${sharkTraits.isAdult(s) ? 'Adult' : 'Pup'}, ${describe({ kind: 'shark', body: s })}`);
      energy.set(sharkTraits.energyFraction(s), percent(sharkTraits.energyFraction(s)), sharkTraits.energyFraction(s) < 0.2);
      age.set(s.age / SHARK.lifespan, `${duration(s.age)} of ${duration(SHARK.lifespan)}`);
      text(kills, String(s.kills));
      text(pups, String(s.offspring));
    };
    const fact = (label: string, dd: HTMLElement) => h('div', {}, h('dt', {}, label), dd);
    return [
      h('header', {}, h('div', {}, h('h2', {}, `Shark #${s.id}`), state)), energy.element, age.element,
      h('dl', { class: 'facts' }, fact('Fish eaten', kills), fact('Pups', pups),
        fact('Top speed', h('dd', {}, s.speed.toFixed(1))), fact('Size', h('dd', {}, s.size.toFixed(2))))
    ];
  }

  private crab(c: Crab): HTMLElement[] {
    const state = h('p', { class: 'state' });
    this.refresh = () => text(state, `Now ${describe({ kind: 'crab', body: c })}`);
    return [h('header', {}, h('div', {}, h('h2', {}, `Crab #${c.id}`), state)),
      h('p', { class: 'note' }, 'Crabs eat what the fish miss. They don\'t age, breed or evolve.')];
  }
}

function at<T extends HTMLElement>(node: T, fraction: number): T {
  node.style.left = percent(Math.min(1, Math.max(0, fraction)));
  return node;
}

function meter(label: string, mark?: number, markTitle = '') {
  const value = h('span', { class: 'value' }), fill = h('i', { class: 'fill' });
  const bar = h('div', { class: 'bar' }, fill, mark !== undefined && at(h('i', { class: 'mark', title: markTitle }), mark));
  const element = h('div', { class: 'meter' }, h('span', { class: 'label' }, label), value, bar);
  return {
    element,
    set(fraction: number, shown: string, low = false) {
      fill.style.width = percent(Math.min(1, Math.max(0, fraction)));
      bar.classList.toggle('low', low);
      text(value, low ? `${shown}, starving` : shown);
    }
  };
}
