# Plan de implementación: calidad gráfica equivalente y diseño propio

**Estado:** propuesta. No he cambiado nada de la app. Cada fase dice qué toca y si necesita algo nuevo (dependencias, fuentes o recursos). **Lo marcado con ⚠️ necesita tu autorización antes de empezar.**

## Punto de partida (leído en `src/viewer.js`)
- `WebGLRenderer({ antialias: true })`, DPR limitado a 2.
- Una HemisphereLight y dos DirectionalLight. No hay mapa de entorno ni tone mapping explícito.
- `MeshStandardMaterial`, con `flatShading` en algunas piezas.
- Suelo `MeshBasicMaterial #e4e7ea` y líneas discontinuas.
- `setAnimationLoop` renderiza **en cada frame**, aunque no cambie nada.
- `CSS2DRenderer` para etiquetas; `RoundedBoxGeometry` de los addons.
- Dependencias: `three ^0.187`, `manifold-3d`, `fflate` y `vite`.

**Buena noticia:** casi todo lo que da a Morflax su calidad está en `three/addons`, que ya tienes instalado (EffectComposer, OutputPass, SMAAPass, RoomEnvironment, RGBELoader, TransformControls, ContactShadows de los ejemplos). **No hace falta ninguna dependencia nueva para las fases 1 a 4.**

---

## Fase 1: render (la diferencia más visible)

| Paso | Qué | Por qué (referencia) |
|---|---|---|
| 1.1 | `renderer.toneMapping = AgXToneMapping` (o ACESFilmic), `toneMappingExposure ≈ 1` y `outputColorSpace = SRGBColorSpace` | Morflax aplica el tone mapping en el OutputPass y deja elegirlo [C]. AgX trata mejor los blancos del PLA |
| 1.2 | Entorno con `PMREMGenerator.fromScene(new RoomEnvironment())` | Equivale al HDRI de estudio de Morflax [C], **sin descargar archivos**. Más adelante se puede cambiar por un HDRI real (⚠️, ver 1.6) |
| 1.3 | Bajar o quitar las luces analíticas: una DirectionalLight suave con sombra y la Hemisphere al mínimo | Con IBL, las luces solo marcan la dirección de la sombra |
| 1.4 | `MeshPhysicalMaterial` para las piezas, con presets de filamento: *PLA mate* (roughness 0,55, clearcoat 0), *PLA seda* (roughness 0,25, clearcoat 0,6, sheen), *PETG* (roughness 0,15, transmission 0,2), *gris de prototipo* | Biblioteca de presets como la de Morflax [C], adaptada a filamentos reales |
| 1.5 | **Sombra de contacto** bajo la pieza, con la técnica de `webgl_shadow_contact` de los ejemplos: cámara ortográfica desde abajo, render de profundidad y dos pasadas de `HorizontalBlurShader`/`VerticalBlurShader` | Es lo que usa Mix [C: `shadow_group` con OrthographicCamera y ShaderMaterial] |
| 1.6 ⚠️ | *(Opcional)* Un HDRI de estudio CC0 de Poly Haven de 1k (unos 1,5 MB) en `public/` | Más realismo en metal y PETG. **Es un recurso descargado, así que necesita autorización** |

**Criterio de hecho:** una caja 2×1×3u en PLA mate se ve con volumen suave, bordes leídos por los reflejos y apoyada en la cama, sin luces «planas». Comparar con capturas antes y después.

## Fase 2: rendimiento y calidad bajo demanda
| Paso | Qué |
|---|---|
| 2.1 | **Renderizar solo cuando algo cambia**: marcar un `needsRender` al cambiar los controles, la geometría o el tamaño, y quitar el render continuo. Morflax tiene 0 draw calls en reposo [C] |
| 2.2 | Botón **HQ**: sube el DPR a 2 y activa SMAA más el muestreo de sombra suave mientras la cámara está quieta. Durante la órbita se baja a DPR 1 |
| 2.3 | `EffectComposer` con un target HalfFloat: `RenderPass → (OutlinePass de selección) → SMAAPass → OutputPass`. Igual que Morflax [C], pero solo con lo útil |
| 2.4 | Captura PNG del viewport con un render a un `WebGLRenderTarget` del tamaño pedido (sin activar siempre `preserveDrawingBuffer`), con fondo transparente opcional |

