import { defineConfig } from 'vite';

export default defineConfig({
  define: { __VERSAO__: JSON.stringify((process.env.RENDER_GIT_COMMIT || 'local').slice(0, 7)) }, // aparece na Ajuda, para o suporte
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
