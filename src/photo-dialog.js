// Asistente de fotografía: para qué es la caja, catálogo de cámaras y
// objetivos, plano acotado para meter las medidas y «Tu equipo» (lo que ya
// has medido, guardado en este navegador para usarlo en otras cajas).

import {
  CAMERA_TYPES, LENS_TYPES, ACCESSORY_TYPES, newAccessory, cameraAccessories, accessoryEdge, defaultCamera, defaultLens, withLensTotals,
  defaultPhotoDepth, photoSummary, lensSections, usesSaddles, lensSaddles, defaultSaddles, SADDLE_T, stopEnds, mountHeight, lensGaps, setLensGap, BODY_BULGES, cameraLensSections, setCameraLens, bodyBulges, bodyCaliper, setBodyCaliper, BODY_CALIPER,
} from './core/photo.js';
import { lensPlan, cameraPlan, cameraIcon, lensIcon } from './photo-plans.js';
import { hddIcon } from './hdd-dialog.js';

const GEAR_KEY = 'gridfinity-studio:gear:v1';
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Equipo guardado por el usuario (solo en este navegador). */
export function loadGear() {
  try {
    const list = JSON.parse(localStorage.getItem(GEAR_KEY));
    return Array.isArray(list) ? list.filter((g) => g && typeof g.name === 'string' && (g.shape?.type === 'camera' || g.shape?.type === 'lens')) : [];
  } catch {
    return [];
  }
}
function saveGear(list) {
  localStorage.setItem(GEAR_KEY, JSON.stringify(list.slice(0, 200)));
}

const SHAPE_KEYS = ['type', 'kind', 'orient', 'w', 'h', 'bd', 'gd', 'gw', 'pw', 'ph', 'mx', 'my', 'ld', 'll', 'r', 'cf', 'cb', 'cl', 'cr', 'ct', 'lsec', 'lensName', 'acc', 'sections', 'd', 'len', 'support', 'saddles', 'stops'];
/** Solo las medidas del objeto (sin posición ni profundidad). */
function gearShape(s) {
  return Object.fromEntries(SHAPE_KEYS.filter((k) => s[k] !== undefined).map((k) => [k, structuredClone(s[k])]));
}

const ORIENT_CHOICES = {
  camera: [
    ['vertical', 'De pie', 'Apoyada en su base, como en una mesa.'],
    ['horizontal', 'Tumbada', 'Boca arriba, con la pantalla hacia abajo.'],
  ],
  lens: [
    ['vertical', 'De pie', 'Sobre la montura (con la tapa trasera).'],
    ['vertical-front', 'Bocabajo', 'Sobre el frontal (con la tapa delantera).'],
    ['horizontal', 'Tumbado', 'En una cuna redonda que sigue su perfil.'],
  ],
};

/**
 * @param {object} ctx
 * @param {(v:number, d?:number)=>string} ctx.fmt
 * @param {(mode:'free'|'photo'|'hdd')=>void} ctx.onChoose
 * @param {()=>void} [ctx.onHdd]  abrir el catálogo de discos duros
 * @param {(shape:object)=>void} ctx.onAdd     añadir una forma nueva a la caja
 * @param {(id:string, shape:object)=>void} ctx.onUpdate  cambiar las medidas de una que ya está
 */
