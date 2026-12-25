import './styles/tokens.css';
import './styles/base.css';
import './styles/components.css';

import { icon, marca } from './lib/icons.js';
import { esc, diaChave } from './lib/util.js';
import { toast, erro, abrirSheet } from './lib/ui.js';
import * as api from './data/api.js';

import * as telaHoje from './screens/hoje.js';
import * as telaFunil from './screens/funil.js';
import * as telaAgenda from './screens/agenda.js';
import * as telaClientes from './screens/clientes.js';
import * as telaFicha from './screens/ficha.js';
import * as telaReativacao from './screens/reativacao.js';
import * as telaLote from './screens/lote.js';
import * as telaCaptura from './screens/captura.js';
import * as telaPainel from './screens/painel.js';
import * as telaSimulador from './screens/simulador.js';
import { enviarPendentes } from './lib/pendentes.js';
import { leadsNovos, ehLeadAutomatico, maiorCriadoEm } from './lib/leads.js';
import * as telaLancamentos from './screens/lancamentos.js';
import * as telaMais from './screens/mais.js';
import * as telaConta from './screens/conta.js';
import * as telaLogin from './screens/login.js';
import * as telaAjuda from './screens/ajuda.js';
import * as telaConvites from './screens/convites.js';
import * as telaConversas from './screens/conversas.js';
import { sincronizarLimite } from './lib/limite.js';

window.__ccJs = true; // o app baixou: se demorar agora, é a internet, não um arquivo quebrado (public/inicio.js)

// ---------- Tema ----------
const COR_TEMA = { light: '#EDF2F2', dark: '#0E1518' };
export function temaAtual() {
  try { return localStorage.getItem('cc-tema') || 'sistema'; } catch { return 'sistema'; }
}
export function temaEfetivo() {
  const t = temaAtual();
  if (t === 'light' || t === 'dark') return t;
  return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
export function aplicarTema(t = temaAtual()) {
  const root = document.documentElement;
  try {
    if (t === 'light' || t === 'dark') localStorage.setItem('cc-tema', t);
    else localStorage.removeItem('cc-tema');
  } catch { /* sem storage */ }
  if (t === 'light' || t === 'dark') root.dataset.theme = t; else delete root.dataset.theme;
  const metas = document.querySelectorAll('meta[name="theme-color"]');
  metas.forEach((m) => {
    const media = m.getAttribute('data-media') ?? m.getAttribute('media');
    if (!m.hasAttribute('data-media')) m.setAttribute('data-media', media || '');
    if (t === 'light' || t === 'dark') { m.removeAttribute('media'); m.content = COR_TEMA[t]; }
    else { const md = m.getAttribute('data-media'); if (md) m.setAttribute('media', md); m.content = /dark/.test(md) ? COR_TEMA.dark : COR_TEMA.light; }
  });
  document.querySelectorAll('[data-acao-tema]').forEach((b) => { b.innerHTML = icon(temaEfetivo() === 'dark' ? 'sun' : 'moon'); b.setAttribute('aria-label', temaEfetivo() === 'dark' ? 'Usar tema claro' : 'Usar tema escuro'); });
}
aplicarTema();
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (temaAtual() === 'sistema') aplicarTema('sistema'); });

// ---------- Service worker (só produção) ----------
if (import.meta.env.PROD && import.meta.env.VITE_SO_DEMO !== '1' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    try { navigator.serviceWorker.register('/sw.js').catch((e) => console.warn('[sw]', e)); } catch (e) { console.warn('[sw]', e); }
  });
}

// ---------- Rotas ----------
const ROTAS = {
  hoje: { tela: telaHoje, tab: 'hoje' },
  funil: { tela: telaFunil, tab: 'funil' },
  agenda: { tela: telaAgenda, tab: 'agenda' },
  clientes: { tela: telaClientes, tab: 'clientes' },
  cliente: { tela: telaFicha, tab: 'clientes' },
  reativacao: { tela: telaReativacao, tab: 'reativacao', mais: true },
  lote: { tela: telaLote, tab: 'lote', mais: true },
  captura: { tela: telaCaptura, tab: 'captura', mais: true },
  convites: { tela: telaConvites, tab: 'convites', mais: true },
  conversas: { tela: telaConversas, tab: 'conversas', mais: true },
  painel: { tela: telaPainel, tab: 'painel', mais: true },
  simulador: { tela: telaSimulador, tab: 'simulador', mais: true },
  lancamentos: { tela: telaLancamentos, tab: 'lancamentos', mais: true },
  mais: { tela: telaMais, tab: 'mais', mais: true },
  conta: { tela: telaConta, tab: 'conta', mais: true },
  ajuda: { tela: telaAjuda, tab: 'ajuda', mais: true },
};

