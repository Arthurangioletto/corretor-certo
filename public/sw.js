/* Corretor Certo — service worker.
 * Guarda só a "casca" do app (HTML, JS/CSS com hash, ícones, fontes). NUNCA guarda dados de clientes:
 * chamadas ao Supabase (*.supabase.co) e qualquer método diferente de GET passam direto pela rede.
 *
 * Estratégias:
 *  - navegação (abrir o app)      → rede primeiro; sem rede ou depois de 3 s, /index.html do cache
 *  - /assets/* (nome com hash)    → cache primeiro (o arquivo nunca muda)
 *  - fontes do Google             → stale-while-revalidate
 *  - ícones, manifest, outras páginas estáticas → stale-while-revalidate
 * Atualização: troque VERSAO ao mudar este arquivo. O app pode mandar {type:'SKIP_WAITING'}.
 */
const VERSAO = 'v8';
const CACHE_CASCA = `cc-casca-${VERSAO}`;
const CACHE_ASSETS = `cc-assets-${VERSAO}`;
const CACHE_FONTES = `cc-fontes-${VERSAO}`;
const CACHES_ATUAIS = [CACHE_CASCA, CACHE_ASSETS, CACHE_FONTES];
const MAX_ASSETS = 60;

const CASCA = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/icons/favicon-32.png',
  '/icons/icon.svg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_CASCA).then((c) =>
      // um ícone que falhe não impede a instalação
      Promise.all(CASCA.map((u) => c.add(new Request(u, { cache: 'reload' })).catch(() => undefined))),
    ).then(guardarAssets).catch(() => undefined), // sem os arquivos agora, guarda no primeiro uso
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const nomes = await caches.keys();
      await Promise.all(nomes.filter((n) => n.startsWith('cc-') && !CACHES_ATUAIS.includes(n)).map((n) => caches.delete(n)));
      if (self.registration.navigationPreload) {
        try { await self.registration.navigationPreload.enable(); } catch { /* opcional */ }
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

function ehSupabase(url) {
  return url.hostname === 'supabase.co' || url.hostname.endsWith('.supabase.co') || url.hostname.endsWith('.supabase.in');
}

async function limitarCache(nome, max) {
  const c = await caches.open(nome);
  const chaves = await c.keys();
  for (let i = 0; i < chaves.length - max; i++) await c.delete(chaves[i]);
}

const PRAZO_REDE = 3000; // sinal fraco: abre a versão guardada em vez de deixar a tela parada

async function navegacao(event) {
  const doApp = ['/', '/index.html'].includes(new URL(event.request.url).pathname);
  const rede = (async () => {
    const resp = (await event.preloadResponse) || (await fetch(event.request));
    // só o app: Sobre, Privacidade e Formulário não podem virar a tela aberta sem internet
    if (doApp && resp && resp.ok && resp.type === 'basic') event.waitUntil(guardarVersao(resp.clone()).catch(() => undefined));
    return resp;
  })();
  event.waitUntil(rede.catch(() => undefined));
  const guardada = async () => { const c = await caches.open(CACHE_CASCA); return (await c.match('/index.html')) || (await c.match('/')); };
  try {
    if (!doApp) return await rede;
    const primeiro = await Promise.race([rede, new Promise((ok) => { setTimeout(ok, PRAZO_REDE, null); })]);
    return primeiro || (await guardada()) || (await rede);
  } catch {
    return (await guardada()) ||
      new Response('<h1>Sem conexão</h1><p>Abra o Corretor Certo de novo quando tiver internet.</p>',
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
  }
}

/** Troca a página guardada só depois de ter todos os arquivos dela: atualização pela metade não deixa o app sem abrir. */
async function guardarVersao(resp) {
  const copia = resp.clone();
  if (await guardarAssets(await resp.text())) await (await caches.open(CACHE_CASCA)).put('/index.html', copia);
}

async function cachePrimeiro(req, nome) {
  const c = await caches.open(nome);
  const achado = await c.match(req);
  if (achado) return achado;
  // no meio de uma atualização o servidor pode responder a página no lugar do arquivo: isso nunca entra no cache
  const ehHtml = (r) => (r.headers.get('content-type') || '').includes('text/html');
  let resp = await fetch(req);
  if (ehHtml(resp)) resp = await fetch(req.url, { cache: 'reload' });
  if (ehHtml(resp)) return Response.error();
  if (resp.ok) {
    await c.put(req, resp.clone());
    limitarCache(nome, MAX_ASSETS);
  }
  return resp;
}

async function staleWhileRevalidate(event, nome) {
  const c = await caches.open(nome);
  const achado = await c.match(event.request);
  const rede = fetch(event.request)
    .then((resp) => {
      if (resp.ok || resp.type === 'opaque') c.put(event.request, resp.clone());
      return resp;
    })
    .catch(() => undefined);
  if (achado) {
    event.waitUntil(rede);
    return achado;
  }
  return (await rede) || Response.error();
}

self.addEventListener('fetch', (event) => {
  // Compartilhar do celular → Colar conversa. O texto vai depois do # (não chega ao servidor).
  if (event.request.method === 'POST' && new URL(event.request.url).pathname === '/compartilhar') {
    event.respondWith(event.request.formData().then((f) => {
      const t = [...['title', 'text', 'url'].map((k) => f.get(k)).filter(Boolean).join('\n')].slice(0, 8000).join('');
      return Response.redirect(`/#/captura?texto=${encodeURIComponent(t)}`, 303);
    }));
    return;
  }
  const req = event.request;
  if (req.method !== 'GET') return; // POST/PATCH/DELETE: nunca
  if (req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return;
  if (ehSupabase(url)) return; // dados de clientes: nunca em cache

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(staleWhileRevalidate(event, CACHE_FONTES));
    return;
  }
  if (url.origin !== self.location.origin) return; // qualquer outro domínio: rede, sem cache

  if (req.mode === 'navigate') {
    event.respondWith(navegacao(event));
    return;
  }
  if (url.pathname === '/sw.js') return;
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cachePrimeiro(req, CACHE_ASSETS));
    return;
  }
  if (url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest' ||
      url.pathname === '/privacidade.html') {
    event.respondWith(staleWhileRevalidate(event, CACHE_CASCA));
  }
  // demais caminhos do mesmo domínio: rede, sem cache
});

