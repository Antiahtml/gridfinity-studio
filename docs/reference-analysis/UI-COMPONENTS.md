# Componentes de la interfaz

Inventario de los componentes de Abstract y Mix, con capturas, estructura observada y qué aprovechar para Gridfinity Studio.
[C] = observado en el DOM, el árbol de accesibilidad o la captura · [H] = deducido

## Mapa de pantalla

### Abstract
![Abstract, estado inicial](screenshots/abstract-01-initial-effects.png)

```
[logo][Home Tools Catalog Templates Projects]          [Pro Access][Export][+][perfil]
[←]  ┌──────────────── viewport (tarjeta) ───────────────┐ ┌─ inspector ─────────┐
[▢]  │                                                   │ │ Design | Effects ⋯  │
[▢]  │                    objeto 3D                      │ │ acordeones / pila   │
[▢]  │                                                   │ │                     │
[▢]  │                  (gizmo de ejes)   [⧉][▭][HQ]     │ │ [ Add animation ]   │
[⤢⟲⤡]└───────────────────────────────────────────────────┘ └─────────────────────┘
[⊕⊖] ┌ ▶ 0:00.00 ─────────── timeline ────────── 0:10 [✋][+] ┐
[☼?] └─────────────────────────────────────────────────────────┘
```

### Mix
![Mix, estado inicial](screenshots/mix-01-initial.png)

```
[logo][Free ▾] Untitled project      [▢][⚡][☼][⇪]        [👁][⤡][Log in][Export]
┌ capas ──────┐                                         ┌ inspector ───────────┐
│ ▢ Cube 👁⧉✕ │        canvas a pantalla completa       │ Cube              ✕  │
│             │        (detrás de los paneles)          │ Colors  Material     │
│             │                                         │ ▸ Geometry / Scale…  │
│ [Upgrade]   │  [Position][Rotation][Camera][✥][⟲][⌗]  │                      │
└─────────────┘                                  [+][−][?]└────────────────────┘
```

---

## 1. Navegación superior
- **Abstract**: una píldora blanca de 443 × 40 px y radio 15 con enlaces en mayúsculas (Rogan 500, 15 px). A la derecha, el enlace «Pro Access», el botón «Export» con icono y los botones de icono «+» (nuevo proyecto) y «perfil», de 38 × 38 [C].
- **Mix**: barra de 52 px con el logo, un desplegable de plan («Free»), el nombre del proyecto en un input deshabilitado sin sesión [C], cuatro iconos centrales para añadir cosas (elemento, catálogo, luz, subir), y a la derecha vista previa, pantalla completa, «Log in» y el botón primario negro «Export» [C].

**Para Gridfinity:** basta con una barra de 44 px con el modo (Rejilla, Cajas, A medida), la impresora y «Exportar». La navegación de marketing no hace falta.

## 2. Barra lateral de herramientas (Abstract) [C]
Columna de 43 px con tres grupos en cápsulas blancas de radio 15:
1. **Catálogos** (7): Abstract, Shapes & Vectors, Device Mockups, Clothing Mockups, Branding Mockups, Icons y Subir. Cada botón abre un **panel lateral de 300 px** con una rejilla de miniaturas en dos columnas ([abstract-08-left-catalog.png](screenshots/abstract-08-left-catalog.png)).
2. **Herramientas de viewport** (5): Transform, Rotate, Scale, Zoom + y Zoom −. El tooltip aparece al pasar el ratón («Transform») [C].
3. **Tema** (sol/luna) y **ayuda** (?).

**Subir** abre un **diálogo modal** centrado (radio de unos 22 px, fondo atenuado) con tres opciones grandes: *Vector to 3D* (SVG), *Image or video* (JPG, PNG, MP4, MOV) y *3D object* (GLB). Debajo dice «Drag & drop anywhere — file type is detected automatically» [C] ([abstract-09-upload-panel.png](screenshots/abstract-09-upload-panel.png)). Un buen patrón para importar un STL y hacer su hueco.

