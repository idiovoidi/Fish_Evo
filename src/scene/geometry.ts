import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import { clamp, lerp } from '../sim/math.ts';

export type V3 = [number, number, number];
export type V4 = [number, number, number, number];
/** Per-vertex data from position and the part's own (u, v). */
export type Paint = (p: V3, u: number, v: number) => V4;

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Collects procedural parts into one mesh. Every part is a (u, v) patch, so a
 * tube, a fin, a shell and a lump of coral all go through `surface`.
 */
export class Shape {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly colors: number[] = [];
  readonly indices: number[] = [];

  /** Samples point(u, v) over a grid. Closed-in-u patches get seamless normals. */
  surface(
    nu: number, nv: number, point: (u: number, v: number) => V3, paint: Paint,
    { closed = false, outward }: { closed?: boolean; outward?: (p: V3, u: number, v: number) => V3 } = {}
  ) {
    const base = this.positions.length / 3;
    const e = 1e-3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const u = i / nu, v = j / nv;
        const p = point(u, v);
        const u0 = closed ? u - e : Math.max(0, u - e), u1 = closed ? u + e : Math.min(1, u + e);
        const v0 = clamp(v, 0.004, 0.996);
        const du = sub(point(u1, v0), point(u0, v0));
        const dv = sub(point(u, Math.min(1, v0 + e)), point(u, Math.max(0, v0 - e)));
        let n = normalize(cross(dv, du));
        if (outward) {
          const o = outward(p, u, v);
          if (n[0] * o[0] + n[1] * o[1] + n[2] * o[2] < 0) n = [-n[0], -n[1], -n[2]];
        }
        this.positions.push(...p);
        this.normals.push(...n);
        this.colors.push(...paint(p, u, v));
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
        this.indices.push(a, b, c, b, d, c);
      }
    }
    return this;
  }

  /** Round tube through a list of points with a radius at each. */
  tube(path: V3[], radii: number[], sides: number, paint: Paint) {
    const last = path.length - 1;
    const at = (v: number): { c: V3; r: number; dir: V3 } => {
      const f = clamp(v, 0, 1) * last;
      const i = Math.min(last - 1, Math.floor(f)), t = f - i;
      const a = path[i], b = path[i + 1];
      return {
        c: [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)],
        r: lerp(radii[i], radii[i + 1], t),
        dir: normalize(sub(path[Math.min(last, i + 1)], path[i]))
      };
    };
    const centre = (v: number) => at(v).c;
    return this.surface(sides, last, (u, v) => {
      const { c, r, dir } = at(v);
      const side = normalize(cross(dir, Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
      const up = cross(side, dir);
      const a = u * Math.PI * 2, ca = Math.cos(a) * r, sa = Math.sin(a) * r;
      return [c[0] + side[0] * ca + up[0] * sa, c[1] + side[1] * ca + up[1] * sa, c[2] + side[2] * ca + up[2] * sa];
    }, paint, { closed: true, outward: (p, _u, v) => sub(p, centre(v)) });
  }

  /** Ellipsoid, optionally pushed in and out by a displacement of its unit direction. */
  blob(centre: V3, radii: V3, paint: Paint, nu = 10, nv = 7, displace: (d: V3) => number = () => 1) {
    return this.surface(nu, nv, (u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI;
      const d: V3 = [Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)];
      const k = displace(d);
      return [centre[0] + d[0] * radii[0] * k, centre[1] + d[1] * radii[1] * k, centre[2] + d[2] * radii[2] * k];
    }, paint, { closed: true, outward: (p) => sub(p, centre) });
  }

  build(name: string, scene: Scene): Mesh {
    const mesh = new Mesh(name, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.colors = this.colors;
    data.indices = this.indices;
    data.applyToMesh(mesh);
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;
    return mesh;
  }
}

/** Smooth curve through control points (Catmull-Rom), t in 0..1. */
export function curve(points: V3[], t: number): V3 {
  const f = clamp(t, 0, 1) * (points.length - 1);
  const i = Math.min(points.length - 2, Math.floor(f)), k = f - i;
  const at = (n: number) => points[clamp(n, 0, points.length - 1)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  const axis = (n: 0 | 1 | 2) => 0.5 * (2 * b[n] + (c[n] - a[n]) * k
    + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * k * k + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * k * k * k);
  return [axis(0), axis(1), axis(2)];
}
