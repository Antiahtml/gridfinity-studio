// Planos acotados de cámaras y objetivos, dibujados a escala con las medidas
// del objeto. Son el lienzo del editor visual: cada cota es un número que se
// puede pulsar para cambiarlo (data-edit) y cada pieza tiene tiradores que se
// arrastran para estirarla (data-handle). Devuelven SVG como texto (solo
// números, sin texto del usuario).
//
// Un tirador lleva la regla para convertir la posición del puntero (en
// unidades del SVG) en milímetros:  valor = (p[axis] − anchor) · sign · factor.
// Mientras se arrastra, el editor congela la escala (`k`) y el lienzo (`vb`)
// para que esa regla no cambie bajo el dedo.

import { lensSections, CAMERA_FIELDS, ACCESSORY_TYPES, cameraAccessories, accessoryBase, usesSaddles, lensSaddles, lensStops, lensDiameterAt, mountHeight, mountDiameter, lensGaps, LENS_GAPS, bodyBulges, bulgedOutline, hasBulge, frontRecess, cameraLensSections, bodyCaliper, BODY_CALIPER } from './core/photo.js';

const pathOf = (pts) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L')} Z`;

const f1 = (v) => (Math.round(v * 10) / 10).toLocaleString('es-ES');
const n = (v) => Math.round(v * 100) / 100;

/**
 * Cota entre dos puntos, desplazada `off` unidades en perpendicular.
 * @param {object} o
 * @param {string} [o.edit]   clave de la medida (hace el número pulsable)
 * @param {string} [o.label]  nombre para lectores de pantalla
 * @param {boolean} [o.active]
 * @param {string} [o.letter]
 */
function dim(x1, y1, x2, y2, off, text, { edit, label, active, letter } = {}) {
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const vertical = Math.abs(dy) > Math.abs(dx);
  // `off` positivo: a la derecha (cotas verticales) o por debajo (horizontales)
  const nx = vertical ? off : 0, ny = vertical ? 0 : off;
  const ax = x1 + nx, ay = y1 + ny, bx = x2 + nx, by = y2 + ny;
  const ux = dx / len, uy = dy / len;
  const a = 5; // flecha
  const arrow = (px, py, s) => `M${n(px)} ${n(py)} l${n(s * (ux * a - uy * a * 0.45))} ${n(s * (uy * a + ux * a * 0.45))} M${n(px)} ${n(py)} l${n(s * (ux * a + uy * a * 0.45))} ${n(s * (uy * a - ux * a * 0.45))}`;
  // líneas de referencia: del objeto a la cota, sobresaliendo 3 unidades
  const pnx = vertical ? 1 : 0, pny = vertical ? 0 : 1, sg = Math.sign(off);
  const ext = (px, py, qx, qy) => (off ? `M${n(px)} ${n(py)} L${n(qx + pnx * sg * 3)} ${n(qy + pny * sg * 3)}` : '');
  const mx = (ax + bx) / 2, my = (ay + by) / 2;
  const tx = mx + (vertical ? (off < 0 ? -8 : 8) : 0);
  const ty = my + (vertical ? 4 : off < 0 ? -8 : 16);
  const anchor = vertical ? (off < 0 ? 'end' : 'start') : 'middle';
  return `<g class="dim${active ? ' is-active' : ''}">
    <path class="dim-ext" d="${ext(x1, y1, ax, ay)} ${ext(x2, y2, bx, by)}"/>
    <path class="dim-line" d="M${n(ax)} ${n(ay)} L${n(bx)} ${n(by)} ${arrow(ax, ay, 1)} ${arrow(bx, by, -1)}"/>
    ${text === '' ? '' : chip(tx, ty, anchor, text, { edit, label, active, letter })}
  </g>`;
}

/** Número de una cota: una «pastilla» que se pulsa para escribir el valor. */
function chip(x, y, anchor, text, { edit, label, active, letter } = {}) {
  const chars = String(text).length + (letter ? 2 : 0);
  const w = chars * 7 + 12, h = 18;
  const x0 = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w + 4 : x - 4;
  const content = letter ? `<tspan class="dim-letter">${letter}</tspan> ${text}` : text;
  const attrs = edit
    ? ` class="chip editable${active ? ' is-active' : ''}" data-edit="${edit}" tabindex="0" role="button" aria-label="${label ?? ''}: ${text} mm. Pulsa para cambiarlo"`
    : ' class="chip"';
  return `<g${attrs}>
    <rect class="chip-bg" x="${n(x0)}" y="${n(y - 13)}" width="${n(w)}" height="${h}" rx="5"/>
    <text x="${n(x0 + w / 2)}" y="${n(y)}" text-anchor="middle">${content}</text>
  </g>`;
}

/** Tirador que se arrastra para cambiar una medida. */
function knob(x, y, key, axis, anchor, sign, factor, title) {
  return `<circle class="knob knob-${axis}" cx="${n(x)}" cy="${n(y)}" r="6" data-handle="${key}" data-axis="${axis}" data-anchor="${n(anchor)}" data-sign="${sign}" data-factor="${factor}"><title>${title}</title></circle>`;
}

