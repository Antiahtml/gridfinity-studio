// Formas preparadas para equipo fotográfico: cámaras y objetivos.
//
// Cada forma se describe con las medidas reales del objeto y una orientación:
//  - Cámara vertical: de pie, apoyada en su base. Se ve desde arriba el cuerpo,
//    la empuñadura (que sobresale hacia delante) y, si lo lleva, el objetivo.
//  - Cámara horizontal: tumbada boca arriba (pantalla abajo). Se ve el frontal:
//    el cuerpo, la joroba del visor y el objetivo mirando hacia arriba.
//  - Objetivo vertical: de pie sobre la montura; «vertical-front», de pie sobre
//    el frontal. El hueco va en escalones que siguen sus diámetros.
//  - Objetivo horizontal: tumbado, en una cuna redonda con el perfil de cada tramo.
//
// Coordenadas locales: centro del cuerpo en el origen, X hacia la derecha e
// Y hacia el fondo de la caja (el frontal de la cámara mira hacia -Y).
// Izquierda y derecha son siempre las de quien mira la cámara DE FRENTE, que es
// como se ve al guardarla: de pie desde arriba con el frontal hacia ti, o
// tumbada boca arriba. Así la empuñadura queda a la izquierda.

export const ORIENTATIONS = {
  vertical: 'Vertical',
  'vertical-front': 'Vertical (frontal abajo)',
  horizontal: 'Horizontal',
};

export const PHOTO_TYPES = {
  camera: 'Cámara',
  lens: 'Objetivo',
};

/**
 * Medidas de cámara. `letter` es la cota que la señala en el plano.
 * `views` dice en qué vista se dibuja.
 */
export const CAMERA_FIELDS = {
  w: { letter: 'A', label: 'Ancho', help: 'De lado a lado, sin correas.' },
  h: { letter: 'B', label: 'Alto', help: 'De la base a lo alto del cuerpo o del visor, sin diales ni zapata (esos se añaden aparte).' },
  bd: { letter: 'C', label: 'Fondo del cuerpo', help: 'De la pantalla a la montura, sin empuñadura ni objetivo.' },
  gd: { letter: 'D', label: 'Fondo con empuñadura', help: 'De la pantalla a lo más saliente de la empuñadura.' },
  gw: { letter: 'E', label: 'Ancho de la empuñadura', help: 'Lo que ocupa la empuñadura de lado.' },
  pw: { letter: 'F', label: 'Ancho del visor', help: 'Ancho de la joroba del visor o del prisma (0 si no tiene).' },
  ph: { letter: 'G', label: 'Alto del visor', help: 'Cuánto sobresale la joroba por encima del cuerpo (0 si no tiene).' },
  mx: { letter: 'H', label: 'Posición de la montura', help: 'Del centro del cuerpo al centro de la montura, mirando la cámara de frente (negativo = hacia la empuñadura, a la izquierda).' },
  ld: { letter: 'I', label: 'Ø del objetivo montado', help: 'Diámetro mayor del objetivo que va puesto (0 si se guarda sin objetivo).' },
  ll: { letter: 'J', label: 'Largo del objetivo montado', help: 'Desde la cara del cuerpo hasta el frontal del objetivo.' },
  my: { letter: 'K', label: 'Altura de la montura', help: 'De la base al centro de la montura (o del objetivo), mirando la cámara de frente.' },
};

/**
 * Distancias del borde del objetivo (o de la montura, si no lleva objetivo) a
 * los lados de la cámara vista de frente: lo que se mide con un pie de rey.
 *   gl: lado izquierdo (empuñadura) → borde izquierdo del objetivo
 *   gr: borde derecho del objetivo → lado derecho
 *   gb: base → borde de abajo del objetivo
 *   gt: borde de arriba del objetivo → lo más alto de la cámara
 * Pueden ser negativas si el objetivo es más grande que el cuerpo.
 */
export const LENS_GAPS = {
  gl: 'Del lado izquierdo al borde del objetivo',
  gr: 'Del borde del objetivo al lado derecho',
  gb: 'De la base al borde de abajo del objetivo',
  gt: 'Del borde de arriba del objetivo a lo alto de la cámara',
};

/** Diámetro del círculo de la vista frontal: el objetivo o, sin él, la montura. */
export function mountDiameter(s) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0), ld = Math.max(0, Number(s.ld) || 0);
  return ld > 0 ? ld : Math.min(h * 0.55, w * 0.45);
}

export function lensGaps(s) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0);
  const mx = Math.max(-w / 2, Math.min(w / 2, Number(s.mx) || 0));
  const my = mountHeight(s), D = mountDiameter(s);
  return { gl: w / 2 + mx - D / 2, gr: w / 2 - mx - D / 2, gb: my - D / 2, gt: h - my - D / 2 };
}

/** Coloca el objetivo para que una de sus distancias al borde valga `v` (cambia mx o my). */
export function setLensGap(s, key, v) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0), D = mountDiameter(s);
  const r = (x) => Math.round(x * 10) / 10;
  if (key === 'gl') s.mx = r(Math.max(-w / 2, Math.min(w / 2, v + D / 2 - w / 2)));
  else if (key === 'gr') s.mx = r(Math.max(-w / 2, Math.min(w / 2, w / 2 - D / 2 - v)));
  else if (key === 'gb') s.my = r(Math.max(0, Math.min(h, v + D / 2)));
  else if (key === 'gt') s.my = r(Math.max(0, Math.min(h, h - D / 2 - v)));
}

