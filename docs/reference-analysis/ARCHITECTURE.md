# Arquitectura: Morflax Studio (Abstract) y Morflax Mix

Análisis hecho el 20-12-2026 desde un navegador Chromium controlado por Playwright (ventana de 1440 × 900, DPR 1), sin sesión iniciada. Solo se ha usado lo que cualquier visitante recibe: el DOM, los estilos calculados, el estado de la app expuesto en `window`, las peticiones de red y los ficheros JavaScript públicos.

**Leyenda**
- **[C] Confirmado**: lo he visto directamente (en el DOM, en un objeto en tiempo de ejecución, en una petición o en el texto de un bundle).
- **[H] Hipótesis**: es una deducción razonable, pero no lo he comprobado del todo.

Las dos URL analizadas son dos generaciones del mismo producto:

| | Abstract (`/abstract/create`) | Mix (`/mix/`) |
|---|---|---|
| Framework | Nuxt 2 en modo estático, Vue 2.7.16 [C] | Nuxt 2 en modo estático, Vue 2.7.14, `router.base = /mix/` [C] |
| three.js | r164 (`window.__THREE__`) [C] | r135 [C]; avisa de que hay *varias instancias de three.js* [C] |
| CSS | Tailwind (clases `bg-gray-200 dark:bg-black`, `border-[0.5px]`, `md:rounded-3xl`) [C] | Bulma + Buefy (`button is-small is-primary`, interruptor `.check`) [C] |
| Tipografía | Inter (400 y 500) en la interfaz y Rogan 500 en la navegación [C] | Lato [C] |
| Iconos | SVG en línea [C] | Remix Icon (fuente) y Material Design Icons desde jsDelivr [C] |
| Estado | Vuex: `darkMode`, `files`, `main`, `profile` y `auth` [C] | Vuex: `main`, `profile` y `auth` [C] |
| Autenticación | `@nuxtjs/auth` con la estrategia `laravelSanctum` (el backend es Laravel) [C] | La misma; al cargar llama a `/dashboard/sanctum/csrf-cookie` [C] |
| Hosting | Imágenes optimizadas por `/_vercel/image`, así que está en Vercel [C]; los recursos van en `static.morflax.com` [C] | Lo mismo |

## 1. Capas de la aplicación

```
┌───────────────────────── Nuxt 2 (SSG) ──────────────────────────┐
│ Páginas  /abstract/create, /devices-mockups/create, /icons/...   │  ← una página por tipo de editor
│   └─ Componentes Vue (paneles, sliders, timeline, catálogo)      │
│ Vuex  main.main  = documento serializable (layers, lighting...)  │
│       main.global = runtime three.js (renderer, scene, camera…)  │  ← objetos vivos metidos en el store
│ Servicios: axios → API Laravel (proyectos, ficheros, plantillas) │
└──────────────────────────────────────────────────────────────────┘
            │ mutaciones SET_*                 ▲ lectura reactiva
            ▼                                  │
┌──────────────────── Motor three.js (clase "global") ────────────┐
│ WebGLRenderer → EffectComposer (HalfFloat) → pases → OutputPass  │
│ Scene: group(geometry) · lights · lightHelpers · camera · gizmo  │
│ OrbitControls + TransformControls + Raycaster                    │
│ Loaders: GLTF + DRACO (wasm) · KTX2 · HDRJPG (gain map) · RGBE   │
│ Handlers por capa (cargan producto, aplican material, texturas)  │
└──────────────────────────────────────────────────────────────────┘
```

### Dos mitades del estado [C]
`state.main.main` es el **documento del proyecto**, sin objetos de three.js: `layers`, `lighting`, `lights`, `camera`, `shadow`, `scene`, `backgrounds`, `animation`, `postProcessing`, `adjustments` y `effects`. Es lo que se guarda (`main/saveProject`) y se reconstruye (`main/mapMain`, `main/loadInitialSettings`).

`state.main.global` es el **runtime**: `renderer`, `scene`, `camera`, `controls` (OrbitControls), `control` (TransformControls), `raycaster`, `effectsManager`, `pmremGenerator`, `dracoLoader`, `ktxLoader`, `handlers[]`, `timelineClock {time, playing, scrubbing}`, etc.

> **Riesgo que no conviene copiar:** meter objetos de three.js en Vuex los vuelve reactivos (Vue 2 recorre sus propiedades). Por eso aparecen avisos como *"'state' should be a method"* en Mix [C]. Si se separan, el documento puede ser reactivo y el runtime quedar fuera de la reactividad.

