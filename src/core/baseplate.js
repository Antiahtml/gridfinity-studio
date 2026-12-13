// Geometría de la rejilla (baseplate) con Manifold.
// Se usa tanto en el Web Worker del navegador como en los tests de Node.

import {
  PITCH,
  BASEPLATE_PROFILE,
  BASEPLATE_PROFILE_HEIGHT,
  CELL_CORNER_RADIUS,
  MAGNET_OFFSET,
} from './spec.js';

export const DEFAULT_BASEPLATE = {
  style: 'frame', // 'frame' (marco ligero) | 'magnets' (suelo con imanes) | 'solid' (suelo macizo)
  floorThickness: 3, // grosor del suelo en 'magnets' / 'solid'
  magnetDiameter: 6.5,
  magnetDepth: 2.4,
  lightenFloor: true, // en 'magnets': vaciar el centro del suelo para ahorrar plástico
  cornerRadius: 4, // radio de las esquinas exteriores
  padHeightMode: 'flush', // altura del relleno: 'flush' (a ras de la rejilla) | 'custom'
  padHeight: 10, // altura del relleno desde la base, mm (solo en 'custom')
  quality: 8, // segmentos por cada cuarto de círculo
};

/** Altura de la rejilla (zona de celdas) con estas opciones. */
export function baseplateHeight(opts) {
  return (opts.style === 'frame' ? 0 : opts.floorThickness) + BASEPLATE_PROFILE_HEIGHT;
}

export const MIN_PAD_HEIGHT = 0.6;
export const MAX_PAD_HEIGHT = 200;

/** Altura del relleno con estas opciones. */
export function paddingHeight(opts) {
  const opt = { ...DEFAULT_BASEPLATE, ...opts };
  if (opt.padHeightMode !== 'custom') return baseplateHeight(opt);
  return Math.min(MAX_PAD_HEIGHT, Math.max(MIN_PAD_HEIGHT, opt.padHeight));
}

/** Puntos 3D de un rectángulo redondeado centrado en el origen, a la altura z. */
function roundedRectPoints(half, radius, z, quality) {
  const r = Math.max(0.01, Math.min(radius, half));
  const c = half - r;
  const pts = [];
  // cuadrante q: el arco va de q·90° a (q+1)·90° alrededor del centro de esa esquina
  const quads = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  quads.forEach(([sx, sy], q) => {
    const a0 = (q * Math.PI) / 2;
    for (let i = 0; i <= quality; i++) {
      const a = a0 + (i / quality) * (Math.PI / 2);
      pts.push([sx * c + r * Math.cos(a), sy * c + r * Math.sin(a), z]);
    }
  });
  return pts;
}

/** Contorno 2D de un rectángulo con radio distinto en cada esquina (sentido antihorario). */
function outlinePolygon(x0, y0, x1, y1, radii, quality) {
  // radii: [frontLeft, frontRight, backRight, backLeft]
  const corners = [
    { cx: x0, cy: y0, start: Math.PI, r: radii[0] }, // delante-izquierda
    { cx: x1, cy: y0, start: 1.5 * Math.PI, r: radii[1] }, // delante-derecha
    { cx: x1, cy: y1, start: 0, r: radii[2] }, // detrás-derecha
    { cx: x0, cy: y1, start: 0.5 * Math.PI, r: radii[3] }, // detrás-izquierda
  ];
  // el radio nunca puede superar la mitad del lado más corto
  const maxR = Math.min(x1 - x0, y1 - y0) / 2 - 0.01;
  for (const k of corners) k.r = Math.min(k.r, Math.max(0, maxR));
  const pts = [];
  for (const k of corners) {
    if (k.r <= 0) {
      pts.push([k.cx, k.cy]);
      continue;
    }
    // centro del arco desplazado hacia dentro
    const ox = k.cx === x0 ? x0 + k.r : x1 - k.r;
    const oy = k.cy === y0 ? y0 + k.r : y1 - k.r;
    for (let i = 0; i <= quality; i++) {
      const a = k.start + (i / quality) * (Math.PI / 2);
      pts.push([ox + k.r * Math.cos(a), oy + k.r * Math.sin(a)]);
    }
  }
  return [pts];
}

/**
 * Hueco de una celda, centrado en (0,0), con el fondo del perfil en z = base.
 * Se construye como unión de troncos convexos (envolvente de dos rectángulos
 * redondeados) siguiendo el perfil oficial.
 */
export function cellHole(wasm, base, throughBottom, quality) {
  const { Manifold } = wasm;
  const ring = (inset, z) =>
    roundedRectPoints(PITCH / 2 - inset, CELL_CORNER_RADIUS - inset, z, quality);

  const prof = BASEPLATE_PROFILE.map(([inset, h]) => [inset, base + h]);
  const segs = [];
  if (throughBottom) {
    const [i0] = prof[0];
    segs.push([i0, base - 1, i0, base]);
  }
  for (let i = 0; i < prof.length - 1; i++) {
    segs.push([prof[i][0], prof[i][1], prof[i + 1][0], prof[i + 1][1]]);
  }
  const top = prof[prof.length - 1];
  segs.push([top[0], top[1], top[0], top[1] + 1]); // sobresale por arriba para un corte limpio

  const parts = segs.map(([ia, za, ib, zb]) => Manifold.hull([...ring(ia, za), ...ring(ib, zb)]));
  const hole = Manifold.union(parts);
  parts.forEach((m) => m.delete());
  return hole;
}

