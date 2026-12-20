// Visor 3D con Three.js (eje Z hacia arriba, unidades en mm).

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { ContactShadow } from './contact-shadow.js';
import { BedGrid } from './bed-grid.js';

const PIECE_COLORS = [0xe8833a, 0x3f8fd2, 0x55a868, 0xc9a227, 0x9b6fc4, 0xd25a6c];
const SPACER_COLOR = 0x9aa1aa;
// Ángulo a partir del cual una arista se ve viva: por debajo, la superficie
// se suaviza (esquinas redondeadas, rampas); por encima, queda el canto.
const CREASE = (30 * Math.PI) / 180;
// Píxeles máximos del lienzo en alta calidad o al capturar (4096 × 4096).
const MAX_PIXELS = 4096 * 4096;
const BED_COLOR = 0x2d6a55; // verde de alfombrilla de corte
const BED_WARN = 0xc2410c; // la pieza no cabe en la cama
const DIM_COLOR = 0x9a7400; // líneas de cota, a juego con las etiquetas amarillas
const VIEW_MS = 300; // duración del paso de una vista a otra

/** Plástico impreso: mate, con un brillo muy leve como el PLA. */
function filamentMaterial(color) {
  return new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.52,
    metalness: 0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.45,
    specularIntensity: 0.6,
  });
}

