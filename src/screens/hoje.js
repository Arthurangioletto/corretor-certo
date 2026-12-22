// Hoje: resumo do dia, visitas de hoje e quem chamar agora (um toque abre o WhatsApp).
import { icon } from '../lib/icons.js';
import { esc, diaChave, diasEntre, fmtData, fmtHora, fmtDataLonga, saudacao, primeiroNome, toqueTexto, STATUS_VISITA } from '../lib/util.js';
import { mensagemPara, linkPara, filtrarFila } from '../lib/mensagens.js';
import { avatar, skeletons, vazio, erro, toast } from '../lib/ui.js';
import { ligarWhatsApp, abrirVisita, abrirPosVisita } from '../lib/formularios.js';

const ATIVAS = new Set(['novo', 'qualificado', 'visita', 'proposta']);

/** Quem chamar hoje: novos do robô primeiro, depois follow-ups vencidos (mais antigos antes). */
export function filaHoje(clientes, agora = new Date()) {
  const fimHoje = new Date(`${diaChave(agora)}T23:59:59-03:00`).getTime();
  return filtrarFila(clientes)
    .filter((c) => ATIVAS.has(c.etapa) && c.proximo_followup && new Date(c.proximo_followup).getTime() <= fimHoje)
    .sort((a, b) => {
      const ra = a.resumo_robo && !a.tentativas ? 0 : 1, rb = b.resumo_robo && !b.tentativas ? 0 : 1;
      return ra - rb || String(a.proximo_followup).localeCompare(String(b.proximo_followup));
    });
}

export function cardVisita(v, { cliente, lancamento, corretor, acoes = true, modo = 'hoje' } = {}) {
  const st = STATUS_VISITA[v.status] || STATUS_VISITA.marcada;
  const nome = cliente?.nome || 'Cliente';
  const aberta = ['marcada', 'confirmada'].includes(v.status);
  const vespera = diasEntre(new Date(), v.quando) === 1 && v.status === 'marcada';
  const wa = cliente && aberta ? linkPara(cliente, vespera ? 'vespera' : 'lembrete', { corretor, lancamento, visita: v }) : null;
  const rotuloWa = !cliente?.autorizou ? 'Pedir autorização' : vespera ? 'Confirmar' : 'Lembrete';
  const rota = v.local ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.local + ', São Paulo')}` : null;
  const sub = [lancamento?.nome, cliente?.quartos ? `${Number(cliente.quartos) || ''} dorm${cliente.quartos > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
  return `<article class="card card-visita${aberta ? '' : ' is-fechada'}" data-visita="${esc(v.id)}">
    <div class="visita-quando"><time class="visita-hora" datetime="${esc(v.quando)}">${fmtHora(v.quando)}</time><span class="visita-dia">${esc(v._dia || 'Hoje')}</span></div>
    <div class="visita-info">
      <div class="row-between"><a class="visita-nome ellipsis" href="#/clientes/${esc(v.cliente_id)}">${esc(nome)}</a><span class="chip ${st.chip}">${esc(st.nome)}</span></div>
      ${sub ? `<div class="card-sub ellipsis">${esc(sub)}</div>` : ''}
      ${v.local ? `<div class="visita-local">${icon('map-pin', { size: 14 })}<span class="ellipsis">${esc(v.local)}</span></div>` : ''}
    </div>
    ${acoes && aberta ? `<div class="card-foot visita-acoes">
      ${wa ? `<a class="btn btn-wa btn-sm" href="${esc(wa)}" target="_blank" rel="noopener" data-wa-cliente="${esc(v.cliente_id)}" data-wa-tipo="${cliente.autorizou ? 'visita' : 'autorizacao'}">${icon('whatsapp', { size: 18 })}${rotuloWa}</a>` : ''}
      ${rota ? `<a class="btn btn-sm" href="${esc(rota)}" target="_blank" rel="noopener">${icon('map-pin', { size: 18 })}Rota</a>` : ''}
      ${modo === 'hoje' ? `<div class="visita-status">
        <button type="button" class="btn btn-ghost btn-sm" data-status="realizada">${icon('check', { size: 18 })}Realizada</button>
        <button type="button" class="btn btn-ghost btn-sm btn-ghost-perigo" data-status="faltou">${icon('x', { size: 18 })}Faltou</button>
      </div>` : `<button type="button" class="btn-icon btn-outline" data-opcoes aria-label="Mais opções da visita">${icon('more')}</button>`}
    </div>` : ''}
    ${acoes && !aberta && modo !== 'hoje' ? `<div class="card-foot visita-acoes"><button type="button" class="btn btn-ghost btn-sm" data-opcoes>${icon('edit', { size: 16 })}Mudar status</button></div>` : ''}
  </article>`;
}

