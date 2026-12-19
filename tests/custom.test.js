import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import {
  buildCustomBin, customDimensions, shapeOutline, shapeBounds, validateShapes,
  fitToShapes, polygonFromPoints, exampleShapes, DEFAULT_CUSTOM,
} from '../src/core/custom.js';
import { buildBin } from '../src/core/bin.js';

const wasm = await Module();
wasm.setup();
const base = { cellsX: 2, cellsY: 1, heightUnits: 4, lip: false, clearance: 0 };

function removed(opts, shapes) {
  const { manifold: empty } = buildCustomBin(wasm, opts, []);
  const { manifold: cut, warnings } = buildCustomBin(wasm, opts, shapes);
  assert.equal(cut.status(), 'NoError');
  const v = empty.volume() - cut.volume();
  empty.delete();
  cut.delete();
  return { v, warnings };
}

test('sin formas, la caja a medida es un bloque macizo con su base', () => {
  const { manifold } = buildCustomBin(wasm, base, []);
  const bb = manifold.boundingBox();
  assert.ok(Math.abs(bb.max[0] - bb.min[0] - 83.5) < 1e-3);
  assert.ok(Math.abs(bb.max[2] - 28) < 1e-3);
  // maciza: mucho más volumen que una caja hueca
  const hollow = buildBin(wasm, { ...base, solid: false });
  assert.ok(manifold.volume() > hollow.volume() * 2);
  [manifold, hollow].forEach((m) => m.delete());
});

test('un rectángulo de 40×20 y 10 mm de hondo quita 8000 mm³', () => {
  const { v } = removed(base, [{ id: 'a', type: 'rect', x: 41.75, y: 20.75, w: 40, h: 20, r: 0, depth: 10 }]);
  assert.ok(Math.abs(v - 8000) < 1, `${v}`);
});

test('la holgura agranda el hueco por todos los lados', () => {
  const shape = { id: 'a', type: 'rect', x: 41.75, y: 20.75, w: 40, h: 20, r: 0, depth: 10 };
  const { v } = removed({ ...base, clearance: 0.5 }, [shape]);
  // 41×21 con esquinas redondeadas de 0.5 mm
  const expected = (41 * 21 - (4 - Math.PI) * 0.25) * 10;
  assert.ok(Math.abs(v - expected) < 2, `${v} vs ${expected}`);
});

test('círculo y forma libre (dibujada en sentido horario) generan su hueco', () => {
  const circle = removed(base, [{ id: 'c', type: 'circle', x: 41.75, y: 20.75, d: 20, depth: 5 }]);
  assert.ok(Math.abs(circle.v - Math.PI * 100 * 5) < 15);
  // triángulo dibujado al revés (horario): debe funcionar igual
  const tri = polygonFromPoints([[30, 10], [40, 30], [50, 10]].reverse(), { id: 't', depth: 6 });
  const t = removed(base, [tri]);
  assert.ok(Math.abs(t.v - 0.5 * 20 * 20 * 6) < 1, `${t.v}`);
});

test('los huecos que se salen se recortan dentro de la pared y avisan', () => {
  const s = { id: 'a', type: 'rect', x: 5, y: 20.75, w: 30, h: 20, r: 0, depth: 10 };
  const { v, warnings } = removed(base, [s]);
  assert.ok(warnings.some((w) => w.id === 'a' && w.text.includes('se sale')));
  // de x=-10 a 20 → solo queda desde la pared (1.6) hasta 20
  assert.ok(Math.abs(v - (20 - 1.6) * 20 * 10) < 1, `${v}`);
});

test('la profundidad se limita a lo que permite la caja', () => {
  const d = customDimensions(base);
  const s = { id: 'a', type: 'rect', x: 41.75, y: 20.75, w: 20, h: 10, r: 0, depth: 99 };
  const { v, warnings } = removed(base, [s]);
  assert.ok(warnings.some((w) => w.text.includes('profundidad')));
  assert.ok(Math.abs(v - 200 * d.maxDepth) < 1);
});

test('con labio, los huecos junto a la pared no se comen el labio', () => {
  const lip = { ...base, lip: true };
  // hueco pegado a la pared mínima por delante
  const s = { id: 'a', type: 'rect', x: 41.75, y: 1.6 + 5, w: 40, h: 10, r: 0, depth: 8 };
  const { manifold } = buildCustomBin(wasm, lip, [s]);
  const d = customDimensions(lip);
  // justo por encima de la pared, la sección es la misma que sin hueco (el labio intacto)
  const { manifold: plain } = buildCustomBin(wasm, lip, []);
  const a = manifold.slice(d.wallTop + 0.3).area();
  const b = plain.slice(d.wallTop + 0.3).area();
  assert.ok(Math.abs(a - b) < 0.5, `${a} vs ${b}`);
  [manifold, plain].forEach((m) => m.delete());
});

