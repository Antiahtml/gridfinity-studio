// Cajas a medida: un bloque macizo con base Gridfinity del que se restan
// huecos con la forma de los objetos.
//
// Coordenadas de las formas: milímetros, con el origen en la esquina
// delantera izquierda del contorno EXTERIOR de la caja (X hacia la derecha,
// Y hacia el fondo). Cada forma tiene un centro (x, y) y un giro (rot, en grados).

import { PITCH, HEIGHT_UNIT, BIN_CLEARANCE, BIN_CORNER_RADIUS, BIN_FOOT_HEIGHT, LIP_PROFILE } from './spec.js';
import { buildBin, binDimensions, DEFAULT_BIN } from './bin.js';
import {
  photoParts, PHOTO_TYPES, ORIENTATIONS, CAMERA_TYPES, LENS_TYPES, lensSections, lensSteps, withLensTotals, cameraAccessories,
  usesSaddles, lensSaddles, lensStops, stopEnds,
} from './photo.js';

export const DEFAULT_CUSTOM = {
  cellsX: 2,
  cellsY: 1,
  heightUnits: 4,
  lip: true,
  magnets: false,
  magnetDiameter: 6.5,
  magnetDepth: 2.4,
  clearance: 0.5, // holgura alrededor de cada objeto, por lado
  wall: 1.6, // grosor mínimo de pared que se respeta alrededor de los huecos
  floor: 1.2, // suelo mínimo bajo el hueco más profundo
  // lados sin pared: los huecos pueden llegar al borde y salir de la caja
  open: { front: false, back: false, left: false, right: false },
  // si en la caja solo hay objetivos sobre sillas, la caja va vacía (suelo,
  // sillas y topes) con un borde bajo de `rimUnits` unidades y sin labio
  lightBox: true,
  rimUnits: 2,
  quality: 8,
};

const LIGHT_GAP = 3; // en la caja vacía, hueco entre el objetivo y el suelo

/** ¿La caja se hace vacía, con borde bajo? Solo si todo lo que lleva son objetivos sobre sillas. */
export function isLightBox(userOpts, shapes) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  return !!o.lightBox && shapes.some(usesSaddles) && shapes.every((s) => usesSaddles(s) || s.type === 'finger');
}

export const SIDES = { front: 'delante', back: 'detrás', left: 'izquierda', right: 'derecha' };
const OUTSIDE = 30; // cuánto se prolonga la zona permitida por un lado abierto

/** Retranqueo de cada lado respecto al borde exterior (negativo = abierto, sale de la caja). */
function sideInsets(o, inset) {
  const open = o.open ?? {};
  return {
    left: open.left ? -OUTSIDE : inset,
    right: open.right ? -OUTSIDE : inset,
    front: open.front ? -OUTSIDE : inset,
    back: open.back ? -OUTSIDE : inset,
  };
}

/** Contorno redondeado entre dos esquinas (en coordenadas de la caja). */
function boundsRect(x0, y0, x1, y1, r, quality) {
  return roundedRect(x1 - x0, y1 - y0, r, quality).map(([x, y]) => [x + (x0 + x1) / 2, y + (y0 + y1) / 2]);
}

export const SHAPE_TYPES = {
  rect: 'Rectángulo',
  circle: 'Círculo',
  polygon: 'Forma libre',
  finger: 'Hueco para el dedo',
  ...PHOTO_TYPES,
};

const isPhoto = (s) => s.type === 'camera' || s.type === 'lens';

/** Formas de ejemplo para que el editor no empiece vacío. */
export function exampleShapes() {
  return [
    { id: 's1', type: 'rect', name: 'Destornillador', x: 25, y: 20.75, w: 42, h: 14, r: 3, rot: 0, depth: 14 },
    { id: 's2', type: 'circle', name: 'Cinta', x: 64, y: 20.75, d: 28, rot: 0, depth: 10 },
    { id: 's3', type: 'finger', name: 'Dedo', x: 25, y: 27.5, d: 18, rot: 0, depth: 10 },
  ];
}

let nextId = 1;
/** Id único para una forma nueva (no repite los de `shapes`). */
export function newShapeId(shapes = []) {
  const used = new Set(shapes.map((s) => s.id));
  let id;
  do id = `s${Date.now().toString(36)}${(nextId++).toString(36)}`; while (used.has(id));
  return id;
}

// ---------- contornos ----------