/**
 * Cuerpo abombado: muchas cámaras no son cajas rectas sino que sus caras se
 * curvan. Las medidas A, B y C son siempre las máximas (las del pie de rey en
 * lo más gordo) y cada abombado dice cuánto «entra» esa cara en sus extremos
 * respecto a su centro. 0 = cara recta.
 *   cf: cara delantera, cb: trasera, cl: lado izquierdo, cr: lado derecho
 *       (se ven desde arriba)
 *   ct: parte de arriba (se ve de frente: más baja en los extremos)
 */
export const BODY_BULGES = {
  cf: { name: 'Delante', label: 'Abombado de la cara delantera', help: 'Cuánto menos fondo tiene la cámara en los extremos que en el centro, por delante.' },
  cb: { name: 'Detrás', label: 'Abombado de la trasera', help: 'Lo mismo por detrás (la pantalla).' },
  cl: { name: 'Izquierda', label: 'Abombado del lado izquierdo', help: 'Cuánto entra el lado izquierdo (el de la empuñadura) en las esquinas, visto desde arriba.' },
  cr: { name: 'Derecha', label: 'Abombado del lado derecho', help: 'Lo mismo en el lado derecho.' },
  ct: { name: 'Arriba', label: 'Abombado de la parte de arriba', help: 'Cuánto más baja es la cámara en los extremos que en el centro, vista de frente.' },
};

/** Abombados de una cámara, limitados para que el contorno no se cruce. */
export function bodyBulges(s) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0), bd = Math.max(0, Number(s.bd) || 0);
  const ph = Math.min(Math.max(0, Number(s.ph) || 0), h * 0.6);
  const v = (k, lim) => Math.max(0, Math.min(Number(s[k]) || 0, lim));
  return { f: v('cf', bd * 0.45), b: v('cb', bd * 0.45), l: v('cl', w * 0.45), r: v('cr', w * 0.45), t: v('ct', (h - ph) * 0.45) };
}

/** Cuánto queda la cara delantera por detrás de su punto más adelantado, a la altura x (del centro). */
export function frontRecess(s, x) {
  const w = Math.max(0, Number(s.w) || 0);
  return w ? bodyBulges(s).f * Math.min(1, ((2 * x) / w) ** 2) : 0;
}

/**
 * La forma del cuerpo en medidas de pie de rey: lo que mide la cámara en sus
 * extremos (A, B y C son lo que mide en lo más gordo).
 *   we: ancho junto a la cara delantera y la trasera
 *   ds: fondo junto a los laterales
 *   he: alto del cuerpo en los extremos (sin el visor)
 */
export const BODY_CALIPER = {
  we: { name: 'Ancho en los extremos', help: 'Ancho de la cámara medido junto a la cara delantera (o la trasera), donde los lados ya se han curvado.' },
  ds: { name: 'Fondo en los laterales', help: 'Fondo de la cámara medido junto al lado izquierdo o el derecho, donde las caras ya se han curvado.' },
  he: { name: 'Alto en los extremos', help: 'Alto del cuerpo (sin el visor) medido junto a un lateral, si la parte de arriba es curva.' },
};

export function bodyCaliper(s) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0), bd = Math.max(0, Number(s.bd) || 0);
  const ph = Math.min(Math.max(0, Number(s.ph) || 0), h * 0.6);
  const b = bodyBulges(s);
  const r1 = (v) => Math.round(v * 10) / 10;
  return { we: r1(w - b.l - b.r), ds: r1(bd - b.f - b.b), he: r1(h - ph - b.t) };
}

/**
 * Da forma al cuerpo a partir de una medida de pie de rey. `split` dice qué
 * caras se curvan: para el ancho, 'both' | 'left' | 'right'; para el fondo,
 * 'front' | 'back' | 'both'.
 */
export function setBodyCaliper(s, key, v, split) {
  const w = Math.max(0, Number(s.w) || 0), h = Math.max(0, Number(s.h) || 0), bd = Math.max(0, Number(s.bd) || 0);
  const ph = Math.min(Math.max(0, Number(s.ph) || 0), h * 0.6);
  const r1 = (x) => Math.round(Math.max(0, x) * 10) / 10;
  const put = (k, x) => { if (x > 0) s[k] = r1(x); else delete s[k]; };
  if (key === 'we') {
    const diff = Math.min(Math.max(0, w - v), w * (split === 'both' || !split ? 0.9 : 0.45));
    put('cl', split === 'right' ? 0 : split === 'left' ? diff : diff / 2);
    put('cr', split === 'left' ? 0 : split === 'right' ? diff : diff / 2);
  } else if (key === 'ds') {
    const diff = Math.min(Math.max(0, bd - v), bd * (split === 'both' ? 0.9 : 0.45));
    put('cf', split === 'back' ? 0 : split === 'front' ? diff : diff / 2);
    put('cb', split === 'front' ? 0 : split === 'back' ? diff : diff / 2);
  } else if (key === 'he') {
    put('ct', Math.min(Math.max(0, h - ph - v), (h - ph) * 0.45));
  }
  return s;
}

