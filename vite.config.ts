import { defineConfig } from 'vite';

// Spotify ya no acepta "localhost" como redirect URI: hay que usar 127.0.0.1.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 5173, strictPort: true },
});
