# Gridfinity Studio

Generador web de piezas [Gridfinity](https://gridfinity.xyz) que funciona entero en el navegador: no hace falta instalar nada ni hay servidor.

## Qué hace (versión 0.1)

**Rejilla (baseplate)**
- Mides el interior del cajón y calcula cuántas celdas de 42 mm caben.
- El sobrante se convierte en un borde macizo (repartido a ambos lados o pegado a uno) para que la rejilla no se mueva. Puedes desactivarlo o elegir su altura: a ras de la rejilla, más bajo para ahorrar plástico o más alto para que haga de tope contra las paredes.
- El relleno puede ir **pegado a la rejilla** o **como pieza aparte**: tiras sueltas que colocas entre la rejilla y las paredes (por ejemplo, todo acumulado al fondo del cajón). Las tiras largas se parten en tramos que caben en la cama, y las de menos de 1,2 mm se omiten con un aviso.
- Incluye toda la gama de Bambu Lab (A1 mini, A1, A2L, P1P, P1S, P2S, P3C, X1 Carbon, X1E, X2D, H2S, H2D, H2D Pro, H2C, H3C) y otras impresoras habituales; la lista está en `src/core/printers.js`.
- Divide la rejilla en piezas que caben en la cama de tu impresora, equilibrando su tamaño. Si sale con menos piezas, las gira 90°.
- Solo redondea las esquinas exteriores del conjunto; las uniones entre piezas quedan rectas.
- Tres estilos: **marco** (ligero), **con imanes** (huecos de 6,5 × 2,4 mm y suelo vaciado) y **suelo macizo**.
- Agrupa las piezas iguales, también las que solo están giradas (y las tiras de relleno volteadas), y reparte las celdas de forma simétrica para que haya menos tipos distintos.
- Vista 3D y descarga en **3MF** (una pieza de cada tipo, con cuántas imprimir en el nombre; opcionalmente con todas las copias) o **STL** (ZIP con un archivo por tipo, `...-imprimir-x6.stl`, y un `LISTA-DE-IMPRESION.txt`).
- Peso estimado en PLA, PETG o ABS.

**Cajas (bins)**
- Tamaño en celdas y altura en mm (en pasos de 7 mm, como manda Gridfinity; si escribes otra medida se ajusta a la más cercana), con base Gridfinity estándar (41,5 mm por celda, 0,25 mm de holgura).
- Labio apilable opcional: otra caja encaja encima.
- Separadores a lo ancho y a lo largo, con el tamaño de cada compartimento calculado.
- Rampa curva delantera para sacar piezas pequeñas y pestaña para etiqueta (entera, izquierda, centro o derecha).
- Huecos para imanes de 6 × 2 mm en la base, grosor de pared y suelo configurables.
- Descarga en STL o 3MF indicando cuántas copias imprimir.
- Los tests comprueban que la caja se apoya en la rejilla sin chocar y que dos cajas se apilan bien.

**Cajas a medida**
- Editor 2D (vista desde arriba, en mm, con la cuadrícula de 42 mm marcada) y vista 3D que se actualiza mientras dibujas.
- Huecos rectangulares (con esquinas redondeadas), circulares, polígonos punto a punto, contornos a mano alzada y huecos para el dedo.
- Cada hueco tiene medidas exactas que se pueden escribir, profundidad propia, giro y nombre; se mueven y redimensionan con el ratón o con las flechas.
- Holgura configurable alrededor de cada objeto, pared y suelo mínimos, labio apilable e imanes.
- Paredes opcionales por lado: sin pared, los huecos llegan al borde y el objeto puede sobresalir de la caja (y cortan también el labio de ese lado).
- «Ajustar la caja a los huecos» elige el tamaño mínimo en celdas y centra las formas.
- Avisa si un hueco se sale de la caja o pide más profundidad de la que cabe.
- **Imán y medidas, como en Illustrator**: al arrastrar, el hueco se pega a los bordes y al centro de los demás y de la caja (líneas magenta) y a la misma separación que ya hay entre otros dos (distancia en verde). Con Alt pulsado se mueve libre; el botón «Imán» lo apaga. Al elegir un hueco se ven las distancias hasta el vecino más cercano en cada dirección y hasta el borde de la caja, con la **pared** de plástico que queda (descontada la holgura).
- **Elegir varios**: Mayús + clic, un recuadro arrastrando en vacío o ⌘/Ctrl A. Se mueven juntos y Supr los borra todos.
- **Alinear y repartir**: izquierda, centro, derecha, arriba, medio y abajo, con el resto de huecos o con la caja; repartir con la misma separación, por toda la caja o dejando una pared fija entre huecos (p. ej. 3 mm). Sin nada elegido se ordenan todos. Los huecos de una misma fila o columna se mueven juntos, para que nunca se monten unos encima de otros.
- Deshacer y rehacer (Ctrl/⌘ Z); atajos V, R, C, P, L y D para las herramientas.
- Guarda el diseño en un archivo `.gridfinity.json` para abrirlo más tarde, y descarga STL o 3MF.
- Al empezar, pregunta para qué es la caja: **libre** (dibujas los huecos), **fotografía** o **discos externos** (HDD y SSD).
- **Fotografía**: catálogo de tipos de cámara (réflex, sin espejo, telemétrica, analógica de carrete, compacta, de acción y una **personalizada** que empieza por una caja) y de objetivo (fijo, pancake, zoom, tele). Cada uno abre un **plano acotado** que se redibuja a escala mientras metes las medidas:
  - El plano es un editor visual: herramientas a la izquierda, el plano en el centro y las propiedades a la derecha. **Pulsa cualquier número** para escribir la medida (Intro aplica, Tab pasa a la siguiente) o **arrastra los puntos naranjas** para estirar cada pieza (con Mayús, de 0,1 en 0,1 mm). Deshacer y rehacer con Ctrl/⌘ Z.
  - Cámara: vista frontal y desde arriba con cotas A–J (cuerpo, empuñadura, visor, montura y objetivo montado); botones para poner o quitar empuñadura, joroba del visor y objetivo montado.
  - **Añadidos** de cámara: correa (anilla y tira de tela, a un lado o a los dos), zapata, disparador, diales y cualquier otro saliente. Se añaden desde la barra, se pulsan en el plano para elegirlos, se **arrastran** para moverlos (la correa, arriba y abajo en la vista frontal), se estiran con sus puntos. La posición de diales, zapata, disparador y salientes se mide **desde un lateral del cuerpo hasta su borde** (o desde el centro, para la zapata sobre el visor), y se quedan pegados a ese lateral aunque cambies el ancho de la cámara y aparecen como capas en el panel (Supr los borra). Solo hacen hueco si caen dentro de su profundidad: de pie, las correas bajas; tumbada boca arriba, los diales, la zapata y las correas. Izquierda y derecha son siempre las de la cámara **vista de frente** (la empuñadura a la izquierda): igual en las dos vistas del plano y en la caja, de pie o tumbada.
  - **Rueda trasera** (la de pasar la película): sobresale por detrás de la cámara. Se coloca por su altura desde la base y su distancia a un lateral. De pie, alarga el hueco por detrás; tumbada boca arriba, queda debajo y se le hace un **hueco redondo más hondo** solo donde está.
  - **Objetivo montado por tramos** (sección «Objetivo montado» del plano): el objetivo puesto en la cámara puede tener varios tramos (Ø y largo de cada uno, de la montura hacia delante), como un objetivo suelto, o copiarse de uno ya creado: de «Tu equipo», de los que hay en la caja o de los tipos. I (Ø mayor) y J (largo total) salen de los tramos; el hueco de pie, el plano y la vista 3D siguen cada tramo.
  - **Forma del cuerpo** (caras curvas): con medidas de pie de rey. A, B y C son lo que mide la cámara en lo más gordo y en la sección «Forma del cuerpo» se escribe lo que mide **en los extremos**: ancho junto a la cara delantera y la trasera, fondo junto a los laterales y alto en los extremos (si la parte de arriba es curva), eligiendo qué caras se curvan. También se puede hacer a mano con la herramienta **Dar forma** (F): unos puntos morados sobre cada cara que se arrastran hacia dentro para curvarla. El plano dibuja la curva con la caja máxima en trazos, el hueco se ciñe a ella (de pie o tumbada) y la vista 3D la muestra.
  - **Posición del objetivo con pie de rey**: en la vista frontal, el objetivo se coloca por la **distancia de su borde a cada lado de la cámara** (izquierda, derecha, base y lo más alto), y su diámetro se escribe en el centro del círculo. Al cambiar una distancia, la del lado contrario se ajusta sola; al cambiar el diámetro, se quedan las distancias ya medidas a la izquierda y a la base. También se puede **arrastrar el objetivo**. Por defecto va a media altura del cuerpo.
  - Objetivo: tramo a tramo, de la montura al frontal, cada diámetro con su largo; herramientas para partir un tramo en dos (S), borrarlo (E) o añadir otro al frontal. Cambiar el total estira todos los tramos a la vez.
  - Se guarda de pie, bocabajo (objetivos) o tumbada. Un objetivo de pie lleva un hueco escalonado que sigue sus diámetros (sin voladizos); tumbado, una cuna redonda con el perfil de cada tramo.
  - Un objetivo tumbado puede ir en **cuna completa** (hueco macizo, robusta y apilable) o **sobre sillas**: unas paredes transversales con la muesca del tramo que tocan, más dos topes redondeados en los extremos para que no se deslice (cada tope se puede quitar por separado, desde el plano —con la goma o sus casillas— o desde el panel del objetivo). Las sillas se arrastran a lo largo del objetivo en el plano y se puede cambiar su grosor, añadir más o borrarlas. Si en la caja solo hay objetivos sobre sillas, la caja sale **vacía**: suelo, sillas, topes y un borde bajo (14 mm por defecto, sin labio), con el objetivo a 3 mm del suelo. Gasta menos de la mitad de filamento; a cambio, el objetivo sobresale y la caja no se apila.
  - En la vista 3D las cámaras y los objetivos se ven **semitransparentes dentro de la caja** (casilla «Ver cámaras y objetivos»): el cuerpo, el visor, la empuñadura, el objetivo montado y los diales de cada cámara, y cada tramo de los objetivos, de pie o tumbados en su cuna o sobre las sillas.
  - **Tu equipo**: lo que mides se guarda en el navegador para reutilizarlo en otras cajas.
  - Cada pieza se coloca donde la caja sale más pequeña y la caja crece sola, también en altura.
- **Discos externos (HDD y SSD)**: catálogo de 207 variantes de discos duros y 165 SSD externos de 2005 a 2026 (WD, Seagate, Toshiba, LaCie, Samsung, SanDisk, Crucial, Lexar…), con buscador por marca, modelo o capacidad y filtros de HDD o SSD, portátil o de sobremesa y marca. Cada disco muestra su foto (o el dibujo si no hay imagen directa o no carga) y enlaces a la ficha técnica y a la página de la foto. Si el tuyo no está, se mide (largo, ancho y grosor).
  - Tres formas de guardarlo: **tumbado** (entero dentro, con huecos para el dedo a los lados), **de canto** (sobre el lado largo, en fila como libros, sobresaliendo para cogerlo) o **de pie** (sobre el lado corto, para los de sobremesa).
  - Casilla **«Medidas»** en la vista 3D (en los tres modos: libre, fotografía y discos): cotas de ancho, fondo y alto de la caja por fuera, y en cada hueco su tamaño real en el plástico (con la holgura), su hondo y, en los discos, cuánto sobresalen.
  - En la vista 3D los discos se ven **semitransparentes dentro de la caja**, apoyados en el fondo de su hueco, para ver cómo quedan y cuánto sobresalen (casilla «Ver discos»).
  - Eliges cuántos discos iguales van en la caja: se colocan en fila con pared entre ellos y la caja crece sola, también en altura.
  - Cada disco enlaza con la ficha del fabricante. El catálogo sale de `data/catalogo_hdd_externos_2005_2026.md` y `data/catalogo_ssd_externos_2005_2026.md`; tras cambiarlo, `node scripts/build-hdd-catalog.mjs` regenera `src/core/hdd-catalog.js`.
- Botón **«Ocupar lo mínimo»** (en la barra de alinear): recoloca todos los huecos, girándolos 90° si ayuda (casilla «Girar», marcada por defecto; desmárcala para que conserven su giro), para que la caja necesite las menos celdas posibles con la pared que indiques entre ellos. Los huecos para el dedo pegados a un hueco se mueven con él. A igualdad de celdas conserva la forma de la caja.
- Botón **«Aprovechar lo libre»** (en la misma barra): crea un hueco rectangular con el espacio más grande que queda libre en la caja, dejando la pared indicada con los demás huecos (mide hasta su contorno real, así que junto a un círculo aprovecha las esquinas). Sale con todo el hondo de la caja; púlsalo otra vez para el siguiente espacio libre.
- **Tarjetas de memoria** (botón «+ Tarjetas», en los tres modos): SD (32 × 24 × 2,1 mm), microSD (15 × 11 × 1 mm), miniSD, CFexpress A y B / XQD y CompactFlash. Van **de pie en ranuras** (asoman lo justo para cogerlas con dos dedos) o **tumbadas** con una muesca para el dedo; eliges cuántas y la pared entre ellas. Las ranuras llevan su propia holgura (0,6 mm por lado por defecto, ajustable en el panel) en vez de la holgura general.
- El peso se estima como lo imprime el laminador (paredes y 15 % de relleno), no como un bloque macizo.

**Próximamente**
- Importar contornos desde SVG o desde una foto del objeto.

## Desarrollo

```bash
npm install
npm run dev      # servidor local en http://localhost:5173
npm test         # tests de distribución y geometría
npm run build    # versión estática en dist/
```

### Estructura

| Archivo | Qué contiene |
|---|---|
| `src/core/spec.js` | Medidas del estándar Gridfinity |
| `src/core/layout.js` | Cálculo de celdas, relleno y división en piezas (sin geometría) |
| `src/core/baseplate.js` | Geometría de la rejilla con [Manifold](https://github.com/elalish/manifold) |
| `src/core/bin.js` | Geometría de las cajas |
| `src/core/custom.js` | Cajas a medida: formas, huecos y archivo de diseño |
| `src/core/photo.js` | Cámaras y objetivos: tipos, medidas y huellas |
| `src/core/hdd.js` | Discos externos (HDD y SSD): huella, profundidad y buscador |
| `src/core/hdd-catalog.js` | Catálogo de discos (generado) |
| `src/core/pack.js` | «Ocupar lo mínimo»: empaquetado de los huecos en la caja más pequeña |
| `src/core/freespace.js` | «Aprovechar lo libre»: mayor rectángulo libre de la caja |
| `src/core/cards.js` | Tarjetas de memoria: medidas, ranuras y profundidad |
| `src/hdd-dialog.js` | Asistente de discos: catálogo y ficha |
| `src/photo-plans.js` | Planos acotados en SVG |
| `src/photo-dialog.js` | Asistente: para qué es la caja, catálogo, plano y «Tu equipo» |
| `src/core/groups.js` | Agrupa las piezas iguales (también giradas) |
| `src/core/printers.js` | Impresoras predefinidas |
| `src/core/export.js` | Exportación a STL y 3MF |
| `src/bins-ui.js` | Pestaña de cajas |
| `src/editor.js` | Editor 2D de huecos (SVG) |
| `src/core/arrange.js` | Imán, distancias, alinear y repartir |
| `src/custom-ui.js` | Pestaña de cajas a medida |
| `src/worker.js` | Genera la geometría en un Web Worker |
| `src/viewer.js` | Visor 3D con Three.js |
| `src/main.js` | Interfaz |

### Nota sobre iCloud
Si el proyecto está en iCloud Drive, `node_modules` es un enlace a `node_modules.nosync` para que iCloud no lo sincronice. En un clon nuevo basta con `npm install`.

## Publicar en GitHub Pages

1. Crea un repositorio en GitHub y sube el proyecto a la rama `main`.
2. En el repositorio: **Settings → Pages → Source: GitHub Actions**.
3. Cada `push` a `main` ejecuta los tests, compila y publica la web en `https://<usuario>.github.io/<repositorio>/`.

## Créditos

Gridfinity es un sistema creado por [Zack Freedman](https://www.youtube.com/@ZackFreedman). Las medidas del perfil siguen la especificación pública y [gridfinity-rebuilt-openscad](https://github.com/kennetek/gridfinity-rebuilt-openscad).
