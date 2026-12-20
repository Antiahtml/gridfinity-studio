import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { defaultCamera, mountHeight, photoParts, photoDeepParts, newAccessory, cameraAccessories } from '../src/core/photo.js';
import { buildCustomBin, presetGhosts, sanitizeDesign, designFile, customDimensions, shapeBounds, DEFAULT_CUSTOM } from '../src/core/custom.js';

const wasm = await Module();
wasm.setup();

const cam = (extra = {}) => ({ id: 'c', ...defaultCamera('mirrorless'), acc: [], gd: 0, gw: 0, ph: 0, pw: 0, ld: 60, ll: 40, x: 80, y: 60, rot: 0, depth: 20, ...extra });

test('altura de la montura: por defecto en el centro del cuerpo, y se puede cambiar', () => {
  const s = cam();
  assert.equal(mountHeight(s), s.h / 2);
  assert.equal(mountHeight({ ...s, my: 25 }), 25);
  assert.equal(mountHeight({ ...s, my: 999 }), s.h); // nunca por encima de la cámara
  // tumbada, el objetivo (que mira arriba) se dibuja a esa altura
  const lens = photoParts({ ...s, orient: 'horizontal', my: 25 }).find((p) => p.kind === 'circle');
  assert.equal(lens.cy, -s.h / 2 + 25);
  // y en 3D, de pie, el objetivo va a esa altura sobre el fondo del hueco
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 3, heightUnits: 8 };
  const [g] = presetGhosts([{ ...s, my: 25 }], opts);
  const cyl = g.parts.find((p) => p.kind === 'cyl' && p.axis === 'y');
  assert.ok(Math.abs(cyl.z - (customDimensions(opts).wallTop - 20 + 25)) < 1e-9);
  // se guarda; si no se indicó, no aparece
  const [a] = sanitizeDesign(designFile({ name: 'x', opts, shapes: [{ ...s, my: 25 }], mode: 'photo' })).shapes;
  assert.equal(a.my, 25);
  const [b] = sanitizeDesign(designFile({ name: 'x', opts, shapes: [s], mode: 'photo' })).shapes;
  assert.equal(b.my, undefined);
});

test('rueda trasera: de pie sobresale por detrás; tumbada, hueco más hondo debajo', () => {
  const wheel = { ...newAccessory('wheel', cam()), z: 10, w: 18, h: 6 };
  const s = cam({ acc: [wheel] });
  const [a] = cameraAccessories(s);
  assert.equal(a.t, 'wheel');
  // de pie: la huella crece 6 mm por detrás (la trasera está en +y)
  const plain = shapeBounds(cam());
  const withWheel = shapeBounds(s);
  assert.ok(Math.abs(withWheel.y1 - plain.y1 - 6) < 1e-6);
  // tumbada: un hueco redondo 6 mm más hondo bajo la rueda
  const lying = { ...s, orient: 'horizontal' };
  const [deep] = photoDeepParts(lying);
  assert.equal(deep.extra, 6);
  assert.equal(deep.d, 18);
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 3, heightUnits: 8, clearance: 1 };
  const { manifold: without } = buildCustomBin(wasm, opts, [{ ...lying, acc: [] }]);
  const { manifold: withDeep } = buildCustomBin(wasm, opts, [lying]);
  const extra = without.volume() - withDeep.volume();
  // un cilindro de Ø 20 (18 + holgura) × 6 mm ≈ 1885 mm³
  assert.ok(extra > 1500 && extra < 2300, `vaciado extra ${extra}`);
  without.delete();
  withDeep.delete();
  // en 3D, la rueda queda por debajo del fondo del hueco
  const [g] = presetGhosts([lying], opts);
  const w3 = g.parts.find((p) => p.kind === 'cyl' && p.axis === 'z' && p.d === 18);
  assert.ok(w3.z < customDimensions(opts).wallTop - 20);
});

test('posición del objetivo por las distancias de su borde a los lados (pie de rey)', async () => {
  const { lensGaps, setLensGap } = await import('../src/core/photo.js');
  const s = cam({ w: 120, h: 75, ld: 50, mx: 0 });
  // centrado: 35 a cada lado; a media altura: 12,5 arriba y abajo
  assert.deepEqual(lensGaps(s), { gl: 35, gr: 35, gb: 12.5, gt: 12.5 });
  setLensGap(s, 'gl', 20);
  assert.equal(s.mx, -15);
  assert.equal(lensGaps(s).gr, 50);
  setLensGap(s, 'gb', 5);
  assert.equal(s.my, 30);
  assert.equal(lensGaps(s).gt, 20);
  setLensGap(s, 'gr', 10);
  assert.equal(lensGaps(s).gl, 60);
  setLensGap(s, 'gt', 0);
  assert.equal(lensGaps(s).gb, 25);
});