export const hasBulge = (b) => b.f > 0 || b.b > 0 || b.l > 0 || b.r > 0 || (b.t ?? 0) > 0;

/**
 * Contorno de un rectángulo redondeado de w × d centrado, con las caras
 * abombadas: f (−y), b (+y), l (−x), r (+x). Cada cara es una parábola que
 * llega a su medida máxima en el centro y entra `f`, `b`… en los extremos.
 * Antihorario, en coordenadas locales.
 */
export function bulgedOutline(w, d, rad, { f = 0, b = 0, l = 0, r = 0 } = {}, n = 16) {
  const rr = Math.max(0, Math.min(rad || 0, w / 2 - 0.01, d / 2 - 0.01));
  const ax = w / 2 - rr, ay = d / 2 - rr;
  const pts = [];
  // cada esquina con su arco y, entre esquinas, el lado partido en n tramos (para poder curvarlo)
  const corners = [[1, -1, -Math.PI / 2], [1, 1, 0], [-1, 1, Math.PI / 2], [-1, -1, Math.PI]];
  for (let q = 0; q < 4; q++) {
    const [sx, sy, a0] = corners[q];
    const steps = rr > 0.01 ? 6 : 0;
    for (let i = 0; i <= steps; i++) {
      const a = a0 + (i / Math.max(1, steps)) * (Math.PI / 2);
      pts.push(rr > 0.01 ? [sx * ax + rr * Math.cos(a), sy * ay + rr * Math.sin(a)] : [sx * w / 2, sy * d / 2]);
    }
    const [nx, ny] = corners[(q + 1) % 4];
    const p0 = rr > 0.01 ? [sx * ax + rr * Math.cos(a0 + Math.PI / 2), sy * ay + rr * Math.sin(a0 + Math.PI / 2)] : [sx * w / 2, sy * d / 2];
    const p1 = rr > 0.01 ? [nx * ax + rr * Math.cos(corners[(q + 1) % 4][2]), ny * ay + rr * Math.sin(corners[(q + 1) % 4][2])] : [nx * w / 2, ny * d / 2];
    for (let i = 1; i < n; i++) pts.push([p0[0] + (p1[0] - p0[0]) * (i / n), p0[1] + (p1[1] - p0[1]) * (i / n)]);
  }
  if (!(f > 0 || b > 0 || l > 0 || r > 0)) return pts;
  return pts.map(([x, y]) => {
    const u = w ? (2 * x) / w : 0, v = d ? (2 * y) / d : 0;
    const sy = y < 0 ? f : b, sx = x < 0 ? l : r;
    return [x - Math.sign(x) * sx * v * v * Math.abs(u), y - Math.sign(y) * sy * u * u * Math.abs(v)];
  });
}

/**
 * Altura de la montura: de la base de la cámara al centro del objetivo. Si no
 * se ha indicado, en el centro del cuerpo (sin el visor).
 */
export function mountHeight(s) {
  const h = Math.max(0, Number(s.h) || 0);
  const ph = Math.min(Math.max(0, Number(s.ph) || 0), h * 0.6);
  const v = Number(s.my);
  return Number.isFinite(v) && s.my !== null && s.my !== '' ? Math.max(0, Math.min(h, v)) : (h - ph) / 2;
}

const CAMERA_BASE = { w: 130, h: 90, bd: 45, gd: 0, gw: 0, pw: 0, ph: 0, mx: 0, ld: 0, ll: 0, r: 6 };

/**
 * Añadidos que se pegan al cuerpo de la cámara. Los de arriba (dial,
 * disparador, zapata, saliente) se apoyan en la tapa superior —o encima del
 * visor si caen sobre él— y sobresalen `h`. La correa sale por un lateral.
 *
 * Medidas de cada añadido (mm):
 *  - from + e: desde dónde se mide la posición, mirando la cámara de frente:
 *    'left' / 'right' = del lateral izquierdo / derecho del cuerpo al borde
 *    más cercano del añadido; 'center' = del centro del cuerpo a su centro
 *    (negativo, a la izquierda). De ahí se calcula x (su centro, desde el
 *    centro del cuerpo), que es lo que usa la geometría.
 *  - y: centro, desde la trasera (pantalla) hacia delante
 *  - w: ancho (diámetro si es redondo) · d: fondo (solo los rectangulares)
 *  - h: lo que sobresale por arriba (en la correa, el alto de la anilla)
 *  - correa: side ('left'|'right'|'both'), z (altura desde la base) y
 *    out (lo que sobresalen la anilla y la tira de tela)
 */
