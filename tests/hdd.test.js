import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import {
  HDD_CATALOG, HDD_BRANDS, defaultHdd, defaultHddDepth, hddFootprint, hddParts, hddName, searchHdd,
} from '../src/core/hdd.js';
import {
  buildCustomBin, shapeSize, sanitizeDesign, designFile, fitToShapes, placeNewShape, DEFAULT_CUSTOM,
} from '../src/core/custom.js';

const wasm = await Module();
wasm.setup();

test('catálogo: HDD y SSD, ids únicos y medidas ordenadas', () => {
  assert.equal(HDD_CATALOG.filter((e) => e.media === 'hdd').length, 207);
  assert.equal(HDD_CATALOG.filter((e) => e.media === 'ssd').length, 165);
  assert.equal(new Set(HDD_CATALOG.map((e) => e.id)).size, HDD_CATALOG.length);
  assert.ok(HDD_BRANDS.includes('Samsung') && HDD_BRANDS.includes('WD') && !HDD_BRANDS.includes('Western Digital'));
  // todos tienen ficha y foto (imagen o página)
  assert.ok(HDD_CATALOG.every((e) => e.src && (e.img || e.photo)));
  for (const e of HDD_CATALOG) {
    assert.ok(e.l >= e.w && e.w >= e.t && e.t > 0, `${e.id} ${e.l}×${e.w}×${e.t}`);
    assert.ok(['portable', 'desktop'].includes(e.kind));
  }
  // los de grosor «variable» se separan por versión
  assert.equal(HDD_CATALOG.filter((e) => e.id.startsWith('HDD-112')).length, 4);
});

test('buscador: varias palabras, sin tildes, por tipo y marca', () => {
  const r = searchHdd('my passport 6 tb');
  assert.ok(r.length >= 2 && r.every((e) => e.brand === 'WD'));
  // los de 2 TB salen antes que los de otras capacidades
  assert.match(searchHdd('my passport 2 tb')[0].cap, /(^|\D)2(\D|$)/);
  assert.ok(searchHdd('', { kind: 'desktop' }).every((e) => e.kind === 'desktop'));
  const t7 = searchHdd('samsung t7', { media: 'ssd' });
  assert.ok(t7.length >= 1 && t7.every((e) => e.media === 'ssd'));
  assert.ok(searchHdd('', { media: 'hdd' }).every((e) => e.media === 'hdd'));
  assert.ok(searchHdd('canvio', { brand: 'Toshiba' }).length > 5);
  assert.equal(searchHdd('portatil', { brand: 'Seagate' }).length, searchHdd('portátil', { brand: 'Seagate' }).length);
});

test('huella según cómo se guarda', () => {
  const e = HDD_CATALOG.find((x) => x.id === 'HDD-008b'); // My Passport 2 TB: 107,2 × 75 × 13,5
  const s = defaultHdd(e);
  assert.equal(s.orient, 'edge');
  assert.deepEqual(hddFootprint(s), { x: 107.2, y: 13.5, z: 75 });
  assert.deepEqual(hddFootprint({ ...s, orient: 'flat' }), { x: 107.2, y: 75, z: 13.5 });
  assert.deepEqual(hddFootprint({ ...s, orient: 'upright' }), { x: 75, y: 13.5, z: 107.2 });
  // de canto sobresale para cogerlo; tumbado queda entero dentro
  assert.ok(defaultHddDepth(s) < 75);
  assert.equal(defaultHddDepth({ ...s, orient: 'flat' }), 13.5);
  // tumbado lleva dos huecos para el dedo en los lados largos
  assert.equal(hddParts({ ...s, orient: 'flat' }).length, 3);
  assert.equal(hddParts({ ...s, orient: 'flat', grip: false }).length, 1);
  assert.equal(hddParts(s).length, 1);
  const size = shapeSize({ ...s, x: 0, y: 0, rot: 0 });
  assert.ok(Math.abs(size.w - 107.2) < 0.01 && Math.abs(size.h - 13.5) < 0.01);
  assert.match(hddName(e), /^WD My Passport 2 TB$/);
  // una lista de capacidades no entra en el nombre
  assert.equal(hddName({ brand: 'Samsung', model: 'Portable SSD T7 (MU-PC)', cap: '500 GB; 1, 2, 4 TB (según revisión)' }), 'Samsung Portable SSD T7');
});

test('se guarda y se vuelve a abrir en el archivo de diseño (también un SSD)', () => {
  const ssd = defaultHdd(HDD_CATALOG.find((e) => e.media === 'ssd'));
  assert.equal(ssd.media, 'ssd');
  const back2 = sanitizeDesign({ kind: 'gridfinity-studio/custom-bin', shapes: [{ id: 'x', ...ssd, x: 0, y: 0, depth: 10 }] });
  assert.equal(back2.shapes[0].media, 'ssd');
  assert.equal(back2.shapes[0].cat, ssd.cat);
  const s = { id: 'd1', ...defaultHdd(HDD_CATALOG[10]), x: 50, y: 30, rot: 0, depth: 30 };
  const back = sanitizeDesign(JSON.parse(JSON.stringify(designFile({ name: 'Discos', opts: DEFAULT_CUSTOM, shapes: [s], mode: 'hdd' }))));
  assert.equal(back.mode, 'hdd');
  const b = back.shapes[0];
  for (const k of ['type', 'media', 'kind', 'orient', 'l', 'w', 't', 'r', 'grip', 'cat', 'depth']) assert.equal(b[k], s[k], k);
});