export function initPhotoDialog({ fmt, onChoose, onAdd, onUpdate, onHdd, maxDepth = () => Infinity, boxHeight = () => 0, designLenses = () => [] }) {
  const dialog = document.querySelector('#photo-dialog');
  const body = dialog.querySelector('.dialog-body');
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

  function open(html) {
    body.innerHTML = html;
    dialog.onkeydown = null; // cada pantalla pone sus atajos
    dialog.classList.remove('wide');
    if (!dialog.open) dialog.showModal();
    body.querySelector('[data-close]')?.addEventListener('click', () => dialog.close());
  }

  // ---------- 1. ¿para qué es la caja? ----------
  function start() {
    open(`
      <header class="dialog-head"><h2>¿Para qué es esta caja?</h2><button type="button" class="dialog-x" data-close aria-label="Cerrar">×</button></header>
      <div class="choice-grid">
        <button type="button" class="choice" data-choose="free">
          <svg viewBox="0 0 96 64" class="icon" aria-hidden="true"><rect class="part" x="8" y="14" width="44" height="16" rx="3"/><circle class="part" cx="70" cy="22" r="12"/><path class="part" d="M10 42 L40 38 L46 56 L14 58 Z"/><rect class="part" x="58" y="42" width="30" height="12" rx="6"/></svg>
          <b>Libre</b>
          <span>Herramientas, piezas, material de oficina… Dibujas tú los huecos con rectángulos, círculos o a mano.</span>
        </button>
        <button type="button" class="choice" data-choose="photo">
          ${cameraIcon(defaultCamera('mirrorless'))}
          <b>Fotografía</b>
          <span>Cámaras y objetivos. Eliges el tipo, metes las medidas en un plano acotado y el hueco se crea solo.</span>
        </button>
        <button type="button" class="choice" data-choose="hdd">
          ${hddIcon('edge')}
          <b>Discos externos</b>
          <span>Discos duros (HDD) y SSD. Busca el tuyo en el catálogo (WD, Seagate, Samsung, SanDisk…) o mídelo, elige cómo se guarda y cuántos.</span>
        </button>
      </div>`);
    for (const b of body.querySelectorAll('[data-choose]')) {
      b.addEventListener('click', () => {
        onChoose(b.dataset.choose);
        if (b.dataset.choose === 'photo') catalog();
        else if (b.dataset.choose === 'hdd' && onHdd) onHdd();
        else dialog.close();
      });
    }
  }

  // ---------- 2. catálogo ----------
  function catalog() {
    const gear = loadGear();
    const cameras = Object.entries(CAMERA_TYPES).map(([k, t]) => `
      <button type="button" class="card" data-camera="${k}">${cameraIcon(defaultCamera(k))}<b>${t.name}</b><small>${t.examples}</small></button>`).join('');
    const lenses = Object.entries(LENS_TYPES).map(([k, t]) => `
      <button type="button" class="card" data-lens="${k}">${lensIcon(defaultLens(k))}<b>${t.name}</b><small>${t.examples}</small></button>`).join('');
    const mine = gear.length
      ? gear.map((g, i) => `
        <li><button type="button" class="gear-add" data-gear="${i}">
          ${g.shape.type === 'camera' ? cameraIcon({ ...defaultCamera(g.shape.kind), ...g.shape }) : lensIcon(g.shape)}
          <span><b>${esc(g.name)}</b><small>${esc(photoSummary(g.shape, fmt))}</small></span></button>
          <button type="button" class="gear-edit small-btn" data-gear-edit="${i}">Editar</button>
          <button type="button" class="gear-del" data-gear-del="${i}" aria-label="Quitar ${esc(g.name)} de tu equipo">×</button></li>`).join('')
      : '<li class="empty">Todavía no has medido nada. Lo que añadas a una caja se guarda aquí para usarlo en otras.</li>';
    open(`
      <header class="dialog-head"><h2>¿Qué quieres guardar?</h2><button type="button" class="dialog-x" data-close aria-label="Cerrar">×</button></header>
      <section class="catalog">
        <h3>Tu equipo</h3>
        <ul class="gear-list">${mine}</ul>
        <h3>Cámaras</h3>
        <div class="cards">${cameras}</div>
        <h3>Objetivos</h3>
        <div class="cards">${lenses}</div>
      </section>`);
    for (const b of body.querySelectorAll('[data-camera]')) b.addEventListener('click', () => plan({ ...defaultCamera(b.dataset.camera), name: '' }));
    for (const b of body.querySelectorAll('[data-lens]')) b.addEventListener('click', () => plan({ ...defaultLens(b.dataset.lens), name: '' }));
    for (const b of body.querySelectorAll('[data-gear]')) {
      b.addEventListener('click', () => {
        const g = gear[Number(b.dataset.gear)];
        onAdd({ ...structuredClone(g.shape), name: g.name, depth: defaultPhotoDepth(g.shape) });
        dialog.close();
      });
    }
    for (const b of body.querySelectorAll('[data-gear-edit]')) {
      b.addEventListener('click', () => {
        const i = Number(b.dataset.gearEdit);
        plan({ ...structuredClone(gear[i].shape), name: gear[i].name }, { gearIndex: i });
      });
    }
    for (const b of body.querySelectorAll('[data-gear-del]')) {
      b.addEventListener('click', () => {
        const list = loadGear();
        list.splice(Number(b.dataset.gearDel), 1);
        saveGear(list);
        catalog();
      });
    }
  }

  // ---------- 3. plano: editor visual ----------
  /**
   * Mesa de trabajo con el plano: herramientas a la izquierda, el plano en el
   * centro (números pulsables y tiradores que se arrastran) y las propiedades
   * a la derecha.
   * @param {object} initial forma (con name; con depth si ya existe)
   * @param {{editId?:string, gearIndex?:number}} mode
   */
  function plan(initial, { editId = null, gearIndex = null } = {}) {
    let s = structuredClone(initial);
    if (s.type === 'lens') s.sections = lensSections(s);
    let depthTouched = editId !== null && s.depth !== defaultPhotoDepth(s);
    if (s.depth === undefined) s.depth = defaultPhotoDepth(s);
    const isCam = s.type === 'camera';
    let tool = 'edit';
    let sel = null; // añadido seleccionado (índice en s.acc)
    if (isCam) s.acc = cameraAccessories(s).map(({ x, ...a }) => a); // con lateral y distancia
    let focus = null; // medida resaltada
    let drag = null; // arrastre de un tirador
    let frozen = null; // escala y lienzo congelados mientras se arrastra
    let last = { k: 1, vb: [1, 1] };
    const typeName = isCam ? CAMERA_TYPES[s.kind]?.name ?? 'Cámara' : `Objetivo · ${LENS_TYPES[s.kind]?.name ?? 'a medida'}`;
    const action = editId ? 'Guardar cambios' : 'Añadir a la caja';

    // historial propio del plano
    const hist = [JSON.stringify(s)];
    let hi = 0;
    const record = () => {
      const snap = JSON.stringify(s);
      if (snap === hist[hi]) return;
      hist.splice(hi + 1);
      hist.push(snap);
      hi = hist.length - 1;
    };
    const goto = (i) => { hi = i; s = JSON.parse(hist[i]); draw(); };

    const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    const ICONS = {
      edit: icon('<path d="M5 3l14 8-6 1.5L10 19z"/>'),
      split: icon('<circle cx="6" cy="7" r="3"/><circle cx="6" cy="17" r="3"/><path d="M8.5 8.5L20 18M8.5 15.5L20 6"/>'),
      erase: icon('<path d="M4 15l8-8 7 7-5 5H9z"/><path d="M9 19h11"/>'),
      shape: icon('<path d="M5 6c4-2 10-2 14 0v12c-4 2-10 2-14 0z"/><circle cx="19" cy="6" r="1.8" class="fill"/>'),
      add: icon('<path d="M12 5v14M5 12h14"/>'),
      grip: icon('<rect x="3" y="6" width="18" height="12" rx="2"/><rect x="15" y="6" width="6" height="12" rx="2" class="fill"/>'),
      hump: icon('<rect x="3" y="9" width="18" height="11" rx="2"/><rect x="8" y="4" width="8" height="6" rx="1" class="fill"/>'),
      lens: icon('<rect x="3" y="4" width="18" height="8" rx="2"/><rect x="8" y="12" width="8" height="8" rx="1" class="fill"/>'),
      strap: icon('<rect x="5" y="12" width="14" height="8" rx="1.5"/><path d="M5 14C2 10 4 4 12 4s10 6 7 10"/>'),
      shoe: icon('<rect x="4" y="15" width="16" height="5" rx="1"/><path d="M8 15v-5h8v5M6 10h12"/>'),
      shutter: icon('<rect x="3" y="13" width="18" height="7" rx="1.5"/><rect x="14" y="8.5" width="5" height="4.5" rx="2" class="fill"/>'),
      dial: icon('<rect x="3" y="14" width="18" height="6" rx="1.5"/><rect x="5" y="7" width="10" height="7" rx="1" class="fill"/><path d="M7.5 7v7M10 7v7M12.5 7v7"/>'),
      bump: icon('<rect x="3" y="14" width="18" height="6" rx="1.5"/><path d="M12 14l2.5-5H21"/>'),
      wheel: icon('<rect x="3" y="4" width="12" height="16" rx="1.5"/><rect x="15" y="8" width="5" height="8" rx="1" class="fill"/><path d="M16.5 8v8M18.5 8v8"/>'),
      undo: icon('<path d="M9 7L4 12l5 5"/><path d="M4 12h10a6 6 0 010 12"/>'),
      redo: icon('<path d="M15 7l5 5-5 5"/><path d="M20 12H10a6 6 0 000 12"/>'),
    };
    const toolBtn = (id, label, key) => `<button type="button" class="ws-tool" data-tool="${id}" title="${label}${key ? ` (${key})` : ''}" aria-label="${label}">${ICONS[id]}</button>`;
    const toggleBtn = (id, label) => `<button type="button" class="ws-tool" data-toggle="${id}" title="${label}" aria-label="${label}">${ICONS[id]}</button>`;
    const tools = isCam
      ? `${toolBtn('edit', 'Editar y mover', 'V')}${toolBtn('shape', 'Dar forma: curvar las caras del cuerpo', 'F')}${toolBtn('erase', 'Borrar un añadido', 'E')}<span class="ws-sep"></span>
         ${toggleBtn('grip', 'Empuñadura')}${toggleBtn('hump', 'Joroba del visor')}${toggleBtn('lens', 'Objetivo montado')}
         <span class="ws-sep"></span><span class="ws-label">Añadir</span>
         ${Object.entries(ACCESSORY_TYPES).map(([t, a]) => `<button type="button" class="ws-tool" data-add-acc="${t}" title="Añadir: ${a.name}. ${a.help}" aria-label="Añadir ${a.name}">${ICONS[t]}</button>`).join('')}`
      : `${toolBtn('edit', 'Editar medidas', 'V')}${toolBtn('split', 'Partir un tramo en dos', 'S')}${toolBtn('erase', 'Borrar un tramo o una silla', 'E')}
         <span class="ws-sep"></span><button type="button" class="ws-tool" data-act="add" title="Añadir un tramo al frontal" aria-label="Añadir un tramo al frontal">${ICONS.add}</button>`;

    const orientHtml = ORIENT_CHOICES[s.type].map(([v, t, help]) => `
      <label class="orient-card"><input type="radio" name="plan-orient" value="${v}" ${s.orient === v ? 'checked' : ''}/>
        <span><b>${t}</b><small>${help}</small></span></label>`).join('');

    open(`
      <header class="dialog-head ws-head">
        <button type="button" class="link-btn back" data-back>${editId ? '' : '← Catálogo'}</button>
        <h2>${typeName}</h2>
        <span class="ws-name input"><input type="text" maxlength="40" data-name value="${esc(s.name ?? '')}" placeholder="${isCam ? 'Nombre, p. ej. Sony A7 IV' : 'Nombre, p. ej. 24-70 f/2.8'}" aria-label="Nombre"/></span>
        <button type="button" class="dialog-x" data-close aria-label="Cerrar">×</button>
      </header>
      <div class="ws">
        <nav class="ws-tools" role="toolbar" aria-label="Herramientas" aria-orientation="vertical">
          ${tools}
          <span class="ws-sep"></span>
          <button type="button" class="ws-tool" data-act="undo" title="Deshacer (Ctrl/⌘ Z)" aria-label="Deshacer">${ICONS.undo}</button>
          <button type="button" class="ws-tool" data-act="redo" title="Rehacer (Ctrl/⌘ Mayús Z)" aria-label="Rehacer">${ICONS.redo}</button>
        </nav>
        <div class="ws-canvas" data-tool="edit">
          <div class="ws-svg"></div>
          <div class="ws-tip" hidden></div>
          <input class="ws-edit" type="number" step="0.1" hidden aria-label="Nuevo valor en mm"/>
          <p class="ws-status" aria-live="polite"></p>
        </div>
        <aside class="ws-props">
          ${isCam ? '<section class="ws-lens"></section><section class="ws-acc"></section>' : ''}
          ${isCam ? `<section class="ws-bulge">
            <h3>Forma del cuerpo <small>caras curvas</small></h3>
            <p class="acc-help">Si la cámara es más estrecha en los extremos que en el centro: mide con el pie de rey <b>lo que mide en los extremos</b> (A, B y C son lo más gordo). O usa <b>Dar forma</b> (F) en la barra y arrastra las caras en el plano.</p>
            <label class="plan-field" title="${BODY_CALIPER.we.help}"><span>${BODY_CALIPER.we.name} <small>(delante y detrás)</small></span><span class="input"><input type="number" step="0.5" min="1" data-cal="we"/><em>mm</em></span></label>
            <div class="seg small" role="group" aria-label="Qué lados se curvan">${[['both', 'Los dos lados'], ['left', 'Solo izq.'], ['right', 'Solo der.']].map(([v, t]) => `<button type="button" data-split-w="${v}">${t}</button>`).join('')}</div>
            <label class="plan-field" title="${BODY_CALIPER.ds.help}"><span>${BODY_CALIPER.ds.name}</span><span class="input"><input type="number" step="0.5" min="1" data-cal="ds"/><em>mm</em></span></label>
            <div class="seg small" role="group" aria-label="Qué caras se curvan">${[['front', 'Delante'], ['back', 'Detrás'], ['both', 'Las dos']].map(([v, t]) => `<button type="button" data-split-d="${v}">${t}</button>`).join('')}</div>
            <label class="plan-field" title="${BODY_CALIPER.he.help}"><span>${BODY_CALIPER.he.name} <small>(arriba curva)</small></span><span class="input"><input type="number" step="0.5" min="1" data-cal="he"/><em>mm</em></span></label>
            <button type="button" class="link-btn" data-shape-reset>Dejar el cuerpo recto</button>
          </section>` : ''}
          <section>
            <h3>Cómo se guarda</h3>
            <div class="orient-cards stack">${orientHtml}</div>
          </section>
          ${isCam ? '' : '<section class="ws-support"></section>'}
          <section>
            <label class="plan-field"><span>Profundidad del hueco</span>
              <span class="input"><input type="number" step="0.5" min="1" data-depth value="${s.depth}"/><em>mm</em></span></label>
            <p class="depth-max" data-depth-max></p>
            <button type="button" class="link-btn" data-depth-auto hidden>Usar la recomendada</button>
          </section>
          <section class="ws-total"></section>
          <label class="check small"><input type="checkbox" data-save-gear ${editId && gearIndex === null ? '' : 'checked'}/> Guardar en «Tu equipo»</label>
        </aside>
      </div>
      <footer class="dialog-foot">
        <span class="plan-total">Pulsa un número para cambiarlo · arrastra los puntos naranjas para estirar</span>
        <button type="button" class="small-btn" data-close>Cancelar</button>
        <button type="button" class="primary-btn" data-done>${action}</button>
      </footer>`);

    dialog.classList.add('wide');
    const $ = (sel) => body.querySelector(sel);
    const canvas = $('.ws-canvas');
    const svgBox = $('.ws-svg');
    const tip = $('.ws-tip');
    const editBox = $('.ws-edit');
    $('[data-back]').addEventListener('click', () => { if (!editId) catalog(); });

    // ---- valores por clave ----
    function getVal(key) {
      if (key === 'total') return s.sections.reduce((a, x) => a + x.len, 0);
      const m = /^s(\d+)\.(d|len)$/.exec(key);
      if (m) return s.sections[Number(m[1])]?.[m[2]] ?? 0;
      const ma = /^a(\d+)\.(\w+)$/.exec(key);
      if (ma) return Number(s.acc[Number(ma[1])]?.[ma[2]]) || 0;
      const msd = /^sd(\d+)\.(at|t)$/.exec(key);
      if (msd) return Number(s.saddles?.[Number(msd[1])]?.[msd[2]]) || 0;
      if (key === 'my') return mountHeight(s);
      if (['we', 'ds', 'he'].includes(key)) return bodyCaliper(s)[key];
      if (['cf', 'cb', 'cl', 'cr', 'ct'].includes(key)) return bodyBulges(s)[key[1]];
      const mls = /^ls(\d+)\.(d|len)$/.exec(key);
      if (mls) return cameraLensSections(s)[Number(mls[1])]?.[mls[2]] ?? 0;
      if (['gl', 'gr', 'gb', 'gt'].includes(key)) return Math.round(lensGaps(s)[key] * 10) / 10;
      return Number(s[key]) || 0;
    }
    function setVal(key, v) {
      const r = (x) => Math.round(x * 10) / 10;
      if (key === 'total') {
        // estira o encoge todos los tramos a la vez
        const t = getVal('total') || 1;
        const f = Math.max(1, v) / t;
        s.sections = s.sections.map((x) => ({ ...x, len: Math.max(0.5, r(x.len * f)) }));
        return;
      }
      const m = /^s(\d+)\.(d|len)$/.exec(key);
      if (m) { s.sections[Number(m[1])][m[2]] = Math.max(0.5, r(v)); return; }
      const msd = /^sd(\d+)\.(at|t)$/.exec(key);
      if (msd) {
        const sd = s.saddles?.[Number(msd[1])];
        if (sd) sd[msd[2]] = msd[2] === 't' ? Math.max(3, r(v)) : r(v);
        return;
      }
      const ma = /^a(\d+)\.(\w+)$/.exec(key);
      if (ma) {
        const a = s.acc[Number(ma[1])];
        if (a) a[ma[2]] = ['x', 'y'].includes(ma[2]) || (ma[2] === 'e' && a.from === 'center') ? r(v) : Math.max(['z', 'e'].includes(ma[2]) ? 0 : 0.5, r(v));
        return;
      }
      if (key === 'my') { s.my = Math.max(0, Math.min(Number(s.h) || 0, r(v))); return; }
      if (['gl', 'gr', 'gb', 'gt'].includes(key)) { setLensGap(s, key, v); return; }
      if (['we', 'ds', 'he'].includes(key)) {
        const sp = splits();
        setBodyCaliper(s, key, v, key === 'we' ? sp.w : key === 'ds' ? sp.d : undefined);
        return;
      }
      if (['cf', 'cb', 'cl', 'cr', 'ct'].includes(key)) {
        // arrastrando una cara: lo que entra, con el mismo límite que el dibujo
        s[key] = Math.max(0, r(v));
        s[key] = Math.round(bodyBulges(s)[key[1]] * 10) / 10;
        if (!s[key]) delete s[key];
        if (key === 'cl' || key === 'cr') splitW = null;
        if (key === 'cf' || key === 'cb') splitD = null;
        return;
      }
      const mls = /^ls(\d+)\.(d|len)$/.exec(key);
      if (mls) {
        const secs = cameraLensSections(s);
        const sec = secs[Number(mls[1])];
        if (!sec) return;
        keepLensGaps(() => { sec[mls[2]] = Math.max(mls[2] === 'd' ? 1 : 0.5, r(v)); setCameraLens(s, secs); });
        return;
      }
      if (key === 'ld') {
        keepLensGaps(() => {
          if (Array.isArray(s.lsec) && s.lsec.length) {
            // por tramos: cambia el tramo más gordo
            const secs = cameraLensSections(s);
            const i = secs.reduce((best, x, j) => (x.d > secs[best].d ? j : best), 0);
            secs[i].d = Math.max(1, r(v));
            setCameraLens(s, secs);
          } else s.ld = Math.max(0, r(v));
        });
        return;
      }
      if (key === 'll' && Array.isArray(s.lsec) && s.lsec.length) {
        // por tramos: estira o encoge todos a la vez
        const secs = cameraLensSections(s);
        const f = Math.max(1, v) / (secs.reduce((a, x) => a + x.len, 0) || 1);
        setCameraLens(s, secs.map((x) => ({ ...x, len: x.len * f })));
        return;
      }
      s[key] = key === 'mx' ? r(v) : Math.max(0, r(v));
    }

    function status(text) { $('.ws-status').textContent = text; }

    // qué caras se curvan al escribir una medida de los extremos (sale de la forma que ya tiene)
    let splitW = null, splitD = null;
    function splits() {
      const b = bodyBulges(s);
      const w = splitW ?? (b.l > 0 && b.r > 0 ? 'both' : b.l > 0 ? 'left' : b.r > 0 ? 'right' : 'both');
      const d = splitD ?? (b.f > 0 && b.b > 0 ? 'both' : b.b > 0 ? 'back' : b.f > 0 ? 'front' : 'front');
      return { w, d };
    }

    /**
     * Cambia el objetivo sin moverlo de donde se midió: se quedan las distancias
     * a la izquierda y a la base (si va centrado o a la altura por defecto, sigue así).
     */
    function keepLensGaps(change) {
      const g = lensGaps(s);
      change();
      if ((Number(s.mx) || 0) !== 0) setLensGap(s, 'gl', g.gl);
      if (s.my !== undefined && s.my !== null && s.my !== '') setLensGap(s, 'gb', g.gb);
    }

    function draw() {
      if (isCam && sel !== null && !s.acc[sel]) sel = null;
      if (!isCam) {
        if (usesSaddles(s)) s.saddles = lensSaddles(s);
        if (sel !== null && !(usesSaddles(s) && s.saddles[sel])) sel = null;
        renderSupport();
      }
      const res = (isCam ? cameraPlan : lensPlan)(s, { focus, sel, shapeMode: tool === 'shape', ...(frozen ?? {}) });
      svgBox.innerHTML = res.svg;
      if (!frozen) last = { k: res.k, vb: res.vb };
      // estado de herramientas
      for (const b of body.querySelectorAll('.ws-tools [data-tool]')) b.setAttribute('aria-pressed', String(b.dataset.tool === tool));
      if (isCam) {
        const on = { grip: s.gw > 0 && s.gd > s.bd, hump: s.pw > 0 && s.ph > 0, lens: s.ld > 0 && s.ll > 0 };
        for (const b of body.querySelectorAll('[data-toggle]')) b.setAttribute('aria-pressed', String(on[b.dataset.toggle]));
      }
      if (isCam) {
        renderAcc();
        renderLens();
        const cal = bodyCaliper(s);
        for (const inp of body.querySelectorAll('[data-cal]')) if (inp !== document.activeElement) inp.value = cal[inp.dataset.cal];
        const sp = splits();
        for (const b of body.querySelectorAll('[data-split-w]')) b.setAttribute('aria-pressed', String(b.dataset.splitW === sp.w));
        for (const b of body.querySelectorAll('[data-split-d]')) b.setAttribute('aria-pressed', String(b.dataset.splitD === sp.d));
      }
      $('[data-act="undo"]').disabled = hi <= 0;
      $('[data-act="redo"]').disabled = hi >= hist.length - 1;
      // resumen y profundidad
      const t = s.type === 'lens' ? withLensTotals(s) : null;
      $('.ws-total').innerHTML = t
        ? `<b>${fmt(t.d)} mm</b><span>Ø máximo</span><b>${fmt(t.len)} mm</b><span>de largo · ${s.sections.length} tramos</span>`
        : `<b>${fmt(s.w)} × ${fmt(s.h)} mm</b><span>frontal</span><b>${fmt(Math.max(s.bd, s.gd || 0) + (s.ll || 0))} mm</b><span>de fondo total</span>`;
      if (!depthTouched) {
        s.depth = defaultPhotoDepth(s);
        const d = $('[data-depth]');
        if (document.activeElement !== d) d.value = s.depth;
      }
      $('[data-depth-auto]').hidden = !depthTouched;
      // lo que cabe con la altura que tiene ahora la caja (si se pasa, la caja crece sola)
      const max = Math.floor(maxDepth() * 10) / 10;
      const dm = $('[data-depth-max]');
      if (Number.isFinite(max)) {
        const over = s.depth > max + 1e-6;
        dm.classList.toggle('is-over', over);
        dm.innerHTML = over
          ? `Con ${fmt(boxHeight())} mm de altura de caja caben <b>${fmt(max)} mm</b>: al añadirlo, la caja subirá sola.`
          : `Máximo con ${fmt(boxHeight())} mm de altura de caja: <b>${fmt(max)} mm</b>.`;
      }
    }

    // ---- objetivo montado: por tramos, o uno ya creado ----
    function lensChoices() {
      const out = [];
      const add = (group, name, shape) => {
        const secs = lensSections(shape).filter((x) => x.d > 0 && x.len > 0);
        if (secs.length) out.push({ group, name, secs });
      };
      for (const g of loadGear()) if (g.shape?.type === 'lens') add('Tu equipo', g.name, g.shape);
      for (const l of designLenses()) add('En esta caja', l.name || 'Objetivo', l);
      for (const t of Object.values(LENS_TYPES)) add('Tipos', `${t.name} (${t.examples})`, { sections: t.sections.map(([d, len]) => ({ d, len })) });
      return out;
    }
    function renderLens() {
      const box = $('.ws-lens');
      if (box.contains(document.activeElement) && document.activeElement.matches('input')) {
        for (const inp of box.querySelectorAll('[data-lsec-f]')) if (inp !== document.activeElement) inp.value = getVal(inp.dataset.lsecF);
        return;
      }
      const secs = cameraLensSections(s);
      const choices = lensChoices();
      const groups = [...new Set(choices.map((c) => c.group))];
      const picker = `<label class="plan-field"><span>${secs.length ? 'Cambiar por un objetivo ya creado' : 'Ponerle un objetivo ya creado'}</span>
        <select data-lens-pick><option value="">Elige…</option>${groups.map((g) => `<optgroup label="${esc(g)}">${choices.map((c, i) => (c.group === g ? `<option value="${i}">${esc(c.name)} · Ø ${fmt(Math.max(...c.secs.map((x) => x.d)))} × ${fmt(c.secs.reduce((a, x) => a + x.len, 0))}</option>` : '')).join('')}</optgroup>`).join('')}</select></label>`;
      const rows = secs.map((sec, i) => `
        <li class="${focus?.startsWith(`ls${i}.`) ? 'is-sel' : ''}"><span class="lsec-n">${i === 0 ? 'Montura' : i === secs.length - 1 ? 'Frontal' : i + 1}</span>
          <span class="input"><input type="number" step="0.5" min="1" data-lsec-f="ls${i}.d" value="${sec.d}" aria-label="Diámetro del tramo ${i + 1}"/></span>
          <span class="input"><input type="number" step="0.5" min="0.5" data-lsec-f="ls${i}.len" value="${sec.len}" aria-label="Largo del tramo ${i + 1}"/></span>
          <button type="button" class="acc-del" data-lsec-del="${i}" aria-label="Quitar el tramo ${i + 1}" ${secs.length < 2 ? 'disabled' : ''}>×</button></li>`).join('');
      box.innerHTML = `<h3>Objetivo montado ${s.lensName ? `<small>${esc(s.lensName)}</small>` : ''}</h3>
        ${secs.length ? `<p class="acc-help">Por tramos, de la montura hacia delante (diámetro y largo de cada uno), como en un objetivo suelto.</p>
          <ul class="lsec-list"><li class="lsec-head"><span></span><span>Ø mm</span><span>Largo mm</span><span></span></li>${rows}</ul>
          <button type="button" class="small-btn" data-lsec-add>+ Tramo</button>` : '<p class="acc-help">Sin objetivo puesto. Usa el botón del objetivo en la barra para uno sencillo, o elige uno ya creado:</p>'}
        ${picker}`;
      for (const inp of box.querySelectorAll('[data-lsec-f]')) {
        inp.addEventListener('input', () => {
          const v = parseFloat(inp.value);
          if (Number.isFinite(v) && v > 0) { setVal(inp.dataset.lsecF, v); draw(); }
        });
        inp.addEventListener('change', () => { record(); draw(); });
        inp.addEventListener('focus', () => { focus = inp.dataset.lsecF; draw(); });
      }
      for (const b of box.querySelectorAll('[data-lsec-del]')) {
        b.addEventListener('click', () => {
          const all = cameraLensSections(s);
          if (all.length < 2) return;
          all.splice(Number(b.dataset.lsecDel), 1);
          keepLensGaps(() => setCameraLens(s, all));
          record();
          draw();
        });
      }
      box.querySelector('[data-lsec-add]')?.addEventListener('click', () => {
        const all = cameraLensSections(s);
        const last = all[all.length - 1] ?? { d: 60, len: 20 };
        all.push({ d: last.d, len: 20 });
        keepLensGaps(() => setCameraLens(s, all));
        record();
        draw();
        box.querySelector(`[data-lsec-f="ls${all.length - 1}.d"]`)?.focus();
        status('Tramo añadido al frontal: escribe su diámetro y su largo.');
      });
      box.querySelector('[data-lens-pick]').addEventListener('change', (e) => {
        const c = choices[Number(e.target.value)];
        if (!c) return;
        keepLensGaps(() => setCameraLens(s, structuredClone(c.secs), c.group === 'Tipos' ? '' : c.name));
        record();
        draw();
        status(`Objetivo puesto: ${c.name}. Ajusta sus tramos si hace falta.`);
      });
    }

    // ---- panel de añadidos (como capas) ----
    const ACC_FIELDS = (a) => {
      const round = ACCESSORY_TYPES[a.t].round;
      if (a.t === 'strap') return [['z', 'Altura desde la base'], ['out', 'Sobresale por el lado'], ['w', 'Ancho de la tira'], ['h', 'Alto de la anilla'], ['y', 'Desde la trasera']];
      if (a.t === 'wheel') {
        const el = a.from === 'center' ? 'Del centro del cuerpo a su centro (− izq.)' : `Del lado ${a.from === 'left' ? 'izquierdo' : 'derecho'} a su borde`;
        return [['e', el], ['z', 'Altura de su centro desde la base'], ['w', 'Diámetro'], ['h', 'Sobresale por detrás']];
      }
      const eLabel = a.from === 'center' ? 'Del centro del cuerpo a su centro (− izq.)' : `Del lado ${a.from === 'left' ? 'izquierdo' : 'derecho'} a su borde`;
      return [['e', eLabel], ['y', 'Desde la trasera'], ['w', round ? 'Diámetro' : 'Ancho'], ...(round ? [] : [['d', 'Fondo']]), ['h', 'Sobresale por arriba']];
    };
    const SIDES = [['left', 'Izquierda'], ['right', 'Derecha'], ['both', 'Las dos']];
    const FROMS = [['left', 'Lado izq.'], ['center', 'Centro'], ['right', 'Lado der.']];
    const accSummary = (a) => (a.t === 'strap'
      ? `${SIDES.find(([v]) => v === a.side)?.[1].toLowerCase() ?? ''} · a ${fmt(a.z)} mm`
      : a.t === 'wheel' ? `Ø ${fmt(a.w)} · sobresale ${fmt(a.h)} mm · a ${fmt(a.z)} mm de la base`
      : `${fmt(a.w)}${ACCESSORY_TYPES[a.t].round ? '' : ` × ${fmt(a.d)}`} · a ${fmt(a.e)} mm ${a.from === 'center' ? 'del centro' : `del lado ${a.from === 'left' ? 'izq.' : 'der.'}`}`);
    function renderAcc() {
      const box = $('.ws-acc');
      // mientras se escribe en el panel, solo se actualizan los demás números
      if (box.contains(document.activeElement) && document.activeElement.matches('input')) {
        for (const inp of box.querySelectorAll('[data-acc-f]')) if (inp !== document.activeElement) inp.value = getVal(`a${sel}.${inp.dataset.accF}`);
        return;
      }
      const items = s.acc.map((a, i) => `
        <li class="${i === sel ? 'is-sel' : ''}">
          <button type="button" class="acc-item" data-acc-sel="${i}">${ICONS[a.t]}<span><b>${ACCESSORY_TYPES[a.t].name}</b><small>${accSummary(a)}</small></span></button>
          <button type="button" class="acc-del" data-acc-del="${i}" aria-label="Borrar ${ACCESSORY_TYPES[a.t].name}">×</button>
        </li>`).join('');
      const a = sel !== null ? s.acc[sel] : null;
      const fields = a ? `
        <div class="acc-fields">
          ${a.t === 'strap'
    ? `<div class="seg small" role="group" aria-label="Lado">${SIDES.map(([v, t]) => `<button type="button" data-acc-side="${v}" aria-pressed="${a.side === v}">${t}</button>`).join('')}</div>`
    : `<span class="acc-sub">Posición medida desde (mirando la cámara de frente)</span>
       <div class="seg small" role="group" aria-label="Medir desde">${FROMS.map(([v, t]) => `<button type="button" data-acc-from="${v}" aria-pressed="${a.from === v}">${t}</button>`).join('')}</div>`}
          <div class="acc-grid">${ACC_FIELDS(a).map(([k, label]) => `
            <label class="plan-field"><span>${label}</span><span class="input"><input type="number" step="0.5" data-acc-f="${k}" value="${a[k]}"/><em>mm</em></span></label>`).join('')}
          </div>
          <p class="acc-help">${ACCESSORY_TYPES[a.t].help}</p>
        </div>` : '';
      box.innerHTML = `<h3>Añadidos <small>${s.acc.length || ''}</small></h3>
        ${s.acc.length ? `<ul class="acc-list">${items}</ul>` : '<p class="acc-help">Usa «Añadir» en la barra de la izquierda para poner correa, zapata, disparador, diales, rueda trasera…</p>'}
        ${fields}`;
      for (const b of box.querySelectorAll('[data-acc-sel]')) b.addEventListener('click', () => { sel = Number(b.dataset.accSel); draw(); });
      for (const b of box.querySelectorAll('[data-acc-del]')) b.addEventListener('click', () => removeAcc(Number(b.dataset.accDel)));
      for (const b of box.querySelectorAll('[data-acc-side]')) b.addEventListener('click', () => { s.acc[sel].side = b.dataset.accSide; record(); draw(); });
      for (const b of box.querySelectorAll('[data-acc-from]')) {
        b.addEventListener('click', () => {
          // cambiar desde dónde se mide no lo mueve: se recalcula la distancia
          const cur = cameraAccessories(s)[sel];
          Object.assign(s.acc[sel], accessoryEdge(cur.x, cur.w, Number(s.w) || 0, b.dataset.accFrom));
          record();
          draw();
        });
      }
      for (const inp of box.querySelectorAll('[data-acc-f]')) {
        inp.addEventListener('input', () => {
          const v = parseFloat(inp.value);
          if (Number.isFinite(v)) { setVal(`a${sel}.${inp.dataset.accF}`, v); draw(); }
        });
        inp.addEventListener('change', () => { record(); draw(); });
        inp.addEventListener('focus', () => { focus = `a${sel}.${inp.dataset.accF}`; draw(); });
      }
    }
    function addAcc(t) {
      s.acc.push(newAccessory(t, s));
      sel = s.acc.length - 1;
      record();
      setTool('edit');
      status(`${ACCESSORY_TYPES[t].name} añadido: arrástralo o pulsa sus números para ajustarlo.`);
    }
    function removeAcc(i) {
      const name = ACCESSORY_TYPES[s.acc[i]?.t]?.name;
      if (!name) return;
      s.acc.splice(i, 1);
      sel = null;
      record();
      draw();
      status(`${name} borrado.`);
    }
    for (const b of body.querySelectorAll('[data-add-acc]')) b.addEventListener('click', () => addAcc(b.dataset.addAcc));

    // ---- cómo se sujeta un objetivo tumbado: cuna completa o sillas ----
    function renderSupport() {
      const box = $('.ws-support');
      box.hidden = s.orient !== 'horizontal';
      if (box.hidden) return;
      const sad = usesSaddles(s);
      const n = sad ? s.saddles.length : 0;
      box.innerHTML = `<h3>Cómo se sujeta</h3>
        <div class="support-cards">
          <label class="orient-card"><input type="radio" name="plan-support" value="cradle" ${sad ? '' : 'checked'}/>
            <span><b>Cuna completa</b><small>Hueco macizo con la forma de todo el objetivo.</small></span></label>
          <label class="orient-card"><input type="radio" name="plan-support" value="saddles" ${sad ? 'checked' : ''}/>
            <span><b>Sobre sillas</b><small>Descansa en unas sillas, con topes en los extremos. <b>Gasta mucho menos filamento.</b></small></span></label>
        </div>
        ${sad ? `<div class="saddle-row"><span>${n} silla${n > 1 ? 's' : ''} · arrástralas en el plano</span>
            <button type="button" class="small-btn" data-saddle-add>+ Silla</button></div>
          <div class="stop-row"><span>Topes</span>
            <label class="check small"><input type="checkbox" data-stop="mount" ${stopEnds(s).mount ? 'checked' : ''}/> Montura</label>
            <label class="check small"><input type="checkbox" data-stop="front" ${stopEnds(s).front ? 'checked' : ''}/> Frontal</label>
          </div>` : ''}`;
      for (const r of box.querySelectorAll('[name="plan-support"]')) {
        r.addEventListener('change', () => {
          s.support = r.value;
          if (r.value === 'saddles') {
            if (!Array.isArray(s.saddles) || !s.saddles.length) s.saddles = defaultSaddles(s);
            if (s.stops === undefined) s.stops = { mount: true, front: true };
            status('Sobre sillas: arrastra cada silla a donde quieras que apoye el objetivo (mejor en el cuerpo que en un anillo de zoom).');
          } else sel = null;
          record();
          draw();
        });
      }
      box.querySelector('[data-saddle-add]')?.addEventListener('click', addSaddle);
      for (const cb of box.querySelectorAll('[data-stop]')) cb.addEventListener('change', () => setStop(cb.dataset.stop, cb.checked));
    }
    function addSaddle() {
      // en el hueco libre más largo entre las sillas que ya hay
      const total = withLensTotals(s).len;
      const xs = [0, ...s.saddles.map((x) => x.at).sort((a, b) => a - b), total];
      let best = 0;
      for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > xs[best + 1] - xs[best]) best = i - 1;
      s.saddles.push({ at: Math.round((xs[best] + xs[best + 1]) / 2), t: SADDLE_T });
      sel = s.saddles.length - 1;
      record();
      draw();
    }
    function setStop(end, on) {
      s.stops = { ...stopEnds(s), [end]: on };
      record();
      draw();
      status(on ? `Tope ${end === 'mount' ? 'de la montura' : 'del frontal'} puesto.` : `Tope ${end === 'mount' ? 'de la montura' : 'del frontal'} quitado.`);
    }
    function removeSaddle(i) {
      if (s.saddles.length <= 1) { status('Hace falta al menos una silla.'); return; }
      s.saddles.splice(i, 1);
      sel = null;
      record();
      draw();
      status('Silla borrada.');
    }

    // ---- puntero → coordenadas del SVG ----
    function toSvg(e) {
      const svg = svgBox.querySelector('svg');
      const p = svg.createSVGPoint();
      p.x = e.clientX;
      p.y = e.clientY;
      const q = p.matrixTransform(svg.getScreenCTM().inverse());
      return { x: q.x, y: q.y };
    }

    // ---- edición en el sitio: pulsar un número ----
    let editing = null;
    function openEdit(key) {
      const el = svgBox.querySelector(`[data-edit="${key}"]`);
      if (!el) return;
      editing = key;
      focus = key;
      draw();
      const target = svgBox.querySelector(`[data-edit="${key}"] .chip-bg`);
      const r = target.getBoundingClientRect(), c = canvas.getBoundingClientRect();
      Object.assign(editBox.style, {
        left: `${r.left - c.left + canvas.scrollLeft - 6}px`,
        top: `${r.top - c.top + canvas.scrollTop - 5}px`,
        width: `${Math.max(78, r.width + 16)}px`,
      });
      editBox.value = getVal(key);
      editBox.hidden = false;
      editBox.focus();
      editBox.select();
      const label = el.getAttribute('aria-label')?.split(':')[0] ?? '';
      status(`${label}: escribe el valor y pulsa Intro (Tab pasa a la siguiente medida, Esc cancela)`);
    }
    function closeEdit(apply, next = 0) {
      if (!editing) return;
      const key = editing;
      editing = null;
      editBox.hidden = true;
      const v = parseFloat(editBox.value);
      if (apply && Number.isFinite(v)) { setVal(key, v); record(); }
      draw();
      if (next) {
        const keys = [...svgBox.querySelectorAll('[data-edit]')].map((x) => x.dataset.edit);
        const i = keys.indexOf(key);
        const k = keys[(i + next + keys.length) % keys.length];
        if (k) openEdit(k);
      } else {
        svgBox.querySelector(`[data-edit="${key}"]`)?.focus();
        status('');
      }
    }
    editBox.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); closeEdit(true); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeEdit(false); }
      else if (e.key === 'Tab') { e.preventDefault(); closeEdit(true, e.shiftKey ? -1 : 1); }
    });
    editBox.addEventListener('blur', () => setTimeout(() => closeEdit(true), 0));

    // ---- herramientas ----
    function setTool(t) {
      tool = t;
      canvas.dataset.tool = t;
      status(t === 'shape' ? 'Dar forma: arrastra hacia dentro los puntos de cada cara para curvarla, o pulsa las medidas de los extremos para escribir lo que mide con el pie de rey.' : t === 'split' ? 'Pulsa un tramo para partirlo en dos.' : t === 'erase' ? (isCam ? 'Pulsa un añadido para borrarlo.' : 'Pulsa un tramo, una silla o un tope para borrarlo.') : '');
      draw();
    }
    for (const b of body.querySelectorAll('.ws-tools [data-tool]')) b.addEventListener('click', () => setTool(b.dataset.tool));
    for (const b of body.querySelectorAll('[data-toggle]')) {
      b.addEventListener('click', () => {
        const base = CAMERA_TYPES[s.kind]?.values ?? CAMERA_TYPES.mirrorless.values;
        const on = b.getAttribute('aria-pressed') === 'true';
        if (b.dataset.toggle === 'grip') Object.assign(s, on ? { gd: 0, gw: 0 } : { gd: Math.max(base.gd || 0, s.bd + 20), gw: base.gw || 30 });
        if (b.dataset.toggle === 'hump') Object.assign(s, on ? { pw: 0, ph: 0 } : { pw: base.pw || Math.round(s.w * 0.4), ph: base.ph || 18 });
        if (b.dataset.toggle === 'lens') {
          delete s.lsec;
          delete s.lensName;
          Object.assign(s, on ? { ld: 0, ll: 0 } : { ld: Math.round(Math.min(s.h * 0.75, 72)), ll: 60 });
        }
        record();
        draw();
        if (!on) status(`${b.title} añadido: ajusta sus medidas en el plano.`);
      });
    }
    $('[data-act="undo"]').addEventListener('click', () => hi > 0 && goto(hi - 1));
    $('[data-act="redo"]').addEventListener('click', () => hi < hist.length - 1 && goto(hi + 1));
    $('[data-act="add"]')?.addEventListener('click', () => {
      const lastSec = s.sections[s.sections.length - 1] ?? { d: 60, len: 20 };
      s.sections.push({ d: lastSec.d, len: 20 });
      record();
      draw();
      openEdit(`s${s.sections.length - 1}.d`);
    });

    // ---- lienzo: pulsar números, tramos y arrastrar tiradores ----
    svgBox.addEventListener('click', (e) => {
      if (drag?.moved) return;
      const chipEl = e.target.closest('[data-edit]');
      if (chipEl && (tool === 'edit' || tool === 'shape')) { openEdit(chipEl.dataset.edit); return; }
      if (isCam) {
        if (e.target.closest('[data-handle]')) return;
        const accEl = e.target.closest('[data-acc]');
        if (accEl && tool === 'erase') { removeAcc(Number(accEl.dataset.acc)); return; }
        const next = accEl ? Number(accEl.dataset.acc) : null;
        if (next !== sel) { sel = next; draw(); }
        return;
      }
      const stEl = e.target.closest('[data-stop]');
      if (stEl && tool === 'erase') { setStop(stEl.dataset.stop, false); return; }
      const sdEl = e.target.closest('[data-saddle]');
      if (sdEl) {
        const i = Number(sdEl.dataset.saddle);
        if (tool === 'erase') removeSaddle(i);
        else if (sel !== i) { sel = i; draw(); }
        return;
      }
      if (sel !== null && tool === 'edit') { sel = null; draw(); }
      const sec = e.target.closest('[data-section]');
      if (!sec || isCam) return;
      const i = Number(sec.dataset.section);
      if (tool === 'split') {
        const half = Math.round(s.sections[i].len * 5) / 10;
        s.sections.splice(i, 1, { ...s.sections[i], len: half }, { ...s.sections[i], len: Math.max(0.5, s.sections[i].len - half) });
        record();
        setTool('edit');
        status(`Tramo ${i + 1} partido en dos: cambia el diámetro de uno de ellos.`);
      } else if (tool === 'erase') {
        if (s.sections.length < 2) { status('Un objetivo necesita al menos un tramo.'); return; }
        s.sections.splice(i, 1);
        record();
        draw();
      }
    });
    svgBox.addEventListener('keydown', (e) => {
      const chipEl = e.target.closest?.('[data-edit]');
      if (chipEl && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openEdit(chipEl.dataset.edit); }
    });
    svgBox.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const h = e.target.closest('[data-handle]');
      const sdEl = !h && !isCam && tool === 'edit' ? e.target.closest('[data-saddle]') : null;
      if (sdEl) {
        // arrastrar una silla a lo largo del objetivo
        e.preventDefault();
        if (editing) closeEdit(true);
        const i = Number(sdEl.dataset.saddle);
        sel = i;
        drag = { move: true, saddle: true, i, p0: toSvg(e), a0: { ...s.saddles[i] }, moved: false };
        frozen = { k: last.k, vb: last.vb };
        focus = null;
        svgBox.setPointerCapture(e.pointerId);
        canvas.classList.add('is-dragging');
        draw();
        return;
      }
      const accEl = !h && isCam && tool === 'edit' ? e.target.closest('[data-acc]') : null;
      if (accEl) {
        // arrastrar el propio añadido: lo mueve (la correa, arriba y abajo)
        e.preventDefault();
        if (editing) closeEdit(true);
        const i = Number(accEl.dataset.acc);
        sel = i;
        drag = { move: true, i, view: accEl.dataset.view, p0: toSvg(e), a0: { ...s.acc[i] }, moved: false };
        frozen = { k: last.k, vb: last.vb };
        focus = null;
        svgBox.setPointerCapture(e.pointerId);
        canvas.classList.add('is-dragging');
        draw();
        return;
      }
      const mountEl = !h && isCam && tool === 'edit' ? e.target.closest('[data-mount]') : null;
      if (mountEl) {
        // arrastrar el objetivo: a los lados (H) y arriba y abajo (K)
        e.preventDefault();
        if (editing) closeEdit(true);
        drag = { move: true, mount: true, p0: toSvg(e), mx0: Number(s.mx) || 0, my0: mountHeight(s), moved: false };
        frozen = { k: last.k, vb: last.vb };
        focus = 'my';
        svgBox.setPointerCapture(e.pointerId);
        canvas.classList.add('is-dragging');
        return;
      }
      if (!h) return;
      e.preventDefault();
      if (editing) closeEdit(true);
      drag = {
        key: h.dataset.handle, axis: h.dataset.axis, anchor: Number(h.dataset.anchor),
        sign: Number(h.dataset.sign), factor: Number(h.dataset.factor), moved: false,
      };
      frozen = { k: last.k, vb: last.vb };
      focus = drag.key;
      svgBox.setPointerCapture(e.pointerId);
      canvas.classList.add('is-dragging');
    });
    svgBox.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const p = toSvg(e);
      const step = e.shiftKey ? 0.1 : 0.5;
      if (drag.move) {
        const snap = (v) => Math.round(v / step) * step;
        const dx = (p.x - drag.p0.x) / frozen.k, dy = (p.y - drag.p0.y) / frozen.k;
        if (!drag.moved && Math.hypot(dx, dy) * frozen.k < 3) return; // un clic no mueve
        if (drag.mount) {
          const w = Number(s.w) || 0;
          s.mx = Math.max(-w / 2, Math.min(w / 2, snap(drag.mx0 + dx)));
          s.my = Math.max(0, Math.min(Number(s.h) || 0, snap(drag.my0 - dy)));
          drag.moved = true;
          draw();
          const c = canvas.getBoundingClientRect();
          tip.hidden = false;
          const g = lensGaps(s);
          tip.textContent = `${fmt(Math.round(g.gl * 10) / 10)} mm del lado izq. · ${fmt(Math.round(g.gb * 10) / 10)} mm de la base`;
          tip.style.left = `${e.clientX - c.left + canvas.scrollLeft + 14}px`;
          tip.style.top = `${e.clientY - c.top + canvas.scrollTop - 28}px`;
          return;
        }
        if (drag.saddle) {
          s.saddles[drag.i].at = snap(drag.a0.at + dx);
          drag.moved = true;
          draw();
          const c = canvas.getBoundingClientRect();
          tip.hidden = false;
          tip.textContent = `${fmt(s.saddles[drag.i].at)} mm desde la montura`;
          tip.style.left = `${e.clientX - c.left + canvas.scrollLeft + 14}px`;
          tip.style.top = `${e.clientY - c.top + canvas.scrollTop - 28}px`;
          return;
        }
        const a = s.acc[drag.i], a0 = drag.a0;
        let label;
        if (a.t === 'strap') {
          if (drag.view === 'f') { a.z = Math.max(0, snap(a0.z - dy)); label = `a ${fmt(a.z)} mm de la base`; }
          else { a.y = snap(a0.y + dy); label = `a ${fmt(a.y)} mm de la trasera`; }
        } else {
          // se mueve la distancia al lateral desde el que se mide
          const de = a0.from === 'right' ? -dx : dx;
          a.e = a0.from === 'center' ? snap(a0.e + de) : Math.max(0, snap(a0.e + de));
          if (a.t === 'wheel' && drag.view === 'f') a.z = Math.max(0, snap(a0.z - dy));
          else if (drag.view === 't' && a.t !== 'wheel') a.y = snap(a0.y + dy);
          const where = a.from === 'center' ? 'del centro' : `del lado ${a.from === 'left' ? 'izquierdo' : 'derecho'}`;
          label = `${fmt(a.e)} mm ${where}${a.t === 'wheel' ? (drag.view === 'f' ? ` · a ${fmt(a.z)} de la base` : '') : drag.view === 't' ? ` · ${fmt(a.y)} de la trasera` : ''}`;
        }
        drag.moved = true;
        draw();
        const c = canvas.getBoundingClientRect();
        tip.hidden = false;
        tip.textContent = label;
        tip.style.left = `${e.clientX - c.left + canvas.scrollLeft + 14}px`;
        tip.style.top = `${e.clientY - c.top + canvas.scrollTop - 28}px`;
        return;
      }
      const raw = (p[drag.axis] - drag.anchor) * drag.sign * drag.factor;
      const v = Math.round(raw / step) * step;
      setVal(drag.key, v);
      drag.moved = true;
      draw();
      const c = canvas.getBoundingClientRect();
      tip.hidden = false;
      tip.textContent = `${fmt(getVal(drag.key))} mm`;
      tip.style.left = `${e.clientX - c.left + canvas.scrollLeft + 14}px`;
      tip.style.top = `${e.clientY - c.top + canvas.scrollTop - 28}px`;
    });
    const endDrag = () => {
      if (!drag) return;
      const moved = drag.moved;
      frozen = null;
      tip.hidden = true;
      canvas.classList.remove('is-dragging');
      if (moved) record();
      draw();
      // el clic que sigue al arrastre no debe abrir la edición
      setTimeout(() => { drag = null; }, 0);
    };
    svgBox.addEventListener('pointerup', endDrag);
    svgBox.addEventListener('pointercancel', endDrag);

    // atajos dentro del plano (en la ventana entera: al pulsar el dibujo el foco
    // queda en la propia ventana)
    dialog.onkeydown = (e) => {
      const tag = document.activeElement?.tagName;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && tag !== 'INPUT') {
        e.preventDefault();
        if (e.shiftKey) { if (hi < hist.length - 1) goto(hi + 1); } else if (hi > 0) goto(hi - 1);
        return;
      }
      if (tag === 'INPUT' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (isCam && sel !== null && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeAcc(sel); return; }
      if (!isCam && sel !== null && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); removeSaddle(sel); return; }
      if (isCam && sel !== null && e.key === 'Escape') { e.preventDefault(); sel = null; draw(); return; }
      const t = { v: 'edit', s: 'split', e: 'erase', f: 'shape' }[e.key.toLowerCase()];
      if (t && body.querySelector(`.ws-tools [data-tool="${t}"]`)) setTool(t);
    };

    // ---- propiedades ----
    for (const el of body.querySelectorAll('[name="plan-orient"]')) {
      el.addEventListener('change', () => { s.orient = el.value; record(); draw(); });
    }
    $('[data-name]').addEventListener('input', (e) => { s.name = e.target.value.slice(0, 40); });
    $('[data-depth]').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v) && v > 0) { s.depth = v; depthTouched = true; draw(); }
    });
    $('[data-depth-auto]').addEventListener('click', () => { depthTouched = false; draw(); });
    for (const inp of body.querySelectorAll('[data-cal]')) {
      const key = inp.dataset.cal;
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v) && v > 0) { setVal(key, v); draw(); }
      });
      inp.addEventListener('change', () => { record(); draw(); });
      inp.addEventListener('focus', () => { focus = key; draw(); status(BODY_CALIPER[key].help); });
      inp.addEventListener('blur', () => { if (focus === key) { focus = null; draw(); } });
    }
    // qué caras se curvan: la medida de los extremos se mantiene, solo se reparte
    for (const b of body.querySelectorAll('[data-split-w]')) {
      b.addEventListener('click', () => {
        splitW = b.dataset.splitW;
        setBodyCaliper(s, 'we', bodyCaliper(s).we, splitW);
        record();
        draw();
      });
    }
    for (const b of body.querySelectorAll('[data-split-d]')) {
      b.addEventListener('click', () => {
        splitD = b.dataset.splitD;
        setBodyCaliper(s, 'ds', bodyCaliper(s).ds, splitD);
        record();
        draw();
      });
    }
    body.querySelector('[data-shape-reset]')?.addEventListener('click', () => {
      for (const k of Object.keys(BODY_BULGES)) delete s[k];
      record();
      draw();
      status('Cuerpo recto otra vez.');
    });

    $('[data-done]').addEventListener('click', () => {
      if (editing) closeEdit(true);
      const shape = s.type === 'lens' ? withLensTotals(s) : s;
      if (!shape.name) shape.name = isCam ? (CAMERA_TYPES[s.kind]?.name ?? 'Cámara') : (LENS_TYPES[s.kind]?.name ?? 'Objetivo');
      if ($('[data-save-gear]').checked) {
        const list = loadGear();
        const entry = { name: shape.name, shape: gearShape(shape) };
        const same = gearIndex ?? list.findIndex((g) => g.name === shape.name && g.shape.type === shape.type);
        if (same >= 0 && same < list.length) list[same] = entry; else list.unshift(entry);
        saveGear(list);
      }
      if (editId) onUpdate(editId, shape);
      else onAdd(shape);
      dialog.close();
    });

    draw();
    setTimeout(() => $('[data-name]').focus(), 0);
  }

  return { start, catalog, plan, isOpen: () => dialog.open };
}
