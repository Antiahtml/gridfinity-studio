// Editor 2D (vista desde arriba) de los huecos de una caja a medida.
// SVG en milímetros. En pantalla, Y crece hacia arriba (hacia el fondo de la caja).

import { shapeOutline, shapeParts, shapeBounds, polygonFromPoints, SHAPE_TYPES } from './core/custom.js';
import { snapMove, measureGaps, unionBounds, moveBounds, align, distribute } from './core/arrange.js';
import { ORIENTATIONS } from './core/photo.js';
import { HDD_ORIENTATIONS } from './core/hdd.js';
import { CARD_TYPES } from './core/cards.js';
import { PITCH, BIN_CLEARANCE, BIN_CORNER_RADIUS } from './core/spec.js';

const NS = 'http://www.w3.org/2000/svg';
const SNAP = 0.5;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const r2 = (v) => Math.round(v * 100) / 100;
const MAGNET_PX = 7; // a cuántos píxeles de pantalla atrae el imán
const fmtMM = (v) => String(Math.round(v * 10) / 10).replace('.', ',');

function el(tag, attrs = {}, parent) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (parent) parent.appendChild(e);
  return e;
}

/** Simplifica una línea a mano alzada (Ramer–Douglas–Peucker). */
function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const [ax, ay] = pts[0], [bx, by] = pts[pts.length - 1];
  const dx = bx - ax, dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  let max = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / len;
    if (d > max) { max = d; idx = i; }
  }
  if (max <= tol) return [pts[0], pts[pts.length - 1]];
  return [...simplify(pts.slice(0, idx + 1), tol).slice(0, -1), ...simplify(pts.slice(idx), tol)];
}

export const TOOL_HINTS = {
  select: 'Arrastra para mover (el imán la pega a bordes y centros; con Alt se mueve libre). Mayús + clic o un recuadro para elegir varias; ⌘/Ctrl A, todas; ⌘/Ctrl D, duplicar. Flechas: 0,5 mm (con Mayús, 5 mm).',
  rect: 'Arrastra para dibujar un rectángulo. Luego ajusta sus medidas exactas en el panel.',
  circle: 'Arrastra desde el centro hacia fuera para dibujar un círculo.',
  polygon: 'Haz clic para añadir puntos. Cierra la forma haciendo clic en el primer punto, con doble clic o con Intro. Esc cancela.',
  draw: 'Mantén pulsado y dibuja el contorno a mano alzada; al soltar se cierra y se simplifica.',
  finger: 'Haz clic donde quieras un hueco para meter el dedo y sacar el objeto.',
};

export class ShapeEditor {
  /**
   * @param {HTMLElement} container
   * @param {{onChange:(shapes:object[], commit:boolean)=>void, onSelect:(id:string|null)=>void, newId:()=>string}} hooks
   */
  constructor(container, hooks) {
    this.hooks = hooks;
    this.shapes = [];
    this.selected = null; // la forma principal (la que muestra el panel)
    this.selection = new Set(); // todas las elegidas
    this.magnet = true;
    this.clearance = 0;
    this.guides = null; // guías del imán mientras se arrastra
    this.tool = 'select';
    this.dims = null;
    this.draft = null; // forma en construcción

    this.svg = el('svg', { class: 'editor-svg', role: 'application', 'aria-label': 'Editor de huecos, vista desde arriba' }, container);
    this.gGrid = el('g', { class: 'ed-grid' }, this.svg);
    this.gBin = el('g', { class: 'ed-bin' }, this.svg);
    this.gShapes = el('g', { class: 'ed-shapes' }, this.svg);
    this.gDraft = el('g', { class: 'ed-draft' }, this.svg);
    this.gMeasure = el('g', { class: 'ed-measure' }, this.svg);
    this.gHandles = el('g', { class: 'ed-handles' }, this.svg);

    this.svg.addEventListener('pointerdown', (e) => this.onDown(e));
    this.svg.addEventListener('pointermove', (e) => this.onMove(e));
    this.svg.addEventListener('pointerup', (e) => this.onUp(e));
    this.svg.addEventListener('dblclick', (e) => { if (this.tool === 'polygon') { e.preventDefault(); this.finishPolygon(); } });
    window.addEventListener('keydown', (e) => this.onKey(e));
    new ResizeObserver(() => this.render()).observe(container);
  }

