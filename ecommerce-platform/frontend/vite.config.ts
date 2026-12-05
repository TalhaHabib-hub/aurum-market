/// <reference types="vitest" />
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const api = env.VITE_PROXY_TARGET || 'http://localhost:4000';
  return {
    plugins: [react()],
    resolve: { alias: { '@': path.resolve(__dirname, 'src') } },
    server: { port: 5173, proxy: { '/api': { target: api, changeOrigin: true }, '/uploads': { target: api, changeOrigin: true }, '/socket.io': { target: api, ws: true } } },
    build: { chunkSizeWarningLimit: 900, rollupOptions: { output: { manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom'], charts: ['recharts'] } } } },
    test: { globals: true, environment: 'jsdom', setupFiles: ['./src/tests/setup.ts'], css: false },
  };
});
