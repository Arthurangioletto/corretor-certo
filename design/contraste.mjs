// Verifica contraste AA dos tokens. Rodar: node design/contraste.mjs src/styles/tokens.css
import fs from 'fs';
const css = fs.readFileSync(process.argv[2], 'utf8');
const parse = s => Object.fromEntries([...s.matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].map(m => [m[1], m[2]]));
const light = parse(css.split('@media')[0]);
const darkBlock = css.slice(css.indexOf(':root[data-theme=dark]'));
const dark = { ...light, ...parse(darkBlock) };
const lum = h => { const c = [1,3,5].map(i => parseInt(h.slice(i,i+2),16)/255).map(v => v<=.03928? v/12.92 : ((v+.055)/1.055)**2.4); return .2126*c[0]+.7152*c[1]+.0722*c[2]; };
const ratio = (a,b) => { const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p); return (x+.05)/(y+.05); };
const pairs = [
 ['--c-text','--c-bg'],['--c-text-2','--c-bg'],['--c-text-3','--c-bg'],['--c-text-3','--c-surface'],['--c-text-3','--c-surface-2'],['--c-text-2','--c-surface-3'],['--c-text-3','--c-sunken'],['--c-text-3','--c-surface-3'],
 ['--c-primary-text','--c-surface'],['--c-primary-text','--c-bg'],['--c-primary-text','--c-primary-soft'],['--c-on-primary','--c-primary'],['--c-on-primary','--c-primary-strong'],
 ['--c-accent-text','--c-surface'],['--c-accent-text','--c-accent-soft'],['--c-on-wa','--c-wa'],['--c-on-wa','--c-wa-strong'],
 ['--c-hero-text','--c-hero-bg'],['--c-hero-text-2','--c-hero-bg'],['--c-hero-text-2','--c-hero-bg-2'],
 ['--c-success','--c-success-soft'],['--c-warning','--c-warning-soft'],['--c-danger','--c-danger-soft'],['--c-info','--c-info-soft'],
 ['--c-success','--c-surface'],['--c-danger','--c-surface'],['--c-warning','--c-surface'],
 ...['novo','qualificado','visita','proposta','vendido','perdido','frio','nao_contatar'].flatMap(e=>[[`--etapa-${e}-fg`,`--etapa-${e}-bg`],[`--etapa-${e}-fg`,'--c-surface']]),
];
let fail = 0;
for (const [nome, t] of [['claro', light], ['escuro', dark]]) {
  console.log(`\n== ${nome} ==`);
  for (const [a,b] of pairs) { const r = ratio(t[a], t[b]); const ok = r >= 4.5; if (!ok) fail++;
    console.log(`${ok?'OK  ':'FALHA'} ${r.toFixed(2).padStart(5)}  ${a} ${t[a]} / ${b} ${t[b]}`); }
}
console.log(fail ? `\n${fail} falha(s)` : '\nTodos os pares passam AA (4,5:1)');
process.exit(fail ? 1 : 0);
