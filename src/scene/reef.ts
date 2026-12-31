import type { Scene } from '@babylonjs/core/scene';
import { lerp, TAU, valueNoise } from '../sim/math.ts';
import { Rng } from '../sim/rng.ts';
import { kelpDensity, terrainHeight } from '../sim/terrain.ts';
import { Shape, type Paint, type V3 } from './geometry.ts';
import { sceneryMaterial, scatter, type Placement } from './scenery.ts';
import type { Underwater } from './underwater.ts';

/** Something that shades the sand around its base. */
export interface Occluder { x: number; z: number; radius: number; strength: number }

/** Dark at the root, pale at the growing tips. */
const gradient = (height: number, lo = 0.5, hi = 1.5): Paint => (p) => {
  const k = lerp(lo, hi, Math.min(1, Math.max(0, p[1] / height)));
  return [k, k, k, 0];
};

function staghorn(rng: Rng): Shape {
  const s = new Shape();
  const paint = gradient(2.3, 0.45, 1.7);
  const grow = (from: V3, dir: V3, length: number, radius: number, depth: number) => {
    const to: V3 = [from[0] + dir[0] * length, from[1] + dir[1] * length, from[2] + dir[2] * length];
    const mid: V3 = [(from[0] + to[0]) / 2 + rng.range(-0.05, 0.05), (from[1] + to[1]) / 2 + 0.04, (from[2] + to[2]) / 2 + rng.range(-0.05, 0.05)];
    const tip = depth === 0 ? radius * 0.45 : radius * 0.8;
    s.tube([from, mid, to], [radius, radius * 0.92, tip], 6, paint);
    if (depth === 0) { s.blob(to, [tip, tip, tip], paint, 6, 4); return; }
    const forks = rng.int(2, 3);
    const turn = rng.next() * TAU;
    for (let k = 0; k < forks; k++) {
      const a = turn + (k / forks) * TAU, spread = rng.range(0.45, 0.8);
      const d: V3 = [dir[0] * 0.7 + Math.cos(a) * spread, dir[1] * 0.7 + 0.42, dir[2] * 0.7 + Math.sin(a) * spread];
      const l = Math.hypot(...d);
      grow(to, [d[0] / l, d[1] / l, d[2] / l], length * rng.range(0.7, 0.9), radius * 0.76, depth - 1);
    }
  };
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + rng.next();
    grow([Math.cos(a) * 0.12, -0.1, Math.sin(a) * 0.12], [Math.cos(a) * 0.4, 0.9, Math.sin(a) * 0.4], 0.62, 0.12, 3);
  }
  return s;
}

function brain(rng: Rng): Shape {
  const phase = rng.next() * 9;
  const groove = (d: V3) => Math.sin(d[0] * 13 + Math.sin(d[2] * 8 + phase) * 2.4 + Math.sin(d[1] * 9) * 1.6);
  return new Shape().blob([0, 0.1, 0], [1.15, 0.85, 1.05], (p) => {
    const l = Math.hypot(...p) || 1;
    const k = 0.95 + 0.4 * groove([p[0] / l / 1.05, p[1] / l / 0.8, p[2] / l]) * 0.8;
    return [k, k, k, 0];
  }, 56, 30, (d) => 1 + 0.045 * groove(d) + 0.12 * valueNoise(d[0] * 2 + phase, d[2] * 2, 4));
}

