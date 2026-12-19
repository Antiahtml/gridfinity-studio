// Convierte los catálogos de discos externos en src/core/hdd-catalog.js:
//  - data/catalogo_hdd_externos_2005_2026.md (discos duros, HDD)
//  - data/catalogo_ssd_externos_2005_2026.md (SSD)
// Uso: node scripts/build-hdd-catalog.mjs

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (f) => readFileSync(`${root}data/${f}`, 'utf8');
const IMAGE = /\.(jpe?g|png|webp|gif)([?#].*)?$/i;
const num = (t) => Number(t.trim().replace(/\*/g, '').replace(',', '.'));
const clean = (t) => t.trim().replace(/\s+/g, ' ');
const BRANDS = { 'Western Digital': 'WD' }; // mismo nombre en los dos catálogos

// ---------- HDD: tabla con ids y enlaces por referencia ([S001], [F001]…) ----------
function parseHdd(md) {
  const links = Object.fromEntries([...md.matchAll(/^\[([SFC]\d+)\]:\s*(\S+)/gm)].map((m) => [m[1], m[2]]));
  const rows = [];
  let brand = null;
  for (const line of md.split('\n')) {
    const h = /^### (.+)$/.exec(line);
    if (h) { brand = h[1].trim(); continue; }
    if (!line.startsWith('| HDD-') || !brand) continue;
    const c = line.split('|').slice(1, -1).map((x) => x.trim());
    const [id, model, years, cap, dims, photo, src, note] = c;
    const [l, w, t] = dims.split('×').map((x) => x.trim());
    const sId = /\[(S\d+)\]/.exec(src)?.[1];
    // foto: «[Imagen][F…]» es un archivo de imagen; «Foto en ficha» y «Galería»
    // son páginas donde se ve. «[origen][C…]» es la página de la imagen.
    const fUrl = links[/\[(F\d+)\]/.exec(photo)?.[1]] ?? null;
    const cUrl = links[/\[(C\d+)\]/.exec(photo)?.[1]] ?? null;
    const isImg = /\[Imagen\]/.test(photo) && fUrl && IMAGE.test(fUrl);
    const base = {
      id, media: 'hdd', brand: BRANDS[brand] ?? brand, model: clean(model), years: clean(years), l: num(l), w: num(w),
      kind: /^Sobremesa/i.test(note) ? 'desktop' : 'portable',
      note: clean(note), src: sId ? links[sId] ?? null : null,
      img: isImg ? fUrl : null,
      photo: isImg ? cUrl : fUrl,
    };
    if (/variable/i.test(t)) {
      // grosor según versión: una fila por grosor publicado
      const ts = (/:\s*([\d/,\s]+)\s*mm/.exec(cap)?.[1] ?? '').split('/').map(num).filter(Number.isFinite);
      ts.forEach((v, i) => rows.push({ ...base, id: `${id}${'abcdefgh'[i]}`, cap: `Versión de ${String(v).replace('.', ',')} mm`, t: v }));
    } else {
      rows.push({ ...base, cap: clean(cap), t: num(t) });
    }
  }
  return rows;
}

// ---------- SSD: tabla sin ids, con enlaces en línea ----------
function parseSsd(md) {
  const rows = [];
  let brand = null;
  const link = (cell, label) => new RegExp(`\\[${label}[^\\]]*\\]\\((\\S+?)\\)`).exec(cell)?.[1] ?? null;
  for (const line of md.split('\n')) {
    const h = /^### (.+)$/.exec(line);
    if (h) { brand = h[1].trim(); continue; }
    if (!brand || !line.startsWith('| ') || line.startsWith('| Modelo') || line.startsWith('|---')) continue;
    const c = line.split(' | ').map((x) => x.replace(/^\|\s*|\s*\|$/g, '').trim());
    if (c.length < 7) continue;
    const [model, years, cap, dims, src, photo, note] = c;
    const [l, w, t] = dims.split('×').map(num);
    const img = link(photo, 'Imagen directa');
    // marcada como «Imagen directa»: se acepta aunque la dirección no acabe en .jpg
    // (CDN de fabricantes); si no carga, la web pone el dibujo
    const isImg = !!img;
    const n = note === '—' ? '' : clean(note);
    rows.push({
      id: `SSD-${String(rows.length + 1).padStart(3, '0')}`, media: 'ssd', brand: BRANDS[brand] ?? brand,
      model: clean(model), years: clean(years), l, w,
      kind: /sobremesa|desktop|desk drive/i.test(`${model} ${n}`) || l >= 150 ? 'desktop' : 'portable',
      note: n, src: link(src, 'Ficha'),
      img: isImg ? img : null,
      photo: isImg ? link(photo, 'Página de la imagen') ?? link(photo, 'Ficha visual') : link(photo, 'Foto') ?? link(photo, 'Ficha visual'),
      cap: clean(cap), t,
    });
  }
  return rows;
}

const rows = [...parseHdd(read('catalogo_hdd_externos_2005_2026.md')), ...parseSsd(read('catalogo_ssd_externos_2005_2026.md'))];
// medidas de mayor a menor, por si alguna fila viene en otro orden
for (const r of rows) [r.l, r.w, r.t] = [r.l, r.w, r.t].sort((a, b) => b - a);
const bad = rows.filter((r) => ![r.l, r.w, r.t].every((v) => Number.isFinite(v) && v > 0));
if (bad.length) throw new Error(`Medidas no válidas: ${bad.map((r) => r.id).join(', ')}`);

const out = `// Generado por scripts/build-hdd-catalog.mjs a partir de
// data/catalogo_hdd_externos_2005_2026.md y data/catalogo_ssd_externos_2005_2026.md.
// No editar a mano.
//
// Medidas exteriores de la carcasa en mm, de mayor a menor:
// l = largo, w = ancho, t = grosor. media: 'hdd' | 'ssd'. kind: 'portable' | 'desktop'.
// src = ficha técnica; img = archivo de imagen (si lo hay); photo = página
// donde se ve la foto (la de origen de img, o la ficha/galería).

export const HDD_CATALOG = ${JSON.stringify(rows, null, 0).replace(/\},\{/g, '},\n  {').replace(/^\[\{/, '[\n  {').replace(/\}\]$/, '},\n]')};
`;
writeFileSync(`${root}src/core/hdd-catalog.js`, out);
const count = (m) => rows.filter((r) => r.media === m);
console.log(`HDD: ${count('hdd').length} filas · SSD: ${count('ssd').length} filas (${count('ssd').filter((r) => r.img).length} con imagen, ${count('ssd').filter((r) => r.kind === 'desktop').length} de sobremesa) · ${new Set(rows.map((r) => r.brand)).size} marcas`);