export const ACCESSORY_TYPES = {
  strap: { name: 'Correa', help: 'Anilla y tira de tela para colgarla del cuello.', round: false },
  shoe: { name: 'Zapata', help: 'Zapata del flash, encima del visor.', round: false },
  shutter: { name: 'Disparador', help: 'Botón de disparo.', round: true },
  dial: { name: 'Dial', help: 'Dial de velocidad, ISO, rebobinado…', round: true },
  bump: { name: 'Saliente', help: 'Cualquier otra cosa que sobresalga por arriba: palanca, micrófono…', round: false },
  wheel: { name: 'Rueda trasera', help: 'Rueda o botón que sobresale por detrás, como la de pasar la película. Tumbada, se le hace un hueco más hondo debajo.', round: true, back: true },
};

/** Centro de un añadido (desde el centro del cuerpo) a partir de cómo se mide. */
export function accessoryX(from, e, aw, bodyW) {
  if (from === 'left') return -bodyW / 2 + e + aw / 2;
  if (from === 'right') return bodyW / 2 - e - aw / 2;
  return e;
}

/** Al revés: cómo se mide un añadido cuyo centro está en x. */
export function accessoryEdge(x, aw, bodyW, from = null) {
  const f = from ?? (x < -1 ? 'left' : x > 1 ? 'right' : 'center');
  const e = f === 'left' ? x - aw / 2 + bodyW / 2 : f === 'right' ? bodyW / 2 - x - aw / 2 : x;
  return { from: f, e: Math.round(e * 10) / 10 };
}

/** Añadido nuevo con medidas típicas, colocado según el cuerpo. */
export function newAccessory(t, cam = {}) {
  const w = Number(cam.w) || 120, h = Number(cam.h) || 80, bd = Number(cam.bd) || 40;
  const mx = Number(cam.mx) || 0;
  const back = Math.round(bd / 2);
  switch (t) {
    case 'strap': return { t, side: 'both', z: Math.round(h * 0.75), out: 14, w: 20, h: 10, y: back };
    case 'shoe': return { t, from: 'center', e: mx, y: back, w: 20, d: 18, h: 9 };
    // disparador y dial, en el lado de la empuñadura (a la izquierda de frente)
    case 'shutter': return { t, from: 'left', e: 11, y: Math.round(bd * 0.65), w: 10, h: 6 };
    case 'dial': return { t, from: 'left', e: 23, y: back, w: 26, h: 9 };
    // rueda de pasar la película: por detrás, en el lado derecho visto de frente
    case 'wheel': return { t, from: 'right', e: 12, y: 0, z: Math.round(h * 0.6), w: 18, h: 6 };
    default: return { t: 'bump', from: 'center', e: 0, y: back, w: 20, d: 14, h: 8 };
  }
}

/** Añadidos de una cámara, con números válidos. */
export function cameraAccessories(s) {
  if (!Array.isArray(s.acc)) return [];
  const num = (v, d, min = 0, max = 400) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) ? Number(v) : d));
  return s.acc.filter((a) => a && ACCESSORY_TYPES[a.t]).slice(0, 24).map((a) => {
    const base = newAccessory(a.t, s);
    const out = {
      t: a.t,
      y: num(a.y, base.y, -100, 400),
      w: num(a.w, base.w, 1),
      h: num(a.h, base.h, 0.5),
    };
    if (a.t === 'strap') {
      out.side = ['left', 'right', 'both'].includes(a.side) ? a.side : 'both';
      out.z = num(a.z, base.z);
      out.out = num(a.out, base.out, 1, 100);
    } else {
      if (a.t === 'wheel') out.z = num(a.z, base.z);
      if (!ACCESSORY_TYPES[a.t].round) out.d = num(a.d, base.d, 1);
      const bodyW = Number(s.w) || 0;
      if (['left', 'right', 'center'].includes(a.from) && Number.isFinite(Number(a.e))) {
        out.from = a.from;
        out.e = num(a.e, 0, -300, 300);
      } else if (Number.isFinite(Number(a.x))) {
        // diseños de antes: solo tenían el centro
        Object.assign(out, accessoryEdge(num(a.x, 0, -300, 300), out.w, bodyW));
      } else {
        out.from = base.from;
        out.e = base.e;
      }
      out.x = accessoryX(out.from, out.e, out.w, bodyW);
    }
    return out;
  });
}

/** Altura (desde la base) donde se apoya un añadido de arriba. */
export function accessoryBase(s, a) {
  const h = Number(s.h) || 0, ph = Math.min(Number(s.ph) || 0, h * 0.6), pw = Number(s.pw) || 0;
  const mx = Number(s.mx) || 0;
  const onHump = ph > 0 && pw > 0 && Math.abs(a.x - mx) < pw / 2;
  return onHump ? h : h - ph;
}

