import { lerp } from '../../sim/math.ts';
import { curve, Shape, type V3 } from '../geometry.ts';

/** colour channels: r = fin, g = eye, b/a = the part's own (u, v), used for fin rays. */
const NOSE = 1, TAIL = -0.78;
const zAt = (t: number) => lerp(NOSE, TAIL, t);

export function fin(s: Shape, root: V3[], tip: V3[], bulge = 0, nu = 10, nv = 4) {
  s.surface(nu, nv, (u, v) => {
    const a = curve(root, u), b = curve(tip, u);
    const puff = Math.sin(v * Math.PI) * bulge;
    return [lerp(a[0], b[0], v) + puff, lerp(a[1], b[1], v), lerp(a[2], b[2], v)];
  }, (_p, u, v) => [1, 0, u, v]);
}

/** Reef fish, nose towards +Z, about two units long. */
export function fishShape(): Shape {
  const s = new Shape();
  const top: V3[] = [[0, 0.13, 0], [0, 0.24, 0], [0, 0.35, 0], [0, 0.41, 0], [0, 0.38, 0], [0, 0.29, 0], [0, 0.17, 0], [0, 0.095, 0], [0, 0.085, 0]];
  const half = (t: number) => Math.max(0.004, curve(top, t)[1]) * Math.sqrt(Math.min(1, t * 9)) * Math.sqrt(Math.min(1, (1 - t) * 30 + 0.02));
  const at = (z: number) => half((NOSE - z) / (NOSE - TAIL));

  s.surface(16, 26, (u, v) => {
    const a = u * Math.PI * 2, h = half(v), sa = Math.sin(a), ca = Math.cos(a);
    // Narrower than tall, with a slight keel along the belly.
    const w = h * lerp(0.62, 0.42, v);
    return [Math.sign(ca) * Math.pow(Math.abs(ca), 0.9) * w, sa * h * (sa < 0 ? 0.9 : 1), zAt(v)];
  }, (_p, u, v) => [0, 0, u, v], { closed: true, outward: (p) => [p[0], p[1], p[2] * 0.02] });

  fin(s, [[0, 0.075, TAIL + 0.05], [0, 0, TAIL], [0, -0.075, TAIL + 0.05]],
    [[0, 0.5, -1.42], [0, 0.3, -1.24], [0, 0, -1.1], [0, -0.3, -1.24], [0, -0.5, -1.42]], 0, 14, 5);
  const back = (z: number): V3 => [0, at(z) - 0.03, z];
  fin(s, [back(0.42), back(0.1), back(-0.25), back(-0.55)],
    [[0, at(0.3) + 0.12, 0.3], [0, at(0.0) + 0.27, -0.06], [0, at(-0.35) + 0.2, -0.46], [0, at(-0.6) + 0.14, -0.78]]);
  const belly = (z: number): V3 => [0, -at(z) * 0.9 + 0.03, z];
  fin(s, [belly(-0.12), belly(-0.35), belly(-0.58)],
    [[0, -at(-0.2) - 0.1, -0.26], [0, -at(-0.4) - 0.2, -0.52], [0, -at(-0.6) - 0.08, -0.76]]);
  for (const side of [1, -1]) {
    fin(s, [[side * 0.19, -0.05, 0.34], [side * 0.2, -0.1, 0.3], [side * 0.18, -0.16, 0.27]],
      [[side * 0.4, 0.0, -0.02], [side * 0.48, -0.16, -0.08], [side * 0.34, -0.29, 0.0]], side * 0.04, 7, 4);
    fin(s, [[side * 0.08, -0.33, 0.24], [side * 0.08, -0.33, 0.12]],
      [[side * 0.17, -0.5, 0.0], [side * 0.13, -0.46, -0.1]], 0, 4, 3);
    s.blob([side * 0.15, 0.085, 0.66], [0.045, 0.068, 0.068], (p) => [0, Math.hypot(p[1] - 0.085, p[2] - 0.66) < 0.043 ? 1 : 0.5, 0, 0], 12, 9);
  }
  return s;
}
