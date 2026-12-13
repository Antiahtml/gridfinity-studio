// Cálculo de la distribución de la rejilla: cuántas celdas caben, relleno
// sobrante y cómo dividirla en piezas que quepan en la cama de la impresora.
// Lógica pura (sin geometría), para poder probarla fácilmente.

import { PITCH } from './spec.js';

/**
 * @typedef {Object} LayoutParams
 * @property {'drawer'|'cells'} mode
 * @property {number} drawerWidth   ancho interior del cajón (X), mm
 * @property {number} drawerDepth   fondo interior del cajón (Y), mm
 * @property {number} clearance     holgura por cada lado entre rejilla y cajón, mm
 * @property {number} cellsX        celdas en X (modo 'cells')
 * @property {number} cellsY        celdas en Y (modo 'cells')
 * @property {'center'|'start'|'end'} alignX  dónde va el relleno en X
 * @property {'center'|'start'|'end'} alignY  dónde va el relleno en Y
 * @property {number} bedX          tamaño de cama X, mm
 * @property {number} bedY          tamaño de cama Y, mm
 * @property {number} bedMargin     margen a dejar en la cama, mm (total, no por lado)
 * @property {boolean} fillPadding  rellenar el sobrante del cajón para que la rejilla no se mueva
 * @property {'attached'|'separate'} fillMode  relleno pegado a la rejilla o como piezas aparte
 */

export const DEFAULT_LAYOUT = {
  mode: 'drawer',
  drawerWidth: 400,
  drawerDepth: 300,
  clearance: 0.5,
  cellsX: 4,
  cellsY: 3,
  alignX: 'center',
  alignY: 'center',
  bedX: 256,
  bedY: 256,
  bedMargin: 6,
  fillPadding: true,
  fillMode: 'attached',
};

/** Ancho mínimo de una tira de relleno aparte para que se pueda imprimir. */
export const MIN_SPACER_WIDTH = 1.2;

const round2 = (v) => Math.round(v * 100) / 100;

function splitPadding(remainder, align) {
  if (remainder <= 0) return [0, 0];
  if (align === 'start') return [remainder, 0];
  if (align === 'end') return [0, remainder];
  return [remainder / 2, remainder / 2];
}

/**
 * Reparte n celdas en el menor número de piezas cuyo ancho (celdas + relleno
 * de borde) no supere `limit`. Equilibra el ancho físico de las piezas.
 * Devuelve un array con las celdas de cada pieza, o null si es imposible.
 */
export function splitAxis(n, padStart, padEnd, limit) {
  for (let k = 1; k <= n; k++) {
    const pads = Array.from({ length: k }, (_, i) => (i === 0 ? padStart : 0) + (i === k - 1 ? padEnd : 0));
    const caps = pads.map((p) => Math.floor((limit - p + 1e-9) / PITCH));
    if (caps.some((c) => c < 1)) continue;
    if (caps.reduce((a, b) => a + b, 0) < n) continue;

    const counts = new Array(k).fill(0);
    for (let c = 0; c < n; c++) {
      // da la siguiente celda a la pieza más estrecha que aún tenga sitio
      let best = -1;
      for (let i = 0; i < k; i++) {
        if (counts[i] >= caps[i]) continue;
        const w = counts[i] * PITCH + pads[i];
        if (best < 0 || w < counts[best] * PITCH + pads[best]) best = i;
      }
      counts[best]++;
    }
    return Math.abs(padStart - padEnd) < 1e-6 ? symmetrize(counts, caps) : counts;
  }
  return null;
}

/**
 * Si los dos extremos llevan el mismo relleno, reordena el reparto para que
 * sea simétrico (p. ej. 4·4·4·4·3 → 4·4·3·4·4). Así las piezas de un lado y
 * del otro son iguales (giradas) y hay menos tipos distintos que imprimir.
 */
export function symmetrize(counts, caps) {
  const k = counts.length;
  if (k < 2) return counts;
  const freq = new Map();
  for (const c of counts) freq.set(c, (freq.get(c) ?? 0) + 1);
  const odd = [...freq].filter(([, f]) => f % 2 === 1).map(([v]) => v);
  if (odd.length > (k % 2)) return counts; // no se puede hacer capicúa
  const out = new Array(k);
  let lo = 0, hi = k - 1;
  // parejas de menor a mayor desde fuera hacia dentro (los extremos llevan el relleno)
  for (const v of [...freq.keys()].sort((a, b) => a - b)) {
    for (let f = Math.floor(freq.get(v) / 2); f > 0; f--) {
      out[lo++] = v;
      out[hi--] = v;
    }
  }
  if (odd.length) out[lo] = odd[0];
  return out.every((c, i) => c <= caps[i]) ? out : counts;
}

