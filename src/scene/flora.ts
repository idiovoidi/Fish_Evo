import type { Scene } from '@babylonjs/core/scene';
import { fbm, lerp, smoothstep, TAU } from '../sim/math.ts';
import { Rng } from '../sim/rng.ts';
import { kelpDensity, terrainHeight } from '../sim/terrain.ts';
import { Shape, type V3 } from './geometry.ts';
import type { Occluder } from './reef.ts';
import { sceneryMaterial, scatter, type Placement } from './scenery.ts';
import type { Underwater } from './underwater.ts';

const KELP_HEIGHT = 12;

/** A stem with long, wavy blades spiralling up it. */
function kelpShape(rng: Rng): Shape {
  const s = new Shape();
  const freedom = (y: number) => Math.pow(y / KELP_HEIGHT, 1.4);
  const stem: V3[] = Array.from({ length: 12 }, (_, i) => [Math.sin(i * 0.7) * 0.1, (i / 11) * KELP_HEIGHT, Math.cos(i * 0.9) * 0.1]);
  s.tube(stem, stem.map((_, i) => lerp(0.075, 0.02, i / 11)), 5, (p) => [0.55, 0.5, 0.4, freedom(p[1])]);

  const blades = 34;
  for (let b = 0; b < blades; b++) {
    const t = (b + 1) / blades;
    const y0 = lerp(0.8, KELP_HEIGHT * 0.98, t);
    const angle = b * 2.4 + rng.range(-0.3, 0.3);
    const length = lerp(2.9, 1.7, t) * rng.range(0.8, 1.2);
    const width = lerp(0.17, 0.12, t) * rng.range(0.85, 1.2);
    const ca = Math.cos(angle), sa = Math.sin(angle);
    const shade = rng.range(0.85, 1.15);
    s.surface(2, 12, (u, v) => {
      const out = length * (v - 0.22 * v * v);
      const rise = length * (0.75 * v - 0.85 * v * v);
      const half = (u - 0.5) * 2 * width * Math.pow(Math.max(0, 1 - v) * Math.min(1, v * 6 + 0.12), 0.55) * 1.15;
      const ripple = Math.sin(v * 10 + b) * 0.09 * Math.abs(u - 0.5) * 2;
      return [ca * out - sa * half, y0 + rise + ripple + Math.abs(half) * 0.25, sa * out + ca * half];
    }, (p, u, v) => {
      const k = shade * lerp(0.7, 1.25, v) * (u === 0.5 ? 0.85 : 1);
      return [k, k, k * 0.9, freedom(p[1]) + v * v * 0.12];
    });
  }
  return s;
}

/** A clump of narrow curved leaves. */
function grassShape(rng: Rng): Shape {
  const s = new Shape();
  for (let b = 0; b < 9; b++) {
    const a = rng.next() * TAU, r = rng.next() * 0.28, h = rng.range(0.6, 1.25), lean = rng.range(0.1, 0.5);
    const face = rng.next() * TAU;
    const ox = Math.cos(a) * r, oz = Math.sin(a) * r;
    s.surface(1, 5, (u, v) => {
      const half = (u - 0.5) * 0.085 * (1 - v ** 2.2 * 0.95);
      return [ox + Math.cos(a) * lean * v * v + Math.cos(face) * half, h * v, oz + Math.sin(a) * lean * v * v + Math.sin(face) * half];
    }, (_p, _u, v) => { const k = lerp(0.45, 1.25, v); return [k, k, k, v * v]; });
  }
  return s;
}

export function plantFlora(scene: Scene, water: Underwater, occluders: Occluder[]) {
  const rng = new Rng(77);

  const kelp: Placement[][] = [[], [], []];
  for (let tries = 0; tries < 9000 && kelp.flat().length < 210; tries++) {
    const x = rng.range(-60, 60), z = rng.range(-60, 60);
    if (rng.next() > kelpDensity(x, z) * 0.9) continue;
    if (kelp.some((group) => group.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 2.2))) continue;
    const warm = rng.next();
    kelp[rng.int(0, 2)].push({
      x, y: terrainHeight(x, z) - 0.15, z, yaw: rng.next() * TAU,
      scale: rng.range(0.6, 1.2), phase: rng.next(),
      tint: [lerp(0.16, 0.36, warm), lerp(0.25, 0.3, warm), lerp(0.055, 0.04, warm)]
    });
    occluders.push({ x, z, radius: 1.5, strength: 0.3 });
  }
  const kelpMaterial = sceneryMaterial('kelp', water, { sway: 2.1, swaySpeed: 0.55, translucent: 1 });
  kelp.forEach((places, i) => {
    const mesh = kelpShape(rng).build(`kelp${i}`, scene);
    mesh.material = kelpMaterial;
    scatter(mesh, places);
  });

  const grass: Placement[] = [];
  for (let tries = 0; tries < 20000 && grass.length < 1500; tries++) {
    const x = rng.range(-58, 58), z = rng.range(-58, 58);
    const meadow = smoothstep(0.5, 0.68, fbm(x * 0.06 - 5, z * 0.06 + 9, 3, 29));
    if (rng.next() > meadow + kelpDensity(x, z) * 0.25) continue;
    const dry = rng.next();
    grass.push({
      x, y: terrainHeight(x, z) - 0.04, z, yaw: rng.next() * TAU, scale: rng.range(0.7, 1.7), phase: rng.next(),
      tint: [lerp(0.09, 0.24, dry), lerp(0.26, 0.32, dry), lerp(0.09, 0.07, dry)]
    });
  }
  const grassMesh = grassShape(rng).build('grass', scene);
  grassMesh.material = sceneryMaterial('grass', water, { sway: 0.34, swaySpeed: 1.1, translucent: 0.8 });
  scatter(grassMesh, grass);
}
