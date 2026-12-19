// Asistente de discos externos (HDD y SSD): catálogo con buscador (marca, modelo,
// capacidad) y ficha del disco: medidas, cómo se guarda, cuántos y hueco.
// Comparte la ventana del asistente de fotografía (#photo-dialog).

import {
  HDD_CATALOG, HDD_BRANDS, HDD_KINDS, HDD_MEDIA, HDD_ORIENTATIONS, HDD_ORIENT_HELP, defaultHdd, hddAutoDepth, hddIsAuto, hddDims, hddFootprint,
  hddParts, hddName, hddSummary, searchHdd,
} from './core/hdd.js';

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const MAX_COUNT = 12;

/**
 * Foto del disco: la imagen del catálogo (de la web del fabricante o de una
 * tienda) o, si no hay archivo de imagen, el dibujo. Si la imagen no carga, se
 * cambia por el dibujo (ver `fallbackImages`).
 */
function hddThumb(e, cls = 'hdd-thumb') {
  const icon = hddIcon(e.kind === 'desktop' ? 'upright' : 'edge', e.kind);
  if (!e.img) return `<span class="${cls} no-img">${icon}</span>`;
  return `<span class="${cls}"><img src="${esc(e.img)}" alt="Foto de ${esc(e.brand)} ${esc(e.model)}" loading="lazy" decoding="async" referrerpolicy="no-referrer"/><template>${icon}</template></span>`;
}

/** Enlaces a la ficha técnica y a la foto (se abren en otra pestaña). */
function hddLinks(e) {
  const a = (href, text, title) => `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${title}">${text}</a>`;
  return [
    e.src ? a(e.src, 'Ficha técnica', 'Ficha o fuente de las medidas, en otra pestaña') : '',
    e.photo ? a(e.photo, e.img ? 'Ver foto' : 'Ver foto en la web', 'Página con la foto del disco, en otra pestaña') : '',
  ].filter(Boolean).join('');
}

/** Si una foto no carga (enlace caducado), pone el dibujo en su lugar. */
function fallbackImages(root) {
  root.addEventListener('error', (ev) => {
    const img = ev.target;
    if (!(img instanceof HTMLImageElement)) return;
    const box = img.parentElement;
    if (!box) return; // la lista ya se ha vuelto a pintar (otra búsqueda)
    box.classList.add('no-img');
    box.innerHTML = box.querySelector('template')?.innerHTML ?? '';
  }, true);
}

/** Icono: el disco visto de frente dentro de la caja, según cómo se guarda. */
export function hddIcon(orient = 'edge', kind = 'portable') {
  const desk = kind === 'desktop';
  const tray = '<path class="tray" d="M6 30 V56 H90 V30"/>';
  const drive = {
    flat: `<rect class="part" x="${desk ? 16 : 20}" y="${desk ? 38 : 44}" width="${desk ? 64 : 56}" height="${desk ? 18 : 12}" rx="3"/>`,
    edge: [26, 42, 58].map((x) => `<rect class="part" x="${x}" y="${desk ? 12 : 20}" width="${desk ? 14 : 10}" height="${desk ? 44 : 36}" rx="2.5"/>`).join(''),
    upright: [30, 50].map((x) => `<rect class="part" x="${x}" y="${desk ? 6 : 14}" width="${desk ? 14 : 10}" height="${desk ? 50 : 42}" rx="2.5"/>`).join(''),
  }[orient] ?? '';
  return `<svg viewBox="0 0 96 64" class="icon" aria-hidden="true">${drive}${tray}</svg>`;
}

