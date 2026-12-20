import { test } from 'node:test';
import assert from 'node:assert/strict';
import { largestFreeRect } from '../src/core/freespace.js';
import { customDimensions, validateShapes, shapeBounds, DEFAULT_CUSTOM } from '../src/core/custom.js';

const opts = { ...DEFAULT_CUSTOM, cellsX: 3, cellsY: 2, clearance: 0.5 };

test('caja vacía: el hueco ocupa toda la zona útil menos la holgura', () => {
  const d = customDimensions(opts);
  const r = largestFreeRect([], opts, { wall: 2 });
  assert.ok(Math.abs(r.w - (d.inner.x1 - d.inner.x0 - 1)) < 0.6);
  assert.ok(Math.abs(r.h - (d.inner.y1 - d.inner.y0 - 1)) < 0.6);
  assert.deepEqual(validateShapes([{ id: 'n', type: 'rect', ...r, r: 1, depth: 5 }], opts), []);
});

test('deja la pared pedida con los huecos que ya hay y no los pisa', () => {
  const d = customDimensions(opts);
  // un hueco ocupando la mitad izquierda
  const left = { id: 'a', type: 'rect', x: d.inner.x0 + 25, y: (d.inner.y0 + d.inner.y1) / 2, w: 48, h: d.inner.y1 - d.inner.y0 - 2, r: 0, rot: 0, depth: 5 };
  const r = largestFreeRect([left], opts, { wall: 3 });
  const a = shapeBounds(left);
  const nb = { x0: r.x - r.w / 2, x1: r.x + r.w / 2 };
  // pared entre contornos (con su holgura) de al menos 3 mm
  assert.ok(nb.x0 - 0.5 - (a.x1 + 0.5) >= 3 - 1e-6, `pared ${nb.x0 - a.x1 - 1}`);
  assert.ok(nb.x0 - 0.5 - (a.x1 + 0.5) < 3.8);
  assert.deepEqual(validateShapes([left, { id: 'n', type: 'rect', ...r, r: 1, depth: 5 }], opts), []);
});

test('junto a un círculo aprovecha las esquinas, y sin sitio devuelve null', () => {
  const d = customDimensions(opts);
  const W = d.inner.x1 - d.inner.x0, H = d.inner.y1 - d.inner.y0;
  const full = { id: 'f', type: 'rect', x: d.inner.x0 + W / 2, y: d.inner.y0 + H / 2, w: W - 1, h: H - 1, r: 0, rot: 0, depth: 5 };
  assert.equal(largestFreeRect([full], opts, { wall: 2 }), null);
  const circle = { id: 'c', type: 'circle', x: d.inner.x0 + 20, y: d.inner.y0 + H / 2, d: 30, rot: 0, depth: 5 };
  const r = largestFreeRect([circle], opts, { wall: 2 });
  assert.ok(r.w > W - 45 && r.h > H - 2);
});