function cardChamar(c, corretor) {
  const tipo = c.autorizou ? 'followup' : 'autorizacao';
  const msg = mensagemPara(c, 'followup', { corretor });
  const href = linkPara(c, 'followup', { corretor });
  const robo = c.resumo_robo && !c.tentativas;
  const meta = [
    `<span class="chip" data-etapa="${esc(c.etapa)}">${esc({ novo: 'Novo', qualificado: 'Qualificado', visita: 'Visita', proposta: 'Proposta' }[c.etapa])}</span>`,
    robo ? `<span class="chip chip-info">${icon('bot', { size: 14 })}Robô</span>` : '',
    !c.autorizou ? '<span class="chip chip-alerta">Pedir autorização</span>' : robo ? '' : `<span>${esc(toqueTexto(c.tentativas, { curto: true }))}</span>`,
    c.regiao ? `<span>${esc(c.regiao)}</span>` : '',
  ].join('');
  return `<div class="card card-cliente card-chamar" data-cliente="${esc(c.id)}">
    ${avatar(c.nome)}
    <div class="grow">
      <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
      <div class="cliente-meta">${meta}</div>
      <p class="cliente-msg">${esc(msg)}</p>
    </div>
    ${href ? `<a class="btn-icon btn-wa" href="${esc(href)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}" aria-label="Enviar no WhatsApp para ${esc(c.nome)}">${icon('whatsapp')}</a>` : ''}
  </div>`;
}

