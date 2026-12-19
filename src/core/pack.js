// «Ocupar lo mínimo»: recoloca los huecos (girándolos 90° si ayuda) para que
// la caja necesite el menor número de celdas posible.
//
// Es un problema de empaquetado de rectángulos: cada hueco se trata como el
// rectángulo que lo envuelve, agrandado con su holgura y media pared. Se usa
// MaxRects (Best Short Side Fit), probando varios órdenes, en cada tamaño de
// caja de menor a mayor; el primero en el que caben todos gana.

import { customDimensions, shapeBounds, DEFAULT_CUSTOM } from './custom.js';

const MAX_CELLS = 12;
const EPS = 1e-6;

/** Holgura de cada hueco (las tarjetas llevan la suya dentro del contorno). */
const clearanceOf = (s, o) => (s.type === 'cards' ? 0 : o.clearance);

// ---------- MaxRects ----------

function maxRects(W, H, items, order) {
  let free = [{ x: 0, y: 0, w: W, h: H }];
  const placed = new Map();
  for (const it of order(items)) {
    let best = null;
    for (const opt of it.options) {
      for (const f of free) {
        if (opt.w > f.w + EPS || opt.h > f.h + EPS) continue;
        const short = Math.min(f.w - opt.w, f.h - opt.h);
        const long = Math.max(f.w - opt.w, f.h - opt.h);
        // a igualdad, lo más cerca de la esquina (deja el resto junto)
        const score = [short, long, f.y + f.x * 1e-3];
        if (!best || score[0] < best.score[0] - EPS || (Math.abs(score[0] - best.score[0]) <= EPS && (score[1] < best.score[1] - EPS || (Math.abs(score[1] - best.score[1]) <= EPS && score[2] < best.score[2])))) {
          best = { score, x: f.x, y: f.y, opt };
        }
      }
    }
    if (!best) return null;
    const r = { x: best.x, y: best.y, w: best.opt.w, h: best.opt.h };
    placed.set(it.id, { ...r, opt: best.opt });
    // parte cada hueco libre que pisa el rectángulo nuevo
    const next = [];
    for (const f of free) {
      if (r.x >= f.x + f.w - EPS || r.x + r.w <= f.x + EPS || r.y >= f.y + f.h - EPS || r.y + r.h <= f.y + EPS) { next.push(f); continue; }
      if (r.x > f.x + EPS) next.push({ x: f.x, y: f.y, w: r.x - f.x, h: f.h });
      if (r.x + r.w < f.x + f.w - EPS) next.push({ x: r.x + r.w, y: f.y, w: f.x + f.w - r.x - r.w, h: f.h });
      if (r.y > f.y + EPS) next.push({ x: f.x, y: f.y, w: f.w, h: r.y - f.y });
      if (r.y + r.h < f.y + f.h - EPS) next.push({ x: f.x, y: r.y + r.h, w: f.w, h: f.y + f.h - r.y - r.h });
    }
    // quita los que quedan dentro de otro
    free = next.filter((a, i) => !next.some((b, j) => j !== i
      && a.x >= b.x - EPS && a.y >= b.y - EPS && a.x + a.w <= b.x + b.w + EPS && a.y + a.h <= b.y + b.h + EPS
      && (j < i || a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h)));
  }
  return placed;
}

const ORDERS = [
  (xs) => [...xs].sort((a, b) => b.area - a.area),
  (xs) => [...xs].sort((a, b) => b.long - a.long || b.area - a.area),
  (xs) => [...xs].sort((a, b) => b.short - a.short || b.area - a.area),
  (xs) => [...xs].sort((a, b) => b.perim - a.perim),
];

/**
 * Busca la caja más pequeña (en celdas) donde caben todos los huecos.
 * Los dedos que tocan otro hueco se mueven con él; los sueltos se colocan
 * como uno más.
 * @param {object[]} shapes
 * @param {object} userOpts opciones de la caja (holgura, pared mínima, lados abiertos…)
 * @param {{wall?:number, rotate?:boolean}} o  pared entre huecos (mm) y si se pueden girar
 * @returns {{cellsX:number, cellsY:number, shapes:object[]}|null}
 */