/** Repositorio básico de tipos de cámara, con medidas de partida orientativas. */
export const CAMERA_TYPES = {
  dslr: {
    name: 'Réflex (DSLR)',
    examples: 'Canon EOS 90D, Nikon D750…',
    values: { w: 140, h: 106, bd: 50, gd: 78, gw: 40, pw: 58, ph: 24, mx: 6, r: 8 },
  },
  mirrorless: {
    name: 'Sin espejo',
    examples: 'Sony A7, Canon EOS R, Nikon Z, Fujifilm X-T…',
    values: { w: 130, h: 94, bd: 45, gd: 68, gw: 35, pw: 48, ph: 18, mx: 10, r: 6 },
  },
  rangefinder: {
    name: 'Telemétrica / estilo clásico',
    examples: 'Leica M, Fujifilm X100, X-E…',
    values: { w: 138, h: 80, bd: 38, gd: 44, gw: 22, pw: 0, ph: 0, mx: 22, r: 6 },
  },
  compact: {
    name: 'Compacta',
    examples: 'Sony RX100, Ricoh GR, Canon G7 X…',
    values: { w: 105, h: 60, bd: 34, gd: 0, gw: 0, pw: 0, ph: 0, mx: 0, r: 6 },
  },
  film: {
    name: 'Analógica (réflex de carrete)',
    examples: 'Canon AE-1, Pentax K1000, Nikon FM, Olympus OM…',
    values: {
      w: 141, h: 92, bd: 48, gd: 0, gw: 0, pw: 52, ph: 30, mx: 0, r: 4,
      acc: [
        // de frente: el rebobinado a la derecha; velocidades, disparador y palanca a la izquierda
        { t: 'dial', from: 'right', e: 12, y: 24, w: 24, h: 13 }, // rebobinado
        { t: 'dial', from: 'left', e: 16, y: 24, w: 28, h: 9 }, // velocidades
        { t: 'shutter', from: 'left', e: 11, y: 32, w: 11, h: 7 },
        { t: 'bump', from: 'left', e: 2, y: 14, w: 30, d: 12, h: 6 }, // palanca de arrastre
        { t: 'shoe', from: 'center', e: 0, y: 24, w: 20, d: 18, h: 8 },
        { t: 'strap', side: 'both', z: 70, out: 14, w: 20, h: 10, y: 24 },
      ],
    },
  },
  action: {
    name: 'De acción',
    examples: 'GoPro, DJI Osmo Action, Insta360…',
    values: { w: 72, h: 51, bd: 34, gd: 0, gw: 0, pw: 0, ph: 0, mx: 0, r: 8 },
  },
  custom: {
    name: 'Personalizada',
    examples: 'Empieza por una caja y añade lo que lleve la tuya',
    values: { w: 120, h: 75, bd: 40, gd: 0, gw: 0, pw: 0, ph: 0, mx: 0, r: 5 },
  },
};

/** Tipos de objetivo con tramos de partida (de la montura al frontal). */
export const LENS_TYPES = {
  prime: { name: 'Fijo', examples: '35 mm, 50 mm, 85 mm…', sections: [[62, 10], [68, 45], [70, 15]] },
  pancake: { name: 'Pancake', examples: '20–40 mm muy plano', sections: [[60, 8], [64, 18]] },
  zoom: { name: 'Zoom estándar', examples: '24-70, 24-105, 18-55…', sections: [[62, 10], [80, 70], [86, 40]] },
  tele: { name: 'Teleobjetivo', examples: '70-200, 100-400…', sections: [[66, 12], [82, 100], [88, 60], [92, 30]] },
};

export function defaultCamera(kind = 'mirrorless') {
  const t = CAMERA_TYPES[kind] ?? CAMERA_TYPES.mirrorless;
  return { type: 'camera', kind, orient: 'vertical', ...CAMERA_BASE, ...structuredClone(t.values), acc: structuredClone(t.values.acc ?? []) };
}

export function defaultLens(kind = 'zoom') {
  const t = LENS_TYPES[kind] ?? LENS_TYPES.zoom;
  return withLensTotals({ type: 'lens', kind, orient: 'vertical', sections: t.sections.map(([d, len]) => ({ d, len })) });
}

/** Tramos de un objetivo (los antiguos, sin tramos, son un solo cilindro). */
export function lensSections(s) {
  if (Array.isArray(s.sections) && s.sections.length) {
    return s.sections.map((x) => ({ d: Math.max(0, Number(x.d) || 0), len: Math.max(0, Number(x.len) || 0) }));
  }
  return [{ d: Math.max(0, Number(s.d) || 0), len: Math.max(0, Number(s.len) || 0) }];
}

/**
 * Tramos del objetivo montado en una cámara, de la montura hacia fuera. Si la
 * cámara lleva tramos (lsec) se usan; si no, un solo tramo de I × J.
 * @returns {{d:number, len:number}[]}
 */
export function cameraLensSections(s) {
  if (Array.isArray(s.lsec) && s.lsec.length) {
    return s.lsec.map((x) => ({ d: Math.max(0, Number(x?.d) || 0), len: Math.max(0, Number(x?.len) || 0) })).filter((x) => x.d > 0 && x.len > 0);
  }
  const ld = Math.max(0, Number(s.ld) || 0), ll = Math.max(0, Number(s.ll) || 0);
  return ld > 0 && ll > 0 ? [{ d: ld, len: ll }] : [];
}

/** Pone a la cámara estos tramos de objetivo y deja I (Ø mayor) y J (largo total) a juego. */
export function setCameraLens(s, secs, name) {
  const clean = (secs ?? []).map((x) => ({ d: Math.max(1, Math.round((Number(x.d) || 0) * 10) / 10), len: Math.max(0.5, Math.round((Number(x.len) || 0) * 10) / 10) }));
  if (!clean.length) { s.ld = 0; s.ll = 0; delete s.lsec; delete s.lensName; return s; }
  s.lsec = clean;
  s.ld = Math.max(...clean.map((x) => x.d));
  s.ll = Math.round(clean.reduce((a, x) => a + x.len, 0) * 10) / 10;
  if (name !== undefined) { if (name) s.lensName = String(name).slice(0, 40); else delete s.lensName; }
  return s;
}

