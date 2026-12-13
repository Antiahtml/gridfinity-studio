// Geometría de las cajas (bins) Gridfinity con Manifold.
//
// Sistema de coordenadas: igual que la rejilla. La caja ocupa las celdas
// [0, cellsX) × [0, cellsY); su contorno exterior va de 0.25 a N·42 − 0.25.
// z = 0 es el fondo de los pies.

import {
  PITCH,
  HEIGHT_UNIT,
  MAGNET_OFFSET,
  BIN_CLEARANCE,
  BIN_CORNER_RADIUS,
  BIN_FOOT_PROFILE,
  BIN_FOOT_HEIGHT,
  LIP_PROFILE,
  LIP_HEIGHT,
} from './spec.js';

export const DEFAULT_BIN = {
  cellsX: 2,
  cellsY: 1,
  heightUnits: 6, // altura en unidades de 7 mm (sin contar el labio)
  wall: 1.2, // grosor de las paredes
  floor: 1.2, // grosor del suelo por encima de los pies
  lip: true, // labio apilable
  dividersX: 0, // separadores a lo ancho (paredes paralelas al fondo… a lo largo de Y)
  dividersY: 0, // separadores a lo largo
  scoop: false, // rampa curva en la pared delantera de cada compartimento
  scoopRadius: 12,
  label: 'none', // 'none' | 'full' | 'left' | 'center' | 'right'
  labelDepth: 12, // cuánto sobresale la pestaña de etiqueta hacia dentro
  magnets: false,
  solid: false, // maciza hasta lo alto de la pared (para cajas a medida)
  magnetDiameter: 6.5,
  magnetDepth: 2.4,
  quality: 8,
};

/** Medidas útiles de la caja, sin generar geometría. */
export function binDimensions(userOpts = {}) {
  const o = { ...DEFAULT_BIN, ...userOpts };
  const width = o.cellsX * PITCH - 2 * BIN_CLEARANCE;
  const depth = o.cellsY * PITCH - 2 * BIN_CLEARANCE;
  const wallTop = o.heightUnits * HEIGHT_UNIT;
  const floorTop = BIN_FOOT_HEIGHT + o.floor;
  const height = wallTop + (o.lip ? LIP_HEIGHT : 0);
  const innerW = width - 2 * o.wall;
  const innerD = depth - 2 * o.wall;
  const cols = o.dividersX + 1;
  const rows = o.dividersY + 1;
  return {
    width, depth, height, wallTop, floorTop,
    innerW, innerD,
    usableHeight: wallTop - floorTop,
    cols, rows,
    compartmentW: (innerW - o.dividersX * o.wall) / cols,
    compartmentD: (innerD - o.dividersY * o.wall) / rows,
  };
}

/** Puntos de un rectángulo redondeado de semiejes hx, hy centrado en (cx, cy), a la altura z. */
function ring(cx, cy, hx, hy, radius, z, quality) {
  const r = Math.max(0.05, Math.min(radius, hx - 0.01, hy - 0.01));
  const ax = hx - r, ay = hy - r;
  const pts = [];
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], q) => {
    for (let i = 0; i <= quality; i++) {
      const a = (q + i / quality) * (Math.PI / 2);
      pts.push([cx + sx * ax + r * Math.cos(a), cy + sy * ay + r * Math.sin(a), z]);
    }
  });
  return pts;
}

/**
 * Sólido de revolución "rectangular" que sigue un perfil: lista de
 * [inset, z] de abajo arriba, aplicada a un rectángulo de semiejes (hx, hy)
 * con radio de esquina r0 en inset 0. Se construye como unión de troncos convexos.
 */
function profiled(wasm, cx, cy, hx, hy, r0, profile, quality) {
  const { Manifold } = wasm;
  const parts = [];
  for (let i = 0; i < profile.length - 1; i++) {
    const [ia, za] = profile[i];
    const [ib, zb] = profile[i + 1];
    if (zb - za < 1e-6) continue;
    parts.push(Manifold.hull([
      ...ring(cx, cy, hx - ia, hy - ia, r0 - ia, za, quality),
      ...ring(cx, cy, hx - ib, hy - ib, r0 - ib, zb, quality),
    ]));
  }
  const out = Manifold.union(parts);
  parts.forEach((m) => m.delete());
  return out;
}

