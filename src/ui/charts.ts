const INK = 'rgba(231, 238, 234, 0.62)';
const GRID = 'rgba(231, 238, 234, 0.13)';
export const FISH_COLOR = '#12a5bf';
export const SHARK_COLOR = '#e06a3f';

/** Sizes a canvas to its box at device resolution and returns a context in CSS pixels. */
function prepare(canvas: HTMLCanvasElement) {
  const w = canvas.clientWidth, h = canvas.clientHeight, ratio = window.devicePixelRatio || 1;
  if (w === 0 || h === 0) return null;
  if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
  if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, w, h);
  return { ctx, w, h };
}

export interface LineOptions {
  color: string;
  /** Fixed y range; otherwise 0 to a rounded maximum. */
  range?: [number, number];
  /** Horizontal reference line, such as the founders' average. */
  reference?: number;
  /** Highlighted sample index while hovering. */
  cursor?: number | null;
}

/** One series over time, with its scale written on the top gridline. */
export function drawLine(canvas: HTMLCanvasElement, values: number[], o: LineOptions) {
  const p = prepare(canvas);
  if (!p) return;
  const { ctx, w, h } = p;
  const top = 5, bottom = h - 2;
  const [lo, hi] = o.range ?? [0, niceMax(Math.max(1, ...values))];
  const x = (i: number) => (values.length < 2 ? 0 : (i / (values.length - 1)) * (w - 4) + 1);
  const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);

  ctx.lineWidth = 1;
  ctx.strokeStyle = GRID;
  for (const g of [top, bottom]) line(ctx, 0, g, w, g);
  if (o.reference !== undefined) {
    ctx.strokeStyle = INK;
    ctx.setLineDash([2, 3]);
    line(ctx, 0, y(o.reference), w, y(o.reference));
    ctx.setLineDash([]);
  }

  if (values.length > 1) {
    ctx.beginPath();
    values.forEach((v, i) => ctx.lineTo(x(i), y(v)));
    ctx.strokeStyle = o.color;
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.stroke();
    if (!o.range) {
      ctx.lineTo(x(values.length - 1), bottom);
      ctx.lineTo(x(0), bottom);
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = o.color;
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  if (!o.range) {
    ctx.fillStyle = INK;
    ctx.font = '10px "Schibsted Grotesk Variable", sans-serif';
    ctx.fillText(String(hi), 0, top + 11);
  }
  if (o.cursor != null && values[o.cursor] !== undefined) {
    ctx.strokeStyle = INK;
    line(ctx, x(o.cursor), top, x(o.cursor), bottom);
    ctx.beginPath();
    ctx.arc(x(o.cursor), y(values[o.cursor]), 4, 0, Math.PI * 2);
    ctx.fillStyle = o.color;
    ctx.fill();
  }
}

/** How a gene is spread through the population, against where the founders started. */
export function drawSpread(canvas: HTMLCanvasElement, positions: number[], founders: number) {
  const p = prepare(canvas);
  if (!p) return;
  const { ctx, w, h } = p;
  const bins = new Array<number>(28).fill(0);
  for (const v of positions) bins[Math.min(bins.length - 1, Math.floor(v * bins.length))]++;
  const peak = Math.max(4, ...bins), slot = w / bins.length;
  ctx.fillStyle = GRID;
  ctx.fillRect(0, h - 1, w, 1);
  ctx.fillStyle = FISH_COLOR;
  bins.forEach((n, i) => {
    if (!n) return;
    const height = Math.max(2, (n / peak) * (h - 3));
    ctx.fillRect(i * slot + 1, h - 1 - height, slot - 2, height);
  });
  if (positions.length) {
    const mean = positions.reduce((s, v) => s + v, 0) / positions.length;
    ctx.fillStyle = '#f4f1e6';
    ctx.fillRect(mean * w - 1, 0, 2, h);
  }
  ctx.strokeStyle = INK;
  ctx.setLineDash([2, 2]);
  line(ctx, founders * w, 0, founders * w, h);
  ctx.setLineDash([]);
}

function line(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

function niceMax(v: number): number {
  const step = [5, 10, 20, 50, 100, 150, 200, 250, 300, 400, 500].find((s) => v <= s);
  return step ?? Math.ceil(v / 100) * 100;
}