/** Plano desde arriba de lo que ocupa el hueco, acotado. */
function footprintPlan(s, fmt) {
  const f = hddFootprint(s);
  const parts = hddParts(s);
  const pad = 34, padR = 56;
  const ext = s.orient === 'flat' && s.grip !== false ? parts[1].d / 2 : 0;
  const W = f.x, H = f.y + 2 * ext;
  const k = Math.min(300 / W, 170 / Math.max(H, 1));
  const vw = W * k + pad + padR, vh = H * k + 2 * pad;
  const X = (x) => pad + (x + W / 2) * k, Y = (y) => pad + (H / 2 - y) * k;
  const shapes = parts.map((p) => (p.kind === 'circle'
    ? `<circle class="part grip" cx="${X(p.cx)}" cy="${Y(p.cy)}" r="${p.d / 2 * k}"/>`
    : `<rect class="part" x="${X(p.x0)}" y="${Y(p.y1)}" width="${(p.x1 - p.x0) * k}" height="${(p.y1 - p.y0) * k}" rx="${p.r * k}"/>`)).join('');
  const yb = Y(-f.y / 2) + 18, xr = X(f.x / 2) + 10;
  return `<svg class="plan hdd-plan" viewBox="0 0 ${vw} ${vh}" role="img" aria-label="Hueco visto desde arriba: ${fmt(f.x)} por ${fmt(f.y)} mm">
    ${shapes}
    <g class="dim"><path class="dim-line" d="M${X(-f.x / 2)} ${yb - 4} V${yb + 4} M${X(-f.x / 2)} ${yb} H${X(f.x / 2)} M${X(f.x / 2)} ${yb - 4} V${yb + 4}"/>
      <text x="${(X(-f.x / 2) + X(f.x / 2)) / 2}" y="${yb + 14}" text-anchor="middle">${fmt(f.x)}</text></g>
    <g class="dim"><path class="dim-line" d="M${xr - 4} ${Y(f.y / 2)} H${xr + 4} M${xr} ${Y(f.y / 2)} V${Y(-f.y / 2)} M${xr - 4} ${Y(-f.y / 2)} H${xr + 4}"/>
      <text x="${xr + 6}" y="${(Y(f.y / 2) + Y(-f.y / 2)) / 2 + 4}">${fmt(f.y)}</text></g>
    <text class="view-title" x="${vw / 2}" y="16">Vista desde arriba · ${fmt(f.z)} mm de alto</text>
  </svg>`;
}

/**
 * @param {object} ctx
 * @param {HTMLDialogElement} ctx.dialog
 * @param {(v:number)=>string} ctx.fmt
 * @param {(shapes:object[])=>void} ctx.onAdd  añadir uno o varios discos a la caja
 * @param {(id:string, shape:object)=>void} ctx.onUpdate
 * @param {()=>number} ctx.maxDepth profundidad máxima que permite la caja ahora
 */