function plates(rng: Rng): Shape {
  const s = new Shape();
  const tiers = rng.int(3, 4);
  for (let i = 0; i < tiers; i++) {
    const r = lerp(1.7, 0.85, i / tiers) * rng.range(0.9, 1.1), y = 0.42 + i * 0.36;
    const ox = rng.range(-0.3, 0.3), oz = rng.range(-0.3, 0.3), wob = rng.next() * TAU;
    const edge = (u: number) => 1 + 0.09 * Math.sin(u * TAU * 3 + wob) + 0.05 * Math.sin(u * TAU * 7 + wob * 2);
    for (const under of [0, 1]) {
      s.surface(36, 6, (u, v) => {
        const a = u * TAU, d = v * r * edge(u);
        return [ox + Math.cos(a) * d, y + 0.3 * v * v - under * 0.09 * (1 - v ** 3), oz + Math.sin(a) * d];
      }, (_p, _u, v) => { const k = under ? 0.45 : lerp(0.6, 1.25, v ** 3); return [k, k, k, 0]; },
      { closed: true, outward: () => [0, under ? -1 : 1, 0] });
    }
  }
  s.tube([[0, -0.2, 0], [0.05, 0.4, 0], [0, 0.1 + tiers * 0.34, 0]], [0.42, 0.22, 0.16], 9, gradient(2, 0.4, 0.9));
  return s;
}

function sponge(rng: Rng): Shape {
  const s = new Shape();
  const pipes = rng.int(5, 8);
  for (let i = 0; i < pipes; i++) {
    const a = i * 2.4, r = Math.sqrt(i / pipes) * 0.62, h = rng.range(0.9, 2.1) * lerp(1, 0.65, r), w = rng.range(0.15, 0.24);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const top: V3 = [x * 1.55, h, z * 1.55];
    s.tube([[x * 0.8, -0.2, z * 0.8], [x * 1.05, h * 0.5, z * 1.05], [x * 1.4, h * 0.9, z * 1.4], top],
      [w * 0.8, w * 0.95, w * 1.15, w * 1.22], 12, gradient(h, 0.5, 1.35));
    // The hollow inside: dark, going down from the lip.
    s.tube([top, [x * 1.4, h * 0.9, z * 1.4], [x * 1.3, h * 0.7, z * 1.3]], [w * 1.22, w * 0.85, 0.01], 12, () => [0.16, 0.13, 0.15, 0]);
  }
  return s;
}

function seaFan(rng: Rng): Shape {
  const s = new Shape();
  const grow = (x: number, y: number, angle: number, length: number, radius: number, depth: number) => {
    const nx = x + Math.sin(angle) * length, ny = y + Math.cos(angle) * length;
    const bow = (q: number, r: number) => 0.13 * Math.sin(q * 1.4) * r;
    s.tube([[x, y, bow(x, y)], [nx, ny, bow(nx, ny)]], [radius, radius * 0.78], 5, (p) => {
      const k = lerp(0.6, 1.5, p[1] / 2.6);
      return [k, k, k, (p[1] / 2.6) ** 2 * 0.6];
    });
    if (depth === 0) return;
    const forks = depth > 3 ? 3 : 2;
    for (let i = 0; i < forks; i++) {
      const spread = forks === 3 ? (i - 1) * 0.55 : (i - 0.5) * 0.62;
      grow(nx, ny, angle * 0.93 + spread + rng.range(-0.1, 0.1), length * rng.range(0.74, 0.9), radius * 0.72, depth - 1);
    }
  };
  grow(0, -0.1, 0, 0.55, 0.075, 5);
  return s;
}

function anemone(rng: Rng): Shape {
  const s = new Shape();
  s.tube([[0, -0.15, 0], [0, 0.2, 0], [0, 0.42, 0]], [0.42, 0.34, 0.46], 14, () => [0.6, 0.45, 0.5, 0]);
  s.blob([0, 0.4, 0], [0.45, 0.08, 0.45], () => [0.7, 0.6, 0.55, 0], 14, 4);
  for (let i = 0; i < 46; i++) {
    const a = i * 2.4, r = Math.sqrt((i + 1) / 46) * 0.42, l = rng.range(0.45, 0.8), out = r * 1.5;
    const ca = Math.cos(a), sa = Math.sin(a);
    const path: V3[] = [0, 0.4, 0.75, 1].map((t) => [ca * (r + out * t * t * 0.9), 0.42 + l * (t - 0.35 * t * t * r * 2), sa * (r + out * t * t * 0.9)]);
    s.tube(path, [0.035, 0.032, 0.03, 0.036], 5, (p) => {
      const t = (p[1] - 0.42) / 0.75;
      const k = lerp(0.8, 2, Math.max(0, t));
      return [k, k, k, Math.max(0, t) ** 1.5];
    });
  }
  return s;
}

