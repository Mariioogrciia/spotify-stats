# spotify-stats

**Escuchas**: tu cartel de Spotify cuando quieras, sin esperar a diciembre.

Es una web sin servidor (Vite + TypeScript, sin framework). Se entra con Spotify mediante PKCE, sin client secret, y todos los datos se quedan en tu navegador.

## Qué hay ya

Esta versión monta el diseño «Panel de festival» ([maquetas en `design/`](design/README.md)) con datos de verdad:

| Parte | De dónde sale | Qué ves |
|---|---|---|
| Entrar | Cuentas de Spotify (PKCE) | La portada, el botón para entrar y avisos claros si algo falla: cuenta sin dar de alta, sin conexión, entrada cancelada o sesión caducada |
| Inicio | Web API (`/me/top`) | Tu nº 1 en grande, del 2 al 10 con sus fotos, tus 5 canciones y los nuevos del mes (en tu top de 4 semanas y no en el del año). Con 4 semanas, 6 meses o 1 año |
| Sonando ahora | Web API (`/me/player`) | Lo que suena, con su portada, su color (el tono que más pesa en la portada; si apenas tiene color, un fondo oscuro solo teñido) y la barra que avanza sola; debajo, lo que viene en la cola o, si no se puede, lo que sonó antes. Si no suena nada, lo último que sonó. En escritorio es una tarjeta fija; en el móvil, una barra que se abre en un panel |
| Artistas | Web API (`/me/top/artists`) | Tu nº 1 con sus puestos en los tres periodos, tu cartel hasta el 50 con lo que sube, baja o entra nuevo frente al periodo más largo, los que están en tus tres tops a la vez y tus géneros (los 5 con más artistas y cuántos distintos) |
| Canciones | Web API (`/me/top/tracks`) | Tu nº 1 y tu setlist hasta la 50 con lo que se mueve, los artistas que más se repiten en tu top (con su foto, de `/artists/{id}`) y tu top en cifras: duración, artistas distintos, explícitas, estrenos del año y la más antigua; de qué década son y cuánto duran (por tramos) |
| Recientes | Web API (`/me/player/recently-played`) | Tus 50 últimas escuchas por días y sesiones (una sesión se corta tras más de 30 min sin música) y, del último día, cuánta música, quién más ha sonado (cuentan todos los artistas de cada canción, no solo el primero) y los minutos de cada hora; de las 50, a qué hora escuchas más (sumando todos los días) y quién suena más. Cada canción cuenta lo que sonó: entera o hasta que la pasaste |
| Biblioteca | Web API (`/me/playlists`, `/playlists/{id}`, `/me/tracks`, `/me/albums`, `/me/following`) | Tus playlists (todas, las tuyas o las de otros) y, al abrir una tuya, quién más suena, de qué época es y todas sus canciones; tus me gusta año a año y por décadas, desde el primero; los artistas que más guardas y lo último que has guardado; los artistas que sigues, los que escuchas sin seguirlos y los que sigues y no suenan; y tus álbumes guardados. De las playlists de otros, Spotify ya solo da lo de fuera (nombre, portada y dueño), no sus canciones |
| Historial | Tu descarga de datos de Spotify (el zip o sus .json); de la Web API, solo fotos, portadas y enlaces (`/tracks/{id}`, `/artists/{id}`, `/search`) | Tus minutos desde el primer día (por año o por mes), tu cartel histórico y tus himnos hasta el 100, cuándo escuchas (día de la semana × hora) y curiosidades: tu racha más larga, tu mejor año, el artista que nunca falla, la que más saltas y tu primera canción. También qué sonó un día cualquiera, la ficha de cada artista, tus etapas y los artistas que abandonaste (`src/etapas.ts`, `src/views/ideas.ts`). Todo o un año. Sin fotos, porque Spotify no responda, sale igual |

Al pie de cada pantalla va quién la ha hecho y sus redes (en `src/autor.ts`; una red sin dirección no se pinta).

La versión anterior, con todas las pestañas en el diseño oscuro, sigue en el historial de git (`7b9bda9`).

### Tu historial descargado

