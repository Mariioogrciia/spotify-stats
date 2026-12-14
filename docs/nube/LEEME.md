# Nube (escuchas-nube)

El proyecto de Vercel `escuchas-nube` no está conectado a Git: se despliega a mano con los ficheros de `api/` más un
`package.json` (solo `@vercel/blob`), `public/index.html` y este `vercel.json`.

`vercel.json` lleva 24 crons diarios a `/api/recoger`, uno por hora, porque el plan gratis de Vercel no deja crons de
más de una vez al día. En el plan gratis cada uno salta en algún momento de su hora. `recoger.ts` no hace más de una
vuelta cada 50 minutos, así que despertarlo de más no gasta cuota de Spotify.

`api/amigos.ts` (con `api/_amigos.ts`) guarda la pestaña Amigos: un cuaderno por cuenta en `amigos/<hash>.json` y cada
código de amigo en `amigos/codigos/<código>.txt`. Los minutos de la semana se sacan al momento del diario de
`historial/<hash>.bin`. Borrar el historial (DELETE de `api/sync.ts`) borra también lo de amigos.
