import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    target: 'es2020',
    sourcemap: false,
    // xlsx só entra quando a pessoa importa uma planilha (import() dinâmico em src/lib/planilha.js)
    chunkSizeWarningLimit: 600,
  },
  server: { port: 5173 },
  preview: { port: 4173 },
  test: {
    include: ['test/**/*.test.js'],
    environment: 'node',
  },
});