Se pide en la [privacidad de tu cuenta de Spotify](https://www.spotify.com/es/account/privacy/). Valen las dos descargas, y se juntan:
- el **historial ampliado** (`Streaming_History_Audio_*.json`, o `endsong_*.json` si es antiguo), desde el primer día, que tarda hasta 30 días;
- los **datos de la cuenta** (`StreamingHistory_music_*.json` y `StreamingHistory_podcast_*.json`), que llegan antes y traen el último año.

Se sube el zip tal cual (o sus .json), con el botón o arrastrándolo a la pestaña. Al juntar, del ampliado se queda todo y de los datos de la cuenta solo lo posterior; lo que ya estaba no cuenta dos veces. Una escucha es una reproducción si sonó al menos 30 s; si no, cuenta como saltada.

Se lee y se guarda solo en el navegador (IndexedDB), aparte para cada cuenta de Spotify, y se puede borrar desde la propia pestaña. Del zip solo se abren los ficheros de escuchas (no `Userdata.json` ni los demás), y de cada escucha se guarda lo justo: cuándo acabó, cuánto sonó, la canción, el artista, el id de la canción, cómo sonó (aleatorio, sin conexión, cómo empezó y acabó) y en qué tipo de aparato. Nunca la IP, el país ni el modelo del aparato.

### Paletas

Cartel, Riso, Cobalto y Noche, con su propio fondo. Cada uno elige la suya en el menú de la cuenta (el círculo con tu foto de Spotify, o con tu inicial si no tienes foto) y se guarda en ese dispositivo. Si nunca se ha elegido, sigue al sistema: oscuro → Noche, claro → Cartel. Un `?paleta=riso` en la dirección la cambia sin guardarla (sirve para capturas).

## Puesta en marcha

1. En <https://developer.spotify.com/dashboard> crea una app y marca «Web API».
2. En *Redirect URIs* añade `http://127.0.0.1:5173/`. Spotify ya no admite `localhost`. Si la publicas, añade también su URL https.
3. `cp .env.example .env.local` y pon tu `VITE_SPOTIFY_CLIENT_ID`.
4. `npm install && npm run dev` y abre <http://127.0.0.1:5173/>.

Permisos que pide, todos de solo lectura: `user-read-private`, `user-top-read`, `user-read-recently-played`, `user-read-currently-playing` y `user-read-playback-state` (este último, para la cola), más `playlist-read-private`, `playlist-read-collaborative`, `user-library-read` y `user-follow-read` para la Biblioteca. Si entraste antes de que hubiera Biblioteca, esa pestaña te pide volver a entrar una vez para aceptarlos; lo demás funciona igual mientras tanto.

## Pruebas

`pruebas/spotify-simulado.cjs` prueba la app compilada contra un Spotify simulado. Comprueba:
- la entrada con PKCE (que el verifier case con el challenge);
- la renovación del token, una sola aunque fallen varias peticiones a la vez;
- los errores de la API: cuenta sin acceso, cuota agotada, límite de ritmo y sin red;
- los estados de «Sonando ahora», el cambio de periodo, las paletas, el teclado, los nombres larguísimos y que nada se salga de la pantalla del móvil;
- Artistas y Canciones: lo que sube y baja frente al otro periodo, los géneros, los repetidos, las cifras, los tops de 50 con «Ver los 50» y que cada top se pida una sola vez;
- Biblioteca: con 16 playlists inventadas (10 tuyas y 6 de otros), 230 me gusta, 20 álbumes y 22 artistas seguidos, compara cada cifra, cada gráfico y su tabla con lo calculado aparte. También las playlists de otros (solo lo de fuera), una de más de 100 canciones (varias páginas), una vacía, una con un episodio, un fichero local y una canción borrada, el formato de antes de 2026, una que no existe, la falta de permiso, una biblioteca vacía, errores de Spotify con su reintento, una biblioteca enorme (5130 me gusta: cuentan los 5000 más recientes) y la cabecera con seis pestañas en tabletas;
- Recientes: los días y las sesiones, la canción que se pasa a los 40 s (cuenta solo lo que sonó) y los minutos por hora. Estas pruebas fijan la fecha del navegador para que «Hoy» y «Ayer» salgan siempre igual;
- Historial: con un historial inventado de 2019 a 2026 (`pruebas/historial-simulado.cjs`), en sus dos formatos y en zip, compara cada cifra con la calculada aparte; también juntar las dos descargas, subir lo mismo dos veces, zips rotos o sin historial, borrar, arrastrar y soltar, sin fotos, el móvil y que no se guarde la IP ni se abra `Userdata.json`.

Usa los datos de prueba de las maquetas, y las capturas llevan la etiqueta «DATOS SIMULADOS», salvo las que empiezan por `revisar-` (la cabecera en tabletas, la tarjeta de «Sonando ahora» con cada portada…), que son solo para mirarlas a ojo. Los ficheros del historial inventado se escriben en la carpeta temporal del sistema.

```sh
VITE_SPOTIFY_CLIENT_ID=prueba npm run build && npm run preview   # en otra terminal
node pruebas/spotify-simulado.cjs                                # capturas en pruebas/capturas
```

Necesita Playwright con Chromium (`npm i -D playwright && npx playwright install chromium`, si no lo tienes).

## Código

- `src/main.ts`: arranque, pestañas y sesión.
- `src/auth.ts`: PKCE y tokens.
- `src/api.ts`: la Web API, con reintentos y errores.
- `src/shell.ts`: cabecera, menú de la cuenta (con tu foto de Spotify) y pestañas.
- `src/sonando.ts`: «Sonando ahora».
- `src/views/`: Entrar, Inicio, Artistas, Canciones, Recientes, Biblioteca (con la página de cada playlist en `#biblioteca/<id>`), Historial y avisos. Lo que comparten (fotos, filas, esperas, el periodo, lo que se mueve) está en `piezas.ts`.
- `src/history.ts`: lee el historial descargado, lo junta con lo guardado, lo guarda en IndexedDB y saca sus cifras. `src/zip.ts` abre el zip en el navegador, sin librerías; `src/fichas.ts` busca en Spotify la foto, la portada y el enlace de lo que sale en el historial, y los recuerda 30 días.
- `src/biblioteca.ts`: pide tus playlists, me gusta, álbumes y artistas seguidos siguiendo sus páginas, con tope (5000 me gusta, 500 playlists, 1000 artistas y 1000 canciones por playlist) y renovados cada 10 minutos, y saca sus cifras: años, décadas y artistas que más se repiten.
- `src/graficos.ts`: columnas, barras y mapa de calor de un solo tono, con su tabla gemela («Ver como tabla») y un tooltip que funciona con ratón y con teclado.
- `src/store.ts`: el estado y la caché de peticiones (cada top se pide una vez; Recientes se vuelve a pedir pasado un minuto, y la Biblioteca, pasados 10).
- `src/paleta.ts`, `src/color.ts` y `src/fit.ts`: paletas, color sacado de la portada (el tono que más pesa entre los píxeles con color; si apenas los hay, un fondo oscuro; si no se puede leer, el #191414 de Spotify) y textos grandes que tienen que caber.
- `src/css/`: la base y el panel de las maquetas, más lo propio de la app (`app.css`).

## Límites de Spotify (2026)

En el nivel Personal, la cuenta dueña de la app tiene que ser Premium y como mucho hay 5 usuarios más, que se añaden en *User Management* del dashboard. Una cuenta sin dar de alta ve el aviso «Tu cuenta aún no tiene acceso».

Cada desarrollador puede tener hasta 25 apps, y las cuotas se cuentan por cuenta de desarrollador. Si se agotan, la app avisa y no reintenta.

Desde febrero de 2026, de las playlists de otros solo se ve lo de fuera, la búsqueda da como mucho 10 resultados y ya no se pueden pedir varios artistas, canciones o álbumes de una vez ([guía de Spotify](https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide), [lista de cambios](https://developer.spotify.com/documentation/web-api/references/changes/february-2026)).

Para abrirla a cualquiera hace falta el nivel Business: empresa registrada, verificación y aprobación de Spotify. Algunos campos o endpoints pueden llegar recortados; si una sección da 403, es por eso, y la app lo dice en esa sección.

## Apps de Android e iOS

La misma web, como app nativa con Capacitor. GitHub Actions saca el APK, el AAB para Google Play y el IPA. Cómo se compilan, la Redirect URI de la app, los secretos y qué hace falta para las tiendas: [`docs/apps.md`](docs/apps.md).

## Publicarla

`npm run build` genera `dist/`, que sirve en cualquier hosting estático (Vercel, Netlify, GitHub Pages). Si va en una subcarpeta: `BASE_PATH=/spotify-stats/ npm run build`. Pon `VITE_SPOTIFY_CLIENT_ID` en las variables de entorno del hosting y añade la URL final a las Redirect URIs.

Sin `VITE_SPOTIFY_CLIENT_ID` (o si tu cuenta no está dada de alta), cada uno puede entrar con **su propia clave**: `#tu-clave` explica cómo crear la app en developer.spotify.com y guarda el Client ID en el navegador; `#tu-clave/<Client ID>` es el enlace para pasársela a un amigo. Y `#historial` sin sesión deja subir el zip de los datos de Spotify sin entrar. Pon `VITE_URL_PUBLICA` con la URL pública para que los enlaces que se comparten (compatibilidad, tu clave) apunten a ella.
