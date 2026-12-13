// Editor 2D (vista desde arriba) de los huecos de una caja a medida.
// SVG en milímetros. En pantalla, Y crece hacia arriba (hacia el fondo de la caja).

import { shapeOutline, shapeParts, polygonFromPoints, SHAPE_TYPES } from './core/custom.js';
import { ORIENTATIONS } from './core/photo.js';
import { PITCH, BIN_CLEARANCE, BIN_CORNER_RADIUS } from './core/spec.js';

const NS = 'http://www.w3.org/2000/svg';
const SNAP = 0.5;
const snap = (v) => Math.round(v / SNAP) * SNAP;
const r2 = (v) => Math.round(v * 100) / 100;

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
  select: 'Arrastra una forma para moverla; usa el punto naranja para cambiar su tamaño. Supr borra, las flechas la mueven 0,5 mm (con Mayús, 5 mm).',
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
    this.selected = null;
    this.tool = 'select';
    this.dims = null;
    this.draft = null; // forma en construcción

    this.svg = el('svg', { class: 'editor-svg', role: 'application', 'aria-label': 'Editor de huecos, vista desde arriba' }, container);
    this.gGrid = el('g', { class: 'ed-grid' }, this.svg);
    this.gBin = el('g', { class: 'ed-bin' }, this.svg);
    this.gShapes = el('g', { class: 'ed-shapes' }, this.svg);
    this.gDraft = el('g', { class: 'ed-draft' }, this.svg);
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
    if (this.selected && !shapes.some((s) => s.id === this.selected)) this.selected = null;
    this.render();
  }

  select(id) {
    this.selected = id;
    this.render();
    this.hooks.onSelect(id);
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
      const g = el('g', { class: `ed-shape${s.id === this.selected ? ' is-selected' : ''}${s.type === 'finger' ? ' is-finger' : ''}`, 'data-id': s.id }, this.gShapes);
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
      sub.textContent = ORIENTATIONS[s.orient] ? `${ORIENTATIONS[s.orient]} · ${r2(s.depth)} mm` : `${r2(s.depth)} mm`;
    }
    if (this.selected) this.drawHandles(this.shapes.find((s) => s.id === this.selected));
    this.drawDraft();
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
      if (shapeEl) {
        const s = this.shapes.find((x) => x.id === shapeEl.dataset.id);
        if (this.selected !== s.id) this.select(s.id);
        this.drag = { kind: 'move', id: s.id, start: p, orig: s, moved: false };
        return;
      }
      this.select(null);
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
        const dx = snap(p[0] - this.drag.start[0]), dy = snap(p[1] - this.drag.start[1]);
        if (dx || dy) this.drag.moved = true;
        this.update(orig.id, { x: r2(orig.x + dx), y: r2(orig.y + dy) }, false);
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
      if (kind !== 'move' || moved) this.emit(true);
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
    if (!this.selected) return;
    const s = this.shapes.find((x) => x.id === this.selected);
    if (!s) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.shapes = this.shapes.filter((x) => x.id !== s.id);
      this.selected = null;
      this.emit(true);
      this.hooks.onSelect(null);
      return;
    }
    const step = e.shiftKey ? 5 : SNAP;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
    if (moves[e.key]) {
      e.preventDefault();
      const [dx, dy] = moves[e.key];
      this.update(s.id, { x: r2(s.x + dx), y: r2(s.y + dy) });
    }
  }
}
