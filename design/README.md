# Diseño

Maquetas de la nueva interfaz y sus capturas. Las fotos y portadas son las reales de Spotify. Los números, puestos y flechas son datos de ejemplo.

## Dirección elegida: «Panel de festival»

Está en `maquetas/mix3.html`. Arriba va una tarjeta amarilla con tu artista nº 1. Debajo, el resto de tu cartel, tus canciones y los nuevos del mes. «Sonando ahora» se queda fijo: en escritorio es una tarjeta lateral y en el móvil una barra encima de las pestañas. Su color sale de la portada de lo que suena.

Falta elegir cómo se ve «El resto de tu cartel». Se cambia con `?resto=`:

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

Luego abre <http://127.0.0.1:8765/mix3.html>.

Las capturas se rehacen con los scripts de `scripts/`, que usan Playwright, con ese servidor en marcha. Por ejemplo, `node scripts/shot-resto.cjs`.