test('varios discos de canto: se colocan en fila y la caja los vacía', () => {
  const opts = { ...DEFAULT_CUSTOM, clearance: 1 };
  const one = { ...defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b')), rot: 0 };
  one.depth = defaultHddDepth(one);
  const shapes = [];
  for (let i = 0; i < 4; i++) shapes.push({ ...one, id: `d${i}`, ...placeNewShape(shapes, one, opts) });
  const fit = fitToShapes(shapes, opts);
  // 4 discos de 13,5 mm con holgura y pared entre ellos caben en 3 × 2 celdas
  assert.ok(fit.cellsX * fit.cellsY <= 6, `${fit.cellsX}×${fit.cellsY}`);
  const o = { ...opts, cellsX: fit.cellsX, cellsY: fit.cellsY, heightUnits: fit.heightUnits };
  const moved = shapes.map((s) => ({ ...s, x: s.x + fit.dx, y: s.y + fit.dy }));
  const { manifold: empty } = buildCustomBin(wasm, o, []);
  const { manifold, warnings } = buildCustomBin(wasm, o, moved);
  assert.deepEqual(warnings, []);
  assert.ok(manifold.volume() < empty.volume() - 4 * 100 * 13 * 30);
  assert.equal(manifold.genus(), 0);
  empty.delete();
  manifold.delete();
});

test('vista previa: cada disco se apoya en el fondo de su hueco', async () => {
  const { presetGhosts, customDimensions } = await import('../src/core/custom.js');
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 7 };
  const s = { id: 'd1', ...defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b')), x: 80, y: 40, rot: 0, depth: 37.5 };
  const [g, ...rest] = presetGhosts([s, { id: 'f', type: 'finger', x: 0, y: 0, d: 18, depth: 10 }], opts);
  assert.equal(rest.length, 0); // el dedo no se dibuja
  const d = customDimensions(opts);
  const [b] = g.parts;
  assert.equal(b.sz, 75); // de canto: el ancho del disco es su alto
  assert.equal(b.sx, 107.2);
  assert.equal(b.sy, 13.5);
  assert.ok(Math.abs(b.z - b.sz / 2 - (d.wallTop - 37.5)) < 1e-9); // apoyado en el fondo
  assert.ok(Math.abs(g.cx - 80.25) < 1e-9);
  assert.ok(b.r <= 13.5 / 2);
  // si el hueco pide más de lo que cabe, el disco baja solo hasta el fondo posible
  const [deep] = presetGhosts([{ ...s, depth: 500 }], opts);
  assert.ok(Math.abs(deep.parts[0].z - 37.5 - (d.wallTop - d.maxDepth)) < 1e-9);
});

test('profundidad automática: se adapta a la caja y deja el disco asomar', async () => {
  const { hddAutoDepth, hddGrab, hddIsAuto, sanitizeHdd } = await import('../src/core/hdd.js');
  const s = { ...defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b')), orient: 'edge' }; // 75 mm de alto
  assert.ok(hddIsAuto(s));
  assert.equal(hddGrab(s), 22.5);
  assert.equal(hddAutoDepth(s, 36.1), 36.1); // caja baja: todo el hondo que haya
  assert.equal(hddAutoDepth(s, 127.1), 52.5); // caja alta: asoma 22,5 mm para cogerlo
  assert.equal(hddAutoDepth({ ...s, orient: 'flat' }, 127.1), s.t); // tumbado: entero dentro
  assert.equal(hddIsAuto({ ...s, autoDepth: false }), false);
  assert.equal(sanitizeHdd({ ...s, autoDepth: false }, (v) => Number(v)).autoDepth, false);
});

test('medidas en 3D: hueco con holgura, hondo y lo que sobresale', async () => {
  const { holeMeasures } = await import('../src/core/custom.js');
  const opts = { ...DEFAULT_CUSTOM, cellsX: 3, cellsY: 2, heightUnits: 7, clearance: 1 };
  const s = { id: 'd1', ...defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b')), orient: 'edge', x: 60, y: 40, rot: 0, depth: 43.1 };
  const [m, r, c] = holeMeasures([s, { id: 'r', type: 'rect', w: 20, h: 10, rot: 90, x: 10, y: 10, depth: 5 }, { id: 'c', type: 'circle', d: 12, x: 30, y: 10, depth: 5 }], opts);
  assert.equal(m.w, 109.2); // 107,2 + 2 × 1
  assert.equal(m.h, 15.5);  // 13,5 + 2 × 1
  assert.equal(m.depth, 43.1);
  assert.equal(m.out, 32); // 75 − 43,05 (el máximo de la caja)
  assert.deepEqual([r.w, r.h, r.out], [12, 22, null]); // girado 90°
  assert.ok(c.round);
  assert.equal(c.w, 14);
});