⚠️ Accesibilidad: los botones salen **sin nombre accesible** (`button [ref]` vacío en el snapshot) [C]. El tooltip es solo visual.

## 3. Viewport
- Tarjeta blanca con radio 22,5 px; el canvas de WebGL va dentro, de 1100 × 805 [C].
- **Navegador de ejes**: canvas de 70 px abajo en el centro, sobre un círculo gris translúcido [C]. [H] Al hacer clic en un eje, la cámara se alinea con él.
- **Botones flotantes** abajo a la derecha: «⧉» (vistas o duplicar, [H]), «▭» (proporción del lienzo, [H]) y **«HQ»** (calidad alta), en blanco translúcido al 80 % [C].
- Mix: canvas a pantalla completa con un zoom +/− y ayuda abajo a la derecha [C].

## 4. Inspector (Abstract)
Panel de unos 300 px, con radio 22,5 px y dos pestañas segmentadas, **DESIGN** y **EFFECTS**, más un menú «⋯» [C].

### 4.1 Design: acordeón de una sola sección abierta [C]
Secciones: Object · Materials · Background · Lighting · Camera · Scene · Rotation · Position. **Abrir una cierra la anterior** (lo he comprobado al pasar de Object a Materials).

| Sección | Contenido observado | Captura |
|---|---|---|
| Object | Selector de capa («Torus») y sliders de parámetros: Tube, Tube Segments, Curve Segments [C] | [abstract-02](screenshots/abstract-02-design-tab.png) |
| Materials | Segmentado **Settings / Library**. Settings: Color (muestra), Roughness, Metalness, Reflectivity, más bloques plegables «Clearcoat +», «Iridescence +», «Emissive +», «Glass +» [C]. Library: filtros en píldora (All, Solid, Metal, Glass…) y una rejilla de esferas de 4 columnas [C] | [03](screenshots/abstract-03-materials-settings.png), [04](screenshots/abstract-04-materials-library.png) |
| Background | Tipos Solid, Linear, Radial, Image, Wallpaper, Skybox y Transparent [C] | [05](screenshots/abstract-05-background.png) |
| Lighting | Segmentado Environment / Directional; selector de HDRI con miniatura («Studio HDRI 43») e Intensity [C] | [06](screenshots/abstract-06-lighting.png) |
| Scene | Desplegable de escena («None») [C]; según el documento, también grid, clay y sombras [C] | [07](screenshots/abstract-07-scene.png) |

**Patrón de control numérico** [C]: etiqueta a la izquierda (13 px, gris), *slider* con pista `#F3F3F4` de radio 9 px y **campo numérico de 48 px** a su derecha, editable (`input text` centrado). Es el mejor patrón de la referencia: arrastrar o escribir en la misma fila.

**Propiedades avanzadas progresivas** [C]: Clearcoat, Iridescence, Emissive y Glass aparecen plegados con un «+». La interfaz básica se queda corta y lo avanzado se abre bajo demanda.

