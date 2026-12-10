# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Mario y algunos amigos suyos: como mucho 5 cuentas, porque el modo desarrollo de Spotify no permite más y la cuenta dueña de la app necesita Premium. Son oyentes habituales de Spotify en España que quieren ver sus estadísticas cuando les apetece, sin esperar al Wrapped de diciembre. La miran tanto en el móvil como en el ordenador, a partes iguales.

## Product Purpose

Ver en cualquier momento tus estadísticas de escucha de Spotify:

- tus artistas y canciones top en tres periodos (unas 4 semanas, unos 6 meses y alrededor de un año);
- lo último que escuchaste (las 50 últimas escuchas) y lo que suena ahora;
- tu biblioteca: tus playlists (y lo que hay dentro de las tuyas), tus me gusta, tus álbumes guardados y los artistas que sigues;
- y, si subes tu historial ampliado descargado de Spotify, tus minutos totales, rachas, horarios y tops de toda la vida.

Éxito: abrirla y reconocerte en tu música en segundos, y que apetezca volver y enseñársela a los amigos.

## Positioning

Junta los datos en vivo de la API (tops por periodo, recientes, lo que suena) con el historial completo de la descarga de datos de Spotify, algo que el Wrapped no enseña cuando tú quieres. Todo ocurre en el navegador: sin servidor ni cuentas propias, y los datos no salen del dispositivo.

## Operating Context

