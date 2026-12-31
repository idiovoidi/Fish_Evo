import type { App } from '../app.ts';
import { CensusPanel } from './census-panel.ts';
import { Controls } from './controls.ts';
import { h, text } from './dom.ts';
import { Inspector } from './inspector.ts';
import { Pointer } from './pointer.ts';

/** Puts the interface together and decides how often each part refreshes. */
export class Hud {
  readonly inspector: Inspector;
  readonly controls: Controls;
  private readonly root: HTMLElement;
  private readonly census = new CensusPanel();
  private readonly pointer: Pointer;
  private readonly notice = h('p', { class: 'notice', role: 'status' });
  private readonly app: App;
  private readonly canvas: HTMLCanvasElement;
  private noticeTimer = 0;
  private due = 0;

  constructor(app: App, root: HTMLElement, canvas: HTMLCanvasElement) {
    this.app = app;
    this.root = root;
    this.canvas = canvas;
    this.inspector = new Inspector({
      close: () => app.select(null),
      follow: () => app.toggleFollow(),
      select: (body) => app.select({ kind: 'fish', body })
    });
    this.controls = new Controls(app);
    this.pointer = new Pointer(app, canvas);
    root.append(
      this.pointer.ring, this.pointer.tooltip,
      h('h1', {}, 'Fish Evo'), this.census.element, this.inspector.element, this.notice, this.controls.element
    );
  }

  say(message: string) {
    text(this.notice, message);
    this.notice.classList.add('visible');
    clearTimeout(this.noticeTimer);
    this.noticeTimer = window.setTimeout(() => this.notice.classList.remove('visible'), 3200);
  }

  toggle() {
    this.root.classList.toggle('quiet');
  }

  update(now: number) {
    if (this.root.classList.contains('quiet')) return;
    this.pointer.update(now, this.canvas);
    if (now < this.due) return;
    this.due = now + 200;
    this.controls.update();
    this.census.update(this.app.world);
    this.inspector.update(this.app.world);
  }
}