/** Rellena `d` (diámetro mayor) y `len` (largo total) a partir de los tramos. */
export function withLensTotals(s) {
  const secs = lensSections(s);
  return { ...s, d: Math.max(0, ...secs.map((x) => x.d)), len: secs.reduce((a, x) => a + x.len, 0) };
}

/** Tramos de abajo arriba según cómo está de pie el objetivo. */
function lensFromBottom(s) {
  const secs = lensSections(s);
  return s.orient === 'vertical-front' ? secs.reverse() : secs;
}

/**
 * Hueco escalonado de un objetivo de pie: para cada nivel, el diámetro que
 * hace falta para meterlo desde arriba (el mayor de todo lo que queda por
 * debajo). Cada escalón va de `z0` (desde el fondo del hueco) hasta arriba.
 * @returns {{z0:number, d:number}[]}
 */
export function lensSteps(s, depth = s.depth) {
  const steps = [];
  let z = 0, max = 0;
  for (const sec of lensFromBottom(s)) {
    if (z >= depth) break;
    if (sec.d > max) {
      max = sec.d;
      steps.push({ z0: z, d: max });
    }
    z += sec.len;
  }
  return steps;
}

// ---------- objetivo tumbado sobre sillas (ahorra filamento) ----------
//
// En vez de tallar la cuna en un bloque macizo, el objetivo descansa sobre
// unas pocas «sillas»: paredes transversales con una muesca redonda del
// diámetro del tramo que tocan. Dos topes en los extremos impiden que se
// deslice. Cada silla: `at` (de la montura al centro de la silla) y `t`
// (grosor).

export const SADDLE_T = 12; // grosor por defecto de una silla
export const STOP_T = 5; // grosor de los topes
export const STOP_GAP = 0.5; // separación entre el objetivo y cada tope

/** ¿Este objetivo va sobre sillas? (solo tumbado) */
export const usesSaddles = (s) => s?.type === 'lens' && s.orient === 'horizontal' && s.support === 'saddles';

/** Dos sillas cerca de los extremos (o una si es muy corto). */
export function defaultSaddles(s) {
  const total = withLensTotals(s).len;
  const t = SADDLE_T;
  if (total < 3.5 * t) return [{ at: Math.round(total / 2), t: Math.min(t, total) }];
  const at = Math.round(Math.max(t / 2 + 2, total * 0.16));
  return [{ at, t }, { at: Math.round(total - at), t }];
}

/** Sillas válidas: dentro del largo del objetivo, como mucho 6. */
export function lensSaddles(s) {
  const total = withLensTotals(s).len;
  const list = Array.isArray(s.saddles) && s.saddles.length ? s.saddles : defaultSaddles(s);
  return list.slice(0, 6).map((x) => {
    const t = Math.min(Math.max(3, Number(x?.t) || SADDLE_T), Math.max(3, total));
    const at = Math.min(Math.max(t / 2, Number(x?.at) || 0), Math.max(t / 2, total - t / 2));
    return { at: Math.round(at * 10) / 10, t: Math.round(t * 10) / 10 };
  });
}

/** Diámetro del tramo en una posición (mm desde la montura). */
export function lensDiameterAt(s, at) {
  let x = 0;
  for (const sec of lensSections(s)) {
    if (at <= x + sec.len) return sec.d;
    x += sec.len;
  }
  return lensSections(s).at(-1)?.d ?? 0;
}

/** Qué topes lleva: `stops` puede ser true/false (los dos) o { mount, front }. */
export function stopEnds(s) {
  const v = s?.stops;
  if (v === false) return { mount: false, front: false };
  if (v && typeof v === 'object') return { mount: v.mount !== false, front: v.front !== false };
  return { mount: true, front: true };
}

/** Topes de los extremos: ancho y diámetro del tramo de cada punta. */
export function lensStops(s) {
  if (!usesSaddles(s)) return [];
  const ends = stopEnds(s);
  if (!ends.mount && !ends.front) return [];
  const secs = lensSections(s).filter((x) => x.len > 0);
  if (!secs.length) return [];
  const total = secs.reduce((a, x) => a + x.len, 0);
  return [
    { end: 'mount', x0: -total / 2 - STOP_GAP - STOP_T, x1: -total / 2 - STOP_GAP, d: secs[0].d },
    { end: 'front', x0: total / 2 + STOP_GAP, x1: total / 2 + STOP_GAP + STOP_T, d: secs.at(-1).d },
  ].filter((st) => ends[st.end]).map((st) => ({ ...st, w: Math.min(50, Math.max(14, st.d * 0.6)) }));
}

