import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// https://vite.dev/config/ — base tuyệt đối để route SPA sâu tải được assets khi F5.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    base: '/',
    plugins: [react()],
    build: { outDir: 'dist', assetsDir: 'assets', sourcemap: false },
    server: {
      port: 5173,
      proxy: {
        '/api': { target: env.VITE_API_TARGET ?? 'http://localhost:8080', changeOrigin: false },
      },
    },
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      setupFiles: ['src/test/setup.ts'],
      css: false,
      testTimeout: 15000,
    },
  };
});