/** Geometría del worker (indexada, sin normales) lista para el visor. */
function meshGeometry({ positions, indices }) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const creased = toCreasedNormals(geo, CREASE);
  geo.dispose();
  creased.computeBoundingBox();
  return creased;
}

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
    this.hq = false;
    this.needsRender = true;
    this.interacting = false;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0xedf1ee);
    // Neutral conserva el tono y la saturación de los colores de pieza mejor que ACES o AgX.
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1;
    container.appendChild(this.renderer.domElement);

    this.labels = new CSS2DRenderer();
    this.labels.domElement.className = 'viewer-labels';
    container.appendChild(this.labels.domElement);

    this.scene = new THREE.Scene();
    // FOV bajo: menos deformación, aspecto de foto de producto
    this.camera = new THREE.PerspectiveCamera(20, 1, 1, 20000);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(300, -500, 400);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.addEventListener('change', () => this.invalidate());
    this.controls.addEventListener('start', () => { this.interacting = true; });
    this.controls.addEventListener('end', () => { this.interacting = false; this.invalidate(); });

    // Luz de estudio generada en el navegador (sin descargar ningún HDRI):
    // da reflejos suaves que dibujan los cantos y las curvas de las piezas.
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.scene.environment = pmrem.fromScene(room, 0.04).texture;
    this.scene.environmentRotation.set(Math.PI / 2, 0, 0); // la sala está hecha con Y hacia arriba
    room.dispose();
    pmrem.dispose();
    this.scene.environmentIntensity = 0.45;
    // luz principal baja, por delante a la izquierda: el frente queda iluminado
    // y el lateral en sombra, así se leen las caras
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(-250, -500, 380);
    this.scene.add(key);
    this.key = key;

    this.shadow = new ContactShadow();
    this.scene.add(this.shadow.plane);

    this.content = new THREE.Group();
    this.scene.add(this.content);
    this.extras = new THREE.Group();
    this.scene.add(this.extras);
    this.grid = new BedGrid();
    this.scene.add(this.grid.mesh);
    // colores del fondo y del suelo, tomados del tema (claro u oscuro)
    this.applyTheme();
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => this.applyTheme());
    this.bedGroup = null;

    this.geometries = [];
    this.lastBoundsKey = '';

    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    // Solo se dibuja cuando algo cambia: la cámara se mueve (también mientras
    // frena por la inercia) o cambian las piezas. Quieta, la gráfica descansa.
    this.renderer.setAnimationLoop(() => {
      if (this.turn) {
        this.stepTurn();
        return;
      }
      const animating = this.stepView();
      const moving = this.controls.update() || animating;
      const ratio = this.pixelRatio(moving || this.interacting);
      if (ratio !== this.renderer.getPixelRatio()) {
        this.renderer.setPixelRatio(ratio);
        this.needsRender = true;
      }
      if (!moving && !this.needsRender && !this.shadow.dirty) return;
      this.needsRender = false;
      this.draw();
    });
  }

  draw() {
    this.shadow.update(this.renderer, this.scene, [this.extras, this.ghosts, this.dims, this.grid.mesh]);
    this.renderer.render(this.scene, this.camera);
    this.labels.render(this.scene, this.camera);
  }

  applyTheme() {
    const css = getComputedStyle(document.documentElement);
    const get = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
    this.renderer.setClearColor(get('--c-scene-sky', '#edf1ee'));
    this.grid?.setColors(get('--c-mat', '#e3e9e5'), get('--c-scene-grid', '#a9b8b0'));
    this.bedColor = get('--c-active', '#2d6a55');
    if (this.bedGroup) this.drawBed();
    this.shadow?.markDirty();
    this.invalidate();
  }

  /** Pide un nuevo dibujo en el siguiente fotograma. */
  invalidate() {
    this.needsRender = true;
  }

  /**
   * Resolución del lienzo. Normal: la de la pantalla (hasta 2×). En alta
   * calidad y con la cámara quieta se dibuja al doble, para que los bordes
   * salgan limpios; mientras se gira se vuelve a la normal para ir fluido.
   */
  pixelRatio(moving) {
    const base = Math.min(window.devicePixelRatio, 2);
    if (!this.hq || moving) return base;
    const { clientWidth: w, clientHeight: h } = this.container;
    const cap = w && h ? Math.sqrt(MAX_PIXELS / (w * h)) : base;
    return Math.max(base, Math.min(window.devicePixelRatio * 2, 4, cap));
  }

  /** Activa o desactiva la alta calidad. */
  setHQ(on) {
    this.hq = on;
    this.invalidate();
  }

  /**
   * Imagen PNG de la vista tal como se ve (sin las etiquetas de HTML), a doble
   * resolución como mínimo y hasta 4096 px por el lado largo.
   * @returns {Promise<Blob>}
   */
  /**
   * Graba un giro completo de la cámara alrededor de la pieza y devuelve el
   * vídeo. Usa MediaRecorder sobre el propio lienzo (API del navegador, sin
   * dependencias): MP4 donde el navegador lo sabe grabar y WebM en los demás.
   * @param {{seconds?:number, fps?:number, onProgress?:(t:number)=>void}} [opts]
   * @returns {Promise<{blob:Blob, ext:string}>}
   */
  recordTurntable({ seconds = 6, fps = 30, onProgress } = {}) {
    if (this.turn) return Promise.reject(new Error('Ya se está grabando un vídeo'));
    if (typeof MediaRecorder === 'undefined' || !this.renderer.domElement.captureStream) {
      return Promise.reject(new Error('este navegador no puede grabar vídeo'));
    }
    const types = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t));
    if (!mimeType) return Promise.reject(new Error('este navegador no puede grabar vídeo'));

    // resolución fija durante la grabación: hasta 1920 px de ancho
    const { clientWidth: w } = this.container;
    const prevRatio = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(Math.min(2, 1920 / Math.max(w, 1)));

    const target = this.controls.target.clone();
    const offset = this.camera.position.clone().sub(target);
    const stream = this.renderer.domElement.captureStream(fps);
    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

    return new Promise((resolve, reject) => {
      const keyPos = this.key.position.clone();
      const finish = (err) => {
        this.turn = null;
        this.key.position.copy(keyPos);
        this.controls.enabled = true;
        this.camera.position.copy(target).add(offset);
        this.controls.update();
        this.renderer.setPixelRatio(prevRatio);
        stream.getTracks().forEach((t) => t.stop());
        this.invalidate();
        if (err) reject(err);
      };
      recorder.onstop = () => {
        finish();
        resolve({ blob: new Blob(chunks, { type: mimeType.split(';')[0] }), ext: mimeType.startsWith('video/mp4') ? 'mp4' : 'webm' });
      };
      recorder.onerror = (e) => finish(e.error ?? new Error('falló la grabación'));
      this.controls.enabled = false;
      this.view = null;
      this.shadow.markDirty();
      this.turn = { target, offset, keyPos, start: performance.now(), ms: seconds * 1000, recorder, onProgress };
      recorder.start();
    });
  }

  /** Un fotograma del giro: la cámara da una vuelta completa a velocidad constante. */
  stepTurn() {
    const t = this.turn;
    const k = Math.min(1, (performance.now() - t.start) / t.ms);
    const up = new THREE.Vector3(0, 0, 1);
    const pos = t.offset.clone().applyAxisAngle(up, k * Math.PI * 2);
    // la luz gira con la cámara: la pieza se ve siempre igual de iluminada
    this.key.position.copy(t.keyPos).applyAxisAngle(up, k * Math.PI * 2);
    this.camera.position.copy(t.target).add(pos);
    this.camera.lookAt(t.target);
    this.draw();
    t.onProgress?.(k);
    if (k >= 1 && t.recorder.state === 'recording') t.recorder.stop();
  }

  capture() {
    const { clientWidth: w, clientHeight: h } = this.container;
    const ratio = Math.min(Math.max(2, window.devicePixelRatio * 2), 4096 / Math.max(w, h));
    const prev = this.renderer.getPixelRatio();
    this.renderer.setPixelRatio(ratio);
    this.shadow.markDirty();
    this.draw();
    // toBlob copia el lienzo en el momento de llamarlo, antes de que el
    // navegador lo borre: no hace falta preserveDrawingBuffer.
    const blob = new Promise((resolve, reject) => {
      this.renderer.domElement.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png');
    });
    this.renderer.setPixelRatio(prev);
    this.invalidate();
    return blob;
  }

  resize() {
    const { clientWidth: w, clientHeight: h } = this.container;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    this.labels.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  clear() {
    this.invalidate();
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

    this.geometries = geometries.map(meshGeometry);

    const spacers = layout.spacers ?? [];
    const multi = layout.pieces.length + spacers.length > 1;
    this.pieceObjects = [...layout.pieces, ...spacers].map((p) => {
      const color = p.kind === 'spacer'
        ? SPACER_COLOR
        : layout.pieces.length > 1 ? PIECE_COLORS[(p.row * 3 + p.col) % PIECE_COLORS.length] : PIECE_COLORS[0];
      const mat = filamentMaterial(color);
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
    this.drawBed();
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
    const geo = meshGeometry(geometry);
    this.geometries = [geo];
    const mesh = new THREE.Mesh(geo, filamentMaterial(color));
    this.content.add(mesh);
    this.setGhosts(ghosts);
    this.setDims(dims);

    this.grid.setBounds(box.x0, box.y0, box.x1, box.y1);
    this.drawerBox = box;
    this.drawBed();
    // el encuadre cuenta también lo que sobresalen los objetos
    const top = (p) => p.z + (p.kind === 'box' ? (p.lying ? p.sy : p.sz) : p.axis === 'z' ? p.len : p.d) / 2;
    this.boxHeight = Math.max(box.z, ...ghosts.flatMap((g) => g.parts.map(top)));
    this.updateShadowBounds();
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
    this.invalidate();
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
    this.invalidate();
    this.dims = new THREE.Group();
    this.dims.visible = !!this.showDims;
    this.scene.add(this.dims);
    if (!dims) return;

    const { x0, y0, x1, y1, z } = dims.box;
    const size = Math.max(x1 - x0, y1 - y0);
    const off = Math.max(8, size * 0.07); // separación de la cota respecto a la caja
    const tick = off * 0.35;
    const mat = new THREE.LineBasicMaterial({ color: DIM_COLOR, depthTest: false, transparent: true });
    const v = (x, y, zz) => new THREE.Vector3(x, y, zz);
    const segs = (pts) => {
      const line = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), mat);
      line.renderOrder = 5;
      this.dims.add(line);
    };
    const label = (html, pos, cls = 'dim-label', onEdit = null) => {
      const el = document.createElement(onEdit ? 'button' : 'div');
      el.className = cls;
      el.innerHTML = html;
      if (onEdit) {
        el.type = 'button';
        el.classList.add('dim-edit');
        el.title = 'Cambiar esta medida';
        el.addEventListener('click', onEdit);
      }
      const o = new CSS2DObject(el);
      o.position.copy(pos);
      this.dims.add(o);
    };

    // ancho, por delante de la caja
    const yf = y0 - off;
    segs([v(x0, yf, 0), v(x1, yf, 0), v(x0, y0, 0), v(x0, yf - tick, 0), v(x1, y0, 0), v(x1, yf - tick, 0)]);
    const edit = dims.edit ?? {};
    label(dims.text.w, v((x0 + x1) / 2, yf, 0), 'dim-label', edit.w);
    // fondo, a la izquierda
    const xl = x0 - off;
    segs([v(xl, y0, 0), v(xl, y1, 0), v(x0, y0, 0), v(xl - tick, y0, 0), v(x0, y1, 0), v(xl - tick, y1, 0)]);
    label(dims.text.d, v(xl, (y0 + y1) / 2, 0), 'dim-label', edit.d);
    // alto, en la esquina trasera derecha (así no se monta con la del ancho)
    const xr = x1 + off * 0.7, yr = y1 + off * 0.7;
    segs([v(xr, yr, 0), v(xr, yr, z), v(x1, y1, z), v(xr, yr, z), v(x1, y1, 0), v(xr, yr, 0)]);
    label(dims.text.h, v(xr, yr, z / 2), 'dim-label', edit.h);

    for (const h of dims.holes) label(h.html, v(h.x, h.y, h.z), 'dim-label dim-hole');
  }

  /** Enseña u oculta las cotas. */
  setDimsVisible(on) {
    this.showDims = on;
    if (this.dims) this.dims.visible = on;
    this.invalidate();
  }

  /** Enseña u oculta los objetos semitransparentes. */
  setGhostsVisible(on) {
    this.showGhosts = on;
    if (this.ghosts) this.ghosts.visible = on;
    this.invalidate();
  }

  /**
   * Cama de la impresora elegida (mm). Se dibuja en el suelo: alrededor de la
   * caja, o de la primera pieza de la rejilla (las piezas se imprimen de una en una).
   * @param {{x:number, y:number}|null} bed
   */
  setBed(bed) {
    const same = bed && this.bed && bed.x === this.bed.x && bed.y === this.bed.y;
    this.bed = bed;
    if (!same) this.drawBed();
  }

  drawBed() {
    if (this.bedGroup) {
      this.bedGroup.traverse((o) => {
        if (o.isCSS2DObject) o.element.remove();
        o.geometry?.dispose?.();
        o.material?.dispose?.();
      });
      this.bedGroup.removeFromParent();
      this.bedGroup = null;
    }
    this.invalidate();
    const b = this.bed;
    if (!b || !this.drawerBox) return;

    // lo que tiene que caber: la caja entera o la primera pieza
    let w, d, cx, cy;
    const first = this.pieceObjects?.[0]?.userData.piece;
    if (this.pieceObjects) {
      if (!first) return;
      w = first.x1 - first.x0; d = first.y1 - first.y0; cx = 0; cy = 0;
    } else {
      const k = this.drawerBox;
      w = k.x1 - k.x0; d = k.y1 - k.y0; cx = (k.x0 + k.x1) / 2; cy = (k.y0 + k.y1) / 2;
    }
    const fits = (w <= b.x && d <= b.y) || (w <= b.y && d <= b.x);

    const group = new THREE.Group();
    group.position.set(cx, cy, 0);
    const hx = b.x / 2, hy = b.y / 2, r = Math.min(8, hx, hy);
    const pts = [];
    const corner = (x, y, a0) => {
      for (let i = 0; i <= 6; i++) {
        const a = a0 + (i / 6) * (Math.PI / 2);
        pts.push(new THREE.Vector3(x + Math.cos(a) * r, y + Math.sin(a) * r, -0.2));
      }
    };
    corner(hx - r, -hy + r, -Math.PI / 2);
    corner(hx - r, hy - r, 0);
    corner(-hx + r, hy - r, Math.PI / 2);
    corner(-hx + r, -hy + r, Math.PI);
    pts.push(pts[0].clone());
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineBasicMaterial({ color: fits ? (this.bedColor ?? BED_COLOR) : BED_WARN, transparent: true, opacity: 0.75 }),
    );
    group.add(line);

    const el = document.createElement('div');
    el.className = fits ? 'bed-label' : 'bed-label bed-warn';
    el.textContent = fits ? `Cama ${b.x} × ${b.y}` : `No cabe en la cama ${b.x} × ${b.y}`;
    const tag = new CSS2DObject(el);
    tag.position.set(-hx, -hy, 0);
    tag.center.set(0, 0); // la etiqueta sale hacia dentro desde la esquina
    group.add(tag);

    this.bedGroup = group;
    this.extras.add(group);
    if (this.pieceObjects) this.applyExplode();
  }

  /** Contorno del cajón y suelo de referencia. */
  drawExtras(layout, height) {
    const p = layout.params;
    const o = layout.outer;
    const c = p.mode === 'drawer' ? p.clearance : 0;
    const x0 = o.x0 - c, y0 = o.y0 - c, x1 = o.x0 + o.width + c, y1 = o.y0 + o.depth + c;

    this.grid.setBounds(x0, y0, x1, y1);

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
    const first = this.pieceObjects[0];
    if (this.bedGroup && first) {
      const p = first.userData.piece;
      this.bedGroup.position.set(
        (p.x0 + p.x1) / 2 - p.offset[0] + first.position.x,
        (p.y0 + p.y1) / 2 - p.offset[1] + first.position.y,
        0,
      );
    }
    this.updateShadowBounds();
    this.invalidate();
  }

  /** Ajusta la sombra de contacto a lo que ocupan las piezas, con margen para el desenfoque. */
  updateShadowBounds() {
    const box = new THREE.Box3();
    for (const o of this.content.children) box.expandByObject(o);
    if (box.isEmpty()) return;
    const margin = Math.max(20, (box.max.x - box.min.x + box.max.y - box.min.y) * 0.08);
    this.shadow.setBounds(box.min.x - margin, box.min.y - margin, box.max.x + margin, box.max.y + margin);
  }

  /** Resalta una pieza o varias (array de ids). */
  highlight(ids) {
    if (!this.pieceObjects) return;
    this.invalidate();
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

  /**
   * Encuadra la pieza desde una vista: 'iso' (perspectiva), 'top' (planta) o
   * 'front' (frente). Al pulsar un botón se pasa en 300 ms; si el sistema pide
   * menos movimiento, o la pieza acaba de cambiar, el cambio es inmediato.
   */
  fit(view = 'iso', animate = false) {
    const b = this.drawerBox;
    if (!b) return;
    const from = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    const explode = this.pieceObjects ? this.explode * 4 : 0;
    const size = Math.max(b.x1 - b.x0, b.y1 - b.y0, (this.boxHeight ?? 0) * 1.4) + explode;
    const dist = (size / 2 / Math.tan((this.camera.fov * Math.PI) / 360)) * (this.pieceObjects ? 1.25 : 1.7);
    this.controls.target.set(cx, cy, this.pieceObjects ? 0 : (this.boxHeight ?? 0) * 0.3);
    if (view === 'top') {
      this.camera.position.set(cx, cy - 0.001, dist * 1.05);
    } else if (view === 'front') {
      const tz = this.controls.target.z;
      this.camera.position.set(cx, cy - dist * 1.05, tz + dist * 0.12);
    } else {
      this.camera.position.set(cx + dist * 0.45, cy - dist * 0.75, dist * 0.7);
    }
    this.camera.near = dist / 100;
    this.camera.far = dist * 20;
    this.camera.updateProjectionMatrix();

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (animate && !reduced) {
      const to = { pos: this.camera.position.clone(), target: this.controls.target.clone() };
      this.camera.position.copy(from.pos);
      this.controls.target.copy(from.target);
      this.view = { from, to, start: performance.now() };
    } else {
      this.view = null;
    }
    this.controls.update();
    this.invalidate();
  }

  /** Avanza la transición entre vistas; devuelve true mientras dura. */
  stepView() {
    const v = this.view;
    if (!v) return false;
    const t = Math.min(1, (performance.now() - v.start) / VIEW_MS);
    const e = 1 - Math.pow(1 - t, 3); // frena al llegar
    // gira alrededor de la pieza (no en línea recta, que acercaría la cámara)
    const target = new THREE.Vector3().lerpVectors(v.from.target, v.to.target, e);
    const a = v.from.pos.clone().sub(v.from.target);
    const c = v.to.pos.clone().sub(v.to.target);
    const len = THREE.MathUtils.lerp(a.length(), c.length(), e);
    const turn = new THREE.Quaternion().setFromUnitVectors(a.clone().normalize(), c.clone().normalize());
    const dir = a.normalize().applyQuaternion(new THREE.Quaternion().slerp(turn, e));
    this.controls.target.copy(target);
    this.camera.position.copy(target).addScaledVector(dir, len);
    if (t >= 1) this.view = null;
    return true;
  }
}
