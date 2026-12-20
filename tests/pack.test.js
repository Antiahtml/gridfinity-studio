import { test } from 'node:test';
import assert from 'node:assert/strict';
import { packShapes } from '../src/core/pack.js';
import { shapeBounds, validateShapes, DEFAULT_CUSTOM } from '../src/core/custom.js';
import { defaultHdd } from '../src/core/hdd.js';
import { HDD_CATALOG } from '../src/core/hdd-catalog.js';

const overlaps = (a, b, gap) => a.x0 < b.x1 + gap - 1e-6 && b.x0 < a.x1 + gap - 1e-6 && a.y0 < b.y1 + gap - 1e-6 && b.y0 < a.y1 + gap - 1e-6;

test('ocupar lo mínimo: tres discos de canto caben en 3 × 2 con 3 mm de pared', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 6, cellsY: 4, clearance: 1 };
  const disk = defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b'));
  // desordenados y lejos unos de otros, en una caja enorme
  const shapes = [[30, 30, 0], [200, 40, 90], [120, 140, 0]].map(([x, y, rot], i) => ({ id: `d${i}`, ...disk, orient: 'edge', x, y, rot, depth: 20 }));
  const res = packShapes(shapes, opts, { wall: 3 });
  assert.ok(res);
  assert.deepEqual([res.cellsX, res.cellsY], [3, 2]);
  const o2 = { ...opts, cellsX: res.cellsX, cellsY: res.cellsY };
  assert.deepEqual(validateShapes(res.shapes, o2), []); // nada se sale
  const bs = res.shapes.map(shapeBounds);
  // entre dos discos quedan al menos 3 mm de pared más la holgura de los dos
  for (let i = 0; i < bs.length; i++) for (let j = i + 1; j < bs.length; j++) assert.ok(!overlaps(bs[i], bs[j], 2 + 3), `${i}-${j}`);
});

test('ocupar lo mínimo: el dedo pegado a un hueco se mueve con él', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 4, cellsY: 4, clearance: 0.5 };
  const shapes = [
    { id: 'r', type: 'rect', x: 100, y: 100, w: 30, h: 20, r: 1, rot: 0, depth: 10 },
    { id: 'f', type: 'finger', x: 100, y: 90, d: 14, rot: 0, depth: 10 },
  ];
  const res = packShapes(shapes, opts, { wall: 3 });
  assert.deepEqual([res.cellsX, res.cellsY], [1, 1]);
  const [r, f] = res.shapes;
  // misma posición relativa (o girada 90° alrededor del rectángulo)
  const d = Math.hypot(f.x - r.x, f.y - r.y);
  assert.ok(Math.abs(d - 10) < 0.02);
});

test('ocupar lo mínimo: si no cabe en 12 × 12, no hace nada', () => {
  const big = Array.from({ length: 60 }, (_, i) => ({ id: `b${i}`, type: 'rect', x: 0, y: 0, w: 100, h: 100, r: 0, rot: 0, depth: 5 }));
  assert.equal(packShapes(big, DEFAULT_CUSTOM), null);
});

test('ocupar lo mínimo: a igualdad de celdas, conserva la forma de la caja', () => {
  const shapes = [{ id: 'r', type: 'rect', x: 40, y: 40, w: 60, h: 30, r: 0, rot: 0, depth: 5 }];
  // cabe en 2 × 1 y en 1 × 2: si la caja ya es 1 × 2, se queda así
  const res = packShapes(shapes, { ...DEFAULT_CUSTOM, cellsX: 1, cellsY: 2 });
  assert.deepEqual([res.cellsX, res.cellsY], [1, 2]);
});

test('ocupar lo mínimo: sin girar, ninguno cambia de giro', () => {
  const opts = { ...DEFAULT_CUSTOM, cellsX: 6, cellsY: 6, clearance: 1 };
  const disk = defaultHdd(HDD_CATALOG.find((x) => x.id === 'HDD-008b'));
  const shapes = [[30, 30, 0], [200, 40, 90], [120, 140, 0]].map(([x, y, rot], i) => ({ id: `d${i}`, ...disk, orient: 'edge', x, y, rot, depth: 20 }));
  const free = packShapes(shapes, opts, { wall: 3, rotate: true });
  const fixed = packShapes(shapes, opts, { wall: 3, rotate: false });
  assert.deepEqual(fixed.shapes.map((s) => s.rot), [0, 90, 0]);
  // girando, cabe en menos celdas que sin girar (uno va cruzado)
  assert.ok(free.cellsX * free.cellsY < fixed.cellsX * fixed.cellsY);
});
