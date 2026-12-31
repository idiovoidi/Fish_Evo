import type { Vec3 } from './math.ts';

const CELL = 8;
const HALF = 64;
const NX = (HALF * 2) / CELL;
const NY = 5;

const column = (v: number) => {
  const c = Math.floor((v + HALF) / CELL);
  return c < 0 ? 0 : c >= NX ? NX - 1 : c;
};
const row = (v: number) => {
  const c = Math.floor(v / CELL);
  return c < 0 ? 0 : c >= NY ? NY - 1 : c;
};

/** Uniform grid of linked lists in typed arrays; rebuilt each step without allocating. */
export class Grid<T extends Vec3> {
  private heads = new Int32Array(NX * NX * NY);
  private nexts = new Int32Array(512);
  private items: readonly T[] = [];

  rebuild(items: readonly T[]) {
    this.items = items;
    if (items.length > this.nexts.length) this.nexts = new Int32Array(items.length * 2);
    this.heads.fill(-1);
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      const cell = (row(p.y) * NX + column(p.z)) * NX + column(p.x);
      this.nexts[i] = this.heads[cell];
      this.heads[cell] = i;
    }
  }

  /** Fills `out` with everything within `radius` of `p`, and returns it. */
  near(p: Vec3, radius: number, out: T[]): T[] {
    out.length = 0;
    const r2 = radius * radius;
    const x0 = column(p.x - radius), x1 = column(p.x + radius);
    const y0 = row(p.y - radius), y1 = row(p.y + radius);
    const z0 = column(p.z - radius), z1 = column(p.z + radius);
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          for (let i = this.heads[(y * NX + z) * NX + x]; i !== -1; i = this.nexts[i]) {
            const o = this.items[i];
            const dx = o.x - p.x, dy = o.y - p.y, dz = o.z - p.z;
            if (dx * dx + dy * dy + dz * dz <= r2) out.push(o);
          }
        }
      }
    }
    return out;
  }
}
