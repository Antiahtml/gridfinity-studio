# Sistema de diseño: medición de la referencia y propuesta propia

La **parte A** documenta lo que usa Morflax, medido con `getComputedStyle` en una ventana de 1440 × 900. La **parte B** propone un sistema **distinto** para Gridfinity Studio: la referencia sirve para entender la calidad, no para copiar su aspecto.

[C] = medido · [H] = deducido

---

## Parte A: medición de Morflax

### A.1 Escala base
- En Abstract, `html { font-size: 15px }` [C]. Todo lo que está en `rem` de Tailwind sale a **0,9375 × los valores habituales**, y por eso aparecen medidas raras como 13,125, 11,25, 9,375 o 22,5 px [C]. Es un truco para hacer más compacta toda la interfaz sin tocar los componentes.
- En Mix, `html { font-size: 16px }` [C].

### A.2 Tipografía

| Rol | Abstract | Mix |
|---|---|---|
| Navegación principal (HOME, TOOLS…) | Rogan 500, 15 px, MAYÚSCULAS, tracking 0,05 em (0,75 px) [C] | Lato 14 px [C] |
| Texto de control (etiquetas de sliders y filas) | Inter 400, 13,125 px, tracking −0,01 em (−0,15 px) [C] | Lato 400, 14 px [C] |
| Pestañas (DESIGN / EFFECTS) | Inter 500, 11,25 px, MAYÚSCULAS, tracking 0,025 em [C] | – |
| Texto secundario y pequeño | Inter 400/500, 11,25 px [C] | Lato 400, 14 px, color atenuado [C] |
| Títulos de panel | Inter 500, unos 13 px [C] | Lato 700, 16 px («Cube», «General») [C] |

Pesos que se cargan: Inter 400 y 500 y Rogan 500 [C]. Están declarados, pero sin cargar, Rogan 300/400/700, Instrument Serif y Conthrax [C], que [H] se usan en otras páginas (la home o el marketing).

### A.3 Color, modo claro (Abstract) [C]

| Token deducido | Valor | Uso observado |
|---|---|---|
| `surface/app` | `#F7F7F8` | Fondo de la aplicación |
| `surface/panel` | `#FFFFFF` | Tarjetas del viewport, el inspector y el timeline |
| `surface/panel-translucent` | `rgba(255,255,255,.8)` | Botones flotantes del viewport (HQ y vistas) |
| `fill/subtle` | `#F3F3F4` | Pista de los sliders y campos numéricos |
| `fill/muted` | `#ECECEF` | Pestaña activa, *chips* y bordes |
| `fill/strong` | `#DEDFE4` · `#D1D2D8` | Pulgares y marcas del timeline |
| `border/hairline` | `#ECECEF` a 0,5 px (se pinta en 1 px con DPR 1) | Todas las tarjetas |
| `text/primary` | `#6F7077` | Casi todo el texto: un gris medio, sin negro |
| `text/strong` | `#4F5057` | Títulos y valores |
| `text/muted` | `#8D8E96` | Pistas y estados vacíos |
| `accent/playhead` | `#EF4444` | Cabezal del timeline y avisos |
| Ejes del gizmo | X rosa/rojo, Y verde, Z azul | Navegador de ejes |

Observación: la interfaz **no tiene color de acento de marca**. Todo es gris y el color lo pone el render. Esa contención es la base de su calidad percibida.

### A.4 Color, modo oscuro (Abstract) [C]
`body #0E0E0F` · paneles `#1E1E1E` · campos `#262626 / #2A2A2A` · pulgares `#3A3A3A` · texto `#A0A0A0` / `#E0E0E0`. **El viewport conserva el fondo blanco de la escena**, porque el modo oscuro solo cambia la interfaz ([abstract-14-dark-mode.png](screenshots/abstract-14-dark-mode.png)).

### A.5 Color en Mix [C]
Texto `#545465` y `#7D8A96`; fondo de escena `#F8F9FD`; *hover* `#F5F6FA`; botón primario negro `#000` con texto blanco; acento violeta `#4337C9` (enlaces) y `#322AFF` (color por defecto del objeto); botón «Upgrade» `#E0E8FF`.

### A.6 Forma, borde y elevación [C]

| Elemento | Radio | Borde | Sombra |
|---|---|---|---|
| Tarjetas grandes (viewport, timeline, inspector) | 22,5 px (`rounded-3xl`) | 0,5 px `#ECECEF` | `0 10px 20px -12px rgba(0,0,0,.05)` |
| Botones de icono y píldora de navegación | 15 px | 0,5 px `#ECECEF` | `0 2px 6px rgba(0,0,0,.03)` (`shadow-main`) |
| Sliders, inputs y filas | 9,375 px | ninguno (relleno `#F3F3F4`) | ninguna |
| *Chips* y filtros | 9999 px (píldora) | ninguno | ninguna |
| Mix: botones y acordeones | 9 a 12 px | 1 px transparente | sombra muy suave en los acordeones |