### Versión del documento [C]
`main.version = 2.1` y `postProcessing.effectsStackVersion = 2`. El esquema está versionado para poder migrar proyectos antiguos.

## 2. Modelo de datos del documento (Abstract) [C]

```jsonc
{
  "id", "name": "Untitled Project", "version": 2.1, "type": "abstract",
  "main": {
    "layers": [{
      "id": "uuid", "name": "Torus", "type": "geometry", "category": "abstract",
      "image": "items/abstract/torus.png",          // miniatura del catálogo
      "settings": {
        "tube": 6, "tubeSegments": 32, "curveSegments": 60,   // parámetros propios de la geometría
        "position": {}, "rotation": {}, "scale": {},
        "extrude": 1, "bevel": 1.2, "bevelType": "out", "round": 0.5,
        "material": { /* MeshPhysicalMaterial.toJSON() completo */ },
        "materialType": "basic", "texture": { "name", "img", "category" },
        "visible": true, "locked": true
      }
    }],
    "lighting": { "directionalLight", "spotLight", "pointLight", "ambientLight",
                  "hemisphereLight", "envMap": { "type": "Studio_HDRI_43", "intensity": 1.25, "rotation" } },
    "lights": [ /* luces añadidas por el usuario, con id */ ],
    "camera": { "fov": 15, "position", "target", "near", "far", "zoom" },
    "backgrounds": [ "blank", "gradient", "radial", "image", "wallpaper", "skybox", "transparent" ],
    "shadow": { "visible", "blur": 9, "opacity": 0.3, "color" },
    "scene":  { "type": "none", "isClay", "grid", "shadow": { "blur": 35, "samples": 10, "type": "soft" } },
    "animation": { "duration": 5, "easing": "Linear.None",
                   "animations": [{ "frame": 0, "values": { "rotation", "position" } },
                                  { "frame": 5000, "values": { "rotation": { "y": 6.2828 } } }] },
    "postProcessing": { "order": [30 efectos], "<efecto>": { "enabled", "visible", "params" } },
    "adjustments": { "toneMapping": "none", "exposure", "brightness", "contrast",
                     "saturation", "hue", "temperature", "tint" }
  }
}
```

Puntos clave:
- **El material se guarda con la serialización estándar de three.js** (`Material.toJSON`, metadata 4.6) [C]. Es barato de implementar y se puede reconstruir con `MaterialLoader` [C: hay un `materialLoader` en `global`].
- **Los fotogramas clave se guardan en milisegundos** (`frame: 5000`) junto con un *easing* con nombres de Tween.js (`Linear.None`) [C]. [H] Usa @tweenjs/tween.js o una copia de sus curvas.
- **La pila de efectos tiene un orden fijo de 30 entradas** y cada efecto guarda `enabled`, `visible` y `params` [C].

## 3. Sistema de renderizado 3D

### Renderer [C]
| Parámetro | Abstract | Mix |
|---|---|---|
| Contexto | WebGL 2 | WebGL 2 |
| `antialias` | true | true |
| `alpha` | true (permite exportar con fondo transparente) | true |
| `preserveDrawingBuffer` | **true** (para `toDataURL`/`toBlob` al exportar) | true |
| `powerPreference` | high-performance | high-performance |
| `toneMapping` en el renderer | 0 (None); el tone mapping se aplica en el `OutputPass` | 0 |
| Espacio de color | `outputColorSpace = srgb` | `outputEncoding = sRGBEncoding (3001)` |
| Sombras | `shadowMap.enabled = true`, PCFShadowMap | desactivadas; usa sombra de contacto |
| Pixel ratio | 1 con DPR 1; hay un botón **HQ** que [H] sube la resolución interna | 1 |
| Canvas | 1100 × 805, dentro de la tarjeta del viewport | 1440 × 900, ocupa toda la pantalla bajo los paneles |

### Iluminación [C]
- **Entorno basado en imagen.** Abstract usa `Studio_HDRI_43.jpg` con `HDRJPGLoader` de gainmap-js (JPEG con gain map). Como no encuentra el gain map, cae a SDR (aviso en consola) [C]. Se pasa por `PMREMGenerator` y se asigna a `scene.environment` con mapping 303 (CubeUV) [C]. Mix usa `venice_sunset_1k.hdr` con `RGBELoader` [C] y ocho presets: basic, basic-2, metalic, city, sunset, dawn, warehouse y metalic-2 [C].
- **Luces analíticas.** Directional (intensidad 0,4π ≈ 1,26), Spot, Point, Ambient (apagada) y Hemisphere (1,5) [C]. Las intensidades múltiplos de π [C] apuntan a [H] una migración a luces físicas.
- **Ayudas visuales**: `DirectionalLightHelper` y `PointLightHelper` en un grupo aparte (`lightHelpers`) que se oculta al exportar [H].

