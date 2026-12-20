// Pestaña "Cajas a medida": editor 2D + propiedades + descargas.

import { isUnitField, unitToField, fieldToUnit, snapUnitFields } from './height-field.js';
import { ShapeEditor, TOOL_HINTS } from './editor.js';
import {
  DEFAULT_CUSTOM, SHAPE_TYPES, exampleShapes, newShapeId, customDimensions,
  validateShapes, fitToShapes, shapeSize, placeNewShape, printedVolume, overlapsOthers, resizePolygon, sanitizeDesign, designFile, SIDES,
  isLightBox, MODES, presetGhosts, holeMeasures,
} from './core/custom.js';
import { DENSITY, HEIGHT_UNIT, LIP_HEIGHT } from './core/spec.js';
import { toSTL, to3MF, normalizePositions } from './core/export.js';
import { defaultPhotoDepth, photoSummary, usesSaddles, defaultSaddles, stopEnds } from './core/photo.js';
import { initPhotoDialog } from './photo-dialog.js';
import { defaultHddDepth, hddSummary, hddAutoDepth, hddFootprint } from './core/hdd.js';
import { initHddDialog } from './hdd-dialog.js';
import { packShapes } from './core/pack.js';
import { largestFreeRect } from './core/freespace.js';
import { defaultCards, cardAutoDepth, cardSummary } from './core/cards.js';

const isPhoto = (s) => s?.type === 'camera' || s?.type === 'lens';
const isHdd = (s) => s?.type === 'hdd';
/** Piezas con medidas propias (cámaras, objetivos y discos): se recolocan y la caja crece sola. */
const isCards = (s) => s?.type === 'cards';
const isPreset = (s) => isPhoto(s) || isHdd(s) || isCards(s);
const presetDepth = (s) => (isHdd(s) ? defaultHddDepth(s) : isCards(s) ? cardAutoDepth(s) : defaultPhotoDepth(s));
/** ¿La profundidad se calcula sola? (discos y tarjetas, salvo que se escriba a mano) */
const isAutoDepth = (s) => (isHdd(s) || isCards(s)) && s.autoDepth !== false;
/** Profundidad automática según lo que permite la caja. */
const autoDepth = (s, max) => (isCards(s) ? cardAutoDepth(s, max) : hddAutoDepth(s, max));