function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

/** Puntos de un rectángulo redondeado centrado en el origen (antihorario). */
function roundedRect(w, h, r, quality) {
  const rr = Math.max(0, Math.min(r || 0, w / 2 - 0.01, h / 2 - 0.01));
  const ax = w / 2 - rr, ay = h / 2 - rr;
  if (rr <= 0.01) return [[ax, -ay], [ax, ay], [-ax, ay], [-ax, -ay]].map(([x, y]) => [x, y]);
  const pts = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= quality; i++) {
      const a = (q + i / quality) * (Math.PI / 2);
      pts.push([sx * ax + rr * Math.cos(a), sy * ay + rr * Math.sin(a)]);
    }
  });
  return pts;
}

function circlePts(d, quality) {
  const n = Math.max(24, quality * 6);
  const r = d / 2;
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [r * Math.cos(a), r * Math.sin(a)];
  });
}

/** Piezas del contorno en coordenadas locales (sin giro ni desplazamiento). */
function localParts(s, quality) {
  if (s.type === 'rect') return [roundedRect(s.w, s.h, s.r, quality)];
  if (s.type === 'circle' || s.type === 'finger') return [circlePts(s.d, quality)];
  if (isPhoto(s)) {
    return photoParts(s)
      .filter((p) => (p.kind === 'circle' ? p.d > 0.1 : p.x1 - p.x0 > 0.1 && p.y1 - p.y0 > 0.1))
      .map((p) => (p.kind === 'circle'
        ? circlePts(p.d, quality).map(([x, y]) => [x + p.cx, y + p.cy])
        : boundsRect(p.x0, p.y0, p.x1, p.y1, p.r, quality)));
  }
  return [(s.points ?? []).map(([x, y]) => [x, y])];
}

/**
 * Contorno de la forma en coordenadas de la caja (sin holgura): una lista de
 * polígonos antihorarios que, unidos, forman la huella. Es la única definición
 * de la forma: la usan el editor y la geometría.
 */
export function shapeParts(s, quality = 8) {
  const a = ((s.rot || 0) * Math.PI) / 180;
  const c = Math.cos(a), sn = Math.sin(a);
  return localParts(s, quality).filter((l) => l.length >= 3).map((local) => {
    const pts = local.map(([x, y]) => [s.x + x * c - y * sn, s.y + x * sn + y * c]);
    return signedArea(pts) < 0 ? pts.reverse() : pts;
  });
}

/** Contorno de una forma de una sola pieza ([] si no tiene forma). */
export function shapeOutline(s, quality = 8) {
  return shapeParts(s, quality)[0] ?? [];
}

/** Caja que envuelve la forma, en coordenadas de la caja. */
export function shapeBounds(s) {
  const pts = shapeParts(s, 4).flat();
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/**
 * Convierte puntos absolutos (p. ej. un polígono recién dibujado) en una
 * forma libre con centro en su caja envolvente y puntos relativos.
 */
export function polygonFromPoints(points, extra = {}) {
  const xs = points.map((p) => p[0]), ys = points.map((p) => p[1]);
  const x = (Math.min(...xs) + Math.max(...xs)) / 2;
  const y = (Math.min(...ys) + Math.max(...ys)) / 2;
  const r2 = (v) => Math.round(v * 100) / 100;
  return {
    type: 'polygon', rot: 0, depth: 10, ...extra,
    x: r2(x), y: r2(y),
    points: points.map(([px, py]) => [r2(px - x), r2(py - y)]),
  };
}

/** Escala una forma libre para que su caja envolvente mida w × h (sin giro). */
export function resizePolygon(s, w, h) {
  const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
  const cw = Math.max(...xs) - Math.min(...xs) || 1;
  const ch = Math.max(...ys) - Math.min(...ys) || 1;
  const sx = w / cw, sy = h / ch;
  return { ...s, points: s.points.map(([x, y]) => [x * sx, y * sy]) };
}

/** Ancho y fondo propios de una forma (antes del giro). */
export function shapeSize(s) {
  if (s.type === 'rect') return { w: s.w, h: s.h };
  if (s.type === 'circle' || s.type === 'finger') return { w: s.d, h: s.d };
  const pts = isPhoto(s) ? localParts(s, 4).flat() : (s.points ?? []);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (!xs.length) return { w: 0, h: 0 };
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
}

// ---------- medidas de la caja ----------

/** Medidas útiles de una caja a medida. */
export function customDimensions(userOpts = {}) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const d = binDimensions({ ...DEFAULT_BIN, ...o, solid: true });
  const minFloorTop = BIN_FOOT_HEIGHT + o.floor;
  return {
    ...d,
    maxDepth: Math.max(0, d.wallTop - minFloorTop),
    open: { ...DEFAULT_CUSTOM.open, ...o.open },
    // zona donde pueden ir los huecos (contorno exterior menos la pared mínima)
    inner: (() => {
      const i = sideInsets(o, o.wall);
      const m = (v) => Math.max(0, v); // en un lado abierto la zona llega al borde
      return { x0: m(i.left), y0: m(i.front), x1: d.width - m(i.right), y1: d.depth - m(i.back) };
    })(),
  };
}