/**
 * Genera la caja.
 * @returns Manifold
 */
export function buildBin(wasm, userOpts = {}) {
  const o = { ...DEFAULT_BIN, ...userOpts };
  const { Manifold } = wasm;
  const d = binDimensions(o);
  const q = o.quality;
  const trash = [];
  const keep = (m) => (trash.push(m), m);

  const cx = (o.cellsX * PITCH) / 2;
  const cy = (o.cellsY * PITCH) / 2;
  const hx = d.width / 2, hy = d.depth / 2;
  const R = BIN_CORNER_RADIUS;

  // ---- exterior: pies de cada celda + cuerpo ----
  const footHalf = PITCH / 2 - BIN_CLEARANCE;
  const foot = keep(profiled(wasm, 0, 0, footHalf, footHalf, R, BIN_FOOT_PROFILE, q));
  const feet = [];
  for (let i = 0; i < o.cellsX; i++) {
    for (let j = 0; j < o.cellsY; j++) {
      feet.push(keep(foot.translate((i + 0.5) * PITCH, (j + 0.5) * PITCH, 0)));
    }
  }
  const body = keep(profiled(wasm, cx, cy, hx, hy, R, [[0, BIN_FOOT_HEIGHT], [0, d.height]], q));
  const outer = keep(Manifold.union([...feet, body]));

  // ---- hueco interior ----
  const t = o.wall;
  const cavityParts = [];
  if (o.solid) {
    // bloque macizo: solo se vacía el labio de arriba
    if (o.lip) {
      const lip = LIP_PROFILE.map(([i, z]) => [i, d.wallTop + z]);
      lip.push([0, d.height + 1]);
      cavityParts.push(keep(profiled(wasm, cx, cy, hx, hy, R, lip, q)));
    }
  } else if (o.lip) {
    // la pared sube recta hasta donde empieza el apoyo del labio…
    const lipBottomInset = LIP_PROFILE[0][0];
    const supportStart = d.wallTop - Math.max(0, lipBottomInset - t);
    cavityParts.push(keep(profiled(wasm, cx, cy, hx, hy, R, [[t, d.floorTop], [t, supportStart]], q)));
    // …un chaflán a 45° sostiene el labio sin voladizo…
    if (lipBottomInset > t) {
      cavityParts.push(keep(profiled(wasm, cx, cy, hx, hy, R, [[t, supportStart], [lipBottomInset, d.wallTop]], q)));
    }
    // …y encima el perfil del labio, que sobresale por arriba para cortar limpio
    const lip = LIP_PROFILE.map(([i, z]) => [i, d.wallTop + z]);
    lip.push([0, d.height + 1]);
    cavityParts.push(keep(profiled(wasm, cx, cy, hx, hy, R, lip, q)));
  } else {
    cavityParts.push(keep(profiled(wasm, cx, cy, hx, hy, R, [[t, d.floorTop], [t, d.height + 1]], q)));
  }
  let bin = outer;
  if (cavityParts.length) {
    const cavity = keep(Manifold.union(cavityParts));
    bin = keep(outer.subtract(cavity));
  }

  // ---- elementos interiores ----
  const ix0 = cx - d.innerW / 2, ix1 = cx + d.innerW / 2;
  const iy0 = cy - d.innerD / 2, iy1 = cy + d.innerD / 2;
  const top = d.wallTop;
  const adds = [];

  // separadores
  for (let k = 1; k <= o.dividersX; k++) {
    const x = ix0 + k * d.compartmentW + (k - 1) * t;
    adds.push(keep(Manifold.cube([t, d.innerD + 0.02, top - d.floorTop]).translate(x, iy0 - 0.01, d.floorTop)));
  }
  for (let k = 1; k <= o.dividersY; k++) {
    const y = iy0 + k * d.compartmentD + (k - 1) * t;
    adds.push(keep(Manifold.cube([d.innerW + 0.02, t, top - d.floorTop]).translate(ix0 - 0.01, y, d.floorTop)));
  }

  // filas de compartimentos (para la rampa y la etiqueta)
  const rows = Array.from({ length: d.rows }, (_, r) => {
    const y0 = iy0 + r * (d.compartmentD + t);
    return { y0, y1: y0 + d.compartmentD };
  });
  const cols = Array.from({ length: d.cols }, (_, c) => {
    const x0 = ix0 + c * (d.compartmentW + t);
    return { x0, x1: x0 + d.compartmentW };
  });

  // rampa curva en la pared delantera de cada fila, para sacar piezas pequeñas
  if (o.scoop) {
    const r = Math.min(o.scoopRadius, d.compartmentD * 0.6, d.usableHeight * 0.8);
    if (r > 1) {
      const len = d.innerW + 0.02;
      for (const row of rows) {
        const block = keep(Manifold.cube([len, r, r]).translate(ix0 - 0.01, row.y0, d.floorTop));
        const cyl = keep(
          Manifold.cylinder(len + 2, r, r, q * 4)
            .rotate([0, 90, 0])
            .translate(ix0 - 1.01, row.y0 + r, d.floorTop + r),
        );
        adds.push(keep(block.subtract(cyl)));
      }
    }
  }

  // pestaña de etiqueta: repisa a 45° en la pared trasera de cada compartimento
  if (o.label !== 'none') {
    const depthTab = Math.min(o.labelDepth, d.compartmentD * 0.6);
    const tabTop = top;
    for (const row of rows) {
      for (const col of cols) {
        const w = col.x1 - col.x0;
        let a = col.x0, b = col.x1;
        const part = Math.min(w, Math.max(20, w / 2)); // ancho de la pestaña parcial
        if (o.label === 'left') b = a + part;
        if (o.label === 'right') a = b - part;
        if (o.label === 'center') { a = (col.x0 + col.x1 - part) / 2; b = a + part; }
        const y = row.y1;
        const pts = [];
        for (const x of [a - 0.01, b + 0.01]) {
          pts.push([x, y + 0.01, tabTop], [x, y - depthTab, tabTop], [x, y + 0.01, tabTop - depthTab - 0.01]);
        }
        adds.push(keep(Manifold.hull(pts)));
      }
    }
  }

  if (adds.length && !o.solid) {
    // todo lo añadido se recorta al interior de la caja (nunca sobresale)
    const inner = keep(profiled(wasm, cx, cy, hx, hy, R, [[t - 0.02, d.floorTop - 0.01], [t - 0.02, top]], q));
    const addAll = keep(Manifold.union(adds));
    const clipped = keep(addAll.intersect(inner));
    bin = keep(Manifold.union(bin, clipped));
  }

  // ---- huecos para imanes bajo cada celda ----
  if (o.magnets) {
    const holes = [];
    const segs = q * 4;
    for (let i = 0; i < o.cellsX; i++) {
      for (let j = 0; j < o.cellsY; j++) {
        for (const sx of [-1, 1]) {
          for (const sy of [-1, 1]) {
            holes.push(keep(
              Manifold.cylinder(o.magnetDepth + 0.01, o.magnetDiameter / 2, o.magnetDiameter / 2, segs)
                .translate((i + 0.5) * PITCH + sx * MAGNET_OFFSET, (j + 0.5) * PITCH + sy * MAGNET_OFFSET, -0.01),
            ));
          }
        }
      }
    }
    const allHoles = keep(Manifold.union(holes));
    bin = keep(bin.subtract(allHoles));
  }

  // liberar memoria de todo lo intermedio salvo el resultado
  const result = bin;
  for (const m of trash) if (m !== result) m.delete();
  return result;
}
