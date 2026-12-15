// Capturas do app em modo demo. Requer `npx vite preview` (porta 4173) rodando.
// Uso: node design/app-shots.cjs [tela1,tela2]   → design/shots/app-<tela>-<mobile|desktop>[-dark].png
const { chromium } = require('playwright');
const path = require('path');
const BASE = process.env.BASE || 'http://localhost:4173/';
const TELAS = {
  hoje: '#/hoje', funil: '#/funil', agenda: '#/agenda', clientes: '#/clientes', ficha: '#/clientes/c1',
  reativacao: '#/reativacao', lancamentos: '#/lancamentos', mais: '#/mais', conta: '#/conta', login: '#/login',
};
const filtro = process.argv[2] ? process.argv[2].split(',') : Object.keys(TELAS);
(async () => {
  const out = process.env.OUT || path.join(__dirname, 'shots');
  const browser = await chromium.launch();
  let falhas = 0;
  for (const [w, h, nome] of [[390, 844, 'mobile'], [1440, 900, 'desktop']]) {
    for (const tema of ['light', 'dark']) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, colorScheme: tema });
      for (const t of filtro) {
        const page = await ctx.newPage();
        const erros = [];
        page.on('console', (m) => { if (m.type() === 'error') erros.push(m.text()); });
        page.on('pageerror', (e) => erros.push(String(e)));
        const url = t === 'login' ? `${BASE}${TELAS[t]}` : `${BASE}?demo=1${TELAS[t]}`;
        await page.goto(url, { waitUntil: 'networkidle' }).catch(() => {});
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(700);
        const larg = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, iw: innerWidth }));
        const file = `${out}/app-${t}-${nome}${tema === 'dark' ? '-dark' : ''}.png`;
        await page.screenshot({ path: file, fullPage: process.env.FULL === '1' });
        const errosReais = erros.filter((e) => !/fonts\.g|ERR_NAME|net::|Failed to load resource/.test(e));
        if (larg.sw > larg.iw || errosReais.length) { falhas++; console.log('PROBLEMA', t, nome, tema, larg, errosReais); }
        await page.close();
      }
      await ctx.close();
    }
  }
  await browser.close();
  console.log(falhas ? `${falhas} problema(s)` : 'ok: sem rolagem lateral e sem erros no console');
})();
