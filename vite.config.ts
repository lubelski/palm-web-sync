import {defineConfig} from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  // Relative asset paths, so the build works from any folder or host.
  base: './',
  optimizeDeps: {
    // The vendored palm-sync bundle is CommonJS (UMD). Pre-bundle it so Vite
    // can import it as a module.
    include: ['palm-sync'],
  },
  build: {
    outDir: 'dist',
    commonjsOptions: {include: [/palm-sync/, /node_modules/]},
    chunkSizeWarningLimit: 4000,
  },
  // palm-sync logs DLP request class names, so keep them readable.
  esbuild: {keepNames: true},
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
