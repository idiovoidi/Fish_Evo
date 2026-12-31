import '@fontsource-variable/schibsted-grotesk';
import './ui/styles.css';
import { App } from './app.ts';
import { Stage } from './scene/stage.ts';

const byId = (id: string) => document.getElementById(id)!;

async function boot() {
  const cover = byId('cover'), label = byId('cover-label'), bar = byId('cover-bar');
  try {
    const canvas = byId('canvas') as HTMLCanvasElement;
    const stage = await Stage.create(canvas, (text, done) => {
      label.textContent = text;
      bar.style.transform = `scaleX(${done})`;
    });
    const app = new App(stage, canvas, byId('hud'));
    // For poking around in the console: fishEvo.world, fishEvo.stage, ...
    Object.assign(window, { fishEvo: app });
    label.textContent = 'Letting the fish in';
    await stage.scene.whenReadyAsync();
    app.start();
    cover.classList.add('gone');
    setTimeout(() => cover.remove(), 1500);
  } catch (error) {
    console.error(error);
    cover.classList.add('failed');
    label.textContent = 'Fish Evo needs WebGL 2, and it could not start. Try another browser, or turn on hardware acceleration.';
  }
}

void boot();