const decodificar = (t) => { try { return decodeURIComponent(t); } catch { return t; } };
function lerHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [caminho, qs = ''] = h.split('?');
  const partes = caminho.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(qs));
  if (!partes.length) return { nome: 'hoje', params: {}, query };
  if (partes[0] === 'clientes' && partes[1]) return { nome: 'cliente', params: { id: decodificar(partes[1]) }, query };
  return { nome: partes[0], params: {}, query };
}

const app = document.getElementById('app');
let shell = null;
let geracao = 0;
let diaTela = ''; // app aberto desde ontem: redesenha ao voltar
let corretor = null;
let primeiraTela = true;

function montarShell() {
  const tab = (rota, ic, nome, cls = '') => `<a class="tab ${cls}" href="#/${rota}" data-tab="${rota}">${icon(ic, { size: 22 })}<span>${nome}</span></a>`;
  app.innerHTML = `
  <a class="skip-link" href="#conteudo">Pular para o conteúdo</a>
  <div class="app">
    <nav class="tabbar" aria-label="Principal">
      <a class="tabbar-brand marca" href="#/hoje">${marca(32)}<span>Corretor Certo</span></a>
      ${tab('hoje', 'hoje', 'Hoje')}
      ${tab('funil', 'funil', 'Funil')}
      ${tab('agenda', 'agenda', 'Agenda')}
      ${tab('clientes', 'clientes', 'Clientes')}
      ${tab('mais', 'more', 'Mais', 'tab-mobile')}
      ${tab('painel', 'chart', 'Meu mês', 'tab-desktop')}
      ${tab('simulador', 'home', 'Simulador MCMV', 'tab-desktop')}
      ${tab('captura', 'user-plus', 'Colar conversa', 'tab-desktop')}
      ${tab('conversas', 'whatsapp', 'Trazer do WhatsApp', 'tab-desktop')}
      ${tab('lote', 'send', 'Mensagem em lote', 'tab-desktop')}
      ${tab('reativacao', 'reativacao', 'Clientes antigos', 'tab-desktop')}
      ${tab('lancamentos', 'lancamentos', 'Lançamentos', 'tab-desktop')}
      <div class="tabbar-foot">${tab('ajuda', 'info', 'Ajuda')}${tab('conta', 'conta', 'Conta')}</div>
    </nav>
    <header class="appbar">
      <button type="button" class="btn-icon" data-voltar aria-label="Voltar" hidden>${icon('back')}</button>
      <div class="appbar-titles"><h1 class="appbar-title" tabindex="-1"></h1><p class="appbar-sub"></p></div>
      <div class="appbar-actions"></div>
    </header>
    <main class="main" id="conteudo" tabindex="-1"></main>
  </div>`;
  shell = {
    main: app.querySelector('.main'),
    titulo: app.querySelector('.appbar-title'),
    sub: app.querySelector('.appbar-sub'),
    acoes: app.querySelector('.appbar-actions'),
    voltar: app.querySelector('[data-voltar]'),
    appbar: app.querySelector('.appbar'),
  };
  app.querySelector('.skip-link').addEventListener('click', (e) => { e.preventDefault(); shell.main.focus(); });
  shell.voltar.addEventListener('click', () => {
    const alvo = shell.voltar.dataset.alvo;
    if (history.length > 1 && sessionStorage.getItem('cc-nav') === '1') history.back();
    else location.hash = alvo || '#/hoje';
  });
  atualizarIndicadores();
}