- Se inicia sesión directamente con Spotify (OAuth con PKCE), sin contraseña propia ni servidor.
- El historial se pide en spotify.com → Cuenta → Privacidad → «Descargar tus datos». El ampliado (`Streaming_History_Audio_*.json`, antes `endsong_*.json`) va desde el primer día y tarda hasta 30 días; los «Datos de la cuenta» (`StreamingHistory_music_*.json` y `_podcast_`) llegan antes y traen el último año.
- Se sube el zip tal cual o sus .json, de una descarga o de las dos: se juntan. Del ampliado se queda todo; de los datos de la cuenta, solo lo posterior al ampliado. La misma escucha subida dos veces cuenta una. Una escucha es reproducción desde 30 s; si no, saltada.
- Se lee y se guarda solo en el navegador (IndexedDB), aparte para cada cuenta (`account_id`), y se puede borrar desde la pestaña. Del zip solo se abren los ficheros de escuchas; de cada una se guarda cuándo acabó, cuánto sonó, canción, artista e id de la canción. Nunca la IP, el país ni el dispositivo.
- Diario de escuchas: cada vez que se abre la app (y al volver a ella, como mucho cada 5 min) se apuntan las 50 recientes en IndexedDB, aparte por cuenta. En Historial se juntan en memoria con la descarga (solo lo posterior a ella) o salen solas si aún no hay descarga. «Borrar» quita las dos cosas.
- Wrapped: en Historial, del año elegido o de todo, en historias con estilo «rejilla» (tipografía suiza, la cifra de pie, filetes y los colores de la paleta), con efectos 3D de panel de estación: las historias sin fotos caen como una solapa al pasar (con fotos, barrido plano), las cifras y los nombres voltean letra a letra y los textos caen como solapas (las fotos nunca se animan ni se deforman). Al final, un cartel 1080×1920 solo de texto (con el logo de Spotify) para guardar o compartir; la última historia enseña esa misma imagen.
- Compatibilidad (#compatibilidad): la tarjeta de gustos (50 artistas con géneros y 30 canciones de 6 meses) va comprimida en el enlace; se compara por nombre en el navegador de quien lo abre. Si existe `VITE_URL_PUBLICA`, el enlace usa esa dirección (en la app nativa, sin ella, se comparte solo el código).
- Historial, además: el año día a día (calendario), la carrera de tus 5 artistas (puesto en cada año o mes), descubrimientos (el primer año o mes no cuenta: todo es nuevo), récords (día, maratón y bucle), pódcast y 12 logros de todo el historial.
- Biblioteca cruza lo que añades a tus playlists con el historial: cuánto vuelves a poner y lo que más pones sin tenerlo en ninguna playlist tuya.
- Artistas: «Tu top del mes, semana a semana». Spotify solo da el top de ahora, así que la app apunta el top 10 del mes cada día en el navegador (`ss.tops.<usuario>`).
- Se usa en ratos sueltos: por curiosidad, para comparar periodos y para enseñársela a los amigos.

## Capabilities and Constraints

- Stack existente: Vite + TypeScript sin framework, web estática. Interfaz en español.
- Secciones: Inicio, Artistas, Canciones, Recientes, Biblioteca e Historial.
- API de Spotify en modo desarrollo (cambios de febrero de 2026):
  - Se ha quitado `popularity` y `followers` de los artistas, `popularity` de canciones y álbumes, y `country`, `product` y `email` del usuario.
  - La búsqueda devuelve como mucho 10 resultados, ya no existe «Get Several Artists/Tracks/Albums» y en las playlists `tracks` se llama ahora `items`. De las playlists de otros solo se da lo de fuera (nombre, portada, dueño), sin sus canciones.
  - Siguen disponibles: `/me/top`, recently-played, currently-playing, `/me/tracks`, `/me/albums`, `/me/following`, `/me/playlists`, `/playlists/{id}`, `/search`, `/artists/{id}` y `/tracks/{id}`. Los artistas siguen trayendo `images` (fotos) y `genres`.
  - La cola (`/me/player/queue`) se usa si responde. Si da error o la sesión no tiene `user-read-playback-state`, «Sonando ahora» enseña lo que sonó antes.
- Permisos, todos de solo lectura. La Biblioteca necesita `playlist-read-private`, `playlist-read-collaborative`, `user-library-read` y `user-follow-read`; a una sesión de antes de pedirlos, esa pestaña le pide volver a entrar, y el resto sigue funcionando.
- La API no da minutos ni número de reproducciones: eso solo sale del historial descargado.
- Recientes: la API da solo las 50 últimas escuchas, sin podcasts, y a veces tarda un rato en apuntar las últimas. Cada escucha cuenta lo que sonó: su duración o, si se pasó antes, hasta la siguiente (`played_at` se toma como la hora en que acabó). Una sesión se corta tras más de 30 min sin música.
- Niveles de acceso de Spotify (2026):
  - Ahora está en el nivel Personal: proyecto propio y sin ánimo de lucro, la cuenta dueña con Premium y hasta 5 usuarios más, dados de alta a mano en el panel (User Management).
  - Para abrirla a cualquiera hace falta el nivel Business: empresa registrada, verificación y aprobación de Spotify, que se pide desde el panel.
  - Las cifras del historial descargado no usan la API: a Spotify solo se le piden fotos, portadas y enlaces (uno a uno, de cuatro en cuatro, recordados 30 días), y sin ellos la pestaña sale igual.
  - Desde julio de 2026 cada desarrollador puede tener hasta 25 apps y, en el nivel Personal, las cuotas se cuentan por cuenta de desarrollador. Si se agotan, la API responde 429 con `"reason": "QUOTA_EXCEEDED"`: no se reintenta y se avisa con algo como «Esta función no está disponible ahora mismo». Un 429 sin `reason` es límite de ritmo y se reintenta de 3 a 5 veces respetando `Retry-After`.
  - Desde mayo de 2026 `/me` trae `account_id`, que es estable: es el que identifica cada cuenta.
- Normas de diseño de Spotify, obligatorias al mostrar su contenido:
  - Portadas e imágenes: sin recortar; sin texto, imágenes ni logos encima; sin animarlas, distorsionarlas ni difuminarlas.
  - Esquinas redondeadas de 4 px en pantallas pequeñas y medianas, y de 8 px en las grandes.
  - Metadatos tal como los da Spotify y siempre legibles. Se pueden truncar si se puede ver el texto entero.
  - Todo dato de Spotify enlaza a Spotify («Abrir Spotify», «Escuchar en Spotify»…).
  - Atribución con el logo completo oficial de Spotify, de al menos 70 px. El logo verde solo va sobre negro o blanco; sobre otros fondos, monocromo.
  - Se permite sacar el color de la portada para el fondo; si no se puede, se usa #191414.
  - El nombre y el logo de la app no pueden llevar «Spotify» ni parecerse a su marca (nada de verde Spotify, círculo ni ondas); decir que es «para Spotify» sí vale. No se puede emparejar con otras marcas.
  - Fuente recomendada: la sans-serif del sistema (Helvetica Neue, Helvetica, Arial).

## Brand Commitments

- Nombre provisional: «Escuchas», pendiente de confirmar.
- Voz: español de España, cercano y con humor.

## Evidence on Hand

- Datos reales: los de la cuenta de cada usuario, por la API, y su historial descargado. En el repositorio no hay datos reales.
- Las pruebas usan datos sintéticos que nunca se presentan como reales. `pruebas/spotify-simulado.cjs` simula Spotify con los datos de las maquetas, y sus capturas llevan la etiqueta «DATOS SIMULADOS».
- Las fotos de artistas y las portadas solo pueden venir de Spotify; no se inventan ni se sustituyen.

## Product Principles

1. Tu música es la protagonista: fotos y portadas reales de Spotify, nunca sustitutos.
2. Cuando tú quieras: abrir y reconocerse en segundos, en cualquier época del año.
3. Privada por diseño: nada sale del navegador.
4. Honesta con los datos: deja claro qué sale de la API y qué del historial, y sus límites.
5. Emocionar sin manipular el contenido de Spotify.

## Accessibility & Inclusion

- WCAG 2.1 AA.
- Respeta «reducir movimiento».
- Contraste suficiente en cualquier color de acento sacado de una portada.
