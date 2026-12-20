import { Viewer } from './viewer.js';
import { DEFAULT_LAYOUT } from './core/layout.js';
import { DEFAULT_BASEPLATE, baseplateHeight, paddingHeight } from './core/baseplate.js';
import { DENSITY } from './core/spec.js';
import { PRINTER_GROUPS, findPrinter, printerLabel, migratePrinterId } from './core/printers.js';
import { groupPieces } from './core/groups.js';
import { strToU8, zipSync } from 'fflate';
import { toSTL, to3MF, normalizePositions } from './core/export.js';
import { initBins } from './bins-ui.js';
import { initCustom } from './custom-ui.js';
import { initSections } from './sections.js';

const STORAGE_KEY = 'gridfinity-studio:baseplate:v1';

// ---------- estado ----------
const saved = (() => {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY)) ?? {}; } catch { return {}; }
})();
const state = {
  layout: { ...DEFAULT_LAYOUT, ...saved.layout },
  opts: { ...DEFAULT_BASEPLATE, ...saved.opts },
  material: saved.material ?? 'PLA',
  printer: null,
  tab: ['bins', 'custom'].includes(saved.tab) ? saved.tab : 'baseplate',
  bin: saved.bin,
  custom: saved.custom,
};
state.printer = migratePrinterId(saved.printer, state.layout.bedX, state.layout.bedY);

const $ = (sel) => document.querySelector(sel);
const fmt = (v, d = 1) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString('es-ES');
const form = $('#controls');
const viewer = new Viewer($('#viewer'));
let lastResult = null;

// ---------- formulario <-> estado ----------
function fillPrinterSelect() {
  const sel = $('#printer-preset');
  for (const g of PRINTER_GROUPS) {
    const og = document.createElement('optgroup');
    og.label = g.label;
    for (const p of g.printers) og.append(new Option(printerLabel(p), p.id));
    sel.append(og);
  }
  sel.append(new Option('Personalizada', 'custom'));
}
fillPrinterSelect();

function writeForm() {
  for (const el of form.querySelectorAll('[data-param], [data-opt]')) {
    const src = el.dataset.param ? state.layout : state.opts;
    const key = el.dataset.param ?? el.dataset.opt;
    if (el.type === 'radio') el.checked = src[key] === el.value;
    else if (el.type === 'checkbox') el.checked = !!src[key];
    else el.value = src[key];
  }
  $('#printer-preset').value = state.printer;
  $('#material').value = state.material;
  syncVisibility();
}

function readField(el) {
  const src = el.dataset.param ? state.layout : state.opts;
  const key = el.dataset.param ?? el.dataset.opt;
  if (el.type === 'radio') {
    if (el.checked) src[key] = el.value;
  } else if (el.type === 'checkbox') {
    src[key] = el.checked;
  } else if (el.type === 'number') {
    const v = parseFloat(el.value);
    if (Number.isFinite(v)) src[key] = v;
  } else {
    src[key] = el.value;
  }
}

function syncVisibility() {
  const b = document.body.dataset;
  b.mode = state.layout.mode;
  b.style = state.opts.style;
  b.fill = String(state.layout.fillPadding !== false);
  b.fillmode = state.layout.fillMode;
  b.padmode = state.opts.padHeightMode;

  // explica la altura elegida respecto a la rejilla
  const grid = baseplateHeight({ ...DEFAULT_BASEPLATE, ...state.opts });
  const pad = paddingHeight(state.opts);
  const diff = Math.round((pad - grid) * 100) / 100;
  const hint = $('#pad-hint');
  if (Math.abs(diff) < 0.01) hint.textContent = `Igual que la rejilla (${fmt(grid, 2)} mm).`;
  else if (diff > 0) hint.textContent = `${fmt(diff, 2)} mm más alto que la rejilla (${fmt(grid, 2)} mm): hace de tope contra las paredes del cajón.`;
  else hint.textContent = `${fmt(-diff, 2)} mm más bajo que la rejilla (${fmt(grid, 2)} mm): ahorra plástico y sigue sujetando la rejilla.`;
}

form.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.param || el.dataset.opt) {
    readField(el);
    if (el.dataset.param === 'bedX' || el.dataset.param === 'bedY') {
      state.printer = 'custom';
      $('#printer-preset').value = 'custom';
    }
    syncVisibility();
    scheduleBuild();
  }
});

$('#printer-preset').addEventListener('change', (e) => {
  state.printer = e.target.value;
  const printer = findPrinter(e.target.value);
  if (printer) {
    state.layout.bedX = printer.x;
    state.layout.bedY = printer.y;
    writeForm();
    scheduleBuild();
  }
});