> **Hecho (20-12-2026):** 2.1, 2.2 y 2.4. El 2.3 (composer) queda **aplazado a propósito**. El lienzo ya tiene antialiasing MSAA y el tone mapping del renderer. Un `EffectComposer` sin efectos solo añadiría pasadas y perdería el MSAA salvo con un render target multimuestra. Tendrá sentido cuando haya un contorno de selección (OutlinePass). La alta calidad se consigue dibujando al doble de resolución con la vista quieta (supermuestreo), que limpia los bordes mejor que SMAA.

## Fase 3: escena con identidad propia (la cama de impresión)
| Paso | Qué |
|---|---|
| 3.1 | Suelo con **cuadrícula de 42 mm** y subdivisiones de 7 mm, hecho con un shader de cuadrícula infinita que se desvanece con la distancia en vez de con líneas. Color Trazo sobre Alfombrilla ([DESIGN-SYSTEM §B.2](DESIGN-SYSTEM.md)) |
| 3.2 | Contorno de la **cama de la impresora elegida** (ya tienes `printers.js`) dibujado en el suelo |
| 3.3 | **Cotas en amarillo «pie de rey»** con CSS2DRenderer (ya lo usas), clicables para editar la medida |
| 3.4 | Vistas predefinidas (planta, frente e isométrica) con transición de 300 ms y FOV bajo (unos 20°, más cerca del aspecto de producto que el actual). Respeta `prefers-reduced-motion` |
| 3.5 | `controls.enableDamping = true` y `dampingFactor = 0.08` |

> **Hecho (20-12-2026):** 3.1 a 3.5. La cuadrícula del suelo está en `src/bed-grid.js`. La cama se dibuja alrededor de la caja o de la primera pieza de la rejilla, y en naranja si la pieza no cabe. Pulsar una cota en «Cajas a medida» lleva a su campo del panel: es la forma sencilla de «editar la medida». Las vistas son 3D, Planta y Frente, con FOV de 20° y transición de 300 ms que gira alrededor de la pieza.

## Fase 4: interfaz con el nuevo sistema de diseño
| Paso | Qué |
|---|---|
| 4.1 | Sustituir los tokens de `style.css` por los de [DESIGN-SYSTEM §B.8](DESIGN-SYSTEM.md): paleta Alfombrilla, Papel, Tinta y Verde de corte, radios por jerarquía y una sola sombra |
| 4.2 | Inspector: fila **etiqueta, slider y campo con unidad**; acordeón de una sección abierta con `grid-template-rows`; opciones avanzadas plegadas con «+» |
| 4.3 | Viewport a sangre, con una barra flotante (Vista, Cotas, Rayos X, HQ) y una barra de estado de piezas a imprimir |
| 4.4 | Accesibilidad: `aria-label` en todos los iconos, foco visible y contraste AA (Morflax falla aquí [C]) |
| 4.5 | Modo oscuro con los tokens alternativos |
| 4.6 ⚠️ | Fuente **Barlow** y **Barlow Semi Condensed** (OFL) alojadas en `public/fonts` (4 WOFF2, unos 80 kB). **Son archivos nuevos y necesitan autorización.** Sin ellas, `system-ui` con `tabular-nums` |

