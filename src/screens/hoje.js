// Hoje: resumo do dia, visitas de hoje e quem chamar agora (um toque abre o WhatsApp).
import { icon } from '../lib/icons.js';
import { esc, fmtMoeda, diaChave, diasEntre, fmtData, fmtHora, fmtDataLonga, saudacao, primeiroNome, STATUS_VISITA } from '../lib/util.js';
import { mensagemPara, linkPara, filtrarFila } from '../lib/mensagens.js';
import { avatar, skeletons, vazio, erro, toast, abrirSheet, confirmar } from '../lib/ui.js';
import { abrirCliente, ligarWhatsApp, abrirVisita, abrirPosVisita, mudarEtapaComDesfazer } from '../lib/formularios.js';
import { esperaLead } from '../lib/leads.js';
import { resumoMes, ymDe, aReceber } from '../lib/negocio.js';
import { juntarPedidos } from '../lib/limite.js';
import { planoDoDia, pedidosValidos } from '../lib/plano.js';

const ATIVAS = new Set(['novo', 'qualificado', 'visita', 'proposta']);
const ETAPA_CURTA = { novo: 'Novo', qualificado: 'Qualificado', visita: 'Visita', proposta: 'Proposta' };

/** Por que este cliente está na lista de hoje: uma frase curta e objetiva. */
export function motivoHoje(c, agora = new Date()) {
  if (c.resumo_robo && !c.tentativas) return 'O robô já conversou. Responda primeiro.';
  if (!c.autorizou) return 'Falta a autorização do cliente.';
  if (c.proximo_followup) {
    const atraso = diasEntre(c.proximo_followup, agora);
    if (atraso >= 2) return `Retorno atrasado há ${atraso} dias.`;
    if (atraso === 1) return 'Retorno era para ontem.';
  }
  if (c.etapa === 'proposta') return 'Proposta em aberto. Não deixe esfriar.';
  if (c.etapa === 'visita') return 'Está na etapa de visita. Veja o próximo passo.';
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
  const passou = aberta && new Date(v.quando).getTime() < Date.now() - 36e5; // já era: o que falta é dizer se aconteceu
  const wa = cliente && aberta && !passou ? linkPara(cliente, vespera ? 'vespera' : 'lembrete', { corretor, lancamento, visita: v }) : null;
  const rotuloWa = !cliente?.autorizou ? 'Pedir autorização' : vespera ? 'Confirmar' : 'Lembrete';
  const rota = v.local && !passou ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.local + ', São Paulo')}` : null;
  const sub = [lancamento?.nome, cliente?.quartos ? `${Number(cliente.quartos) || ''} dorm${cliente.quartos > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
  const passouDaHora = new Date(v.quando) <= new Date(); // antes da hora não há resultado para marcar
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
      ${modo === 'hoje' && passouDaHora ? `<div class="visita-status">
        <button type="button" class="btn ${passou ? 'btn-primary' : 'btn-ghost'} btn-sm" data-status="realizada">${icon('check', { size: 18 })}Realizada</button>
        <button type="button" class="btn btn-ghost btn-sm btn-ghost-perigo" data-status="faltou">${icon('x', { size: 18 })}Faltou</button>
      </div>` : passou ? `<button type="button" class="btn btn-primary btn-sm" data-opcoes>${icon('check', { size: 18 })}Dizer se aconteceu</button>`
      : `<button type="button" class="btn-icon btn-outline" data-opcoes aria-label="Mais opções da visita">${icon('more')}</button>`}
    </div>` : ''}
    ${acoes && !aberta && modo !== 'hoje' ? `<div class="card-foot visita-acoes"><button type="button" class="btn btn-ghost btn-sm" data-opcoes>${icon('edit', { size: 16 })}Mudar status</button></div>` : ''}
  </article>`;
}

