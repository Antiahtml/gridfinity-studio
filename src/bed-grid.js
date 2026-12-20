import * as THREE from 'three';

// Suelo de la escena: una alfombrilla de corte con la cuadrícula Gridfinity.
// Líneas maestras cada 42 mm (una celda) y finas cada 7 mm (una unidad de
// altura), con el origen en la esquina de la primera celda. Las líneas se
// dibujan en el shader, con el grosor medido en píxeles de pantalla, así
// quedan nítidas a cualquier distancia; se desvanecen hacia los bordes.

const vertexShader = /* glsl */ `
  varying vec2 vPos;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vPos = world.xy;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uBase;
  uniform vec3 uLine;
  uniform vec2 uCenter;
  uniform float uRadius;
  varying vec2 vPos;

  // 1 sobre la línea, 0 fuera; grosor en píxeles
  float gridLine(vec2 p, float step, float px) {
    vec2 q = p / step;
    vec2 w = fwidth(q);
    vec2 d = abs(fract(q - 0.5) - 0.5) / w;
    float l = 1.0 - min(min(d.x, d.y) / px, 1.0);
    // si las líneas quedan a menos de 4 px unas de otras se apagan (sin muaré)
    float fade = 1.0 - smoothstep(0.12, 0.25, max(w.x, w.y));
    return l * fade;
  }

  void main() {
    float minor = gridLine(vPos, 7.0, 1.0);
    float major = gridLine(vPos, 42.0, 1.4);
    float a = max(minor * 0.22, major * 0.85);
    float r = length(vPos - uCenter) / uRadius;
    a *= 1.0 - smoothstep(0.2, 0.95, r);
    gl_FragColor = vec4(mix(uBase, uLine, a), 1.0);
    #include <colorspace_fragment>
  }
`;

export class BedGrid {
  constructor({ base = 0xe3e9e5, line = 0xa9b8b0 } = {}) {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uBase: { value: new THREE.Color(base) },
        uLine: { value: new THREE.Color(line) },
        uCenter: { value: new THREE.Vector2() },
        uRadius: { value: 400 },
      },
      vertexShader,
      fragmentShader,
      toneMapped: false,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.material);
    this.mesh.position.z = -0.6;
  }

  /** Centra el suelo en la zona de trabajo y lo hace bastante más grande. */
  setBounds(x0, y0, x1, y1) {
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    const r = Math.max(x1 - x0, y1 - y0) * 1.6 + 200;
    this.mesh.position.set(cx, cy, -0.6);
    this.mesh.scale.set(r * 2, r * 2, 1);
    this.material.uniforms.uCenter.value.set(cx, cy);
    this.material.uniforms.uRadius.value = r;
  }

  setColors(base, line) {
    this.material.uniforms.uBase.value.set(base);
    this.material.uniforms.uLine.value.set(line);
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
