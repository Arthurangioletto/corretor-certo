import { defineConfig } from 'vite';

/** O arquivo do banco começa a baixar junto com o app, não depois dele. */
const adiantarBanco = {
  name: 'adiantar-banco',
  transformIndexHtml: { order: 'post', handler: (_html, { bundle }) => Object.keys(bundle || {}).filter((f) => /supabase-[\w-]+\.js$/.test(f)).map((f) => ({ tag: 'link', attrs: { rel: 'modulepreload', crossorigin: true, href: `/${f}` }, injectTo: 'head' })) },
};

export default defineConfig({
  plugins: [adiantarBanco],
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
