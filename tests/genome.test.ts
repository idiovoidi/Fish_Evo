import assert from 'node:assert/strict';
import { test } from 'node:test';
import { bodyColor, founderGenome, GENE_NAMES, GENES, inherit } from '../src/sim/genome.ts';
import { hueDistance } from '../src/sim/math.ts';
import { Rng } from '../src/sim/rng.ts';

test('founders and long lines of descendants stay inside every gene range', () => {
  const rng = new Rng(1);
  let a = founderGenome(rng), b = founderGenome(rng);
  for (let i = 0; i < 3000; i++) {
    const child = inherit(a, b, rng, 3);
    for (const g of GENE_NAMES) {
      assert.ok(child[g] >= GENES[g].min && child[g] <= GENES[g].max, `${g} = ${child[g]}`);
    }
    if (i % 2) a = child; else b = child;
  }
});

test('children resemble their parents and are not all alike', () => {
  const rng = new Rng(2);
  const a = { ...founderGenome(rng), speed: 5 }, b = { ...founderGenome(rng), speed: 9 };
  const speeds = Array.from({ length: 2000 }, () => inherit(a, b, rng).speed);
  const mean = speeds.reduce((s, v) => s + v) / speeds.length;
  const spread = Math.sqrt(speeds.reduce((s, v) => s + (v - mean) ** 2, 0) / speeds.length);
  assert.ok(Math.abs(mean - 7) < 0.15, `mean ${mean}`);
  assert.ok(spread > 1.2, `spread ${spread}`);
});

test('hue blends the short way around the colour wheel', () => {
  const rng = new Rng(3);
  const a = { ...founderGenome(rng), hue: 0.97 }, b = { ...founderGenome(rng), hue: 0.03 };
  for (let i = 0; i < 500; i++) assert.ok(hueDistance(inherit(a, b, rng, 0).hue, 0) <= 0.031);
});

test('without mutation a child of identical parents is a copy', () => {
  const rng = new Rng(4);
  const a = founderGenome(rng);
  const child = inherit(a, a, rng, 0);
  for (const g of GENE_NAMES) assert.ok(Math.abs(child[g] - a[g]) < 1e-12);
});

test('body colours are valid and vividness raises saturation', () => {
  const chroma = (v: number) => { const c = bodyColor({ hue: 0.4, vividness: v }); return Math.max(...c) - Math.min(...c); };
  assert.ok(chroma(1) > chroma(0.5) && chroma(0.5) > chroma(0));
  for (let h = 0; h < 1; h += 0.05) for (const c of bodyColor({ hue: h, vividness: 1 })) assert.ok(c >= 0 && c <= 1);
});