/* Web Push (quando a função enviar-push existir). O conteúdo vem do servidor; nada é guardado. */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch { d = { corpo: event.data && event.data.text() }; }
  const titulo = typeof d.titulo === 'string' ? d.titulo.slice(0, 80) : 'Corretor Certo';
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: typeof d.corpo === 'string' ? d.corpo.slice(0, 200) : '',
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      tag: typeof d.tag === 'string' ? d.tag : undefined,
      data: { url: typeof d.url === 'string' && /^\/(?!\/)/.test(d.url) ? d.url : '/#/hoje' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = (event.notification.data && event.notification.data.url) || '/#/hoje';
  event.waitUntil(
    (async () => {
      const janelas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      for (const j of janelas) {
        if (new URL(j.url).origin === self.location.origin) {
          await j.focus();
          if ('navigate' in j) return j.navigate(destino);
          return;
        }
      }
      return self.clients.openWindow(destino);
    })(),
  );
});

/** Guarda o JS e o CSS da versão, para abrir sem internet desde a primeira vez. Devolve true se guardou tudo. */
async function guardarAssets(pagina) {
  const html = typeof pagina === 'string' ? pagina : await (await fetch('/index.html', { cache: 'reload' })).text();
  const c = await caches.open(CACHE_ASSETS);
  const pegar = async (u) => {
    const ja = await c.match(u);
    if (ja) return ja;
    const r = await fetch(u);
    if (!r.ok || (r.headers.get('content-type') || '').includes('text/html')) return null;
    await c.put(u, r.clone());
    return r;
  };
  let tudo = true;
  for (const u of new Set([...html.matchAll(/\/assets\/[\w.-]+\.(?:js|css)/g)].map((m) => m[0]))) {
    const r = await pegar(u).catch(() => null);
    if (!r) { tudo = false; continue; }
    if (u.endsWith('.js')) for (const m of new Set([...(await r.text()).matchAll(/supabase-[\w-]+\.js/g)].map((x) => x[0]))) if (!(await pegar(`/assets/${m}`).catch(() => null))) tudo = false;
  }
  return tudo;
}
