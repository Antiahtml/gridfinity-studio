// Web Worker: genera la geometría fuera del hilo principal para que la
// interfaz no se congele con rejillas grandes.

import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { computeLayout } from './core/layout.js';
import { buildBaseplatePiece, buildSpacer, toMeshData, baseplateHeight, DEFAULT_BASEPLATE } from './core/baseplate.js';
import { PITCH } from './core/spec.js';
import { buildBin, binDimensions, DEFAULT_BIN } from './core/bin.js';
import { buildCustomBin, customDimensions, DEFAULT_CUSTOM } from './core/custom.js';

const wasmReady = Module({ locateFile: () => wasmUrl }).then((w) => {
  w.setup();
  return w;
});

// Piezas con la misma forma (mismas celdas, relleno y esquinas) comparten geometría.
function shapeKey(p, opts) {
  return JSON.stringify([
    p.cellsX, p.cellsY,
    +(p.c0 * PITCH - p.x0).toFixed(3), +(p.x1 - p.c1 * PITCH).toFixed(3),
    +(p.r0 * PITCH - p.y0).toFixed(3), +(p.y1 - p.r1 * PITCH).toFixed(3),
    p.corners, opts,
  ]);
}

async function handleBin({ requestId, binOpts }) {
  try {
    const wasm = await wasmReady;
    const t0 = performance.now();
    const opts = { ...DEFAULT_BIN, ...binOpts };
    const m = buildBin(wasm, opts);
    const data = toMeshData(m);
    const bb = m.boundingBox();
    const geometry = { ...data, volume: m.volume(), maxZ: bb.max[2] };
    m.delete();
    self.postMessage(
      { requestId, kind: 'bin', geometries: [geometry], dims: binDimensions(opts), opts, ms: Math.round(performance.now() - t0) },
      [geometry.positions.buffer, geometry.indices.buffer],
    );
  } catch (err) {
    self.postMessage({ requestId, kind: 'bin', error: `Error al generar la caja: ${err?.message ?? err}` });
  }
}

async function handleCustom({ requestId, customOpts, shapes }) {
  try {
    const wasm = await wasmReady;
    const t0 = performance.now();
    const opts = { ...DEFAULT_CUSTOM, ...customOpts };
    const { manifold: m, warnings } = buildCustomBin(wasm, opts, shapes ?? []);
    const data = toMeshData(m);
    const geometry = { ...data, volume: m.volume(), area: m.surfaceArea(), maxZ: m.boundingBox().max[2] };
    m.delete();
    self.postMessage(
      { requestId, kind: 'custom', geometries: [geometry], dims: customDimensions(opts), opts, warnings, ms: Math.round(performance.now() - t0) },
      [geometry.positions.buffer, geometry.indices.buffer],
    );
  } catch (err) {
    self.postMessage({ requestId, kind: 'custom', error: `Error al generar la caja a medida: ${err?.message ?? err}` });
  }
}

self.onmessage = async (e) => {
  if (e.data.kind === 'bin') return handleBin(e.data);
  if (e.data.kind === 'custom') return handleCustom(e.data);
  const { requestId, layoutParams, baseplateOpts } = e.data;
  try {
    const wasm = await wasmReady;
    const t0 = performance.now();
    const layout = computeLayout(layoutParams);
    if (layout.error) {
      self.postMessage({ requestId, kind: 'baseplate', error: layout.error });
      return;
    }
    const opts = { ...DEFAULT_BASEPLATE, ...baseplateOpts };

    const shapes = new Map();
    const geometries = [];
    const pieces = layout.pieces.map((p) => {
      const key = shapeKey(p, opts);
      if (!shapes.has(key)) {
        // se construye en una posición "local" (primera celda en el origen)
        const local = {
          ...p,
          c0: 0, c1: p.cellsX, r0: 0, r1: p.cellsY,
          x0: p.x0 - p.c0 * PITCH, x1: p.x1 - p.c0 * PITCH,
          y0: p.y0 - p.r0 * PITCH, y1: p.y1 - p.r0 * PITCH,
        };
        const m = buildBaseplatePiece(wasm, local, opts);
        const data = toMeshData(m);
        geometries.push({ ...data, volume: m.volume(), maxZ: m.boundingBox().max[2] });
        m.delete();
        shapes.set(key, geometries.length - 1);
      }
      return { ...p, geometry: shapes.get(key), offset: [p.c0 * PITCH, p.r0 * PITCH] };
    });

    // tiras de relleno aparte: se construyen con la esquina en el origen
    const spacers = layout.spacers.map((sp) => {
      const local = { ...sp, x0: 0, x1: sp.x1 - sp.x0, y0: 0, y1: sp.y1 - sp.y0 };
      const key = JSON.stringify(['spacer', local.x1, local.y1, sp.corners, opts]);
      if (!shapes.has(key)) {
        const m = buildSpacer(wasm, local, opts);
        const data = toMeshData(m);
        geometries.push({ ...data, volume: m.volume(), maxZ: m.boundingBox().max[2] });
        m.delete();
        shapes.set(key, geometries.length - 1);
      }
      return { ...sp, geometry: shapes.get(key), offset: [sp.x0, sp.y0] };
    });

    const transfer = geometries.flatMap((g) => [g.positions.buffer, g.indices.buffer]);
    self.postMessage(
      {
        requestId,
        kind: 'baseplate',
        layout: { ...layout, pieces, spacers },
        geometries,
        height: baseplateHeight(opts),
        maxHeight: Math.max(baseplateHeight(opts), ...geometries.map((g) => g.maxZ)),
        ms: Math.round(performance.now() - t0),
      },
      transfer,
    );
  } catch (err) {
    self.postMessage({ requestId, kind: 'baseplate', error: `Error al generar la geometría: ${err?.message ?? err}` });
  }
};