/** Profundidad de hueco recomendada para una forma de fotografía. */
export function defaultPhotoDepth(s) {
  const round = (v) => Math.round(v * 2) / 2;
  if (s.type === 'lens') {
    const t = withLensTotals(s);
    return s.orient === 'horizontal' ? round(t.d * 0.6) : round(Math.min(t.len * 0.5, 60));
  }
  // de pie basta con sujetar la base; tumbada, que quede bien metida
  return s.orient === 'horizontal' ? round(s.bd * 0.75) : round(Math.min(30, s.h * 0.35));
}

/** Texto corto con las medidas, para la lista. */
export function photoSummary(s, fmt = (v) => String(v)) {
  const o = (ORIENTATIONS[s.orient] ?? '').toLowerCase();
  if (s.type === 'lens') {
    const t = withLensTotals(s);
    const n = lensSections(s).length;
    const sup = usesSaddles(s) ? ` sobre ${lensSaddles(s).length} silla${lensSaddles(s).length > 1 ? 's' : ''}` : '';
    return `Ø ${fmt(t.d)} × ${fmt(t.len)} mm${n > 1 ? ` · ${n} tramos` : ''} · ${o}${sup}`;
  }
  const kind = CAMERA_TYPES[s.kind]?.name ?? 'Cámara';
  const nsec = cameraLensSections(s).length;
  const lens = s.ld > 0 && s.ll > 0 ? ` + ${s.lensName ? `«${s.lensName}»` : 'objetivo'} Ø ${fmt(s.ld)}${nsec > 1 ? ` (${nsec} tramos)` : ''}` : '';
  const n = cameraAccessories(s).length;
  const extras = n ? ` · ${n} añadido${n > 1 ? 's' : ''}` : '';
  return `${kind} · ${fmt(s.w)} × ${fmt(s.h)} × ${fmt(Math.max(s.bd, s.gd || 0))} mm${lens}${extras} · ${o}`;
}

/**
 * Piezas del contorno en coordenadas locales: lista de rectángulos redondeados
 * y círculos que, unidos, forman la huella del objeto vista desde arriba.
 * @returns {({kind:'rect',x0:number,y0:number,x1:number,y1:number,r:number}|{kind:'circle',cx:number,cy:number,d:number})[]}
 */
export function photoParts(s) {
  const pos = (v) => Math.max(0, Number(v) || 0);
  if (s.type === 'lens') {
    if (s.orient === 'horizontal') {
      // tumbado: cada tramo es un rectángulo de su diámetro, de la montura (izquierda) al frontal
      const secs = lensSections(s);
      const total = secs.reduce((a, x) => a + x.len, 0);
      let x = -total / 2;
      const parts = secs.filter((sec) => sec.len > 0).map((sec) => {
        const part = { kind: 'rect', x0: x, y0: -sec.d / 2, x1: x + sec.len, y1: sec.d / 2, r: 0 };
        x += sec.len;
        return part;
      });
      // sobre sillas, los topes de los extremos también ocupan sitio
      for (const st of lensStops(s)) parts.push({ kind: 'rect', x0: st.x0 - 0.01, y0: -st.w / 2, x1: st.x1 + 0.01, y1: st.w / 2, r: 0 });
      return parts;
    }
    // de pie: la boca del hueco es el escalón más ancho
    const steps = lensSteps(s, s.depth ?? Infinity);
    const d = steps.length ? steps[steps.length - 1].d : 0;
    return [{ kind: 'circle', cx: 0, cy: 0, d }];
  }
  const w = pos(s.w), h = pos(s.h), bd = pos(s.bd), gd = pos(s.gd), gw = Math.min(pos(s.gw), w);
  const pw = Math.min(pos(s.pw), w), ph = Math.min(pos(s.ph), h * 0.6);
  const ld = pos(s.ld), ll = pos(s.ll), r = pos(s.r);
  const mx = Math.max(-w / 2, Math.min(w / 2, Number(s.mx) || 0));
  const parts = [];
  if (s.orient === 'horizontal') {
    // tumbada boca arriba: se ve el frontal (Y = alto). La joroba del visor va
    // sobre la montura; el objetivo mira hacia arriba y solo ocupa si es más ancho.
    const top = h / 2;
    const fmx = mx;
    const { t: bt } = bodyBulges(s);
    if (bt > 0) {
      // la parte de arriba curvada: solo se curva esa cara (la base queda plana)
      const bh = h - ph;
      parts.push({ kind: 'poly', pts: bulgedOutline(w, bh, r, { b: bt }).map(([x, y]) => [x, y - h / 2 + bh / 2]) });
      if (ph > 0 && pw > 0) parts.push({ kind: 'rect', x0: fmx - pw / 2, y0: top - ph - r - bt, x1: fmx + pw / 2, y1: top, r: Math.min(r, 4) });
    } else if (ph > 0 && pw > 0) {
      parts.push({ kind: 'rect', x0: -w / 2, y0: -h / 2, x1: w / 2, y1: top - ph, r });
      parts.push({ kind: 'rect', x0: fmx - pw / 2, y0: top - ph - r, x1: fmx + pw / 2, y1: top, r: Math.min(r, 4) });
    } else {
      parts.push({ kind: 'rect', x0: -w / 2, y0: -h / 2, x1: w / 2, y1: top, r });
    }
    if (ld > 0) parts.push({ kind: 'circle', cx: fmx, cy: -h / 2 + mountHeight(s), d: ld });
    return parts.concat(accessoryParts(s, w, h, bd, r));
  }
  const bulge = bodyBulges(s);
  if (bulge.f > 0 || bulge.b > 0 || bulge.l > 0 || bulge.r > 0) parts.push({ kind: 'poly', pts: bulgedOutline(w, bd, r, bulge) });
  else parts.push({ kind: 'rect', x0: -w / 2, y0: -bd / 2, x1: w / 2, y1: bd / 2, r });
  // la empuñadura (a la izquierda vista de frente) sobresale hacia delante desde la trasera
  if (gd > bd && gw > 0) parts.push({ kind: 'rect', x0: -w / 2, y0: bd / 2 - gd, x1: -w / 2 + gw, y1: bd / 2, r });
  // objetivo montado, saliendo por delante
  // (si la cara delantera se curva, entra hasta donde está la cara a esa altura)
  const edge = w ? Math.min(1, (Math.max(Math.abs(mx - ld / 2), Math.abs(mx + ld / 2)) * 2 / w) ** 2) : 0;
  if (ld > 0 && ll > 0) {
    // cada tramo, de la montura hacia delante; el primero entra en el cuerpo
    let yFace = -bd / 2 + frontRecess(s, mx);
    cameraLensSections(s).forEach((sec, i) => {
      const y1 = i === 0 ? -bd / 2 + bulge.f * edge + Math.min(r, bd / 2) : yFace + 0.01;
      parts.push({ kind: 'rect', x0: mx - sec.d / 2, y0: yFace - sec.len, x1: mx + sec.d / 2, y1, r: Math.min(3, sec.d / 4) });
      yFace -= sec.len;
    });
  }
  return parts.concat(accessoryParts(s, w, h, bd, r));
}