### Materiales [C]
- Todo usa `MeshPhysicalMaterial` con `onBeforeCompile` (inyección de shader, unos 150 caracteres) y `customProgramCacheKey` [C]. Valores por defecto: roughness 0,6, metalness 1, `dispersion 0.3`, `side: DoubleSide`.
- La biblioteca se compone de **presets de parámetros más una textura** (`textures/maps/basic/plastic-glossy-white.png`…): plástico brillante, metal, cristal, porcelana, perla, holográfico, neón, pintura de coche con clearcoat, seda, satén, madera lacada, piedra, lava y más (unas 80 miniaturas) [C].
- Hay soporte para `MeshTransmissionMaterial` (el material de cristal de pmndrs, portado) [C: aparece en el bundle] y un flag `isMeshTransmissionMaterialUpdateEnabled` [C].
- Mix tiene cuatro tipos de material fijos: Basic, Metalic, Clay y Glass [C].

### Geometría
- **Primitivas procedurales con parámetros** en el documento: Torus (`tube`, `tubeSegments`, `curveSegments`), Dynamic Cylinder, Dynamic Shape y Dynamic Card, con `extrude`, `bevel`, `bevelType` y `round` [C].
- Las formas y vectores [H] se generan con `SVGLoader` y `ExtrudeGeometry` (ambos están en el bundle [C]); también hay texto 3D con `TextGeometry` [C].
- En Mix, el **bisel del cubo es un morph target** (`morphTargetInfluences: [0.8]`, movido con el slider «Bevel») [C]. Es una técnica barata para un bisel animable.
- Los **modelos de catálogo** (dispositivos, ropa, branding, iconos) son **GLB comprimidos con Draco**: `/assets/model/devices/iphone14pro.glb` seguido de `draco_wasm_wrapper.js` y `draco_decoder.wasm` [C]. KTX2 y Meshopt están en el bundle [C], pero no los he visto cargar.

### Postproceso (Abstract) [C]
- `EffectComposer` de three/examples con *render targets* HalfFloat (`type 1016`) [C].
- Cadena real con un efecto activo: `RenderPass → ShaderPass(halftone) → ShaderPass(adjustments) → OutputPass` [C].
- **Los pases se crean al activarse el efecto**: antes de añadir Halftone, `postPasses` estaba vacío [C].
- Cada efecto es un `ShaderPass` con `tDiffuse` y sus uniforms. Halftone, por ejemplo, tiene `scale, angle, shape, halftoneType, colorMode, fgColor, bgColor, color2..4, paletteCount, paperColor, spacing, softness, invert, shadowPattern` [C].
- `adjustments` es un pase propio (exposición, brillo, contraste, saturación, tono, temperatura y tinte, con conversión RGB↔HSL) que **siempre va el último** y no se puede reordenar (lo dice su tooltip) [C].
- `OutputPass` aplica el tone mapping elegido en *Adjustments* («None (Raw)» por defecto) y la conversión a sRGB [C].
- Por cada efecto se guarda `referenceHeight` y `_userSizeParams` [C], para que [H] los parámetros en píxeles escalen igual al exportar en 2K o 4K que en el viewport.

### Sombras
- Abstract: `shadow` (blur 9, opacity 0,3) y `scene.shadow` (`blur 35, samples 10, type soft`) [C]. [H] Son sombras suaves acumuladas (tipo *AccumulativeShadows*) o un PCSS.
- Mix: `shadow_group` con una `OrthographicCamera`, un plano `MeshBasicMaterial` y un `ShaderMaterial` de desenfoque [C], junto con `HorizontalBlurShader` en el bundle [C]. Es la técnica de **contact shadows** de los ejemplos de three.js: profundidad renderizada desde abajo y desenfocada en dos pasadas.

### Bucle de render [H]
`renderer.info.render.calls` era 0 al medir en reposo, con el contador de frames avanzando [C]. Esto sugiere que **solo se renderiza cuando algo cambia** (en un frame «sucio») o mientras se reproduce la animación. Es buena práctica para no gastar batería.

