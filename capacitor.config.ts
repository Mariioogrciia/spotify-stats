import type { CapacitorConfig } from '@capacitor/cli';

// Las apps nativas de Android e iOS: la misma web (dist/) dentro de un WebView.
// appId es el identificador de la app en Google Play y en el App Store: no se puede cambiar una vez publicada.
const config: CapacitorConfig = {
  appId: 'com.mariioogrciia.escuchas',
  appName: 'Escuchas',
  webDir: 'dist',
};

export default config;
