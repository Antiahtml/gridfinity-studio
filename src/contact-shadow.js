// Sombra de contacto (eje Z hacia arriba): se pinta la profundidad de las
// piezas vistas desde abajo, se desenfoca y se pone en el suelo. Es la técnica
// del ejemplo webgl_shadow_contact de three.js. Como la escena no se mueve al
// orbitar, solo se recalcula cuando cambian las piezas (markDirty).

import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HorizontalBlurShader } from 'three/addons/shaders/HorizontalBlurShader.js';
import { VerticalBlurShader } from 'three/addons/shaders/VerticalBlurShader.js';

const SIZE = 1024;

export class ContactShadow {
  /**
   * @param {object} opts
   * @param {number} [opts.height] mm por encima del suelo que alcanza la sombra
   * @param {number} [opts.opacity]
   * @param {number} [opts.blur]
   * @param {number} [opts.darkness]
   */
  constructor({ height = 40, opacity = 0.55, blur = 2.2, darkness = 1.4 } = {}) {
    this.height = height;
    this.blur = blur;
    this.dirty = true;

    this.target = new THREE.WebGLRenderTarget(SIZE, SIZE);
    this.target.texture.generateMipmaps = false;
    this.targetBlur = new THREE.WebGLRenderTarget(SIZE, SIZE);
    this.targetBlur.texture.generateMipmaps = false;

    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, height);
    this.camera.rotation.x = Math.PI; // desde el suelo, mirando hacia arriba (+Z)

    this.plane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: this.target.texture,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    );
    this.plane.renderOrder = -1;
    this.plane.matrixAutoUpdate = true;

    // negro, más opaco cuanto más cerca del suelo
    this.depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.depthMaterial.userData.darkness = { value: darkness };
    this.depthMaterial.onBeforeCompile = (shader) => {
      shader.uniforms.darkness = this.depthMaterial.userData.darkness;
      shader.fragmentShader = `uniform float darkness;\n${shader.fragmentShader.replace(
        'gl_FragColor = vec4( vec3( 1.0 - fragCoordZ ), opacity );',
        'gl_FragColor = vec4( vec3( 0.0 ), ( 1.0 - fragCoordZ ) * darkness );',
      )}`;
    };
    this.depthMaterial.depthTest = false;
    this.depthMaterial.depthWrite = false;

    this.hBlur = new FullScreenQuad(new THREE.ShaderMaterial(HorizontalBlurShader));
    this.vBlur = new FullScreenQuad(new THREE.ShaderMaterial(VerticalBlurShader));
    this.hBlur.material.depthTest = this.vBlur.material.depthTest = false;
  }

  /** Coloca la sombra bajo un rectángulo del suelo (mm). */
  setBounds(x0, y0, x1, y1, z = -0.3) {
    const w = x1 - x0, d = y1 - y0;
    const s = Math.max(w, d);
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.camera.left = -s / 2;
    this.camera.right = s / 2;
    this.camera.top = s / 2;
    this.camera.bottom = -s / 2;
    this.camera.near = 0;
    this.camera.far = this.height;
    this.camera.position.set(cx, cy, z);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.plane.scale.set(s, -s, 1); // la cámara mira hacia arriba: la imagen sale volteada en Y
    this.plane.position.set(cx, cy, z);
    this.dirty = true;
  }

  markDirty() {
    this.dirty = true;
  }

  /** Recalcula la sombra si hace falta. `hide` son objetos que no deben proyectar sombra. */
  update(renderer, scene, hide = []) {
    if (!this.dirty) return;
    this.dirty = false;
    hide = hide.filter(Boolean);

    const prev = {
      background: scene.background,
      override: scene.overrideMaterial,
      target: renderer.getRenderTarget(),
      clearAlpha: renderer.getClearAlpha(),
      clearColor: renderer.getClearColor(new THREE.Color()),
      toneMapping: renderer.toneMapping,
    };
    const visible = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    this.plane.visible = false;

    scene.background = null;
    scene.overrideMaterial = this.depthMaterial;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, this.camera);
    scene.overrideMaterial = prev.override;

    this.blurPass(renderer, this.blur);
    this.blurPass(renderer, this.blur * 0.4); // segunda pasada más fina, quita los escalones

    renderer.setRenderTarget(prev.target);
    renderer.setClearColor(prev.clearColor, prev.clearAlpha);
    renderer.toneMapping = prev.toneMapping;
    scene.background = prev.background;
    hide.forEach((o, i) => { o.visible = visible[i]; });
    this.plane.visible = true;
  }

  blurPass(renderer, amount) {
    this.hBlur.material.uniforms.tDiffuse.value = this.target.texture;
    this.hBlur.material.uniforms.h.value = amount / 256;
    renderer.setRenderTarget(this.targetBlur);
    this.hBlur.render(renderer);

    this.vBlur.material.uniforms.tDiffuse.value = this.targetBlur.texture;
    this.vBlur.material.uniforms.v.value = amount / 256;
    renderer.setRenderTarget(this.target);
    this.vBlur.render(renderer);
  }
}
