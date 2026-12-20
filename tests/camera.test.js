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
