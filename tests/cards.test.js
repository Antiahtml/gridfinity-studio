import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { CARD_TYPES, defaultCards, cardParts, cardAutoDepth, cardGhostParts, sanitizeCards } from '../src/core/cards.js';
import { buildCustomBin, customDimensions, shapeBounds, holeMeasures, presetGhosts, sanitizeDesign, designFile, validateShapes, DEFAULT_CUSTOM } from '../src/core/custom.js';

const wasm = await Module();
wasm.setup();

test('tarjetas: medidas estándar', () => {
  assert.deepEqual([CARD_TYPES.sd.l, CARD_TYPES.sd.w, CARD_TYPES.sd.t], [32, 24, 2.1]);
  assert.deepEqual([CARD_TYPES.microsd.l, CARD_TYPES.microsd.w, CARD_TYPES.microsd.t], [15, 11, 1]);
});

test('tarjetas de pie: una ranura por tarjeta, justas y separadas por la pared', () => {
  const s = { ...defaultCards('sd'), n: 6, gap: 2 };
  const parts = cardParts(s);
  assert.equal(parts.length, 6);
  const p = parts[0];
  assert.ok(Math.abs(p.x1 - p.x0 - 25.2) < 1e-9); // 24 + 2 × 0,6
  assert.ok(Math.abs(p.y1 - p.y0 - 3.3) < 1e-9); // 2,1 + 2 × 0,6
  // la holgura se puede cambiar
  const tight = cardParts({ ...s, fit: 0.4 })[0];
  assert.ok(Math.abs(tight.y1 - tight.y0 - 2.9) < 1e-9);
  assert.ok(Math.abs(parts[1].y0 - p.y1 - 2) < 1e-9); // pared de 2 mm
  // asoman lo justo para cogerlas: 32 − 12,8 → 19 mm de hondo
  assert.equal(cardAutoDepth(s), 19);
  assert.equal(cardAutoDepth(s, 10), 10); // nunca más de lo que permite la caja
  assert.equal(cardAutoDepth({ ...s, kind: 'microsd' }), 9);
});

test('tarjetas tumbadas: hueco con muesca para el dedo y poco hondo', () => {
  const s = { ...defaultCards('microsd'), orient: 'flat', n: 3 };
  const parts = cardParts(s);
  assert.equal(parts.filter((p) => p.kind === 'rect').length, 3);
  assert.equal(parts.filter((p) => p.kind === 'circle').length, 3);
  assert.equal(cardAutoDepth(s), 2);
  const g = cardGhostParts(s);
  assert.equal(g[0].sz, 1);
});

test('tarjetas en la caja: sin la holgura general, medidas y vista 3D', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 1, cellsY: 1, heightUnits: 5, clearance: 1 };
  const d = customDimensions(opts);
  const s = { id: 'c', ...defaultCards('sd'), n: 6, x: d.width / 2, y: d.depth / 2, rot: 0, depth: 19 };
  assert.deepEqual(validateShapes([s], opts), []);
  const [m] = holeMeasures([s], opts);
  assert.deepEqual([m.n, m.w, m.h], [6, 25.2, 3.3]);
  const [g] = presetGhosts([s], opts);
  assert.equal(g.parts.length, 6);
  assert.ok(Math.abs(g.parts[0].z - 16 - (d.wallTop - 19)) < 1e-9);
  const b = shapeBounds(s);
  assert.ok(b.y1 - b.y0 < 30);
  const { manifold: empty } = buildCustomBin(wasm, opts, []);
  const { manifold: cut } = buildCustomBin(wasm, opts, [s]);
  // seis ranuras de 25,2 × 3,3 × 19 mm (y un poco más por la boca del labio)
  const removed = empty.volume() - cut.volume();
  assert.ok(removed > 6 * 25.2 * 3.3 * 19 * 0.95, `vaciado ${removed}`);
  empty.delete();
  cut.delete();
  // se guardan y se leen
  const [back] = sanitizeDesign(designFile({ name: 'x', opts, shapes: [{ ...s, n: 99, kind: 'otra' }], mode: 'photo' })).shapes;
  assert.equal(back.n, 40);
  assert.equal(back.kind, 'sd');
  assert.equal(back.fit, 0.6);
  assert.equal(sanitizeCards({ orient: 'flat' }, (v, a, b) => (Number.isFinite(Number(v)) ? Math.min(b, Math.max(a, Number(v))) : null)).orient, 'flat');
});