test('ajustar tamaño: elige las celdas mínimas y centra las formas', () => {
  const shapes = [{ id: 'a', type: 'rect', x: 0, y: 0, w: 100, h: 30, r: 0, depth: 10 }];
  const fit = fitToShapes(shapes, DEFAULT_CUSTOM);
  // 100 + 2·0.5 + 2·1.6 + 0.5 = 104.7 → 3 celdas; 30 + … = 34.7 → 1 celda
  assert.equal(fit.cellsX, 3);
  assert.equal(fit.cellsY, 1);
  const moved = { ...shapes[0], x: shapes[0].x + fit.dx, y: shapes[0].y + fit.dy };
  assert.equal(validateShapes([moved], { ...DEFAULT_CUSTOM, cellsX: 3, cellsY: 1 }).length, 0);
});

test('el contorno respeta el giro', () => {
  const b = shapeBounds({ type: 'rect', x: 50, y: 50, w: 40, h: 10, r: 0, rot: 90 });
  assert.ok(Math.abs(b.x1 - b.x0 - 10) < 1e-6 && Math.abs(b.y1 - b.y0 - 40) < 1e-6);
  assert.ok(shapeOutline({ type: 'polygon', x: 0, y: 0, points: [[0, 0], [1, 1]] }).length === 0);
});

test('las formas de ejemplo caben en la caja por defecto', () => {
  assert.deepEqual(validateShapes(exampleShapes(), DEFAULT_CUSTOM), []);
  const { manifold } = buildCustomBin(wasm, DEFAULT_CUSTOM, exampleShapes());
  assert.equal(manifold.status(), 'NoError');
  manifold.delete();
});

test('un diseño guardado se vuelve a abrir igual', async () => {
  const { designFile, sanitizeDesign } = await import('../src/core/custom.js');
  const shapes = [...exampleShapes(), polygonFromPoints([[10, 10], [30, 12], [20, 30]], { id: 'p1', name: 'Tri' })];
  const opts = { ...DEFAULT_CUSTOM, cellsX: 3, magnets: true };
  const back = sanitizeDesign(JSON.parse(JSON.stringify(designFile({ name: 'Mi caja', opts, shapes }))));
  assert.deepEqual(back.shapes, shapes.map((s) => ({ rot: 0, ...s })));
  assert.equal(back.opts.cellsX, 3);
  assert.equal(back.opts.magnets, true);
  assert.equal(back.name, 'Mi caja');
});

test('un archivo raro se rechaza o se limpia', async () => {
  const { sanitizeDesign } = await import('../src/core/custom.js');
  assert.throws(() => sanitizeDesign({ shapes: [] }), /no es un diseño/);
  assert.throws(() => sanitizeDesign(null));
  const out = sanitizeDesign({
    kind: 'gridfinity-studio/custom-bin',
    opts: { cellsX: 999, heightUnits: 'x', lip: 'yes', evil: 1 },
    shapes: [
      { type: 'rect', x: 1, y: 2, w: -5, h: 1e9, depth: 10, onload: 'x' },
      { type: 'script' },
      { type: 'polygon', points: [[0, 0]] },
      { type: 'circle', id: 'a', d: 10 }, { type: 'circle', id: 'a', d: 12 },
    ],
  });
  assert.equal(out.opts.cellsX, 12);
  assert.equal(out.opts.heightUnits, DEFAULT_CUSTOM.heightUnits);
  assert.equal(out.opts.lip, DEFAULT_CUSTOM.lip);
  assert.ok(!('evil' in out.opts));
  assert.equal(out.shapes.length, 3);
  assert.deepEqual([out.shapes[0].w, out.shapes[0].h], [0.5, 600]);
  assert.ok(!('onload' in out.shapes[0]));
  assert.notEqual(out.shapes[1].id, out.shapes[2].id);
});

test('sin pared a la izquierda, el hueco llega al borde y lo atraviesa', () => {
  // rectángulo de 30 × 20 que sobresale 10 mm por la izquierda
  const s = { id: 'a', type: 'rect', x: 5, y: 20.75, w: 30, h: 20, r: 0, depth: 10 };
  const open = { ...base, open: { left: true } };
  const { v, warnings } = removed(open, [s]);
  assert.deepEqual(warnings, []);
  // se quita desde el borde exterior (x=0) hasta x=20, menos lo que ya falta en
  // las esquinas redondeadas de la caja no afecta (y entre 10,75 y 30,75)
  assert.ok(Math.abs(v - 20 * 20 * 10) < 1, `${v}`);
  // con pared, solo hasta la pared mínima
  const closed = removed(base, [s]);
  assert.ok(v > closed.v + 1.6 * 20 * 10 - 1);
});