## 4. Controles de cámara y objetos [C]
- `OrbitControls` con botones del ratón por defecto (izquierdo rota, central hace dolly, derecho desplaza), sin damping y con zoom de 0,46 a 622 unidades.
- `TransformControls` en modo `translate`, espacio `local` y tamaño 1, visible solo con la herramienta «Transform» activa.
- La cámara de Abstract usa **FOV 15°** (un tele que aplana la perspectiva y da el aspecto de producto) [C]; Mix permite cambiar la «Perspective» (15 %) [C].
- Un `Raycaster` con `mouse` y `currentIntersect` sirve para seleccionar haciendo clic en el viewport [C].
- **Navegador de ejes** (el «gizmo» de abajo en el centro): un segundo `<canvas>` 2D de 70 × 70 CSS px (140 × 140 de backing, preparado para HiDPI) con los ejes X, Y y Z en colores [C].

## 5. Exportación [C]
- **Imagen**: PNG o JPG, a 1920×1080, 2560×1440 (Pro) o 3840×2160 (Pro), con marca de agua en la versión gratuita. La imagen sale de `toDataURL`/`toBlob`.
- **Vídeo**: con WebCodecs `VideoEncoder` (`vp09.00.10.08`, contenedor WebM, mensaje de consola *"WebM export (opaque, fast)"*) y, como respaldo, **@ffmpeg/ffmpeg 0.10.1** (wasm).
- **Modelo 3D**: `GLTFExporter`; Mix ofrece «3D Model · glTF».
- Mix tiene tamaños 1008×630 (Free), 2160×1350 (Large) y 2880×1800 (Max), con opción de fondo transparente.

## 6. Red (uso normal, sin sesión)

| Origen | Qué se pide | Notas |
|---|---|---|
| `studio.morflax.com/_nuxt/*.js` | 17 chunks en Abstract; el motor ocupa unos 3 MB (`8d812c2.js`) y la UI 1,6 MB (`c0f645b.js`) [C] | Webpack 4 (`webpackJsonp`) [C] |
| `studio.morflax.com/_nuxt/static/<build>/…/payload.js` | Payloads de páginas generadas, también precargados para Tools, Catalog, Templates, Projects y Pricing [C] | Nuxt `target: static` |
| `static.morflax.com/fonts/…` | Inter y Rogan en WOFF2 [C] | |
| `static.morflax.com/textures/env/*.jpg`, `textures/*.hdr` | Mapas de entorno [C] | |
| `static.morflax.com/textures/maps/**.png` | Unas 80 miniaturas de materiales, que se cargan todas al abrir la librería [C] | Mejorable con carga diferida |
| `static.morflax.com/items/**.png/jpg` | Miniaturas del catálogo [C] | |
| `studio.morflax.com/assets/model/**.glb` + `/assets/decoders/draco_*` | Modelos bajo demanda [C] | |
| `/dashboard/sanctum/csrf-cookie` | Prepara la sesión de Laravel [C] | |
| `morflax.com/api/events`, `projectos.theaode.com/api/ingest`, Google Analytics 4 (`G-5TTF10ME7T`) | Analítica: DataFast, una propia y GA4 [C] | |

Sin sesión no hay llamadas a la API de proyectos. Guardar, abrir y subir ficheros usan las acciones `main/saveProject`, `files/uploadFile` y `files/uploadThumbnail` [C: aparecen en Vuex], que [H] llaman a endpoints REST de Laravel no observados.

## 7. Atajos de teclado
En los bundles solo encuentro `keydown` en OrbitControls (desplazar con flechas) y en perfect-scrollbar [C]. No hay manejadores de `undo/redo` [C: la búsqueda de «undo» y «redo» en el bundle del motor no da resultados]. **[H] Abstract no tiene deshacer ni atajos propios.** Es una carencia que tu editor puede superar, y ya tiene Ctrl/⌘ Z en el editor 2D.

## 8. Lecciones de arquitectura para un editor propio
1. **Separa el documento (JSON versionado) del runtime (three.js)**. Morflax lo hace a medias: comparten el store de Vuex.
2. **Un «handler» por capa** que sabe construir, actualizar y liberar su objeto 3D a partir de `settings`. Es el patrón de Morflax [C: `handlers[]` con `renderer, scene, target, loaders, tasks, materials`] y escala bien.
3. **Pila de postproceso declarativa**: orden canónico más `enabled/visible/params`, pases creados solo al activarse y el ajuste de color fijo al final.
4. **Renderiza solo cuando cambia algo**, con un modo HQ que sube el DPR y el muestreo a demanda.
5. **`preserveDrawingBuffer` solo hace falta al exportar**. Una alternativa más eficiente es renderizar en un `WebGLRenderTarget` y leer con `readPixels` o `toBlob` de un canvas temporal, en vez de tenerlo activo siempre como Morflax.
6. **Un esquema versionado y migraciones** desde el primer día.