export async function render(root, ctx) {
  const agora = new Date();
  ctx.appbar({
    titulo: 'Hoje', sub: fmtDataLonga(agora),
    acoes: [
      { icone: 'search', label: 'Buscar cliente', onClick: () => { location.hash = '#/clientes?busca=1'; } },
      { icone: 'bell', label: 'Avisos', sino: true, dot: ctx.avisosNaoLidos() > 0, onClick: () => ctx.abrirAvisos() },
    ],
  });
  const nome = primeiroNome(ctx.corretor?.nome);
  root.innerHTML = `
    <section class="hero" aria-label="Resumo do dia">
      <div><p class="hero-greet">${saudacao(agora)}${nome ? `, ${esc(nome)}` : ''}</p><p class="hero-sub">Carregando seu dia…</p></div>
      <div class="hero-stats">${'<span class="stat"><span class="stat-num">–</span><span class="stat-label">&nbsp;</span></span>'.repeat(3)}</div>
    </section>
    <a class="card atalho atalho-destaque" href="#/lote">
      <span class="atalho-icone">${icon('send')}</span>
      <span class="grow"><strong class="atalho-titulo">Mensagem em lote</strong><span class="card-sub">Escreva uma vez e mande para vários clientes, com um toque cada</span></span>
      ${icon('chevron-right', { size: 18 })}
    </a>
    <section class="section" data-sec-atrasadas hidden aria-labelledby="h-atrasadas">
      <div class="section-head"><h2 class="section-title" id="h-atrasadas">Visitas sem resultado</h2></div>
      <p class="text-sm muted">Estas visitas já passaram. Marque se aconteceu ou se o cliente faltou.</p>
      <div class="card-grid" data-atrasadas></div>
    </section>
    <section class="section" aria-labelledby="h-visitas">
      <div class="section-head"><h2 class="section-title" id="h-visitas">Visitas de hoje</h2><a class="section-link" href="#/agenda">Ver agenda</a></div>
      <div class="card-grid" data-visitas>${skeletons(2, 'visita')}</div>
    </section>
    <section class="section" aria-labelledby="h-chamar">
      <div class="section-head"><h2 class="section-title" id="h-chamar">Chamar hoje</h2><a class="section-link" href="#/clientes">Ver todos</a></div>
      <div class="card-grid" data-chamar>${skeletons(3)}</div>
    </section>
    <div data-aviso></div>
    <div data-atalho></div>`;

  let clientes, visitas, atrasadas = [], lancs;
  try {
    const ini = new Date(`${diaChave(agora)}T00:00:00-03:00`), fim = new Date(`${diaChave(agora)}T23:59:59-03:00`);
    [clientes, visitas, lancs] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarVisitas({ de: new Date(ini.getTime() - 14 * 864e5), ate: fim }), ctx.api.listarLancamentos()]);
  } catch (e) {
    if (!ctx.vivo()) return;
    throw e;
  }
  if (!ctx.vivo()) return;
  // Visitas de 14 dias para trás que ninguém marcou como realizada/faltou ficam em destaque.
  {
    const ini = new Date(`${diaChave(agora)}T00:00:00-03:00`).getTime();
    const todas = visitas;
    visitas = todas.filter((v) => new Date(v.quando).getTime() >= ini);
    atrasadas = todas.filter((v) => new Date(v.quando).getTime() < ini && ['marcada', 'confirmada'].includes(v.status))
      .sort((a, b) => String(b.quando).localeCompare(String(a.quando)))
      .map((v) => ({ ...v, _dia: fmtData(v.quando) }));
  }
  const porId = Object.fromEntries(clientes.map((c) => [c.id, c]));
  const lancPorId = Object.fromEntries(lancs.map((l) => [l.id, l]));

  const desenhar = () => {
    const fila = filaHoje(clientes, agora);
    const abertas = visitas.filter((v) => ['marcada', 'confirmada'].includes(v.status));
    const leads = clientes.filter((c) => c.etapa === 'novo' || (c.etapa === 'qualificado' && c.resumo_robo && !c.tentativas)).length;
    const semAut = filtrarFila(clientes).filter((c) => !c.autorizou && !['vendido'].includes(c.etapa));
    const frios = filtrarFila(clientes).filter((c) => ['frio', 'perdido'].includes(c.etapa)).length;

    const partes = [];
    partes.push(abertas.length ? `${abertas.length} visita${abertas.length > 1 ? 's' : ''}` : 'nenhuma visita');
    partes.push(fila.length ? `${fila.length} retorno${fila.length > 1 ? 's' : ''}` : 'nenhum retorno');
    root.querySelector('.hero').innerHTML = `
      <div><p class="hero-greet">${saudacao(agora)}${nome ? `, ${esc(nome)}` : ''}</p>
      <p class="hero-sub">${esc(partes.join(' e '))} para hoje.${fila.length + abertas.length ? ' Bora vender!' : ''}</p></div>
      <div class="hero-stats">
        <a class="stat" href="#/agenda"><span class="stat-num">${abertas.length}</span><span class="stat-label">Visitas hoje</span></a>
        <a class="stat" href="#/clientes?f=hoje"><span class="stat-num">${fila.length}</span><span class="stat-label">Retornos</span></a>
        <a class="stat" href="#/funil"><span class="stat-num${leads ? ' is-accent' : ''}">${leads}</span><span class="stat-label">Leads novos</span></a>
      </div>`;

    root.querySelector('[data-aviso]').innerHTML = semAut.length ? `
      <div class="notice notice-alerta">${icon('shield-check')}
        <div class="notice-body">
          <p class="notice-title">${semAut.length} cliente${semAut.length > 1 ? 's' : ''} sem autorização</p>
          <p class="notice-text">Peça permissão antes de mandar ofertas. Protege você e segue a LGPD.</p>
          <div class="notice-actions"><a class="btn btn-sm" href="#/reativacao?seg=sem_autorizacao">Pedir autorização</a></div>
        </div>
      </div>` : '';

    root.querySelector('[data-sec-atrasadas]').hidden = !atrasadas.length;
    root.querySelector('[data-atrasadas]').innerHTML = atrasadas.map((v) => cardVisita(v, { cliente: porId[v.cliente_id], lancamento: lancPorId[v.lancamento_id], corretor: ctx.corretor })).join('');

    const vEl = root.querySelector('[data-visitas]');
    vEl.innerHTML = visitas.length
      ? visitas.map((v) => cardVisita(v, { cliente: porId[v.cliente_id], lancamento: lancPorId[v.lancamento_id], corretor: ctx.corretor })).join('')
      : `<div class="card card-vazio-mini">${icon('calendar', { size: 20 })}<span class="grow">Nenhuma visita hoje.</span><button type="button" class="btn btn-soft btn-sm" data-agendar>${icon('calendar-plus', { size: 18 })}Agendar</button></div>`;

    const cEl = root.querySelector('[data-chamar]');
    cEl.innerHTML = fila.length
      ? fila.map((c) => cardChamar(c, ctx.corretor)).join('')
      : vazio({ icone: 'check-circle', titulo: 'Tudo em dia', texto: 'Ninguém para chamar agora. Que tal reativar clientes antigos?', acao: `<a class="btn btn-primary" href="#/reativacao">${icon('reativacao', { size: 18 })}Abrir reativação</a>` });

    root.querySelector('[data-atalho]').innerHTML = frios ? `
      <a class="card atalho" href="#/reativacao">
        <span class="atalho-icone">${icon('reativacao')}</span>
        <span class="grow"><strong class="atalho-titulo">Reativação</strong><span class="card-sub">${frios} cliente${frios > 1 ? 's' : ''} frio${frios > 1 ? 's' : ''} ou perdido${frios > 1 ? 's' : ''} para chamar de novo</span></span>
        ${icon('chevron-right', { size: 18 })}
      </a>` : '';
  };
  desenhar();

  ligarWhatsApp(root, ctx, {
    aoRegistrar: async (id) => {
      try { const c = await ctx.api.obterCliente(id); const i = clientes.findIndex((x) => x.id === id); if (i >= 0) clientes[i] = c; } catch { /* */ }
      if (ctx.vivo()) desenhar();
    },
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-agendar]')) { abrirVisita(ctx, { aoSalvar: () => ctx.rerender() }); return; }
    const b = e.target.closest('[data-status]');
    if (!b) return;
    const card = b.closest('[data-visita]');
    const id = card.dataset.visita;
    const v = visitas.find((x) => x.id === id) || atrasadas.find((x) => x.id === id);
    if (!v) return;
    const antes = v.status;
    const eraAtrasada = atrasadas.includes(v);
    try {
      await ctx.api.mudarStatusVisita(id, b.dataset.status);
      v.status = b.dataset.status;
      if (eraAtrasada) atrasadas = atrasadas.filter((x) => x.id !== id);
      ctx.api.registrarEvento(v.cliente_id, 'visita', b.dataset.status === 'realizada' ? 'Visita realizada' : 'Cliente faltou à visita').catch(() => {});
      desenhar();
      ctx.indicadores();
      toast(b.dataset.status === 'realizada' ? 'Visita realizada' : 'Marcado: faltou', 'sucesso', {
        desfazer: async () => { await ctx.api.mudarStatusVisita(id, antes); v.status = antes; if (eraAtrasada) atrasadas = [v, ...atrasadas]; if (ctx.vivo()) desenhar(); },
      });
      abrirPosVisita(ctx, {
        cliente: porId[v.cliente_id], status: b.dataset.status,
        aoMudar: async () => {
          try { const c = await ctx.api.obterCliente(v.cliente_id); porId[v.cliente_id] = c; const i = clientes.findIndex((x) => x.id === c.id); if (i >= 0) clientes[i] = c; } catch { /* */ }
          if (ctx.vivo()) ctx.rerender();
        },
      });
    } catch (err) { erro(err); }
  });
}