test('con labio y un lado abierto, el hueco corta el labio de ese lado', () => {
  const s = { id: 'a', type: 'rect', x: 41.75, y: 5, w: 30, h: 20, r: 0, depth: 8 };
  const lip = { ...base, lip: true };
  const d = customDimensions(lip);
  const area = (opts) => {
    const { manifold } = buildCustomBin(wasm, opts, [s]);
    const a = manifold.slice(d.wallTop + 1).area();
    manifold.delete();
    return a;
  };
  const closed = area(lip);
  const open = area({ ...lip, open: { front: true } });
  // el labio pierde el tramo del hueco (30 mm + holgura de ancho)
  assert.ok(closed - open > 30 * 1, `${closed} → ${open}`);
});

test('sin paredes, ajustar no reserva pared y centra en la zona libre', () => {
  const shapes = [{ id: 'a', type: 'rect', x: 0, y: 0, w: 82, h: 30, r: 0, depth: 10 }];
  const all = { ...DEFAULT_CUSTOM, open: { front: true, back: true, left: true, right: true } };
  // 82 + 1 de holgura + 0,5 = 83,5 → cabe justo en 2 celdas sin paredes
  assert.equal(fitToShapes(shapes, all).cellsX, 2);
  assert.equal(fitToShapes(shapes, DEFAULT_CUSTOM).cellsX, 3);
  const onlyLeft = { ...DEFAULT_CUSTOM, open: { left: true } };
  const fit = fitToShapes([{ ...shapes[0], w: 40 }], onlyLeft);
  const d = customDimensions({ ...onlyLeft, cellsX: fit.cellsX, cellsY: fit.cellsY });
  assert.ok(Math.abs(fit.dx - (0 + d.width - 1.6) / 2) < 1e-6);
});

test('un hueco fuera del todo de la caja avisa', () => {
  const s = { id: 'a', type: 'circle', x: -30, y: 20, d: 10, depth: 5 };
  const w = validateShapes([s], { ...DEFAULT_CUSTOM, open: { left: true } });
  assert.ok(w.some((x) => x.text.includes('fuera de la caja')));
});

// ---------- fotografía ----------
import { defaultCamera, defaultLens, defaultPhotoDepth, photoParts, lensSteps, withLensTotals } from '../src/core/photo.js';
import { shapeParts, shapeSize } from '../src/core/custom.js';

const big = { ...base, cellsX: 4, cellsY: 3, heightUnits: 12 };
const centre = { x: (4 * 42 - 0.5) / 2, y: (3 * 42 - 0.5) / 2 };
const oneSection = (d, len) => ({ type: 'lens', sections: [{ d, len }] });

test('objetivo vertical de un tramo: hueco redondo de su diámetro', () => {
  const lens = { id: 'l', ...oneSection(70, 95), orient: 'vertical', ...centre, depth: 40 };
  const { v } = removed(big, [lens]);
  assert.ok(Math.abs(v - Math.PI * 35 * 35 * 40) / v < 0.01, `${v}`);
});

test('objetivo de pie: escalones que siguen sus diámetros sin voladizos', () => {
  // montura Ø60 × 10, cuerpo Ø80 × 20, tramo más fino Ø70 × 30
  const lens = { type: 'lens', orient: 'vertical', sections: [{ d: 60, len: 10 }, { d: 80, len: 20 }, { d: 70, len: 30 }] };
  // el tramo fino de arriba no estrecha el hueco: tiene que pasar el de 80
  assert.deepEqual(lensSteps(lens, 50), [{ z0: 0, d: 60 }, { z0: 10, d: 80 }]);
  const { v } = removed(big, [{ id: 'l', ...lens, ...centre, depth: 50 }]);
  const expected = Math.PI * (30 * 30 * 10 + 40 * 40 * 40);
  assert.ok(Math.abs(v - expected) / expected < 0.01, `${v} vs ${expected}`);
  // de pie sobre el frontal, el orden se invierte
  assert.deepEqual(lensSteps({ ...lens, orient: 'vertical-front' }, 50), [{ z0: 0, d: 70 }, { z0: 30, d: 80 }]);
  // la huella es el escalón más ancho dentro del hueco
  assert.equal(photoParts({ ...lens, depth: 5 })[0].d, 60);
  assert.equal(photoParts({ ...lens, depth: 50 })[0].d, 80);
});

