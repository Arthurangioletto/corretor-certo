// Ficha do cliente (#/clientes/:id): ações, robô, cadência, dados, LGPD, histórico.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, fmtData, fmtRelativo, fmtHora, fmtMoeda, parseValor, phone, CADENCIA, ETAPA_NOME, PROXIMA_ETAPA, STATUS_VISITA } from '../lib/util.js';
import { linkPara } from '../lib/mensagens.js';
import { avatar, erro, toast, confirmar, skeletons } from '../lib/ui.js';
import { abrirCliente, abrirVisita, abrirEtapas, abrirAutorizacao, ligarWhatsApp, mudarEtapaComDesfazer } from '../lib/formularios.js';
import { tipoMensagem } from './clientes.js';

const ICONE_EVENTO = { robo: 'bot', whatsapp: 'whatsapp', visita: 'calendar', etapa: 'funil', consentimento: 'shield-check', nota: 'file-text' };
const TITULO_EVENTO = { robo: 'Robô', whatsapp: 'WhatsApp', visita: 'Visita', etapa: 'Etapa', consentimento: 'Consentimento (LGPD)', nota: 'Anotação' };

function cadenciaHtml(t) {
  const n = Math.min(Number(t) || 0, CADENCIA.length);
  return `<div class="cadencia" role="img" aria-label="${n >= CADENCIA.length ? 'Cadência concluída' : `Toque ${n + 1} de ${CADENCIA.length}`}">${CADENCIA.map((_, i) => `<span ${i < n ? 'data-feito' : i === n ? 'data-hoje' : ''}></span>`).join('')}</div>`;
}