export function packShapes(shapes, userOpts = {}, { wall = 3, rotate = true } = {}) {
  const base = { ...DEFAULT_CUSTOM, ...userOpts };
  const half = Math.max(0, wall) / 2;

  // los dedos pegados a un hueco van con él
  const bounds = new Map(shapes.map((s) => [s.id, shapeBounds(s)]));
  const touches = (a, b) => a && b && a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
  const riders = new Map(); // id del dedo → id del hueco
  for (const s of shapes) {
    if (s.type !== 'finger') continue;
    const host = shapes.find((h) => h.type !== 'finger' && touches(bounds.get(s.id), bounds.get(h.id)));
    if (host) riders.set(s.id, host.id);
  }
  const groupOf = (h) => [h, ...shapes.filter((s) => riders.get(s.id) === h.id)];
  const movers = shapes.filter((s) => !riders.has(s.id) && bounds.get(s.id));
  if (!movers.length) return null;

  // rectángulo de cada grupo (hueco y sus dedos) en sus giros posibles
  const items = movers.map((h) => {
    const rots = rotate ? [h.rot || 0, ((h.rot || 0) + 90) % 360] : [h.rot || 0];
    const options = [];
    for (const rot of rots) {
      const group = groupOf(h).map((s) => turned(s, h, rot - (h.rot || 0)));
      const bs = group.map(shapeBounds).filter(Boolean);
      const pad = Math.max(...group.map((s) => clearanceOf(s, base))) + half;
      const b = { x0: Math.min(...bs.map((q) => q.x0)), y0: Math.min(...bs.map((q) => q.y0)), x1: Math.max(...bs.map((q) => q.x1)), y1: Math.max(...bs.map((q) => q.y1)) };
      const opt = { rot, group, b, pad, w: b.x1 - b.x0 + 2 * pad, h: b.y1 - b.y0 + 2 * pad };
      // girar un círculo no cambia nada
      if (!options.some((p) => Math.abs(p.w - opt.w) < 0.01 && Math.abs(p.h - opt.h) < 0.01)) options.push(opt);
    }
    const w = options[0].w, hh = options[0].h;
    return { id: h.id, options, area: w * hh, long: Math.max(w, hh), short: Math.min(w, hh), perim: w + hh };
  });

  const sizes = [];
  for (let cx = 1; cx <= MAX_CELLS; cx++) for (let cy = 1; cy <= MAX_CELLS; cy++) sizes.push([cx, cy]);
  // menos celdas primero; a igualdad, la forma de la caja que ya tiene, y si
  // no, la más cuadrada (y la más ancha que larga)
  const same = (a) => (a[0] === base.cellsX && a[1] === base.cellsY ? 0 : 1);
  sizes.sort((a, b) => a[0] * a[1] - b[0] * b[1] || same(a) - same(b) || Math.max(...a) - Math.max(...b) || b[0] - a[0]);

  const needArea = items.reduce((a, it) => a + it.area, 0);
  for (const [cellsX, cellsY] of sizes) {
    const d = customDimensions({ ...base, cellsX, cellsY });
    // zona útil, agrandada con media pared (el rectángulo de cada hueco ya la lleva)
    const ax0 = d.inner.x0 - half, ay0 = d.inner.y0 - half;
    const W = d.inner.x1 - d.inner.x0 + 2 * half, H = d.inner.y1 - d.inner.y0 + 2 * half;
    if (W * H + EPS < needArea) continue;
    for (const order of ORDERS) {
      const placed = maxRects(W, H, items, order);
      if (!placed) continue;
      // centra el conjunto en la caja
      const rs = [...placed.values()];
      const ux0 = Math.min(...rs.map((r) => r.x)), uy0 = Math.min(...rs.map((r) => r.y));
      const ux1 = Math.max(...rs.map((r) => r.x + r.w)), uy1 = Math.max(...rs.map((r) => r.y + r.h));
      const sx = ax0 + (W - (ux1 - ux0)) / 2 - ux0, sy = ay0 + (H - (uy1 - uy0)) / 2 - uy0;
      const moved = new Map();
      for (const [, r] of placed) {
        const { group, b, pad } = r.opt;
        const dx = r.x + sx + pad - b.x0, dy = r.y + sy + pad - b.y0;
        for (const s of group) moved.set(s.id, { ...s, x: round(s.x + dx), y: round(s.y + dy) });
      }
      return { cellsX, cellsY, shapes: shapes.map((s) => moved.get(s.id) ?? s) };
    }
  }
  return null;
}

const round = (v) => Math.round(v * 100) / 100;

/** Gira `s` `deg` grados alrededor del centro de `host` (y gira su orientación). */
function turned(s, host, deg) {
  const rot = (((s.rot || 0) + deg) % 360 + 360) % 360;
  if (!deg) return { ...s };
  if (s.id === host.id) return { ...s, rot };
  const a = (deg * Math.PI) / 180;
  const dx = s.x - host.x, dy = s.y - host.y;
  return { ...s, rot, x: host.x + dx * Math.cos(a) - dy * Math.sin(a), y: host.y + dx * Math.sin(a) + dy * Math.cos(a) };
}
