// Agrupa las piezas que son físicamente idénticas, aunque estén giradas
// 90°, 180° o 270° en el cajón. Así solo hay que descargar un archivo por
// tipo de pieza e imprimirlo tantas veces como indique el grupo.
//
// Una pieza se describe por sus lados y esquinas en orden antihorario:
//   lados:    delante, derecha, detrás, izquierda   (relleno de cada lado, mm)
//   esquinas: del.-izq., del.-der., det.-der., det.-izq. (redondeada o no)
// Girar la pieza 90° desplaza esas listas una posición e intercambia ancho y fondo.
// Las celdas Gridfinity son simétricas al girar, así que dos piezas con la
// misma descripción (en algún giro) son la misma pieza.

import { PITCH } from './spec.js';

const r2 = (v) => Math.round(v * 100) / 100;

function describe(p) {
  const c = p.corners;
  const corners = [c.frontLeft, c.frontRight, c.backRight, c.backLeft].map((v) => (v ? 1 : 0));
  if (p.kind === 'spacer') {
    return { kind: 'spacer', w: r2(p.width), d: r2(p.depth), sides: [0, 0, 0, 0], corners };
  }
  const sides = [
    p.r0 * PITCH - p.y0, // delante
    p.x1 - p.c1 * PITCH, // derecha
    p.y1 - p.r1 * PITCH, // detrás
    p.c0 * PITCH - p.x0, // izquierda
  ].map(r2);
  return { kind: 'grid', w: p.cellsX, d: p.cellsY, sides, corners };
}

const rotate = (arr, k) => arr.map((_, i) => arr[(i + k) % 4]);

// Reflejo izquierda↔derecha: lados F,R,B,L → F,L,B,R; esquinas FL,FR,BR,BL → FR,FL,BL,BR.
const mirror = (d) => ({
  ...d,
  sides: [d.sides[0], d.sides[3], d.sides[2], d.sides[1]],
  corners: [d.corners[1], d.corners[0], d.corners[3], d.corners[2]],
});

/** Clave idéntica para todas las orientaciones de una misma pieza. */
export function canonicalKey(p) {
  const base = describe(p);
  // Las tiras de relleno son bloques planos: se les puede dar la vuelta, así
  // que una tira y su reflejo son la misma pieza. La rejilla no (su perfil no
  // es igual por arriba que por abajo).
  const variants = base.kind === 'spacer' ? [base, mirror(base)] : [base];
  const keys = variants.flatMap((d) => [0, 1, 2, 3].map((k) => {
    const [w, h] = k % 2 ? [d.d, d.w] : [d.w, d.d];
    return JSON.stringify([d.kind, w, h, rotate(d.sides, k), rotate(d.corners, k)]);
  }));
  return keys.sort()[0];
}

/**
 * @param {object[]} pieces piezas de la rejilla y tiras de relleno
 * @returns {{key:string, rep:object, members:object[], count:number}[]} en orden de aparición
 */
export function groupPieces(pieces) {
  const groups = new Map();
  for (const p of pieces) {
    const key = canonicalKey(p);
    if (!groups.has(key)) groups.set(key, { key, rep: p, members: [] });
    groups.get(key).members.push(p);
  }
  return [...groups.values()].map((g) => ({ ...g, count: g.members.length }));
}
