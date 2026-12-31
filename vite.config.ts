import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { port: 8090 },
  build: {
    outDir: 'build',
    target: 'es2022',
    chunkSizeWarningLimit: 1800
  }
});