function marcarTab(rota) {
  const ativa = ROTAS[rota]?.tab;
  app.querySelectorAll('.tab').forEach((a) => {
    const t = a.dataset.tab;
    const on = t === ativa || (t === 'mais' && ROTAS[rota]?.mais);
    if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
}

/** Barra superior: título, subtítulo, voltar e ações [{icone,label,onClick,id,dot}]. */
function appbar({ titulo = '', sub = '', voltar = null, acoes = [] } = {}) {
  const aqui = lerHash().nome;
  if (!voltar && aqui !== 'mais' && ROTAS[aqui]?.mais && matchMedia('(max-width: 899px)').matches) voltar = '#/mais';
  shell.titulo.textContent = titulo;
  shell.sub.textContent = sub;
  shell.sub.hidden = !sub;
  // sem nome de cliente no título da aba (fica no histórico do navegador)
  document.title = titulo && lerHash().nome !== 'cliente' ? `${titulo} · Corretor Certo` : 'Corretor Certo';
  shell.voltar.hidden = !voltar;
  if (voltar) shell.voltar.dataset.alvo = voltar;
  const padrao = [{ id: 'tema', icone: temaEfetivo() === 'dark' ? 'sun' : 'moon', label: temaEfetivo() === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', tema: true, onClick: () => aplicarTema(temaEfetivo() === 'dark' ? 'light' : 'dark') }];
  const todas = [...acoes, ...padrao];
  shell.acoes.innerHTML = (api.emDemo() ? '<a class="chip chip-info chip-demo" href="#/login" aria-label="Demonstração com dados fictícios. Sair">Demo</a>' : '') + todas.map((a, i) => `<button type="button" class="btn-icon${a.dot ? ' tem-dot' : ''}" data-i="${i}" ${a.tema ? 'data-acao-tema' : ''} ${a.sino ? 'data-sino' : ''} aria-label="${esc(a.label)}">${icon(a.icone)}</button>`).join('');
  shell.acoes.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => todas[Number(b.dataset.i)].onClick?.(e)));
}

async function rotear() {
  const { nome, params, query } = lerHash();
  if (location.hash === '#conteudo') return;
  const minha = ++geracao;
  diaTela = diaChave();

  if (nome === 'login') {
    if (api.emDemo()) { api.sairDemo(); corretor = null; history.replaceState(null, '', `${location.pathname}#/login`); } // entrar de verdade nunca cai nos dados fictícios
    if (!api.emDemo() && (await api.sessao().catch(() => null))) { location.replace('#/hoje'); return; }
    shell = null;
    document.querySelectorAll('dialog[open]').forEach((d) => d.close()); // sessão caiu com um formulário aberto
    app.innerHTML = '';
    await telaLogin.render(app, { aoEntrar: iniciarLogado });
    return;
  }
  if (!api.emDemo()) {
    let s;
    try { s = await api.sessao(); } catch (e) {
      if (minha !== geracao) return;
      shell = null;
      app.innerHTML = `<div class="empty"><span class="empty-art">${icon('alerta', { size: 34 })}</span><p class="empty-title">Sem conexão</p><p class="empty-text">Seus dados estão guardados. Confira a internet e tente de novo.</p><button type="button" class="btn btn-primary">${icon('refresh', { size: 18 })}Tentar de novo</button></div>`;
      // recarrega: depois de falhar, a biblioteca de login espera até 1 minuto para tentar de novo
      app.querySelector('button').addEventListener('click', () => location.reload());
      window.addEventListener('online', () => location.reload(), { once: true });
      console.error(e);
      return;
    }
    if (!s) {
      if (nome === 'ajuda') { shell = null; await telaAjuda.render(app, { publico: true }); return; }
      if (nome === 'captura' && query.texto) { try { sessionStorage.setItem('cc-compartilhado', query.texto); } catch { /* */ } } // compartilhou sem estar logado
      location.replace('#/login'); return;
    }
  }
  if (!corretor) {
    try { corretor = await api.meuCorretor(); } catch (e) { erro(e); }
  }
  if (!shell) montarShell();
  if (!Object.hasOwn(ROTAS, nome) && !/[=&]/.test(nome)) { toast('Essa página não existe. Abrimos a tela Hoje.'); location.replace('#/hoje'); return; }
  const rota = Object.hasOwn(ROTAS, nome) ? nome : 'hoje';
  marcarTab(rota);
  // <main> novo a cada tela: os ouvintes da tela anterior não se acumulam
  const novoMain = document.createElement('main');
  novoMain.className = 'main';
  novoMain.id = 'conteudo';
  novoMain.tabIndex = -1;
  shell.main.replaceWith(novoMain);
  shell.main = novoMain;
  // fecha sheets abertos da tela anterior
  document.querySelectorAll('dialog.sheet[open]').forEach((d) => d.close());
  if (!primeiraTela) window.scrollTo(0, 0);
  const ctx = {
    api, params, query, corretor,
    vivo: () => minha === geracao,
    appbar,
    rerender: () => rotear(),
    setCorretor: (c) => { corretor = c; ctx.corretor = c; },
    tema: { atual: temaAtual, efetivo: temaEfetivo, aplicar: aplicarTema },
    indicadores: () => atualizarIndicadores(),
    abrirAvisos,
    avisosNaoLidos: () => avisosNaoLidos,
  };
  try {
    await ROTAS[rota].tela.render(shell.main, ctx);
  } catch (e) {
    if (minha !== geracao) return;
    console.error(e);
    shell.main.innerHTML = `<div class="empty"><span class="empty-art">${icon('alerta', { size: 34 })}</span><p class="empty-title">Não carregou</p><p class="empty-text">${esc(e?.message && e.message.length < 120 && /[áéíóúãõç]/i.test(e.message) ? e.message : 'Confira a internet e tente de novo.')}</p><button class="btn btn-primary" data-tentar>${icon('refresh', { size: 18 })}Tentar de novo</button>${/sessão expirou/i.test(e?.message || '') ? '<button type="button" class="btn" data-reentrar>Entrar de novo</button>' : ''}</div>`;
    shell.main.querySelector('[data-reentrar]')?.addEventListener('click', async () => { await api.sair().catch(() => {}); location.hash = '#/login'; });
    shell.main.querySelector('[data-tentar]').addEventListener('click', () => rotear());
  }
  if (!primeiraTela && minha === geracao) shell.titulo.focus({ preventScroll: true });
  primeiraTela = false;
  try { sessionStorage.setItem('cc-nav', '1'); } catch { /* */ }
}

/** Ponto na Agenda (visitas hoje) e no sino (avisos não lidos). */
let avisosNaoLidos = 0;
export function contarAvisos() { return avisosNaoLidos; }
async function atualizarIndicadores() {
  try {
    const hoje = diaChave();
    const [vis, avisos] = await Promise.all([
      api.listarVisitas({ de: new Date(Date.now() - 864e5), ate: new Date(Date.now() + 2 * 864e5) }),
      api.listarAvisos().catch(() => []),
    ]);
    const temHoje = vis.some((v) => diaChave(v.quando) === hoje && ['marcada', 'confirmada'].includes(v.status));
    const ag = app.querySelector('.tab[data-tab="agenda"]');
    if (ag) { ag.querySelector('.tab-dot')?.remove(); if (temHoje) ag.insertAdjacentHTML('beforeend', '<i class="tab-dot" aria-hidden="true"></i>'); }
    avisosNaoLidos = avisos.filter((a) => !a.lido).length;
    document.querySelectorAll('[data-sino]').forEach((b) => b.classList.toggle('tem-dot', avisosNaoLidos > 0));
  } catch { /* indicadores são opcionais */ }
}

/** Sheet com os avisos (sino). */
export async function abrirAvisos() {
  let lista = [];
  try { lista = await api.listarAvisos(); } catch (e) { erro(e); return; }
  const corpo = lista.length
    ? `<div class="list">${lista.map((a) => `
        <a class="list-item aviso-item${a.lido ? '' : ' nao-lido'}" href="${a.cliente_id ? `#/clientes/${esc(a.cliente_id)}` : '#/hoje'}" data-aviso="${esc(a.id)}">
          <span class="list-lead">${icon({ qualificado: 'sparkles', visita_amanha: 'calendar', sem_resposta: 'clock', resumo_diario: 'file-text' }[a.tipo] || 'bell')}</span>
          <div class="list-body"><p class="list-title">${esc(a.titulo)}</p><p class="list-sub aviso-corpo">${esc(a.corpo || '')}</p></div>
        </a>`).join('')}</div>`
    : `<div class="empty"><span class="empty-art">${icon('bell', { size: 34 })}</span><p class="empty-title">Nada novo</p><p class="empty-text">Avisos do robô e de visitas aparecem aqui.</p></div>`;
  const { dialog, fechar } = abrirSheet(corpo, { titulo: 'Avisos' });
  dialog.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-aviso]');
    if (!a) return;
    fechar();
    try { await api.marcarAvisoLido(isNaN(a.dataset.aviso) ? a.dataset.aviso : Number(a.dataset.aviso)); } catch { /* */ }
    atualizarIndicadores();
  });
  // marca todos como lidos ao abrir
  Promise.all(lista.filter((a) => !a.lido).map((a) => api.marcarAvisoLido(a.id).catch(() => {}))).then(atualizarIndicadores);
}