  // ---------- coordenadas ----------
  /** Pantalla → mm (Y hacia el fondo). */
  toMM(e) {
    const p = this.svg.createSVGPoint();
    p.x = e.clientX;
    p.y = e.clientY;
    const q = p.matrixTransform(this.svg.getScreenCTM().inverse());
    return [q.x, this.dims.depth - q.y];
  }
  sx(x) { return x; }
  sy(y) { return this.dims.depth - y; }
  /** mm por píxel de pantalla (para tamaños de tiradores y tolerancias). */
  mmPerPx() {
    const ctm = this.svg.getScreenCTM();
    return ctm ? 1 / ctm.a : 0.3;
  }

  // ---------- datos ----------
  setDims(dims) {
    this.dims = dims;
    const pad = 8;
    this.svg.setAttribute('viewBox', `${-pad} ${-pad} ${dims.width + 2 * pad} ${dims.depth + 2 * pad}`);
    this.drawBin();
    this.render();
  }

  setShapes(shapes) {
    this.shapes = shapes;
    const ids = new Set(shapes.map((s) => s.id));
    this.selection = new Set([...this.selection].filter((id) => ids.has(id)));
    if (this.selected && !ids.has(this.selected)) this.selected = [...this.selection][0] ?? null;
    this.render();
  }

  /** Holgura por lado: para decir qué pared queda entre los huecos. */
  setClearance(c) {
    this.clearance = Number(c) || 0;
    this.render();
  }

  /**
   * Elegir una forma. Con `add`, se suma a las elegidas (o se quita si ya
   * estaba); sin él, queda solo esa.
   */
  select(id, { add = false } = {}) {
    if (!add) this.selection = new Set(id ? [id] : []);
    else if (id && this.selection.has(id)) this.selection.delete(id);
    else if (id) this.selection.add(id);
    this.selected = id && this.selection.has(id) ? id : [...this.selection].at(-1) ?? null;
    this.render();
    this.hooks.onSelect(this.selected);
    this.hooks.onSelection?.([...this.selection]);
  }

  selectMany(ids) {
    this.selection = new Set(ids);
    this.selected = ids.at(-1) ?? null;
    this.render();
    this.hooks.onSelect(this.selected);
    this.hooks.onSelection?.([...this.selection]);
  }

  /** Las formas con las que trabajan alinear y repartir: las elegidas o, si no hay, todas. */
  targets() {
    const sel = this.shapes.filter((s) => this.selection.has(s.id));
    return sel.length ? sel : this.shapes;
  }

