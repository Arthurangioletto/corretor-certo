// Falha (exit 1) se o build em dist/ contiver segredo do Supabase.
// - "sb_secret_" seguido de caracteres de chave (o supabase-js traz o literal "sb_secret_" só para
//   reconhecer o formato; isso não é segredo e é ignorado);
// - "service_role" em qualquer lugar fora desse caso, ou JWT cujo payload tenha role=service_role.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'dist';
if (!existsSync(DIR)) { console.error('dist/ não existe — rode npm run build antes.'); process.exit(1); }

const arquivos = [];
(function andar(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n);
    if (statSync(p).isDirectory()) andar(p); else arquivos.push(p);
  }
})(DIR);

const problemas = [];
for (const f of arquivos) {
  if (/\.(png|jpe?g|gif|webp|ico|woff2?)$/i.test(f)) continue;
  const txt = readFileSync(f, 'utf8');
  for (const m of txt.matchAll(/sb_secret_[A-Za-z0-9_-]{8,}/g)) problemas.push(`${f}: chave secreta "${m[0].slice(0, 16)}…"`);
  for (const m of txt.matchAll(/service_role/g)) {
    const trecho = txt.slice(Math.max(0, m.index - 60), m.index + 60).replace(/\s+/g, ' ');
    problemas.push(`${f}: "service_role" → …${trecho}…`);
  }
  for (const m of txt.matchAll(/eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]+/g)) {
    try {
      const payload = Buffer.from(m[1], 'base64url').toString('utf8');
      if (/service_role/.test(payload)) problemas.push(`${f}: JWT com role service_role`);
    } catch { /* ignora */ }
  }
}

if (problemas.length) {
  console.error('SEGREDO ENCONTRADO NO BUILD:\n' + problemas.join('\n'));
  process.exit(1);
}
console.log(`check:secrets ok — ${arquivos.length} arquivos verificados em dist/, nenhum segredo.`);
