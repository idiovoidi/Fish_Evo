import { Color3, Vector3 } from '@babylonjs/core/Maths/math';
import { lerp, smoothstep, TAU } from '../sim/math.ts';

type RGB = [number, number, number];

/** Linear-light colours of the water at three view angles, plus the light in it. */
interface Palette { horizon: RGB; deep: RGB; up: RGB; sun: RGB; ambient: RGB }

const DAY: Palette = {
  horizon: [0.018, 0.2, 0.3], deep: [0.004, 0.05, 0.105], up: [0.09, 0.5, 0.58],
  sun: [2.9, 2.45, 1.95], ambient: [0.4, 0.5, 0.55]
};
const DUSK: Palette = {
  horizon: [0.13, 0.1, 0.21], deep: [0.018, 0.022, 0.075], up: [0.6, 0.25, 0.24],
  sun: [2.1, 1.05, 0.62], ambient: [0.36, 0.28, 0.42]
};
const NIGHT: Palette = {
  horizon: [0.008, 0.036, 0.08], deep: [0.002, 0.01, 0.03], up: [0.03, 0.095, 0.18],
  sun: [0.5, 0.72, 1.05], ambient: [0.085, 0.15, 0.24]
};

/** Turns the time of day into the light every shader shares. */
export class Atmosphere {
  readonly sunDirection = new Vector3(0, 1, 0);
  readonly horizon = new Color3();
  readonly deep = new Color3();
  readonly up = new Color3();
  readonly sun = new Color3();
  readonly ambient = new Color3();
  daylight = 1;

  update(hour: number, daylight: number) {
    this.daylight = daylight;
    const angle = ((hour - 6) / 24) * TAU;
    const elevation = Math.sin(angle);
    const dusk = 1 - smoothstep(0.08, 0.5, Math.abs(elevation - 0.08));

    const blend = (key: keyof Palette, out: Color3) => {
      const c = [0, 1, 2].map((i) => lerp(lerp(NIGHT[key][i], DAY[key][i], daylight), DUSK[key][i], dusk * 0.8));
      out.set(c[0], c[1], c[2]);
    };
    blend('horizon', this.horizon);
    blend('deep', this.deep);
    blend('up', this.up);
    blend('sun', this.sun);
    blend('ambient', this.ambient);

    // The sun by day and the moon opposite it by night. Water bends both towards
    // vertical, so the light never comes in flatter than about 45 degrees.
    const side = elevation >= 0 ? 1 : -1;
    this.sunDirection.set(Math.cos(angle) * 0.62 * side, 0.85 + 0.4 * Math.abs(elevation), 0.42).normalize();
  }
}
