// Exportación a STL binario y 3MF.

import { zipSync, strToU8 } from 'fflate';

/** Traslada (y opcionalmente gira 90°) las posiciones para que la pieza empiece en (0,0,0). */
export function normalizePositions(positions, rotate = false) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  const out = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i += 3) {
    let x = positions[i], y = positions[i + 1];
    if (rotate) [x, y] = [-y, x];
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = positions[i + 2];
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (positions[i + 2] < minZ) minZ = positions[i + 2];
  }
  for (let i = 0; i < out.length; i += 3) {
    out[i] -= minX;
    out[i + 1] -= minY;
    out[i + 2] -= minZ;
  }
  return out;
}

/** STL binario a partir de posiciones e índices. */
export function toSTL(positions, indices, name = 'gridfinity') {
  const triCount = indices.length / 3;
  const buffer = new ArrayBuffer(84 + triCount * 50);
  const view = new DataView(buffer);
  const header = `gridfinity-studio ${name}`.slice(0, 80);
  for (let i = 0; i < header.length; i++) view.setUint8(i, header.charCodeAt(i) & 0x7f);
  view.setUint32(80, triCount, true);

  let o = 84;
  for (let t = 0; t < triCount; t++) {
    const a = indices[t * 3] * 3, b = indices[t * 3 + 1] * 3, c = indices[t * 3 + 2] * 3;
    const ux = positions[b] - positions[a], uy = positions[b + 1] - positions[a + 1], uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a], vy = positions[c + 1] - positions[a + 1], vz = positions[c + 2] - positions[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;
    for (const v of [nx, ny, nz]) { view.setFloat32(o, v, true); o += 4; }
    for (const idx of [a, b, c]) {
      view.setFloat32(o, positions[idx], true);
      view.setFloat32(o + 4, positions[idx + 1], true);
      view.setFloat32(o + 8, positions[idx + 2], true);
      o += 12;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return new Uint8Array(buffer);
}

const escapeXml = (s) => String(s).replace(/[<>&"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

/**
 * 3MF con un objeto por tipo de pieza, colocados en fila para que el
 * laminador los vea separados. Con `copies`, cada objeto aparece tantas
 * veces como indique su `count` (el laminador las ve como copias).
 * @param {{name:string, count?:number, positions:Float32Array, indices:Uint32Array}[]} objects posiciones ya normalizadas
 */
export function to3MF(objects, { copies = false, spacing = 10 } = {}) {
  const parts = [];
  const items = [];
  let offsetX = 0;
  objects.forEach((obj, i) => {
    const id = i + 1;
    const p = obj.positions;
    let maxX = 0, maxY = 0;
    const verts = [];
    for (let v = 0; v < p.length; v += 3) {
      verts.push(`<vertex x="${p[v].toFixed(4)}" y="${p[v + 1].toFixed(4)}" z="${p[v + 2].toFixed(4)}"/>`);
      if (p[v] > maxX) maxX = p[v];
      if (p[v + 1] > maxY) maxY = p[v + 1];
    }
    const tris = [];
    const ix = obj.indices;
    for (let t = 0; t < ix.length; t += 3) {
      tris.push(`<triangle v1="${ix[t]}" v2="${ix[t + 1]}" v3="${ix[t + 2]}"/>`);
    }
    parts.push(
      `<object id="${id}" type="model" name="${escapeXml(obj.name)}"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>`,
    );
    const n = copies ? Math.max(1, obj.count ?? 1) : 1;
    for (let k = 0; k < n; k++) {
      const y = k * (maxY + spacing);
      items.push(`<item objectid="${id}" transform="1 0 0 0 1 0 0 0 1 ${offsetX.toFixed(3)} ${y.toFixed(3)} 0"/>`);
    }
    offsetX += maxX + spacing;
  });

  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="es-ES" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
<metadata name="Application">gridfinity-studio</metadata>
<resources>${parts.join('\n')}</resources>
<build>${items.join('')}</build>
</model>`;

  const contentTypes = `<?xml version="1.0" encoding="UTF-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>
</Types>`;

  const rels = `<?xml version="1.0" encoding="UTF-8"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/>
</Relationships>`;

  return zipSync({
    '[Content_Types].xml': strToU8(contentTypes),
    '_rels/.rels': strToU8(rels),
    '3D/3dmodel.model': strToU8(model),
  });
}