test('cuerpo abombado: las medidas siguen siendo las máximas y el hueco se ciñe a la curva', async () => {
  const { bulgedOutline, bodyBulges } = await import('../src/core/photo.js');
  // un contorno abombado no pasa de w × d y toca el máximo en el centro de cada cara
  const pts = bulgedOutline(120, 40, 3, { f: 6, b: 4, l: 10, r: 10 });
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  assert.ok(Math.abs(Math.min(...ys) + 20) < 1e-6 && Math.abs(Math.max(...ys) - 20) < 1e-6);
  assert.ok(Math.abs(Math.min(...xs) + 60) < 0.01 && Math.abs(Math.max(...xs) - 60) < 0.01);
  // en la esquina, la cara delantera ha entrado
  const nearCorner = pts.filter((p) => p[0] > 50 && p[1] < 0);
  assert.ok(Math.min(...nearCorner.map((p) => p[1])) > -20 + 2);
  // límites: no más del 45 % de la medida
  assert.equal(bodyBulges({ w: 100, h: 60, bd: 20, cf: 50 }).f, 9);

  const base = cam({ ld: 0, ll: 0, w: 120, bd: 40, r: 3 });
  const round = { ...base, cf: 6, cb: 4, cl: 10, cr: 10 };
  const b0 = shapeBounds(base), b1 = shapeBounds(round);
  assert.ok(Math.abs((b1.x1 - b1.x0) - (b0.x1 - b0.x0)) < 0.05 && Math.abs((b1.y1 - b1.y0) - (b0.y1 - b0.y0)) < 0.05);
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 2, heightUnits: 8, clearance: 1 };
  const { manifold: flat } = buildCustomBin(wasm, opts, [base]);
  const { manifold: bulged } = buildCustomBin(wasm, opts, [round]);
  assert.ok(bulged.volume() > flat.volume() + 500, 'el hueco abombado quita menos plástico');
  flat.delete();
  bulged.delete();
  // se guarda (y si es 0, no aparece)
  const [a] = sanitizeDesign(designFile({ name: 'x', opts, shapes: [round], mode: 'photo' })).shapes;
  assert.deepEqual([a.cf, a.cb, a.cl, a.cr, a.ct], [6, 4, 10, 10, undefined]);
  // en 3D va el cuerpo abombado; tumbada, marcado para girarlo
  const [g] = presetGhosts([round], opts);
  assert.deepEqual(g.parts[0].bulge, { f: 6, b: 4, l: 10, r: 10, t: 0 });
  const [gl] = presetGhosts([{ ...round, orient: 'horizontal', ct: 5 }], opts);
  assert.equal(gl.parts[0].lying, true);
});

test('objetivo montado por tramos: huella, 3D y guardado', async () => {
  const { setCameraLens, cameraLensSections, photoSummary } = await import('../src/core/photo.js');
  const s = cam({ ld: 0, ll: 0, mx: 0 });
  setCameraLens(s, [{ d: 62, len: 10 }, { d: 80, len: 70 }, { d: 86, len: 40 }], '24-70');
  assert.equal(s.ld, 86);
  assert.equal(s.ll, 120);
  assert.equal(cameraLensSections(s).length, 3);
  assert.match(photoSummary(s), /«24-70» Ø 86 \(3 tramos\)/);
  // de pie, la huella llega 120 mm por delante y cada tramo tiene su ancho
  const b = shapeBounds(s);
  const b0 = shapeBounds(cam({ ld: 0, ll: 0 }));
  assert.ok(Math.abs((b0.y0 - b.y0) - 120) < 0.05);
  // en 3D, un cilindro por tramo
  const opts = { ...DEFAULT_CUSTOM, cellsX: 5, cellsY: 5, heightUnits: 8 };
  const [g] = presetGhosts([s], opts);
  assert.deepEqual(g.parts.filter((p) => p.kind === 'cyl' && p.axis === 'y').map((p) => p.d), [62, 80, 86]);
  // se guarda, con I y J a juego
  const [a] = sanitizeDesign(designFile({ name: 'x', opts, shapes: [{ ...s, ld: 1, ll: 1 }], mode: 'photo' })).shapes;
  assert.deepEqual(a.lsec, [{ d: 62, len: 10 }, { d: 80, len: 70 }, { d: 86, len: 40 }]);
  assert.equal(a.ld, 86);
  assert.equal(a.ll, 120);
  assert.equal(a.lensName, '24-70');
  // sin tramos, sigue el objetivo sencillo de siempre
  assert.deepEqual(cameraLensSections(cam({ ld: 50, ll: 30 })), [{ d: 50, len: 30 }]);
});

test('forma del cuerpo con medidas de pie de rey (lo que mide en los extremos)', async () => {
  const { bodyCaliper, setBodyCaliper } = await import('../src/core/photo.js');
  const s = cam({ w: 140, h: 100, bd: 50, ph: 0, pw: 0 });
  assert.deepEqual(bodyCaliper(s), { we: 140, ds: 50, he: 100 });
  // 128 de ancho en los extremos: 6 por cada lado
  setBodyCaliper(s, 'we', 128, 'both');
  assert.deepEqual([s.cl, s.cr], [6, 6]);
  setBodyCaliper(s, 'we', 128, 'left');
  assert.deepEqual([s.cl, s.cr], [12, undefined]);
  // 44 de fondo junto a los lados, solo la cara delantera curva
  setBodyCaliper(s, 'ds', 44, 'front');
  assert.deepEqual([s.cf, s.cb], [6, undefined]);
  setBodyCaliper(s, 'ds', 44, 'both');
  assert.deepEqual([s.cf, s.cb], [3, 3]);
  setBodyCaliper(s, 'he', 92);
  assert.equal(s.ct, 8);
  assert.deepEqual(bodyCaliper(s), { we: 128, ds: 44, he: 92 });
  // igual a lo más gordo: cara recta
  setBodyCaliper(s, 'he', 100);
  assert.equal(s.ct, undefined);
});