/** Avisos sobre las formas: fuera de la caja, demasiado profundas… */
export function validateShapes(shapes, userOpts = {}) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const d = customDimensions(o);
  const warnings = [];
  for (const s of shapes) {
    const b = shapeBounds(s);
    const name = s.name || SHAPE_TYPES[s.type];
    if (!b) { warnings.push({ id: s.id, text: `«${name}» no tiene forma todavía.` }); continue; }
    const c = o.clearance;
    const open = o.open ?? {};
    const out = (!open.left && b.x0 - c < d.inner.x0 - 1e-6) || (!open.front && b.y0 - c < d.inner.y0 - 1e-6)
      || (!open.right && b.x1 + c > d.inner.x1 + 1e-6) || (!open.back && b.y1 + c > d.inner.y1 + 1e-6);
    if (out) {
      warnings.push({ id: s.id, text: `«${name}» se sale de la caja (o de la pared mínima de ${o.wall} mm) y se recortará.` });
    }
    // por un lado abierto puede sobresalir, pero tiene que tocar la caja
    if (b.x1 + c <= 0 || b.y1 + c <= 0 || b.x0 - c >= d.width || b.y0 - c >= d.depth) {
      warnings.push({ id: s.id, text: `«${name}» está fuera de la caja y no se usará.` });
    }
    if (s.depth > d.maxDepth + 1e-6) {
      warnings.push({ id: s.id, text: `«${name}» pide ${s.depth} mm de profundidad, pero la caja solo permite ${Math.round(d.maxDepth * 10) / 10} mm. Sube la altura o se quedará en el máximo.` });
    }
  }
  return warnings;
}

/**
 * Tamaño mínimo de caja (en celdas) para que quepan todas las formas, y el
 * desplazamiento que las centra en ella.
 */
export function fitToShapes(shapes, userOpts = {}) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const bs = shapes.map(shapeBounds).filter(Boolean);
  if (!bs.length) return null;
  const x0 = Math.min(...bs.map((b) => b.x0)) - o.clearance;
  const y0 = Math.min(...bs.map((b) => b.y0)) - o.clearance;
  const x1 = Math.max(...bs.map((b) => b.x1)) + o.clearance;
  const y1 = Math.max(...bs.map((b) => b.y1)) + o.clearance;
  const i = sideInsets(o, o.wall);
  const w = (v) => Math.max(0, v);
  const needW = x1 - x0 + w(i.left) + w(i.right) + 2 * BIN_CLEARANCE;
  const needD = y1 - y0 + w(i.front) + w(i.back) + 2 * BIN_CLEARANCE;
  const cellsX = Math.max(1, Math.ceil((needW - 1e-6) / PITCH));
  const cellsY = Math.max(1, Math.ceil((needD - 1e-6) / PITCH));
  const width = cellsX * PITCH - 2 * BIN_CLEARANCE;
  const depth = cellsY * PITCH - 2 * BIN_CLEARANCE;
  // centra las formas en la zona permitida (que se desplaza si solo un lado está abierto)
  const ix0 = w(i.left), ix1 = width - w(i.right);
  const iy0 = w(i.front), iy1 = depth - w(i.back);
  // altura mínima para que quepa el hueco más profundo
  const deepest = Math.max(0, ...shapes.map((s) => Number(s.depth) || 0));
  const heightUnits = Math.min(30, Math.max(2, Math.ceil((BIN_FOOT_HEIGHT + o.floor + deepest - 1e-6) / HEIGHT_UNIT)));
  return {
    cellsX,
    cellsY,
    heightUnits,
    dx: (ix0 + ix1) / 2 - (x0 + x1) / 2,
    dy: (iy0 + iy1) / 2 - (y0 + y1) / 2,
  };
}

