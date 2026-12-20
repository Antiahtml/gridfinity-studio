// Visor 3D con Three.js (eje Z hacia arriba, unidades en mm).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const PIECE_COLORS = [0xe8833a, 0x3f8fd2, 0x55a868, 0xc9a227, 0x9b6fc4, 0xd25a6c];
const SPACER_COLOR = 0x9aa1aa;

/**
 * Cuerpo de cámara abombado: una caja muy subdividida cuyas caras se curvan
 * (parábolas que entran en los extremos, como bulgedOutline). Se construye de
 * pie y, si va tumbada, se gira (el frontal mirando arriba).
 */
function bulgedBox(p) {
  const { f = 0, b = 0, l = 0, r = 0, t = 0 } = p.bulge;
  const geo = new THREE.BoxGeometry(p.sx, p.sy, p.sz, 28, 20, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const u = (2 * x) / p.sx, v = (2 * y) / p.sy, w = (2 * z) / p.sz;
    const sx = x < 0 ? l : r, sy = y < 0 ? f : b;
    pos.setXYZ(i,
      x - Math.sign(x) * sx * v * v * Math.abs(u),
      y - Math.sign(y) * sy * u * u * Math.abs(v),
      z - (z > 0 ? t * u * u * w : 0));
  }
  geo.computeVertexNormals();
  if (p.lying) geo.rotateX(-Math.PI / 2);
  return geo;
}

