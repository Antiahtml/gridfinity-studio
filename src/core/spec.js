// Medidas del estándar Gridfinity (en mm).
// Referencia: especificación original de Zack Freedman y gridfinity-rebuilt-openscad.

export const PITCH = 42; // tamaño de una celda en X/Y
export const HEIGHT_UNIT = 7; // unidad de altura de los bins

// Perfil del hueco de la rejilla, de abajo arriba.
// Cada punto: [inset desde el borde de la celda, altura sobre el fondo del perfil].
export const BASEPLATE_PROFILE = [
  [2.85, 0], // fondo: 42 - 2·2.85 = 36.3 mm
  [2.15, 0.7], // chaflán inferior de 0.7 mm a 45°
  [2.15, 2.5], // tramo vertical de 1.8 mm
  [0, 4.65], // chaflán superior de 2.15 mm a 45°
];
export const BASEPLATE_PROFILE_HEIGHT = 4.65;

// Radio de las esquinas de la celda en la parte superior (inset 0).
export const CELL_CORNER_RADIUS = 4;

// Imanes: 6×2 mm habituales, en las 4 esquinas de cada celda.
export const MAGNET_OFFSET = 13; // distancia del centro de la celda al centro del imán, en X e Y
export const MAGNET_DIAMETER = 6.5;
export const MAGNET_DEPTH = 2.4;

// Densidades aproximadas (g/cm³) para estimar el peso.
export const DENSITY = { PLA: 1.24, PETG: 1.27, ABS: 1.04 };

// ---------- Cajas (bins) ----------

// Holgura entre la caja y la celda por cada lado: una caja de 1×1 mide 41.5 mm.
export const BIN_CLEARANCE = 0.25;
export const BIN_CORNER_RADIUS = CELL_CORNER_RADIUS - BIN_CLEARANCE; // 3.75

// Perfil del "pie" de cada celda de la caja, de abajo arriba, medido desde el
// borde exterior de la caja (41.5 mm por celda): [inset, altura].
export const BIN_FOOT_PROFILE = [
  [2.95, 0], // fondo del pie: 41.5 - 2·2.95 = 35.6 mm
  [2.15, 0.8], // chaflán inferior de 0.8 mm
  [2.15, 2.6], // tramo vertical de 1.8 mm
  [0, 4.75], // chaflán superior de 2.15 mm
];
export const BIN_FOOT_HEIGHT = 4.75;

// Labio apilable: hueco en lo alto de la caja donde encaja el pie de otra.
// [inset desde el borde exterior, altura sobre la parte superior de la pared].
export const LIP_PROFILE = [
  [2.6, 0], // abajo: el labio sobresale 2.6 mm hacia dentro
  [1.9, 0.7],
  [1.9, 2.5],
  [0, 4.4], // arriba: arista en el borde exterior
];
export const LIP_HEIGHT = 4.4;
