# Diseño

Maquetas de la nueva interfaz y sus capturas. Las fotos y portadas son las reales de Spotify. Los números, puestos y flechas son datos de ejemplo.

## La plataforma: cinco pestañas y cuatro paletas

Es el diseño elegido, «Panel de festival» con las fotos en grande, llevado a todas las pestañas. Cada pestaña es una página de `maquetas/`:

| Página | Qué enseña |
|---|---|
| `inicio.html` | Tu nº 1 en grande, el resto de tu cartel, tus canciones y los nuevos del mes. |
| `artistas.html` | Tu top con lo que sube y baja frente a tus últimos 6 meses, los que están en tus tres tops y tus géneros. |
| `canciones.html` | Tu setlist con flechas, los artistas que más se repiten y tu top 50 en cifras. |
| `recientes.html` | Tus 50 últimas escuchas en sesiones de hoy y de ayer, con los minutos por hora de hoy. En la app, cada día lleva una tira de 0 a 24 h con sus sesiones, y las sesiones van una debajo de otra (de qué hora a qué hora, canciones en tres columnas y la pausa entre medias). Al final, una invitación a subir el historial. |
| `historial.html` | Lo que sale del historial que subes: minutos por año, tu cartel histórico, cuándo escuchas, tus himnos y curiosidades. |

### Las paletas

Cada uno elige la suya en el menú del avatar, arriba a la derecha. Se guarda en el dispositivo (`localStorage`, clave `escuchas-paleta`). Si nunca has elegido, sigue al sistema: Noche con el modo oscuro y Cartel con el claro. Cada paleta cambia también el fondo de la página.

| Clave | Paleta |
|---|---|
| `cartel` | Cartel: fondo crema, tarjeta amarilla, azul noche y rojo. |
| `riso` | Riso: fondo rosa, tarjetas crema y azul. |
| `cobalto` | Cobalto: fondo azul claro y la tarjeta en azul eléctrico con el texto en blanco. |
| `noche` | Noche: oscura, con la tarjeta amarilla y los gráficos en rosa. |

`?paleta=` pone una sin guardarla, para las capturas. Si eliges otra en el menú, el parámetro se quita.

Todas pasan el contraste AA. «Sonando ahora» no cambia con la paleta, porque su color sale de la portada de lo que suena.

### Cómo se colocan

- En escritorio, «Sonando ahora» ocupa su columna de arriba abajo y se queda fijo al bajar, a 18 px de la cabecera y del borde de abajo. La cola «Después» llena el hueco que sobra y solo enseña las canciones que caben enteras. Por debajo de 1100 px de ancho pasa a ser la barra de abajo.
- Las tarjetas que van en pareja miden lo mismo de alto y tienen las mismas filas, con las líneas a la misma altura. Lo hace la clase `fill` de `panel.css`.

Las piezas comunes están en `panel.css` (paletas, tarjetas, gráficos) y `panel.js` (pestañas, gráficos, mapa de calor, tooltip y vista de tabla). Los datos de ejemplo de estas pestañas están en `data-plataforma.js`.

Las capturas están en `capturas/plataforma/`:

- `pestana-*-escritorio.jpg`: cada pestaña a 1440 × 900 en tres momentos: arriba, bajando y al final. Así se ve que «Sonando ahora» se queda fijo.
- `pestanas-movil.jpg`: las cinco en el móvil, arriba la primera pantalla y debajo una más abajo.
- `paletas-inicio.jpg`, `paletas-historial.jpg` y `paletas-movil.jpg`: las cuatro paletas, una al lado de otra.
- `menu-paleta-escritorio.jpg` y `menu-paleta-movil.jpg`: el menú del avatar abierto, con Cartel y con Noche.

## La ronda anterior: «Panel de festival» y el resto de tu cartel

Está en `maquetas/mix3.html`. Arriba va una tarjeta amarilla con tu artista nº 1. Debajo, el resto de tu cartel, tus canciones y los nuevos del mes. «Sonando ahora» se queda fijo: en escritorio es una tarjeta lateral y en el móvil una barra encima de las pestañas. Su color sale de la portada de lo que suena.

«El resto de tu cartel» se cambia con `?resto=`. Ganó la A, que es la que usa la plataforma:

| Parámetro | Versión |
|---|---|
| `fotos` | A · Fotos por niveles |
| `lista` | B · Lista de éxitos con flechas frente a tus últimos 6 meses |
| `cartel` | C · El cartel de antes, en claro |

Las capturas de las tres están en `capturas/resto-*.png`.

## Otras maquetas

- `mix1.html` «Cartel arriba» y `mix2.html` «Cabezas de cartel»: las otras dos mezclas.
- `story.html`: el cartel para compartir en stories, a 1080 × 1920.
- `led.html`, `cartel.html` y `canon.html`: la primera ronda.

«Sonando ahora» acepta `?t=` (segundo en el que empieza la canción) y `?rate=` (velocidad), para ver el cambio de canción sin esperar.

## Verlas

```sh
cd design/maquetas
npm install                  # fuentes: Big Shoulders Display y Doto
python3 -m http.server 8765
```

Luego abre <http://127.0.0.1:8765/inicio.html> y elige la paleta en el avatar, o abre <http://127.0.0.1:8765/inicio.html?paleta=noche>.

Las capturas se rehacen con los scripts de `scripts/`, que usan Playwright, con ese servidor en marcha. Desde `design/`, por ejemplo:

```sh
node scripts/shot-plataforma.cjs     # pestañas, paletas y menú, en capturas/plataforma/
node scripts/shot-resto.cjs
```
