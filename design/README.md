# Diseño

Maquetas de la nueva interfaz y sus capturas. Las fotos y portadas son las reales de Spotify. Los números, puestos y flechas son datos de ejemplo.

## La plataforma: cinco pestañas y cuatro paletas

Es el diseño elegido, «Panel de festival» con las fotos en grande, llevado a todas las pestañas. Cada pestaña es una página de `maquetas/`:

| Página | Qué enseña |
|---|---|
| `inicio.html` | Tu nº 1 en grande, el resto de tu cartel, tus canciones y los nuevos del mes. |
| `artistas.html` | Tu top con lo que sube y baja frente a tus últimos 6 meses, los que están en tus tres tops y tus géneros. |
| `canciones.html` | Tu setlist con flechas, los artistas que más se repiten y tu top 50 en cifras. |
| `recientes.html` | Tus 50 últimas escuchas en sesiones de hoy y de ayer, con los minutos por hora de hoy. |
| `historial.html` | Lo que sale del historial que subes: minutos por año, tu cartel histórico, cuándo escuchas, tus himnos y curiosidades. |

La paleta se cambia con `?paleta=`:

| Parámetro | Paleta |
|---|---|
| `cartel` | Cartel: amarillo, azul noche y rojo. Es la de por defecto. |
| `riso` | Riso: rosa, crema y azul. |
| `cobalto` | Cobalto: azul eléctrico con el texto en blanco. |
| `noche` | Noche: oscura, con la tarjeta amarilla y los gráficos en rosa. |

Todas pasan el contraste AA. «Sonando ahora» no cambia con la paleta, porque su color sale de la portada de lo que suena.

Las piezas comunes están en `panel.css` (paletas, tarjetas, gráficos) y `panel.js` (pestañas, gráficos, mapa de calor, tooltip y vista de tabla). Los datos de ejemplo de estas pestañas están en `data-plataforma.js`.

Las capturas están en `capturas/plataforma/`:

- `pestana-*-escritorio.jpg`: cada pestaña entera, a 1440 de ancho.
- `pestanas-movil.jpg`: las cinco en el móvil, arriba la primera pantalla y debajo una más abajo.
- `paletas-inicio.jpg`, `paletas-historial.jpg` y `paletas-movil.jpg`: las cuatro paletas, una al lado de otra.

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

Luego abre <http://127.0.0.1:8765/inicio.html>, o <http://127.0.0.1:8765/inicio.html?paleta=noche> para otra paleta.

Las capturas se rehacen con los scripts de `scripts/`, que usan Playwright, con ese servidor en marcha. Desde `design/`, por ejemplo:

```sh
node scripts/shot-plataforma.cjs     # pestañas y paletas, en capturas/plataforma/
node scripts/shot-resto.cjs
```