Las sombras son casi invisibles (opacidad de 3 a 5 %, con desplazamiento negativo). La profundidad la dan el contraste blanco sobre `#F7F7F8` y el borde de medio píxel.

### A.7 Espaciado [C]
- Margen exterior de 15 a 16 px entre el borde de la ventana y las tarjetas; 15 a 16 px también entre tarjetas.
- Inspector de unos 300 px de ancho con 15 px de padding interior; filas de control de 37 a 40 px.
- Barra lateral de iconos de 43 px de ancho, con botones de 38 × 38.

### A.8 Movimiento [C]
- Curva estándar de Tailwind `cubic-bezier(.4,0,.2,1)` a 150, 200 o 300 ms para color y fondo.
- Acordeones animados con `grid-template-rows` más opacidad en 300 ms `cubic-bezier(0,0,.2,1)`, una técnica moderna sin medir alturas.
- Microinteracciones con `cubic-bezier(.2,0,0,1)` a 150 ms (transform y opacidad) en menús y pulgares.
- La píldora de navegación anima su `width` en 300 ms.
- No hay animaciones decorativas en reposo (`document.getAnimations().length === 0`).

---

## Parte B: propuesta para Gridfinity Studio

### B.0 Diagnóstico de partida
Tu `style.css` usa ahora fondo crema `#f6f5f2`, tinta `#1f2328`, acento naranja `#e8833a`, radio único de 10 px y la fuente del sistema. Funciona, pero es justo la combinación crema con acento cálido que hoy se ve en muchísimos proyectos generados. Además, con un único radio para todo no hay jerarquía. Es la parte más fácil de diferenciar.

### B.1 Tema: la mesa de corte del taller
El mundo de Gridfinity son la cama de la impresora, la alfombrilla de corte con su cuadrícula, el pie de rey y el filamento. El vocabulario visual sale de ahí, no del SaaS genérico:
- **El suelo del viewport es la cama**: la cuadrícula de 42 mm dibujada en el plano, con subdivisiones de 7 mm (la unidad de altura de Gridfinity).
- **Las medidas tienen voz propia**: amarillo de pie de rey sobre la escena, y en ningún otro sitio.
- **La interfaz es una herramienta**: gris verdoso frío, cifras tabulares y nada de decoración.

### B.2 Paleta (6 valores)

| Nombre | Hex | Rol |
|---|---|---|
| **Alfombrilla** | `#E3E9E5` | Fondo de la aplicación y del viewport en modo claro: gris verdoso frío, como una alfombrilla de corte descolorida |
| **Papel** | `#F9FBFA` | Superficie de paneles e inspector |
| **Tinta** | `#18231F` | Texto principal y valores (negro verdoso, con buen contraste: unos 15:1 sobre Papel) |
| **Trazo** | `#BFCBC5` | Bordes, cuadrícula fina y separadores |
| **Verde de corte** | `#2D6A55` | Selección, foco y control activo (unos 6:1 sobre Papel) |
| **Pie de rey** | `#F2B807` | Solo superposiciones de medida en 3D y 2D (cotas, tiradores); nunca en la interfaz |

Las piezas toman su color del filamento elegido (PLA blanco, negro, gris o el color del usuario) para que el render no compita con la interfaz. Esta es la lección de Morflax: interfaz neutra y color en la escena.

Modo oscuro: Alfombrilla `#18201D`, Papel `#212A26`, Tinta `#E6ECE9`, Trazo `#3A4842`, Verde de corte `#5FB596`, mientras el amarillo se mantiene.

### B.3 Tipografía
- **Una sola familia: Barlow** (OFL), de estética DIN/señalética técnica, a diferencia de la Inter de la referencia. Pesos 400 y 600, con `font-variant-numeric: tabular-nums` en todos los valores.
- **Barlow Semi Condensed 500** solo en los campos numéricos y las cotas, para que «41,5 mm» quepa en campos estrechos.
- Escala (base 14 px, razón 1,2): 11,7 · **14** · 16,8 · 20,2 · 24,2. Sentence case siempre: nada de etiquetas en mayúsculas.
- ⚠️ Hay que **alojar la fuente** (dos WOFF2), lo que añade archivos al proyecto. **Necesita tu autorización.** Mientras tanto vale `system-ui` con `tabular-nums`.

### B.4 Forma, con radio por jerarquía (no un radio para todo)

| Nivel | Radio | Ejemplo |
|---|---|---|
| Escena | 0 | El viewport ocupa toda la zona central, sin tarjeta |
| Superposición flotante | 12 px | Menús, popovers, barra de herramientas del viewport |
| Panel acoplado | 0 en el lado pegado y 12 en el libre | Inspector |
| Control | 6 px | Inputs, botones y segmentados |
| Interruptor | píldora | Solo los toggles |

