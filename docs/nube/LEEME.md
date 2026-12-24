# Nube (escuchas-nube)

El proyecto de Vercel `escuchas-nube` no está conectado a Git: se despliega a mano con los ficheros de `api/` más un
`package.json` (sin dependencias), `public/index.html` y este `vercel.json`.

`vercel.json` lleva 24 crons diarios a `/api/recoger`, uno por hora, porque el plan gratis de Vercel no deja crons de
más de una vez al día. En el plan gratis cada uno salta en algún momento de su hora. `recoger.ts` no hace más de una
vuelta cada 50 minutos, así que despertarlo de más no gasta cuota de Spotify.

Los datos están en Firestore (Google), en un proyecto sin facturación: `api/_almacen.ts`. Gratis da 20.000 escrituras y
50.000 lecturas al día y 1 GiB; al pasarse, falla hasta el día siguiente y no cobra. Hasta diciembre de 2026 estaban en
Vercel Blob, que en el plan gratis da 2.000 escrituras al mes y suspendió el almacén.

No hay ninguna clave de Google: Vercel firma en cada petición un pase que dice qué proyecto es (OIDC), y Google lo cambia por
uno suyo de una hora. En Google está el grupo de identidades `vercel`, con el proveedor `vercel`, y la cuenta de servicio
`nube-escuchas`, que solo tiene el rol «Usuario de Cloud Datastore» y solo la puede usar `escuchas-nube` (producción y
preview). Si el proyecto o el equipo de Vercel cambian de nombre, hay que cambiarlo también allí.

Variables del proyecto de Vercel: `GOOGLE_PROYECTO` (`id/número` del proyecto de Google; no es secreta), `CLAVE_FONDO`,
`ADMIN_IDS` y, si se quiere, `CRON_SECRET` y `ORIGENES`.

`api/amigos.ts` (con `api/_amigos.ts`) guarda la pestaña Amigos: un cuaderno por cuenta en `amigos/<hash>.json` y cada
código de amigo en `amigos/codigos/<código>.txt`. Los minutos de la semana se sacan al momento del diario de
`historial/<hash>.bin`. Borrar el historial (DELETE de `api/sync.ts`) borra también lo de amigos.

`api/sync.ts` da a cada versión del historial su ETag (la fecha de Firestore). La web y la app la enseñan al pedirlo
(`If-None-Match`) y, si no ha cambiado, la nube contesta 304 sin mandar nada. Si se cambia esto en la web, primero se
despliega la nube: el navegador pregunta antes si puede mandar esa cabecera.

`recoger.ts` (con `_bitacora.ts`) apunta sus llamadas en `fondo/_bitacora.json` (las 200 últimas: quién lo despertó y si dio vuelta; las que
no dan vuelta, como mucho una cada 10 minutos, porque cualquiera puede llamar y cada apunte gasta una escritura) y el
panel de administración la enseña en «Reloj del segundo plano». Además de los crons, la app le da un toque
(`?de=app`) al abrirse, como mucho cada 20 minutos por dispositivo.