function rock(rng: Rng): Shape {
  const o = rng.next() * 40;
  const facet = (d: V3) => {
    const n = valueNoise(d[0] * 1.6 + o, d[2] * 1.6 + d[1] * 1.1, 3) * 0.55 + valueNoise(d[0] * 4 + o, d[1] * 4 - d[2] * 3, 7) * 0.22
      + valueNoise(d[0] * 9 - d[1] * 5, d[2] * 9 + o, 9) * 0.07;
    return 0.62 + n;
  };
  return new Shape().blob([0, 0, 0], [1, 0.72, 0.9], (p) => {
    // Algae and coralline crust settle on the tops.
    const top = Math.max(0, p[1]) * 1.1, n = valueNoise(p[0] * 5 + o, p[2] * 5, 5);
    const crust = top * (n > 0.45 ? 1 : 0.35);
    const g = 0.75 + n * 0.45;
    return [g * (1 + crust * 0.25), g * (1 + crust * 0.1), g * (1 - crust * 0.15), 0];
  }, 34, 22, facet);
}

type Tint = [number, number, number];
interface Species { make: (rng: Rng) => Shape; variants: number; tints: Tint[]; scale: [number, number]; weight: number; footprint: number; upright?: boolean }

const CORAL: Species[] = [
  { make: staghorn, variants: 3, weight: 5, scale: [0.75, 1.6], footprint: 1.2, tints: [[0.75, 0.36, 0.1], [0.72, 0.18, 0.2], [0.36, 0.24, 0.62], [0.72, 0.6, 0.36]] },
  { make: brain, variants: 2, weight: 3, scale: [0.6, 1.5], footprint: 1.2, tints: [[0.5, 0.42, 0.14], [0.3, 0.42, 0.2], [0.55, 0.3, 0.3]] },
  { make: plates, variants: 3, weight: 3, scale: [0.8, 1.7], footprint: 1.5, tints: [[0.5, 0.3, 0.16], [0.18, 0.4, 0.38], [0.5, 0.24, 0.42]] },
  { make: sponge, variants: 2, weight: 3, scale: [0.8, 1.6], footprint: 0.9, tints: [[0.8, 0.52, 0.08], [0.62, 0.16, 0.42], [0.8, 0.3, 0.12]] },
  { make: seaFan, variants: 3, weight: 2, scale: [0.9, 1.9], footprint: 0.6, upright: true, tints: [[0.56, 0.12, 0.34], [0.8, 0.34, 0.1], [0.42, 0.2, 0.55]] },
  { make: anemone, variants: 1, weight: 2, scale: [0.6, 1.2], footprint: 0.8, tints: [[0.55, 0.42, 0.5], [0.42, 0.55, 0.3], [0.7, 0.42, 0.3]] }
];

