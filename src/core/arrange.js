// Colocar huecos como en un programa de diseño: guías magnéticas, distancias
// entre huecos y paredes, alinear y distribuir.
//
// Todo trabaja con cajas envolventes { x0, y0, x1, y1 } en mm de la caja
// (X hacia la derecha, Y hacia el fondo). Las funciones son puras: devuelven
// desplazamientos y el editor los aplica.

const EPS = 1e-6;
const AXES = { x: ['x0', 'x1', 'y0', 'y1'], y: ['y0', 'y1', 'x0', 'x1'] };
const r2 = (v) => Math.round(v * 100) / 100;

/** Caja que envuelve varias. */
export function unionBounds(list) {
  if (!list.length) return null;
  return {
    x0: Math.min(...list.map((b) => b.x0)), y0: Math.min(...list.map((b) => b.y0)),
    x1: Math.max(...list.map((b) => b.x1)), y1: Math.max(...list.map((b) => b.y1)),
  };
}

export const moveBounds = (b, dx, dy) => ({ x0: b.x0 + dx, y0: b.y0 + dy, x1: b.x1 + dx, y1: b.y1 + dy });

/** Cuánto se solapan dos cajas en el eje perpendicular a `axis`. */
function overlap(a, b, axis) {
  const [, , p0, p1] = AXES[axis];
  return Math.min(a[p1], b[p1]) - Math.max(a[p0], b[p0]);
}

/** Separaciones que ya hay entre pares de huecos vecinos (para la equidistancia). */
function existingGaps(others, axis) {
  const [a0, a1] = AXES[axis];
  const gaps = [];
  for (const a of others) {
    for (const b of others) {
      if (a === b || overlap(a, b, axis) <= 0) continue;
      const g = b[a0] - a[a1];
      if (g <= EPS) continue;
      // solo vecinos: nada en medio
      const between = others.some((c) => c !== a && c !== b && overlap(a, c, axis) > 0 && c[a0] >= a[a1] - EPS && c[a1] <= b[a0] + EPS);
      if (!between) gaps.push(g);
    }
  }
  return gaps;
}

/**
 * Imán: ajusta el desplazamiento de lo que se mueve para que sus bordes o su
 * centro coincidan con los de otros huecos o de la caja, o para que quede a la
 * misma distancia de un vecino que la que ya hay entre otros dos.
 *
 * @param {{x0,y0,x1,y1}} moving  caja de lo que se mueve, ya desplazada
 * @param {{x0,y0,x1,y1}[]} others cajas de los demás huecos
 * @param {{x0,y0,x1,y1}} area    zona útil de la caja (sin la pared mínima)
 * @param {number} threshold       distancia máxima a la que atrae (mm)
 * @returns {{dx:number, dy:number, guides:{axis:'x'|'y', at:number, from:number, to:number}[], equal:{axis:string, gap:number}[]}}
 */
export function snapMove(moving, others, area, threshold) {
  const out = { dx: 0, dy: 0, guides: [], equal: [] };
  for (const axis of ['x', 'y']) {
    const [a0, a1, p0, p1] = AXES[axis];
    const mine = [moving[a0], (moving[a0] + moving[a1]) / 2, moving[a1]];
    const targets = [area[a0], (area[a0] + area[a1]) / 2, area[a1]];
    for (const o of others) targets.push(o[a0], (o[a0] + o[a1]) / 2, o[a1]);
    let best = null;
    for (const t of targets) {
      for (const m of mine) {
        const d = t - m;
        if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d) - EPS)) best = { d, kind: 'line' };
      }
    }
    // misma separación que la que ya hay entre otros dos
    const gaps = existingGaps(others, axis);
    for (const o of others) {
      if (overlap(moving, o, axis) <= 0) continue;
      for (const g of gaps) {
        const cands = [o[a1] + g - moving[a0], o[a0] - g - moving[a1]];
        for (const d of cands) {
          if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.d) - EPS)) best = { d, kind: 'gap', gap: g };
        }
      }
    }
    if (!best) continue;
    out[axis === 'x' ? 'dx' : 'dy'] = best.d;
    if (best.kind === 'gap') { out.equal.push({ axis, gap: best.gap }); continue; }
    // guías: todas las líneas que coinciden tras ajustar
    const snapped = moveBounds(moving, axis === 'x' ? best.d : 0, axis === 'y' ? best.d : 0);
    const pts = [snapped[a0], (snapped[a0] + snapped[a1]) / 2, snapped[a1]];
    const boxes = [{ ...area, isArea: true }, ...others];
    for (const at of pts) {
      const hits = boxes.filter((b) => [b[a0], (b[a0] + b[a1]) / 2, b[a1]].some((v) => Math.abs(v - at) < 1e-4));
      if (!hits.length) continue;
      const span = [snapped, ...hits.filter((h) => !h.isArea)];
      const from = hits.some((h) => h.isArea) ? area[p0] : Math.min(...span.map((b) => b[p0]));
      const to = hits.some((h) => h.isArea) ? area[p1] : Math.max(...span.map((b) => b[p1]));
      if (!out.guides.some((g) => g.axis === axis && Math.abs(g.at - at) < 1e-4)) out.guides.push({ axis, at, from, to });
    }
  }
  return out;
}

/**
 * Distancias desde una caja hasta lo más cercano en cada dirección: otro hueco
 * que esté enfrente o, si no hay, el borde exterior de la caja.
 * @param {{x0,y0,x1,y1}} b
 * @param {{x0,y0,x1,y1}[]} others
 * @param {{x0,y0,x1,y1}} box  borde exterior de la caja (0, 0, ancho, fondo)
 * @returns {{dir:'left'|'right'|'front'|'back', gap:number, toWall:boolean, line:[number,number,number,number], other:object|null}[]}
 */