### 4.2 Effects: pila de efectos [C]
![Halftone aplicado](screenshots/abstract-11-halftone-effect.png)
- La cabecera dice «Stack» con un contador (1) y un botón «+» (Add effect).
- **Adjustments** está fijo arriba (tooltip: «Always applied last — can't be reordered»), con un icono de ojo para ocultarlo y el botón «Reset».
- Cada efecto es una tarjeta con **asa de arrastre**, icono, nombre, papelera, ojo y plegado [C].
- Los controles del efecto combinan desplegables (Type: Print, Shape: Circle), sliders con campo, segmentados (Invert Off/On, Mode Source/Palette) y colores (Paper o Match BG).
- El estado vacío dice «Build a look by adding an effect.» [C], dentro de una caja con borde discontinuo.
- **Menú Add effect** agrupado en 6 categorías [C] ([abstract-10](screenshots/abstract-10-add-effect-menu.png)):
  - *Light & Lens*: Bloom, Blur, Chromatic, Vignette, Light Trails
  - *Distortion*: Lens Distortion, Glass Lens, Fractal Glass
  - *Print & Pattern*: Halftone, CMYK, Risograph, Dither, ASCII, Dot Matrix, Bricks, Pointillism
  - *Stylize*: Pixelate, Mosaic, Outline
  - *Retro*: Film Grain, Glitch, CRT
  - *Color & Tone*: Gradient Map, Gradient Overlay, Duotone, Heatmap, Posterize, Threshold

### 4.3 Panel Animation [C]
El botón ancho «Add animation», al pie del inspector, sustituye el contenido del panel por una rejilla de presets con vista previa en miniatura: Linear rotation, In-Out Rotation, Zoom in, Zoom out, Zoom In Rotation, Zoom Out Rotation… Cada uno lleva un «+» y el panel se cierra con «✕» ([abstract-13](screenshots/abstract-13-add-animation.png)).

## 5. Timeline (Abstract) [C]
Tarjeta inferior de 70 px de alto: play ▶, tiempo `0:00.00`, regla de 0 a 10 s con marcas cada 2 s y subdivisiones, cabezal rojo `#EF4444`, puntos de fotograma clave (gris, en unos 5 s), botón «mano» (arrastrar o desplazar, [H]) y «+» para añadir un fotograma clave.

## 6. Exportación
- **Abstract** ([abstract-12](screenshots/abstract-12-export-menu.png)): popover con el segmentado Image / Video, Format PNG / JPG, Resolution con segmentado HD / 2K / 4K y el valor real (1920×1080), el botón «Export Image» y el enlace «Upgrade to remove watermark» [C].
- **Mix** ([mix-09](screenshots/mix-09-export-menu.png)): texto explicativo, interruptor «Transparent» (bloqueado sin Pro), lista de tamaños con candado (Free 1008×630, Large 2160×1350, Max 2880×1800) y «3D Model · glTF» [C].

## 7. Componentes de Mix
| Componente | Descripción | Captura |
|---|---|---|
| Lista de capas | Fila de 38 px: icono, nombre, ojo (visible), duplicar y eliminar. La fila seleccionada lleva fondo gris claro [C] | [mix-03](screenshots/mix-03-two-layers.png) |
| Menú añadir elemento | Lista con miniaturas: Cube, Cylinder, Sphere, Torus, Cone, Pyramid, Capsule, Shape, Card y Text [C] | [mix-02](screenshots/mix-02-add-element-menu.png) |
| Catálogo | Popover de dos columnas: categorías a la izquierda (Device Mockups, Branding, Clothing, High Poly Icons, Low Poly Assets, Basic Icons, Social Media Icons, Hands, Equipment) y rejilla de 3 columnas. Al pasar el ratón por una tarjeta aparecen **⇆ reemplazar** y **+ añadir** [C] | [mix-04](screenshots/mix-04-lightning-menu.png), [mix-05](screenshots/mix-05-device-mockup.png) |
| Inspector del objeto | Colors (una o dos muestras), Material type (4 esferas), «Upload your design» en los mockups y acordeones con sombra: Geometry (Bevel), Scale, Position, Rotation [C] | [mix-06](screenshots/mix-06-device-added.png) |
| Inspector General | Scene (Background, Color, Perspective %, Light helpers), Environment (preset, Intensity, Rotation), Sky/Ground color e Intensity, Shadow [C] | [mix-10](screenshots/mix-10-general-panel.png) |
| Luz | Intensity, Distance, Color y los sliders x, y, z [C] | [mix-08](screenshots/mix-08-point-light.png) |
| Barra inferior | Position, Rotation y Camera (popovers con sliders y campo, más Reset) y un segmentado de modo del gizmo ✥ / ⟲ / ⌗ (mover, girar, escalar) [C] | [mix-11](screenshots/mix-11-shadow-position-presets.png) |
| Interruptor | Buefy `b-switch`: pista gris `#BBBEC1`, activo en negro, radio 50 px [C] | |

## 8. Qué tomar y qué no para Gridfinity Studio

**Tomar (son patrones, no estética):**
1. La fila **slider más campo numérico** editable. Es todavía más importante con milímetros.
2. El **acordeón de una sección abierta** con `grid-template-rows`, para que el inspector no se haga infinito.
3. Las **opciones avanzadas plegadas con «+»**: imanes, labio o paredes por lado solo cuando se piden.
4. El **segmentado de resolución con el valor real visible** («HD · 1920×1080»). En tu caso: «3MF · 1 de cada tipo», «STL · ZIP».
5. Un **panel de miniaturas** para catálogos, como los tipos de cámara o los discos.
6. El **estado vacío que invita a actuar** («Build a look by adding an effect.»).
7. El **modo HQ** como botón explícito.

**No tomar:**
- Las tarjetas flotantes blancas de radio 22,5 en todo: es su firma visual.
- Las etiquetas de pestaña en mayúsculas pequeñas.
- Los iconos sin `aria-label`.
- El timeline, que no aporta nada en Gridfinity. En su lugar, una **barra de piezas a imprimir**.

## 9. Índice de capturas

Todas a 1440 × 900 CSS px, tomadas el 20-12-2026 sin sesión iniciada. Son solo para estudio interno.

| Archivo | Estado |
|---|---|
| [abstract-01-initial-effects](screenshots/abstract-01-initial-effects.png) | Abstract al cargar, pestaña Effects vacía |
| [abstract-02-design-tab](screenshots/abstract-02-design-tab.png) | Pestaña Design con los acordeones cerrados |
| [abstract-03-materials-settings](screenshots/abstract-03-materials-settings.png) | Materials › Settings |
| [abstract-04-materials-library](screenshots/abstract-04-materials-library.png) | Materials › Library |
| [abstract-05-background](screenshots/abstract-05-background.png) | Sección Background |
| [abstract-06-lighting](screenshots/abstract-06-lighting.png) | Sección Lighting (HDRI) |
| [abstract-07-scene](screenshots/abstract-07-scene.png) | Sección Scene |
| [abstract-08-left-catalog](screenshots/abstract-08-left-catalog.png) | Catálogo lateral Abstract, con su tooltip |
| [abstract-09-upload-panel](screenshots/abstract-09-upload-panel.png) | Modal Upload, sobre el catálogo Icons |
| [abstract-10-add-effect-menu](screenshots/abstract-10-add-effect-menu.png) | Menú Add effect |
| [abstract-11-halftone-effect](screenshots/abstract-11-halftone-effect.png) | Efecto Halftone aplicado y sus controles |
| [abstract-12-export-menu](screenshots/abstract-12-export-menu.png) | Popover Export |
| [abstract-13-add-animation](screenshots/abstract-13-add-animation.png) | Panel de presets de animación |
| [abstract-14-dark-mode](screenshots/abstract-14-dark-mode.png) | Modo oscuro |
| [abstract-15-transform-gizmo](screenshots/abstract-15-transform-gizmo.png) | Herramienta Transform activa |
| [mix-01-initial](screenshots/mix-01-initial.png) | Mix al cargar (cubo seleccionado) |
| [mix-02-add-element-menu](screenshots/mix-02-add-element-menu.png) | Menú de primitivas |
| [mix-03-two-layers](screenshots/mix-03-two-layers.png) | Dos capas (Cube y Torus) |
| [mix-04-lightning-menu](screenshots/mix-04-lightning-menu.png) | Catálogo por categorías |
| [mix-05-device-mockup](screenshots/mix-05-device-mockup.png) | Al pasar el ratón por una tarjeta: reemplazar o añadir |
| [mix-06-device-added](screenshots/mix-06-device-added.png) | iPhone añadido (GLB con Draco) |
| [mix-08-point-light](screenshots/mix-08-point-light.png) | Point Light añadida y su inspector |
| [mix-09-export-menu](screenshots/mix-09-export-menu.png) | Popover Export de Mix |
| [mix-10-general-panel](screenshots/mix-10-general-panel.png) | Inspector General (sin selección) |
| [mix-11-shadow-position-presets](screenshots/mix-11-shadow-position-presets.png) | Popover Position de la barra inferior |
