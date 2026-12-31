import type { App } from '../app.ts';
import { h, text } from './dom.ts';

export const SPEEDS = [1, 2, 4, 8];

const clock = (hour: number) => {
  const m = Math.floor(hour * 60);
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Bottom bar plus its two menus. */
export class Controls {
  readonly element: HTMLElement;
  private readonly app: App;
  private readonly pause: HTMLButtonElement;
  private readonly speeds: HTMLButtonElement[];
  private readonly time: HTMLInputElement;
  private readonly timeLabel = h('span', { class: 'clock' });
  private readonly seed = h('span', { class: 'value' });
  private readonly menus: { button: HTMLButtonElement; menu: HTMLElement }[] = [];
  /** Re-reads settings after a new world is loaded. */
  private readonly syncs: (() => void)[] = [];

  constructor(app: App) {
    this.app = app;
    this.pause = this.button('Pause', () => app.togglePause(), 'Space');
    this.pause.classList.add('pause');
    this.speeds = SPEEDS.map((s, i) => this.button(`${s}×`, () => app.setSpeed(s), `Key ${i + 1}`));
    this.time = h('input', { type: 'range', min: '0', max: '24', step: '0.05', aria: { label: 'Time of day' } });
    this.time.oninput = () => app.setHour(Number(this.time.value));

    const conditions = this.menu('Conditions',
      this.slider('Food', 0.2, 2.5, () => app.world.conditions.abundance, (v) => { app.world.conditions.abundance = v; }),
      this.slider('Mutation', 0, 4, () => app.world.conditions.mutation, (v) => { app.world.conditions.mutation = v; }),
      this.toggle('Day and night pass', () => app.world.conditions.dayFlows, (on) => { app.world.conditions.dayFlows = on; }),
      this.toggle('Newcomers refill an empty reef', () => app.world.conditions.arrivals, (on) => { app.world.conditions.arrivals = on; }));

    const world = this.menu('World',
      h('p', { class: 'row' }, 'Seed', this.seed),
      this.item('New world', () => app.newWorld()),
      this.item('Replay this seed', () => app.newWorld(app.world.seed)),
      this.item('Save to file', () => app.saveFile()),
      this.item('Open a save', () => app.openFile()),
      this.item('Export history (CSV)', () => app.exportHistory()),
      h('hr'),
      this.item('Reset the view', () => app.stage.rig.home()),
      this.item('Take a picture', () => app.picture()),
      this.item('Hide interface (H)', () => app.toggleInterface()),
      this.toggle('Camera drifts when idle', () => app.stage.rig.drift, (on) => { app.stage.rig.drift = on; }),
      this.toggle('Rays, bubbles and glow', () => app.stage.effects, (on) => app.stage.setEffects(on)));

    this.element = h('div', { class: 'controls', aria: { label: 'Controls' } },
      h('div', { class: 'group' }, this.pause, h('div', { class: 'segments' }, ...this.speeds)),
      h('div', { class: 'group time' }, this.timeLabel, this.time),
      h('div', { class: 'group' },
        this.button('Feed', () => app.feed(), 'Drop food in view (F), or click open water'),
        this.button('Add school', () => app.addSchool(), 'Add seven fish of one colour'),
        this.button('Add shark', () => app.addShark(), 'Add an adult shark')),
      h('div', { class: 'group' }, conditions, world));

    document.addEventListener('pointerdown', (e) => {
      if (!(e.target as HTMLElement).closest('.menu-anchor')) this.closeMenus();
    });
    this.sync();
  }

  private button(label: string, onclick: () => void, title = '') {
    return h('button', { type: 'button', class: 'button', title, onclick }, label);
  }

  private item(label: string, onclick: () => void) {
    return h('button', { type: 'button', class: 'item', onclick: () => { this.closeMenus(); onclick(); } }, label);
  }

  private toggle(label: string, get: () => boolean, set: (on: boolean) => void) {
    const input = h('input', { type: 'checkbox' });
    input.onchange = () => set(input.checked);
    this.syncs.push(() => { input.checked = get(); });
    return h('label', { class: 'row' }, label, input);
  }

  private slider(label: string, min: number, max: number, get: () => number, set: (v: number) => void) {
    const input = h('input', { type: 'range', min: String(min), max: String(max), step: '0.1' });
    const value = h('span', { class: 'value' });
    const show = () => text(value, `${Number(input.value).toFixed(1)}×`);
    input.oninput = () => { set(Number(input.value)); show(); };
    this.syncs.push(() => { input.value = String(get()); show(); });
    return h('label', { class: 'row slider' }, h('span', {}, label), value, input);
  }

  private menu(label: string, ...content: HTMLElement[]) {
    const menu = h('div', { class: 'panel menu', hidden: true }, ...content);
    const button = this.button(label, () => {
      const open = menu.hidden;
      this.closeMenus();
      menu.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open) this.sync();
    });
    button.setAttribute('aria-expanded', 'false');
    this.menus.push({ button, menu });
    return h('div', { class: 'menu-anchor' }, button, menu);
  }

  /** Returns whether anything was open. */
  closeMenus(): boolean {
    let any = false;
    for (const m of this.menus) {
      any ||= !m.menu.hidden;
      m.menu.hidden = true;
      m.button.setAttribute('aria-expanded', 'false');
    }
    return any;
  }

  sync() {
    for (const s of this.syncs) s();
    text(this.seed, String(this.app.world.seed));
    text(this.pause, this.app.paused ? 'Play' : 'Pause');
    this.speeds.forEach((b, i) => b.setAttribute('aria-pressed', String(SPEEDS[i] === this.app.speed)));
  }

  update() {
    const { hour } = this.app.world;
    text(this.timeLabel, clock(hour));
    if (!this.time.matches(':active')) this.time.value = String(hour);
  }
}