export function measureGaps(b, others, box) {
  const res = [];
  const dirs = [
    ['left', 'x', -1], ['right', 'x', 1], ['front', 'y', -1], ['back', 'y', 1],
  ];
  for (const [dir, axis, sg] of dirs) {
    const [a0, a1, p0, p1] = AXES[axis];
    const edge = sg > 0 ? b[a1] : b[a0];
    let best = null;
    for (const o of others) {
      const ov = overlap(b, o, axis);
      if (ov <= EPS) continue;
      const g = sg > 0 ? o[a0] - edge : edge - o[a1];
      if (g < -EPS) continue; // se solapan o está detrás
      if (!best || g < best.g) best = { g, o };
    }
    const toWall = !best;
    const gap = toWall ? (sg > 0 ? box[a1] - edge : edge - box[a0]) : best.g;
    if (gap <= EPS) continue;
    // la línea va por el medio de la parte que se ven de frente
    const lo = toWall ? b[p0] : Math.max(b[p0], best.o[p0]);
    const hi = toWall ? b[p1] : Math.min(b[p1], best.o[p1]);
    const mid = (lo + hi) / 2;
    const far = edge + sg * gap;
    const line = axis === 'x' ? [edge, mid, far, mid] : [mid, edge, mid, far];
    res.push({ dir, gap: r2(gap), toWall, line, other: best?.o ?? null });
  }
  return res;
}

/**
 * Grupos de cajas que están una al lado de otra en `axis` (se solapan en el eje
 * perpendicular, directa o encadenadamente): al alinear en `axis` se mueven
 * juntas, para no montarse unas encima de otras.
 */
function lanes(list, axis) {
  const [, , p0, p1] = AXES[axis];
  const order = list.map((b, i) => i).sort((i, j) => list[i][p0] - list[j][p0]);
  const groups = [];
  let cur = null, end = -Infinity;
  for (const i of order) {
    if (cur && list[i][p0] < end - EPS) { cur.push(i); end = Math.max(end, list[i][p1]); }
    else { cur = [i]; groups.push(cur); end = list[i][p1]; }
  }
  return groups;
}

/**
 * Alinear. `mode`: left | hcenter | right | front | vcenter | back.
 * `to`: 'each' alinea con la caja que envuelve a todos (como en Illustrator);
 * 'box', con la zona útil de la caja.
 * Los huecos que están uno al lado del otro en ese eje (en la misma fila para
 * alinear en horizontal, en la misma columna para alinear en vertical) se
 * mueven juntos, como un bloque; los demás, cada uno por su cuenta. Así una
 * columna de discos se centra entera en horizontal y, en vertical, se centra
 * sin que los discos se monten unos encima de otros.
 * @returns {{dx:number, dy:number}[]} un desplazamiento por caja
 */
export function align(list, mode, to = 'each', area = null) {
  if (!list.length) return [];
  const axis = ['left', 'hcenter', 'right'].includes(mode) ? 'x' : 'y';
  const [a0, a1] = AXES[axis];
  const where = { left: 0, front: 0, hcenter: 0.5, vcenter: 0.5, right: 1, back: 1 }[mode];
  const pos = (b) => b[a0] + (b[a1] - b[a0]) * where;
  const ref = pos(to === 'box' ? area : unionBounds(list));
  const out = list.map(() => ({ dx: 0, dy: 0 }));
  for (const lane of lanes(list, axis)) {
    const shift = ref - pos(unionBounds(lane.map((i) => list[i])));
    for (const i of lane) out[i] = axis === 'x' ? { dx: shift, dy: 0 } : { dx: 0, dy: shift };
  }
  return out;
}

/**
 * Repartir en un eje, en el orden en que están.
 *  - mode 'equal': mismas separaciones, sin mover el primero ni el último.
 *  - mode 'gap': separación fija `gap` (mm), empezando por el primero.
 *  - mode 'fill': mismas separaciones entre huecos y también con las paredes
 *    de la zona útil `area`.
 * @returns {{dx:number, dy:number}[]} un desplazamiento por caja (en el orden de entrada)
 */
export function distribute(list, axis, { mode = 'equal', gap = 0, area = null } = {}) {
  const [a0, a1] = AXES[axis];
  const order = list.map((b, i) => ({ b, i })).sort((p, q) => (p.b[a0] + p.b[a1]) - (q.b[a0] + q.b[a1]));
  const sizes = order.map(({ b }) => b[a1] - b[a0]);
  const sum = sizes.reduce((a, v) => a + v, 0);
  const n = order.length;
  let start, g;
  if (mode === 'fill') {
    g = (area[a1] - area[a0] - sum) / (n + 1);
    start = area[a0] + g;
  } else if (mode === 'gap') {
    g = gap;
    start = order[0].b[a0];
  } else {
    if (n < 3) return list.map(() => ({ dx: 0, dy: 0 }));
    g = (order[n - 1].b[a1] - order[0].b[a0] - sum) / (n - 1);
    start = order[0].b[a0];
  }
  const out = new Array(n);
  let at = start;
  order.forEach(({ b, i }, k) => {
    const v = at - b[a0];
    out[i] = axis === 'x' ? { dx: v, dy: 0 } : { dx: 0, dy: v };
    at += sizes[k] + g;
  });
  return out;
}
