import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

// Las cabeceras de seguridad de vercel.json (CSP y compañía) también en `vite preview`, para que las pruebas
// fallen si algo choca con la CSP. Spotify ya no acepta "localhost" como redirect URI: hay que usar 127.0.0.1.
const vercel = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as { headers: { source: string; headers: { key: string; value: string }[] }[] };
const cabeceras = Object.fromEntries(vercel.headers[0].headers.filter((h) => h.key !== 'Access-Control-Allow-Origin').map((h) => [h.key, h.value]));

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true, headers: cabeceras },
});
