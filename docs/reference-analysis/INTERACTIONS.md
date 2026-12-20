# Interacciones, controles y animaciones

[C] = probado o visto en el código · [H] = deducido

## 1. Viewport 3D

| Gesto | Resultado | Fuente |
|---|---|---|
| Arrastrar con el botón izquierdo | Orbitar alrededor de `target (0,0,0)` | OrbitControls, `mouseButtons.LEFT = ROTATE` [C] |
| Rueda o botón central | Dolly entre 0,46 y 622 unidades | [C] |
| Arrastrar con el botón derecho | Desplazar en el plano de pantalla | [C] |
| Damping | **Desactivado** (`enableDamping: false`); la cámara se para en seco [C] | Mejorable: activar damping 0,08 hace la órbita más suave |
| Clic en un objeto | Seleccionar con Raycaster (`currentIntersect`) | [C] objetos; [H] comportamiento |
| Herramienta Transform | Muestra `TransformControls` (translate, espacio local); la órbita sigue activa a la vez y [H] se desactiva durante el arrastre (`inAction` en `global`) | [C] [abstract-15](screenshots/abstract-15-transform-gizmo.png) |
| Rotate y Scale | Cambian `mode` del gizmo | [C] botones; [H] mapeo |
| Zoom + y − | Botones de la barra lateral, de la de Mix y del viewport | [C] |
| Navegador de ejes | Canvas 2D aparte; [H] clic para alinear la vista | [C] elemento |

En Mix el gizmo de transformación se ve siempre sobre el objeto seleccionado y la barra inferior cambia de modo (✥ / ⟲ / ⌗) [C].

**Recomendación:** separar el arrastre del gizmo y la órbita con el evento `dragging-changed` de TransformControls (`controls.enabled = !event.value`). Es el patrón documentado de three.js.

## 2. Inspector
- **Acordeón**: abrir una sección cierra la anterior [C], con una animación de `grid-template-rows: 0fr → 1fr` y opacidad en 300 ms `cubic-bezier(0,0,.2,1)` [C].
- **Slider y campo**: el slider actualiza el campo y [H] el campo acepta escritura y aplica al perder el foco o con Intro. El render se actualiza en vivo durante el arrastre [C: visible al probar Halftone].
- **Pestañas Design / Effects**: cambian el contenido sin animación de deslizamiento; solo el fondo de la pestaña activa cambia (`#ECECEF`) [C].
- **Bloques «+»** (Clearcoat…): se despliegan en línea [C].
- **Pila de efectos**: se reordena arrastrando el asa [C: icono de asa]; con [H] SortableJS (aparece en el bundle de Mix) o arrastre nativo. El ojo oculta el efecto sin borrar sus parámetros (`visible` frente a `enabled` en el documento [C]).

## 3. Menús y popovers
- **Export**: popover anclado al botón; se cierra con Escape [C].
- **Add effect**: menú con categorías [C]; al elegir un efecto se añade a la pila y se abre su tarjeta, y el viewport se actualiza al instante [C].
- **Catálogo de Mix**: al pasar el ratón por una tarjeta aparecen dos acciones, **reemplazar** el objeto seleccionado o **añadir** uno nuevo [C]. Es un buen patrón para «cambiar el modelo de cámara sin perder la posición».
- **Tooltips** en la barra lateral, a la derecha del icono, con texto de una palabra («Transform», «Abstract») [C].

## 4. Timeline y animación (Abstract)
- Play y pausa; tiempo con centésimas (`0:00.00`) [C].
- Por defecto la duración es de 5 s, con dos fotogramas clave en 0 y 5000 ms (rotación y de 0 a 2π, una vuelta completa) y easing `Linear.None` [C].
- Los presets de animación se añaden desde un panel con miniaturas [C].
- `timelineClock {time, playing, scrubbing}` [C]: el estado *scrubbing* indica que se puede arrastrar el cabezal y el render sigue el tiempo.
- [H] Interpolación con Tween.js (nombres de easing `Linear.None`, `Quadratic.InOut`…).

## 5. Microinteracciones y transiciones medidas [C]

| Elemento | Transición |
|---|---|
| Botones e iconos | color, fondo y borde en 150 ms `cubic-bezier(.4,0,.2,1)` |
| Sliders | 300 ms en color y fondo |
| Acordeón | `grid-template-rows` y opacidad en 300 ms `cubic-bezier(0,0,.2,1)` |
| Menús | opacidad, transform y filter en 150 ms `cubic-bezier(.2,0,0,1)` |
| Pulgares y *chips* | transform en 100 o 150 ms |
| Píldora de navegación | `width` en 300 ms |
| Modo oscuro | cambio inmediato de clases `dark:` [C] |
| En reposo | **0 animaciones activas** (`document.getAnimations()`) [C] |

## 6. Teclado y accesibilidad
- Escape cierra popovers [C].
- No he encontrado atajos propios ni deshacer o rehacer en los bundles; solo los de OrbitControls y perfect-scrollbar [C: búsqueda en el código]. **[H] No hay historial de deshacer.**
- Los botones de icono no tienen nombre accesible [C].
- Mix muestra un tutorial al entrar la primera vez (`profile.tutorial: true`) [C].

## 7. Carga y estados
- Hay flags separados `loading`, `loadingAssets`, `loadingGeometry` y `loadingTexture` [C], que [H] permiten mostrar un indicador local (por ejemplo, en la miniatura del material) en vez de bloquear la pantalla.
- Mix muestra una miniatura de sustitución (`img/placeholder.jpeg`) mientras cargan las imágenes [C].
- Error observado en Mix al añadir un mockup: `TypeError: Cannot read properties of undefined (reading 'aspectRatio')` [C]. Aun así, el modelo se carga.

## 8. Recomendaciones de interacción para Gridfinity Studio
1. **Clic en una cifra para editarla**, en el inspector y en la escena. Ya lo haces en el plano de cámaras: llévalo también a la vista 3D, con cotas amarillas clicables.
2. **Arrastre con incrementos de Gridfinity**: en las cajas, el ancho salta de una celda (42 mm) en una y la altura en unidades de 7 mm. Con Mayús, paso fino; con Alt, libre (como ya haces en el editor 2D).
3. **Damping en la órbita** (0,08) y **transiciones de cámara** de 300 ms entre vistas predefinidas (planta, frente, isométrica), desactivadas con `prefers-reduced-motion`.
4. **Deshacer y rehacer global** (Ctrl/⌘ Z), que Morflax no tiene, con el mismo historial para el inspector y la escena.
5. **Reemplazar sin perder la posición** (patrón ⇆ de Mix) al cambiar un modelo de cámara o de disco.
6. **Renderizar solo cuando algo cambia**, con un indicador sutil mientras el *worker* de manifold recalcula la geometría.
