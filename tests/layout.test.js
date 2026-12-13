import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computeLayout, splitAxis } from '../src/core/layout.js';

test('cajón 400×300 con holgura 0.5: 9×7 celdas y relleno centrado', () => {
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 300, clearance: 0.5 });
  assert.equal(l.cellsX, 9);
  assert.equal(l.cellsY, 7);
  assert.equal(l.padding.left, 10.5); // (399 - 378) / 2
  assert.equal(l.padding.front, 2.5); // (299 - 294) / 2
  assert.equal(l.outer.width, 399);
});

test('las piezas caben en la cama y cubren todas las celdas', () => {
  const l = computeLayout({ drawerWidth: 600, drawerDepth: 450, bedX: 220, bedY: 220, bedMargin: 6 });
  const lim = 214;
  for (const p of l.pieces) {
    const [w, d] = p.rotateOnBed ? [p.depth, p.width] : [p.width, p.depth];
    assert.ok(w <= 220 - 6 + 1e-6 && d <= lim + 1e-6, `${p.id} ${p.width}×${p.depth}`);
  }
  const cells = l.pieces.reduce((s, p) => s + p.cellsX * p.cellsY, 0);
  assert.equal(cells, l.cellsX * l.cellsY);
  const w = l.pieces.filter((p) => p.row === 0).reduce((s, p) => s + p.width, 0);
  assert.ok(Math.abs(w - l.outer.width) < 1e-6);
});

test('splitAxis reparte de forma equilibrada', () => {
  const a = splitAxis(9, 10.5, 10.5, 250);
  assert.equal(a.length, 2);
  assert.equal(a[0] + a[1], 9);
  const c = splitAxis(10, 0, 0, 220); // 5 celdas máx por pieza
  assert.deepEqual(c, [5, 5]);
  assert.equal(splitAxis(3, 0, 0, 40), null);
});

test('esquinas redondeadas solo en el exterior del conjunto', () => {
  const l = computeLayout({ mode: 'cells', cellsX: 10, cellsY: 2, bedX: 220, bedY: 220 });
  assert.equal(l.pieces.length, 2);
  const [a, b] = l.pieces;
  assert.deepEqual(a.corners, { frontLeft: true, frontRight: false, backRight: false, backLeft: true });
  assert.deepEqual(b.corners, { frontLeft: false, frontRight: true, backRight: true, backLeft: false });
});

test('cajón demasiado pequeño da error', () => {
  assert.ok(computeLayout({ drawerWidth: 40, drawerDepth: 100 }).error);
});

test('sin relleno, las piezas solo ocupan las celdas pero se conserva la posición en el cajón', () => {
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 300, fillPadding: false });
  assert.equal(l.filled, false);
  assert.equal(l.padding.left, 10.5);
  const w = l.pieces.filter((p) => p.row === 0).reduce((s, p) => s + p.width, 0);
  assert.equal(w, 9 * 42);
  assert.equal(l.warnings.length, 0);
});

test('relleno aparte acumulado al fondo: la rejilla son solo celdas y el relleno va en tiras', () => {
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 330, alignX: 'start', alignY: 'end', fillMode: 'separate' });
  assert.equal(l.fillMode, 'separate');
  // la rejilla no lleva relleno
  for (const p of l.pieces) {
    assert.equal(p.width, p.cellsX * 42);
    assert.equal(p.depth, p.cellsY * 42);
  }
  const back = l.spacers.filter((s) => s.side === 'back');
  const left = l.spacers.filter((s) => s.side === 'left');
  assert.equal(l.spacers.filter((s) => s.side === 'front' || s.side === 'right').length, 0);
  // la tira trasera cubre todo el ancho (399 mm), partida porque no cabe en 250 mm
  assert.equal(back.length, 2);
  assert.ok(Math.abs(back.reduce((s, b) => s + b.width, 0) - 399) < 1e-6);
  assert.equal(back[0].depth, 35);
  // la lateral llega hasta la tira trasera, sin solaparse
  assert.ok(Math.abs(left.reduce((s, b) => s + b.depth, 0) - 294) < 1e-6);
  // todas caben en la cama (en alguna orientación)
  for (const s of l.spacers) {
    const [w, d] = s.rotateOnBed ? [s.depth, s.width] : [s.width, s.depth];
    assert.ok(w <= 250 && d <= 250, `${s.id} ${s.width}×${s.depth}`);
  }
  // el área total de rejilla + relleno es exactamente el interior útil del cajón
  const area = [...l.pieces, ...l.spacers].reduce((s, p) => s + p.width * p.depth, 0);
  assert.ok(Math.abs(area - 399 * 329) < 1e-3);
});

test('relleno aparte demasiado fino: se omite y avisa', () => {
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 300, alignY: 'center', fillMode: 'separate' });
  // a lo largo sobran 5 mm → 2,5 mm por lado: se genera; a lo ancho 21 mm → 10,5 por lado
  assert.equal(l.spacers.filter((s) => s.side === 'front').length, 2); // 399 mm → dos tramos
  const thin = computeLayout({ drawerWidth: 400, drawerDepth: 296, alignY: 'center', fillMode: 'separate' });
  assert.equal(thin.spacers.filter((s) => s.side === 'front' || s.side === 'back').length, 0);
  assert.ok(thin.warnings.some((w) => w.includes('demasiado fino')));
});