export function initCustom({ state, viewer, worker, save, isActive, fmt, download }) {
  const $ = (sel) => document.querySelector(sel);
  state.custom = {
    opts: { ...DEFAULT_CUSTOM, ...state.custom?.opts },
    shapes: Array.isArray(state.custom?.shapes) ? state.custom.shapes : exampleShapes(),
    name: state.custom?.name ?? '',
    mode: MODES.includes(state.custom?.mode) ? state.custom.mode : 'free',
    // ya se ha respondido «¿para qué es esta caja?»
    chosen: state.custom?.chosen === true,
  };
  const C = state.custom;
  const form = $('#custom-controls');
  snapUnitFields(form);
  let requestId = 0;
  let timer = null;
  let last = null;
  let selected = null;

  // ---------- historial (deshacer / rehacer) ----------
  const history = [JSON.stringify({ shapes: C.shapes, opts: C.opts })];
  let cursor = 0;
  function commit() {
    const snap = JSON.stringify({ shapes: C.shapes, opts: C.opts });
    if (snap === history[cursor]) return;
    history.splice(cursor + 1);
    history.push(snap);
    if (history.length > 100) history.shift();
    cursor = history.length - 1;
    updateUndo();
  }
  function restore(i) {
    cursor = i;
    const { shapes, opts } = JSON.parse(history[i]);
    C.shapes = shapes;
    Object.assign(C.opts, opts);
    writeForm();
    editor.setShapes(C.shapes);
    editor.setDims(customDimensions(C.opts));
    renderProps();
    renderList();
    updateUndo();
    schedule();
  }
  function updateUndo() {
    $('#ed-undo').disabled = cursor <= 0;
    $('#ed-redo').disabled = cursor >= history.length - 1;
  }
  $('#ed-undo').addEventListener('click', () => cursor > 0 && restore(cursor - 1));
  $('#ed-redo').addEventListener('click', () => cursor < history.length - 1 && restore(cursor + 1));
  window.addEventListener('keydown', (e) => {
    if (!isActive() || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
    if (document.querySelector('dialog[open]')) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    e.preventDefault();
    if (e.shiftKey) { if (cursor < history.length - 1) restore(cursor + 1); }
    else if (cursor > 0) restore(cursor - 1);
  });

  // ---------- editor ----------
  const editor = new ShapeEditor($('#editor-canvas'), {
    newId: () => newShapeId(C.shapes),
    onTool: (tool) => onTool(tool),
    onChange: (shapes, isCommit) => {
      C.shapes = shapes;
      renderList();
      renderProps();
      schedule();
      if (isCommit) commit();
    },
    onSelect: (id) => {
      selected = id;
      renderList();
      renderProps();
    },
    onSelection: () => updateArrangeCount(),
  });

  // ---------- alinear, repartir e imán ----------
  function updateArrangeCount() {
    const n = editor.selection.size;
    $('#ed-arrange-count').textContent = n > 1 ? `${n} elegidos` : n === 1 ? '1 elegido · alinea con la caja' : 'Sin elegir: se ordenan todos';
  }
  $('#ed-magnet').addEventListener('click', (e) => {
    editor.magnet = !editor.magnet;
    e.currentTarget.setAttribute('aria-pressed', String(editor.magnet));
  });
  const alignTo = () => {
    // con una sola forma, «entre sí» no hace nada: se alinea con la caja
    const v = document.querySelector('[name="align-to"]:checked')?.value ?? 'each';
    return editor.targets().length < 2 ? 'box' : v;
  };
  for (const b of document.querySelectorAll('[data-align]')) {
    b.addEventListener('click', () => editor.arrange('align', { mode: b.dataset.align, to: alignTo() }));
  }
  for (const b of document.querySelectorAll('[data-dist]')) {
    b.addEventListener('click', () => {
      const mode = b.dataset.mode;
      // la separación entre contornos es la pared más la holgura de los dos huecos
      const wall = Math.max(0, parseFloat($('#ed-gap').value) || 0);
      const n = editor.arrange('distribute', { axis: b.dataset.dist, mode, gap: wall + 2 * (C.opts.clearance || 0) });
      if (mode !== 'equal' || editor.targets().length >= 3) return;
      if (!n) $('#editor-hint').textContent = 'Para repartir con la misma separación hacen falta al menos 3 huecos (o usa «por toda la caja» o «pared»).';
    });
  }

  // recoloca todo para que la caja salga con las menos celdas posibles
  $('#ed-pack').addEventListener('click', () => {
    const hint = $('#editor-hint');
    if (!C.shapes.length) { hint.textContent = 'Primero añade algún hueco.'; return; }
    const wall = Math.max(0, parseFloat($('#ed-gap').value) || 0);
    const rotate = $('#ed-pack-rotate').checked;
    const res = packShapes(C.shapes, C.opts, { wall, rotate });
    if (!res) {
      hint.textContent = `No caben en una caja de 12 × 12 celdas con ${fmt(wall)} mm de pared. Prueba con menos pared o en dos cajas.`;
      return;
    }
    const before = `${C.opts.cellsX} × ${C.opts.cellsY}`;
    const turned = res.shapes.filter((s, i) => s.type !== 'finger' && (s.rot || 0) !== (C.shapes[i].rot || 0)).length;
    C.opts.cellsX = res.cellsX;
    C.opts.cellsY = res.cellsY;
    C.shapes = res.shapes;
    writeForm();
    editor.setDims(customDimensions(C.opts));
    editor.setShapes(C.shapes);
    renderList();
    renderProps();
    schedule();
    commit();
    const now = `${res.cellsX} × ${res.cellsY}`;
    const spin = !rotate ? ' sin girar ninguno' : turned ? ` y ${turned === 1 ? 'uno girado' : `${turned} girados`} 90°` : '';
    hint.textContent = now === before
      ? `Recolocados con ${fmt(wall)} mm de pared${spin}. La caja sigue en ${now} celdas: es lo mínimo para estos huecos.`
      : `Recolocados con ${fmt(wall)} mm de pared${spin}: la caja pasa de ${before} a ${now} celdas. Si no te gusta, deshaz con ⌘Z.`;
  });

  // un hueco nuevo con el mayor rectángulo que queda libre
  $('#ed-fill').addEventListener('click', () => {
    const hint = $('#editor-hint');
    const wall = Math.max(0, parseFloat($('#ed-gap').value) || 0);
    const r = largestFreeRect(C.shapes, C.opts, { wall });
    if (!r) {
      hint.textContent = `No queda sitio libre para otro hueco con ${fmt(wall)} mm de pared. Prueba con menos pared o una caja más grande.`;
      return;
    }
    const d = customDimensions(C.opts);
    const depth = Math.floor(d.maxDepth * 2) / 2;
    const n = C.shapes.filter((s) => /^Espacio libre/.test(s.name || '')).length + 1;
    editor.add({ type: 'rect', ...r, r: Math.min(2, r.w / 4, r.h / 4), depth, name: n > 1 ? `Espacio libre ${n}` : 'Espacio libre' });
    hint.textContent = `Hueco de ${fmt(r.w)} × ${fmt(r.h)} mm en el espacio libre, con ${fmt(wall)} mm de pared y todo el hondo (${fmt(depth)} mm). Cambia sus medidas a la derecha, o pulsa otra vez para aprovechar el siguiente espacio.`;
  });

  const setTool = (tool) => editor.setTool(tool);
  function onTool(tool) {
    for (const b of document.querySelectorAll('[data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
    $('#editor-hint').textContent = TOOL_HINTS[tool];
  }
  for (const b of document.querySelectorAll('[data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
  const TOOL_KEYS = { v: 'select', r: 'rect', c: 'circle', p: 'polygon', l: 'draw', d: 'finger' };
  window.addEventListener('keydown', (e) => {
    if (!isActive() || e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
    const tool = TOOL_KEYS[e.key.toLowerCase()];
    if (dialog.isOpen()) return;
    if (tool && (C.mode === 'free' || tool === 'select' || tool === 'finger')) setTool(tool);
  });

  // ---------- formulario de la caja ----------
  function writeForm() {
    for (const el of form.querySelectorAll('[data-copt]')) {
      const v = C.opts[el.dataset.copt];
      if (el.type === 'checkbox') el.checked = !!v;
      else el.value = isUnitField(el) ? unitToField(el, v) : v;
    }
    $('#custom-name').value = C.name;
    for (const el of form.querySelectorAll('[data-cmode]')) el.checked = el.value === C.mode;
    document.body.dataset.cmode = C.mode;
    for (const el of form.querySelectorAll('[data-wall]')) el.checked = !C.opts.open?.[el.dataset.wall];
    syncHints();
  }

  function syncHints() {
    const d = customDimensions(C.opts);
    const allOpen = Object.values(d.open).every(Boolean);
    $('#custom-walls-toggle').textContent = allOpen ? 'Poner todas' : 'Quitar todas';
    $('#custom-height-hint').textContent =
      `${fmt(d.width)} × ${fmt(d.depth)} mm por fuera · huecos de hasta ${fmt(d.maxDepth)} mm de hondo` +
      (C.opts.lip && !isLightBox(C.opts, C.shapes) ? ` · ${fmt(LIP_HEIGHT)} mm de labio encima` : '');
    document.body.dataset.cmagnets = String(!!C.opts.magnets);
    editor.setClearance(C.opts.clearance);
    // sillas: la opción de caja vacía solo aparece si hay algún objetivo sobre sillas
    const light = isLightBox(C.opts, C.shapes);
    document.body.dataset.csaddles = String(C.shapes.some(usesSaddles));
    document.body.dataset.clight = String(light);
    if (light) $('#custom-height-hint').textContent += ` · caja vacía con borde de ${fmt(Math.min(C.opts.rimUnits, C.opts.heightUnits) * HEIGHT_UNIT)} mm`;
  }

  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.id === 'custom-name') { C.name = el.value.slice(0, 60); save(); return; }
    if (el.dataset.cmode !== undefined) { setMode(el.value); return; }
    if (el.dataset.wall) {
      C.opts.open = { ...DEFAULT_CUSTOM.open, ...C.opts.open, [el.dataset.wall]: !el.checked };
      syncHints();
      editor.setDims(customDimensions(C.opts));
      schedule();
      commit();
      return;
    }
    const key = el.dataset.copt;
    if (!key) return;
    if (el.type === 'checkbox') C.opts[key] = el.checked;
    else if (isUnitField(el)) {
      const u = fieldToUnit(el);
      if (u === null) return;
      C.opts[key] = u;
    } else {
      const v = parseFloat(el.value);
      if (!Number.isFinite(v)) return;
      const integer = el.step === '1';
      let val = integer ? Math.round(v) : v;
      if (el.min !== '') val = Math.max(parseFloat(el.min), val);
      if (el.max !== '') val = Math.min(parseFloat(el.max), val);
      C.opts[key] = val;
    }
    syncHints();
    editor.setDims(customDimensions(C.opts));
    schedule();
    commitSoon();
  });

  let commitTimer = null;
  function commitSoon() {
    clearTimeout(commitTimer);
    commitTimer = setTimeout(commit, 600);
  }

  $('#custom-walls-toggle').addEventListener('click', () => {
    const allOpen = Object.values(customDimensions(C.opts).open).every(Boolean);
    C.opts.open = Object.fromEntries(Object.keys(DEFAULT_CUSTOM.open).map((k) => [k, !allOpen]));
    writeForm();
    editor.setDims(customDimensions(C.opts));
    schedule();
    commit();
  });

  // tamaño mínimo en celdas, altura suficiente (solo sube) y formas centradas
  function applyFit() {
    const fit = fitToShapes(C.shapes, C.opts);
    if (!fit) return;
    C.opts.cellsX = Math.min(12, fit.cellsX);
    C.opts.cellsY = Math.min(12, fit.cellsY);
    C.opts.heightUnits = Math.max(C.opts.heightUnits, fit.heightUnits);
    C.shapes = C.shapes.map((s) => ({ ...s, x: Math.round((s.x + fit.dx) * 100) / 100, y: Math.round((s.y + fit.dy) * 100) / 100 }));
    writeForm();
    editor.setDims(customDimensions(C.opts));
    editor.setShapes(C.shapes);
    renderList();
    renderProps();
    schedule();
    commit();
  }
  $('#custom-fit').addEventListener('click', applyFit);

  /** En modo fotografía o discos la caja crece sola si una pieza no cabe. */
  function growIfNeeded() {
    if (C.mode === 'free') return;
    const d = customDimensions(C.opts);
    const tooBig = C.shapes.some((s) => (s.depth > d.maxDepth + 1e-6) || validateShapes([s], C.opts).some((w) => w.text.includes('se sale')));
    if (tooBig) applyFit();
  }

  /** Si una cámara u objetivo ha crecido y pisa a otro, se recoloca; luego la caja crece si hace falta. */
  function makeRoom(id) {
    const s = C.shapes.find((x) => x.id === id);
    if (s && C.mode !== 'free' && overlapsOthers(s, C.shapes, C.opts)) {
      const others = C.shapes.filter((x) => x.id !== id);
      editor.update(id, placeNewShape(others, s, C.opts));
    }
    growIfNeeded();
  }

  function setMode(mode) {
    C.mode = MODES.includes(mode) ? mode : 'free';
    C.chosen = true;
    document.body.dataset.cmode = C.mode;
    if (C.mode !== 'free') {
      // el equipo fotográfico y los discos agradecen algo más de holgura
      if (C.opts.clearance === DEFAULT_CUSTOM.clearance) C.opts.clearance = 1;
      // las formas de ejemplo (destornillador…) no pintan nada aquí
      if (JSON.stringify(C.shapes) === JSON.stringify(exampleShapes())) {
        C.shapes = [];
        selected = null;
        editor.setShapes(C.shapes);
      }
      if (editor.tool !== 'select' && editor.tool !== 'finger') setTool('select');
    }
    writeForm();
    editor.setDims(customDimensions(C.opts));
    renderList();
    renderProps();
    schedule();
    commit();
  }

  /** Añade una cámara u objetivo (ya medido) donde la caja salga más pequeña. */
  function addPhoto(shape) {
    const s = { ...shape, depth: isAutoDepth(shape) ? autoDepth(shape, customDimensions(C.opts).maxDepth) : shape.depth ?? presetDepth(shape) };
    editor.add({ ...s, ...placeNewShape(C.shapes, s, C.opts) });
    growIfNeeded();
  }

  const dialog = initPhotoDialog({
    fmt,
    maxDepth: () => customDimensions(C.opts).maxDepth,
    boxHeight: () => C.opts.heightUnits * HEIGHT_UNIT,
    designLenses: () => C.shapes.filter((x) => x.type === 'lens'),
    onChoose: (mode) => setMode(mode),
    onHdd: () => hddDialog.catalog(),
    onAdd: (shape) => addPhoto(shape),
    onUpdate: (id, shape) => {
      editor.update(id, shape);
      makeRoom(id);
      renderProps();
    },
  });
  // tarjetas de memoria: se añaden con 6 SD de pie y se cambian en el panel
  for (const b of document.querySelectorAll('[data-add-cards]')) {
    b.addEventListener('click', () => {
      addPhoto(defaultCards('sd'));
      setTool('select');
    });
  }

  // discos semitransparentes en la vista 3D
  $('#show-ghosts').addEventListener('change', (e) => viewer.setGhostsVisible(e.target.checked));
  // cotas en la vista 3D (se recuerda si estaban puestas)
  const dimsBox = $('#show-dims');
  dimsBox.checked = localStorage.getItem('gf-show-dims') === '1';
  viewer.setDimsVisible(dimsBox.checked);
  dimsBox.addEventListener('change', () => {
    localStorage.setItem('gf-show-dims', dimsBox.checked ? '1' : '0');
    viewer.setDimsVisible(dimsBox.checked);
  });

  const hddDialog = initHddDialog({
    dialog: document.querySelector('#photo-dialog'),
    fmt,
    maxDepth: () => customDimensions(C.opts).maxDepth,
    onAdd: (shapes) => { for (const s of shapes) addPhoto(s); },
    onUpdate: (id, shape) => {
      editor.update(id, shape);
      makeRoom(id);
      renderProps();
    },
  });
  $('#photo-add').addEventListener('click', () => dialog.catalog());
  $('#photo-add-top').addEventListener('click', () => dialog.catalog());
  $('#hdd-add').addEventListener('click', () => hddDialog.catalog());
  $('#hdd-add-top').addEventListener('click', () => hddDialog.catalog());
  $('#shape-edit-plan').addEventListener('click', () => {
    const s = C.shapes.find((x) => x.id === selected);
    if (isPhoto(s)) dialog.plan(structuredClone(s), { editId: s.id });
  });
  $('#shape-edit-hdd').addEventListener('click', () => {
    const s = C.shapes.find((x) => x.id === selected);
    if (isHdd(s)) hddDialog.setup(structuredClone(s), { editId: s.id });
  });
  $('#design-new').addEventListener('click', () => {
    if (C.shapes.length && !window.confirm('Se vaciará el diseño actual. Si quieres conservarlo, pulsa «Guardar» antes. ¿Empezar una caja nueva?')) return;
    C.shapes = [];
    C.name = '';
    C.opts = { ...DEFAULT_CUSTOM };
    C.mode = 'free';
    C.chosen = false;
    selected = null;
    writeForm();
    editor.setDims(customDimensions(C.opts));
    editor.setShapes(C.shapes);
    renderList();
    renderProps();
    schedule();
    commit();
    dialog.start();
  });

  // añadir formas con medidas exactas, en el centro de la caja
  for (const b of document.querySelectorAll('[data-add]')) {
    b.addEventListener('click', () => {
      const d = customDimensions(C.opts);
      const c = { x: Math.round(d.width / 2 * 2) / 2, y: Math.round(d.depth / 2 * 2) / 2, depth: Math.min(10, d.maxDepth) };
      const t = b.dataset.add;
      if (t === 'rect') editor.add({ type: 'rect', w: 30, h: 20, r: 1, ...c });
      if (t === 'circle') editor.add({ type: 'circle', d: 20, ...c });
      if (t === 'finger') editor.add({ type: 'finger', d: 18, ...c });
      setTool('select');
      // lleva el foco al ancho para escribir la medida directamente
      setTimeout(() => $(`[data-prop="${t === 'rect' ? 'w' : 'd'}"]`)?.select(), 0);
    });
  }

  // ---------- propiedades de la forma seleccionada ----------
  const propsBox = $('#shape-props');
  function renderProps() {
    const s = C.shapes.find((x) => x.id === selected);
    propsBox.hidden = !s;
    if (!s) return;
    propsBox.dataset.type = s.type;
    $('#shape-props-title').textContent = SHAPE_TYPES[s.type];
    const size = shapeSize(s);
    const values = { ...s, name: s.name ?? '', w: s.type === 'polygon' ? size.w : s.w, h: s.type === 'polygon' ? size.h : s.h, r: s.r ?? 0, rot: s.rot ?? 0 };
    for (const el of propsBox.querySelectorAll('[data-prop]')) {
      if (el.type === 'radio') { el.checked = el.value === (s[el.dataset.prop] ?? (el.dataset.prop === 'support' ? 'cradle' : undefined)); continue; }
      if (el.dataset.prop === 'autoDepth') { el.checked = isAutoDepth(s); continue; }
      if (document.activeElement === el) continue; // no pisar lo que se está escribiendo
      const v = values[el.dataset.prop];
      el.value = typeof v === 'number' ? Math.round(v * 100) / 100 : v ?? '';
    }
    renderDepthMax(s);
    const w = validateShapes([s], C.opts);
    $('#shape-warn').textContent = w.map((x) => x.text).join(' ');
    if (isPhoto(s)) $('#photo-summary').textContent = photoSummary(s, fmt);
    if (isCards(s)) $('#cards-summary').textContent = cardSummary(s, fmt);
    if (isHdd(s)) {
      const out = Math.round((hddFootprint(s).z - s.depth) * 10) / 10;
      $('#hdd-summary').textContent = `${hddSummary(s, fmt)} · ${out > 0 ? `sobresale ${fmt(out)} mm` : 'queda entero dentro'}`;
    }
    $('#shape-support').hidden = !(s.type === 'lens' && s.orient === 'horizontal');
    $('#shape-stops').hidden = !usesSaddles(s);
    for (const cb of propsBox.querySelectorAll('[data-stop]')) cb.checked = stopEnds(s)[cb.dataset.stop];
  }

  /** Altura de caja (en unidades) que hace falta para un hueco de esa profundidad. */
  function unitsForDepth(depth) {
    for (let u = C.opts.heightUnits; u <= 30; u++) if (customDimensions({ ...C.opts, heightUnits: u }).maxDepth >= depth - 1e-6) return u;
    return null;
  }

  /** Bajo la profundidad: lo máximo que permite la altura de la caja, y qué hacer si se pasa. */
  function renderDepthMax(s) {
    const box = $('#shape-depth-max');
    const d = customDimensions(C.opts);
    const max = Math.floor(d.maxDepth * 10) / 10;
    const height = C.opts.heightUnits * HEIGHT_UNIT;
    const over = s.depth > d.maxDepth + 1e-6;
    box.classList.toggle('is-over', over);
    if (over) {
      const u = unitsForDepth(s.depth);
      box.innerHTML = `Pasa del máximo: con ${fmt(height)} mm de altura de caja caben <b>${fmt(max)} mm</b> de hondo.`
        + (u ? ` <button type="button" class="link-btn" data-depth-act="raise" data-units="${u}">Subir la caja a ${fmt(u * HEIGHT_UNIT)} mm</button>` : '')
        + ` <button type="button" class="link-btn" data-depth-act="max">Bajar a ${fmt(max)} mm</button>`;
    } else {
      const canMax = !isAutoDepth(s) && s.depth < max - 0.05;
      box.innerHTML = `Máximo con ${fmt(height)} mm de altura de caja: <b>${fmt(max)} mm</b>.`
        + (canMax ? ` <button type="button" class="link-btn" data-depth-act="max">Usar el máximo</button>` : '');
    }
  }

  propsBox.addEventListener('click', (e) => {
    const b = e.target.closest('[data-depth-act]');
    const s = C.shapes.find((x) => x.id === selected);
    if (!b || !s) return;
    if (b.dataset.depthAct === 'max') {
      const max = Math.floor(customDimensions(C.opts).maxDepth * 10) / 10;
      editor.update(s.id, { depth: max, ...(isPreset(s) ? { autoDepth: false } : {}) });
      $('#editor-hint').textContent = `«${s.name || SHAPE_TYPES[s.type]}» ahora tiene ${fmt(max)} mm de hondo, lo máximo con esta altura de caja.`;
    } else {
      C.opts.heightUnits = Number(b.dataset.units);
      writeForm();
      editor.setDims(customDimensions(C.opts));
      renderProps();
      schedule();
      commit();
      $('#editor-hint').textContent = `Caja subida a ${fmt(C.opts.heightUnits * HEIGHT_UNIT)} mm para que quepa la profundidad de «${s.name || SHAPE_TYPES[s.type]}».`;
    }
  });

  propsBox.addEventListener('input', (e) => {
    const el = e.target;
    const key = el.dataset.prop;
    const s = C.shapes.find((x) => x.id === selected);
    if (el.dataset.stop && s) {
      editor.update(s.id, { stops: { ...stopEnds(s), [el.dataset.stop]: el.checked } });
      makeRoom(s.id);
      return;
    }
    if (!key || !s) return;
    if (key === 'name') { editor.update(s.id, { name: el.value.slice(0, 40) }, false); commitSoon(); return; }
    if (key === 'autoDepth') {
      // automática: se recalcula sola con la altura de la caja (en schedule)
      editor.update(s.id, { autoDepth: el.checked });
      return;
    }
    if (key === 'kind') {
      // otro formato de tarjeta: el nombre automático cambia con él
      const auto = !s.name || /^Tarjetas /.test(s.name);
      const next = defaultCards(el.value);
      editor.update(s.id, { kind: next.kind, ...(auto ? { name: next.name } : {}) });
      makeRoom(s.id);
      return;
    }
    if (key === 'support') {
      // el mismo objetivo, sujeto de otra forma: no cambian sus medidas
      const patch = el.value === 'saddles'
        ? { support: 'saddles', saddles: s.saddles?.length ? s.saddles : defaultSaddles(s), stops: s.stops ?? true }
        : { support: 'cradle' };
      editor.update(s.id, patch);
      makeRoom(s.id);
      return;
    }
    if (key === 'orient') {
      const next = { ...s, orient: el.value };
      // si la profundidad era la recomendada, se recalcula para la nueva postura
      const depth = s.depth === presetDepth(s) ? presetDepth(next) : s.depth;
      editor.update(s.id, { orient: el.value, depth });
      makeRoom(s.id);
      return;
    }
    const v = parseFloat(el.value);
    if (!Number.isFinite(v)) return;
    let patch;
    if (s.type === 'polygon' && (key === 'w' || key === 'h')) {
      const size = shapeSize(s);
      const resized = resizePolygon(s, key === 'w' ? Math.max(0.5, v) : size.w, key === 'h' ? Math.max(0.5, v) : size.h);
      patch = { points: resized.points };
    } else {
      const min = { w: 0.5, h: 0.5, d: 0.5, depth: 0.2, r: 0, bd: 1, gd: 0, gw: 0, ld: 0, ll: 0, len: 1, n: 1, gap: 0.8, fit: 0.1 }[key];
      patch = { [key]: min !== undefined ? Math.max(min, v) : v };
      if (key === 'n') patch.n = Math.min(40, Math.round(patch.n));
      if (key === 'fit') patch.fit = Math.min(2, patch.fit);
      // escribir la profundidad de un disco a mano quita la automática
      if (key === 'depth' && (s.type === 'hdd' || s.type === 'cards')) patch.autoDepth = false;
    }
    editor.update(s.id, patch, false);
    commitSoon();
  });

  // al terminar de escribir una medida, la caja crece si hace falta
  propsBox.addEventListener('change', (e) => {
    if (e.target.type === 'number' && isPreset(C.shapes.find((x) => x.id === selected))) makeRoom(selected);
  });

  /**
   * Nombre de una copia: si acaba en « · n» (los discos y cámaras en serie)
   * sigue la numeración; si no, «… · 2», «… · 3»…; en el modo libre, «(copia)».
   */
  function copyName(s) {
    const name = s.name || SHAPE_TYPES[s.type];
    if (C.mode === 'free') return `${name} (copia)`.slice(0, 40);
    const base = name.replace(/ · \d+$/, '');
    const used = C.shapes.map((x) => x.name ?? '').filter((n) => n === base || n.startsWith(`${base} · `));
    const nums = used.map((n) => Number(n.slice(base.length + 3)) || 1);
    return `${base.slice(0, 34)} · ${Math.max(1, ...nums) + 1}`;
  }

  /** Duplica las formas elegidas. Con discos o cámaras, cada copia va a un sitio libre y la caja crece si hace falta. */
  function duplicateSelected() {
    const ids = new Set(editor.selection);
    const originals = C.shapes.filter((x) => ids.has(x.id));
    if (!originals.length) return;
    const added = [];
    for (const s of originals) {
      const { id, ...rest } = structuredClone(s);
      const copy = { ...rest, name: copyName(s) };
      if (C.mode === 'free') editor.add({ ...copy, x: s.x + 5, y: s.y - 5 });
      else editor.add({ ...copy, ...placeNewShape(C.shapes, copy, C.opts) });
      added.push(editor.selected);
    }
    if (C.mode !== 'free') growIfNeeded();
    editor.selectMany(added);
  }
  $('#shape-dup').addEventListener('click', duplicateSelected);
  // ⌘D / Ctrl+D duplica lo elegido
  window.addEventListener('keydown', (e) => {
    if (!isActive() || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'd') return;
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || document.querySelector('dialog[open]')) return;
    if (!editor.selection.size) return;
    e.preventDefault();
    duplicateSelected();
  });
  // borra todas las formas elegidas en el editor
  $('#shape-del').addEventListener('click', () => {
    if (!selected) return;
    editor.removeSelected();
  });

  // ---------- lista de formas ----------
  function renderList() {
    const ul = $('#shape-list');
    ul.innerHTML = '';
    if (!C.shapes.length) {
      ul.innerHTML = '<li class="empty">Todavía no hay huecos. Dibuja uno en el editor o añádelo con medidas.</li>';
      return;
    }
    for (const s of C.shapes) {
      const li = document.createElement('li');
      li.className = s.id === selected ? 'is-selected' : '';
      const size = shapeSize(s);
      const dims = isPhoto(s) ? photoSummary(s, fmt) : isHdd(s) ? hddSummary(s, fmt) : isCards(s) ? cardSummary(s, fmt)
        : `${s.type === 'circle' || s.type === 'finger' ? `Ø ${fmt(s.d)}` : `${fmt(size.w)} × ${fmt(size.h)}`} mm`;
      li.innerHTML = `<button type="button"><b></b><small>${SHAPE_TYPES[s.type]} · ${dims} · ${fmt(s.depth)} mm de hondo</small></button>`;
      li.querySelector('b').textContent = s.name || SHAPE_TYPES[s.type];
      li.querySelector('button').addEventListener('click', () => editor.select(s.id));
      ul.appendChild(li);
    }
  }

  // ---------- generación ----------
  /**
   * Discos con profundidad automática: el hueco aprovecha la altura de la caja
   * sin pasar de lo que deja sobresalir el disco para cogerlo. Se recalcula al
   * cambiar la caja o el disco.
   */
  function applyAutoDepths() {
    const max = customDimensions(C.opts).maxDepth;
    let changed = false;
    const next = C.shapes.map((s) => {
      if (!isAutoDepth(s)) return s;
      const depth = autoDepth(s, max);
      if (depth === s.depth) return s;
      changed = true;
      return { ...s, depth };
    });
    if (!changed) return;
    C.shapes = next;
    editor.setShapes(C.shapes);
    renderList();
    renderProps();
  }

  function schedule() {
    applyAutoDepths();
    syncHints();
    const cur = C.shapes.find((x) => x.id === selected);
    if (cur) renderDepthMax(cur);
    save();
    clearTimeout(timer);
    timer = setTimeout(build, 200);
  }

  function build() {
    requestId++;
    if (isActive()) $('#status').hidden = false;
    worker.postMessage({ kind: 'custom', requestId, customOpts: C.opts, shapes: C.shapes });
  }

  function onResult(res) {
    if (res.requestId !== requestId) return;
    if (isActive()) $('#status').hidden = true;
    const err = $('#error');
    if (res.error) {
      if (isActive()) { err.textContent = res.error; err.hidden = false; }
      return;
    }
    if (isActive()) err.hidden = true;
    last = res;
    if (isActive()) show();
    renderSummary();
  }

  function show() {
    if (!last) return;
    const d = last.dims;
    viewer.showModel({
      geometry: last.geometries[0],
      key: `custom:${last.opts.cellsX}x${last.opts.cellsY}x${last.opts.heightUnits}`,
      box: { x0: 0.25, y0: 0.25, x1: 0.25 + d.width, y1: 0.25 + d.depth, z: d.height },
      ghosts: presetGhosts(C.shapes, last.opts),
      dims: dimsFor(last, C.shapes),
    });
  }

  /** Cotas para la vista 3D: la caja por fuera y cada hueco. */
  function dimsFor(res, shapes) {
    const d = res.dims;
    const o = res.opts;
    const light = isLightBox(o, shapes);
    const top = light ? Math.min(o.rimUnits, o.heightUnits) * HEIGHT_UNIT : d.wallTop;
    const lip = o.lip && !light ? LIP_HEIGHT : 0;
    const esc = (t) => String(t).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
    return {
      box: { x0: 0.25, y0: 0.25, x1: 0.25 + d.width, y1: 0.25 + d.depth, z: d.height },
      text: {
        w: `<b>${fmt(d.width)} mm</b><small>ancho · ${o.cellsX} celdas</small>`,
        d: `<b>${fmt(d.depth)} mm</b><small>fondo · ${o.cellsY} celdas</small>`,
        h: `<b>${fmt(d.height, 1)} mm</b><small>alto${lip ? ` · ${fmt(top)} + ${fmt(lip)} de labio` : ''}</small>`,
      },
      // al pulsar una cota se va a su campo en el panel
      edit: { w: focusField('cellsX'), d: focusField('cellsY'), h: focusField('heightUnits') },
      holes: holeMeasures(shapes, o).map((m) => ({
        x: m.cx, y: m.cy, z: d.wallTop + 1,
        html: m.n ? `${m.name ? `<b>${esc(m.name)}</b>` : ''}<span>${m.n} ${m.n > 1 ? 'huecos' : 'hueco'} de ${fmt(m.w)} × ${fmt(m.h)} mm · ${fmt(m.depth)} mm de hondo</span>`
          : `${m.name ? `<b>${esc(m.name)}</b>` : ''}<span>hueco ${m.round ? `Ø ${fmt(m.w)}` : `${fmt(m.w)} × ${fmt(m.h)}`} mm · ${fmt(m.depth)} mm de hondo</span>${m.out > 0 ? `<span>sobresale ${fmt(m.out)} mm</span>` : ''}`,
      })),
    };
  }

  function focusField(name) {
    return () => {
      const input = document.querySelector(`[data-copt="${name}"]`);
      if (!input) return;
      input.scrollIntoView({ block: 'center', behavior: 'smooth' });
      input.focus({ preventScroll: true });
      input.select();
    };
  }

  function wallsText(open) {
    const off = Object.keys(SIDES).filter((k) => open?.[k]);
    if (!off.length) return 'en los cuatro lados';
    if (off.length === 4) return 'sin paredes';
    return `sin pared ${off.map((k) => SIDES[k]).join(', ')}`.replace(/, ([^,]*)$/, ' y $1');
  }

  const grams = (v) => (v / 1000) * DENSITY[state.material];

  function renderSummary() {
    if (!last) return;
    const { dims: d, opts: o, geometries, warnings } = last;
    const light = isLightBox(o, C.shapes);
    $('#custom-summary').innerHTML = `
      <div class="kpis">
        <div><b>${o.cellsX} × ${o.cellsY}</b><span>celdas</span></div>
        <div><b>${C.shapes.length}</b><span>${C.shapes.length === 1 ? 'hueco' : 'huecos'}</span></div>
        <div><b>${fmt(grams(printedVolume(geometries[0].volume, geometries[0].area ?? 0)), 0)} g</b><span>${state.material}, 15 % relleno</span></div>
      </div>
      <dl class="facts">
        ${light
          ? `<dt>Exterior</dt><dd>${fmt(d.width)} × ${fmt(d.depth)} × ${fmt(geometries[0].maxZ ?? d.height, 1)} mm</dd>
        <dt>Tipo</dt><dd>vacía, sillas y borde de ${fmt(Math.min(o.rimUnits, o.heightUnits) * HEIGHT_UNIT)} mm</dd>`
          : `<dt>Exterior</dt><dd>${fmt(d.width)} × ${fmt(d.depth)} × ${fmt(d.height, 2)} mm</dd>
        <dt>Altura</dt><dd>${fmt(o.heightUnits * HEIGHT_UNIT)} mm${o.lip ? ' + labio' : ''}</dd>
        <dt>Hondo máx.</dt><dd>${fmt(d.maxDepth)} mm</dd>`}
        <dt>Holgura</dt><dd>${fmt(o.clearance, 2)} mm por lado</dd>
        <dt>Paredes</dt><dd>${wallsText(d.open)}</dd>
      </dl>`;
    $('#custom-warnings').innerHTML = '';
    for (const w of warnings) {
      const li = document.createElement('li');
      li.textContent = w.text;
      $('#custom-warnings').appendChild(li);
    }
  }

  // ---------- diseño: guardar / abrir ----------
  const slug = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);

  $('#design-save').addEventListener('click', () => {
    const bytes = new TextEncoder().encode(JSON.stringify(designFile(C), null, 2));
    download(bytes, `${slug(C.name) || 'caja-a-medida'}.gridfinity.json`, 'application/json');
  });

  $('#design-open').addEventListener('click', () => $('#design-file').click());
  $('#design-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 2_000_000) throw new Error('El archivo es demasiado grande para ser un diseño.');
      const data = sanitizeDesign(JSON.parse(await file.text()));
      C.opts = data.opts;
      C.shapes = data.shapes;
      C.name = data.name;
      C.mode = data.mode;
      C.chosen = true;
      state.custom = C;
      selected = null;
      writeForm();
      editor.setDims(customDimensions(C.opts));
      editor.setShapes(C.shapes);
      renderList();
      renderProps();
      schedule();
      commit();
    } catch (err) {
      $('#error').textContent = `No se pudo abrir el diseño: ${err.message}`;
      $('#error').hidden = false;
    }
  });

  $('#design-clear').addEventListener('click', () => {
    if (!C.shapes.length) return;
    C.shapes = [];
    selected = null;
    editor.setShapes(C.shapes);
    renderList();
    renderProps();
    schedule();
    commit();
  });

  // ---------- descargas ----------
  function copies() {
    const v = Math.round(parseFloat($('#custom-copies').value));
    return Number.isFinite(v) && v > 0 ? Math.min(v, 100) : 1;
  }
  function fileName() {
    const o = last.opts;
    const parts = [`gridfinity-a-medida-${o.cellsX}x${o.cellsY}x${o.heightUnits}u`];
    if (slug(C.name)) parts.push(slug(C.name));
    if (o.magnets) parts.push('imanes');
    if (copies() > 1) parts.push(`imprimir-x${copies()}`);
    return parts.join('-');
  }
  function exportObject() {
    const g = last.geometries[0];
    return { name: fileName(), count: copies(), positions: normalizePositions(g.positions), indices: g.indices };
  }
  $('#custom-dl-stl').addEventListener('click', () => {
    if (!last) return;
    const o = exportObject();
    download(toSTL(o.positions, o.indices, o.name), `${o.name}.stl`, 'model/stl');
  });
  $('#custom-dl-3mf').addEventListener('click', () => {
    if (!last) return;
    const o = exportObject();
    download(to3MF([o], { copies: true }), `${o.name}.3mf`, 'model/3mf');
  });

  // ---------- arranque ----------
  writeForm();
  editor.setDims(customDimensions(C.opts));
  editor.setShapes(C.shapes);
  updateArrangeCount();
  setTool('select');
  renderList();
  renderProps();
  updateUndo();

  return {
    /** Al entrar en la pestaña: si la caja es nueva, pregunta para qué es. */
    activate: () => { if (!C.chosen && !dialog.isOpen()) dialog.start(); },
    onResult,
    show: () => { editor.render(); show(); },
    build,
    hasResult: () => !!last,
    refreshMaterial: renderSummary,
  };
}