/** Recortes del suelo de una celda (imanes y aligerado), centrados en (0,0). */
function floorCuts(wasm, opts) {
  const { Manifold, CrossSection } = wasm;
  const floor = opts.floorThickness;
  const out = [];
  if (opts.style === 'magnets') {
    const segs = opts.quality * 4;
    const depth = Math.min(opts.magnetDepth, floor - 0.2);
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        out.push(
          Manifold.cylinder(depth + 0.01, opts.magnetDiameter / 2, opts.magnetDiameter / 2, segs)
            .translate(sx * MAGNET_OFFSET, sy * MAGNET_OFFSET, floor - depth),
        );
      }
    }
    if (opts.lightenFloor) {
      // cruz que pasa entre los imanes y deja cuatro "islas" con los imanes
      const halfArm = MAGNET_OFFSET - opts.magnetDiameter / 2 - 1.2;
      const reach = PITCH / 2 - BASEPLATE_PROFILE[0][0] - 1;
      if (halfArm > 1) {
        const cross = CrossSection.union([
          CrossSection.square([reach * 2, halfArm * 2], true),
          CrossSection.square([halfArm * 2, reach * 2], true),
        ]);
        out.push(cross.extrude(floor + 2).translate(0, 0, -1));
        cross.delete();
      }
    }
  }
  return out;
}

/**
 * Genera la geometría de una pieza de la rejilla.
 * @param wasm  módulo Manifold inicializado
 * @param piece pieza de computeLayout()
 * @param userOpts opciones de DEFAULT_BASEPLATE
 * @returns Manifold
 */
export function buildBaseplatePiece(wasm, piece, userOpts = {}) {
  const opts = { ...DEFAULT_BASEPLATE, ...userOpts };
  const { Manifold, CrossSection } = wasm;
  const floor = opts.style === 'frame' ? 0 : opts.floorThickness;
  const height = floor + BASEPLATE_PROFILE_HEIGHT;
  const R = opts.cornerRadius;
  const c = piece.corners;

  const radii = [c.frontLeft ? R : 0, c.frontRight ? R : 0, c.backRight ? R : 0, c.backLeft ? R : 0];

  // ¿Tiene esta pieza relleno en algún lado?
  const gx0 = piece.c0 * PITCH, gx1 = piece.c1 * PITCH;
  const gy0 = piece.r0 * PITCH, gy1 = piece.r1 * PITCH;
  const eps = 1e-6;
  const hasPad = piece.x0 < gx0 - eps || piece.x1 > gx1 + eps || piece.y0 < gy0 - eps || piece.y1 > gy1 + eps;
  const padH = paddingHeight(opts);

  const outline = new CrossSection(outlinePolygon(piece.x0, piece.y0, piece.x1, piece.y1, radii, opts.quality));
  let body;
  if (!hasPad || Math.abs(padH - height) < eps) {
    body = outline.extrude(height);
  } else {
    // relleno a su propia altura + zona de celdas a la altura de la rejilla
    // el relleno es solo el anillo exterior (contorno menos zona de celdas)
    const core = new CrossSection(outlinePolygon(gx0, gy0, gx1, gy1, radii, opts.quality));
    const ring = outline.subtract(core);
    const padBody = ring.extrude(padH);
    const coreBody = core.extrude(height);
    body = Manifold.union(padBody, coreBody);
    [core, ring, padBody, coreBody].forEach((o) => o.delete());
  }
  outline.delete();

  const hole = cellHole(wasm, floor, opts.style === 'frame', opts.quality);
  const cuts = floorCuts(wasm, opts);
  const cellCutter = cuts.length ? Manifold.union([hole, ...cuts]) : hole;

  const instances = [];
  for (let cx = piece.c0; cx < piece.c1; cx++) {
    for (let cy = piece.r0; cy < piece.r1; cy++) {
      instances.push(cellCutter.translate((cx + 0.5) * PITCH, (cy + 0.5) * PITCH, 0));
    }
  }
  const allHoles = Manifold.union(instances);
  const result = body.subtract(allHoles);

  [body, allHoles, ...instances, ...cuts].forEach((m) => m.delete());
  if (cellCutter !== hole) cellCutter.delete();
  hole.delete();
  return result;
}

/**
 * Tira de relleno impresa aparte: un bloque macizo a la altura del relleno.
 * @param spacer tira de computeSpacers()
 */
export function buildSpacer(wasm, spacer, userOpts = {}) {
  const opts = { ...DEFAULT_BASEPLATE, ...userOpts };
  const { CrossSection } = wasm;
  const R = opts.cornerRadius;
  const c = spacer.corners;
  const outline = new CrossSection(
    outlinePolygon(spacer.x0, spacer.y0, spacer.x1, spacer.y1, [
      c.frontLeft ? R : 0, c.frontRight ? R : 0, c.backRight ? R : 0, c.backLeft ? R : 0,
    ], opts.quality),
  );
  const body = outline.extrude(paddingHeight(opts));
  outline.delete();
  return body;
}

/** Convierte un Manifold en arrays planos (posiciones e índices). */
export function toMeshData(manifold) {
  const mesh = manifold.getMesh();
  const n = mesh.numProp;
  const vp = mesh.vertProperties;
  let positions;
  if (n === 3) {
    positions = new Float32Array(vp);
  } else {
    const count = vp.length / n;
    positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = vp[i * n];
      positions[i * 3 + 1] = vp[i * n + 1];
      positions[i * 3 + 2] = vp[i * n + 2];
    }
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) };
}
