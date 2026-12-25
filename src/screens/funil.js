// Funil: colunas por etapa; avançar com um toque ou escolher qualquer etapa.
import { icon } from '../lib/icons.js';
import { esc, norm, ETAPAS, ETAPA_NOME, PROXIMA_ETAPA, fmtRelativo, toqueTexto } from '../lib/util.js';
import { skeletons, vazio } from '../lib/ui.js';
import { abrirEtapas, abrirCliente, mudarEtapaComDesfazer } from '../lib/formularios.js';
import { FIN_NOME, negocioDe } from '../lib/negocio.js';
import { esperaLead } from '../lib/leads.js';

const COLUNAS = ETAPAS.filter((e) => e.id !== 'nao_contatar');
const VAZIO = { novo: 'Nenhum lead novo', qualificado: 'Ninguém qualificado', visita: 'Nenhuma visita em vista', proposta: 'Nenhuma proposta', vendido: 'Nenhuma venda ainda', perdido: 'Nenhum perdido', frio: 'Nenhum cliente frio' };

function cardKanban(c) {
  const prox = PROXIMA_ETAPA[c.etapa];
  const meta = [
    c.resumo_robo && !c.tentativas ? `<span class="chip chip-info">${icon('bot', { size: 14 })}Robô</span>` : '',
    (() => { const e = esperaLead(c); return e ? `<span class="chip chip-espera${e.urgente ? ' is-urgente' : ''}">${icon('clock', { size: 14 })}${esc(e.texto)}</span>` : ''; })(),
    negocioDe(c).fin ? `<span class="chip">${esc(FIN_NOME[negocioDe(c).fin])}</span>` : '',
    !c.autorizou ? '<span class="chip chip-alerta">Sem autorização</span>' : '',
    c.regiao ? `<span>${esc(c.regiao)}</span>` : '',
    ['novo', 'qualificado', 'visita', 'proposta'].includes(c.etapa) ? `<span>${esc(toqueTexto(c.tentativas, { curto: true }))}</span>` : c.ultimo_contato ? `<span>${esc(fmtRelativo(c.ultimo_contato))}</span>` : '',
  ].join('');
  return `<div class="kanban-card" data-cliente="${esc(c.id)}">
    <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
    <div class="cliente-meta">${meta || `<span>${esc(c.origem || 'Sem origem')}</span>`}</div>
    <div class="kanban-acoes">
      ${prox ? `<button type="button" class="btn btn-soft btn-sm grow" data-avancar="${prox}" ><span class="ellipsis">${['frio', 'perdido'].includes(c.etapa) ? 'Retomar' : `Para ${esc(ETAPA_NOME[prox])}`}</span>${icon('chevron-right', { size: 16 })}</button>` : '<span class="grow"></span>'}
      <button type="button" class="btn-icon btn-outline btn-icon-sm" data-etapas aria-label="Mudar etapa de ${esc(c.nome)}">${icon('more', { size: 18 })}</button>
    </div>
  </div>`;
}

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Funil', sub: 'Etapas de cada cliente' });
  root.innerHTML = `
    <div class="search">${icon('search', { size: 18 })}<input class="input" type="search" placeholder="Filtrar por nome, telefone ou região" aria-label="Filtrar funil" data-busca></div>
    <div class="tabs funil-atalhos" role="tablist" aria-label="Ir para a etapa" data-atalhos></div>
    <div data-kanban>${skeletons(3)}</div>
    <button type="button" class="fab" data-novo>${icon('user-plus', { size: 22 })}<span>Novo cliente</span></button>`;
  let clientes = await ctx.api.listarClientes();
  if (!ctx.vivo()) return;
  let busca = '';
  const limites = {}; // cartões desenhados por etapa

  const desenhar = () => {
    const q = norm(busca), qd = busca.replace(/\D/g, '');
    const lista = clientes.filter((c) => c.etapa !== 'nao_contatar' && (!q || norm(`${c.nome} ${c.regiao || ''} ${c.origem || ''}`).includes(q) || (qd.length >= 3 && String(c.telefone || '').includes(qd))));
    const k = root.querySelector('[data-kanban]');
    if (!clientes.length) {
      k.innerHTML = vazio({ icone: 'funil', titulo: 'Funil vazio', texto: 'Cadastre seu primeiro cliente ou importe uma planilha.', acao: `<button type="button" class="btn btn-primary" data-novo>${icon('user-plus', { size: 18 })}Novo cliente</button><a class="btn btn-ghost" href="#/reativacao?importar=1">${icon('upload', { size: 18 })}Importar planilha</a>` });
      root.querySelector('[data-atalhos]').innerHTML = '';
      return;
    }
    const por = Object.fromEntries(COLUNAS.map((e) => [e.id, []]));
    for (const c of lista) por[c.etapa]?.push(c);
    root.querySelector('[data-atalhos]').innerHTML = COLUNAS.map((e) => `<button type="button" class="tabs-item" role="tab" aria-selected="false" data-etapa="${e.id}" data-ir="${e.id}">${esc(e.nome)} <span class="badge">${por[e.id].length}</span></button>`).join('');
    k.innerHTML = `<div class="kanban">${COLUNAS.map((e) => `
      <section class="kanban-col" data-etapa="${e.id}" id="col-${e.id}" aria-label="${esc(e.nome)}">
        <header class="kanban-head"><h3 class="kanban-title">${esc(e.nome)}</h3><span class="kanban-count">${por[e.id].length}</span></header>
        <div class="kanban-list">${por[e.id].length ? por[e.id].slice(0, limites[e.id] || 40).map(cardKanban).join('') + (por[e.id].length > (limites[e.id] || 40) ? `<button type="button" class="btn btn-ghost btn-block" data-mais-col="${e.id}">Mostrar mais (${por[e.id].length - (limites[e.id] || 40)})</button>` : '') : `<p class="kanban-empty">${q ? 'Nada com esse filtro' : VAZIO[e.id]}</p>`}</div>
      </section>`).join('')}</div>`;
    const temNao = clientes.filter((c) => c.etapa === 'nao_contatar').length;
    if (temNao) k.insertAdjacentHTML('beforeend', `<p class="text-xs muted funil-nota">${temNao} cliente${temNao > 1 ? 's' : ''} em "Não contatar" fica${temNao > 1 ? 'm' : ''} fora do funil. <a href="#/clientes?etapa=nao_contatar">Ver</a></p>`);
  };
  // aba da etapa que está na tela
  const marcar = () => {
    const kb = root.querySelector('.kanban');
    if (!kb?.firstElementChild) return;
    const i = Math.round(kb.scrollLeft / (kb.firstElementChild.offsetWidth + 12));
    root.querySelectorAll('[data-ir]').forEach((b, n) => {
      const on = n === i;
      if (on && b.getAttribute('aria-selected') !== 'true') b.parentElement.scrollTo({ left: b.offsetLeft - b.parentElement.offsetLeft - 16 });
      b.setAttribute('aria-selected', String(on));
    });
  };
  desenhar(); marcar();
  root.addEventListener('scroll', (e) => { if (e.target.classList?.contains('kanban')) marcar(); }, true);

  const atualizar = async (id) => {
    try { const c = await ctx.api.obterCliente(id); const i = clientes.findIndex((x) => x.id === id); if (i >= 0) clientes[i] = c; else clientes.unshift(c); } catch { clientes = await ctx.api.listarClientes(); }
    if (!ctx.vivo()) return;
    const kb = root.querySelector('.kanban');
    const sx = kb?.scrollLeft;
    desenhar();
    const kb2 = root.querySelector('.kanban');
    if (kb2 && sx != null) kb2.scrollLeft = sx;
    marcar();
  };

  root.querySelector('[data-busca]').addEventListener('input', (e) => { busca = e.target.value; desenhar(); marcar(); });
  root.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-novo]')) { abrirCliente(ctx, { aoSalvar: (c) => { clientes.unshift(c); desenhar(); } }); return; }
    const mc = t.closest('[data-mais-col]');
    if (mc) { const k = mc.dataset.maisCol; limites[k] = (limites[k] || 40) + 40; const sx = root.querySelector('.kanban')?.scrollLeft; desenhar(); root.querySelector('.kanban').scrollLeft = sx || 0; marcar(); return; }
    const ir = t.closest('[data-ir]');
    if (ir) {
      const col = root.querySelector(`#col-${ir.dataset.ir}`);
      const kb = root.querySelector('.kanban');
      if (col && kb) kb.scrollTo({ left: col.offsetLeft - kb.offsetLeft - 16, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      return;
    }
    const card = t.closest('[data-cliente]');
    if (!card) return;
    const c = clientes.find((x) => x.id === card.dataset.cliente);
    if (!c) return;
    const av = t.closest('[data-avancar]');
    if (av) { if (av.disabled) return; av.disabled = true; setTimeout(() => { av.disabled = false; }, 4000); mudarEtapaComDesfazer(ctx, c, av.dataset.avancar, () => atualizar(c.id)); return; }
    if (t.closest('[data-etapas]')) abrirEtapas(ctx, c, () => atualizar(c.id));
  });
}