  /**
   * Alinear o repartir.
   * @param {'align'|'distribute'} what
   * @param {object} o  align: { mode, to }; distribute: { axis, mode, gap }
   * @returns {number} cuántas formas se han movido
   */
  arrange(what, o) {
    const list = this.targets().map((s) => ({ s, b: shapeBounds(s) })).filter((x) => x.b);
    if (!list.length) return 0;
    const area = this.dims.inner;
    const bs = list.map((x) => x.b);
    const deltas = what === 'align' ? align(bs, o.mode, o.to, area) : distribute(bs, o.axis, { mode: o.mode, gap: o.gap, area });
    const patches = {};
    list.forEach(({ s }, i) => {
      const { dx, dy } = deltas[i];
      if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) patches[s.id] = { x: r2(s.x + dx), y: r2(s.y + dy) };
    });
    const n = Object.keys(patches).length;
    if (n) this.updateMany(patches, true);
    return n;
  }

  setTool(tool) {
    this.tool = tool;
    this.draft = null;
    this.svg.dataset.tool = tool;
    this.render();
    this.hooks.onTool?.(tool);
  }

  // ---------- dibujo ----------
  drawBin() {
    const d = this.dims;
    this.gGrid.replaceChildren();
    this.gBin.replaceChildren();
    // cuadrícula de 5 mm, más marcada cada 10 mm
    for (let x = 0; x <= d.width + 1e-6; x += 5) {
      el('line', { x1: x, y1: 0, x2: x, y2: d.depth, class: x % 10 === 0 ? 'major' : 'minor' }, this.gGrid);
    }
    for (let y = 0; y <= d.depth + 1e-6; y += 5) {
      el('line', { x1: 0, y1: this.sy(y), x2: d.width, y2: this.sy(y), class: y % 10 === 0 ? 'major' : 'minor' }, this.gGrid);
    }
    // límites de celda Gridfinity
    for (let i = 1; i < Math.round((d.width + 2 * BIN_CLEARANCE) / PITCH); i++) {
      const x = i * PITCH - BIN_CLEARANCE;
      el('line', { x1: x, y1: 0, x2: x, y2: d.depth, class: 'cell' }, this.gGrid);
    }
    for (let j = 1; j < Math.round((d.depth + 2 * BIN_CLEARANCE) / PITCH); j++) {
      const y = j * PITCH - BIN_CLEARANCE;
      el('line', { x1: 0, y1: this.sy(y), x2: d.width, y2: this.sy(y), class: 'cell' }, this.gGrid);
    }
    el('rect', { x: 0, y: 0, width: d.width, height: d.depth, rx: BIN_CORNER_RADIUS, class: 'outline' }, this.gBin);
    const i = d.inner;
    el('rect', { x: i.x0, y: this.sy(i.y1), width: i.x1 - i.x0, height: i.y1 - i.y0, rx: Math.max(0.5, BIN_CORNER_RADIUS - i.x0), class: 'inner' }, this.gBin);
    // lados sin pared
    const r = BIN_CORNER_RADIUS;
    const sides = {
      front: [r, d.depth, d.width - r, d.depth, d.width / 2, d.depth + 2.5],
      back: [r, 0, d.width - r, 0, d.width / 2, -1.5],
      left: [0, r, 0, d.depth - r, null, null],
      right: [d.width, r, d.width, d.depth - r, null, null],
    };
    for (const [side, [x1, y1, x2, y2]] of Object.entries(sides)) {
      if (!d.open?.[side]) continue;
      el('line', { x1, y1, x2, y2, class: 'open-side' }, this.gBin);
      el('line', { x1, y1, x2, y2, class: 'open-side-mark' }, this.gBin);
    }
    // regla: medidas de la caja
    const t1 = el('text', { x: d.width / 2, y: d.depth + 5.5, class: 'ruler' }, this.gBin);
    t1.textContent = `${r2(d.width)} mm`;
    const t2 = el('text', { x: -5, y: d.depth / 2, class: 'ruler', transform: `rotate(-90 -5 ${d.depth / 2})` }, this.gBin);
    t2.textContent = `${r2(d.depth)} mm`;
  }

  pathFor(pts) {
    return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r2(x)} ${r2(this.sy(y))}`).join(' ') + ' Z';
  }

  render() {
    if (!this.dims) return;
    // textos y tiradores con tamaño fijo en pantalla, sea cual sea el zoom
    const px = this.mmPerPx();
    this.svg.style.setProperty('--fs', `${(11.5 * px).toFixed(3)}px`);
    this.svg.style.setProperty('--fs-small', `${(10 * px).toFixed(3)}px`);
    this.svg.style.setProperty('--halo', `${(3 * px).toFixed(3)}px`);
    this.gShapes.replaceChildren();
    this.gHandles.replaceChildren();
    const maxDepth = Math.max(1, ...this.shapes.map((s) => s.depth || 0));
    // los huecos más profundos se dibujan más oscuros
    for (const s of this.shapes) {
      const parts = shapeParts(s, 8);
      if (!parts.length) continue;
      const g = el('g', { class: `ed-shape${this.selection.has(s.id) ? ' is-selected' : ''}${s.type === 'finger' ? ' is-finger' : ''}`, 'data-id': s.id }, this.gShapes);
      el('path', { d: parts.map((pts) => this.pathFor(pts)).join(' '), style: `--depth:${(0.25 + 0.55 * (s.depth / maxDepth)).toFixed(2)}` }, g);
      if (s.type === 'lens' && s.orient === 'horizontal') {
        // eje de la cuna redonda
        const a = ((s.rot || 0) * Math.PI) / 180;
        const hx = (s.len / 2) * Math.cos(a), hy = (s.len / 2) * Math.sin(a);
        el('line', { x1: s.x - hx, y1: this.sy(s.y - hy), x2: s.x + hx, y2: this.sy(s.y + hy), class: 'ed-axis' }, g);
      }
      const label = el('text', { x: s.x, y: this.sy(s.y), class: 'ed-label' }, g);
      label.textContent = s.name || SHAPE_TYPES[s.type];
      const sub = el('text', { x: s.x, y: this.sy(s.y) + 13 * px, class: 'ed-sub' }, g);
      const orient = s.type === 'cards'
        ? `${s.n} × ${CARD_TYPES[s.kind]?.name ?? 'SD'}${s.orient === 'flat' ? ' tumbadas' : ''}`
        : (s.type === 'hdd' ? HDD_ORIENTATIONS : ORIENTATIONS)[s.orient];
      sub.textContent = orient ? `${orient} · ${r2(s.depth)} mm` : `${r2(s.depth)} mm`;
    }
    if (this.selected && this.selection.size === 1) this.drawHandles(this.shapes.find((s) => s.id === this.selected));
    this.drawMeasures();
    this.drawDraft();
  }

  /**
   * Guías del imán (líneas magenta) y distancias desde lo elegido hasta lo más
   * cercano en cada dirección: otro hueco o el borde de la caja.
   */
  drawMeasures() {
    this.gMeasure.replaceChildren();
    if (this.tool !== 'select' || !this.selection.size) return;
    const px = this.mmPerPx();
    const sel = this.shapes.filter((s) => this.selection.has(s.id));
    const b = unionBounds(sel.map(shapeBounds).filter(Boolean));
    if (!b) return;
    // holgura de cada hueco: las tarjetas llevan la suya ya dentro del contorno
    const clearOf = (s) => (s.type === 'cards' ? 0 : this.clearance);
    const others = this.shapes.filter((s) => !this.selection.has(s.id) && s.type !== 'finger')
      .map((s) => { const ob = shapeBounds(s); return ob && { ...ob, c: clearOf(s) }; }).filter(Boolean);
    const box = { x0: 0, y0: 0, x1: this.dims.width, y1: this.dims.depth };
    if (this.selection.size > 1) {
      el('rect', { x: b.x0, y: this.sy(b.y1), width: b.x1 - b.x0, height: b.y1 - b.y0, class: 'ed-group' }, this.gMeasure);
    }
    for (const g of this.guides?.guides ?? []) {
      const [x1, y1, x2, y2] = g.axis === 'x' ? [g.at, g.from, g.at, g.to] : [g.from, g.at, g.to, g.at];
      el('line', { x1, y1: this.sy(y1), x2, y2: this.sy(y2), class: 'ed-guide' }, this.gMeasure);
    }
    const equal = new Set((this.guides?.equal ?? []).map((e) => `${e.axis}:${r2(e.gap)}`));
    const c = this.clearance;
    const cSel = Math.max(...sel.map(clearOf));
    for (const m of measureGaps(b, others, box)) {
      const [x1, y1, x2, y2] = m.line;
      const axis = m.dir === 'left' || m.dir === 'right' ? 'x' : 'y';
      const hot = equal.has(`${axis}:${r2(m.gap)}`);
      const g = el('g', { class: `ed-dist${m.toWall ? ' to-wall' : ''}${hot ? ' is-equal' : ''}` }, this.gMeasure);
      el('line', { x1, y1: this.sy(y1), x2, y2: this.sy(y2) }, g);
      const tick = 3 * px;
      for (const [x, y] of [[x1, y1], [x2, y2]]) {
        if (axis === 'x') el('line', { x1: x, y1: this.sy(y) - tick, x2: x, y2: this.sy(y) + tick }, g);
        else el('line', { x1: x - tick, y1: this.sy(y), x2: x + tick, y2: this.sy(y) }, g);
      }
      // pared que queda de verdad (los huecos llevan holgura alrededor)
      const wall = m.gap - cSel - (m.toWall ? 0 : m.other?.c ?? c);
      const text = c > 0 ? `${fmtMM(m.gap)} mm · pared ${fmtMM(Math.max(0, wall))} mm` : `${fmtMM(m.gap)} mm`;
      const w = text.length * 6.1 * px + 8 * px, h = 15 * px;
      // la etiqueta, en medio de la línea pero sin salirse del dibujo
      const pad = 8 - 1;
      const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
      const cx = clamp((x1 + x2) / 2, -pad + w / 2, this.dims.width + pad - w / 2);
      const cy = clamp(this.sy((y1 + y2) / 2), -pad + h / 2, this.dims.depth + pad - h / 2);
      el('rect', { x: cx - w / 2, y: cy - h / 2, width: w, height: h, rx: 4 * px, class: 'ed-dist-bg' }, g);
      const t = el('text', { x: cx, y: cy + 3.6 * px, class: 'ed-dist-text' }, g);
      t.textContent = text;
    }
  }

  /** Posición del tirador de tamaño de una forma (en mm de la caja). */
  handlePos(s) {
    const a = ((s.rot || 0) * Math.PI) / 180;
    let lx, ly;
    if (s.type === 'rect') { lx = s.w / 2; ly = s.h / 2; }
    else if (s.type === 'circle' || s.type === 'finger') { lx = s.d / 2; ly = 0; }
    else return null;
    return [s.x + lx * Math.cos(a) - ly * Math.sin(a), s.y + lx * Math.sin(a) + ly * Math.cos(a)];
  }

  drawHandles(s) {
    if (!s) return;
    const r = 5 * this.mmPerPx();
    const hp = this.handlePos(s);
    if (hp) el('circle', { cx: hp[0], cy: this.sy(hp[1]), r, class: 'ed-handle', 'data-handle': 'size' }, this.gHandles);
    if (s.type === 'polygon') {
      const a = ((s.rot || 0) * Math.PI) / 180;
      s.points.forEach(([px, py], i) => {
        const x = s.x + px * Math.cos(a) - py * Math.sin(a);
        const y = s.y + px * Math.sin(a) + py * Math.cos(a);
        el('circle', { cx: x, cy: this.sy(y), r: r * 0.8, class: 'ed-handle vertex', 'data-handle': `v${i}` }, this.gHandles);
      });
    }
  }

  drawDraft() {
    this.gDraft.replaceChildren();
    if (this.marquee) {
      const { start: [x0, y0], cursor: [x1, y1] } = this.marquee;
      el('rect', { x: Math.min(x0, x1), y: this.sy(Math.max(y0, y1)), width: Math.abs(x1 - x0), height: Math.abs(y1 - y0), class: 'ed-marquee' }, this.gDraft);
    }
    const d = this.draft;
    if (!d) return;
    if (d.kind === 'rect' || d.kind === 'circle') {
      const s = this.draftShape();
      if (s) el('path', { d: this.pathFor(shapeOutline(s, 8)), class: 'draft' }, this.gDraft);
    }
    if (d.kind === 'polygon' || d.kind === 'draw') {
      const pts = d.kind === 'polygon' && d.cursor ? [...d.points, d.cursor] : d.points;
      if (pts.length) {
        el('polyline', { points: pts.map(([x, y]) => `${r2(x)},${r2(this.sy(y))}`).join(' '), class: 'draft' }, this.gDraft);
      }
      if (d.kind === 'polygon' && d.points.length) {
        const [x, y] = d.points[0];
        el('circle', { cx: x, cy: this.sy(y), r: 4 * this.mmPerPx(), class: 'ed-handle start' }, this.gDraft);
      }
    }
  }

  draftShape() {
    const d = this.draft;
    if (d.kind === 'rect') {
      const [x0, y0] = d.start, [x1, y1] = d.cursor ?? d.start;
      const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
      return { type: 'rect', x: (x0 + x1) / 2, y: (y0 + y1) / 2, w, h, r: 0, rot: 0 };
    }
    if (d.kind === 'circle') {
      const [x0, y0] = d.start, [x1, y1] = d.cursor ?? d.start;
      return { type: 'circle', x: x0, y: y0, d: 2 * Math.hypot(x1 - x0, y1 - y0), rot: 0 };
    }
    return null;
  }

  // ---------- cambios ----------
  emit(commit) {
    this.render();
    this.hooks.onChange(this.shapes, commit);
  }

  add(shape) {
    const s = { id: this.hooks.newId(), rot: 0, ...shape };
    if (!s.name) {
      const n = this.shapes.filter((x) => x.type === s.type).length + 1;
      s.name = `${s.type === 'finger' ? 'Dedo' : SHAPE_TYPES[s.type]} ${n}`;
    }
    this.shapes = [...this.shapes, s];
    this.selected = s.id;
    this.emit(true);
    this.hooks.onSelect(s.id);
    this.setTool('select');
  }

  update(id, patch, commit = true) {
    this.shapes = this.shapes.map((s) => (s.id === id ? { ...s, ...patch } : s));
    this.emit(commit);
  }

  /** Cambia varias formas a la vez: { id: patch }. */
  updateMany(patches, commit = true) {
    this.shapes = this.shapes.map((s) => (patches[s.id] ? { ...s, ...patches[s.id] } : s));
    this.emit(commit);
  }

  /** Borra las formas elegidas. */
  removeSelected() {
    if (!this.selection.size) return;
    this.shapes = this.shapes.filter((x) => !this.selection.has(x.id));
    this.selection = new Set();
    this.selected = null;
    this.emit(true);
    this.hooks.onSelect(null);
    this.hooks.onSelection?.([]);
  }

  // ---------- ratón ----------
  onDown(e) {
    if (!this.dims || e.button !== 0) return;
    const p = this.toMM(e);
    const sp = [snap(p[0]), snap(p[1])];
    this.svg.setPointerCapture(e.pointerId);

    if (this.tool === 'select') {
      const handle = e.target.closest('[data-handle]');
      const shapeEl = e.target.closest('.ed-shape');
      if (handle && this.selected) {
        const s = this.shapes.find((x) => x.id === this.selected);
        this.drag = { kind: handle.dataset.handle, id: s.id, orig: s };
        return;
      }
      const add = e.shiftKey || e.metaKey || e.ctrlKey;
      if (shapeEl) {
        const id = shapeEl.dataset.id;
        if (add) { this.select(id, { add: true }); if (!this.selection.has(id)) return; }
        else if (!this.selection.has(id)) this.select(id);
        else if (this.selected !== id) { this.selected = id; this.hooks.onSelect(id); }
        // se mueven todas las elegidas
        const origs = this.shapes.filter((x) => this.selection.has(x.id));
        this.drag = {
          kind: 'move', start: p, origs, moved: false,
          bounds: unionBounds(origs.map(shapeBounds).filter(Boolean)),
          others: this.shapes.filter((x) => !this.selection.has(x.id) && x.type !== 'finger').map(shapeBounds).filter(Boolean),
        };
        return;
      }
      // en un sitio vacío: recuadro para elegir varias
      this.marquee = { start: p, cursor: p, add, base: add ? [...this.selection] : [] };
      if (!add) this.select(null);
      return;
    }
    if (this.tool === 'rect' || this.tool === 'circle') {
      this.draft = { kind: this.tool, start: sp, cursor: sp };
    } else if (this.tool === 'finger') {
      this.add({ type: 'finger', x: sp[0], y: sp[1], d: 18, depth: 10 });
    } else if (this.tool === 'polygon') {
      if (!this.draft) this.draft = { kind: 'polygon', points: [] };
      const pts = this.draft.points;
      const near = pts.length >= 3 && Math.hypot(sp[0] - pts[0][0], sp[1] - pts[0][1]) < 8 * this.mmPerPx();
      if (near) { this.finishPolygon(); return; }
      pts.push(sp);
    } else if (this.tool === 'draw') {
      this.draft = { kind: 'draw', points: [p] };
    }
    this.drawDraft();
  }

  onMove(e) {
    if (!this.dims) return;
    const p = this.toMM(e);
    const sp = [snap(p[0]), snap(p[1])];
    if (this.drag) {
      const { kind, orig } = this.drag;
      if (kind === 'move') {
        const { origs, bounds, others } = this.drag;
        let dx = p[0] - this.drag.start[0], dy = p[1] - this.drag.start[1];
        if (!this.drag.moved && Math.hypot(dx, dy) < 2 * this.mmPerPx()) return; // un clic no mueve
        this.drag.moved = true;
        this.guides = null;
        if (this.magnet && !e.altKey && bounds) {
          // imán: a bordes y centros de los demás huecos y de la caja
          const sn = snapMove(moveBounds(bounds, dx, dy), others, this.dims.inner, MAGNET_PX * this.mmPerPx());
          const sx = sn.dx !== 0 || sn.guides.some((g) => g.axis === 'x') || sn.equal.some((q) => q.axis === 'x');
          const sy = sn.dy !== 0 || sn.guides.some((g) => g.axis === 'y') || sn.equal.some((q) => q.axis === 'y');
          dx = sx ? dx + sn.dx : snap(dx);
          dy = sy ? dy + sn.dy : snap(dy);
          this.guides = sn;
        } else {
          dx = snap(dx);
          dy = snap(dy);
        }
        const patches = Object.fromEntries(origs.map((o) => [o.id, { x: r2(o.x + dx), y: r2(o.y + dy) }]));
        this.updateMany(patches, false);
      } else if (kind === 'size') {
        // tamaño medido en los ejes propios de la forma (respeta el giro)
        const a = ((orig.rot || 0) * Math.PI) / 180;
        const vx = sp[0] - orig.x, vy = sp[1] - orig.y;
        const lx = vx * Math.cos(a) + vy * Math.sin(a);
        const ly = -vx * Math.sin(a) + vy * Math.cos(a);
        if (orig.type === 'rect') this.update(orig.id, { w: Math.max(1, snap(2 * Math.abs(lx))), h: Math.max(1, snap(2 * Math.abs(ly))) }, false);
        else this.update(orig.id, { d: Math.max(1, snap(2 * Math.hypot(lx, ly))) }, false);
      } else if (kind.startsWith('v')) {
        const i = Number(kind.slice(1));
        const a = ((orig.rot || 0) * Math.PI) / 180;
        const vx = sp[0] - orig.x, vy = sp[1] - orig.y;
        const pt = [r2(vx * Math.cos(a) + vy * Math.sin(a)), r2(-vx * Math.sin(a) + vy * Math.cos(a))];
        const points = orig.points.map((q, j) => (j === i ? pt : q));
        this.update(orig.id, { points }, false);
      }
      return;
    }
    if (this.marquee) {
      this.marquee.cursor = p;
      this.drawDraft();
      return;
    }
    if (!this.draft) return;
    if (this.draft.kind === 'draw') {
      if (e.buttons & 1) {
        const last = this.draft.points[this.draft.points.length - 1];
        if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 0.4) this.draft.points.push(p);
      }
    } else {
      this.draft.cursor = sp;
    }
    this.drawDraft();
  }

  onUp() {
    if (this.drag) {
      const { kind, moved } = this.drag;
      this.drag = null;
      this.guides = null;
      if (kind !== 'move' || moved) this.emit(true);
      else this.render();
      return;
    }
    if (this.marquee) {
      const m = this.marquee;
      this.marquee = null;
      const r = { x0: Math.min(m.start[0], m.cursor[0]), x1: Math.max(m.start[0], m.cursor[0]), y0: Math.min(m.start[1], m.cursor[1]), y1: Math.max(m.start[1], m.cursor[1]) };
      this.drawDraft();
      if (r.x1 - r.x0 < 1 && r.y1 - r.y0 < 1) return;
      // las que toca el recuadro
      const hit = this.shapes.filter((s) => {
        const b = shapeBounds(s);
        return b && b.x0 < r.x1 && b.x1 > r.x0 && b.y0 < r.y1 && b.y1 > r.y0;
      }).map((s) => s.id);
      this.selectMany([...new Set([...m.base, ...hit])]);
      return;
    }
    const d = this.draft;
    if (!d) return;
    if (d.kind === 'rect' || d.kind === 'circle') {
      const s = this.draftShape();
      this.draft = null;
      if (d.kind === 'rect') {
        // un clic sin arrastrar crea un rectángulo de 30 × 20
        const tiny = s.w < 2 || s.h < 2;
        this.add({ type: 'rect', x: r2(s.x), y: r2(s.y), w: tiny ? 30 : r2(s.w), h: tiny ? 20 : r2(s.h), r: 1, depth: 10 });
      } else {
        this.add({ type: 'circle', x: r2(s.x), y: r2(s.y), d: s.d < 2 ? 20 : r2(s.d), depth: 10 });
      }
    } else if (d.kind === 'draw') {
      const pts = simplify(d.points, 0.4);
      this.draft = null;
      if (pts.length >= 3) this.add(polygonFromPoints(pts));
      else this.drawDraft();
    }
  }

  finishPolygon() {
    const d = this.draft;
    if (!d || d.kind !== 'polygon') return;
    // el doble clic añade un punto repetido: se quitan los duplicados
    const pts = d.points.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.01);
    this.draft = null;
    if (pts.length >= 3) this.add(polygonFromPoints(pts));
    else this.drawDraft();
  }

  onKey(e) {
    if (!this.svg.isConnected || this.svg.closest('[hidden]') || !this.svg.getClientRects().length) return;
    // con una ventana abierta encima, las teclas son suyas
    if (document.querySelector('dialog[open]')) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    if (e.key === 'Escape') {
      if (this.draft) { this.draft = null; this.drawDraft(); }
      else this.select(null);
      return;
    }
    if (e.key === 'Enter' && this.draft?.kind === 'polygon') { this.finishPolygon(); return; }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a' && this.tool === 'select') {
      e.preventDefault();
      this.selectMany(this.shapes.map((x) => x.id));
      return;
    }
    if (!this.selection.size) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.removeSelected();
      return;
    }
    const step = e.shiftKey ? 5 : SNAP;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      const patches = Object.fromEntries(this.shapes.filter((x) => this.selection.has(x.id)).map((x) => [x.id, { x: r2(x.x + dx), y: r2(x.y + dy) }]));
      this.updateMany(patches);
    }
  }
}
