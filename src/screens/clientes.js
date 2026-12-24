// Clientes: busca, filtros por etapa, lista com WhatsApp, exportar CSV.
import { icon } from '../lib/icons.js';
import { esc, norm, ETAPAS, toqueTexto, fmtRelativo, fmtTelefone, csvCelula, ETAPA_NOME, fmtData, diaChave } from '../lib/util.js';
import { linkPara } from '../lib/mensagens.js';
import { avatar, skeletons, vazio, toast } from '../lib/ui.js';
import { abrirCliente, ligarWhatsApp } from '../lib/formularios.js';
import { filaHoje } from './hoje.js';

const ATIVAS = new Set(['novo', 'qualificado', 'visita', 'proposta']);
export const tipoMensagem = (c) => (!c.autorizou ? 'autorizacao' : ATIVAS.has(c.etapa) ? 'followup' : c.etapa === 'vendido' ? 'posvenda' : 'reativacao');

export function cardCliente(c, corretor) {
  const tipo = tipoMensagem(c);
  const href = linkPara(c, tipo === 'autorizacao' ? 'followup' : tipo, { corretor });
  const extra = ATIVAS.has(c.etapa) ? toqueTexto(c.tentativas, { curto: true }) : c.ultimo_contato ? `Contato ${fmtRelativo(c.ultimo_contato)}` : '';
  return `<div class="card card-cliente" data-cliente="${esc(c.id)}">
    ${avatar(c.nome)}
    <div class="grow">
      <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
      <div class="cliente-meta"><span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_NOME[c.etapa] || c.etapa)}</span>${!c.autorizou && c.etapa !== 'nao_contatar' ? '<span class="chip chip-alerta">Sem autorização</span>' : ''}${extra ? `<span>${esc(extra)}</span>` : ''}${c.regiao ? `<span>${esc(c.regiao)}</span>` : ''}</div>
    </div>
    ${href ? `<a class="btn-icon btn-wa" href="${esc(href)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}" ${ATIVAS.has(c.etapa) ? '' : 'data-wa-limite'} aria-label="${tipo === 'autorizacao' ? 'Pedir autorização' : 'Enviar no WhatsApp'} para ${esc(c.nome)}">${icon('whatsapp')}</a>`
    : `<a class="btn-icon" href="#/clientes/${esc(c.id)}" aria-label="Abrir ficha de ${esc(c.nome)}">${icon('chevron-right', { size: 18 })}</a>`}
  </div>`;
}