const ACC_LABELS = {
  x: 'posición de lado a lado', e: 'distancia desde el lateral', y: 'distancia desde la trasera', w: 'ancho', d: 'fondo', h: 'cuánto sobresale',
  z: 'altura desde la base', out: 'lo que sobresale por el lado',
};

const viewBox = (vb) => `0 0 ${n(vb[0])} ${n(vb[1])}`;

/**
 * Plano de perfil de un objetivo: tramos de la montura (izquierda) al frontal.
 * @returns {{svg:string, k:number, vb:[number,number]}}
 */
export function lensPlan(s, { focus = null, sel = null, k: kFixed, vb: vbFixed } = {}) {
  const secs = lensSections(s);
  const total = secs.reduce((a, x) => a + x.len, 0) || 1;
  const maxD = Math.max(1, ...secs.map((x) => x.d));
  const sad = usesSaddles(s);
  // el dibujo ocupa como mucho 560 × 240 y el lienzo se ajusta a él
  const k = kFixed ?? Math.min(560 / total, 240 / maxD);
  const vb = vbFixed ?? [total * k + 170, maxD * k + 130 + (sad ? 62 : 0)];
  const x0 = 85;
  const axis = 40 + (maxD * k) / 2;
  const bottom = axis + maxD * k / 2;
  const yg = bottom + 14; // suelo de la caja, bajo el objetivo, si va sobre sillas
  const dimBase = sad ? yg : bottom;
  let body = '', dims = '', knobs = '', x = x0;
  // ---- sillas y topes (se dibujan detrás del objetivo) ----
  let supp = '', front = '';
  if (sad) {
    // lo alto de la caja: el objetivo se hunde `depth` desde ahí, apoyado en su tramo más ancho
    const wallY = Math.min(yg - 4, axis + (maxD / 2 - (Number(s.depth) || maxD * 0.6)) * k);
    front += `<line class="wall-top" x1="${n(x0 - 34)}" y1="${n(wallY)}" x2="${n(x0 + total * k + 34)}" y2="${n(wallY)}"/>`;
    front += `<text class="side-label end" x="${n(x0 - 38)}" y="${n(wallY + 4)}">borde</text>`;
    const Xp = (lx) => x0 + (lx + total / 2) * k; // de coordenadas del objetivo (centro) al plano
    supp += `<line class="ground" x1="${n(x0 - 34)}" y1="${n(yg)}" x2="${n(x0 + total * k + 34)}" y2="${n(yg)}"/>`;
    supp += `<text class="side-label start" x="${n(x0 + total * k + 38)}" y="${n(yg + 4)}">suelo</text>`;
    for (const st of lensStops(s)) {
      const R = st.d / 2;
      const top = axis + (R - Math.max(8, R * 0.6)) * k;
      const sw = (st.x1 - st.x0) * k;
      const sx = Xp(st.x0), r = sw / 2;
      // visto de lado: canto de arriba redondo, apoyado plano en el suelo
      supp += `<path class="stop" data-stop="${st.end}" d="M${n(sx)} ${n(yg)} V${n(top + r)} A${n(r)} ${n(r)} 0 0 1 ${n(sx + sw)} ${n(top + r)} V${n(yg)} Z"><title>Tope ${st.end === 'mount' ? 'de la montura' : 'del frontal'}: no deja que el objetivo se deslice. Bórralo con la goma o desde el panel.</title></path>`;
    }
    lensSaddles(s).forEach((sd, i) => {
      // la silla sube hasta el borde de la caja o, como mucho, hasta el eje; se dibuja delante, transparente
      const top = Math.max(wallY, axis);
      const xs = x0 + (sd.at - sd.t / 2) * k, wk = sd.t * k;
      const on = sel === i;
      front += `<g data-saddle="${i}" class="saddle-g"><title>Silla ${i + 1}: arrástrala para moverla</title>
        <rect class="saddle${on ? ' is-selected' : ''}" x="${n(xs)}" y="${n(top)}" width="${n(wk)}" height="${n(yg - top)}" rx="1.5"/></g>`;
      dims += chip(xs + wk / 2, yg - 8, 'middle', f1(sd.t), { edit: `sd${i}.t`, label: `Grosor de la silla ${i + 1}`, active: focus === `sd${i}.t` || on });
      if (on) {
        dims += dim(x0, yg, xs + wk / 2, yg, 88, `${f1(sd.at)} desde la montura`, { edit: `sd${i}.at`, label: `Posición de la silla ${i + 1}`, active: focus === `sd${i}.at` });
      }
    });
  }
  secs.forEach((sec, i) => {
    const w = sec.len * k, h = sec.d * k;
    const active = focus === `s${i}.d` || focus === `s${i}.len`;
    body += `<rect class="part section${active ? ' is-active' : ''}" data-section="${i}" x="${n(x)}" y="${n(axis - h / 2)}" width="${n(w)}" height="${n(h)}" rx="${i === 0 ? 1 : 2}"/>`;
    if (w > 14 && i > 0) {
      for (let gx = x + 4; gx < x + w - 3; gx += 4) body += `<line class="grip-line" x1="${n(gx)}" y1="${n(axis - h / 2 + 2)}" x2="${n(gx)}" y2="${n(axis - h / 2 + Math.min(8, h / 5))}"/>`;
    }
    body += `<text class="sec-num" x="${n(x + w / 2)}" y="${n(axis + 4)}">${i + 1}</text>`;
    // Ø encima del tramo, largo debajo
    dims += chip(x + w / 2, axis - h / 2 - 10, 'middle', `Ø ${f1(sec.d)}`, { edit: `s${i}.d`, label: `Diámetro del tramo ${i + 1}`, active: focus === `s${i}.d` });
    dims += dim(x, dimBase, x + w, dimBase, 20, f1(sec.len), { edit: `s${i}.len`, label: `Largo del tramo ${i + 1}`, active: focus === `s${i}.len` });
    // tiradores: el borde derecho alarga el tramo; el de arriba cambia su diámetro
    knobs += knob(x + w, axis, `s${i}.len`, 'x', x, 1, 1 / k, `Arrastra para cambiar el largo del tramo ${i + 1}`);
    knobs += knob(x + w / 2, axis - h / 2, `s${i}.d`, 'y', axis, -1, 2 / k, `Arrastra para cambiar el diámetro del tramo ${i + 1}`);
    x += w;
  });
  dims += dim(x0, dimBase, x0 + total * k, dimBase, 54, `${f1(total)} en total`, { edit: 'total', label: 'Largo total (estira todos los tramos)', active: focus === 'total' });
  body += `<line class="axis" x1="${n(x0 - 14)}" y1="${n(axis)}" x2="${n(x0 + total * k + 14)}" y2="${n(axis)}"/>`;
  const labels = `<text class="side-label end" x="${n(x0 - 18)}" y="${n(axis + 4)}">Montura</text>
    <text class="side-label start" x="${n(x0 + total * k + 18)}" y="${n(axis + 4)}">Frontal</text>`;
  return { svg: `<svg class="plan" viewBox="${viewBox(vb)}" role="img" aria-label="Plano del objetivo">${supp}${body}${front}${labels}${dims}${knobs}</svg>`, k, vb };
}