$('#material').addEventListener('change', (e) => {
  state.material = e.target.value;
  syncMaterial();
  save();
  if (lastResult) renderResults(lastResult);
});

// ---------- worker ----------
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
let requestId = 0;
let timer = null;

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function scheduleBuild() {
  viewer.setBed({ x: state.layout.bedX, y: state.layout.bedY });
  clearTimeout(timer);
  timer = setTimeout(build, 180);
}

function build() {
  save();
  requestId++;
  $('#status').hidden = false;
  worker.postMessage({ requestId, layoutParams: state.layout, baseplateOpts: state.opts });
}

worker.onmessage = (e) => {
  const res = e.data;
  if (res.kind === 'bin') return bins.onResult(res);
  if (res.kind === 'custom') return custom.onResult(res);
  if (res.requestId !== requestId) return; // respuesta antigua
  $('#status').hidden = true;
  const err = $('#error');
  if (res.error) {
    if (state.tab === 'baseplate') {
      err.textContent = res.error;
      err.hidden = false;
    }
    return;
  }
  err.hidden = true;
  lastResult = res;
  if (state.tab === 'baseplate') viewer.show(res);
  renderResults(res);
};

// ---------- resultados ----------
const grams = (volume) => (volume / 1000) * DENSITY[state.material];
const SIDE_LABEL = { front: 'delantero', back: 'trasero', left: 'izquierdo', right: 'derecho' };

function renderResults(res) {
  const { layout, geometries, maxHeight } = res;
  const spacers = layout.spacers ?? [];
  const all = [...layout.pieces, ...spacers];
  const groups = printGroups();
  const totalGrams = all.reduce((s, p) => s + grams(geometries[p.geometry].volume), 0);
  const pad = layout.padding;
  const hasPad = pad.left + pad.right + pad.front + pad.back > 0;
  let padText = 'sin relleno';
  if (layout.params.mode === 'drawer' && hasPad) {
    const sizes = `${fmt(pad.left)} / ${fmt(pad.right)} mm (izq./der.) · ${fmt(pad.front)} / ${fmt(pad.back)} mm (del./det.)`;
    const h = `${fmt(paddingHeight(state.opts), 2)} mm de alto`;
    if (layout.fillMode === 'attached') padText = `${sizes} · ${h}`;
    else if (layout.fillMode === 'separate') padText = `${sizes} · ${h} · en ${spacers.length} ${spacers.length === 1 ? 'pieza aparte' : 'piezas aparte'}`;
    else padText = `sin relleno: quedan ${sizes} libres y la rejilla puede moverse`;
  }

  $('#summary').innerHTML = `
    <div class="kpis">
      <div><b>${layout.cellsX} × ${layout.cellsY}</b><span>celdas</span></div>
      <div><b>${all.length}</b><span>${all.length === 1 ? 'pieza' : 'piezas'} · ${groups.length} ${groups.length === 1 ? 'tipo' : 'tipos'}</span></div>
      <div><b>${fmt(totalGrams, 0)} g</b><span>${state.material} aprox.</span></div>
    </div>
    <dl class="facts">
      <dt>Tamaño total</dt><dd>${fmt(layout.outer.width)} × ${fmt(layout.outer.depth)} × ${fmt(maxHeight, 2)} mm</dd>
      <dt>Relleno</dt><dd>${padText}</dd>
      <dt>División</dt><dd>${layout.grid.cols} × ${layout.grid.rows}${layout.pieces[0]?.rotateOnBed ? ' (girar 90° en la cama)' : ''}</dd>
    </dl>`;

  $('#warnings').innerHTML = layout.warnings.map((w) => `<li>${w}</li>`).join('');

  const list = $('#piece-list');
  list.innerHTML = '';
  for (const grp of groups) {
    const p = grp.rep;
    const g = geometries[p.geometry];
    const li = document.createElement('li');
    if (p.kind === 'spacer') li.classList.add('is-spacer');
    const ids = grp.members.map((m) => m.id);
    li.innerHTML = `
      <span class="piece-count" title="Imprimir ${grp.count} ${grp.count === 1 ? 'copia' : 'copias'}">×${grp.count}</span>
      <span class="piece-info">
        <b>${groupTitle(grp)}</b>
        <small>${pieceDims(p, g)} · ${fmt(grams(g.volume), 0)} g${grp.count > 1 ? ' c/u' : ''}</small>
        <small class="piece-ids">${ids.join(', ')}</small>
      </span>
      <button type="button" class="ghost" title="Descargar en STL (imprimir ${grp.count})">STL</button>`;
    li.addEventListener('mouseenter', () => viewer.highlight(ids));
    li.addEventListener('mouseleave', () => viewer.highlight(null));
    li.querySelector('button').addEventListener('click', () => {
      const obj = exportGroup(grp);
      download(toSTL(obj.positions, obj.indices, obj.name), `${obj.file}.stl`, 'model/stl');
    });
    list.appendChild(li);
  }
}