test('objetivo tumbado: cuna redonda de medio cilindro', () => {
  const lens = { id: 'l', ...oneSection(70, 100), orient: 'horizontal', ...centre, depth: 35 };
  const { v, warnings } = removed(big, [lens]);
  assert.deepEqual(warnings, []);
  assert.ok(Math.abs(v - (Math.PI * 35 * 35 * 100) / 2) / v < 0.01, `${v}`);
  const deeper = removed(big, [{ ...lens, depth: 45 }]);
  assert.ok(Math.abs(deeper.v - (Math.PI * 35 * 35 * 100) / 2 - 70 * 100 * 10) / deeper.v < 0.01, `${deeper.v}`);
});

test('objetivo tumbado por tramos: cada tramo con su diámetro, apoyado en el mayor', () => {
  const secs = [{ d: 60, len: 40 }, { d: 80, len: 60 }];
  const lens = { id: 'l', type: 'lens', orient: 'horizontal', sections: secs, ...centre, depth: 40 };
  const { v } = removed(big, [lens]);
  // tramo Ø80: medio cilindro; tramo Ø60, coaxial (eje a 40 mm del fondo):
  // por debajo del eje, medio cilindro de r=30; encima, paredes de 60 de ancho
  const expected = (Math.PI * 40 * 40 * 60) / 2 + (Math.PI * 30 * 30 * 40) / 2;
  assert.ok(Math.abs(v - expected) / expected < 0.01, `${v} vs ${expected}`);
  // la huella es escalonada
  const size = shapeSize({ ...lens, x: 0, y: 0 });
  assert.deepEqual([size.w, size.h], [100, 80]);
});

test('cámara de pie: cuerpo + empuñadura + objetivo montado', () => {
  const cam = { ...defaultCamera('mirrorless'), ld: 60, ll: 40 };
  assert.equal(photoParts(cam).length, 3);
  const size = shapeSize({ ...cam, x: 0, y: 0 });
  assert.equal(size.w, 130);
  // el objetivo (40) sale del frontal del cuerpo (45), por delante de la empuñadura
  assert.ok(Math.abs(size.h - (45 + 40)) < 1e-6, `${size.h}`);
  assert.ok(Math.abs(shapeSize({ ...cam, ld: 0, x: 0, y: 0 }).h - 68) < 1e-6);
  assert.equal(photoParts({ ...cam, gd: 0, ld: 0 }).length, 1);
});

test('cámara tumbada: la huella es el frontal, con la joroba del visor', () => {
  const cam = { ...defaultCamera('dslr'), orient: 'horizontal' };
  const size = shapeSize({ ...cam, x: 0, y: 0 });
  assert.deepEqual([size.w, size.h], [140, 106]);
  // la joroba no ocupa todo el ancho: menos área que el rectángulo entero
  const { v } = removed(big, [{ id: 'c', ...cam, ...centre, depth: 20, r: 0 }]);
  assert.ok(v < 140 * 106 * 20 - 1000, `${v}`);
  assert.ok(defaultPhotoDepth(cam) > defaultPhotoDepth({ ...cam, orient: 'vertical' }));
});

test('la cámara se resta como una sola huella (sin solapes contados dos veces)', () => {
  const cam = { id: 'c', ...defaultCamera('mirrorless'), x: centre.x, y: centre.y + 10, depth: 20, r: 0, ld: 0 };
  const { v } = removed(big, [cam]);
  const area = 130 * 45 + 35 * (68 - 45);
  assert.ok(Math.abs(v - area * 20) < 5, `${v} vs ${area * 20}`);
  assert.equal(shapeParts(cam).length, 2);
});

test('el repositorio trae varios tipos de cámara y de objetivo', async () => {
  const { CAMERA_TYPES, LENS_TYPES } = await import('../src/core/photo.js');
  assert.ok(Object.keys(CAMERA_TYPES).length >= 5);
  for (const k of Object.keys(CAMERA_TYPES)) {
    const cam = defaultCamera(k);
    assert.equal(cam.kind, k);
    assert.ok(photoParts(cam).length >= 1);
  }
  for (const k of Object.keys(LENS_TYPES)) {
    const l = defaultLens(k);
    assert.ok(l.sections.length >= 2 && l.d > 0 && l.len > 0);
  }
});

test('ajustar también sube la altura para el hueco más profundo', () => {
  const lens = { id: 'l', ...defaultLens(), x: 0, y: 0, depth: 50 };
  const fit = fitToShapes([lens], DEFAULT_CUSTOM);
  // 4,75 de base + 1,2 de suelo + 50 = 55,95 → 8 unidades (56 mm)
  assert.equal(fit.heightUnits, 8);
});

