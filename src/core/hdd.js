// Discos externos (discos duros HDD y SSD): una carcasa rectangular (largo × ancho × grosor) que
// se guarda de una de tres maneras:
//  - flat (tumbado): huella largo × ancho, hueco del grosor. Lleva huecos para
//    el dedo en los lados largos para poder sacarlo.
//  - edge (de canto): apoyado en su lado largo, como libros en una estantería.
//    Huella largo × grosor; sobresale por arriba para cogerlo.
//  - upright (de pie): apoyado en su lado corto. Huella ancho × grosor.
//
// Coordenadas locales: centro del disco en el origen, X a lo largo del lado
// mayor que se ve desde arriba e Y hacia el fondo de la caja.

import { HDD_CATALOG } from './hdd-catalog.js';

export { HDD_CATALOG };

export const HDD_ORIENTATIONS = {
  flat: 'Tumbado',
  edge: 'De canto',
  upright: 'De pie',
};

export const HDD_ORIENT_HELP = {
  flat: 'Plano, con huecos para el dedo a los lados. Ideal para uno o dos discos.',
  edge: 'Sobre su lado largo, en fila como libros. Caben muchos y se sacan tirando de arriba.',
  upright: 'Sobre su lado corto. Ocupa poco de fondo; bueno para discos de sobremesa.',
};

export const HDD_KINDS = { portable: 'Portátil', desktop: 'Sobremesa' };
export const HDD_MEDIA = { hdd: 'Disco duro (HDD)', ssd: 'SSD' };

/** Medidas de partida para un disco que mides tú (los SSD son más pequeños). */
export const HDD_GENERIC = {
  portable: { l: 115, w: 80, t: 20, r: 6 },
  desktop: { l: 170, w: 125, t: 45, r: 4 },
  ssd: { l: 95, w: 55, t: 10, r: 4 },
};

const round = (v, step = 0.5) => Math.round(v / step) * step;

/** Radio de esquina típico: los portátiles son más redondeados. */
const defaultRadius = (kind) => (kind === 'desktop' ? 4 : 6);

/** Disco nuevo a partir de una fila del catálogo (o de medidas sueltas). */
export function defaultHdd(entry = null, orient = null) {
  const kind = entry?.kind === 'desktop' ? 'desktop' : 'portable';
  const media = entry?.media === 'ssd' ? 'ssd' : 'hdd';
  const g = media === 'ssd' && kind === 'portable' ? HDD_GENERIC.ssd : HDD_GENERIC[kind];
  const s = {
    type: 'hdd',
    media,
    kind,
    orient: orient ?? (kind === 'desktop' ? 'upright' : 'edge'),
    l: entry?.l ?? g.l,
    w: entry?.w ?? g.w,
    t: entry?.t ?? g.t,
    r: g.r ?? defaultRadius(kind),
    grip: true,
  };
  if (entry?.id) {
    s.cat = entry.id;
    s.name = hddName(entry);
  }
  return s;
}

