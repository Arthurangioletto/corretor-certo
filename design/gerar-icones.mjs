// Gera os PNGs do PWA a partir de public/icons/icon.svg. Rodar: node design/gerar-icones.mjs
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const dir = new URL('../public/icons/', import.meta.url).pathname;
const base = readFileSync(dir + 'icon.svg', 'utf8');
// Versão sem cantos arredondados, com o desenho reduzido (área segura)
const cheio = (escala) => Buffer.from(base.replace('rx="112" ', '')
  .replace('<g fill', `<g transform="translate(256 262) scale(${escala}) translate(-256 -260)" fill`));
const png = (src, size, nome) => sharp(src, { density: Math.ceil(144 * size / 512) })
  .resize(size, size).png({ compressionLevel: 9 }).toFile(dir + nome);
await png(Buffer.from(base), 192, 'icon-192.png');
await png(Buffer.from(base), 512, 'icon-512.png');
await png(cheio(0.78), 512, 'maskable-512.png');      // conteúdo dentro do círculo de 80%
await png(cheio(0.9), 180, 'apple-touch-icon.png');   // iOS arredonda sozinho
await png(Buffer.from(base), 32, 'favicon-32.png');
console.log('ícones gerados em', dir);