test('las formas de fotografía se guardan y se abren igual', async () => {
  const { designFile, sanitizeDesign } = await import('../src/core/custom.js');
  const shapes = [
    { id: 'c', name: 'A7', ...defaultCamera('mirrorless'), x: 50, y: 40, rot: 90, depth: 25 },
    { id: 'l', name: '24-70', ...defaultLens('zoom'), orient: 'horizontal', x: 10, y: 10, rot: 0, depth: 40 },
    { id: 'm', name: '50', ...defaultLens('prime'), orient: 'vertical-front', x: 10, y: 10, rot: 0, depth: 30 },
  ];
  const back = sanitizeDesign(JSON.parse(JSON.stringify(designFile({ name: '', opts: DEFAULT_CUSTOM, shapes, mode: 'photo' }))));
  assert.deepEqual(back.shapes, shapes);
  assert.equal(back.mode, 'photo');
  // los objetivos antiguos (sin tramos) se convierten en un tramo
  const old = sanitizeDesign({ kind: 'gridfinity-studio/custom-bin', shapes: [{ type: 'lens', d: 70, len: 90, x: 0, y: 0 }] });
  assert.deepEqual(old.shapes[0].sections, [{ d: 70, len: 90 }]);
  assert.deepEqual(withLensTotals(old.shapes[0]).d, 70);
});

test('una cámara nueva se coloca donde la caja sale más pequeña', async () => {
  const { placeNewShape } = await import('../src/core/custom.js');
  const cam = { id: 'c', ...defaultCamera('mirrorless'), x: 70, y: 40, depth: 30 };
  const lens = { ...defaultLens('prime'), depth: 40 };
  const p = placeNewShape([cam], lens, DEFAULT_CUSTOM);
  const a = shapeBounds(cam), b = shapeBounds({ ...lens, ...p });
  assert.ok(b.x0 >= a.x1 || b.y0 >= a.y1);
  const fit = fitToShapes([cam, { ...lens, ...p }], DEFAULT_CUSTOM);
  assert.ok(fit.cellsX * fit.cellsY <= 10, `${fit.cellsX}×${fit.cellsY}`);
});

test('peso de impresión: piel + relleno, no el bloque macizo', async () => {
  const { printedVolume } = await import('../src/core/custom.js');
  // cubo de 100 mm: 1e6 mm³ y 6e4 mm² de superficie
  const v = printedVolume(1e6, 6e4);
  assert.ok(Math.abs(v - (54000 + 0.15 * (1e6 - 54000))) < 1e-6);
  // una pieza fina (toda piel) cuenta entera
  assert.equal(printedVolume(100, 1000), 100);
});

test('detecta cuándo un objetivo pisa a la cámara', async () => {
  const { overlapsOthers } = await import('../src/core/custom.js');
  const cam = { id: 'c', ...defaultCamera(), x: 70, y: 40 };
  const lens = { id: 'l', ...defaultLens(), x: 150, y: 40 };
  assert.equal(overlapsOthers(lens, [cam, lens], DEFAULT_CUSTOM), true);
  assert.equal(overlapsOthers({ ...lens, x: 200 }, [cam, lens], DEFAULT_CUSTOM), false);
});

// ---------- añadidos de cámara ----------
import { newAccessory, cameraAccessories, accessoryBase } from '../src/core/photo.js';

test('cámara personalizada y analógica: tipos del repositorio con añadidos', () => {
  const c = defaultCamera('custom');
  assert.deepEqual(c.acc, []);
  const f = defaultCamera('film');
  assert.ok(f.acc.length >= 5);
  assert.ok(f.acc.some((a) => a.t === 'strap') && f.acc.some((a) => a.t === 'shoe'));
  // copia propia: cambiarla no toca el repositorio
  f.acc[0].w = 99;
  assert.notEqual(defaultCamera('film').acc[0].w, 99);
});

test('correa de pie: solo ocupa si la anilla cae dentro del hueco', () => {
  const base = { ...defaultCamera('custom'), orient: 'vertical', acc: [{ ...newAccessory('strap', { w: 120, h: 75, bd: 40 }), z: 20 }] };
  const low = shapeBounds({ ...base, x: 0, y: 0, rot: 0, depth: 30 });
  const high = shapeBounds({ ...base, acc: [{ ...base.acc[0], z: 60 }], x: 0, y: 0, rot: 0, depth: 30 });
  // la correa baja añade 14 mm por cada lado
  assert.ok(Math.abs((low.x1 - low.x0) - (120 + 28)) < 0.01, `${low.x1 - low.x0}`);
  assert.ok(Math.abs((high.x1 - high.x0) - 120) < 0.01);
});

