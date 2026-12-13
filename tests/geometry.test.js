import { test } from 'node:test';
import assert from 'node:assert/strict';
import Module from 'manifold-3d';
import { computeLayout } from '../src/core/layout.js';
import { buildBaseplatePiece, toMeshData, baseplateHeight, DEFAULT_BASEPLATE } from '../src/core/baseplate.js';
import { toSTL, to3MF, normalizePositions } from '../src/core/export.js';

const wasm = await Module();
wasm.setup();

for (const style of ['frame', 'magnets', 'solid']) {
  test(`rejilla 3×2 estilo ${style}: malla válida y medidas correctas`, () => {
    const l = computeLayout({ mode: 'cells', cellsX: 3, cellsY: 2 });
    const m = buildBaseplatePiece(wasm, l.pieces[0], { style });
    assert.equal(m.status(), 'NoError');
    const bb = m.boundingBox();
    assert.ok(Math.abs(bb.max[0] - bb.min[0] - 126) < 1e-3);
    assert.ok(Math.abs(bb.max[1] - bb.min[1] - 84) < 1e-3);
    assert.ok(Math.abs(bb.max[2] - baseplateHeight({ ...DEFAULT_BASEPLATE, style })) < 1e-3);
    if (style === 'frame') assert.equal(m.genus(), 6); // un agujero pasante por celda
    assert.ok(m.volume() > 0);
    m.delete();
  });
}

test('pieza con relleno y exportaciones', () => {
  const l = computeLayout({ drawerWidth: 200, drawerDepth: 150 });
  const m = buildBaseplatePiece(wasm, l.pieces[0], { style: 'magnets' });
  const { positions, indices } = toMeshData(m);
  const stl = toSTL(normalizePositions(positions), indices);
  assert.equal(stl.length, 84 + (indices.length / 3) * 50);
  const zip = to3MF([{ name: 'A1', positions: normalizePositions(positions, true), indices }]);
  assert.ok(zip.length > 1000);
  m.delete();
});

test('sección del perfil a 1.5 mm coincide con el estándar (hueco de 37.7 mm)', () => {
  const l = computeLayout({ mode: 'cells', cellsX: 1, cellsY: 1 });
  const m = buildBaseplatePiece(wasm, l.pieces[0], { style: 'frame', quality: 32 });
  const area = m.slice(1.5).area();
  const outer = 42 * 42 - (4 - Math.PI) * 16;
  const hole = 37.7 * 37.7 - (4 - Math.PI) * 1.85 * 1.85;
  assert.ok(Math.abs(area - (outer - hole)) < 0.5, `área ${area} vs ${outer - hole}`);
  m.delete();
});

test('el 3MF contiene un modelo XML bien formado con todos los objetos', async () => {
  const { unzipSync, strFromU8 } = await import('fflate');
  const l = computeLayout({ mode: 'cells', cellsX: 2, cellsY: 1 });
  const m = buildBaseplatePiece(wasm, l.pieces[0], {});
  const { positions, indices } = toMeshData(m);
  const objs = ['A1', 'A2'].map((name) => ({ name, positions: normalizePositions(positions), indices }));
  const files = unzipSync(to3MF(objs));
  assert.ok(files['[Content_Types].xml'] && files['_rels/.rels']);
  const xml = strFromU8(files['3D/3dmodel.model']);
  assert.equal((xml.match(/<object /g) || []).length, 2);
  assert.equal((xml.match(/<item /g) || []).length, 2);
  assert.equal((xml.match(/<triangle /g) || []).length, indices.length / 3 * 2);
  m.delete();
});

test('relleno más alto que la rejilla: sube hasta la altura elegida solo en el borde', () => {
  const l = computeLayout({ drawerWidth: 150, drawerDepth: 100, bedX: 300, bedY: 300 }); // 3×2 con relleno
  const p = l.pieces[0];
  const m = buildBaseplatePiece(wasm, p, { style: 'frame', padHeightMode: 'custom', padHeight: 12 });
  assert.equal(m.status(), 'NoError');
  assert.ok(Math.abs(m.boundingBox().max[2] - 12) < 1e-3);
  // a 8 mm solo queda el relleno: área = contorno exterior − zona de celdas
  const area = m.slice(8).area();
  const outer = p.width * p.depth - (4 - Math.PI) * 16 * 4;
  const core = 126 * 84 - (4 - Math.PI) * 16 * 4;
  assert.ok(Math.abs(area - (outer - core)) < 1, `área ${area} vs ${outer - core}`);
  m.delete();
});

test('relleno más bajo que la rejilla: ahorra material y conserva la altura de la rejilla', () => {
  const l = computeLayout({ drawerWidth: 150, drawerDepth: 100, bedX: 300, bedY: 300 });
  const p = l.pieces[0];
  const flush = buildBaseplatePiece(wasm, p, { style: 'solid' });
  const low = buildBaseplatePiece(wasm, p, { style: 'solid', padHeightMode: 'custom', padHeight: 2 });
  assert.equal(low.status(), 'NoError');
  assert.ok(low.volume() < flush.volume());
  assert.ok(Math.abs(low.boundingBox().max[2] - flush.boundingBox().max[2]) < 1e-3);
  flush.delete();
  low.delete();
});

test('tira de relleno aparte: bloque macizo a la altura elegida', async () => {
  const { buildSpacer } = await import('../src/core/baseplate.js');
  const l = computeLayout({ drawerWidth: 400, drawerDepth: 330, alignY: 'end', fillMode: 'separate' });
  const sp = l.spacers.find((s) => s.side === 'back');
  const m = buildSpacer(wasm, sp, { padHeightMode: 'custom', padHeight: 8 });
  assert.equal(m.status(), 'NoError');
  const bb = m.boundingBox();
  assert.ok(Math.abs(bb.max[2] - 8) < 1e-3);
  assert.ok(Math.abs(bb.max[0] - bb.min[0] - sp.width) < 1e-3);
  assert.ok(Math.abs(bb.max[1] - bb.min[1] - sp.depth) < 1e-3);
  m.delete();
});

test('3MF con copias: un objeto por tipo y tantas colocaciones como copias', async () => {
  const { unzipSync, strFromU8 } = await import('fflate');
  const l = computeLayout({ mode: 'cells', cellsX: 1, cellsY: 1 });
  const m = buildBaseplatePiece(wasm, l.pieces[0], {});
  const { positions, indices } = toMeshData(m);
  const objs = [
    { name: 'Pieza 1 - imprimir x3', count: 3, positions: normalizePositions(positions), indices },
    { name: 'Relleno 1 - imprimir x2', count: 2, positions: normalizePositions(positions), indices },
  ];
  const one = strFromU8(unzipSync(to3MF(objs))['3D/3dmodel.model']);
  const all = strFromU8(unzipSync(to3MF(objs, { copies: true }))['3D/3dmodel.model']);
  assert.equal((one.match(/<object /g) || []).length, 2);
  assert.equal((one.match(/<item /g) || []).length, 2);
  assert.equal((all.match(/<object /g) || []).length, 2);
  assert.equal((all.match(/<item /g) || []).length, 5);
  assert.ok(one.includes('name="Pieza 1 - imprimir x3"'));
  m.delete();
});
