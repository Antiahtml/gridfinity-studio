import { test } from 'node:test';
import assert from 'node:assert/strict';
import { snapMove, measureGaps, align, distribute, moveBounds } from '../src/core/arrange.js';

const B = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
const area = B(2, 2, 123.5, 81.5);
const apply = (list, ds) => list.map((b, i) => moveBounds(b, ds[i].dx, ds[i].dy));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} ≠ ${b}`);

test('imán: se pega al borde de otro hueco y a la pared', () => {
  const other = B(10, 10, 110, 24);
  // casi alineado por la izquierda (1 mm) y casi pegado a la pared delantera
  const r = snapMove(B(11, 2.8, 111, 7.8), [other], area, 1.5);
  near(r.dx, -1);
  near(r.dy, -0.8);
  assert.ok(r.guides.some((g) => g.axis === 'x' && Math.abs(g.at - 10) < 1e-6));
  // lejos de todo: no se mueve
  const far = snapMove(B(40, 40, 50, 50), [other], area, 1);
  assert.equal(far.dx, 0);
  assert.equal(far.dy, 0);
});

test('imán: misma separación que la que ya hay entre otros dos', () => {
  const a = B(10, 10, 110, 24), b = B(10, 30, 110, 44); // separados 6 mm
  const r = snapMove(B(10, 50.7, 110, 64.7), [a, b], area, 1);
  near(r.dy, -0.7); // queda a 6 mm de b
  assert.deepEqual(r.equal.map((e) => e.axis), ['y']);
});

test('distancias: al vecino de enfrente y, si no hay, a la pared', () => {
  const m = measureGaps(B(10, 10, 110, 24), [B(10, 30, 110, 44)], B(0, 0, 125.5, 83.5));
  const by = Object.fromEntries(m.map((x) => [x.dir, x]));
  assert.equal(by.back.gap, 6);
  assert.equal(by.back.toWall, false);
  assert.equal(by.front.gap, 10);
  assert.equal(by.left.gap, 10);
  assert.equal(by.right.gap, 15.5);
  assert.ok(by.front.toWall);
});

test('alinear entre sí y el conjunto contra la caja', () => {
  const list = [B(10, 10, 110, 24), B(15, 30, 107, 44), B(5, 50, 105, 64)];
  const left = apply(list, align(list, 'left'));
  assert.ok(left.every((b) => b.x0 === 5));
  const centred = apply(list, align(list, 'hcenter'));
  assert.ok(centred.every((b) => Math.abs((b.x0 + b.x1) / 2 - 57.5) < 1e-6));
  // a la caja: el conjunto se mueve entero, sin cambiar las separaciones
  const box = apply(list, align(list, 'vcenter', 'box', area));
  near((box[0].y0 + box[2].y1) / 2, (area.y0 + area.y1) / 2);
  near(box[1].y0 - box[0].y1, 6);
  // en horizontal contra la caja, cada disco de la columna se centra por su cuenta
  const hbox = apply(list, align(list, 'hcenter', 'box', area));
  assert.ok(hbox.every((b) => Math.abs((b.x0 + b.x1) / 2 - (area.x0 + area.x1) / 2) < 1e-6));
  // una fila: centrar en horizontal mueve la fila entera, sin montarlos
  const row = [B(5, 10, 30, 40), B(35, 12, 60, 38), B(65, 10, 90, 40)];
  const r = apply(row, align(row, 'hcenter', 'box', area));
  near(r[1].x0 - r[0].x1, 5);
  near((r[0].x0 + r[2].x1) / 2, (area.x0 + area.x1) / 2);
  // y en vertical cada uno se centra con los demás
  const rv = apply(row, align(row, 'vcenter'));
  assert.ok(rv.every((b) => Math.abs((b.y0 + b.y1) / 2 - 25) < 1e-6));
});

test('repartir: igual, con separación fija y por toda la caja', () => {
  const list = [B(10, 10, 110, 24), B(10, 26, 110, 40), B(10, 60, 110, 74)];
  const eq = apply(list, distribute(list, 'y', { mode: 'equal' }));
  near(eq[1].y0 - eq[0].y1, eq[2].y0 - eq[1].y1);
  near(eq[0].y0, 10);
  near(eq[2].y1, 74);
  const gap = apply(list, distribute(list, 'y', { mode: 'gap', gap: 5 }));
  near(gap[1].y0 - gap[0].y1, 5);
  near(gap[2].y0 - gap[1].y1, 5);
  const fill = apply(list, distribute(list, 'y', { mode: 'fill', area }));
  const g = fill[0].y0 - area.y0;
  near(fill[1].y0 - fill[0].y1, g);
  near(area.y1 - fill[2].y1, g);
  // el orden se respeta aunque lleguen desordenados
  const shuffled = [list[2], list[0], list[1]];
  const out = apply(shuffled, distribute(shuffled, 'y', { mode: 'gap', gap: 5 }));
  assert.ok(out[1].y0 < out[2].y0 && out[2].y0 < out[0].y0);
});