test('tumbada: diales y zapata sobresalen por arriba; la zapata se apoya en el visor', () => {
  const cam = { ...defaultCamera('custom'), orient: 'horizontal', h: 80, pw: 50, ph: 20, depth: 35,
    acc: [{ t: 'shoe', x: 0, y: 20, w: 20, d: 18, h: 8 }, { t: 'dial', x: 40, y: 20, w: 26, h: 10 }] };
  const acc = cameraAccessories(cam);
  assert.equal(accessoryBase(cam, acc[0]), 80); // sobre el visor
  assert.equal(accessoryBase(cam, acc[1]), 60); // sobre la tapa
  const b = shapeBounds({ ...cam, x: 0, y: 0, rot: 0 });
  assert.ok(Math.abs((b.y1 - b.y0) - 88) < 0.01, `alto ${b.y1 - b.y0}`);
  // si el hueco es poco profundo y la zapata queda por encima, no cuenta
  const shallow = shapeBounds({ ...cam, depth: 5, x: 0, y: 0, rot: 0 });
  assert.ok(Math.abs((shallow.y1 - shallow.y0) - 80) < 0.01, `alto ${shallow.y1 - shallow.y0}`);
});

test('los añadidos sobreviven a guardar y abrir el diseño (y se limpian)', async () => {
  const cam = { ...defaultCamera('film'), id: 'c1', name: 'AE-1', x: 80, y: 40, rot: 0, depth: 30 };
  cam.acc.push({ t: 'nope', x: 1 }, { t: 'dial', x: 'abc', w: -5 });
  const { designFile, sanitizeDesign } = await import('../src/core/custom.js');
  const back = sanitizeDesign(JSON.parse(JSON.stringify(designFile({ name: 'x', opts: DEFAULT_CUSTOM, shapes: [cam], mode: 'photo' }))));
  const acc = back.shapes[0].acc;
  assert.equal(acc.length, defaultCamera('film').acc.length + 1);
  const last = acc.at(-1);
  assert.equal(last.t, 'dial');
  assert.ok(Number.isFinite(last.x) && last.w >= 1);
});

test('la caja con una cámara con añadidos se construye', () => {
  const cam = { ...defaultCamera('film'), id: 'c', name: 'AE-1', orient: 'horizontal', x: 90, y: 60, rot: 0, depth: 30 };
  const fit = fitToShapes([cam], DEFAULT_CUSTOM);
  const opts = { ...DEFAULT_CUSTOM, cellsX: fit.cellsX, cellsY: fit.cellsY, heightUnits: fit.heightUnits, quality: 4 };
  const placed = [{ ...cam, x: cam.x + fit.dx, y: cam.y + fit.dy }];
  const { v, warnings } = removed(opts, placed);
  assert.ok(v > 1000, `hueco ${v}`);
  assert.equal(warnings.filter((w) => /fuera/.test(w)).length, 0);
});

test('izquierda y derecha son las de frente, igual de pie que tumbada', () => {
  const base = { ...defaultCamera('custom'), w: 120, h: 70, bd: 40, depth: 40, gd: 60, gw: 30,
    acc: [{ t: 'dial', x: 40, y: 20, w: 20, h: 10 }, { t: 'strap', side: 'right', z: 10, out: 12, w: 20, h: 10, y: 20 }] };
  const lying = photoParts({ ...base, orient: 'horizontal' });
  const standing = photoParts({ ...base, orient: 'vertical' });
  // el dial a la derecha (x > 0) tumbada
  const dial = lying.find((p) => p.kind === 'rect' && p.y1 > 35);
  assert.ok(dial.x0 > 0, `dial en x ${dial.x0}..${dial.x1}`);
  // la correa derecha sale por la derecha en las dos posiciones
  assert.ok(lying.some((p) => p.kind === 'rect' && p.x1 > 60));
  assert.ok(standing.some((p) => p.kind === 'rect' && p.x1 > 60));
  // de pie, la empuñadura queda a la izquierda
  const grip = standing.find((p) => p.kind === 'rect' && p.y0 < -20 && p.x1 < 0);
  assert.ok(grip, 'empuñadura a la izquierda');
});

test('los diales se miden desde un lateral y siguen pegados a él si cambia el ancho', () => {
  const acc = [{ t: 'dial', from: 'right', e: 12, y: 20, w: 24, h: 10 }, { t: 'shutter', from: 'left', e: 11, y: 20, w: 10, h: 6 }];
  const a = cameraAccessories({ w: 140, acc });
  assert.equal(a[0].x, 140 / 2 - 12 - 12); // borde derecho del dial a 12 mm del lateral derecho
  assert.equal(a[1].x, -140 / 2 + 11 + 5);
  const b = cameraAccessories({ w: 160, acc });
  assert.equal(80 - (b[0].x + 12), 12);
  assert.equal(b[1].x - 5 + 80, 11);
});