function iniciarLogado() {
  corretor = null;
  let compartilhado = false;
  try { compartilhado = !!sessionStorage.getItem('cc-compartilhado'); } catch { /* */ }
  const alvo = compartilhado ? '#/captura' : '#/hoje';
  if (location.hash === alvo) rotear(); else location.hash = alvo;
  if (lerHash().nome === 'hoje') rotear();
}

// Links do WhatsApp só abrem pelo toque normal: clique do meio e "abrir em nova guia" pulariam limite, pausa e registro.
for (const ev of ['auxclick', 'contextmenu']) document.addEventListener(ev, (e) => { if (e.target.closest?.('a[href*="wa.me"]')) e.preventDefault(); }, true);

/** As telas redesenham o HTML a cada ação; sem isto, quem usa teclado ou leitor de tela perde o lugar. */
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('button, a[href], input');
  if (!b || !shell?.main.contains(b)) return;
  const seletor = (n, comValor) => n.tagName.toLowerCase() + [...n.attributes].filter((a) => a.name.startsWith('data-')).map((a) => `[${a.name}${comValor && a.value ? `="${CSS.escape(a.value)}"` : ''}]`).join('');
  const dono = b.closest('[data-cliente]')?.dataset.cliente;
  const exato = seletor(b, true), parecido = seletor(b, false);
  const voltar = () => {
    if (document.activeElement !== document.body || document.querySelector('dialog[open]')) return;
    const m = shell?.main;
    const alvo = m && ((dono && m.querySelector(`[data-cliente="${CSS.escape(dono)}"] ${parecido}`)) || (parecido.includes('[') && (m.querySelector(exato) || m.querySelector(parecido))) || m.querySelector('.cliente-link') || m);
    alvo?.focus({ preventScroll: true });
  };
  setTimeout(voltar, 400); setTimeout(voltar, 1300);
}, true);
// setas do teclado nos filtros em forma de aba
document.addEventListener('keydown', (e) => {
  const t = e.target.closest?.('[role=tab]');
  if (!t || !['ArrowRight', 'ArrowLeft'].includes(e.key)) return;
  const l = [...t.parentElement.querySelectorAll('[role=tab]')];
  e.preventDefault();
  l[(l.indexOf(t) + (e.key === 'ArrowRight' ? 1 : -1) + l.length) % l.length].focus();
});
window.addEventListener('hashchange', rotear);
window.addEventListener('scroll', () => { shell?.appbar.classList.toggle('is-scrolled', window.scrollY > 4); }, { passive: true });
setInterval(() => { if (shell) atualizarIndicadores(); }, 5 * 60e3);

