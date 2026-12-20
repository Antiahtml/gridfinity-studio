// Tarjetas de memoria (SD, microSD, CFexpress…): una fila de ranuras donde
// van de pie, o huecos donde van tumbadas con una muesca para el dedo.
//
// Medidas estándar de cada formato: l = largo (el lado de los contactos al
// otro extremo), w = ancho, t = grosor, en mm.

export const CARD_TYPES = {
  sd: { name: 'SD', l: 32, w: 24, t: 2.1, help: 'SD, SDHC y SDXC' },
  microsd: { name: 'microSD', l: 15, w: 11, t: 1, help: 'microSD, microSDHC y microSDXC' },
  minisd: { name: 'miniSD', l: 21.5, w: 20, t: 1.4, help: 'Formato antiguo' },
  cfexpressA: { name: 'CFexpress A', l: 28, w: 20, t: 2.8, help: 'Sony' },
  cfexpressB: { name: 'CFexpress B / XQD', l: 38.5, w: 29.8, t: 3.8, help: 'Nikon, Canon, Panasonic…' },
  cf: { name: 'CompactFlash', l: 43, w: 36, t: 3.3, help: 'Tipo I (las de tipo II miden 5 mm de grosor)' },
};

export const CARD_ORIENTATIONS = {
  slot: 'De pie, en ranuras',
  flat: 'Tumbadas',
};

// Holgura propia de cada ranura, por lado. Con 0,3 mm las tarjetas no entraban
// (las impresoras suelen dejar los huecos estrechos algo más pequeños):
// 0,6 mm por lado entra sin forzar y la tarjeta sigue de pie. Se puede cambiar.
export const CARD_FIT = 0.6;
const FIT_MIN = 0.1, FIT_MAX = 2;
const fitOf = (s) => {
  const v = Number(s.fit);
  return Number.isFinite(v) ? Math.min(FIT_MAX, Math.max(FIT_MIN, v)) : CARD_FIT;
};
const MAX_CARDS = 40;
const round05 = (v) => Math.round(v * 2) / 2;

/** Hueco de tarjetas nuevo. */
export function defaultCards(kind = 'sd') {
  const k = CARD_TYPES[kind] ? kind : 'sd';
  return { type: 'cards', kind: k, orient: 'slot', n: k === 'microsd' ? 8 : 6, gap: 2, fit: CARD_FIT, autoDepth: true, name: `Tarjetas ${CARD_TYPES[k].name}` };
}

/** Medidas de la tarjeta. */
export const cardDims = (s) => CARD_TYPES[s.kind] ?? CARD_TYPES.sd;

const count = (s) => Math.max(1, Math.min(MAX_CARDS, Math.round(Number(s.n) || 1)));
const gapOf = (s) => Math.max(0.8, Math.min(20, Number(s.gap) || 2));

/**
 * Hueco de una tarjeta en planta (con su holgura) y su paso.
 * De pie: con los contactos abajo, se ve el ancho × el grosor; las ranuras
 * van una detrás de otra (en Y). Tumbadas: cada tarjeta a lo largo de Y, una
 * al lado de otra (en X).
 */
function cell(s) {
  const c = cardDims(s);
  if (s.orient === 'flat') {
    const f = fitOf(s);
    const w = c.w + 2 * f, h = c.l + 2 * f;
    return { w, h, pitch: w + Math.max(gapOf(s), 1.2) };
  }
  const f = fitOf(s);
  const w = c.w + 2 * f, h = c.t + 2 * f;
  return { w, h, pitch: h + gapOf(s) };
}

/** Lo que tiene que asomar una tarjeta de pie para cogerla con dos dedos. */
export function cardGrab(s) {
  const c = cardDims(s);
  return Math.max(6, c.l * 0.4);
}

/**
 * Profundidad automática: de pie, hasta donde la tarjeta sigue asomando lo
 * justo para cogerla; tumbadas, su grosor más 1 mm. Nunca más de lo que
 * permite la caja.
 */
export function cardAutoDepth(s, maxDepth = Infinity) {
  const c = cardDims(s);
  const want = s.orient === 'flat' ? c.t + 1 : round05(c.l - cardGrab(s));
  return Math.max(0.5, Math.floor(Math.min(want, maxDepth) * 10) / 10);
}

/**
 * Piezas del contorno en coordenadas locales: un rectángulo por tarjeta y,
 * tumbadas, una muesca redonda para el dedo en el borde delantero de cada una.
 * @returns {({kind:'rect',x0,y0,x1,y1,r}|{kind:'circle',cx,cy,d})[]}
 */
export function cardParts(s) {
  const n = count(s);
  const { w, h, pitch } = cell(s);
  const parts = [];
  if (s.orient === 'flat') {
    const span = (n - 1) * pitch;
    const d = Math.min(18, w * 0.75);
    for (let i = 0; i < n; i++) {
      const cx = -span / 2 + i * pitch;
      parts.push({ kind: 'rect', x0: cx - w / 2, y0: -h / 2, x1: cx + w / 2, y1: h / 2, r: 1 });
      parts.push({ kind: 'circle', cx, cy: -h / 2, d });
    }
    return parts;
  }
  const span = (n - 1) * pitch;
  for (let i = 0; i < n; i++) {
    const cy = -span / 2 + i * pitch;
    parts.push({ kind: 'rect', x0: -w / 2, y0: cy - h / 2, x1: w / 2, y1: cy + h / 2, r: Math.min(0.5, h / 2 - 0.05) });
  }
  return parts;
}

/**
 * Las tarjetas en 3D (para verlas semitransparentes dentro de la caja):
 * un bloque por tarjeta, apoyado en el fondo de su ranura. z relativa al fondo.
 */
export function cardGhostParts(s) {
  const c = cardDims(s);
  const n = count(s);
  const { pitch } = cell(s);
  const span = (n - 1) * pitch;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = -span / 2 + i * pitch;
    if (s.orient === 'flat') out.push({ kind: 'box', x: p, y: 0, z: c.t / 2, sx: c.w, sy: c.l, sz: c.t, r: Math.min(1, c.t / 2 - 0.05) });
    else out.push({ kind: 'box', x: 0, y: p, z: c.l / 2, sx: c.w, sy: c.t, sz: c.l, r: Math.min(1, c.t / 2 - 0.05) });
  }
  return out;
}

/** Medidas de una ranura o hueco, con su holgura. */
export function cardCell(s) {
  const { w, h } = cell(s);
  return { w, h, n: count(s) };
}

/** Resumen corto: «6 × SD · de pie, en ranuras». */
export function cardSummary(s, fmt = (v) => String(v)) {
  const c = cardDims(s);
  return `${count(s)} × ${c.name} (${fmt(c.l)} × ${fmt(c.w)} × ${fmt(c.t)} mm) · ${CARD_ORIENTATIONS[s.orient === 'flat' ? 'flat' : 'slot'].toLowerCase()}`;
}

/** Limpia un hueco de tarjetas leído de un archivo. */
export function sanitizeCards(s, NUM) {
  return {
    kind: CARD_TYPES[s.kind] ? s.kind : 'sd',
    orient: s.orient === 'flat' ? 'flat' : 'slot',
    n: Math.round(NUM(s.n, 1, MAX_CARDS) ?? 6),
    gap: NUM(s.gap, 0.8, 20) ?? 2,
    fit: NUM(s.fit, FIT_MIN, FIT_MAX) ?? CARD_FIT,
    autoDepth: s.autoDepth !== false,
  };
}

export const CARD_LIMITS = { MAX_CARDS, FIT_MIN, FIT_MAX };