test('los añadidos antiguos (solo con el centro) pasan a medirse desde el lateral más cercano', () => {
  const [d] = cameraAccessories({ w: 140, acc: [{ t: 'dial', x: 46, y: 20, w: 24, h: 10 }] });
  assert.equal(d.from, 'right');
  assert.equal(d.e, 70 - 46 - 12);
  assert.equal(d.x, 46);
});

// ---------- objetivo tumbado sobre sillas ----------
import { lensSaddles, lensStops, usesSaddles, defaultSaddles } from '../src/core/photo.js';
import { isLightBox, printedVolume } from '../src/core/custom.js';

const lens1655 = () => ({
  ...defaultLens('zoom'), id: 'l', name: '16-55', orient: 'horizontal', depth: 22, rot: 0,
  sections: [{ d: 62, len: 12 }, { d: 73, len: 100 }, { d: 70, len: 8 }],
});

test('sillas: dos cerca de los extremos y topes con el diámetro de cada punta', () => {
  const s = { ...lens1655(), support: 'saddles' };
  assert.ok(usesSaddles(s));
  assert.ok(!usesSaddles({ ...s, orient: 'vertical' }));
  const sd = lensSaddles(s);
  assert.equal(sd.length, 2);
  assert.ok(sd[0].at < 30 && sd[1].at > 90);
  const st = lensStops(s);
  assert.deepEqual(st.map((x) => x.d), [62, 70]);
  assert.equal(lensStops({ ...s, stops: false }).length, 0);
  // fuera de rango se recolocan dentro del objetivo
  const fixed = lensSaddles({ ...s, saddles: [{ at: -50, t: 10 }, { at: 500, t: 10 }] });
  assert.deepEqual(fixed.map((x) => x.at), [5, 115]);
  assert.equal(defaultSaddles({ ...s, sections: [{ d: 60, len: 30 }] }).length, 1);
});

test('sillas: la caja sale vacía, con borde bajo, y gasta mucho menos que la cuna maciza', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 4, clearance: 1, quality: 6 };
  const d = customDimensions(opts);
  const at = { x: d.width / 2, y: d.depth / 2 };
  const cradle = buildCustomBin(wasm, opts, [{ ...lens1655(), ...at }]).manifold;
  const saddles = buildCustomBin(wasm, opts, [{ ...lens1655(), ...at, support: 'saddles' }]).manifold;
  assert.equal(saddles.status(), 'NoError');
  assert.ok(isLightBox(opts, [{ ...lens1655(), support: 'saddles' }]));
  const g = (m) => printedVolume(m.volume(), m.surfaceArea());
  assert.ok(g(saddles) < g(cradle) * 0.8, `sillas ${g(saddles)} vs cuna ${g(cradle)}`);
  // las sillas siguen llegando a lo alto de la pared
  assert.ok(Math.abs(saddles.boundingBox().max[2] - d.wallTop) < 0.05, `alto ${saddles.boundingBox().max[2]}`);
  cradle.delete();
  saddles.delete();
});

test('sillas junto a otra pieza: la caja sigue maciza y el objetivo se vacía hasta el suelo', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 3, heightUnits: 4, clearance: 1, quality: 6 };
  const d = customDimensions(opts);
  const lens = { ...lens1655(), support: 'saddles', x: d.width / 2, y: 50 };
  const other = { id: 'r', type: 'rect', name: 'r', x: d.width / 2, y: d.depth - 20, w: 40, h: 15, r: 0, rot: 0, depth: 10 };
  assert.ok(!isLightBox(opts, [lens, other]));
  const { v } = removed(opts, [lens, other]);
  assert.ok(v > 50000, `vaciado ${v}`);
});

test('el soporte del objetivo sobrevive a guardar y abrir', async () => {
  const { designFile, sanitizeDesign } = await import('../src/core/custom.js');
  const s = { ...lens1655(), x: 80, y: 40, support: 'saddles', saddles: [{ at: 20, t: 10 }, { at: 100, t: 14 }], stops: false };
  const back = sanitizeDesign(JSON.parse(JSON.stringify(designFile({ name: 'x', opts: { ...DEFAULT_CUSTOM, rimUnits: 3, lightBox: false }, shapes: [s], mode: 'photo' }))));
  assert.equal(back.shapes[0].support, 'saddles');
  assert.deepEqual(back.shapes[0].saddles, [{ at: 20, t: 10 }, { at: 100, t: 14 }]);
  assert.deepEqual(back.shapes[0].stops, { mount: false, front: false });
  assert.equal(back.opts.rimUnits, 3);
  assert.equal(back.opts.lightBox, false);
});

