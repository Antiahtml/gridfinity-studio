// Pestaña "Cajas": formulario, resumen y descargas de una caja paramétrica.

import { isUnitField, unitToField, fieldToUnit, snapUnitFields } from './height-field.js';
import { DEFAULT_BIN, binDimensions } from './core/bin.js';
import { DENSITY, HEIGHT_UNIT, LIP_HEIGHT } from './core/spec.js';
import { toSTL, to3MF, normalizePositions } from './core/export.js';

const LABEL_NAMES = { none: '', full: 'etiqueta', left: 'etiqueta-izq', center: 'etiqueta-centro', right: 'etiqueta-der' };

/**
 * @param {object} ctx
 * @param {object} ctx.state   estado global (usa state.bin y state.material)
 * @param {import('./viewer.js').Viewer} ctx.viewer
 * @param {Worker} ctx.worker
 * @param {() => void} ctx.save
 * @param {() => boolean} ctx.isActive  si la pestaña está visible
 * @param {(v:number, d?:number) => string} ctx.fmt
 * @param {(bytes:Uint8Array, name:string, type:string) => void} ctx.download
 */
export function initBins({ state, viewer, worker, save, isActive, fmt, download }) {
  state.bin = { ...DEFAULT_BIN, ...state.bin };
  const $ = (sel) => document.querySelector(sel);
  const form = $('#bin-controls');
  snapUnitFields(form);
  let requestId = 0;
  let timer = null;
  let last = null;

  // ---------- formulario ----------
  function writeForm() {
    for (const el of form.querySelectorAll('[data-bin]')) {
      const v = state.bin[el.dataset.bin];
      if (el.type === 'radio') el.checked = v === el.value;
      else if (el.type === 'checkbox') el.checked = !!v;
      else el.value = isUnitField(el) ? unitToField(el, v) : v;
    }
    $('#bin-material').value = state.material;
    sync();
  }

  function sync() {
    const b = document.body.dataset;
    b.scoop = String(!!state.bin.scoop);
    b.label = state.bin.label;
    b.binmagnets = String(!!state.bin.magnets);

    const d = binDimensions(state.bin);
    $('#bin-height-hint').textContent = state.bin.lip
      ? `${fmt(d.wallTop)} mm de pared + ${fmt(LIP_HEIGHT)} mm de labio = ${fmt(d.height, 2)} mm en total.`
      : `${fmt(d.height)} mm en total.`;
    const n = d.cols * d.rows;
    $('#bin-comp-hint').textContent = d.compartmentW < 5 || d.compartmentD < 5
      ? 'Demasiados separadores: los compartimentos quedan de menos de 5 mm.'
      : `${n} ${n === 1 ? 'compartimento' : 'compartimentos'} de ${fmt(d.compartmentW)} × ${fmt(d.compartmentD)} mm.`;
  }

  form.addEventListener('input', (e) => {
    const el = e.target;
    const key = el.dataset.bin;
    if (!key) return;
    if (el.type === 'radio') { if (el.checked) state.bin[key] = el.value; }
    else if (el.type === 'checkbox') state.bin[key] = el.checked;
    else if (isUnitField(el)) {
      const u = fieldToUnit(el);
      if (u === null) return;
      state.bin[key] = u;
    } else {
      const v = parseFloat(el.value);
      if (!Number.isFinite(v)) return;
      const min = parseFloat(el.min), max = parseFloat(el.max);
      // los valores enteros (celdas, unidades, separadores) se redondean
      const integer = el.step === '1';
      let val = integer ? Math.round(v) : v;
      if (Number.isFinite(min)) val = Math.max(min, val);
      if (Number.isFinite(max)) val = Math.min(max, val);
      state.bin[key] = val;
    }
    sync();
    schedule();
  });

  $('#bin-material').addEventListener('change', (e) => {
    state.material = e.target.value;
    save();
    if (last) render(last);
  });

  // ---------- generación ----------
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(build, 150);
  }

  function build() {
    save();
    requestId++;
    $('#status').hidden = false;
    worker.postMessage({ kind: 'bin', requestId, binOpts: state.bin });
  }

  function onResult(res) {
    if (res.requestId !== requestId) return;
    $('#status').hidden = true;
    const err = $('#error');
    if (res.error) {
      if (isActive()) {
        err.textContent = res.error;
        err.hidden = false;
      }
      return;
    }
    err.hidden = true;
    last = res;
    if (isActive()) show();
    render(res);
  }

  function show() {
    if (!last) return;
    const { dims, opts } = last;
    viewer.showModel({
      geometry: last.geometries[0],
      key: `bin:${opts.cellsX}x${opts.cellsY}x${opts.heightUnits}`,
      box: { x0: 0.25, y0: 0.25, x1: 0.25 + dims.width, y1: 0.25 + dims.depth, z: dims.height },
    });
  }

  // ---------- resultados ----------
  const grams = (v) => (v / 1000) * DENSITY[state.material];

  function render(res) {
    const { dims: d, opts: o, geometries } = res;
    const g = geometries[0];
    const n = d.cols * d.rows;
    const extras = [
      o.lip && 'labio apilable',
      o.scoop && 'rampa',
      o.label !== 'none' && 'pestaña de etiqueta',
      o.magnets && 'imanes',
    ].filter(Boolean);
    $('#bin-summary').innerHTML = `
      <div class="kpis">
        <div><b>${o.cellsX} × ${o.cellsY}</b><span>celdas</span></div>
        <div><b>${fmt(o.heightUnits * HEIGHT_UNIT)} mm</b><span>de alto (sin labio)</span></div>
        <div><b>${fmt(grams(g.volume), 0)} g</b><span>${state.material} aprox.</span></div>
      </div>
      <dl class="facts">
        <dt>Exterior</dt><dd>${fmt(d.width)} × ${fmt(d.depth)} × ${fmt(d.height, 2)} mm</dd>
        <dt>Compartimentos</dt><dd>${n} de ${fmt(d.compartmentW)} × ${fmt(d.compartmentD)} mm</dd>
        <dt>Altura útil</dt><dd>${fmt(d.usableHeight)} mm <small>(desde el suelo hasta lo alto de la pared)</small></dd>
        <dt>Detalles</dt><dd>${extras.length ? extras.join(', ') : 'caja lisa'}</dd>
      </dl>`;
    updateCopiesNote();
  }

  function copies() {
    const v = Math.round(parseFloat($('#bin-copies').value));
    return Number.isFinite(v) && v > 0 ? Math.min(v, 100) : 1;
  }

  function updateCopiesNote() {
    const c = copies();
    $('#bin-3mf-note').textContent = c > 1 ? `${c} copias de la caja, listas para el laminador` : 'la caja, lista para el laminador';
  }
  $('#bin-copies').addEventListener('input', updateCopiesNote);

  function fileName() {
    const o = last.opts;
    const parts = [`gridfinity-caja-${o.cellsX}x${o.cellsY}x${o.heightUnits}u`];
    if (o.dividersX || o.dividersY) parts.push(`${o.dividersX + 1}x${o.dividersY + 1}comp`);
    if (o.scoop) parts.push('rampa');
    if (LABEL_NAMES[o.label]) parts.push(LABEL_NAMES[o.label]);
    if (o.magnets) parts.push('imanes');
    if (!o.lip) parts.push('sin-labio');
    if (copies() > 1) parts.push(`imprimir-x${copies()}`);
    return parts.join('-');
  }

  function exportObject() {
    const g = last.geometries[0];
    const name = fileName();
    return { name, count: copies(), positions: normalizePositions(g.positions), indices: g.indices };
  }

  $('#bin-dl-stl').addEventListener('click', () => {
    if (!last) return;
    const o = exportObject();
    download(toSTL(o.positions, o.indices, o.name), `${o.name}.stl`, 'model/stl');
  });

  $('#bin-dl-3mf').addEventListener('click', () => {
    if (!last) return;
    const o = exportObject();
    download(to3MF([o], { copies: true }), `${o.name}.3mf`, 'model/3mf');
  });

  writeForm();
  return { onResult, show, build, hasResult: () => !!last };
}
