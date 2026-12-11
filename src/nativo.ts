// Lo propio de las apps de Android e iOS (Capacitor). En la web no hace nada.
// En el móvil la entrada con Spotify se abre en el navegador del sistema (Custom Tabs / Safari),
// y Spotify vuelve a la app por su esquema propio, que se registra en AndroidManifest.xml e Info.plist.
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';

export const esNativa = Capacitor.isNativePlatform();
// Para el CSS de lo que cambia en la app (por ejemplo, el pie solo en Inicio).
if (esNativa) document.documentElement.classList.add('nativa');

/** La Redirect URI de las apps: hay que darla de alta tal cual en el dashboard de Spotify. */
export const URI_NATIVA = 'com.mariioogrciia.escuchas://callback';

export async function abrirFuera(url: string): Promise<void> {
  await Browser.open({ url, presentationStyle: 'popover' });
}

/** Si la app se abrió con la vuelta de Spotify (arranque en frío), esa dirección. */
export async function urlDeArranque(): Promise<string | undefined> {
  if (!esNativa) return undefined;
  const r = await App.getLaunchUrl();
  return r?.url?.startsWith(URI_NATIVA) ? r.url : undefined;
}

/** Cada vez que Spotify vuelve a la app ya abierta: cierra el navegador y avisa con la dirección. */
export function alVolverDeSpotify(fn: (url: string) => void): void {
  if (!esNativa) return;
  void App.addListener('appUrlOpen', ({ url }) => {
    if (!url.startsWith(URI_NATIVA)) return;
    void Browser.close().catch(() => { /* ya estaba cerrado (Android) */ });
    fn(url);
  });
}