/**
 * Dónde colocar una forma nueva junto a las que ya hay: a la derecha o detrás,
 * lo que deje la caja más pequeña (menos celdas, y luego más cuadrada).
 * @returns {{x:number, y:number}} centro para la forma
 */
export function placeNewShape(shapes, shape, userOpts = {}) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const bs = shapes.map(shapeBounds).filter(Boolean);
  const own = shapeBounds({ ...shape, x: 0, y: 0 });
  if (!bs.length || !own) {
    const d = customDimensions(o);
    return { x: d.width / 2, y: d.depth / 2 };
  }
  const gap = 2 * o.clearance + 3;
  const x0 = Math.min(...bs.map((b) => b.x0)), x1 = Math.max(...bs.map((b) => b.x1));
  const y0 = Math.min(...bs.map((b) => b.y0)), y1 = Math.max(...bs.map((b) => b.y1));
  const candidates = [
    { x: x1 + gap - own.x0, y: y0 - own.y0 }, // a la derecha, alineada delante
    { x: x0 - own.x0, y: y1 + gap - own.y0 }, // detrás, alineada a la izquierda
  ];
  const score = (c) => {
    const fit = fitToShapes([...shapes, { ...shape, ...c }], o);
    return fit.cellsX * fit.cellsY * 100 + Math.abs(fit.cellsX - fit.cellsY);
  };
  const best = candidates.reduce((a, b) => (score(b) < score(a) ? b : a));
  return { x: Math.round(best.x * 2) / 2, y: Math.round(best.y * 2) / 2 };
}

/**
 * Volumen de plástico que gasta de verdad una pieza maciza al laminarla: una
 * piel de `shell` mm (perímetros y capas de arriba y abajo) más el relleno
 * del interior. Es una estimación; el laminador da la cifra exacta.
 */
export function printedVolume(volume, area, { shell = 0.9, infill = 0.15 } = {}) {
  const skin = Math.min(volume, area * shell);
  return skin + infill * Math.max(0, volume - skin);
}

/** ¿Se tocan (con holgura) la caja envolvente de `s` y la de alguna otra forma? */
export function overlapsOthers(s, shapes, userOpts = {}) {
  const c = ({ ...DEFAULT_CUSTOM, ...userOpts }).clearance * 2;
  const a = shapeBounds(s);
  if (!a) return false;
  return shapes.some((o) => {
    if (o.id === s.id || o.type === 'finger') return false;
    const b = shapeBounds(o);
    return b && a.x0 < b.x1 + c && b.x0 < a.x1 + c && a.y0 < b.y1 + c && b.y0 < a.y1 + c;
  });
}

// ---------- archivo de diseño ----------

const FILE_KIND = 'gridfinity-studio/custom-bin';
const NUM = (v, min, max) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
};

/** Limpia un diseño leído de un archivo: solo acepta campos y valores conocidos. */
/** Contenido del archivo .gridfinity.json de un diseño. */
export function designFile({ name, opts, shapes, mode = 'free' }) {
  return { kind: FILE_KIND, version: 1, name, mode, opts, shapes };
}