/**
 * Partes que necesitan un hueco más hondo que el resto: las ruedas traseras de
 * una cámara tumbada (boca arriba, la rueda queda por debajo de la trasera).
 * En coordenadas locales, como photoParts; `extra` = cuánto más hondo.
 * @returns {{kind:'circle', cx:number, cy:number, d:number, extra:number}[]}
 */
export function photoDeepParts(s) {
  if (s.type !== 'camera' || s.orient !== 'horizontal') return [];
  const h = Math.max(0, Number(s.h) || 0);
  return cameraAccessories(s).filter((a) => a.t === 'wheel')
    .map((a) => ({ kind: 'circle', cx: a.x, cy: -h / 2 + a.z, d: a.w, extra: a.h }));
}

/**
 * Lo que ocupan los añadidos en la huella. Solo cuentan los que quedan dentro
 * del hueco: de pie, las correas por debajo de la profundidad (los diales
 * quedan por encima); tumbada boca arriba, lo que está a menos profundidad
 * que el hueco contando desde la trasera.
 */
function accessoryParts(s, w, h, bd, r) {
  const depth = Number(s.depth) > 0 ? Number(s.depth) : Infinity;
  const lying = s.orient === 'horizontal';
  const parts = [];
  const lap = Math.max(1, r); // se mete un poco en el cuerpo para que se unan bien
  for (const a of cameraAccessories(s)) {
    if (a.t === 'strap') {
      const yc = bd / 2 - a.y; // desde la trasera → coordenada local
      if (lying ? a.y - a.w / 2 >= depth : a.z - a.h / 2 >= depth) continue;
      const sides = a.side === 'both' ? [-1, 1] : [a.side === 'left' ? -1 : 1];
      for (const sg of sides) {
        const x0 = sg > 0 ? w / 2 - lap : -w / 2 - a.out;
        const x1 = sg > 0 ? w / 2 + a.out : -w / 2 + lap;
        if (lying) parts.push({ kind: 'rect', x0, y0: -h / 2 + a.z - a.h / 2, x1, y1: -h / 2 + a.z + a.h / 2, r: 1 });
        else parts.push({ kind: 'rect', x0, y0: yc - a.w / 2, x1, y1: yc + a.w / 2, r: 1 });
      }
      continue;
    }
    if (a.t === 'wheel') {
      // de pie: sobresale por detrás (si queda dentro del hueco); tumbada,
      // queda debajo: ocupa su círculo y photoDeepParts le da un hueco más hondo
      if (lying) parts.push({ kind: 'circle', cx: a.x, cy: -h / 2 + a.z, d: a.w });
      else if (a.z - a.w / 2 < depth) parts.push({ kind: 'rect', x0: a.x - a.w / 2, y0: bd / 2 - lap, x1: a.x + a.w / 2, y1: bd / 2 + a.h, r: Math.min(2, a.w / 4) });
      continue;
    }
    if (!lying) continue; // de pie, lo de arriba queda fuera del hueco
    const d = ACCESSORY_TYPES[a.t].round ? a.w : a.d;
    if (a.y - d / 2 >= depth) continue;
    const base = -h / 2 + accessoryBase(s, a);
    parts.push({ kind: 'rect', x0: a.x - a.w / 2, y0: base - lap, x1: a.x + a.w / 2, y1: base + a.h, r: Math.min(1.5, a.w / 4) });
  }
  return parts;
}
