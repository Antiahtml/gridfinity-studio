// Impresoras predefinidas: tamaño útil de la cama en X × Y (mm).
// Bambu Lab: datos de bambulab.com/en/compare y las fichas técnicas oficiales
// (consultado en diciembre de 2026). En las de doble boquilla se usa el
// volumen con una sola boquilla, que es como se imprime una rejilla.

export const PRINTER_GROUPS = [
  {
    label: 'Bambu Lab · serie A',
    printers: [
      { id: 'bambu-a1-mini', name: 'Bambu Lab A1 mini', x: 180, y: 180 },
      { id: 'bambu-a1', name: 'Bambu Lab A1', x: 256, y: 256 },
      { id: 'bambu-a2l', name: 'Bambu Lab A2L', x: 330, y: 320 },
    ],
  },
  {
    label: 'Bambu Lab · serie P',
    printers: [
      { id: 'bambu-p1p', name: 'Bambu Lab P1P', x: 256, y: 256 },
      { id: 'bambu-p1s', name: 'Bambu Lab P1S', x: 256, y: 256 },
      { id: 'bambu-p2s', name: 'Bambu Lab P2S', x: 256, y: 256 },
      { id: 'bambu-p3c', name: 'Bambu Lab P3C', x: 256, y: 256 },
    ],
  },
  {
    label: 'Bambu Lab · serie X',
    printers: [
      { id: 'bambu-x1c', name: 'Bambu Lab X1 Carbon', x: 256, y: 256 },
      { id: 'bambu-x1e', name: 'Bambu Lab X1E', x: 256, y: 256 },
      { id: 'bambu-x2d', name: 'Bambu Lab X2D', x: 256, y: 256, note: 'boquilla principal' },
    ],
  },
  {
    label: 'Bambu Lab · serie H',
    printers: [
      { id: 'bambu-h2s', name: 'Bambu Lab H2S', x: 340, y: 320 },
      { id: 'bambu-h2d', name: 'Bambu Lab H2D', x: 325, y: 320, note: 'una boquilla' },
      { id: 'bambu-h2d-pro', name: 'Bambu Lab H2D Pro', x: 325, y: 320, note: 'una boquilla' },
      { id: 'bambu-h2c', name: 'Bambu Lab H2C', x: 325, y: 320, note: 'boquilla izquierda' },
      { id: 'bambu-h3c', name: 'Bambu Lab H3C', x: 330, y: 320 },
    ],
  },
  {
    label: 'Otras marcas',
    printers: [
      { id: 'prusa-mk4', name: 'Prusa MK4 / MK3', x: 250, y: 210 },
      { id: 'prusa-mini', name: 'Prusa MINI', x: 180, y: 180 },
      { id: 'voron-350', name: 'Voron 350 / Prusa XL', x: 350, y: 350 },
      { id: 'ender-3', name: 'Creality Ender 3', x: 220, y: 220 },
    ],
  },
];

export const PRINTERS = PRINTER_GROUPS.flatMap((g) => g.printers);
export const DEFAULT_PRINTER = 'bambu-a1';

export function findPrinter(id) {
  return PRINTERS.find((p) => p.id === id) ?? null;
}

/** Texto de la opción en el selector. */
export function printerLabel(p) {
  return `${p.name} (${p.x} × ${p.y}${p.note ? `, ${p.note}` : ''})`;
}

/**
 * Las versiones anteriores guardaban la impresora como "256x256".
 * Devuelve un id válido o 'custom'.
 */
export function migratePrinterId(saved, bedX, bedY) {
  if (findPrinter(saved)) return saved;
  if (saved === 'custom') return 'custom';
  const legacy = { '256x256': 'bambu-a1', '180x180': 'bambu-a1-mini', '250x210': 'prusa-mk4', '350x350': 'voron-350', '220x220': 'ender-3' };
  const id = legacy[saved];
  if (id && findPrinter(id).x === bedX && findPrinter(id).y === bedY) return id;
  return saved == null ? DEFAULT_PRINTER : 'custom';
}