export async function render(root, ctx) {
  const id = ctx.params.id;
  ctx.appbar({ titulo: 'Cliente', voltar: '#/clientes' });
  root.innerHTML = `<div class="ficha-head"><span class="skeleton skeleton-avatar" style="width:64px;height:64px"></span><div class="grow"><div class="skeleton skeleton-text skeleton-title"></div><div class="skeleton skeleton-text" style="width:40%"></div></div></div>${skeletons(3)}`;

  let c, eventos, visitas, lancs;
  try {
    [c, eventos, visitas, lancs] = await Promise.all([
      ctx.api.obterCliente(id),
      ctx.api.listarEventos(id).catch(() => []),
      ctx.api.listarVisitas({}).then((vs) => vs.filter((v) => v.cliente_id === id)).catch(() => []),
      ctx.api.listarLancamentos().catch(() => []),
    ]);
  } catch (e) {
    if (!ctx.vivo()) return;
    root.innerHTML = `<div class="empty"><span class="empty-art">${icon('user', { size: 34 })}</span><p class="empty-title">Cliente não encontrado</p><p class="empty-text">Ele pode ter sido excluído.</p><a class="btn btn-primary" href="#/clientes">Ver clientes</a></div>`;
    return;
  }
  if (!ctx.vivo()) return;
  const lanc = lancs.find((l) => l.id === c.lancamento_id);

  const recarregar = async () => {
    try {
      [c, eventos] = await Promise.all([ctx.api.obterCliente(id), ctx.api.listarEventos(id).catch(() => eventos)]);
      visitas = (await ctx.api.listarVisitas({})).filter((v) => v.cliente_id === id);
    } catch (e) { erro(e); }
    if (ctx.vivo()) desenhar();
  };

  const desenhar = () => {
    ctx.appbar({
      titulo: 'Cliente', sub: c.origem ? `Origem: ${c.origem}` : '', voltar: '#/clientes',
      acoes: [{ icone: 'edit', label: 'Editar cliente', onClick: () => abrirCliente(ctx, { cliente: c, aoSalvar: recarregar }) }],
    });
    const nao = c.etapa === 'nao_contatar';
    const tipo = tipoMensagem(c);
    const wa = linkPara(c, tipo === 'autorizacao' ? 'followup' : tipo, { corretor: ctx.corretor });
    const prox = PROXIMA_ETAPA[c.etapa];
    const tel = phone(c.telefone);
    const temRobo = c.resumo_robo || c.kapso_conversa_id;
    const teto = parseValor(c.faixa_valor);

    const timeline = [
      ...eventos.map((e) => ({ quando: e.criado_em, tipo: e.tipo, titulo: TITULO_EVENTO[e.tipo] || 'Anotação', texto: e.detalhe })),
      ...visitas.map((v) => ({ quando: v.quando, tipo: 'visita', titulo: `Visita ${STATUS_VISITA[v.status]?.nome.toLowerCase() || ''}`, texto: `${fmtData(v.quando, { weekday: 'short', day: '2-digit', month: '2-digit' })} às ${fmtHora(v.quando)}${v.local ? ` · ${v.local}` : ''}` })),
    ].sort((a, b) => String(b.quando).localeCompare(String(a.quando)));

    root.innerHTML = `
      <div class="ficha-head">
        ${avatar(c.nome, 'avatar-lg')}
        <div class="grow">
          <h2 class="ficha-nome">${esc(c.nome)}</h2>
          <div class="cliente-meta"><span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_NOME[c.etapa])}</span><span class="num">${esc(fmtTelefone(c.telefone))}</span></div>
        </div>
      </div>

      <div class="ficha-acoes">
        ${wa ? `<a class="btn btn-wa btn-lg" href="${esc(wa)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}">${icon('whatsapp')}${tipo === 'autorizacao' ? 'Pedir autorização' : 'Enviar no WhatsApp'}</a>` : ''}
        ${tel && !nao ? `<a class="btn" href="tel:+${tel}">${icon('phone', { size: 18 })}Ligar</a>` : ''}
        ${!nao ? `<button type="button" class="btn" data-agendar>${icon('calendar-plus', { size: 18 })}Agendar</button>` : ''}
        ${prox && !nao ? `<button type="button" class="btn" data-avancar="${prox}" aria-label="Avançar para ${esc(ETAPA_NOME[prox])}">${icon('chevron-right', { size: 18 })}Ir p/ ${esc(ETAPA_NOME[prox])}</button>` : ''}
        <button type="button" class="btn" data-etapas>${icon('funil', { size: 18 })}Etapa</button>
      </div>

      ${temRobo ? `
      <div class="robo-resumo">
        <div class="robo-head">
          <span class="robo-icon">${icon('bot', { size: 18 })}</span>
          <p class="robo-titulo">Resumo do robô${c.resumo_robo_em ? `<small>Atualizado ${esc(fmtRelativo(c.resumo_robo_em))}</small>` : ''}</p>
          <span class="robo-status" data-ativo="${!c.robo_pausado}">${c.robo_pausado ? 'Pausado' : 'Ativo'}</span>
        </div>
        <p class="robo-texto">${esc(c.resumo_robo || 'O robô está conversando com este cliente.')}</p>
        <div class="robo-fatos">
          ${teto ? `<span class="chip">Até ${esc(fmtMoeda(teto, { compacto: true }))}</span>` : ''}
          ${c.quartos ? `<span class="chip">${esc(c.quartos)} dorm${c.quartos > 1 ? 's' : ''}</span>` : ''}
          ${c.fgts ? '<span class="chip">FGTS</span>' : ''}
          ${c.regiao ? `<span class="chip">${esc(c.regiao)}</span>` : ''}
        </div>
        <div class="robo-acoes">${c.robo_pausado
          ? `<button type="button" class="btn" data-robo="devolver">${icon('play', { size: 18 })}Devolver ao robô</button>`
          : `<button type="button" class="btn btn-primary" data-robo="assumir">${icon('hand', { size: 18 })}Assumir conversa</button>`}</div>
      </div>` : ''}

      <div class="ficha-grid">
        ${['novo', 'qualificado', 'visita', 'proposta'].includes(c.etapa) ? `
        <section class="card stack-sm" aria-labelledby="h-cad">
          <div class="row-between"><h3 class="card-title" id="h-cad">Cadência</h3><span class="text-sm muted">${(c.tentativas || 0) >= CADENCIA.length ? 'Concluída' : `Toque ${(c.tentativas || 0) + 1} de ${CADENCIA.length}`}</span></div>
          ${cadenciaHtml(c.tentativas)}
          <p class="text-sm muted">${c.proximo_followup ? (new Date(c.proximo_followup) <= new Date() ? '<strong class="txt-acento">Chamar hoje.</strong>' : `Próximo contato ${esc(fmtRelativo(c.proximo_followup))}.`) : 'Sem próximo contato marcado.'}${c.ultimo_contato ? ` Último ${esc(fmtRelativo(c.ultimo_contato))}.` : ''}</p>
        </section>` : ''}

        <section class="card" aria-labelledby="h-lgpd">
          <div class="card-head"><h3 class="card-title" id="h-lgpd">Autorização (LGPD)</h3>
            ${nao ? '<span class="chip chip-perigo">Não contatar</span>' : c.autorizou ? `<span class="chip chip-sucesso">${icon('check', { size: 14 })}Autorizou</span>` : '<span class="chip chip-alerta">Pendente</span>'}</div>
          ${nao ? '<p class="text-sm">Pediu para não receber mensagens. Fica fora de todas as filas e sem botão de WhatsApp.</p>'
            : c.autorizou ? `<p class="text-sm">Autorizou receber mensagens${c.consentimento_em ? ` em <strong>${esc(fmtData(c.consentimento_em, { day: '2-digit', month: '2-digit', year: 'numeric' }))}</strong>` : ''}${c.consentimento_origem ? ` · ${esc(c.consentimento_origem)}` : ''}.</p>${c.consentimento_texto ? `<p class="text-sm muted">${esc(c.consentimento_texto)}</p>` : ''}`
            : '<p class="text-sm">Ainda não autorizou. Só dá para mandar o pedido de permissão, sem oferta.</p>'}
          <div class="card-foot wrap">
            ${!c.autorizou ? `<button type="button" class="btn btn-sm" data-autorizar>${icon('shield-check', { size: 16 })}Registrar autorização</button>` : ''}
            ${!nao ? `<button type="button" class="btn btn-sm btn-ghost btn-ghost-perigo" data-nao>${icon('ban', { size: 16 })}Não contatar mais</button>` : ''}
          </div>
        </section>
      </div>

      <section class="card" aria-labelledby="h-dados">
        <h3 class="card-title" id="h-dados" style="margin-bottom:var(--sp-3)">Dados</h3>
        <dl class="kv">
          <div><dt>Objetivo</dt><dd>${esc(c.objetivo || '—')}</dd></div>
          <div><dt>Região</dt><dd>${esc(c.regiao || '—')}</dd></div>
          <div><dt>Até quanto</dt><dd>${esc(teto ? fmtMoeda(teto, { compacto: true }) : c.faixa_valor || '—')}</dd></div>
          <div><dt>Quartos</dt><dd>${esc(c.quartos || '—')}</dd></div>
          <div><dt>FGTS</dt><dd>${c.fgts ? 'Sim' : 'Não'}</dd></div>
          <div><dt>Origem</dt><dd>${esc(c.origem || '—')}</dd></div>
          <div><dt>Lançamento</dt><dd>${esc(lanc?.nome || '—')}</dd></div>
          <div><dt>Cadastro</dt><dd>${esc(fmtData(c.criado_em, { day: '2-digit', month: '2-digit', year: 'numeric' }))}</dd></div>
          ${c.observacoes ? `<div class="kv-full"><dt>Observações</dt><dd class="pre">${esc(c.observacoes)}</dd></div>` : ''}
        </dl>
      </section>

      <section class="section" aria-labelledby="h-hist">
        <div class="section-head"><h2 class="section-title" id="h-hist">Histórico</h2></div>
        ${timeline.length ? `<ol class="timeline card">${timeline.slice(0, 60).map((t) => `
          <li class="timeline-item" data-tipo="${esc(['robo', 'whatsapp', 'visita', 'etapa'].includes(t.tipo) ? t.tipo : '')}">
            <span class="timeline-dot">${icon(ICONE_EVENTO[t.tipo] || 'file-text')}</span>
            <div class="timeline-body"><p class="timeline-title">${esc(t.titulo)}</p>${t.texto ? `<p class="timeline-text">${esc(t.texto)}</p>` : ''}<p class="timeline-time"><time datetime="${esc(t.quando)}">${esc(fmtRelativo(t.quando))}</time></p></div>
          </li>`).join('')}</ol>` : '<p class="text-sm muted">Nada registrado ainda.</p>'}
      </section>

      <section class="zona-perigo">
        <button type="button" class="btn btn-danger" data-excluir>${icon('trash', { size: 18 })}Excluir cliente</button>
        <p class="text-xs muted">Use quando o titular pedir para apagar os dados (LGPD). Apaga também visitas e histórico.</p>
      </section>`;
  };
  desenhar();

  ligarWhatsApp(root, ctx, { aoRegistrar: () => recarregar() });
  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-agendar]')) return abrirVisita(ctx, { clienteId: c.id, aoSalvar: recarregar });
    if (t.closest('[data-etapas]')) return abrirEtapas(ctx, c, recarregar);
    const av = t.closest('[data-avancar]');
    if (av) return mudarEtapaComDesfazer(ctx, c, av.dataset.avancar, recarregar);
    if (t.closest('[data-autorizar]')) {
      return abrirAutorizacao(ctx, c, async () => {
        if (c.etapa === 'nao_contatar') await ctx.api.mudarEtapa(c.id, 'frio', 'Frio').catch(() => {});
        recarregar();
      });
    }
    if (t.closest('[data-nao]')) {
      if (!(await confirmar(`${c.nome} sai de todas as filas e não terá mais botão de WhatsApp.`, { titulo: 'Não contatar mais?', ok: 'Não contatar' }))) return;
      try { await ctx.api.naoContatar(c.id); toast('Cliente marcado como não contatar', 'sucesso'); recarregar(); } catch (err) { erro(err); }
      return;
    }
    const rb = t.closest('[data-robo]');
    if (rb) {
      const pausar = rb.dataset.robo === 'assumir';
      rb.disabled = true;
      try {
        await ctx.api.pausarRobo(c.id, pausar);
        toast(pausar ? 'Robô pausado. A conversa é sua.' : 'Conversa devolvida ao robô', 'sucesso');
        await recarregar();
      } catch (err) { erro(err); rb.disabled = false; }
      return;
    }
    if (t.closest('[data-excluir]')) {
      if (!(await confirmar(`Apagar ${c.nome}, as visitas e o histórico? Não dá para desfazer. Use quando o titular pedir a exclusão dos dados.`, { titulo: 'Excluir a pedido do titular?', ok: 'Excluir', perigo: true }))) return;
      try { await ctx.api.excluirCliente(c.id); toast('Cliente excluído', 'sucesso'); location.hash = '#/clientes'; } catch (err) { erro(err); }
    }
  });
}