/**
 * Plano de una cámara: vista frontal y vista desde arriba, con cotas A–J.
 * @returns {{svg:string, k:number, vb:[number,number]}}
 */
export function cameraPlan(s, { focus = null, sel = null, k: kFixed, vb: vbFixed, shapeMode = false } = {}) {
  const v = (key) => Math.max(0, Number(s[key]) || 0);
  const w = v('w'), h = v('h'), bd = v('bd'), gd = v('gd'), gw = Math.min(v('gw'), w);
  const pw = Math.min(v('pw'), w), ph = Math.min(v('ph'), h * 0.6), ld = v('ld'), ll = v('ll');
  const mx = Math.max(-w / 2, Math.min(w / 2, Number(s.mx) || 0));
  const hasGrip = gw > 0 && gd > bd, hasHump = ph > 0 && pw > 0, hasLens = ld > 0 && ll > 0;
  const depthTotal = Math.max(bd, gd) + ll;
  // vista frontal arriba y vista desde arriba debajo, a la misma escala
  const acc = cameraAccessories(s);
  const tops = acc.map((a, i) => ({ a, i })).filter(({ a }) => a.t !== 'strap' && a.t !== 'wheel');
  const wheels = acc.map((a, i) => ({ a, i })).filter(({ a }) => a.t === 'wheel');
  const wheelOut = Math.max(0, ...wheels.map(({ a }) => a.h));
  const straps = acc.map((a, i) => ({ a, i })).filter(({ a }) => a.t === 'strap');
  const topExtra = Math.max(0, ...tops.map(({ a }) => accessoryBase(s, a) + a.h - h));
  const sideOut = Math.max(0, ...straps.map(({ a }) => a.out));
  const k = kFixed ?? Math.min(440 / Math.max(w + 2 * sideOut, 1), 190 / Math.max(h + topExtra, 1), 190 / Math.max(depthTotal, 1));
  const L = (key) => ({ letter: CAMERA_FIELDS[key].letter, edit: key, label: CAMERA_FIELDS[key].label, active: focus === key });
  const r = Math.min(v('r'), 10) * k;
  const act = (...keys) => (keys.includes(focus) ? ' is-active' : '');

  // ---- vista frontal (de frente: la empuñadura queda a la izquierda) ----
  const fx = 80 + 44 + sideOut * k, fy = 64 + topExtra * k;
  const so = sideOut * k; // las cotas de los lados se apartan de las correas
  const sto = acc[sel]?.t === 'strap' ? 44 : 0; // y de las cotas de la correa elegida
  const fBodyTop = fy + ph * k;
  const fmX = fx + (w / 2 + mx) * k; // montura (vista de frente)
  let front = `<text class="view-title" x="${n(fx + w * k / 2)}" y="18">Vista frontal</text>`;
  const bulge = bodyBulges(s);
  const bulgeAct = act('cf', 'cb', 'cl', 'cr', 'ct');
  if (bulge.t > 0) {
    // de frente, la parte de arriba curvada (la base, plana)
    const bh = h - ph;
    const pts = bulgedOutline(w, bh, Math.min(v('r'), 10), { b: bulge.t }).map(([x, y]) => [fx + (w / 2 + x) * k, fBodyTop + (bh / 2 - y) * k]);
    front += `<path class="part${act('w', 'h')}${bulgeAct}" d="${pathOf(pts)}"/>`;
  } else front += `<rect class="part${act('w', 'h')}" x="${n(fx)}" y="${n(fBodyTop)}" width="${n(w * k)}" height="${n((h - ph) * k)}" rx="${n(r)}"/>`;
  if (hasGrip) front += `<rect class="part grip${act('gw', 'gd')}" x="${n(fx)}" y="${n(fBodyTop)}" width="${n(gw * k)}" height="${n((h - ph) * k)}" rx="${n(r)}"/>`;
  if (hasHump) front += `<rect class="part${act('pw', 'ph')}" x="${n(fmX - pw * k / 2)}" y="${n(fy)}" width="${n(pw * k)}" height="${n(ph * k + r + 2)}" rx="${n(Math.min(r, 4))}"/>`;
  const mountD = mountDiameter(s);
  const my = mountHeight(s);
  const mountY = fy + (h - my) * k;
  // el objetivo se arrastra entero: a los lados (H) y arriba y abajo (K)
  front += `<circle class="mount${ld > 0 ? ' has-lens' : ''}${act('ld', 'mx', 'my', 'gl', 'gr', 'gb', 'gt')}" data-mount="1" cx="${n(fmX)}" cy="${n(mountY)}" r="${n(mountD * k / 2)}"><title>Arrastra el objetivo para moverlo</title></circle>`;
  front += dim(fx, fy + h * k, fx + w * k, fy + h * k, 24, f1(w), L('w'));
  front += dim(fx + w * k, fy, fx + w * k, fy + h * k, 22 + so, f1(h), L('h'));
  if (hasHump) {
    front += dim(fmX - pw * k / 2, fy, fmX + pw * k / 2, fy, -14, f1(pw), L('pw'));
    front += dim(fx, fy, fx, fBodyTop, -16 - so, f1(ph), L('ph'));
  }
  // posición del objetivo: del borde del círculo a cada lado de la cámara (lo que se mide con pie de rey)
  const G = lensGaps(s), Rk = mountD * k / 2;
  const Lg = (key) => ({ edit: key, label: LENS_GAPS[key], active: focus === key });
  const gapDim = (x1, y1, x2, y2, key) => (Math.abs(x2 - x1) + Math.abs(y2 - y1) > 0.5 ? dim(x1, y1, x2, y2, 0, f1(G[key]), Lg(key)) : chip((x1 + x2) / 2, (y1 + y2) / 2 + 4, 'middle', f1(G[key]), Lg(key)));
  front += gapDim(fx, mountY, fmX - Rk, mountY, 'gl');
  front += gapDim(fmX + Rk, mountY, fx + w * k, mountY, 'gr');
  front += gapDim(fmX, fy + h * k, fmX, mountY + Rk, 'gb');
  front += gapDim(fmX, fy, fmX, mountY - Rk, 'gt');
  // diámetro del objetivo, en el centro del círculo
  if (ld > 0) front += chip(fmX, mountY + 4, 'middle', `Ø ${f1(ld)}`, L('ld'));
  else front += `<text class="side-label" x="${n(fmX)}" y="${n(mountY + 4)}">montura</text>`;
  let knobs = '';
  knobs += knob(fx + w * k, fy + h * k / 2 + ph * k / 2, 'w', 'x', fx, 1, 1 / k, 'Arrastra para cambiar el ancho (A)');
  knobs += knob(fx + w * k / 2, fy + h * k, 'h', 'y', fy, 1, 1 / k, 'Arrastra para cambiar el alto (B)');
  if (hasHump) {
    knobs += knob(fmX + pw * k / 2, fy + ph * k / 2, 'pw', 'x', fmX, 1, 2 / k, 'Arrastra para cambiar el ancho del visor (F)');
    knobs += knob(fmX - pw * k / 2 - 10, fBodyTop, 'ph', 'y', fy, 1, 1 / k, 'Arrastra para cambiar el alto del visor (G)');
  }
  if (ld > 0) knobs += knob(fmX + ld * k / 2, mountY, 'ld', 'x', fmX, 1, 2 / k, 'Arrastra para cambiar el diámetro del objetivo (I)');

  // ---- vista desde arriba (la trasera arriba, el frontal y el objetivo hacia abajo) ----
  const tx = fx;
  const showWe = shapeMode || bulge.l > 0 || bulge.r > 0; // la medida de ancho en los extremos va encima
  const ty = fy + h * k + 104 + wheelOut * k + (showWe ? 24 : 0);
  const back = ty, bodyFront = ty + bd * k, frontFace = ty + (bd - frontRecess(s, mx)) * k; // la cara, donde va el objetivo
  const tmX = tx + (w / 2 + mx) * k;
  let top = `<text class="view-title" x="${n(tx + w * k / 2)}" y="${n(ty - 38 - (showWe ? 24 : 0))}">Vista desde arriba</text>`;
  if (bulge.f > 0 || bulge.b > 0 || bulge.l > 0 || bulge.r > 0) {
    // desde arriba: la trasera arriba (+y local) y el frontal abajo (−y local)
    const pts = bulgedOutline(w, bd, Math.min(v('r'), 10), bulge).map(([x, y]) => [tx + (w / 2 + x) * k, back + (bd / 2 - y) * k]);
    top += `<path class="part${act('w', 'bd')}${bulgeAct}" d="${pathOf(pts)}"/>`;
  } else top += `<rect class="part${act('w', 'bd')}" x="${n(tx)}" y="${n(back)}" width="${n(w * k)}" height="${n(bd * k)}" rx="${n(r)}"/>`;
  if (hasBulge(bulge)) {
    // la medida máxima, en trazo fino, para ver cuánto entra cada cara
    top += `<rect class="bulge-box" x="${n(tx)}" y="${n(back)}" width="${n(w * k)}" height="${n(bd * k)}"/>`;
    if (bulge.t > 0) front += `<rect class="bulge-box" x="${n(fx)}" y="${n(fBodyTop)}" width="${n(w * k)}" height="${n((h - ph) * k)}"/>`;
  }
  // ---- forma del cuerpo: lo que mide en los extremos (pie de rey) y tiradores para curvar ----
  const cal = bodyCaliper(s);
  const Cal = (key) => ({ edit: key, label: BODY_CALIPER[key].name, active: focus === key });
  if (showWe) {
    const yb = back + bulge.b * k;
    top += dim(tx + bulge.l * k, yb, tx + (w - bulge.r) * k, yb, -(bulge.b * k) - 36, `${f1(cal.we)} en los extremos`, Cal('we'));
  }
  if (shapeMode || bulge.f > 0 || bulge.b > 0) {
    const xr = tx + (w - bulge.r) * k;
    top += dim(xr, back + bulge.b * k, xr, bodyFront - bulge.f * k, bulge.r * k + 76 + so + sto, `${f1(cal.ds)} en los lados`, Cal('ds'));
  }
  if (shapeMode || bulge.t > 0) {
    front += dim(fx + w * k, fy + h * k, fx + w * k, fBodyTop + bulge.t * k, 86 + so, `${f1(cal.he)} en los extremos`, Cal('he'));
  }
  if (shapeMode) {
    // cada tirador va sobre su cara, al 80 % del camino del centro al extremo: arrástralo hacia dentro para curvarla
    const q = 0.64, kq = 1 / (k * q);
    const xEnd = tx + 0.9 * w * k, yEnd = back + 0.9 * bd * k;
    knobs += knob(xEnd, bodyFront - bulge.f * q * k, 'cf', 'y', bodyFront, -1, kq, 'Arrastra hacia dentro para curvar la cara delantera');
    knobs += knob(xEnd, back + bulge.b * q * k, 'cb', 'y', back, 1, kq, 'Arrastra hacia dentro para curvar la trasera');
    knobs += knob(tx + w * k - bulge.r * q * k, yEnd, 'cr', 'x', tx + w * k, -1, kq, 'Arrastra hacia dentro para curvar el lado derecho');
    knobs += knob(tx + bulge.l * q * k, yEnd, 'cl', 'x', tx, 1, kq, 'Arrastra hacia dentro para curvar el lado izquierdo');
    knobs += knob(fx + 0.9 * w * k, fBodyTop + bulge.t * q * k, 'ct', 'y', fBodyTop, 1, kq, 'Arrastra hacia abajo para curvar la parte de arriba');
  }
  if (hasGrip) top += `<rect class="part grip${act('gw', 'gd')}" x="${n(tx)}" y="${n(back)}" width="${n(gw * k)}" height="${n(gd * k)}" rx="${n(r)}"/>`;
  const lsecs = cameraLensSections(s);
  const multi = lsecs.length > 1;
  if (hasLens) {
    // cada tramo del objetivo, de la montura hacia delante
    let yy = frontFace;
    lsecs.forEach((sec, i) => {
      const a = act('ld', 'll', `ls${i}.d`, `ls${i}.len`);
      top += `<rect class="part lens${a}" data-lsec="${i}" x="${n(tmX - sec.d * k / 2)}" y="${n(yy - (i ? 0 : 2))}" width="${n(sec.d * k)}" height="${n(sec.len * k + (i ? 0 : 2))}" rx="2"/>`;
      yy += sec.len * k;
    });
  }
  const screenX = tx + ((hasGrip ? gw : 0) + (w - (hasGrip ? gw : 0)) / 2) * k;
  top += `<text class="side-label" x="${n(screenX)}" y="${n(back + 13)}">pantalla</text>`;
  // C a la derecha (la empuñadura y su cota D quedan a la izquierda)
  top += dim(tx + w * k, back, tx + w * k, bodyFront, 16 + so + sto, f1(bd), L('bd'));
  knobs += knob(screenX, bodyFront, 'bd', 'y', back, 1, 1 / k, 'Arrastra para cambiar el fondo del cuerpo (C)');
  if (hasGrip) {
    top += dim(tx, back, tx, back + gd * k, -18 - so - sto, f1(gd), L('gd'));
    top += dim(tx, back, tx + gw * k, back, -14, f1(gw), L('gw'));
    knobs += knob(tx + gw * k / 2, back + gd * k, 'gd', 'y', back, 1, 1 / k, 'Arrastra para cambiar el fondo con empuñadura (D)');
    knobs += knob(tx + gw * k, back + gd * k / 2, 'gw', 'x', tx, 1, 1 / k, 'Arrastra para cambiar el ancho de la empuñadura (E)');
  }
  if (hasLens && !multi) {
    top += dim(tmX - ld * k / 2, frontFace + ll * k, tmX + ld * k / 2, frontFace + ll * k, 18, f1(ld), L('ld'));
    top += dim(tmX + ld * k / 2, frontFace, tmX + ld * k / 2, frontFace + ll * k, 16, f1(ll), L('ll'));
    knobs += knob(tmX, frontFace + ll * k, 'll', 'y', frontFace, 1, 1 / k, 'Arrastra para cambiar el largo del objetivo (J)');
  } else if (hasLens) {
    // por tramos: el Ø de cada uno a la izquierda, su largo a la derecha y el total (J) más allá
    const half = ld * k / 2;
    let yy = frontFace;
    lsecs.forEach((sec, i) => {
      const y1 = yy + sec.len * k;
      const Ls = (key, label) => ({ edit: `ls${i}.${key}`, label: `Tramo ${i + 1} del objetivo: ${label}`, active: focus === `ls${i}.${key}` });
      top += chip(tmX - half - 8, (yy + y1) / 2 + 4, 'end', `Ø ${f1(sec.d)}`, Ls('d', 'diámetro'));
      top += dim(tmX + half, yy, tmX + half, y1, 12, f1(sec.len), Ls('len', 'largo'));
      knobs += knob(tmX + sec.d * k / 2, (yy + y1) / 2, `ls${i}.d`, 'x', tmX, 1, 2 / k, `Arrastra para cambiar el diámetro del tramo ${i + 1}`);
      yy = y1;
    });
    top += dim(tmX + half, frontFace, tmX + half, frontFace + ll * k, 64, f1(ll), L('ll'));
  }
  // ---- añadidos ----
  const Xf = (x) => fx + (w / 2 + x) * k; // vista frontal
  const Xt = (x) => tx + (w / 2 + x) * k; // vista desde arriba
  const Ab = (key, i) => ({ edit: `a${i}.${key}`, label: `${ACCESSORY_TYPES[acc[i].t].name}: ${ACC_LABELS[key]}`, active: focus === `a${i}.${key}` });
  let accF = '', accT = '', accDims = '', accKnobs = '', accBack = '';
  for (const { a, i } of tops) {
    const isSel = sel === i;
    const cls = `part acc acc-${a.t}${isSel ? ' is-selected' : ''}`;
    const tag = `data-acc="${i}"`;
    const title = `<title>${ACCESSORY_TYPES[a.t].name}: arrástralo para moverlo</title>`;
    const yb = fy + (h - accessoryBase(s, a)) * k; // donde se apoya
    const x0 = Xf(a.x) - a.w * k / 2, wk = a.w * k, hk = a.h * k;
    accF += `<g ${tag} data-view="f" class="acc-g">${title}<rect class="${cls}" x="${n(x0)}" y="${n(yb - hk)}" width="${n(wk)}" height="${n(hk + 1)}" rx="${a.t === 'shutter' ? n(Math.min(wk, hk) / 2.5) : 1.5}"/>`;
    if (a.t === 'dial') for (let gx = x0 + 3; gx < x0 + wk - 2; gx += 3) accF += `<line class="knurl" x1="${n(gx)}" y1="${n(yb - hk + 1.5)}" x2="${n(gx)}" y2="${n(yb - 1)}"/>`;
    if (a.t === 'shoe') accF += `<line class="knurl" x1="${n(x0 + 2)}" y1="${n(yb - hk + 3)}" x2="${n(x0 + wk - 2)}" y2="${n(yb - hk + 3)}"/>`;
    accF += '</g>';
    const cy = ty + a.y * k;
    if (ACCESSORY_TYPES[a.t].round) {
      accT += `<g ${tag} data-view="t" class="acc-g">${title}<circle class="${cls}" cx="${n(Xt(a.x))}" cy="${n(cy)}" r="${n(wk / 2)}"/>`;
      if (a.t === 'dial') accT += `<circle class="knurl" cx="${n(Xt(a.x))}" cy="${n(cy)}" r="${n(Math.max(1, wk / 2 - 3))}"/>`;
      accT += '</g>';
    } else {
      accT += `<g ${tag} data-view="t" class="acc-g">${title}<rect class="${cls}" x="${n(Xt(a.x) - wk / 2)}" y="${n(cy - a.d * k / 2)}" width="${n(wk)}" height="${n(a.d * k)}" rx="1.5"/></g>`;
    }
    if (!isSel) continue;
    accDims += dim(x0, yb - hk, x0 + wk, yb - hk, -12, f1(a.w), Ab('w', i));
    accDims += dim(x0 + wk, yb - hk, x0 + wk, yb, 12, f1(a.h), Ab('h', i));
    // posición: del lateral elegido al borde más cercano (o del centro al centro)
    const sideX = a.from === 'left' ? fx : a.from === 'right' ? fx + w * k : fx + w * k / 2;
    const edgeX = a.from === 'left' ? x0 : a.from === 'right' ? x0 + wk : Xf(a.x);
    accDims += dim(sideX, yb, edgeX, yb, 16, a.from === 'center' ? `${f1(a.e)} del centro` : f1(a.e), Ab('e', i));
    accDims += dim(Xt(a.x) + wk / 2, back, Xt(a.x) + wk / 2, cy, 10, f1(a.y), Ab('y', i));
    if (!ACCESSORY_TYPES[a.t].round) accDims += dim(Xt(a.x) - wk / 2, cy - a.d * k / 2, Xt(a.x) - wk / 2, cy + a.d * k / 2, -10, f1(a.d), Ab('d', i));
    accKnobs += knob(x0 + wk, yb - hk / 2, `a${i}.w`, 'x', Xf(a.x), 1, 2 / k, 'Arrastra para cambiar el ancho');
    accKnobs += knob(Xf(a.x), yb - hk, `a${i}.h`, 'y', yb, -1, 1 / k, 'Arrastra para cambiar cuánto sobresale');
    accKnobs += knob(Xt(a.x), cy, `a${i}.y`, 'y', back, 1, 1 / k, 'Arrastra para moverlo hacia delante o hacia atrás');
  }
  for (const { a, i } of wheels) {
    // rueda trasera: de frente se ve en trazo discontinuo (está detrás); desde arriba, sobresale de la trasera
    const isSel = sel === i;
    const cls = `part acc acc-wheel${isSel ? ' is-selected' : ''}`;
    const wk = a.w * k, hk = a.h * k;
    const cxF = Xf(a.x), cyF = fy + (h - a.z) * k;
    accBack += `<g data-acc="${i}" data-view="f" class="acc-g"><title>Rueda trasera: arrástrala para moverla</title><circle class="${cls} behind" cx="${n(cxF)}" cy="${n(cyF)}" r="${n(wk / 2)}"/><circle class="knurl" cx="${n(cxF)}" cy="${n(cyF)}" r="${n(Math.max(1, wk / 2 - 3))}"/></g>`;
    accT += `<g data-acc="${i}" data-view="t" class="acc-g"><title>Rueda trasera: arrástrala a los lados</title><rect class="${cls}" x="${n(Xt(a.x) - wk / 2)}" y="${n(back - hk)}" width="${n(wk)}" height="${n(hk + 1)}" rx="1.5"/>`;
    for (let gx = Xt(a.x) - wk / 2 + 3; gx < Xt(a.x) + wk / 2 - 2; gx += 3) accT += `<line class="knurl" x1="${n(gx)}" y1="${n(back - hk + 1.5)}" x2="${n(gx)}" y2="${n(back - 1)}"/>`;
    accT += '</g>';
    if (!isSel) continue;
    accDims += dim(cxF - wk / 2, cyF - wk / 2, cxF + wk / 2, cyF - wk / 2, -12, f1(a.w), Ab('w', i));
    const zx = cxF + wk / 2 + 6;
    accDims += dim(zx, fy + h * k, zx, cyF, 8, f1(a.z), Ab('z', i));
    const sideX = a.from === 'left' ? fx : a.from === 'right' ? fx + w * k : fx + w * k / 2;
    const edgeX = a.from === 'left' ? cxF - wk / 2 : a.from === 'right' ? cxF + wk / 2 : cxF;
    accDims += dim(sideX, fy + h * k, edgeX, fy + h * k, 40, a.from === 'center' ? `${f1(a.e)} del centro` : f1(a.e), Ab('e', i));
    accDims += dim(Xt(a.x) + wk / 2, back - hk, Xt(a.x) + wk / 2, back, 10, f1(a.h), Ab('h', i));
    accKnobs += knob(cxF + wk / 2, cyF, `a${i}.w`, 'x', cxF, 1, 2 / k, 'Arrastra para cambiar el diámetro');
    accKnobs += knob(Xt(a.x), back - hk, `a${i}.h`, 'y', back, -1, 1 / k, 'Arrastra para cambiar cuánto sobresale por detrás');
  }
  for (const { a, i } of straps) {
    const isSel = sel === i;
    const cls = `part acc acc-strap${isSel ? ' is-selected' : ''}`;
    const sides = a.side === 'both' ? ['left', 'right'] : [a.side];
    const zc = fy + (h - a.z) * k, hk = a.h * k, ok = a.out * k;
    const cy = ty + a.y * k, wk = a.w * k;
    accF += `<g data-acc="${i}" data-view="f" class="acc-g"><title>Correa: arrástrala para subirla o bajarla</title>`;
    accT += `<g data-acc="${i}" data-view="t" class="acc-g"><title>Correa: arrástrala hacia delante o hacia atrás</title>`;
    for (const side of sides) {
      const L = side === 'left';
      const outF = L ? fx - ok : fx + w * k;
      const outT = L ? tx - ok : tx + w * k;
      const lugF = L ? outF + ok * 0.55 : outF;
      accF += `<rect class="${cls}" x="${n(outF)}" y="${n(zc - hk / 2)}" width="${n(ok)}" height="${n(hk)}" rx="2"/>`;
      accF += `<rect class="lug" x="${n(lugF)}" y="${n(zc - hk / 2)}" width="${n(ok * 0.45)}" height="${n(hk)}" rx="${n(Math.min(hk, ok * 0.45) / 2)}"/>`;
      accT += `<rect class="${cls}" x="${n(outT)}" y="${n(cy - wk / 2)}" width="${n(ok)}" height="${n(wk)}" rx="2"/>`;
      for (let gy = cy - wk / 2 + 3; gy < cy + wk / 2 - 1; gy += 3) accT += `<line class="knurl" x1="${n(outT + 1)}" y1="${n(gy)}" x2="${n(outT + ok - 1)}" y2="${n(gy)}"/>`;
    }
    accF += '</g>';
    accT += '</g>';
    if (!isSel) continue;
    const first = sides[0];
    const L = first === 'left';
    const outF = L ? fx - ok : fx + w * k;
    accDims += dim(outF, zc - hk / 2, outF + ok, zc - hk / 2, -10, f1(a.out), Ab('out', i));
    const zx = L ? outF - 6 : outF + ok + 6;
    accDims += dim(zx, fy + h * k, zx, zc, L ? -6 : 6, f1(a.z), Ab('z', i));
    const outT = L ? tx - ok : tx + w * k;
    accDims += dim(L ? outT : outT + ok, cy - wk / 2, L ? outT : outT + ok, cy + wk / 2, L ? -10 : 10, f1(a.w), Ab('w', i));
    accDims += chip(outT + ok / 2, cy + wk / 2 + 16, 'middle', `↕ ${f1(a.y)}`, Ab('y', i));
    accKnobs += knob(L ? outF : outF + ok, zc, `a${i}.out`, 'x', L ? fx : fx + w * k, L ? -1 : 1, 1 / k, 'Arrastra para cambiar lo que sobresale');
    accKnobs += knob(outF + ok / 2, zc - hk / 2, `a${i}.z`, 'y', fy + h * k, -1, 1 / k, 'Arrastra para subir o bajar la correa');
    accKnobs += knob(outT + ok / 2, cy, `a${i}.y`, 'y', back, 1, 1 / k, 'Arrastra para moverla hacia delante o hacia atrás');
    accKnobs += knob(outT + ok / 2, cy + wk / 2, `a${i}.w`, 'y', cy, 1, 2 / k, 'Arrastra para cambiar el ancho de la tira');
  }
  const shapeDims = shapeMode || bulge.f > 0 || bulge.b > 0 || bulge.t > 0;
  const vb = vbFixed ?? [w * k + 170 + 2 * so + 2 * 44 + (shapeDims ? 150 : 0), ty + depthTotal * k + 50];
  return { svg: `<svg class="plan" viewBox="${viewBox(vb)}" role="img" aria-label="Plano de la cámara">${accF}${front}${accBack}${top}${accT}${accDims}${knobs}${accKnobs}</svg>`, k, vb };
}