export function initHddDialog({ dialog, fmt, onAdd, onUpdate, maxDepth = () => Infinity }) {
  const body = dialog.querySelector('.dialog-body');
  let query = '', kind = 'all', brand = 'all', media = 'all';

  function open(html) {
    body.innerHTML = html;
    dialog.onkeydown = null;
    dialog.classList.remove('wide');
    if (!dialog.open) dialog.showModal();
    for (const b of body.querySelectorAll('[data-close]')) b.addEventListener('click', () => dialog.close());
  }

  // ---------- 1. catálogo con buscador ----------
  function catalog() {
    open(`
      <header class="dialog-head"><h2>¿Qué disco quieres guardar?</h2><button type="button" class="dialog-x" data-close aria-label="Cerrar">×</button></header>
      <section class="catalog hdd-catalog">
        <div class="hdd-search">
          <span class="input"><input type="search" data-q placeholder="Busca marca, modelo o capacidad: «My Passport 2 TB», «T7», «Canvio»…" value="${esc(query)}" aria-label="Buscar disco"/></span>
          <div class="seg small" role="group" aria-label="HDD o SSD">
            ${[['all', 'HDD y SSD'], ['hdd', 'HDD'], ['ssd', 'SSD']].map(([v, t]) => `<button type="button" data-media="${v}" aria-pressed="${media === v}">${t}</button>`).join('')}
          </div>
          <div class="seg small" role="group" aria-label="Tipo">
            ${[['all', 'Todos'], ['portable', 'Portátiles'], ['desktop', 'Sobremesa']].map(([v, t]) => `<button type="button" data-kind="${v}" aria-pressed="${kind === v}">${t}</button>`).join('')}
          </div>
          <select data-brand aria-label="Marca">
            <option value="all">Todas las marcas</option>
            ${HDD_BRANDS.map((b) => `<option ${brand === b ? 'selected' : ''}>${esc(b)}</option>`).join('')}
          </select>
        </div>
        <div class="hdd-own">
          <span>¿No está el tuyo?</span>
          <button type="button" class="small-btn" data-own="ssd">Medir un SSD</button>
          <button type="button" class="small-btn" data-own="portable">Medir un disco duro portátil</button>
          <button type="button" class="small-btn" data-own="desktop">Medir uno de sobremesa</button>
        </div>
        <p class="hdd-count" aria-live="polite"></p>
        <ul class="hdd-results"></ul>
        <p class="hdd-note">Medidas exteriores de la carcasa según la ficha del fabricante (${HDD_CATALOG.filter((e) => e.media === 'hdd').length} discos duros y ${HDD_CATALOG.filter((e) => e.media === 'ssd').length} SSD de 2005 a 2026). Si puedes, comprueba el tuyo con un calibre: algunas versiones cambian de grosor según la capacidad.</p>
      </section>`);
    const list = body.querySelector('.hdd-results');
    const count = body.querySelector('.hdd-count');
    function render() {
      const res = searchHdd(query, { kind, brand, media });
      count.textContent = res.length === HDD_CATALOG.length ? `${res.length} discos` : `${res.length} de ${HDD_CATALOG.length} discos`;
      list.innerHTML = res.length ? res.map((e) => `
        <li><button type="button" data-hdd="${e.id}">
          ${hddThumb(e)}
          <span class="hdd-name"><b>${esc(e.brand)} · ${esc(e.model)}</b><small><em class="media-tag media-${e.media}">${e.media.toUpperCase()}</em> ${esc(e.cap)} · ${esc(e.years)} · ${HDD_KINDS[e.kind]}</small></span>
          <span class="hdd-dims">${fmt(e.l)} × ${fmt(e.w)} × ${fmt(e.t)} mm</span>
        </button><span class="hdd-links">${hddLinks(e)}</span></li>`).join('')
        : '<li class="empty">Ningún disco coincide. Prueba con menos palabras o mide el tuyo.</li>';
    }
    fallbackImages(list);
    render();
    const q = body.querySelector('[data-q]');
    q.addEventListener('input', () => { query = q.value; render(); });
    for (const b of body.querySelectorAll('[data-media]')) {
      b.addEventListener('click', () => {
        media = b.dataset.media;
        for (const x of body.querySelectorAll('[data-media]')) x.setAttribute('aria-pressed', String(x === b));
        render();
      });
    }
    for (const b of body.querySelectorAll('[data-kind]')) {
      b.addEventListener('click', () => {
        kind = b.dataset.kind;
        for (const x of body.querySelectorAll('[data-kind]')) x.setAttribute('aria-pressed', String(x === b));
        render();
      });
    }
    body.querySelector('[data-brand]').addEventListener('change', (e) => { brand = e.target.value; render(); });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('[data-hdd]');
      if (!b) return;
      const entry = HDD_CATALOG.find((x) => x.id === b.dataset.hdd);
      if (entry) setup(defaultHdd(entry));
    });
    for (const b of body.querySelectorAll('[data-own]')) {
      b.addEventListener('click', () => {
        const own = b.dataset.own === 'ssd' ? { kind: 'portable', media: 'ssd' } : { kind: b.dataset.own, media: 'hdd' };
        setup({ ...defaultHdd(own), name: '' });
      });
    }
    setTimeout(() => q.focus(), 0);
  }

  // ---------- 2. ficha del disco ----------
  /**
   * @param {object} initial disco (con name; con depth si ya está en la caja)
   * @param {{editId?:string}} mode
   */
  function setup(initial, { editId = null } = {}) {
    const s = structuredClone(initial);
    Object.assign(s, hddDims(s));
    // automática: el hueco aprovecha la altura de la caja y el disco sobresale lo justo para cogerlo
    let depthTouched = !hddIsAuto(s);
    if (s.depth === undefined) s.depth = hddAutoDepth(s, maxDepth());
    let count = 1;
    const entry = HDD_CATALOG.find((e) => e.id === s.cat);
    const generic = s.media === 'ssd' ? (s.kind === 'desktop' ? 'SSD de sobremesa' : 'SSD') : s.kind === 'desktop' ? 'Disco de sobremesa' : 'Disco portátil';
    const title = entry ? `${entry.brand} · ${entry.model}` : `${generic} a medida`;

    const field = (k, label, help) => `
      <label class="plan-field"><span>${label}</span>
        <span class="input"><input type="number" step="0.1" min="1" data-dim="${k}" value="${s[k]}"/><em>mm</em></span>
        <small>${help}</small></label>`;
    open(`
      <header class="dialog-head">
        <button type="button" class="link-btn back" data-back>${editId ? '' : '← Catálogo'}</button>
        <h2>${esc(title)}</h2>
        <button type="button" class="dialog-x" data-close aria-label="Cerrar">×</button>
      </header>
      <div class="hdd-setup">
        <div class="hdd-left">
          ${entry ? `<div class="hdd-photo">${hddThumb(entry, 'hdd-photo-img')}
            <div><p class="hdd-meta">${esc(entry.cap)} · ${esc(entry.years)}<br/>${esc(entry.note)}</p>
              <span class="hdd-links">${hddLinks(entry)}</span>
              ${entry.img ? '' : '<small class="hdd-meta">La foto está en la ficha o en la web del producto.</small>'}</div></div>` : ''}
          <div class="hdd-preview"></div>
        </div>
        <div class="hdd-form">
          <label class="plan-field"><span>Nombre</span><span class="input"><input type="text" maxlength="40" data-name value="${esc(s.name ?? '')}" placeholder="p. ej. Copias de seguridad"/></span></label>
          <div class="hdd-dims-row">
            ${field('l', 'Largo', 'El lado mayor')}
            ${field('w', 'Ancho', 'El lado intermedio')}
            ${field('t', 'Grosor', 'El lado menor')}
          </div>
          <h3>Cómo se guarda</h3>
          <div class="orient-cards hdd-orients">
            ${Object.entries(HDD_ORIENTATIONS).map(([v, t]) => `
              <label class="orient-card"><input type="radio" name="hdd-orient" value="${v}" ${s.orient === v ? 'checked' : ''}/>
                <span>${hddIcon(v, s.kind)}<b>${t}</b><small>${HDD_ORIENT_HELP[v]}</small></span></label>`).join('')}
          </div>
          <label class="check small hdd-grip"><input type="checkbox" data-grip ${s.grip !== false ? 'checked' : ''}/> Huecos para el dedo a los lados</label>
          <div class="hdd-dims-row">
            ${editId ? '' : `<label class="plan-field"><span>Cuántos discos</span><span class="input"><input type="number" step="1" min="1" max="${MAX_COUNT}" data-count value="1"/></span><small>Uno al lado de otro, con pared entre ellos</small></label>`}
            <label class="plan-field"><span>Profundidad del hueco</span><span class="input"><input type="number" step="0.5" min="1" data-depth value="${s.depth}"/><em>mm</em></span>
              <small class="hdd-depth-help"></small><button type="button" class="link-btn" data-depth-auto hidden>Volver a automática</button></label>
            <label class="plan-field"><span>Radio de las esquinas</span><span class="input"><input type="number" step="0.5" min="0" data-dim="r" value="${s.r}"/><em>mm</em></span><small>Visto desde arriba</small></label>
          </div>
        </div>
      </div>
      <footer class="dialog-foot">
        <span class="plan-total"></span>
        <button type="button" class="small-btn" data-close>Cancelar</button>
        <button type="button" class="primary-btn" data-done>${editId ? 'Guardar cambios' : 'Añadir a la caja'}</button>
      </footer>`);
    const $ = (sel) => body.querySelector(sel);
    fallbackImages(body);
    $('[data-back]').addEventListener('click', () => { if (!editId) catalog(); });

    function draw() {
      s.autoDepth = !depthTouched;
      if (!depthTouched) {
        s.depth = hddAutoDepth(s, maxDepth());
        const d = $('[data-depth]');
        if (document.activeElement !== d) d.value = s.depth;
      }
      $('[data-depth-auto]').hidden = !depthTouched;
      $('.hdd-preview').innerHTML = footprintPlan(s, fmt);
      $('.hdd-grip').hidden = s.orient !== 'flat';
      const f = hddFootprint(s);
      const out = s.depth >= f.z
        ? 'Queda entero dentro de la caja'
        : `Sobresalen ${fmt(Math.round((f.z - s.depth) * 10) / 10)} mm para cogerlo`;
      $('.hdd-depth-help').textContent = depthTouched ? out : `Automática, según la altura de la caja · ${out.charAt(0).toLowerCase()}${out.slice(1)}`;
      $('.plan-total').textContent = `${count > 1 ? `${count} discos · ` : ''}${hddSummary({ ...hddDims(s), orient: s.orient, media: s.media }, fmt)}`;
    }
    for (const inp of body.querySelectorAll('[data-dim]')) {
      inp.addEventListener('input', () => {
        const v = parseFloat(inp.value);
        if (Number.isFinite(v) && v >= (inp.dataset.dim === 'r' ? 0 : 1)) { s[inp.dataset.dim] = v; draw(); }
      });
    }
    for (const r of body.querySelectorAll('[name="hdd-orient"]')) r.addEventListener('change', () => { s.orient = r.value; draw(); });
    $('[data-grip]').addEventListener('change', (e) => { s.grip = e.target.checked; draw(); });
    $('[data-name]').addEventListener('input', (e) => { s.name = e.target.value.slice(0, 40); });
    $('[data-count]')?.addEventListener('input', (e) => {
      const v = Math.round(parseFloat(e.target.value));
      if (Number.isFinite(v)) { count = Math.min(MAX_COUNT, Math.max(1, v)); draw(); }
    });
    $('[data-depth]').addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (Number.isFinite(v) && v > 0) { s.depth = v; depthTouched = true; draw(); }
    });
    $('[data-depth-auto]').addEventListener('click', () => { depthTouched = false; draw(); });

    $('[data-done]').addEventListener('click', () => {
      const shape = { ...s, ...hddDims(s) };
      if (!shape.name) shape.name = entry ? hddName(entry) : generic;
      if (editId) onUpdate(editId, shape);
      else {
        onAdd(Array.from({ length: count }, (_, i) => ({ ...structuredClone(shape), name: count > 1 ? `${shape.name.slice(0, 35)} · ${i + 1}` : shape.name })));
      }
      dialog.close();
    });
    draw();
  }

  return { catalog, setup };
}
