import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { computeLayout } from '../src/core/layout.js';
import { groupPieces } from '../src/core/groups.js';
import { buildBaseplatePiece } from '../src/core/baseplate.js';

const wasm = await Module();
wasm.setup();

test('10×10 celdas en cama de 220: las 4 esquinas son la misma pieza girada', () => {
  const l = computeLayout({ mode: 'cells', cellsX: 10, cellsY: 10, bedX: 220, bedY: 220 });
  assert.equal(l.pieces.length, 4);
  const g = groupPieces(l.pieces);
  assert.equal(g.length, 1);
  assert.equal(g[0].count, 4);
});

test('cajón grande: las piezas interiores iguales se agrupan y el total cuadra', () => {
  const l = computeLayout({ drawerWidth: 800, drawerDepth: 600, bedX: 180, bedY: 180 });
  const g = groupPieces(l.pieces);
  assert.ok(g.length < l.pieces.length);
  assert.equal(g.reduce((s, x) => s + x.count, 0), l.pieces.length);
});

test('el relleno a un solo lado rompe la simetría', () => {
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 300, alignX: 'start', alignY: 'start', bedX: 220, bedY: 220 });
  const g = groupPieces(l.pieces);
  const a1 = g.find((x) => x.members.some((p) => p.id === 'A1'));
  assert.equal(a1.count, 1); // solo esa pieza lleva los dos rellenos
});

test('tiras de relleno iguales se agrupan (también entre lados)', () => {
  const l = computeLayout({ mode: 'drawer', drawerWidth: 400, drawerDepth: 300, fillMode: 'separate' });
  const g = groupPieces(l.spacers);
  assert.equal(g.reduce((s, x) => s + x.count, 0), l.spacers.length);
  assert.ok(g.length < l.spacers.length);
});

test('las piezas de un mismo grupo tienen el mismo volumen real', () => {
  const l = computeLayout({ drawerWidth: 800, drawerDepth: 600, bedX: 180, bedY: 180 });
  for (const grp of groupPieces(l.pieces)) {
    const vols = grp.members.slice(0, 3).map((p) => {
      const m = buildBaseplatePiece(wasm, p, { style: 'magnets' });
      const v = m.volume();
      m.delete();
      return v;
    });
    for (const v of vols) assert.ok(Math.abs(v - vols[0]) < 1e-3 * vols[0], `${grp.rep.id}: ${vols}`);
  }
});

test('reparto simétrico: 19 celdas en 5 piezas → 4·4·3·4·4 y esquinas iguales', async () => {
  const { splitAxis } = await import('../src/core/layout.js');
  assert.deepEqual(splitAxis(19, 0.5, 0.5, 174), [4, 4, 3, 4, 4]);
  const l = computeLayout({ drawerWidth: 800, drawerDepth: 600, bedX: 180, bedY: 180 });
  const groups = groupPieces(l.pieces);
  const ids = (id) => groups.find((g) => g.members.some((p) => p.id === id)).members.map((p) => p.id).sort();
  // A1 y D5 son la misma pieza girada 180°; A5 y D1 también (son el reflejo de las otras dos)
  assert.deepEqual(ids('A1'), ['A1', 'D5']);
  assert.deepEqual(ids('A5'), ['A5', 'D1']);
  // las cuatro piezas centrales de la fila del medio, iguales
  assert.ok(ids('B2').length >= 4);
});

test('tiras de relleno de los extremos: iguales aunque estén reflejadas', () => {
  const l = computeLayout({ drawerWidth: 800, drawerDepth: 600, bedX: 180, bedY: 180, fillMode: 'separate' });
  const front = l.spacers.filter((s) => s.side === 'front');
  const ends = groupPieces(l.spacers).find((g) => g.members.includes(front[0]));
  assert.ok(ends.members.includes(front[front.length - 1]));
});
