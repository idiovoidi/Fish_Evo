import { Shape, type Paint, type V3 } from '../geometry.ts';

/** Crab, claws towards +Z, about 1.8 units across. */
export function crabShape(): Shape {
  const s = new Shape();
  const shell: Paint = (p) => { const k = 0.65 + Math.max(0, p[1] - 0.25) * 1.5; return [k, k * 0.92, k * 0.9, 0]; };
  const limb: Paint = (p) => { const k = 0.6 + p[1] * 0.7; return [k, k, k, 0]; };
  s.blob([0, 0.36, 0], [0.62, 0.24, 0.46], shell, 18, 10, (d) => 1 + 0.05 * Math.sin(Math.atan2(d[2], d[0]) * 9) * (1 - Math.abs(d[1])));
  for (const side of [1, -1]) {
    s.tube([[side * 0.17, 0.5, 0.33], [side * 0.18, 0.62, 0.37]], [0.026, 0.026], 5, limb);
    s.blob([side * 0.18, 0.66, 0.38], [0.055, 0.055, 0.055], () => [0.03, 0.04, 0.05, 0], 7, 5);
    s.tube([[side * 0.45, 0.32, 0.25], [side * 0.78, 0.36, 0.42], [side * 0.72, 0.4, 0.68]], [0.075, 0.07, 0.09], 7, limb);
    s.blob([side * 0.69, 0.42, 0.82], [0.14, 0.12, 0.21], shell, 10, 7);
    s.tube([[side * 0.62, 0.43, 0.95], [side * 0.57, 0.44, 1.1], [side * 0.62, 0.43, 1.2]], [0.055, 0.045, 0.008], 6, limb);
    s.tube([[side * 0.76, 0.43, 0.95], [side * 0.8, 0.44, 1.1], [side * 0.69, 0.43, 1.2]], [0.06, 0.05, 0.008], 6, limb);
    for (let i = 0; i < 4; i++) {
      const z = 0.16 - i * 0.16, sweep = 0.14 - i * 0.16;
      const leg: V3[] = [[side * 0.5, 0.32, z], [side * 0.8, 0.48, z + sweep * 0.6], [side * 1.02, 0.02, z + sweep * 1.4]];
      s.tube(leg, [0.05, 0.042, 0.012], 5, limb);
    }
  }
  return s;
}

/** Food: a loose cluster of plankton. */
export function pelletShape(): Shape {
  const s = new Shape();
  for (const [x, y, z, r] of [[0, 0, 0, 0.13], [0.13, 0.06, 0.03, 0.08], [-0.09, 0.1, 0.05, 0.075], [0.02, -0.12, -0.07, 0.07], [-0.06, 0, -0.13, 0.085]]) {
    s.blob([x, y, z], [r, r, r], () => [1, 1, 1, 0], 7, 5);
  }
  return s;
}