test('sillas: por encima del eje no tapan el objetivo (entra desde arriba)', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 9, clearance: 1, quality: 6 };
  const d = customDimensions(opts);
  const lens = { ...lens1655(), x: d.width / 2, y: d.depth / 2, support: 'saddles', depth: 40 };
  const m = buildCustomBin(wasm, opts, [lens]).manifold;
  const axisZ = d.wallTop - 40 + 73 / 2 + 1;
  // nada por encima del eje (las sillas se cortan ahí) salvo el borde bajo
  assert.ok(m.boundingBox().max[2] <= axisZ + 0.05, `alto ${m.boundingBox().max[2]} eje ${axisZ}`);
  m.delete();
});

test('sillas con los lados abiertos: no salen de la caja', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 8, clearance: 2, lip: false,
    open: { front: true, back: true, left: true, right: true } };
  const d = customDimensions(opts);
  const lens = { ...lens1655(), x: d.width / 2, y: d.depth / 2, support: 'saddles' };
  const m = buildCustomBin(wasm, opts, [lens]).manifold;
  const empty = buildCustomBin(wasm, opts, []).manifold; // la caja sola
  const b = m.boundingBox(), e = empty.boundingBox();
  for (const k of [0, 1]) {
    assert.ok(b.min[k] >= e.min[k] - 0.01 && b.max[k] <= e.max[k] + 0.01, `sillas ${b.min}…${b.max} caja ${e.min}…${e.max}`);
  }
  m.delete();
  empty.delete();
});

test('topes: se puede quitar solo uno, o los dos', () => {
  const s = { ...lens1655(), support: 'saddles' };
  assert.deepEqual(lensStops(s).map((x) => x.end), ['mount', 'front']);
  assert.deepEqual(lensStops({ ...s, stops: { mount: false, front: true } }).map((x) => x.end), ['front']);
  assert.deepEqual(lensStops({ ...s, stops: { mount: true, front: false } }).map((x) => x.end), ['mount']);
  assert.equal(lensStops({ ...s, stops: { mount: false, front: false } }).length, 0);
  // menos topes, menos plástico
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 4, clearance: 1, quality: 6 };
  const d = customDimensions(opts);
  const vol = (stops) => {
    const m = buildCustomBin(wasm, opts, [{ ...s, x: d.width / 2, y: d.depth / 2, stops }]).manifold;
    const v = m.volume();
    m.delete();
    return v;
  };
  const both = vol(true), one = vol({ mount: false, front: true }), none = vol(false);
  assert.ok(both > one && one > none, `${both} > ${one} > ${none}`);
});

test('vista previa: cámaras y objetivos dentro de la caja', async () => {
  const { presetGhosts, customDimensions, DEFAULT_CUSTOM: D } = await import('../src/core/custom.js');
  const { defaultCamera, defaultLens } = await import('../src/core/photo.js');
  const opts = { ...D, cellsX: 4, cellsY: 3, heightUnits: 8, clearance: 1 };
  const d = customDimensions(opts);
  const cam = { id: 'c', ...defaultCamera('mirrorless'), acc: [], ld: 0, ll: 0, gd: 0, ph: 0, x: 60, y: 60, rot: 0, depth: 30 };
  const [g] = presetGhosts([cam], opts);
  const body = g.parts[0];
  // de pie: el cuerpo apoyado en el fondo del hueco, con su ancho, fondo y alto
  assert.equal(body.sx, cam.w);
  assert.equal(body.sy, cam.bd);
  assert.ok(Math.abs(body.z - body.sz / 2 - (d.wallTop - 30)) < 1e-9);
  // tumbada boca arriba: el fondo del cuerpo pasa a ser su alto
  const [lying] = presetGhosts([{ ...cam, orient: 'horizontal', depth: 20 }], opts);
  assert.equal(lying.parts[0].sz, cam.bd);
  assert.equal(lying.parts[0].sy, cam.h);
  assert.ok(Math.abs(lying.parts[0].z - cam.bd / 2 - (d.wallTop - 20)) < 1e-9);
  // objetivo de pie: un cilindro por tramo, uno encima de otro
  const lens = { id: 'l', ...defaultLens('zoom'), x: 120, y: 60, rot: 0, depth: 40 };
  const [lg] = presetGhosts([lens], opts);
  assert.equal(lg.parts.length, 3);
  assert.ok(lg.parts.every((p) => p.kind === 'cyl' && p.axis === 'z'));
  assert.ok(Math.abs(lg.parts[0].z - lg.parts[0].len / 2 - (d.wallTop - 40)) < 1e-9);
  // tumbado en su cuna: el eje a un radio del fondo
  const [lh] = presetGhosts([{ ...lens, orient: 'horizontal', depth: 50 }], opts);
  assert.ok(lh.parts.every((p) => p.axis === 'x'));
  assert.ok(Math.abs(lh.parts[0].z - (d.wallTop - 50 + 43)) < 1e-9); // radio mayor 43 mm
});