export class Viewer {
  constructor(container) {
    this.container = container;
    this.explode = 8;
    this.selected = null;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xeef0f2);
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'viewer-labels';
    container.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(35, 1, 1, 20000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(300, -500, 400);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.screenSpacePanning = true;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8f99, 1.6));
    const sun = new THREE.DirectionalLight(0xffffff, 1.8);
    sun.position.set(-300, -400, 800);
    this.scene.add(sun);
    const fill = new THREE.DirectionalLight(0xffffff, 0.5);
    fill.position.set(400, 300, 200);
    this.scene.add(fill);

    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.extras = new THREE.Group();
    this.scene.add(this.extras);

    this.geometries = [];
    this.lastBoundsKey = '';

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    this.renderer.setAnimationLoop(() => {
      this.controls.update();
      this.renderer.render(this.scene, this.camera);
      this.labels.render(this.scene, this.camera);
    });
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  clear() {
    for (const g of this.geometries) g.dispose();
    this.geometries = [];
    const removeAll = (group) => {
      for (const child of [...group.children]) {
        child.traverse((o) => {
          if (o.isCSS2DObject) o.element.remove();
          if (o.material) o.material.dispose?.();
          if (o.geometry && !this.geometries.includes(o.geometry)) o.geometry.dispose?.();
        });
        group.remove(child);
      }
    };
    removeAll(this.content);
    removeAll(this.extras);
    this.setGhosts([]);
    this.setDims(null);
  }

  /** Muestra el resultado del worker. */
  show(result) {
    this.clear();
    const { layout, geometries } = result;
    const height = result.maxHeight ?? result.height;
    this.result = result;

    this.geometries = geometries.map((g) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(g.positions, 3));
      geo.setIndex(new THREE.BufferAttribute(g.indices, 1));
      geo.computeBoundingBox();
      return geo;
    });

    const spacers = layout.spacers ?? [];
    const multi = layout.pieces.length + spacers.length > 1;
    this.pieceObjects = [...layout.pieces, ...spacers].map((p) => {
      const color = p.kind === 'spacer'
        ? SPACER_COLOR
        : layout.pieces.length > 1 ? PIECE_COLORS[(p.row * 3 + p.col) % PIECE_COLORS.length] : PIECE_COLORS[0];
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.62,
        metalness: 0.0,
        flatShading: true,
      });
      const mesh = new THREE.Mesh(this.geometries[p.geometry], mat);
      const group = new THREE.Group();
      group.add(mesh);
      group.userData = { piece: p, mesh };

      const el = document.createElement('div');
      el.className = 'piece-label';
      el.textContent = p.id;
      const label = new CSS2DObject(el);
      label.position.set((p.x0 + p.x1) / 2 - p.offset[0], (p.y0 + p.y1) / 2 - p.offset[1], height + 2);
      if (multi) group.add(label);

      this.content.add(group);
      return group;
    });

    this.drawExtras(layout, height);
    this.applyExplode();

    const o = layout.outer;
    const key = `${o.width}x${o.depth}`;
    if (key !== this.lastBoundsKey) {
      this.lastBoundsKey = key;
      this.fit();
    }
  }

  /**
   * Muestra una sola pieza (por ejemplo, una caja).
   * @param {{geometry:{positions,indices}, color?:number, key:string, box:{x0,y0,x1,y1,z}}} model
   */
  showModel({ geometry, color = 0xe8833a, key, box, ghosts = [], dims = null }) {
    this.clear();
    this.result = null;
    this.pieceObjects = null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(geometry.positions, 3));
    geo.setIndex(new THREE.BufferAttribute(geometry.indices, 1));
    this.geometries = [geo];
    const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.6, flatShading: true }));
    this.content.add(mesh);
    this.setGhosts(ghosts);
    this.setDims(dims);

    const w = box.x1 - box.x0, d = box.y1 - box.y0;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(w * 4 + 400, d * 4 + 400),
      new THREE.MeshBasicMaterial({ color: 0xe4e7ea }),
    );
    floor.position.set((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, -0.6);
    this.extras.add(floor);

    this.drawerBox = box;
    // el encuadre cuenta también lo que sobresalen los objetos
    const top = (p) => p.z + (p.kind === 'box' ? (p.lying ? p.sy : p.sz) : p.axis === 'z' ? p.len : p.d) / 2;
    this.boxHeight = Math.max(box.z, ...ghosts.flatMap((g) => g.parts.map(top)));
    if (key !== this.lastBoundsKey) {
      this.lastBoundsKey = key;
      this.fit();
    }
  }

  /**
   * Objetos guardados (discos…) dibujados semitransparentes dentro de la caja,
   * para ver cómo quedan: cuánto sobresalen y cuánto hueco les sobra.
   * @param {{cx,cy,z0,sx,sy,sz,r,rot}[]} ghosts
   */
  setGhosts(ghosts = []) {
    if (this.ghosts) {
      this.ghosts.traverse((o) => o.geometry?.dispose?.());
      for (const m of this.ghostMats ?? []) m.dispose();
      this.ghosts.removeFromParent();
    }
    this.ghosts = new THREE.Group();
    this.ghosts.visible = this.showGhosts !== false;
    this.scene.add(this.ghosts);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x2f3a48, roughness: 0.45, metalness: 0.1, transparent: true, opacity: 0.38, depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x1b2430, transparent: true, opacity: 0.5, depthWrite: false });
    this.ghostMats = [bodyMat, edgeMat];
    for (const g of ghosts) {
      const item = new THREE.Group();
      for (const p of g.parts) {
        let geo;
        if (p.kind === 'box' && p.bulge) {
          geo = bulgedBox(p);
        } else if (p.kind === 'box') {
          geo = new RoundedBoxGeometry(p.sx, p.sy, p.sz, 3, Math.max(0, Math.min(p.r, p.sx / 2, p.sy / 2, p.sz / 2) - 0.01));
        } else {
          geo = new THREE.CylinderGeometry(p.d / 2, p.d / 2, p.len, 40); // a lo largo de y
          if (p.axis === 'x') geo.rotateZ(Math.PI / 2);
          if (p.axis === 'z') geo.rotateX(Math.PI / 2);
        }
        const body = new THREE.Mesh(geo, bodyMat);
        body.renderOrder = 2; // después de la caja, para que se vea a través
        const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), edgeMat);
        edges.renderOrder = 3;
        for (const m of [body, edges]) {
          m.position.set(p.x, p.y, p.z);
          item.add(m);
        }
      }
      item.rotation.z = (g.rot * Math.PI) / 180;
      item.position.set(g.cx, g.cy, 0);
      this.ghosts.add(item);
    }
  }

  /**
   * Cotas de la caja (ancho, fondo y alto por fuera) y etiqueta de cada hueco.
   * @param {{box:{x0,y0,x1,y1,z}, text:{w:string,d:string,h:string}, holes:{x,y,z,html:string}[]}|null} dims
   */
  setDims(dims) {
    if (this.dims) {
      this.dims.traverse((o) => {
        if (o.isCSS2DObject) o.element.remove();
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
      this.dims.removeFromParent();
    }
    this.dims = new THREE.Group();
    this.dims.visible = !!this.showDims;
    this.scene.add(this.dims);
    if (!dims) return;

    const { x0, y0, x1, y1, z } = dims.box;
    const size = Math.max(x1 - x0, y1 - y0);
    const off = Math.max(8, size * 0.07); // separación de la cota respecto a la caja
    const tick = off * 0.35;
    const mat = new THREE.LineBasicMaterial({ color: 0x2b3440, depthTest: false, transparent: true });
    const v = (x, y, zz) => new THREE.Vector3(x, y, zz);
    const segs = (pts) => {
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.renderOrder = 5;
      this.dims.add(line);
    };
    const label = (html, pos, cls = 'dim-label') => {
      const el = document.createElement('div');
      el.className = cls;
      el.innerHTML = html;
      const o = new CSS2DObject(el);
      o.position.copy(pos);
      this.dims.add(o);
    };

    // ancho, por delante de la caja
    const yf = y0 - off;
    segs([v(x0, yf, 0), v(x1, yf, 0), v(x0, y0, 0), v(x0, yf - tick, 0), v(x1, y0, 0), v(x1, yf - tick, 0)]);
    label(dims.text.w, v((x0 + x1) / 2, yf, 0));
    // fondo, a la izquierda
    const xl = x0 - off;
    segs([v(xl, y0, 0), v(xl, y1, 0), v(x0, y0, 0), v(xl - tick, y0, 0), v(x0, y1, 0), v(xl - tick, y1, 0)]);
    label(dims.text.d, v(xl, (y0 + y1) / 2, 0));
    // alto, en la esquina trasera derecha (así no se monta con la del ancho)
    const xr = x1 + off * 0.7, yr = y1 + off * 0.7;
    segs([v(xr, yr, 0), v(xr, yr, z), v(x1, y1, z), v(xr, yr, z), v(x1, y1, 0), v(xr, yr, 0)]);
    label(dims.text.h, v(xr, yr, z / 2));

    for (const h of dims.holes) label(h.html, v(h.x, h.y, h.z), 'dim-label dim-hole');
  }

  /** Enseña u oculta las cotas. */
  setDimsVisible(on) {
    this.showDims = on;
    if (this.dims) this.dims.visible = on;
  }

  /** Enseña u oculta los objetos semitransparentes. */
  setGhostsVisible(on) {
    this.showGhosts = on;
    if (this.ghosts) this.ghosts.visible = on;
  }

  /** Contorno del cajón y suelo de referencia. */
  drawExtras(layout, height) {
    const p = layout.params;
    const o = layout.outer;
    const c = p.mode === 'drawer' ? p.clearance : 0;
    const x0 = o.x0 - c, y0 = o.y0 - c, x1 = o.x0 + o.width + c, y1 = o.y0 + o.depth + c;

    const floorGeo = new THREE.PlaneGeometry((x1 - x0) * 3 + 400, (y1 - y0) * 3 + 400);
    const floor = new THREE.Mesh(floorGeo, new THREE.MeshBasicMaterial({ color: 0xe4e7ea }));
    floor.position.set((x0 + x1) / 2, (y0 + y1) / 2, -0.6);
    this.extras.add(floor);

    if (p.mode === 'drawer') {
      const wallH = Math.max(height + 6, 20);
      const pts = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
      const lineMat = new THREE.LineDashedMaterial({ color: 0x5b6470, dashSize: 6, gapSize: 4 });
      for (const z of [0, wallH]) {
        const g = new THREE.BufferGeometry().setFromPoints(pts.map(([x, y]) => new THREE.Vector3(x, y, z)));
        const line = new THREE.Line(g, lineMat);
        line.computeLineDistances();
        this.extras.add(line);
      }
      for (const [x, y] of pts.slice(0, 4)) {
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y, 0), new THREE.Vector3(x, y, wallH)]);
        const line = new THREE.Line(g, lineMat);
        line.computeLineDistances();
        this.extras.add(line);
      }
    }
    this.drawerBox = { x0, y0, x1, y1 };
    this.boxHeight = height;
  }

  setExplode(mm) {
    this.explode = mm;
    this.applyExplode();
  }

  applyExplode() {
    if (!this.pieceObjects || !this.result) return;
    const { grid } = this.result.layout;
    const e = this.explode;
    // hasta dónde se separa el borde de la rejilla en cada dirección
    const gx = ((grid.cols - 1) / 2) * e, gy = ((grid.rows - 1) / 2) * e;
    for (const g of this.pieceObjects) {
      const p = g.userData.piece;
      let ex, ey;
      if (p.kind === 'spacer') {
        const along = (p.segment - (p.segments - 1) / 2) * e; // separa los tramos de una misma tira
        const out = { front: [along, -gy - e * 1.5], back: [along, gy + e * 1.5], left: [-gx - e * 1.5, along], right: [gx + e * 1.5, along] };
        [ex, ey] = out[p.side];
      } else {
        ex = (p.col - (grid.cols - 1) / 2) * e;
        ey = (p.row - (grid.rows - 1) / 2) * e;
      }
      g.position.set(p.offset[0] + ex, p.offset[1] + ey, 0);
    }
  }

  /** Resalta una pieza o varias (array de ids). */
  highlight(ids) {
    if (!this.pieceObjects) return;
    const set = new Set(ids == null ? [] : [].concat(ids));
    const active = set.size > 0;
    for (const g of this.pieceObjects) {
      const on = set.has(g.userData.piece.id);
      const mat = g.userData.mesh.material;
      // las piezas resaltadas brillan un poco y el resto se atenúa
      mat.emissive?.setHex(on ? 0x2a1a0a : 0x000000);
      mat.transparent = active && !on;
      mat.opacity = active && !on ? 0.18 : 1;
      mat.depthWrite = !(active && !on);
      mat.needsUpdate = true;
    }
  }

  fit(view = 'iso') {
    const b = this.drawerBox;
    if (!b) return;
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const explode = this.pieceObjects ? this.explode * 4 : 0;
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, (this.boxHeight ?? 0) * 1.4) + explode;
    const dist = (size / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * (this.pieceObjects ? 1.25 : 1.7);
    this.controls.target.set(cx, cy, this.pieceObjects ? 0 : (this.boxHeight ?? 0) * 0.3);
    if (view === 'top') {
      this.camera.position.set(cx, cy - 0.001, dist * 1.05);
    } else {
      this.camera.position.set(cx + dist * 0.45, cy - dist * 0.75, dist * 0.7);
    }
    this.camera.near = dist / 100;
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }
}