function axis(n, padStart, padEnd, limit) {
  const counts = splitAxis(n, padStart, padEnd, limit);
  if (!counts) return null;
  const segs = [];
  let c = 0;
  counts.forEach((cnt, i) => {
    const first = i === 0;
    const last = i === counts.length - 1;
    const s = {
      c0: c,
      c1: c + cnt,
      padStart: first ? padStart : 0,
      padEnd: last ? padEnd : 0,
      outerStart: first,
      outerEnd: last,
    };
    s.min = s.c0 * PITCH - s.padStart;
    s.max = s.c1 * PITCH + s.padEnd;
    segs.push(s);
    c += cnt;
  });
  return segs;
}

const ROW_NAMES = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** Calcula la distribución completa de la rejilla. */
export function computeLayout(input) {
  const p = { ...DEFAULT_LAYOUT, ...input };
  const warnings = [];
  let cellsX, cellsY, padL, padR, padF, padB, outerW, outerD;

  if (p.mode === 'drawer') {
    const usableW = p.drawerWidth - 2 * p.clearance;
    const usableD = p.drawerDepth - 2 * p.clearance;
    cellsX = Math.floor((usableW + 1e-9) / PITCH);
    cellsY = Math.floor((usableD + 1e-9) / PITCH);
    if (cellsX < 1 || cellsY < 1) {
      return { error: `El cajón es demasiado pequeño: hace falta al menos ${PITCH + 2 * p.clearance} mm por lado.` };
    }
    [padL, padR] = splitPadding(usableW - cellsX * PITCH, p.alignX);
    [padF, padB] = splitPadding(usableD - cellsY * PITCH, p.alignY);
    outerW = usableW;
    outerD = usableD;
  } else {
    cellsX = Math.max(1, Math.round(p.cellsX));
    cellsY = Math.max(1, Math.round(p.cellsY));
    padL = padR = padF = padB = 0;
    outerW = cellsX * PITCH;
    outerD = cellsY * PITCH;
  }

  [padL, padR, padF, padB] = [padL, padR, padF, padB].map(round2);
  // Relleno pegado: forma parte de las piezas de la rejilla.
  // Relleno aparte: la rejilla son solo celdas y el relleno va en tiras sueltas.
  // Sin relleno: la rejilla son solo celdas y queda suelta en el cajón.
  const anyFill = p.mode === 'drawer' && p.fillPadding !== false;
  const separate = anyFill && p.fillMode === 'separate';
  const fill = anyFill && !separate;
  const fillMode = !anyFill ? 'none' : separate ? 'separate' : 'attached';
  const es = (v) => String(v).replace('.', ',');
  const thin = (a, b) => fill && ((a > 0 && a < 1.5) || (b > 0 && b < 1.5));
  if (thin(padL, padR)) {
    warnings.push(`El relleno a lo ancho mide solo ${es(Math.min(padL || Infinity, padR || Infinity))} mm por lado y quedará muy fino. Ponlo todo a un lado (Izquierda/Derecha) o aumenta la holgura.`);
  }
  if (thin(padF, padB)) {
    warnings.push(`El relleno a lo largo mide solo ${es(Math.min(padF || Infinity, padB || Infinity))} mm por lado y quedará muy fino. Ponlo todo a un lado (Delante/Detrás) o aumenta la holgura.`);
  }

  // Probamos la cama en las dos orientaciones y nos quedamos con la que da menos piezas.
  const limX = p.bedX - p.bedMargin;
  const limY = p.bedY - p.bedMargin;
  const [fL, fR, fF, fB] = fill ? [padL, padR, padF, padB] : [0, 0, 0, 0];
  const options = [
    { rotated: false, xs: axis(cellsX, fL, fR, limX), ys: axis(cellsY, fF, fB, limY) },
    { rotated: true, xs: axis(cellsX, fL, fR, limY), ys: axis(cellsY, fF, fB, limX) },
  ].filter((o) => o.xs && o.ys);

  if (!options.length) {
    return { error: 'El relleno sobrante no cabe en la cama de la impresora. Prueba a repartir el relleno entre los dos lados (alinear al centro).' };
  }
  options.sort((a, b) => a.xs.length * a.ys.length - b.xs.length * b.ys.length);
  const best = options[0];

  const pieces = [];
  best.ys.forEach((sy, row) => {
    best.xs.forEach((sx, col) => {
      pieces.push({
        id: `${ROW_NAMES[row % 26]}${col + 1}`,
        row,
        col,
        cellsX: sx.c1 - sx.c0,
        cellsY: sy.c1 - sy.c0,
        c0: sx.c0,
        c1: sx.c1,
        r0: sy.c0,
        r1: sy.c1,
        x0: round2(sx.min),
        x1: round2(sx.max),
        y0: round2(sy.min),
        y1: round2(sy.max),
        width: round2(sx.max - sx.min),
        depth: round2(sy.max - sy.min),
        // esquinas redondeadas solo donde la pieza toca el borde exterior del conjunto
        corners: {
          frontLeft: sx.outerStart && sy.outerStart,
          frontRight: sx.outerEnd && sy.outerStart,
          backRight: sx.outerEnd && sy.outerEnd,
          backLeft: sx.outerStart && sy.outerEnd,
        },
        rotateOnBed: best.rotated,
      });
    });
  });

  const spacers = separate
    ? computeSpacers({ cellsX, cellsY, padL, padR, padF, padB, limX, limY, warnings })
    : [];
  if (spacers.error) return { error: spacers.error };

  return {
    params: p,
    cellsX,
    cellsY,
    padding: { left: padL, right: padR, front: padF, back: padB },
    filled: fill,
    fillMode,
    spacers,
    outer: { x0: -padL, y0: -padF, width: round2(outerW), depth: round2(outerD) },
    grid: { cols: best.xs.length, rows: best.ys.length },
    pieces,
    warnings,
  };
}