export function sanitizeDesign(data) {
  if (!data || data.kind !== FILE_KIND || !Array.isArray(data.shapes)) throw new Error('El archivo no es un diseño de caja a medida de Gridfinity Studio.');
  const o = { ...DEFAULT_CUSTOM };
  const src = data.opts ?? {};
  const limits = {
    cellsX: [1, 12], cellsY: [1, 12], heightUnits: [2, 30], clearance: [0, 3], wall: [0.8, 5], floor: [0.6, 5],
    magnetDiameter: [3, 10], magnetDepth: [0.5, 4], rimUnits: [1, 30],
  };
  for (const [k, [a, b]] of Object.entries(limits)) { const v = NUM(src[k], a, b); if (v !== null) o[k] = v; }
  for (const k of ['lip', 'magnets', 'lightBox']) if (typeof src[k] === 'boolean') o[k] = src[k];
  o.open = Object.fromEntries(Object.keys(DEFAULT_CUSTOM.open).map((k) => [k, src.open?.[k] === true]));
  const name = typeof data.name === 'string' ? data.name.slice(0, 60) : '';
  const shapes = data.shapes.slice(0, 200).flatMap((s) => {
    if (!s || !SHAPE_TYPES[s.type]) return [];
    const out = {
      id: typeof s.id === 'string' ? s.id.slice(0, 40) : newShapeId(),
      type: s.type,
      name: typeof s.name === 'string' ? s.name.slice(0, 40) : '',
      x: NUM(s.x, -1000, 1000) ?? 0,
      y: NUM(s.y, -1000, 1000) ?? 0,
      rot: NUM(s.rot, -360, 360) ?? 0,
      depth: NUM(s.depth, 0.2, 200) ?? 10,
    };
    if (s.type === 'rect') Object.assign(out, { w: NUM(s.w, 0.5, 600) ?? 20, h: NUM(s.h, 0.5, 600) ?? 20, r: NUM(s.r, 0, 300) ?? 0 });
    else if (s.type === 'circle' || s.type === 'finger') out.d = NUM(s.d, 0.5, 600) ?? 20;
    else if (isPhoto(s)) {
      out.orient = ORIENTATIONS[s.orient] && (s.type === 'lens' || s.orient !== 'vertical-front') ? s.orient : 'vertical';
      if (s.type === 'lens') {
        if (typeof s.kind === 'string' && LENS_TYPES[s.kind]) out.kind = s.kind;
        const secs = Array.isArray(s.sections) && s.sections.length
          ? s.sections.slice(0, 12).map((x) => ({ d: NUM(x?.d, 1, 400) ?? 60, len: NUM(x?.len, 0.5, 600) ?? 10 }))
          : [{ d: NUM(s.d, 1, 400) ?? 70, len: NUM(s.len, 1, 600) ?? 95 }];
        Object.assign(out, withLensTotals({ sections: secs }));
        // por defecto, cuna completa: solo se guarda si va sobre sillas
        if (s.support === 'saddles') {
          out.support = 'saddles';
          out.saddles = lensSaddles({ ...out, saddles: s.saddles });
          out.stops = stopEnds(s);
        }
      } else {
        if (typeof s.kind === 'string' && CAMERA_TYPES[s.kind]) out.kind = s.kind;
        const fields = { w: [1, 600, 130], h: [1, 600, 90], bd: [1, 400, 45], gd: [0, 400, 0], gw: [0, 600, 0], pw: [0, 600, 0], ph: [0, 300, 0], ld: [0, 400, 0], ll: [0, 600, 0], mx: [-300, 300, 0], r: [0, 100, 0] };
        for (const [k, [a, b, def]] of Object.entries(fields)) out[k] = NUM(s[k], a, b) ?? def;
        out.acc = cameraAccessories({ ...out, acc: s.acc });
      }
    } else {
      if (!Array.isArray(s.points)) return [];
      out.points = s.points.slice(0, 2000).map((p) => [NUM(p?.[0], -1000, 1000) ?? 0, NUM(p?.[1], -1000, 1000) ?? 0]);
      if (out.points.length < 3) return [];
    }
    return [out];
  });
  // ids repetidos → nuevos
  const seen = new Set();
  for (const s of shapes) { if (seen.has(s.id)) s.id = newShapeId(shapes); seen.add(s.id); }
  return { opts: o, shapes, name, mode: data.mode === 'photo' ? 'photo' : 'free' };
}

// ---------- geometría ----------

/**
 * Genera la caja a medida.
 * @returns {{ manifold: any, warnings: {id:string,text:string}[] }}
 */
