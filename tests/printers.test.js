import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRINTERS, findPrinter, migratePrinterId, DEFAULT_PRINTER } from '../src/core/printers.js';

test('ids únicos y medidas válidas', () => {
  const ids = PRINTERS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const p of PRINTERS) assert.ok(p.x >= 100 && p.y >= 100, p.id);
  assert.ok(findPrinter(DEFAULT_PRINTER));
});

test('incluye toda la gama actual de Bambu Lab', () => {
  for (const m of ['A1 mini', 'A1', 'A2L', 'P1P', 'P1S', 'P2S', 'P3C', 'X1 Carbon', 'X1E', 'X2D', 'H2S', 'H2D', 'H2D Pro', 'H2C', 'H3C']) {
    assert.ok(PRINTERS.some((p) => p.name === `Bambu Lab ${m}`), m);
  }
});

test('migra la impresora guardada por versiones anteriores', () => {
  assert.equal(migratePrinterId('256x256', 256, 256), 'bambu-a1');
  assert.equal(migratePrinterId('180x180', 180, 180), 'bambu-a1-mini');
  assert.equal(migratePrinterId('custom', 300, 300), 'custom');
  assert.equal(migratePrinterId('bambu-h2d', 325, 320), 'bambu-h2d');
  assert.equal(migratePrinterId(undefined, 256, 256), DEFAULT_PRINTER);
});
