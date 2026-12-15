// Screenshots do guia visual. Rodar: node design/screenshots.cjs
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const out = path.join(__dirname, 'shots'); fs.mkdirSync(out, { recursive: true });
  const url = 'file://' + path.join(__dirname, 'preview.html');
  const browser = await chromium.launch();
  for (const [w, h, nome] of [[390, 844, 'mobile'], [1440, 900, 'desktop']]) {
    for (const tema of ['light', 'dark']) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: w < 500 ? 2 : 1, colorScheme: tema });
      await page.goto(`${url}?tema=${tema}`, { waitUntil: 'networkidle' }).catch(() => {});
      await page.evaluate(() => document.fonts.ready);
      const fontes = await page.evaluate(() => [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family + f.weight).join(','));
      console.log(nome, tema, 'fontes:', fontes || 'NENHUMA (fallback)');
      await page.screenshot({ path: `${out}/${nome}-${tema}.png` });
      await page.screenshot({ path: `${out}/${nome}-${tema}-completo.png`, fullPage: true });
      await page.goto(`${url}?tema=${tema}&sheet=1`, { waitUntil: 'networkidle' }).catch(() => {});
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${out}/${nome}-${tema}-sheet.png` });
      await page.close();
    }
  }
  await browser.close();
})();
