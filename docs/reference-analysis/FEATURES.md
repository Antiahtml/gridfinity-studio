# Funcionalidades

Inventario funcional de Abstract y Mix, con su relevancia para Gridfinity Studio.
[C] = visto en la interfaz o en el estado · [H] = deducido · 🔒 = solo Pro (indicado en la interfaz)

## 1. Matriz comparativa

| Área | Abstract | Mix | ¿Útil en Gridfinity Studio? |
|---|---|---|---|
| **Objetos** | Primitivas paramétricas (Torus, Dynamic Cylinder/Shape/Card, Pipe Star, Pipe Y, Smooth Torus, Ring…) [C] | Cube, Cylinder, Sphere, Torus, Cone, Pyramid, Capsule, Shape, Card, Text [C] | Ya tienes geometría paramétrica propia (rejilla, cajas, huecos); no hace falta |
| **Catálogos** | Shapes & Vectors, Device, Clothing y Branding Mockups, Icons [C] | Device, Branding, Clothing, High/Low Poly, Icons, Social, Hands, Equipment [C]; los elementos de `pmndrs` proceden del mercado CC0 de pmndrs [C: clave `pmndrs`] | **Sí, como patrón**: tus catálogos de cámaras, objetivos y discos pueden usar la rejilla de miniaturas |
| **Subir modelo o imagen** | Panel «Upload» [C] y `files/uploadFile` [C] | «Upload your design» en las pantallas de los mockups [C] | Parcial: importar un STL para hacer su hueco sería una ampliación natural (hipótesis de producto) |
| **Varias capas** | `layers[]` (una por defecto) [C] | Lista de capas con ver, duplicar y borrar [C] | Ya tienes capas de huecos en el editor 2D |
| **Materiales** | MeshPhysical con unas 80 presets, más Clearcoat, Iridescence, Emissive y Glass [C] | Basic, Metalic, Clay y Glass [C] | **Sí**: presets de filamento (PLA mate, PLA seda, PETG, «arcoíris») para vista previa y renders |
| **Fondo** | Solid, Linear, Radial, Image, Wallpaper, Skybox, Transparent [C] | Solid, color [C] | Poco: basta con uno neutro y otro transparente al exportar PNG |
| **Iluminación** | HDRI (Studio_HDRI_43) más Directional, Spot, Point, Hemisphere y Ambient [C] | 8 presets de entorno, luces Directional, Point y Spot añadibles, cielo y suelo [C] | **Sí**: un HDRI de estudio neutro marca la diferencia de calidad |
| **Sombras** | Sombra suave (blur, muestras) y shadowMap PCF [C] | Contact shadow con interruptor [C] | **Sí**: la sombra de contacto ancla la pieza a la cama |
| **Cámara** | FOV 15°, vistas, zoom [C] | Perspective %, presets de posición, rotación y cámara [C] | **Sí**: vistas predefinidas y un FOV bajo para el aspecto de producto |
| **Posición y rotación de escena** | Secciones Rotation y Position [C] | Popovers con sliders y Reset [C] | Ya existe |
| **Postproceso** | 30 efectos en 6 categorías y Adjustments con tone mapping [C] | No hay [C] | **Solo lo útil**: SMAA, Outline de selección, y si acaso AO. Los efectos artísticos (halftone, ASCII…) no aportan |
| **Animación** | Timeline, fotogramas clave, presets (rotaciones y zooms) y exportación de vídeo [C] | No hay [C] | Opcional: un giro de 360° para compartir la pieza (GIF o WebM) |
| **Exportación de imagen** | PNG/JPG, HD; 2K y 4K 🔒; marca de agua en Free [C] | 1008×630; Large y Max 🔒; Transparent 🔒 [C] | Útil: captura PNG de la pieza para documentarla o compartirla |
| **Exportación de vídeo** | WebM (WebCodecs VP9) y respaldo con ffmpeg.wasm [C] | – | Opcional |
| **Exportación 3D** | GLTFExporter en el bundle [C] | «3D Model · glTF» [C] | Ya exportas STL y 3MF, que es lo que importa para imprimir |
| **Proyectos en la nube** | Guardar, duplicar, plantillas públicas (necesita sesión) [C: acciones Vuex] | Guardar y plantillas [C] | No: tú guardas en un `.gridfinity.json` local y en el navegador, sin servidor (es una ventaja) |
| **Modo oscuro** | Sí [C] | No [C] | Recomendable |
| **Deshacer y rehacer** | No encontrado [H] | No encontrado [H] | **Ya lo tienes** en el editor 2D; conviene extenderlo |
| **Atajos de teclado** | Ninguno propio encontrado [H] | Ninguno propio encontrado [H] | Ya tienes V, R, C, P, L y D; ventaja propia |
| **Calidad HQ** | Botón «HQ» en el viewport [C] | – | **Sí** |
| **Planes y pagos** | Pro / Pro Max / Lifetime, Stripe [C: estado `profile.plans`; *checkout* en acciones] | Free / Pro [C] | No aplica |

## 2. Funcionalidades de Abstract en detalle

### Objetos paramétricos [C]
Cada objeto tiene sus propios parámetros (Torus: Tube, Tube Segments, Curve Segments) y unos comunes de modelado: `extrude`, `bevel`, `bevelType (out)`, `bevelOffset`, `round` y `spread`.

### Biblioteca de materiales [C]
Filtros All, Solid, Metal y Glass. Ejemplos de nombres: Basic, Plastic Glossy (blanco, amarillo, verde, negro, azul claro), Plastic Glow (naranja, azul), Metal 2, Metal 006, Metal Asphalt, Porcelain, Pearl, Holographic, Blue/Warm Glow, Neon Blue/Pink, Clearcoat Car Paint, Brushed Steel, Silk, Satin, Lacquered Wood, Snow, Sponge, Wood, Stone, Grass, Glass (Foam, Painted, Frosted, Droplets), Ice, Fur, Fabric Padded, Gems, Hammered Metal, Aluminium Foil, Vinyl, Lava.

### Pila de efectos [C]
30 efectos (lista en [UI-COMPONENTS.md §4.2](UI-COMPONENTS.md)). Ocultar sin borrar, reordenar y Adjustments siempre al final con siete controles y tone mapping.

### Animación y exportación de vídeo [C]
Presets de cámara y objeto con miniatura animada; duración de 5 s; timeline de 10 s; exportación WebM por WebCodecs con ffmpeg.wasm de respaldo.

## 3. Funcionalidades de Mix en detalle [C]
- Composición de **varios objetos** (primitivas y catálogo) en una escena, con capas.
- Catálogo con **reemplazar o añadir**.
- Luces añadibles con sus *helpers* visibles (interruptor «Light helpers»).
- Bisel del cubo con morph target.
- Barra inferior de presets de posición, rotación y cámara, más el modo del gizmo.
- Exportación a glTF.

## 4. Funcionalidades que tu editor ya tiene y Morflax no
- Geometría **sólida y válida para imprimir** (manifold-3d), no solo visual.
- Ajuste a la rejilla de 42 mm, imanes, labio, alinear y repartir con guías inteligentes.
- Deshacer y rehacer, y atajos de herramienta.
- Funciona entero en el navegador, sin cuenta ni servidor.

**Conclusión:** lo que hay que traer de Morflax es la **calidad del render y la pulcritud del inspector**, no sus funcionalidades. Tu producto resuelve otra tarea.
