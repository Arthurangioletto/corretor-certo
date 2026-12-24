// Hoje: resumo do dia, visitas de hoje e quem chamar agora (um toque abre o WhatsApp).
import { icon } from '../lib/icons.js';
import { esc, fmtMoeda, diaChave, diasEntre, fmtData, fmtHora, fmtDataLonga, saudacao, primeiroNome, toqueTexto, STATUS_VISITA } from '../lib/util.js';
import { mensagemPara, linkPara, filtrarFila } from '../lib/mensagens.js';
import { avatar, skeletons, vazio, erro, toast, abrirSheet } from '../lib/ui.js';
import { ligarWhatsApp, abrirVisita, abrirPosVisita } from '../lib/formularios.js';
import { esperaLead } from '../lib/leads.js';
import { resumoMes, ymDe } from '../lib/negocio.js';

const ATIVAS = new Set(['novo', 'qualificado', 'visita', 'proposta']);
const ETAPA_CURTA = { novo: 'Novo', qualificado: 'Qualificado', visita: 'Visita', proposta: 'Proposta' };

/** Por que este cliente está na lista de hoje: uma frase curta e objetiva. */
export function motivoHoje(c, agora = new Date()) {
  if (c.resumo_robo && !c.tentativas) return 'O robô já conversou. Responda primeiro.';
  if (!c.autorizou) return 'Falta a autorização dele para mandar mensagens.';
  if (c.proximo_followup) {
    const atraso = diasEntre(c.proximo_followup, agora);
    if (atraso >= 2) return `Retorno atrasado há ${atraso} dias.`;
    if (atraso === 1) return 'Retorno era para ontem.';
  }
  if (c.etapa === 'proposta') return 'Proposta em aberto. Não deixe esfriar.';
  if (c.etapa === 'visita') return 'Visitou ou vai visitar. Pergunte como foi.';
  if (c.ultimo_contato) {
    const d = diasEntre(c.ultimo_contato, agora);
    if (d >= 1) return d === 1 ? 'Último contato foi ontem.' : `Último contato há ${d} dias.`;
  }
  return 'Retorno marcado para hoje.';
}

/** Clientes ativos que estão esfriando e não aparecem em "Chamar hoje": sem próximo passo ou sem contato há 7 dias. */
export function precisaAtencao(clientes, agora = new Date(), jaNaFila = new Set()) {
  return filtrarFila(clientes)
    .filter((c) => ATIVAS.has(c.etapa) && !jaNaFila.has(c.id))
    .map((c) => {
      const ref = c.ultimo_contato || c.criado_em;
      const parado = ref ? diasEntre(ref, agora) : 0;
      if (!c.proximo_followup) {
        // acabou de pedir autorização ou de conversar: está esperando resposta, não esfriando
        if (c.ultimo_contato && parado < 3) return null;
        const motivo = !c.autorizou && c.ultimo_contato ? `Pediu autorização há ${parado} dias e não respondeu.` : 'Sem próximo passo marcado.';
        return { c, motivo, peso: 2 + parado };
      }
      if (parado >= 7) return { c, motivo: `Sem contato há ${parado} dias.`, peso: parado };
      return null;
    })
    .filter(Boolean)
    .sort((a, b) => b.peso - a.peso);
}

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
    `<span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_CURTA[c.etapa])}</span>`,
    robo ? `<span class="chip chip-info">${icon('bot', { size: 14 })}Robô</span>` : '',
    (() => { const e = esperaLead(c); return e ? `<span class="chip chip-espera${e.urgente ? ' is-urgente' : ''}">${icon('clock', { size: 14 })}${esc(e.texto)}</span>` : ''; })(),
    !c.autorizou ? '<span class="chip chip-alerta">Pedir autorização</span>' : robo ? '' : `<span>${esc(toqueTexto(c.tentativas, { curto: true }))}</span>`,
    c.regiao ? `<span>${esc(c.regiao)}</span>` : '',
  ].join('');
  return `<div class="card card-cliente card-chamar" data-cliente="${esc(c.id)}">
    ${avatar(c.nome)}
    <div class="grow">
      <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
      <div class="cliente-meta">${meta}</div>
      <p class="chamar-motivo">${icon('clock', { size: 14 })}${esc(motivoHoje(c))}</p>
      <p class="cliente-msg">${esc(msg)}</p>
      <button type="button" class="btn btn-ghost btn-sm chamar-adiar" data-adiar>${icon('clock', { size: 16 })}Adiar</button>
    </div>
    ${href ? `<a class="btn-icon btn-wa" href="${esc(href)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}" aria-label="Enviar no WhatsApp para ${esc(c.nome)}">${icon('whatsapp')}</a>` : ''}
  </div>`;
}