Elevación con **un solo nivel de sombra**, y solo en lo que flota sobre el 3D: `0 6px 24px -8px rgba(24,35,31,.18)`. Los paneles acoplados no llevan sombra, solo un borde de 1 px del color Trazo.

### B.5 Diseño de la pantalla

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ▣ Gridfinity Studio   Rejilla · Cajas · A medida        Impresora ▾  Exportar │  44 px, Papel
├────┬──────────────────────────────────────────────────────────┬──────────────┤
│ ⬚  │                                                          │ Caja 3×2×6u  │
│ ⬚  │     viewport a sangre sobre «Alfombrilla»                │ ──────────── │
│ ⬚  │     cuadrícula 42 mm en el suelo, sombra de contacto     │ Tamaño       │
│ ── │                    ┌──────┐                              │ Labio   [■]  │
│ ⤢  │                    │ caja │ ← cotas en amarillo          │ Imanes  [□]  │
│ ⟲  │                    └──────┘                              │ Separadores  │
│    │   ┌──────────────────────────────┐                       │ …            │
│    │   │ Vista ▾  Cotas  Rayos X  HQ  │  barra flotante 12 px  │ Peso 38 g    │
├────┴──────────────────────────────────────────────────────────┴──────────────┤
│ Piezas: A ×4 · B ×2 · tira ×3                       cama 256×256 ▸ 2 placas  │  barra de estado
└──────────────────────────────────────────────────────────────────────────────┘
```

- Contenido **alineado a la izquierda** en los paneles; las cifras alineadas a la derecha en su columna.
- El inspector es **una columna continua con secciones separadas por un trazo**, no una tarjeta por sección como en Morflax. La jerarquía la da el título de sección (600, 14 px) frente al de control (400, 14 px, color atenuado).
- La barra de estado inferior sustituye al timeline de Morflax. En Gridfinity lo relevante no es el tiempo, sino **qué hay que imprimir**.

### B.6 Principios
1. **La audacia va en un solo sitio: la escena.** La cama con su cuadrícula y las cotas en amarillo son lo memorable; el resto de la interfaz se queda callado.
2. **Las cifras son el contenido.** Son tabulares, editables al hacer clic y siempre con su unidad.
3. **El movimiento responde a la persona.** Acordeones con `grid-template-rows` (como Morflax, que funciona bien), transiciones de cámara de 300 ms al cambiar de vista y nada animado en reposo. Se respeta `prefers-reduced-motion`.
4. **Calidad mínima**: foco visible (anillo de 2 px de Verde de corte con 2 px de separación), contraste AA y todos los iconos con `aria-label` (Morflax no lo tiene: su barra lateral sale como botones sin nombre en el árbol de accesibilidad [C]).

### B.7 Revisión de la propuesta frente a lo genérico
- ¿Es crema con terracota? No: es un gris verdoso frío sacado de la alfombrilla de corte. **He cambiado esto respecto a tu paleta actual.**
- ¿Es oscuro con un acento ácido? No: el modo principal es claro, y el amarillo se limita a las cotas.
- ¿Es el kit de tarjetas de SaaS? No: el viewport va sin tarjeta, el inspector es continuo y el radio depende del nivel.
- ¿Hay etiquetas en mayúsculas o fuente monoespaciada para los datos? No: todo en sentence case, y los datos van en Barlow tabular, no en mono. **Esto también cambia**, porque tu CSS usa ahora `--mono` en los identificadores de pieza.
- ¿Se confunde con Morflax? No: ellos usan tarjetas flotantes blancas muy redondeadas (22,5 px), Inter y gris neutro; aquí hay paneles acoplados, Barlow y un tono verde de taller.

### B.8 Tokens listos para aplicar (cuando lo autorices)

```css
:root {
  --c-mat: #E3E9E5;  --c-paper: #F9FBFA;  --c-ink: #18231F;
  --c-line: #BFCBC5; --c-active: #2D6A55; --c-measure: #F2B807;
  --c-ink-2: #4A5852; /* texto secundario, AA sobre papel */
  --font-ui: 'Barlow', system-ui, sans-serif;
  --font-num: 'Barlow Semi Condensed', 'Barlow', system-ui, sans-serif;
  --fs-1: 11.7px; --fs-2: 14px; --fs-3: 16.8px; --fs-4: 20.2px;
  --r-control: 6px; --r-float: 12px;
  --shadow-float: 0 6px 24px -8px rgba(24,35,31,.18);
  --ease-out: cubic-bezier(.2,0,0,1); --t-fast: 150ms; --t-base: 300ms;
}
```