/** Icono pequeño de un tipo de cámara (vista frontal con sus medidas de partida). */
export function cameraIcon(s) {
  const W = 96, H = 64;
  const k = Math.min((W - 12) / s.w, (H - 10) / s.h);
  const x = (W - s.w * k) / 2, y = (H - s.h * k) / 2;
  const ph = (s.ph || 0) * k, top = y + ph;
  const mX = x + (s.w / 2 + (s.mx || 0)) * k;
  let out = `<rect class="part" x="${n(x)}" y="${n(top)}" width="${n(s.w * k)}" height="${n(s.h * k - ph)}" rx="${n(Math.min(6, s.r * k))}"/>`;
  if (s.gw > 0 && s.gd > s.bd) out += `<rect class="part grip" x="${n(x)}" y="${n(top)}" width="${n(s.gw * k)}" height="${n(s.h * k - ph)}" rx="${n(Math.min(6, s.r * k))}"/>`;
  if (ph > 0) out += `<rect class="part" x="${n(mX - s.pw * k / 2)}" y="${n(y)}" width="${n(s.pw * k)}" height="${n(ph + 3)}" rx="2"/>`;
  out += `<circle class="mount" cx="${n(mX)}" cy="${n(y + (s.h - mountHeight(s)) * k)}" r="${n(Math.min(s.h * 0.55, s.w * 0.45) * k / 2)}"/>`;
  for (const a of cameraAccessories(s)) {
    if (a.t === 'strap' || a.t === 'wheel') continue;
    const yb = y + (s.h - accessoryBase(s, a)) * k;
    out += `<rect class="part" x="${n(x + (s.w / 2 + a.x - a.w / 2) * k)}" y="${n(yb - a.h * k)}" width="${n(a.w * k)}" height="${n(a.h * k + 1)}" rx="1"/>`;
  }
  return `<svg class="icon" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
}

/** Icono pequeño de un tipo de objetivo (perfil). */
export function lensIcon(s) {
  const secs = lensSections(s);
  const W = 96, H = 64;
  const total = secs.reduce((a, x) => a + x.len, 0);
  const maxD = Math.max(...secs.map((x) => x.d));
  const k = Math.min((W - 12) / total, (H - 12) / maxD);
  let x = (W - total * k) / 2, out = '';
  for (const sec of secs) {
    out += `<rect class="part" x="${n(x)}" y="${n(H / 2 - sec.d * k / 2)}" width="${n(sec.len * k)}" height="${n(sec.d * k)}" rx="1.5"/>`;
    x += sec.len * k;
  }
  return `<svg class="icon" viewBox="0 0 ${W} ${H}" aria-hidden="true">${out}</svg>`;
}