/** Nombre corto para la lista: marca, modelo y capacidad. */
export function hddName(e) {
  const model = e.model.replace(/\s*\(.*?\)\s*/g, ' ').trim();
  // la capacidad solo si es una sola («2 TB», «4/5 TB»), no una lista de la familia
  const single = !/^(Serie|Según|Unidad|Dos HDD|Hasta|desde|Versión)/i.test(e.cap) && !/[;,(]/.test(e.cap) && e.cap.length <= 14;
  const cap = single ? ` ${e.cap}` : '';
  return `${e.brand} ${model}${cap}`.slice(0, 40);
}

/** Medidas válidas (el largo siempre el mayor, el grosor el menor). */
export function hddDims(s) {
  const v = [s.l, s.w, s.t].map((x) => Math.max(1, Number(x) || 1)).sort((a, b) => b - a);
  return { l: v[0], w: v[1], t: v[2], r: Math.max(0, Number(s.r) || 0) };
}

/** Lo que ocupa desde arriba (ancho en X, fondo en Y) y lo que mide de alto. */
export function hddFootprint(s) {
  const { l, w, t } = hddDims(s);
  if (s.orient === 'flat') return { x: l, y: w, z: t };
  if (s.orient === 'upright') return { x: w, y: t, z: l };
  return { x: l, y: t, z: w };
}

/** Diámetro de los huecos para el dedo de un disco tumbado. */
export function hddGripD(s) {
  const { l } = hddDims(s);
  return round(Math.min(26, Math.max(16, l * 0.22)), 1);
}

/**
 * Lo que tiene que sobresalir un disco de canto o de pie para poder cogerlo
 * con los dedos: al menos 20 mm o un 30 % de su alto. Tumbado, nada.
 */
export function hddGrab(s) {
  const f = hddFootprint(s);
  return s.orient === 'flat' ? 0 : round(Math.max(20, f.z * 0.3));
}

/**
 * Profundidad automática: la que permita la caja (`maxDepth`), sin pasar de
 * la que deja sobresalir el disco lo suficiente para cogerlo. Así no hace
 * falta subir la altura de la caja: el hueco se adapta a ella.
 */
export function hddAutoDepth(s, maxDepth) {
  const f = hddFootprint(s);
  const cap = f.z - hddGrab(s);
  return Math.max(1, Math.floor(Math.min(maxDepth, cap) * 10) / 10);
}

/** ¿La profundidad se calcula sola? (por defecto, sí) */
export const hddIsAuto = (s) => s?.type === 'hdd' && s.autoDepth !== false;

/** Profundidad de hueco recomendada (cuando no depende de la caja). */
export function defaultHddDepth(s) {
  const f = hddFootprint(s);
  // tumbado: entero dentro; de canto o de pie, que sobresalga para cogerlo
  if (s.orient === 'flat') return round(f.z);
  return round(Math.min(f.z * 0.5, s.kind === 'desktop' ? 60 : 45));
}

/**
 * Piezas del contorno en coordenadas locales, como en photoParts: rectángulos
 * redondeados y círculos que, unidos, forman la huella.
 */
export function hddParts(s) {
  const f = hddFootprint(s);
  const { r, t } = hddDims(s);
  // de canto o de pie, el radio es el del canto del disco (como mucho, medio grosor)
  const rr = s.orient === 'flat' ? Math.min(r, f.y / 2) : Math.min(r, t / 2, 3);
  const parts = [{ kind: 'rect', x0: -f.x / 2, y0: -f.y / 2, x1: f.x / 2, y1: f.y / 2, r: rr }];
  if (s.orient === 'flat' && s.grip !== false) {
    const d = hddGripD(s);
    for (const sg of [-1, 1]) parts.push({ kind: 'circle', cx: 0, cy: sg * f.y / 2, d });
  }
  return parts;
}

/** Texto corto con las medidas, para la lista. */
export function hddSummary(s, fmt = (v) => String(v)) {
  const { l, w, t } = hddDims(s);
  const o = (HDD_ORIENTATIONS[s.orient] ?? '').toLowerCase();
  return `${s.media === 'ssd' ? 'SSD · ' : ''}${fmt(l)} × ${fmt(w)} × ${fmt(t)} mm · ${o}`;
}

/** Busca en el catálogo: texto libre (marca, modelo, capacidad, id), HDD o SSD, tipo y marca. */
export function searchHdd(query = '', { kind = 'all', brand = 'all', media = 'all' } = {}) {
  const norm = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const words = norm(query).split(/\s+/).filter(Boolean);
  // primero los que tienen esa capacidad («2 TB» antes que un 1 TB de 2016)
  const capScore = (e) => {
    const cap = ` ${norm(e.cap).replace(/[/–,-]/g, ' ')} `;
    return words.filter((w) => cap.includes(` ${w} `)).length;
  };
  return HDD_CATALOG.filter((e) => {
    if (media !== 'all' && e.media !== media) return false;
    if (kind !== 'all' && e.kind !== kind) return false;
    if (brand !== 'all' && e.brand !== brand) return false;
    const hay = norm(`${e.brand} ${e.model} ${e.cap} ${e.years} ${e.id} ${e.note} ${e.media}`);
    return words.every((w) => hay.includes(w));
  }).map((e, i) => ({ e, i, s: capScore(e) })).sort((a, b) => b.s - a.s || a.i - b.i).map((x) => x.e);
}

/** Marcas del catálogo, por orden alfabético. */
export const HDD_BRANDS = [...new Set(HDD_CATALOG.map((e) => e.brand))].sort((a, b) => a.localeCompare(b, 'es', { sensitivity: 'base' }));

/** Limpia un disco leído de un archivo. */
export function sanitizeHdd(s, NUM) {
  const out = {
    media: s.media === 'ssd' ? 'ssd' : 'hdd',
    kind: s.kind === 'desktop' ? 'desktop' : 'portable',
    orient: HDD_ORIENTATIONS[s.orient] ? s.orient : 'edge',
    l: NUM(s.l, 5, 600) ?? 115,
    w: NUM(s.w, 5, 600) ?? 80,
    t: NUM(s.t, 2, 300) ?? 20,
    r: NUM(s.r, 0, 50) ?? 6,
    grip: s.grip !== false,
    autoDepth: s.autoDepth !== false,
  };
  if (typeof s.cat === 'string' && HDD_CATALOG.some((e) => e.id === s.cat)) out.cat = s.cat;
  return out;
}