> **Hecho (20-12-2026):** 4.1, 4.4 y 4.5 completos; 4.2 y 4.3 en parte.
> - **4.2:** las secciones del panel se pliegan pulsando su título (`src/sections.js`), todas abiertas al principio y recordadas en el navegador, en lugar de un acordeón con una sola abierta, que obligaría a abrir y cerrar sin parar. Las «Opciones avanzadas» llevan «+». No he añadido sliders: los campos numéricos con unidad ya son exactos, y un slider por campo alargaría mucho el panel.
> - **4.3:** la barra flotante tiene radio de 12 px y la sombra única. Queda pendiente la barra de estado inferior de piezas, porque la lista de piezas ya está en el panel derecho.
> - **4.6 (autorizado y hecho):** Barlow 400, 500 y 600 y Barlow Semi Condensed 500, subconjunto latino de Fontsource, en `src/fonts/` con su licencia OFL. Vite las empaqueta con nombre con hash, así funcionan también con `base: './'` en GitHub Pages.

## Fase 5 (opcional): compartir
| Paso | Qué |
|---|---|
| 5.1 | Giro de 360° exportado a WebM con **WebCodecs `VideoEncoder`** (API del navegador, sin dependencias), como hace Morflax [C] |
| 5.2 ⚠️ | Si se quiere un MP4 o WebM bien empaquetado, `mp4-muxer` o `webm-muxer` (unos 30 kB). **Es una dependencia nueva y necesita autorización.** No recomiendo ffmpeg.wasm (más de 20 MB) |

> **Hecho (20-12-2026), por otro camino:** botón «Vídeo» con un giro de 360° de 6 s, de hasta 1920 px de ancho, a 12 Mb/s. En lugar de WebCodecs y un muxer, usa `MediaRecorder` sobre `canvas.captureStream()`: es del navegador y ya entrega el archivo empaquetado, así que **5.2 deja de hacer falta** (no hay dependencia nueva). Sale MP4 (H.264) en Chrome y Safari, y WebM en Firefox. La luz principal gira con la cámara para que la pieza se vea iluminada desde todos los lados. Límite: graba en tiempo real, así que si el ordenador va justo el vídeo puede tener tirones; WebCodecs codificaría fotograma a fotograma sin ese problema.

---

## Orden recomendado y esfuerzo

| Fase | Esfuerzo | Impacto visual | Dependencias nuevas |
|---|---|---|---|
| 1. Render | Medio | ★★★★★ | Ninguna (1.6 opcional ⚠️) |
| 2. Rendimiento y HQ | Bajo | ★★★ | Ninguna |
| 3. Cama y cotas | Medio | ★★★★ | Ninguna |
| 4. Interfaz | Alto | ★★★★ | Fuente opcional ⚠️ |
| 5. Vídeo | Bajo-medio | ★★ | Muxer opcional ⚠️ |

Sugerencia: **1 → 2 → 3** en un primer bloque (todo dentro de `viewer.js` y sin tocar la lógica de geometría), y **4** después, por pantallas: primero Cajas, que es la más sencilla.

## Riesgos y cómo verificarlos
- **Tone mapping y colores de pieza**: AgX desatura. Hay que comprobar que los colores de pieza (`PIECE_COLORS`) siguen distinguiéndose y, si no, compensar la saturación del color base.
- **Rendimiento en portátiles**: medir los fps al orbitar con una rejilla de 6×6 piezas antes y después de la fase 1, con el DPR limitado.
- **Tests**: los cambios de las fases 1 a 3 son de visualización y no deberían afectar a `npm test` (geometría), pero hay que ejecutarlo en cada fase.
- **Capturas comparativas** en `docs/reference-analysis/screenshots/` (antes y después) para cada fase.

## Límites legales y éticos del análisis
- Solo se han usado recursos públicos que el navegador recibe en un uso normal. No he descargado ni reutilizado código, shaders, texturas, modelos ni fuentes de Morflax, y este plan no lo necesita.
- Los nombres de producto, la marca y las miniaturas de Morflax solo aparecen en las capturas de referencia, para estudio interno. **No incluyas esas capturas en un repositorio público** sin considerar sus derechos.
- La propuesta visual (paleta, tipografía y distribución) es deliberadamente distinta de la de Morflax.