export function buildReef(scene: Scene, water: Underwater, occluders: Occluder[]) {
  const rng = new Rng(2024);

  // ---- Rock: one big outcrop, a few smaller ones, pebbles, and shapes in the distance.
  const rocks: Placement[][] = [[], [], [], []];
  const boulders: { x: number; z: number; r: number }[] = [];
  const addRock = (x: number, z: number, scale: number, sink = 0.15) => {
    const shade = rng.range(0.8, 1.15);
    rocks[rng.int(0, 3)].push({
      x, y: terrainHeight(x, z) - scale * sink, z, scale, stretch: rng.range(0.7, 1.15), yaw: rng.next() * TAU, tilt: rng.range(-0.25, 0.25),
      tint: [0.27 * shade, 0.255 * shade, 0.245 * shade]
    });
    occluders.push({ x, z, radius: scale * 1.7, strength: 0.55 });
    if (scale > 1) boulders.push({ x, z, r: scale });
  };
  const outcrops: { x: number; z: number; radius: number }[] = [{ x: -5, z: 4, radius: 13 }];
  for (let tries = 0; outcrops.length < 8 && tries < 500; tries++) {
    const a = rng.next() * TAU, r = rng.range(17, 42), x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (kelpDensity(x, z) > 0.25 || outcrops.some((o) => Math.hypot(o.x - x, o.z - z) < 14)) continue;
    outcrops.push({ x, z, radius: rng.range(4, 7) });
  }
  outcrops.forEach((o, i) => {
    for (let n = 0; n < (i === 0 ? 15 : 5); n++) {
      const a = rng.next() * TAU, r = Math.sqrt(rng.next()) * o.radius * 0.8;
      addRock(o.x + Math.cos(a) * r, o.z + Math.sin(a) * r, rng.range(0.8, i === 0 ? 3.4 : 2.3));
    }
  });
  for (let i = 0; i < 90; i++) { const a = rng.next() * TAU, r = rng.range(4, 56); addRock(Math.cos(a) * r, Math.sin(a) * r, rng.range(0.1, 0.45), 0); }
  for (let i = 0; i < 20; i++) { const a = rng.next() * TAU, r = rng.range(56, 84); addRock(Math.cos(a) * r, Math.sin(a) * r, rng.range(4, 11), 0.25); }

  const rockMaterial = sceneryMaterial('rock', water, { rough: 0.5 });
  rocks.forEach((places, i) => {
    const mesh = rock(rng).build(`rock${i}`, scene);
    mesh.material = rockMaterial;
    scatter(mesh, places);
  });

  // ---- Coral grows on and around the outcrops.
  const beds = CORAL.map((c) => Array.from({ length: c.variants }, (): Placement[] => []));
  const taken: { x: number; z: number; r: number }[] = [];
  const total = CORAL.reduce((sum, c) => sum + c.weight, 0);
  outcrops.forEach((o, i) => {
    for (let n = 0, tries = 0; n < (i === 0 ? 105 : 24) && tries < 900; tries++) {
      const a = rng.next() * TAU, r = Math.pow(rng.next(), 0.62) * o.radius * 1.15;
      const x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
      let roll = rng.next() * total, kind = 0;
      while ((roll -= CORAL[kind].weight) > 0) kind++;
      const c = CORAL[kind];
      const scale = rng.range(...c.scale), foot = c.footprint * scale * 0.72;
      if (taken.some((t) => Math.hypot(t.x - x, t.z - z) < t.r + foot)) continue;
      taken.push({ x, z, r: foot });
      // Sit on top of a boulder if one is underneath.
      let y = terrainHeight(x, z);
      for (const b of boulders) {
        const d = Math.hypot(b.x - x, b.z - z) / (b.r * 0.85);
        if (d < 1) y = Math.max(y, terrainHeight(b.x, b.z) + b.r * (Math.sqrt(1 - d * d) * 0.62 - 0.2));
      }
      beds[kind][rng.int(0, c.variants - 1)].push({
        x, y: y - 0.05, z, scale, yaw: rng.next() * TAU, tilt: c.upright ? 0 : rng.range(-0.16, 0.16),
        tint: rng.pick(c.tints), phase: rng.next()
      });
      occluders.push({ x, z, radius: foot * 1.7, strength: 0.5 });
      n++;
    }
  });
  const coralMaterial = sceneryMaterial('coral', water, { sway: 0.16, swaySpeed: 0.9, rough: 0.16, translucent: 0.22 });
  CORAL.forEach((c, k) => beds[k].forEach((places, v) => {
    const mesh = c.make(rng).build(`coral${k}_${v}`, scene);
    mesh.material = coralMaterial;
    scatter(mesh, places);
  }));
}