function cardChamar(c, corretor, destaque = false) {
  const tipo = c.autorizou ? 'followup' : 'autorizacao';
  const href = linkPara(c, 'followup', { corretor });
  const e = esperaLead(c);
  const etapa = `<span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_CURTA[c.etapa])}</span>`;
  const espera = e ? `<span class="chip chip-espera${e.urgente ? ' is-urgente' : ''}">${icon('clock', { size: 14 })}${esc(e.texto)}</span>` : '';
  const adiar = `<button type="button" class="btn btn-sm${destaque ? '' : ' btn-ghost chamar-adiar'}" data-adiar>${icon('clock', { size: 16 })}Adiar</button>`;
  const rotulo = !c.autorizou ? 'Pedir autorização' : c.tentativas ? 'Chamar' : 'Responder';
  const wa = href ? `<a class="${destaque ? 'btn' : 'btn-icon'} btn-wa" href="${esc(href)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}" aria-label="${rotulo} no WhatsApp: ${esc(c.nome)}">${icon('whatsapp')}${destaque ? rotulo : ''}</a>` : '';
  return `<div class="card card-cliente card-chamar${destaque ? ' card-primeiro' : ''}" data-cliente="${esc(c.id)}">
    ${avatar(c.nome)}
    <div class="grow">
      <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
      ${destaque ? `<div class="cliente-meta">${etapa}${espera}</div>` : ''}
      <p class="chamar-motivo">${esc(motivoHoje(c))}</p>
      ${destaque ? `<p class="cliente-msg">${esc(mensagemPara(c, 'followup', { corretor }))}</p>` : `<div class="chamar-pe">${espera || etapa}${adiar}</div>`}
    </div>
    ${destaque ? `<div class="primeiro-acoes">${wa}${adiar}</div>` : wa}
  </div>`;
}

