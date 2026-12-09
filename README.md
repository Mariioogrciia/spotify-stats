# stats-spotify

Tu «Wrapped» de Spotify cuando quieras, sin esperar a diciembre.

Es una web sin servidor (Vite + TypeScript). Inicia sesión con Spotify mediante PKCE, sin client secret, y todos los datos se quedan en tu navegador.

## Qué enseña

| Pestaña | De dónde sale | Qué ves |
|---|---|---|
| Resumen | Web API | Lo que suena ahora, canciones guardadas, playlists, artistas seguidos, top 5 del mes, géneros y descubrimientos recientes |
| Top artistas / canciones | Web API | Top 50 del último mes, de los últimos 6 meses y del último año |
| Recientes | Web API | Las últimas 50 escuchas (la API no da más) |
| Historial completo | Tu descarga de datos | Minutos totales, por año, mes, hora y día de la semana, top artistas, canciones, álbumes y podcasts, rachas y canciones saltadas |

El historial completo no está en la API. Se pide en spotify.com → Cuenta → Privacidad → **Descargar tus datos** → *Historial de reproducción ampliado*. Spotify tarda unos días en mandarlo. Después se arrastran a la web los `Streaming_History_Audio_*.json`, que se guardan en IndexedDB para no tener que subirlos otra vez.

## Interfaz

Es minimalista y oscura. Tiene una barra lateral en escritorio y una barra inferior en el móvil. El color de acento sale de la portada de lo que suena o de tu artista nº 1, y tiñe el fondo poco a poco. Las pestañas cambian con transición (View Transitions API), las listas entran escalonadas, las cifras cuentan desde cero y las barras crecen al aparecer. Mientras algo carga se ve un esqueleto animado. Si el sistema pide menos movimiento, se respeta.

Esta es la primera versión. La nueva interfaz, «Panel de festival», está en maquetas en [`design/`](design/README.md) y es la que se va a montar.

## Puesta en marcha

1. En <https://developer.spotify.com/dashboard> crea una app y marca «Web API».
2. En *Redirect URIs* añade `http://127.0.0.1:5173/`. Spotify ya no admite `localhost`. Si la publicas, añade también su URL https.
3. `cp .env.example .env.local` y pon tu `VITE_SPOTIFY_CLIENT_ID`.
4. `npm install && npm run dev` y abre <http://127.0.0.1:5173/>.

## Límites de Spotify (2026)

En el nivel Personal, la cuenta dueña de la app tiene que ser Premium y como mucho hay 5 usuarios más, que se añaden en *User Management* del dashboard. Cada desarrollador puede tener hasta 25 apps, y las cuotas se cuentan por cuenta de desarrollador. Para abrirla a cualquiera hace falta el nivel Business: empresa registrada, verificación y aprobación de Spotify. Algunos campos o endpoints pueden llegar recortados. Si una sección da 403, es por eso.

## Publicarla

`npm run build` genera `dist/`, que sirve en cualquier hosting estático (Vercel, Netlify, GitHub Pages). Si va en una subcarpeta: `BASE_PATH=/stats-spotify/ npm run build`. Pon `VITE_SPOTIFY_CLIENT_ID` en las variables de entorno del hosting y añade la URL final a las Redirect URIs.
