// «Aprovechar el espacio libre»: busca el rectángulo más grande que cabe en
// lo que queda de la caja, dejando la pared pedida con los demás huecos.
//
// Se cuadricula la zona útil (cada 0,5 mm) y se marca qué casillas quedan a
// más de «pared + holgura» del contorno real de cada hueco (no de su caja
// envolvente: junto a un círculo se aprovechan las esquinas). Sobre esas
// casillas se busca el mayor rectángulo con el método del histograma.

import { customDimensions, shapeParts, DEFAULT_CUSTOM } from './custom.js';

/** Holgura de cada hueco (las tarjetas llevan la suya dentro del contorno). */
const clearanceOf = (s, o) => (s.type === 'cards' ? 0 : o.clearance);

function inside(p, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

function distToPoly(p, poly) {
  if (inside(p, poly)) return 0;
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j], [bx, by] = poly[i];
    const dx = bx - ax, dy = by - ay;
    const L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / L)) : 0;
    best = Math.min(best, Math.hypot(p[0] - ax - t * dx, p[1] - ay - t * dy));
  }
  return best;
}

/**
 * El mayor hueco rectangular que cabe en el espacio libre.
 * @param {object[]} shapes huecos que ya hay
 * @param {object} userOpts opciones de la caja
 * @param {{wall?:number, res?:number, min?:number}} o  pared con los demás huecos (mm),
 *   paso de la cuadrícula y lado mínimo para que merezca la pena
 * @returns {{x:number, y:number, w:number, h:number}|null} medidas del hueco (sin holgura), centro en la caja
 */
export function largestFreeRect(shapes, userOpts = {}, { wall = 3, res = 0.5, min = 5 } = {}) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const d = customDimensions(o);
  const { x0, y0, x1, y1 } = d.inner;
  const step = (x1 - x0) * (y1 - y0) / (res * res) > 2.5e6 ? 1 : res;
  const nx = Math.floor((x1 - x0) / step), ny = Math.floor((y1 - y0) / step);
  if (nx <= 0 || ny <= 0) return null;
  const free = new Uint8Array(nx * ny).fill(1);
  // el centro de una casilla libre está lo bastante lejos para que lo esté toda ella
  const slack = step * Math.SQRT1_2;
  const cNew = o.clearance;
  for (const s of shapes) {
    const parts = shapeParts(s, 4);
    if (!parts.length) continue;
    const gap = Math.max(0, wall) + clearanceOf(s, o) + slack;
    const pts = parts.flat();
    const bx0 = Math.min(...pts.map((p) => p[0])) - gap, bx1 = Math.max(...pts.map((p) => p[0])) + gap;
    const by0 = Math.min(...pts.map((p) => p[1])) - gap, by1 = Math.max(...pts.map((p) => p[1])) + gap;
    const i0 = Math.max(0, Math.floor((bx0 - x0) / step)), i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / step));
    const j0 = Math.max(0, Math.floor((by0 - y0) / step)), j1 = Math.min(ny - 1, Math.ceil((by1 - y0) / step));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const k = j * nx + i;
        if (!free[k]) continue;
        const p = [x0 + (i + 0.5) * step, y0 + (j + 0.5) * step];
        if (parts.some((poly) => distToPoly(p, poly) < gap)) free[k] = 0;
      }
    }
  }
  // mayor rectángulo de casillas libres (histograma por filas)
  const hist = new Int32Array(nx);
  let best = null;
  const score = (w, h) => {
    // el hueco real pierde la holgura por cada lado
    const rw = w * step - 2 * cNew, rh = h * step - 2 * cNew;
    return rw >= min && rh >= min ? rw * rh : -1;
  };
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) hist[i] = free[j * nx + i] ? hist[i] + 1 : 0;
    const stack = [];
    for (let i = 0; i <= nx; i++) {
      const hgt = i < nx ? hist[i] : 0;
      let start = i;
      while (stack.length && stack[stack.length - 1][1] >= hgt) {
        const [si, sh] = stack.pop();
        const a = score(i - si, sh);
        if (sh > 0 && a > 0 && (!best || a > best.a)) best = { a, i0: si, i1: i, j0: j - sh + 1, j1: j + 1 };
        start = si;
      }
      stack.push([start, hgt]);
    }
  }
  if (!best) return null;
  const r1 = (v) => Math.floor(v * 10 + 1e-6) / 10;
  const w = r1((best.i1 - best.i0) * step - 2 * cNew), h = r1((best.j1 - best.j0) * step - 2 * cNew);
  const cx = x0 + ((best.i0 + best.i1) / 2) * step, cy = y0 + ((best.j0 + best.j1) / 2) * step;
  const r2 = (v) => Math.round(v * 100) / 100;
  return { x: r2(cx), y: r2(cy), w, h };
}