/** Grupos de piezas iguales: primero la rejilla, luego el relleno. */
function printGroups() {
  const l = lastResult.layout;
  const grid = groupPieces(l.pieces).map((g, i) => ({ ...g, type: 'pieza', n: i + 1 }));
  const pads = groupPieces(l.spacers ?? []).map((g, i) => ({ ...g, type: 'relleno', n: i + 1 }));
  return [...grid, ...pads];
}

function groupTitle(grp) {
  const p = grp.rep;
  if (p.kind !== 'spacer') return `Pieza ${grp.n} · ${p.cellsX} × ${p.cellsY} celdas`;
  const sides = [...new Set(grp.members.map((m) => SIDE_LABEL[m.side]))];
  return `Relleno ${grp.n} · ${sides.join(' y ')}`;
}

function pieceDims(p, g) {
  return p.kind === 'spacer'
    ? `${fmt(p.width)} × ${fmt(p.depth)} × ${fmt(g.maxZ, 2)} mm`
    : `${fmt(p.width)} × ${fmt(p.depth)} mm`;
}

function baseName() {
  const l = lastResult.layout;
  return `gridfinity-rejilla-${l.cellsX}x${l.cellsY}-${state.opts.style}`;
}

function exportGroup(grp) {
  const p = grp.rep;
  const g = lastResult.geometries[p.geometry];
  const single = lastResult.layout.pieces.length + (lastResult.layout.spacers ?? []).length === 1;
  const file = single ? baseName() : `${baseName()}-${grp.type}-${grp.n}-imprimir-x${grp.count}`;
  const name = single
    ? baseName()
    : `${grp.type === 'pieza' ? 'Pieza' : 'Relleno'} ${grp.n} - imprimir x${grp.count} (${grp.members.map((m) => m.id).join(', ')})`;
  return { file, name, count: grp.count, positions: normalizePositions(g.positions, p.rotateOnBed), indices: g.indices };
}

/** Texto con lo que hay que imprimir, para incluir en el ZIP. */
function printList(groups, objs) {
  const l = lastResult.layout;
  const total = groups.reduce((s, g) => s + g.count, 0);
  const styleName = { frame: 'marco', magnets: 'con imanes', solid: 'suelo macizo' }[state.opts.style];
  const lines = [
    'Gridfinity Studio - lista de impresion',
    '',
    `Rejilla de ${l.cellsX} x ${l.cellsY} celdas, estilo ${styleName}.`,
    l.params.mode === 'drawer' ? `Cajon de ${fmt(l.params.drawerWidth)} x ${fmt(l.params.drawerDepth)} mm.` : '',
    `En total: ${total} ${total === 1 ? 'pieza' : 'piezas'} a partir de ${groups.length} ${groups.length === 1 ? 'archivo' : 'archivos'}.`,
    '',
  ];
  groups.forEach((grp, i) => {
    const g = lastResult.geometries[grp.rep.geometry];
    lines.push(`${objs[i].file}.stl`);
    lines.push(`  Imprimir: ${grp.count} ${grp.count === 1 ? 'copia' : 'copias'}`);
    lines.push(`  ${groupTitle(grp)} - ${pieceDims(grp.rep, g)} - ${fmt(grams(g.volume), 0)} g de ${state.material} cada una`);
    lines.push(`  Posicion en el cajon: ${grp.members.map((m) => m.id).join(', ')}`);
    lines.push('');
  });
  lines.push('Las letras indican la fila (A = delante) y los numeros la columna (1 = izquierda).');
  lines.push('Las piezas con la misma forma pueden ir giradas: colocalas segun la vista 3D.');
  return lines.filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\r\n');
}