const SIDE_NAMES = { front: 'delantero', back: 'trasero', left: 'izquierdo', right: 'derecho' };

/**
 * Tiras de relleno como piezas aparte. Las tiras delantera y trasera ocupan todo
 * el ancho (incluidas las esquinas); las laterales, solo el fondo de la rejilla.
 * Si una tira no cabe en la cama, se parte en tramos iguales.
 */
export function computeSpacers({ cellsX, cellsY, padL, padR, padF, padB, limX, limY, warnings }) {
  const gw = cellsX * PITCH;
  const gd = cellsY * PITCH;
  const usable = (v) => v >= MIN_SPACER_WIDTH;
  const es = (v) => String(v).replace('.', ',');

  for (const [side, v] of [['front', padF], ['back', padB], ['left', padL], ['right', padR]]) {
    if (v > 0 && !usable(v)) {
      warnings.push(`El relleno ${SIDE_NAMES[side]} mide solo ${es(v)} mm: es demasiado fino para imprimirlo aparte y no se genera. Ponlo todo a un lado o aumenta la holgura.`);
    }
  }

  const hasF = usable(padF), hasB = usable(padB), hasL = usable(padL), hasR = usable(padR);
  const strips = [];
  if (hasF) strips.push({ side: 'front', x0: -padL, x1: gw + padR, y0: -padF, y1: 0, along: 'x' });
  if (hasB) strips.push({ side: 'back', x0: -padL, x1: gw + padR, y0: gd, y1: gd + padB, along: 'x' });
  if (hasL) strips.push({ side: 'left', x0: -padL, x1: 0, y0: hasF ? 0 : -padF, y1: hasB ? gd : gd + padB, along: 'y' });
  if (hasR) strips.push({ side: 'right', x0: gw, x1: gw + padR, y0: hasF ? 0 : -padF, y1: hasB ? gd : gd + padB, along: 'y' });

  const out = [];
  const maxLen = Math.max(limX, limY);
  for (const st of strips) {
    const len = st.along === 'x' ? st.x1 - st.x0 : st.y1 - st.y0;
    const thick = st.along === 'x' ? st.y1 - st.y0 : st.x1 - st.x0;
    if (thick > Math.min(limX, limY) && len > Math.min(limX, limY)) {
      return { error: 'Una tira de relleno no cabe en la cama de la impresora.' };
    }
    const n = Math.max(1, Math.ceil((len - 1e-9) / maxLen));
    const seg = len / n;
    for (let i = 0; i < n; i++) {
      const a = (st.along === 'x' ? st.x0 : st.y0) + i * seg;
      const b = a + seg;
      const box = st.along === 'x'
        ? { x0: a, x1: b, y0: st.y0, y1: st.y1 }
        : { x0: st.x0, x1: st.x1, y0: a, y1: b };
      // esquinas exteriores del conjunto (el contorno del cajón)
      const xMin = -padL, xMax = gw + padR, yMin = -padF, yMax = gd + padB;
      const at = (x, y) => Math.abs(x - (x < gw / 2 ? xMin : xMax)) < 1e-6 && Math.abs(y - (y < gd / 2 ? yMin : yMax)) < 1e-6;
      const w = box.x1 - box.x0, d = box.y1 - box.y0;
      const fitsFlat = w <= limX + 1e-9 && d <= limY + 1e-9;
      out.push({
        kind: 'spacer',
        side: st.side,
        id: `R${out.length + 1}`,
        segment: i,
        segments: n,
        x0: round2(box.x0), x1: round2(box.x1), y0: round2(box.y0), y1: round2(box.y1),
        width: round2(w),
        depth: round2(d),
        corners: {
          frontLeft: at(box.x0, box.y0),
          frontRight: at(box.x1, box.y0),
          backRight: at(box.x1, box.y1),
          backLeft: at(box.x0, box.y1),
        },
        rotateOnBed: !fitsFlat,
      });
    }
  }
  return out;
}