export async function render(root, ctx) {
  let verTodos = false; // fila de retornos: 5 primeiros ou todos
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
    <a class="card atalho atalho-destaque" href="#/captura">
      <span class="atalho-icone">${icon('user-plus')}</span>
      <span class="grow"><strong class="atalho-titulo">Colar conversa</strong><span class="card-sub">Cole o WhatsApp do cliente e o app cria o cadastro sozinho</span></span>
      ${icon('chevron-right', { size: 18 })}
    </a>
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
    <section class="section" data-sec-atencao hidden aria-labelledby="h-atencao">
      <div class="section-head"><h2 class="section-title" id="h-atencao">Esfriando</h2></div>
      <p class="text-sm muted">Clientes ativos sem próximo passo ou sem contato há uma semana.</p>
      <div class="card-grid" data-atencao></div>
    </section>
    <div data-aviso></div>
    <div data-mes></div>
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
    const LIMITE_FILA = 5;
    const visiveis = verTodos ? fila : fila.slice(0, LIMITE_FILA);
    cEl.innerHTML = fila.length
      ? visiveis.map((c) => cardChamar(c, ctx.corretor)).join('') + (fila.length > LIMITE_FILA ? `<button type="button" class="btn btn-soft btn-block" data-ver-todos>${verTodos ? 'Mostrar menos' : `Ver mais ${fila.length - LIMITE_FILA}`}</button>` : '')
      : !clientes.length ? vazio({ icone: 'user-plus', titulo: 'Vamos começar', texto: 'Cole uma conversa do WhatsApp e o app cria o primeiro cliente sozinho. Depois é só seguir a lista do dia.', acao: `<a class="btn btn-primary" href="#/captura">${icon('user-plus', { size: 18 })}Colar uma conversa</a><a class="btn btn-ghost" href="#/clientes">${icon('upload', { size: 18 })}Importar planilha</a>` })
      : vazio({ icone: 'check-circle', titulo: 'Dia limpo', texto: 'Ninguém para chamar agora. Bom momento para reativar clientes antigos ou colar uma conversa nova.', acao: `<a class="btn btn-primary" href="#/reativacao">${icon('reativacao', { size: 18 })}Abrir reativação</a>` });

    const na = precisaAtencao(clientes, agora, new Set(fila.map((c) => c.id)));
    root.querySelector('[data-sec-atencao]').hidden = !na.length;
    root.querySelector('[data-atencao]').innerHTML = na.slice(0, 6).map(({ c, motivo }) => `
      <a class="card card-cliente" href="#/clientes/${esc(c.id)}">
        ${avatar(c.nome)}
        <div class="grow"><span class="cliente-nome">${esc(c.nome)}</span>
          <div class="cliente-meta"><span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_CURTA[c.etapa])}</span></div>
          <p class="chamar-motivo">${icon('alerta', { size: 14 })}${esc(motivo)}</p></div>
        ${icon('chevron-right', { size: 18 })}
      </a>`).join('') + (na.length > 6 ? `<p class="text-sm muted">e mais ${na.length - 6} em <a href="#/funil">Funil</a>.</p>` : '');

    const mes = resumoMes(clientes, lancs, ymDe(agora), agora);
    const dinheiro = mes.fechado + mes.previsto;
    root.querySelector('[data-mes]').innerHTML = `
      <a class="card atalho" href="#/painel">
        <span class="atalho-icone">${icon('chart')}</span>
        <span class="grow"><strong class="atalho-titulo">Meu mês</strong><span class="card-sub">${dinheiro ? `${esc(fmtMoeda(dinheiro))} de comissão entre fechado e previsto` : 'Preencha valor e financiamento dos negócios e veja sua comissão prevista'}</span></span>
        ${icon('chevron-right', { size: 18 })}
      </a>`;

    root.querySelector('[data-atalho]').innerHTML = frios ? `
      <a class="card atalho" href="#/reativacao">
        <span class="atalho-icone">${icon('reativacao')}</span>
        <span class="grow"><strong class="atalho-titulo">Reativação</strong><span class="card-sub">${frios} cliente${frios > 1 ? 's' : ''} frio${frios > 1 ? 's' : ''} ou perdido${frios > 1 ? 's' : ''} para chamar de novo</span></span>
        ${icon('chevron-right', { size: 18 })}
      </a>` : '';
  };
  desenhar();

  // Adiar: empurra o próximo retorno (amanhã 9h, 3 dias ou 1 semana) com desfazer.
  function adiar(id) {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    const opcoes = [['Amanhã de manhã', 1], ['Em 3 dias', 3], ['Em 1 semana', 7]];
    const corpo = `<div class="etapas-lista" role="list">${opcoes.map(([t, d]) => `<button type="button" class="etapa-opcao" data-dias="${d}"><span class="etapa-bola"></span><span class="grow">${t}</span></button>`).join('')}</div>
      <div class="field"><label class="field-label" for="adiar-data">Ou escolha o dia</label>
        <div class="row"><input id="adiar-data" type="date" class="input grow" min="${diaChave(new Date(Date.now() + 864e5))}"><button type="button" class="btn btn-primary" data-data-ok>Adiar</button></div></div>`;
    const { dialog, fechar } = abrirSheet(corpo, { titulo: `Adiar · ${c.nome}` });
    dialog.addEventListener('click', async (e) => {
      const o = e.target.closest('[data-dias]');
      const okData = e.target.closest('[data-data-ok]');
      let dia = null; let rotulo = '';
      if (o) { dia = diaChave(new Date(Date.now() + Number(o.dataset.dias) * 864e5)); rotulo = o.dataset.dias === '1' ? 'amanhã' : `em ${o.dataset.dias} dias`; }
      else if (okData) {
        const v = dialog.querySelector('#adiar-data').value;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v <= diaChave(new Date())) { toast('Escolha um dia depois de hoje', 'alerta'); return; }
        dia = v; rotulo = `em ${v.split('-').reverse().join('/')}`;
      } else return;
      fechar();
      const antes = c.proximo_followup || null;
      const dt = new Date(`${dia}T09:00:00-03:00`);
      try {
        await ctx.api.salvarCliente({ id: c.id, proximo_followup: dt.toISOString() });
        c.proximo_followup = dt.toISOString();
        desenhar(); ctx.indicadores?.();
        toast(`${c.nome.split(' ')[0]} volta ${rotulo}`, 'sucesso', {
          desfazer: async () => { await ctx.api.salvarCliente({ id: c.id, proximo_followup: antes }); c.proximo_followup = antes; if (ctx.vivo()) desenhar(); },
        });
      } catch (err) { erro(err); }
    });
  }

  ligarWhatsApp(root, ctx, {
    aoRegistrar: async (id) => {
      try { const c = await ctx.api.obterCliente(id); const i = clientes.findIndex((x) => x.id === id); if (i >= 0) clientes[i] = c; } catch { /* */ }
      if (ctx.vivo()) desenhar();
    },
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ver-todos]')) { verTodos = !verTodos; desenhar(); return; }
    if (e.target.closest('[data-agendar]')) { abrirVisita(ctx, { aoSalvar: () => ctx.rerender() }); return; }
    const ad = e.target.closest('[data-adiar]');
    if (ad) { adiar(ad.closest('[data-cliente]')?.dataset.cliente); return; }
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