function exportarCSV(lista) {
  const cab = ['Nome', 'WhatsApp', 'Etapa', 'Autorizou', 'Autorizado em', 'Como autorizou', 'Região', 'Faixa de valor', 'Quartos', 'FGTS', 'Origem', 'Toques', 'Último contato', 'Observações'];
  const linhas = lista.map((c) => [c.nome, fmtTelefone(c.telefone), ETAPA_NOME[c.etapa], c.autorizou ? 'sim' : 'não', c.consentimento_em ? fmtData(c.consentimento_em) : '', c.consentimento_origem, c.regiao, c.faixa_valor, c.quartos, c.fgts ? 'sim' : '', c.origem, c.tentativas, c.ultimo_contato ? fmtData(c.ultimo_contato, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '', c.observacoes].map(csvCelula).join(';'));
  const blob = new Blob(['﻿' + [cab.join(';'), ...linhas].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `clientes-${diaChave()}.csv`;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  toast(`${lista.length} cliente${lista.length === 1 ? ' exportado' : 's exportados'}`, 'sucesso');
}

export async function render(root, ctx) {
  // filtro vem da URL: só valores conhecidos (o valor vai para atributos do HTML)
  const FILTROS_OK = new Set(['todos', 'hoje', 'sem_autorizacao', ...ETAPAS.map((e) => e.id)]);
  let filtro = ctx.query.f === 'hoje' ? 'hoje' : FILTROS_OK.has(ctx.query.etapa) ? ctx.query.etapa : 'todos';
  let busca = ctx.query.q || '';
  let lista = [];
  let limite = 60;
  ctx.appbar({
    titulo: 'Clientes', sub: '',
    acoes: [{ icone: 'download', label: 'Exportar planilha (CSV)', onClick: () => exportarCSV(lista) }],
  });
  root.innerHTML = `
    <div class="search">${icon('search', { size: 18 })}<input class="input" type="search" placeholder="Buscar nome, telefone ou região" aria-label="Buscar cliente" data-busca value="${esc(busca)}"></div>
    <div class="grid-2 clientes-atalhos">
      <a class="btn btn-soft" href="#/captura">${icon('user-plus', { size: 18 })}Colar conversa</a>
      <a class="btn btn-soft" href="#/lote">${icon('send', { size: 18 })}Em lote</a>
    </div>
    <div class="tabs" role="tablist" aria-label="Filtrar por etapa" data-filtros></div>
    <div data-lista>${skeletons(6)}</div>
    <button type="button" class="fab" data-novo>${icon('user-plus', { size: 22 })}<span>Novo cliente</span></button>`;
  if (ctx.query.busca) root.querySelector('[data-busca]').focus();

  let clientes = await ctx.api.listarClientes();
  if (!ctx.vivo()) return;

  const desenhar = () => {
    const hoje = new Set(filaHoje(clientes).map((c) => c.id));
    const conta = { todos: clientes.length, hoje: hoje.size, sem_autorizacao: clientes.filter((c) => !c.autorizou && c.etapa !== 'nao_contatar').length };
    for (const e of ETAPAS) conta[e.id] = clientes.filter((c) => c.etapa === e.id).length;
    const filtros = [['todos', 'Todos'], ['hoje', 'Chamar hoje'], ...ETAPAS.map((e) => [e.id, e.plural]), ['sem_autorizacao', 'Sem autorização']]
      .filter(([k]) => k === 'todos' || k === filtro || conta[k]);
    root.querySelector('[data-filtros]').innerHTML = filtros.map(([k, n]) => `<button type="button" class="tabs-item" role="tab" aria-selected="${k === filtro}" data-f="${esc(k)}" ${ETAPAS.some((e) => e.id === k) ? `data-etapa="${esc(k)}"` : ''}>${esc(n)} <span class="badge">${conta[k] ?? 0}</span></button>`).join('');
    const q = norm(busca), qd = busca.replace(/\D/g, '');
    lista = clientes.filter((c) => {
      if (filtro === 'hoje' && !hoje.has(c.id)) return false;
      if (filtro === 'sem_autorizacao' && (c.autorizou || c.etapa === 'nao_contatar')) return false;
      if (ETAPA_NOME[filtro] && c.etapa !== filtro) return false;
      if (q && !norm(`${c.nome} ${c.regiao || ''} ${c.origem || ''}`).includes(q) && !(qd.length >= 3 && String(c.telefone || '').includes(qd))) return false;
      return true;
    });
    ctx.appbar({ titulo: 'Clientes', sub: `${clientes.length} no total`, acoes: [{ icone: 'download', label: 'Exportar planilha (CSV)', onClick: () => exportarCSV(lista) }] });
    const el = root.querySelector('[data-lista]');
    if (!clientes.length) {
      el.innerHTML = vazio({ icone: 'clientes', titulo: 'Nenhum cliente ainda', texto: 'Cadastre um cliente ou importe sua planilha.', acao: `<div class="btn-group"><button type="button" class="btn btn-primary" data-novo>${icon('user-plus', { size: 18 })}Novo cliente</button><a class="btn" href="#/reativacao?importar=1">${icon('upload', { size: 18 })}Importar</a></div>` });
      return;
    }
    if (!lista.length) {
      el.innerHTML = vazio({ icone: 'search', titulo: 'Ninguém encontrado', texto: busca ? `Nada para "${busca}".` : 'Nenhum cliente neste filtro.', acao: `<button type="button" class="btn" data-limpar>Limpar filtros</button>` });
      return;
    }
    el.innerHTML = `<div class="card-grid">${lista.slice(0, limite).map((c) => cardCliente(c, ctx.corretor)).join('')}</div>${lista.length > limite ? `<button type="button" class="btn btn-ghost btn-block" data-mais>Mostrar mais (${lista.length - limite})</button>` : ''}`;
  };
  desenhar();

  root.querySelector('[data-busca]').addEventListener('input', (e) => { busca = e.target.value; limite = 60; desenhar(); });
  ligarWhatsApp(root, ctx, {
    aoRegistrar: async (id) => {
      try { const c = await ctx.api.obterCliente(id); const i = clientes.findIndex((x) => x.id === id); if (i >= 0) clientes[i] = c; } catch { /* */ }
      if (ctx.vivo()) desenhar();
    },
  });
  root.addEventListener('click', (e) => {
    const t = e.target;
    const f = t.closest('[data-f]');
    if (f) {
      filtro = f.dataset.f; limite = 60;
      history.replaceState(null, '', filtro === 'todos' ? '#/clientes' : filtro === 'hoje' ? '#/clientes?f=hoje' : `#/clientes?etapa=${filtro}`);
      desenhar();
      return;
    }
    if (t.closest('[data-mais]')) { limite += 60; desenhar(); return; }
    if (t.closest('[data-limpar]')) { filtro = 'todos'; busca = ''; root.querySelector('[data-busca]').value = ''; desenhar(); return; }
    if (t.closest('[data-novo]')) abrirCliente(ctx, { aoSalvar: (c) => { location.hash = `#/clientes/${c.id}`; } });
  });
}