export function buildCustomBin(wasm, userOpts = {}, shapes = []) {
  const o = { ...DEFAULT_CUSTOM, ...userOpts };
  const { CrossSection, Manifold } = wasm;
  const d = customDimensions(o);
  const warnings = validateShapes(shapes, o);

  // con solo objetivos sobre sillas, la caja va vacía: suelo y borde bajo, sin labio
  const light = isLightBox(o, shapes);
  const block = buildBin(wasm, {
    ...DEFAULT_BIN,
    cellsX: o.cellsX, cellsY: o.cellsY,
    heightUnits: light ? Math.min(o.rimUnits, o.heightUnits) : o.heightUnits,
    lip: light ? false : o.lip, magnets: o.magnets, magnetDiameter: o.magnetDiameter, magnetDepth: o.magnetDepth,
    wall: o.wall, floor: o.floor, quality: o.quality,
    solid: !light,
  });
  if (!shapes.length) return { manifold: block, warnings };

  const trash = [];
  const keep = (m) => (trash.push(m), m);
  const off = BIN_CLEARANCE; // las formas se miden desde el borde exterior de la caja

  // zona permitida: contorno exterior redondeado menos la pared mínima; por
  // los lados abiertos se prolonga hacia fuera y el hueco atraviesa el borde
  const region = (inset) => {
    const i = sideInsets(o, inset);
    const pts = boundsRect(i.left, i.front, d.width - i.right, d.depth - i.back, Math.max(0.5, BIN_CORNER_RADIUS - inset), o.quality);
    return keep(new CrossSection([pts.map(([x, y]) => [x + off, y + off])]));
  };
  const inner = region(o.wall);
  // boca por la que el hueco se abre hacia arriba: con labio, solo dentro de su
  // saliente (para no comérselo), salvo en los lados abiertos, donde el hueco
  // corta también el labio para que el objeto pueda salir
  const opening = o.lip ? region(LIP_PROFILE[0][0]) : inner;

  const pockets = [];
  const supports = []; // sillas y topes, que se añaden después de vaciar
  const floorZ = d.wallTop - d.maxDepth; // lo alto del suelo de la caja
  const innerSolid = keep(inner.extrude(d.wallTop + 2));
  // lo que se AÑADE (sillas y topes) no puede salir de la caja: en los lados
  // abiertos llega hasta el borde exterior, no a la zona prolongada de fuera
  const supportArea = (() => {
    const i = Object.fromEntries(['left', 'right', 'front', 'back'].map((k) => [k, d.open[k] ? 0 : o.wall]));
    const pts = boundsRect(i.left, i.front, d.width - i.right, d.depth - i.back, BIN_CORNER_RADIUS, o.quality);
    return keep(keep(new CrossSection([pts.map(([x, y]) => [x + off, y + off])])).extrude(d.wallTop + 2));
  })();
  // tope redondeado: arco por arriba y cantos romos (envolvente de esferas a lo
  // largo del arco y discos en el suelo)
  const roundedStop = (x0, x1, w, z0, z1) => {
    const t = x1 - x0;
    const rr = Math.min(t / 2, 2.5);
    const xs = t - 2 * rr > 0.05 ? [x0 + rr, x1 - rr] : [(x0 + x1) / 2];
    const hw = Math.max(0.5, w / 2 - rr);
    const h = z1 - z0;
    const b = Math.max(0.5, Math.min(hw, h - rr - 0.5)); // alto del arco (elipse si el tope es bajo)
    const zc = z1 - rr - b;
    const n = Math.max(8, o.quality * 2);
    const seg = Math.max(12, o.quality * 2);
    const balls = [];
    for (const x of xs) {
      for (let i = 0; i <= n; i++) {
        const a = (Math.PI * i) / n;
        balls.push(keep(Manifold.sphere(rr, seg).translate([x, hw * Math.cos(a), zc + b * Math.sin(a)])));
      }
      for (const y of [-hw, hw]) balls.push(keep(Manifold.cylinder(0.01, rr, rr, seg).translate([x, y, z0])));
    }
    return keep(Manifold.hull(balls));
  };

  for (const s of shapes) {
    const parts = shapeParts(s, o.quality);
    if (!parts.length) continue;
    let cs = keep(new CrossSection(parts.map((pts) => pts.map(([x, y]) => [x + off, y + off]))));
    if (o.clearance > 0) cs = keep(cs.offset(o.clearance, 'Round', 2, o.quality * 4));
    cs = keep(cs.intersect(inner));
    if (cs.isEmpty()) continue;
    const depth = Math.max(0.2, Math.min(s.depth, d.maxDepth));
    const seg = Math.max(32, o.quality * 8);
    const c = o.clearance;
    if (s.type === 'lens' && s.orient === 'horizontal' && lensSections(s).some((x) => x.d > 0 && x.len > 0)) {
      // objetivo tumbado: cuna redonda con el perfil de cada tramo, apoyado en el más ancho
      const secs = lensSections(s);
      const total = secs.reduce((a, x) => a + x.len, 0);
      const Rmax = Math.max(...secs.map((x) => x.d)) / 2 + c;
      // en la caja vacía el objetivo va abajo, a 3 mm del suelo: las sillas salen bajitas
      const axisZ = light && usesSaddles(s) ? floorZ + LIGHT_GAP + Rmax : d.wallTop - depth + Rmax;
      const cyls = [];
      let x = -total / 2;
      for (const sec of secs) {
        if (sec.d > 0 && sec.len > 0) {
          const R = sec.d / 2 + c;
          cyls.push(keep(Manifold.cylinder(sec.len + 2 * c, R, R, seg, true)
            .rotate([0, 90, 0]).translate([x + sec.len / 2, 0, 0])));
          // por encima del eje, paso recto hacia arriba: el objetivo entra desde arriba
          cyls.push(keep(Manifold.cube([sec.len + 2 * c, 2 * R, 200]).translate([x - c, -R, 0])));
        }
        x += sec.len;
      }
      const place = (m) => keep(keep(m.rotate([0, 0, s.rot || 0])).translate([s.x + off, s.y + off, 0]));
      const body = keep(keep(Manifold.union(cyls)).translate([0, 0, axisZ]));
      if (usesSaddles(s)) {
        // sobre sillas: se vacía todo el sitio del objetivo hasta el suelo…
        if (!light) pockets.push(keep(cs.extrude(d.wallTop - floorZ).translate(0, 0, floorZ)));
        // …y se ponen las sillas (con la muesca de su tramo) y los topes
        const half = Rmax + 6;
        // por encima del eje la silla ya no sujeta: se corta ahí (o en lo alto de la pared)
        const slabTop = Math.min(d.wallTop, axisZ);
        for (const sd of lensSaddles(s)) {
          const slab = keep(Manifold.cube([sd.t, 2 * half, slabTop - floorZ + 0.01])
            .translate([-total / 2 + sd.at - sd.t / 2, -half, floorZ - 0.01]));
          supports.push(place(keep(slab.subtract(body))));
        }
        for (const st of lensStops(s)) {
          const R = st.d / 2 + c;
          const top = Math.min(d.wallTop, axisZ - R + Math.max(8, R * 0.6));
          if (top <= floorZ + 1) continue;
          // el objetivo con holgura llega a ±(total/2 + c): el tope, justo detrás
          const shift = st.end === 'front' ? c : -c;
          supports.push(place(roundedStop(st.x0 + shift, st.x1 + shift, st.w, floorZ - 0.01, top)));
        }
      } else {
        const cradle = place(body);
        // solo por debajo de lo alto de la pared y dentro de la zona permitida
        pockets.push(keep(keep(cradle.intersect(innerSolid)).trimByPlane([0, 0, -1], -d.wallTop)));
        // por encima del eje, paredes rectas hasta arriba
        if (axisZ < d.wallTop) pockets.push(keep(cs.extrude(d.wallTop - axisZ).translate(0, 0, axisZ)));
      }
    } else if (s.type === 'lens') {
      // objetivo de pie: escalones que siguen sus diámetros, cada uno hasta arriba
      const floorZ = d.wallTop - depth;
      for (const step of lensSteps(s, depth)) {
        const R = step.d / 2 + c;
        const h = d.wallTop - (floorZ + step.z0);
        if (R <= 0 || h <= 0) continue;
        const cyl = keep(Manifold.cylinder(h, R, R, seg, false).translate([s.x + off, s.y + off, floorZ + step.z0]));
        pockets.push(keep(cyl.intersect(innerSolid)));
      }
    } else {
      // el hueco hasta lo alto de la pared…
      pockets.push(keep(cs.extrude(depth).translate(0, 0, d.wallTop - depth)));
    }
    // …y abierto hacia arriba por la boca (sobresale para cortar limpio)
    const mouth = keep(cs.intersect(opening));
    if (!mouth.isEmpty()) pockets.push(keep(mouth.extrude(20).translate(0, 0, d.wallTop - 0.01)));
  }

  let result = block;
  if (pockets.length && !light) {
    const all = keep(Manifold.union(pockets));
    result = block.subtract(all);
    block.delete();
  }
  if (supports.length) {
    // sillas y topes: dentro de la zona permitida y sin pasar de lo alto de la pared
    const sup = keep(keep(keep(Manifold.union(supports)).intersect(supportArea)).trimByPlane([0, 0, -1], -d.wallTop));
    const joined = Manifold.union([result, sup]);
    result.delete();
    result = joined;
  }
  for (const m of trash) m.delete();
  return { manifold: result, warnings };
}
