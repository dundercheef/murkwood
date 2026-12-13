import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// BASE_PATH is set by the Pages workflow ("/poe2-build-app/"); "/" for local dev.
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  build: { chunkSizeWarningLimit: 1300 }, // the shader chunks load lazily, only with WebGPU
  test: { environment: 'node' },
} as any);
