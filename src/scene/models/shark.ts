import { lerp, smoothstep } from '../../sim/math.ts';
import { curve, Shape, type V3 } from '../geometry.ts';
import { fin } from './fish.ts';

const NOSE = 1.75, TAIL = -1.45;

/** Requiem shark, nose towards +Z, about 3.8 units long. */
export function sharkShape(): Shape {
  const s = new Shape();
  const profile: V3[] = [[0, 0.1, 0], [0, 0.19, 0], [0, 0.265, 0], [0, 0.305, 0], [0, 0.31, 0], [0, 0.275, 0], [0, 0.2, 0], [0, 0.115, 0], [0, 0.06, 0]];
  const half = (t: number) => Math.max(0.004, curve(profile, t)[1]) * Math.sqrt(Math.min(1, t * 11)) * Math.sqrt(Math.min(1, (1 - t) * 30 + 0.01));
  const at = (z: number) => half((NOSE - z) / (NOSE - TAIL));

  s.surface(18, 32, (u, v) => {
    const a = u * Math.PI * 2, h = half(v), sa = Math.sin(a);
    // Flat, wide snout easing into a round body.
    const flat = lerp(0.66, 1, smoothstep(0, 0.45, v));
    return [Math.cos(a) * h * lerp(1.15, 0.82, v), sa * h * flat * (sa < 0 ? 0.86 : 1) + (1 - flat) * 0.03, lerp(NOSE, TAIL, v)];
  }, (_p, u, v) => [0, 0, u, v], { closed: true, outward: (p) => [p[0], p[1], p[2] * 0.02] });

  const back = (z: number): V3 => [0, at(z) - 0.04, z];
  const belly = (z: number): V3 => [0, -at(z) * 0.86 + 0.04, z];
  fin(s, [back(0.42), back(0.15), back(-0.2)], [[0, 0.74, -0.14], [0, 0.78, -0.24], [0, 0.4, -0.34]]);
  fin(s, [back(-0.82), back(-1.0)], [[0, at(-1) + 0.11, -1.08], [0, at(-1) + 0.02, -1.2]], 0, 5, 3);
  fin(s, [belly(-0.8), belly(-0.98)], [[0, -at(-1) - 0.1, -1.08], [0, -at(-1) - 0.01, -1.2]], 0, 5, 3);
  // Long upper tail lobe, short lower one.
  fin(s, [[0, 0.06, TAIL + 0.3], [0, 0, TAIL + 0.04], [0, -0.05, TAIL + 0.3]],
    [[0, 0.78, -2.12], [0, 0.42, -1.92], [0, 0.0, -1.62], [0, -0.22, -1.7], [0, -0.42, -1.82]], 0, 16, 5);
  for (const side of [1, -1]) {
    fin(s, [[side * 0.24, -0.12, 0.66], [side * 0.26, -0.15, 0.45], [side * 0.24, -0.16, 0.26]],
      [[side * 0.96, -0.36, 0.02], [side * 0.98, -0.38, -0.06], [side * 0.62, -0.27, 0.06]], 0, 9, 5);
    fin(s, [[side * 0.13, -0.19, -0.5], [side * 0.11, -0.17, -0.68]], [[side * 0.3, -0.28, -0.8], [side * 0.18, -0.22, -0.92]], 0, 5, 3);
    s.blob([side * 0.235, 0.05, 1.24], [0.022, 0.034, 0.034], () => [0, 1, 0, 0], 8, 6);
  }
  return s;
}