/** Vigia de lead novo: a cada minuto (com o app aberto) avisa quando chega um lead automático que ninguém respondeu. */
const CHAVE_LEAD_VISTO = 'cc-lead-visto';
let vigiaEmVoo = false;
async function vigiarLeads() {
  if (!shell || api.emDemo() || vigiaEmVoo) return;
  const notificacoes = 'Notification' in window && Notification.permission === 'granted';
  if (document.hidden && !notificacoes) return;
  vigiaEmVoo = true;
  try {
    const antes = localStorage.getItem(CHAVE_LEAD_VISTO);
    const clientes = await api.clientesDesde(antes);
    const marca = maiorCriadoEm(clientes); // relógio do servidor, não o do aparelho
    if (marca && (!antes || marca > antes)) localStorage.setItem(CHAVE_LEAD_VISTO, marca);
    if (!antes) return; // primeira vez: só marca a base, sem avisar por tudo que já existe
    const novos = leadsNovos(clientes, antes).filter(ehLeadAutomatico);
    if (!novos.length) return;
    const texto = novos.length === 1 ? `Novo lead: ${novos[0].nome}. Responda em até 5 min.` : `${novos.length} leads novos esperando resposta.`;
    toast(texto, 'sucesso', { duracao: 9000 });
    try { navigator.vibrate?.([200, 100, 200]); } catch { /* sem vibração */ }
    if (document.hidden) {
      document.title = '● Novo lead esperando resposta';
      // sem o nome na notificação: ela aparece na tela bloqueada
      if (notificacoes) {
        const corpo = { body: novos.length === 1 ? 'Novo lead esperando resposta.' : `${novos.length} leads novos esperando resposta.`, tag: 'cc-lead' };
        try { const reg = await navigator.serviceWorker?.ready; if (reg) await reg.showNotification('Corretor Certo', corpo); else new Notification('Corretor Certo', corpo); } catch { /* aviso é só um extra */ }
      }
    } else if (lerHash().nome === 'hoje' && window.scrollY < 200 && !document.querySelector('dialog[open]')) {
      rotear(); // não recarrega com um formulário aberto
    }
  } catch { /* offline: tenta no próximo minuto */ } finally { vigiaEmVoo = false; }
}
setInterval(vigiarLeads, 60e3);
// limite diário somado entre aparelhos
const conferirLimite = () => { if (shell && !api.emDemo() && !document.hidden && navigator.onLine !== false) sincronizarLimite(api).catch(() => {}); };
setInterval(conferirLimite, 60e3); setTimeout(conferirLimite, 3000);
document.addEventListener('visibilitychange', conferirLimite);
const registrarPendentes = async () => {
  if (!shell || api.emDemo() || navigator.onLine === false) return;
  const n = await enviarPendentes(api).catch(() => 0);
  if (n) toast(n === 1 ? 'Internet de volta: 1 contato registrado.' : `Internet de volta: ${n} contatos registrados.`, 'sucesso');
};
window.addEventListener('online', () => setTimeout(registrarPendentes, 1500));
setInterval(registrarPendentes, 60e3); setTimeout(registrarPendentes, 8000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (document.title.startsWith('●')) document.title = 'Corretor Certo'; vigiarLeads(); if (diaTela !== diaChave() && shell && !document.querySelector('dialog[open]') && ['hoje', 'agenda'].includes(lerHash().nome)) rotear(); } });

