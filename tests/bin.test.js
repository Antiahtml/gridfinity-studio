import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { buildBin, binDimensions } from '../src/core/bin.js';
import { computeLayout } from '../src/core/layout.js';
import { buildBaseplatePiece } from '../src/core/baseplate.js';

const wasm = await Module();
wasm.setup();
const vol = (m) => { const v = m.volume(); return v; };

test('medidas exteriores: 41.5 mm por celda y 7 mm por unidad + labio', () => {
  const m = buildBin(wasm, { cellsX: 2, cellsY: 1, heightUnits: 3 });
  assert.equal(m.status(), 'NoError');
  const bb = m.boundingBox();
  assert.ok(Math.abs(bb.max[0] - bb.min[0] - 83.5) < 1e-3);
  assert.ok(Math.abs(bb.max[1] - bb.min[1] - 41.5) < 1e-3);
  assert.ok(Math.abs(bb.max[2] - (21 + 4.4)) < 1e-3);
  assert.ok(Math.abs(bb.min[2]) < 1e-6);
  m.delete();
});

test('el pie deja 0.25 mm de holgura en la rejilla (sección a 1.5 mm)', () => {
  const m = buildBin(wasm, { cellsX: 1, cellsY: 1, heightUnits: 2, quality: 32 });
  // a 1.5 mm el pie mide 41.5 - 2·2.15 = 37.2 mm; el hueco de la rejilla, 37.7
  const bounds = m.slice(1.5).bounds();
  assert.ok(Math.abs(bounds.max[0] - bounds.min[0] - 37.2) < 1e-3);
  m.delete();
});

test('apoyada en la rejilla, la caja no choca con ella', () => {
  const l = computeLayout({ mode: 'cells', cellsX: 2, cellsY: 2 });
  for (const style of ['frame', 'magnets']) {
    const plate = buildBaseplatePiece(wasm, l.pieces[0], { style });
    const floor = style === 'frame' ? 0 : 3;
    const bin = buildBin(wasm, { cellsX: 2, cellsY: 1, heightUnits: 2 });
    // la caja se apoya plana sobre el suelo de la rejilla (o el fondo del cajón en "marco")
    const placed = bin.translate(0, 0, floor);
    const hit = plate.intersect(placed);
    assert.ok(vol(hit) < 0.01, `${style}: interferencia de ${vol(hit)} mm³`);
    // y los chaflanes quedan casi en contacto: si la hundimos 0.3 mm, choca
    const sunk = plate.intersect(bin.translate(0, 0, floor - 0.3));
    assert.ok(vol(sunk) > 0.5);
    [plate, bin, placed, hit, sunk].forEach((x) => x.delete());
  }
});

test('dos cajas apiladas encajan sin interferir', () => {
  const a = buildBin(wasm, { cellsX: 2, cellsY: 2, heightUnits: 3 });
  const b = buildBin(wasm, { cellsX: 1, cellsY: 1, heightUnits: 2 });
  const H = binDimensions({ heightUnits: 3 }).wallTop;
  // la de arriba se apoya en el chaflán del labio, con el fondo 0.35 mm por debajo del borde
  const hit = a.intersect(b.translate(0, 0, H - 0.35));
  assert.ok(vol(hit) < 0.01, `interferencia ${vol(hit)}`);
  const hit2 = a.intersect(b.translate(42, 42, H - 0.35));
  assert.ok(vol(hit2) < 0.01);
  // y no se cuela: si bajara 0.3 mm más, chocaría con el labio
  const sunk = a.intersect(b.translate(0, 0, H - 0.65));
  assert.ok(vol(sunk) > 1);
  [a, b, hit, hit2, sunk].forEach((x) => x.delete());
});

test('sin labio la caja termina en 7·u', () => {
  const m = buildBin(wasm, { heightUnits: 4, lip: false });
  assert.ok(Math.abs(m.boundingBox().max[2] - 28) < 1e-3);
  m.delete();
});

test('separadores, rampa y etiqueta añaden material dentro y la malla es válida', () => {
  const plain = buildBin(wasm, { cellsX: 3, cellsY: 2 });
  const full = buildBin(wasm, { cellsX: 3, cellsY: 2, dividersX: 2, dividersY: 1, scoop: true, label: 'full', magnets: true });
  assert.equal(full.status(), 'NoError');
  assert.ok(full.volume() > plain.volume());
  // nada sobresale del contorno exterior
  const a = plain.boundingBox(), b = full.boundingBox();
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(a.min[i] - b.min[i]) < 1e-6 && Math.abs(a.max[i] - b.max[i]) < 1e-6);
  }
  assert.equal(binDimensions({ dividersX: 2, dividersY: 1 }).cols * binDimensions({ dividersX: 2, dividersY: 1 }).rows, 6);
  [plain, full].forEach((x) => x.delete());
});

test('imanes: 4 huecos por celda en la base', () => {
  const plain = buildBin(wasm, { cellsX: 1, cellsY: 1, heightUnits: 2 });
  const mag = buildBin(wasm, { cellsX: 1, cellsY: 1, heightUnits: 2, magnets: true });
  const expected = 4 * Math.PI * 3.25 ** 2 * 2.4;
  assert.ok(Math.abs(plain.volume() - mag.volume() - expected) < expected * 0.03);
  [plain, mag].forEach((x) => x.delete());
});