/** Ninguém com retorno marcado, mas há carteira parada: poucos pedidos de permissão por dia. */
function cardPlano(p, corretor) {
  const barra = `<div class="plano-passos" role="img" aria-label="${p.feitos} de ${p.meta} pedidos feitos hoje">${Array.from({ length: p.meta }, (_, i) => `<span${i < p.feitos ? ' class="is-feito"' : ''}></span>`).join('')}</div>`;
  if (!p.proximo) return `<div class="card stack-sm plano">${barra}<p class="card-title">Pedidos de hoje feitos</p><p class="text-sm muted">${p.faltam ? `Amanhã tem mais ${Math.min(5, p.faltam)}.` : 'Você já pediu a todos.'} Quando alguém responder, anote aqui na tela Hoje.</p></div>`;
  const c = p.proximo;
  const href = linkPara(c, 'autorizacao', { corretor });
  return `<div class="card stack-sm plano" data-cliente="${esc(c.id)}">
    ${barra}
    <p class="card-title">${p.feitos ? `Próximo pedido (${p.feitos + 1} de ${p.meta})` : `Peça permissão a ${p.meta} ${p.meta === 1 ? 'cliente' : 'clientes'} hoje`}</p>
    <p class="text-sm muted">Você tem ${p.faltam} ${p.faltam === 1 ? 'cliente parado' : 'clientes parados'}. Poucos por dia trazem resposta e protegem seu número.</p>
    <div class="row">${avatar(c.nome)}<div class="grow"><a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a><p class="text-sm muted">${esc([c.regiao, c.faixa_valor].filter(Boolean).join(' · ') || c.origem || 'Sem detalhes')}</p></div></div>
    <p class="cliente-msg">${esc(mensagemPara(c, 'autorizacao', { corretor }))}</p>
    ${href ? `<a class="btn btn-wa btn-lg btn-block" href="${esc(href)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="autorizacao">${icon('whatsapp')}Pedir permissão</a>` : ''}
    <button type="button" class="btn btn-ghost btn-block" data-nao-quer="${esc(c.id)}">Este não quer contato</button>
  </div>`;
}

function cardEsperando(c, em, agora) {
  const d = diasEntre(em, agora);
  return `<div class="card stack-sm" data-cliente="${esc(c.id)}">
    <div><a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a><p class="text-sm muted">Pedido ${d <= 0 ? 'hoje' : d === 1 ? 'ontem' : `há ${d} dias`}</p></div>
    <div class="grid-2"><button type="button" class="btn btn-soft" data-disse-sim="${esc(c.id)}">${icon('check', { size: 18 })}Disse sim</button><button type="button" class="btn" data-nao-quer="${esc(c.id)}">Não quer</button></div>
  </div>`;
}

export async function render(root, ctx) {
  let verEsperando = false;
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
      <div><p class="hero-greet">${saudacao(agora)}${nome ? `, ${esc(nome)}` : ''}</p></div>
      <div class="hero-stats">${'<span class="stat"><span class="stat-num">–</span><span class="stat-label">&nbsp;</span></span>'.repeat(3)}</div>
    </section>
    <div data-dados></div>
    <section class="section" data-sec-primeiro aria-labelledby="h-primeiro">
      <h2 class="section-title" id="h-primeiro">Comece por aqui</h2>
      <div data-primeiro>${skeletons(1)}</div>
    </section>
    <section class="section" data-sec-esperando aria-labelledby="h-esperando" hidden>
      <h2 class="section-title" id="h-esperando">Eles responderam?</h2>
      <p class="text-sm muted">Você pediu permissão a estes clientes. Anote a resposta para o app saber o que fazer.</p>
      <div class="stack-sm" data-esperando></div>
    </section>
    <nav class="atalhos" aria-label="Atalhos">${[['captura', 'user-plus', 'Colar conversa'], ['lote', 'send', 'Mensagem em lote'], ['simulador', 'home', 'Simulador MCMV'], ['painel', 'chart', 'Meu mês']]
      .map(([r, i, t]) => `<a class="atalho-mini" href="#/${r}">${icon(i, { size: 22 })}<span>${t}</span></a>`).join('')}</nav>
    <section class="section" data-sec-atrasadas hidden aria-labelledby="h-atrasadas">
      <div class="section-head"><h2 class="section-title" id="h-atrasadas">Visitas sem resultado</h2></div>
      <p class="text-sm muted">Estas visitas já passaram. Marque se aconteceu ou se o cliente faltou.</p>
      <div class="card-grid" data-atrasadas></div>
    </section>
    <section class="section" data-sec-visitas aria-labelledby="h-visitas">
      <div class="section-head"><h2 class="section-title" id="h-visitas">Visitas de hoje</h2><a class="section-link" href="#/agenda">Ver agenda</a></div>
      <div class="card-grid" data-visitas>${skeletons(2, 'visita')}</div>
    </section>
    <section class="section" data-sec-chamar aria-labelledby="h-chamar">
      <div class="section-head"><h2 class="section-title" id="h-chamar">Depois, chame estes</h2><a class="section-link" href="#/clientes?f=hoje">Ver todos</a></div>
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

  let clientes, visitas, atrasadas = [], lancs, pedidos = [], comVisita = new Set();
  try {
    const ini = new Date(`${diaChave(agora)}T00:00:00-03:00`), fim = new Date(`${diaChave(agora)}T23:59:59-03:00`);
    [clientes, visitas, lancs, pedidos] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarVisitas({ de: new Date(ini.getTime() - 14 * 864e5), ate: new Date(fim.getTime() + 90 * 864e5) }), ctx.api.listarLancamentos({ todos: true }), ctx.api.pedidosAutorizacao().catch(() => [])]);
  } catch (e) {
    if (!ctx.vivo()) return;
    throw e;
  }
  if (!ctx.vivo()) return;
  // Visitas de 14 dias para trás que ninguém marcou como realizada/faltou ficam em destaque.
  {
    const ini = new Date(`${diaChave(agora)}T00:00:00-03:00`).getTime();
    const todas = visitas;
    const fimHoje = ini + 864e5;
    comVisita = new Set(todas.filter((v) => new Date(v.quando).getTime() >= fimHoje && ['marcada', 'confirmada'].includes(v.status)).map((v) => v.cliente_id));
    visitas = todas.filter((v) => new Date(v.quando).getTime() >= ini && new Date(v.quando).getTime() < fimHoje);
    atrasadas = todas.filter((v) => new Date(v.quando).getTime() < ini && ['marcada', 'confirmada'].includes(v.status))
      .sort((a, b) => String(b.quando).localeCompare(String(a.quando)))
      .map((v) => ({ ...v, _dia: fmtData(v.quando) }));
  }
  const porId = Object.fromEntries(clientes.map((c) => [c.id, c]));
  const lancPorId = Object.fromEntries(lancs.map((l) => [l.id, l]));

  let semSenha = false;
  ctx.api.precisaSenha().then((sim) => { if (sim && ctx.vivo()) { semSenha = true; desenhar(); } }).catch(() => {});
  const desenhar = () => {
    for (const c of clientes) porId[c.id] = c; // autorizou ou pediu para parar agora: o cartão da visita muda junto
    const fila = filaHoje(clientes, agora);
    const abertas = visitas.filter((v) => ['marcada', 'confirmada'].includes(v.status));
    const leads = clientes.filter((c) => c.etapa === 'novo' || (c.etapa === 'qualificado' && c.resumo_robo && !c.tentativas)).length;
    juntarPedidos(pedidosValidos(clientes, pedidos)); // pedido feito em outro celular também conta na trava de 7 dias
    const semAut = filtrarFila(clientes).filter((c) => !c.autorizou && !['vendido'].includes(c.etapa));
    const frios = filtrarFila(clientes).filter((c) => ['frio', 'perdido'].includes(c.etapa)).length;

    root.querySelector('.hero').innerHTML = `
      <div><p class="hero-greet">${saudacao(agora)}${nome ? `, ${esc(nome)}` : ''}</p></div>
      <div class="hero-stats">
        <a class="stat" href="#/agenda"><span class="stat-num">${abertas.length}</span><span class="stat-label">Visitas hoje</span></a>
        <a class="stat" href="#/clientes?f=hoje"><span class="stat-num">${fila.length}</span><span class="stat-label">Retornos</span></a>
        <a class="stat" href="#/funil"><span class="stat-num${leads ? ' is-accent' : ''}">${leads}</span><span class="stat-label">Clientes novos</span></a>
      </div>`;

    root.querySelector('[data-dados]').innerHTML = (semSenha ? `<a class="card atalho" href="#/conta"><span class="atalho-icone">${icon('shield-check')}</span><span class="grow"><strong class="atalho-titulo">Crie sua senha</strong><span class="card-sub">Assim você entra sem esperar e-mail. Leva um minuto, em Conta.</span></span>${icon('chevron-right', { size: 18 })}</a>` : '') + (ctx.corretor && !ctx.corretor.creci && !ctx.api.emDemo() ? `
      <a class="card atalho" href="#/conta"><span class="atalho-icone">${icon('user')}</span><span class="grow"><strong class="atalho-titulo">Confira seu nome e CRECI</strong><span class="card-sub">Suas mensagens saem como "${esc(nome || 'seu corretor')}". Ajuste antes do primeiro envio.</span></span>${icon('chevron-right', { size: 18 })}</a>` : '');

    const plano = planoDoDia(clientes, pedidos, agora);
    const nEsp = plano.esperando.length;
    root.querySelector('[data-sec-esperando]').hidden = !nEsp;
    root.querySelector('[data-esperando]').innerHTML = (verEsperando ? plano.esperando : plano.esperando.slice(0, 5)).map(({ c, em }) => cardEsperando(c, em, agora)).join('')
      + (nEsp > 5 ? `<button type="button" class="btn btn-soft btn-block" data-ver-esperando>${verEsperando ? 'Mostrar menos' : `Ver mais ${nEsp - 5}`}</button>` : '');

    // o plano do dia já faz este convite: não repete
    root.querySelector('[data-aviso]').innerHTML = semAut.length && (fila.length || !plano.meta) && !nEsp ? `
      <div class="notice notice-alerta">${icon('shield-check')}
        <div class="notice-body">
          <p class="notice-title">${semAut.length} cliente${semAut.length > 1 ? 's' : ''} sem autorização</p>
          <p class="notice-text">Peça permissão antes de mandar ofertas. Protege você e segue a LGPD.</p>
          <div class="notice-actions"><a class="btn btn-sm" href="#/reativacao?seg=sem_autorizacao">Pedir autorização</a></div>
        </div>
      </div>` : '';

    root.querySelector('[data-sec-atrasadas]').hidden = !atrasadas.length;
    root.querySelector('[data-atrasadas]').innerHTML = atrasadas.slice(0, 5).map((v) => cardVisita(v, { cliente: porId[v.cliente_id], lancamento: lancPorId[v.lancamento_id], corretor: ctx.corretor })).join('') + (atrasadas.length > 5 ? `<a class="btn btn-soft btn-block" href="#/agenda?ver=passadas">Ver as outras ${atrasadas.length - 5} na Agenda</a>` : '');

    const vEl = root.querySelector('[data-visitas]');
    vEl.innerHTML = visitas.length
      ? visitas.map((v) => cardVisita(v, { cliente: porId[v.cliente_id], lancamento: lancPorId[v.lancamento_id], corretor: ctx.corretor })).join('')
      : `<div class="card card-vazio-mini">${icon('calendar', { size: 20 })}<span class="grow">Nenhuma visita hoje.</span><button type="button" class="btn btn-soft btn-sm" data-agendar>${icon('calendar-plus', { size: 18 })}Agendar</button></div>`;

    const [primeiro, ...resto] = fila;
    const LIMITE_FILA = 5;
    const visiveis = verTodos ? resto : resto.slice(0, LIMITE_FILA);
    root.querySelector('[data-primeiro]').innerHTML = primeiro ? cardChamar(primeiro, ctx.corretor, true)
      : !clientes.length ? vazio({ icone: 'user-plus', titulo: 'Cadastre seu primeiro cliente', texto: 'Cole uma conversa do WhatsApp e o app preenche o cadastro. Depois é só seguir a lista do dia.', acao: `<a class="btn btn-primary" href="#/captura">${icon('user-plus', { size: 18 })}Colar uma conversa</a><a class="btn btn-ghost" href="#/reativacao?importar=1">${icon('upload', { size: 18 })}Importar planilha</a><button type="button" class="btn btn-ghost" data-novo-cliente>${icon('edit', { size: 18 })}Digitar na mão</button>` })
      : plano.meta ? cardPlano(plano, ctx.corretor)
      : vazio({ icone: 'check-circle', titulo: 'Dia limpo', texto: 'Ninguém para chamar agora. Bom momento para chamar clientes antigos ou colar uma conversa nova.', acao: `<a class="btn btn-primary" href="#/reativacao">${icon('reativacao', { size: 18 })}Chamar clientes antigos</a>` });
    root.querySelector('[data-sec-chamar]').hidden = !resto.length;
    root.querySelector('[data-chamar]').innerHTML = visiveis.map((c) => cardChamar(c, ctx.corretor)).join('')
      + (resto.length > LIMITE_FILA ? `<button type="button" class="btn btn-soft btn-block" data-ver-todos>${verTodos ? 'Mostrar menos' : `Ver mais ${resto.length - LIMITE_FILA}`}</button>` : '');
    // visita entre 1h atrás e 2h à frente passa na frente de tudo
    const secV = root.querySelector('[data-sec-visitas]');
    const jaja = abertas.some((v) => { const t = new Date(v.quando) - Date.now(); return t > -36e5 && t < 72e5; });
    if (jaja) root.querySelector('[data-sec-primeiro]').before(secV); else root.querySelector('[data-sec-atrasadas]').after(secV);

    const na = precisaAtencao(clientes, agora, new Set([...fila.map((c) => c.id), ...comVisita])); // visita marcada já é próximo passo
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
    const rec = aReceber(clientes, lancs, agora);
    const dinheiro = mes.fechado + mes.previsto;
    root.querySelector('[data-mes]').innerHTML = !dinheiro && !rec.total ? '' : `
      <a class="card atalho" href="#/painel">
        <span class="atalho-icone">${icon('chart')}</span>
        <span class="grow"><strong class="atalho-titulo">Meu mês</strong><span class="card-sub">${rec.atrasadas ? `<strong class="txt-acento">${rec.atrasadas} ${rec.atrasadas === 1 ? 'comissão atrasada' : 'comissões atrasadas'}</strong>. Veja quanto falta receber.` : rec.total ? `${esc(fmtMoeda(rec.total))} de comissão a receber` : `${esc(fmtMoeda(dinheiro))} de comissão entre fechado e previsto`}</span></span>
        ${icon('chevron-right', { size: 18 })}
      </a>`;

    root.querySelector('[data-atalho]').innerHTML = frios ? `
      <a class="card atalho" href="#/reativacao">
        <span class="atalho-icone">${icon('reativacao')}</span>
        <span class="grow"><strong class="atalho-titulo">Clientes antigos</strong><span class="card-sub">${frios} cliente${frios > 1 ? 's' : ''} frio${frios > 1 ? 's' : ''} ou perdido${frios > 1 ? 's' : ''} para chamar de novo</span></span>
        ${icon('chevron-right', { size: 18 })}
      </a>` : '';
  };
  desenhar();

  // Adiar: empurra o próximo retorno (amanhã 9h, 3 dias ou 1 semana) com desfazer.
  function adiar(id) {
    const c = clientes.find((x) => x.id === id);
    if (!c) return;
    const opcoes = [['Amanhã de manhã', 1], ['Em 3 dias', 3], ['Em 1 semana', 7]];
    const corpo = `<div class="etapas-lista">${opcoes.map(([t, d]) => `<button type="button" class="etapa-opcao" data-dias="${d}">${icon('clock', { size: 18 })}<span class="grow">${t}</span></button>`).join('')}</div>
      <div class="field"><label class="field-label" for="adiar-data">Ou escolha o dia</label>
        <div class="row"><input id="adiar-data" type="date" class="input grow" max="2099-12-31" min="${diaChave(new Date(Date.now() + 864e5))}"><button type="button" class="btn btn-primary" data-data-ok>Adiar</button></div></div>`;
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
    aoRegistrar: async (id, tipo) => {
      if (tipo === 'autorizacao') pedidos.push({ cliente_id: id, criado_em: new Date(Date.now() - 1000).toISOString() });
      if (tipo === 'desfeito') pedidos = pedidos.filter((p) => p.cliente_id !== id);
      try { const c = await ctx.api.obterCliente(id); const i = clientes.findIndex((x) => x.id === id); if (i >= 0) clientes[i] = c; } catch { /* */ }
      if (ctx.vivo()) desenhar();
    },
  });
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ver-esperando]')) { verEsperando = !verEsperando; desenhar(); return; }
    if (e.target.closest('[data-ver-todos]')) { verTodos = !verTodos; desenhar(); return; }
    if (e.target.closest('[data-novo-cliente]')) { abrirCliente(ctx, { aoSalvar: () => ctx.rerender() }); return; }
    if (e.target.closest('[data-agendar]')) { abrirVisita(ctx, { aoSalvar: () => ctx.rerender() }); return; }
    const sim = e.target.closest('[data-disse-sim]');
    if (sim) {
      const c = clientes.find((x) => x.id === sim.dataset.disseSim);
      if (!c || !(await confirmar(`${c.nome} respondeu que aceita receber suas mensagens? Isso fica registrado com a data de hoje.`, { titulo: 'Registrar a autorização', ok: 'Sim, autorizou' }))) return;
      try {
        await ctx.api.registrarAutorizacao(c.id, { origem: 'Respondeu ao pedido no WhatsApp' });
        const i = clientes.findIndex((x) => x.id === c.id);
        clientes[i] = await ctx.api.obterCliente(c.id);
        if (ctx.vivo()) { desenhar(); ctx.indicadores?.(); }
        toast(`${primeiroNome(c.nome) || 'Cliente'} autorizou. Já pode conversar.`, 'sucesso');
      } catch (err) { erro(err); }
      return;
    }
    const nq = e.target.closest('[data-nao-quer]');
    if (nq) {
      const c = clientes.find((x) => x.id === nq.dataset.naoQuer);
      if (c) mudarEtapaComDesfazer(ctx, c, 'nao_contatar', async () => { try { const i = clientes.findIndex((x) => x.id === c.id); clientes[i] = await ctx.api.obterCliente(c.id); } catch { /* */ } if (ctx.vivo()) desenhar(); });
      return;
    }
    const ad = e.target.closest('[data-adiar]');
    if (ad) { adiar(ad.closest('[data-cliente]')?.dataset.cliente); return; }
    const b = e.target.closest('[data-status]');
    if (!b) return;
    if (b.disabled) return;
    b.disabled = true;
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
      const voltarVisita = async () => { await ctx.api.mudarStatusVisita(id, antes); v.status = antes; if (eraAtrasada) atrasadas = [v, ...atrasadas]; if (ctx.vivo()) desenhar(); };
      toast(b.dataset.status === 'realizada' ? 'Visita realizada' : 'Marcado: faltou', 'sucesso', {
        desfazer: voltarVisita,
      });
      abrirPosVisita(ctx, {
        cliente: porId[v.cliente_id], status: b.dataset.status, desfazer: voltarVisita,
        aoMudar: async () => {
          try { const c = await ctx.api.obterCliente(v.cliente_id); porId[v.cliente_id] = c; const i = clientes.findIndex((x) => x.id === c.id); if (i >= 0) clientes[i] = c; } catch { /* */ }
          if (ctx.vivo()) ctx.rerender();
        },
      });
    } catch (err) { b.disabled = false; erro(err); }
  });
}

