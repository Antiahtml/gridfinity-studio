// Campos de altura que se escriben en mm aunque por dentro se guarden en
// unidades Gridfinity de 7 mm. Llevan data-unit="7": se muestran en mm y lo
// que se escribe se redondea a la unidad más cercana (al salir del campo se
// corrige el número a ese múltiplo de 7).

export const isUnitField = (el) => !!el?.dataset?.unit;

/** Valor que se muestra (mm) a partir del guardado (unidades). */
export function unitToField(el, units) {
  return Math.round(units * Number(el.dataset.unit) * 100) / 100;
}

/** Unidades a partir de lo escrito en mm (null si no es un número). */
export function fieldToUnit(el) {
  const v = parseFloat(el.value);
  if (!Number.isFinite(v)) return null;
  const step = Number(el.dataset.unit);
  const lo = parseFloat(el.min) / step, hi = parseFloat(el.max) / step;
  let u = Math.round(v / step);
  if (Number.isFinite(lo)) u = Math.max(lo, u);
  if (Number.isFinite(hi)) u = Math.min(hi, u);
  return u;
}

/** Al terminar de escribir, el campo muestra el múltiplo de 7 que se ha usado. */
export function snapUnitFields(form) {
  form.addEventListener('change', (e) => {
    const el = e.target;
    if (!isUnitField(el)) return;
    const u = fieldToUnit(el);
    if (u !== null) el.value = unitToField(el, u);
  });
}