(async function iniciar() {
  try {
    if (/[#&]error(_code)?=/.test(location.hash)) {
      try { sessionStorage.setItem('cc-aviso-login', 'Esse link venceu ou já foi usado. Peça outro.'); } catch { /* */ }
      history.replaceState(null, '', `${location.pathname}#/login`);
    }
    if (!api.emDemo()) {
      api.aoMudarSessao((ev) => {
        if (ev === 'SIGNED_OUT') { corretor = null; shell = null; location.hash = '#/login'; }
      }).catch(() => {});
    }
  } catch { /* */ }
  receberCompartilhado();
  rotear();
})();

/** "Compartilhar" do celular → Corretor Certo: o texto vira um cliente em "Colar conversa". */
function receberCompartilhado() {
  try {
    const q = new URLSearchParams(location.search);
    const texto = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n').trim();
    if (!texto) return;
    const demo = q.has('demo') ? '?demo' : '';
    history.replaceState(null, '', `${location.pathname}${demo}`);
    // fora da URL (não fica no histórico) e cortado por caracteres inteiros, sem partir emoji ao meio
    sessionStorage.setItem('cc-compartilhado', Array.from(texto).slice(0, 8000).join(''));
    location.hash = '#/captura';
  } catch { /* sem compartilhamento */ }
}

window.addEventListener('unhandledrejection', (e) => { console.error(e.reason); toast('Algo deu errado. Tente de novo.', 'erro'); });