function download(bytes, filename, type) {
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

$('#dl-3mf').addEventListener('click', () => {
  if (!lastResult) return;
  const objs = printGroups().map(exportGroup);
  const withCopies = $('#dl-copies').checked;
  download(to3MF(objs, { copies: withCopies }), `${baseName()}${withCopies ? '-todas' : ''}.3mf`, 'model/3mf');
});

$('#dl-zip').addEventListener('click', () => {
  if (!lastResult) return;
  const groups = printGroups();
  const objs = groups.map(exportGroup);
  if (objs.length === 1 && objs[0].count === 1) {
    download(toSTL(objs[0].positions, objs[0].indices, objs[0].name), `${objs[0].file}.stl`, 'model/stl');
    return;
  }
  const files = {};
  for (const o of objs) files[`${o.file}.stl`] = toSTL(o.positions, o.indices, o.name);
  files['LISTA-DE-IMPRESION.txt'] = strToU8(printList(groups, objs));
  download(zipSync(files, { level: 6 }), `${baseName()}-stl.zip`, 'application/zip');
});

$('#pad-to-back').addEventListener('click', () => {
  state.layout.alignY = 'end';
  writeForm();
  scheduleBuild();
});

// ---------- visor ----------
$('#view-iso').addEventListener('click', () => viewer.fit('iso', true));
$('#view-top').addEventListener('click', () => viewer.fit('top', true));
$('#view-front').addEventListener('click', () => viewer.fit('front', true));
$('#explode').addEventListener('change', (e) => viewer.setExplode(e.target.checked ? 8 : 0));
const hqButton = $('#view-hq');
const setHQ = (on) => {
  hqButton.setAttribute('aria-pressed', String(on));
  viewer.setHQ(on);
  try { localStorage.setItem('gridfinity-hq', on ? '1' : '0'); } catch { /* sin almacenamiento */ }
};
try { setHQ(localStorage.getItem('gridfinity-hq') === '1'); } catch { setHQ(false); }
hqButton.addEventListener('click', () => setHQ(hqButton.getAttribute('aria-pressed') !== 'true'));
const videoButton = $('#view-video');
videoButton.addEventListener('click', async () => {
  const names = { baseplate: 'rejilla', bins: 'caja', custom: 'caja-a-medida' };
  videoButton.disabled = true;
  const label = videoButton.textContent;
  try {
    const { blob, ext } = await viewer.recordTurntable({
      onProgress: (k) => { videoButton.textContent = `Grabando ${Math.round(k * 100)} %`; },
    });
    download(blob, `gridfinity-${names[state.tab] ?? 'vista'}.${ext}`, blob.type);
  } catch (err) {
    $('#error').textContent = `No se pudo grabar el vídeo: ${err.message}`;
    $('#error').hidden = false;
  } finally {
    videoButton.textContent = label;
    videoButton.disabled = false;
  }
});
$('#view-png').addEventListener('click', async () => {
  const names = { baseplate: 'rejilla', bins: 'caja', custom: 'caja-a-medida' };
  try {
    const blob = await viewer.capture();
    download(blob, `gridfinity-${names[state.tab] ?? 'vista'}.png`, 'image/png');
  } catch (err) {
    $('#error').textContent = `No se pudo guardar la imagen: ${err.message}`;
    $('#error').hidden = false;
  }
});

// ---------- pestañas ----------
const bins = initBins({
  state,
  viewer,
  worker,
  save,
  isActive: () => state.tab === 'bins',
  fmt,
  download,
});

const custom = initCustom({
  state,
  viewer,
  worker,
  save,
  isActive: () => state.tab === 'custom',
  fmt,
  download,
});

// los tres selectores de material muestran lo mismo
function syncMaterial() {
  for (const id of ['#material', '#bin-material', '#custom-material']) $(id).value = state.material;
  custom.refreshMaterial();
}
for (const id of ['#bin-material', '#custom-material']) {
  $(id).addEventListener('change', (e) => {
    state.material = e.target.value;
    syncMaterial();
    save();
    if (lastResult) renderResults(lastResult);
  });
}
syncMaterial();

function setTab(tab) {
  state.tab = tab;
  document.body.dataset.tab = tab;
  for (const b of document.querySelectorAll('.tab[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('#error').hidden = true;
  save();
  if (tab === 'bins') {
    if (bins.hasResult()) bins.show();
    else bins.build();
  } else if (tab === 'custom') {
    if (custom.hasResult()) custom.show();
    else custom.build();
    custom.activate();
  } else if (lastResult) {
    viewer.lastBoundsKey = '';
    viewer.show(lastResult);
  }
}
for (const b of document.querySelectorAll('.tab[data-tab]')) {
  b.addEventListener('click', () => setTab(b.dataset.tab));
}

initSections();
writeForm();
viewer.setBed({ x: state.layout.bedX, y: state.layout.bedY });
build();
setTab(state.tab);
