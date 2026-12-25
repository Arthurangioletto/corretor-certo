// Ficha do cliente (#/clientes/:id): ações, robô, cadência, dados, LGPD, histórico.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, fmtData, fmtRelativo, fmtHora, fmtMoeda, parseValor, phone, waLink, CADENCIA, ETAPA_NOME, PROXIMA_ETAPA, STATUS_VISITA } from '../lib/util.js';
import { linkPara, mensagemFicha } from '../lib/mensagens.js';
import { FIN_ETAPAS, negocioDe, comissaoDe, parsePct, lerReais } from '../lib/negocio.js';
import { avatar, erro, toast, confirmar, skeletons, abrirSheet } from '../lib/ui.js';
import { abrirCliente, abrirVisita, abrirAnotar, abrirEtapas, abrirAutorizacao, ligarWhatsApp, mudarEtapaComDesfazer } from '../lib/formularios.js';
import { tipoMensagem } from './clientes.js';
import { enviadasHoje, limiteDia, somarEnviada } from '../lib/limite.js';
import { docDe, resumoDocumentos, mensagemDocumentos, podeCobrarDocumentos, PERFIS } from '../lib/documentos.js';

const ICONE_EVENTO = { robo: 'bot', whatsapp: 'whatsapp', visita: 'calendar', etapa: 'funil', consentimento: 'shield-check', nota: 'file-text' };
const TITULO_EVENTO = { robo: 'Robô', whatsapp: 'WhatsApp', visita: 'Visita', etapa: 'Etapa', consentimento: 'Consentimento (LGPD)', nota: 'Anotação' };

function cadenciaHtml(t) {
  const n = Math.min(Number(t) || 0, CADENCIA.length);
  return `<div class="cadencia" role="img" aria-label="${n >= CADENCIA.length ? '7 contatos feitos' : `Contato ${n + 1} de ${CADENCIA.length}`}">${CADENCIA.map((_, i) => `<span ${i < n ? 'data-feito' : i === n ? 'data-hoje' : ''}></span>`).join('')}</div>`;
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
      ctx.api.listarVisitas({ clienteId: id }).catch(() => []),
      ctx.api.listarLancamentos({ todos: true }).catch(() => []),
    ]);
  } catch (e) {
    if (!ctx.vivo()) return;
    if (!/não encontrado/i.test(e?.message || '')) throw e; // falha de rede não é cliente excluído
    root.innerHTML = `<div class="empty"><span class="empty-art">${icon('user', { size: 34 })}</span><p class="empty-title">Cliente não encontrado</p><p class="empty-text">Ele pode ter sido excluído.</p><a class="btn btn-primary" href="#/clientes">Ver clientes</a></div>`;
    return;
  }
  if (!ctx.vivo()) return;
  const lanc = lancs.find((l) => l.id === c.lancamento_id);

  const recarregar = async () => {
    try {
      [c, eventos] = await Promise.all([ctx.api.obterCliente(id), ctx.api.listarEventos(id).catch(() => eventos)]);
      visitas = await ctx.api.listarVisitas({ clienteId: id });
    } catch (e) { erro(e); }
    if (ctx.vivo()) desenhar();
  };

  let docsAberto = false;
  const abertas = { negocio: ['proposta', 'vendido'].includes(c.etapa) }; // seções recolhíveis: lembram o que foi aberto
  let verHistorico = false;
  const desenhar = () => {
    ctx.appbar({
      titulo: c.nome || 'Cliente', sub: fmtTelefone(c.telefone), voltar: '#/clientes',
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

    const ativa = ['novo', 'qualificado', 'visita', 'proposta'].includes(c.etapa);
    const pv = visitas.filter((v) => ['marcada', 'confirmada'].includes(v.status) && new Date(v.quando) > Date.now() - 72e5)
      .sort((x, y) => String(x.quando).localeCompare(String(y.quando)))[0];
    const quer = [c.quartos && `${c.quartos} dorm${c.quartos > 1 ? 's' : ''}`, teto && `até ${fmtMoeda(teto, { compacto: true })}`, c.regiao, c.fgts && 'FGTS', lanc?.nome].filter(Boolean).join(' · ');
    const prazo = nao ? 'Não contatar' : ativa && c.proximo_followup
      ? (new Date(c.proximo_followup) <= new Date() ? 'Chamar hoje' : `Próximo contato ${fmtRelativo(c.proximo_followup)}`)
      : 'Sem contato marcado';
    const feitos = c.tentativas || 0;
    const secao = (nome, titulo, corpo, extra = '') => `<details class="card secao" data-secao="${nome}" ${abertas[nome] ? 'open' : ''}><summary><h3 class="card-title">${titulo}</h3>${extra}</summary><div class="stack-sm">${corpo}</div></details>`;

    root.innerHTML = `
      <div class="row-between ficha-etapa">
        <button type="button" class="chip chip-etapa" data-etapa="${esc(c.etapa)}" data-etapas aria-label="Mudar etapa. Atual: ${esc(ETAPA_NOME[c.etapa])}">${esc(ETAPA_NOME[c.etapa])}${icon('chevron-down', { size: 16 })}</button>
        ${prox && !nao ? `<button type="button" class="btn btn-ghost btn-sm" data-avancar="${prox}">Para ${esc(ETAPA_NOME[prox])}${icon('chevron-right', { size: 16 })}</button>` : ''}
      </div>
      <section class="card stack-sm ficha-agora" aria-label="Agora">
        <p class="text-sm"><strong class="txt-acento">${esc(prazo)}</strong>${c.ultimo_contato ? ` · Último ${esc(fmtRelativo(c.ultimo_contato))}` : ''}</p>
        ${quer ? `<p class="ficha-quer">${esc(quer)}</p>` : ''}
        ${pv ? `<p class="ficha-visita">${icon('calendar', { size: 16 })}Visita ${esc(fmtData(pv.quando, { weekday: 'short', day: '2-digit', month: '2-digit' }))} às ${fmtHora(pv.quando)} · ${esc(STATUS_VISITA[pv.status].nome)}<button type="button" class="btn btn-ghost btn-sm" data-remarcar="${esc(pv.id)}">Remarcar</button></p>` : ''}
        ${c.observacoes ? `<p class="text-sm muted ficha-obs">${esc(c.observacoes)}</p>` : ''}
        ${ativa ? `<div class="ficha-toques">${cadenciaHtml(feitos)}<span class="text-xs muted">${feitos >= CADENCIA.length ? '7 contatos feitos' : `Contato ${feitos + 1} de ${CADENCIA.length}`}</span></div>` : ''}
      </section>

      ${nao ? `<div class="notice notice-alerta">${icon('ban')}<div class="notice-body"><p class="notice-title">Não contatar</p><p class="notice-text">Pediu para não receber mensagens. Fica fora de todas as filas e sem botão de WhatsApp.</p></div></div>` : `
      <div class="ficha-acoes">
        ${wa ? `<a class="btn btn-wa" href="${esc(wa)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="${tipo}" ${ativa ? '' : 'data-wa-limite'}>${icon('whatsapp')}${tipo === 'autorizacao' ? 'Pedir autorização' : 'WhatsApp'}</a>` : ''}
        ${tel ? `<a class="btn" href="tel:+${tel}" data-ligar>${icon('phone', { size: 18 })}Ligar</a>` : ''}
        ${c.autorizou && lancs.some((l) => l.ativo !== false) ? `<button type="button" class="btn" data-lancamento>${icon('lancamentos', { size: 18 })}Lançamento</button>` : ''}
        <button type="button" class="btn" data-agendar>${icon('calendar-plus', { size: 18 })}Agendar</button>
        <button type="button" class="btn" data-anotar>${icon('edit', { size: 18 })}Anotar</button>
      </div>
      ${!c.autorizou ? `<div class="notice notice-alerta">${icon('shield-check')}<div class="notice-body"><p class="notice-title">Falta a autorização</p><p class="notice-text">Só dá para mandar o pedido de permissão, sem oferta.</p><div class="notice-actions"><button type="button" class="btn btn-sm" data-autorizar>Já autorizou? Registrar</button></div></div></div>` : ''}`}

      ${temRobo ? `
      <div class="robo-resumo">
        <div class="robo-head">
          <span class="robo-icon">${icon('bot', { size: 18 })}</span>
          <p class="robo-titulo">Resumo do robô${c.resumo_robo_em ? `<small>Atualizado ${esc(fmtRelativo(c.resumo_robo_em))}</small>` : ''}</p>
          ${nao ? '' : `<span class="robo-status" data-ativo="${!c.robo_pausado}">${c.robo_pausado ? 'Pausado' : 'Ativo'}</span>`}
        </div>
        <p class="robo-texto">${esc(c.resumo_robo || 'O robô está conversando com este cliente.')}</p>
        <div class="robo-acoes">${nao ? '' : c.robo_pausado
          ? `<button type="button" class="btn" data-robo="devolver">${icon('play', { size: 18 })}Devolver ao robô</button>`
          : `<button type="button" class="btn btn-primary" data-robo="assumir">${icon('hand', { size: 18 })}Assumir conversa</button>`}</div>
      </div>` : ''}

      ${['qualificado', 'visita', 'proposta', 'vendido'].includes(c.etapa) ? (() => {
        const n = negocioDe(c);
        const com = comissaoDe(c, lanc);
        return secao('negocio', 'Negócio e financiamento', `
          <div class="fin-etapas" role="group" aria-label="Etapa do financiamento">${FIN_ETAPAS.map((e) => `<button type="button" class="chip" data-fin="${e.id}" aria-pressed="${n.fin === e.id}">${esc(e.nome)}</button>`).join('')}</div>
          <dl class="kv">
            <div><dt>Valor do imóvel</dt><dd>${esc(n.valor ? fmtMoeda(n.valor) : '—')}</dd></div>
            <div><dt>Sua comissão</dt><dd>${esc(com ? fmtMoeda(com) : '—')}</dd></div>
            <div><dt>Previsão</dt><dd>${esc(n.previsao ? new Date(`${n.previsao}-15T12:00:00-03:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) : '—')}</dd></div>
          </dl>
          <div class="btn-group"><button type="button" class="btn btn-sm" data-negocio>${icon('edit', { size: 16 })}Editar valores</button><a class="btn btn-sm" href="#/simulador">${icon('home', { size: 16 })}Simular MCMV</a></div>
          <p class="text-xs muted">Anotação sua. A aprovação do crédito depende da análise da Caixa.</p>`, n.valor ? `<span class="chip">${esc(fmtMoeda(n.valor, { compacto: true }))}</span>` : '');
      })() : ''}

      ${nao ? '' : (() => {
        const doc = docDe(c);
        const r = resumoDocumentos(doc, { fgts: !!c.fgts });
        const pct = Math.round((r.recebidos / r.total) * 100);
        const msgDoc = mensagemDocumentos(c, doc, { corretor: ctx.corretor });
        const linkDoc = podeCobrarDocumentos(c, doc) ? waLink(c.telefone, msgDoc) : null;
        return `<details class="card secao docs-acordeao" data-docs ${docsAberto ? 'open' : ''}>
          <summary><h3 class="card-title" id="h-docs">Documentos do financiamento</h3><span class="chip ${r.faltam.length ? '' : 'chip-sucesso'}">${r.recebidos} de ${r.total}</span></summary>
          <div class="stack-sm">
          <div class="docs-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" aria-label="Documentos recebidos"><span style="width:${pct}%"></span></div>
          <div class="stack-sm">
            <div class="field"><label class="field-label" for="doc-perfil">Perfil de renda</label>
              <select id="doc-perfil" class="select" data-doc-perfil>${PERFIS.map((p) => `<option value="${p.id}"${doc.perfil === p.id ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select></div>
            <label class="check docs-casado"><input type="checkbox" data-doc-casado ${doc.casado ? 'checked' : ''}> Compra com cônjuge</label>
          </div>
          <ul class="docs-lista">${r.itens.map((i) => `<li><label class="check"><input type="checkbox" data-doc="${esc(i.id)}" ${r.ok.has(i.id) ? 'checked' : ''}> <span>${esc(i.nome)}</span></label></li>`).join('')}</ul>
          ${linkDoc
            ? `<a class="btn btn-wa" href="${esc(linkDoc)}" target="_blank" rel="noopener" data-wa-cliente="${esc(c.id)}" data-wa-tipo="documentos">${icon('whatsapp', { size: 18 })}Cobrar o que falta no WhatsApp</a>`
            : !r.faltam.length ? '<p class="text-sm">Tudo recebido. A aprovação depende da análise de crédito da Caixa.</p>'
            : '<p class="text-sm muted">Registre a autorização do cliente para cobrar os documentos pelo WhatsApp.</p>'}
          <p class="text-xs muted">Lista de apoio. Cada banco pode pedir mais ou menos: confirme com a Caixa.</p>
          </div>
        </details>`;
      })()}

      <section class="section" aria-labelledby="h-hist">
        <div class="section-head"><h2 class="section-title" id="h-hist">Histórico</h2></div>
        ${timeline.length ? `<ol class="timeline card">${timeline.slice(0, verHistorico ? 60 : 5).map((t) => `
          <li class="timeline-item" data-tipo="${esc(['robo', 'whatsapp', 'visita', 'etapa'].includes(t.tipo) ? t.tipo : '')}">
            <span class="timeline-dot">${icon(ICONE_EVENTO[t.tipo] || 'file-text')}</span>
            <div class="timeline-body"><p class="timeline-title">${esc(t.titulo)}</p>${t.texto ? `<p class="timeline-text">${esc(t.texto)}</p>` : ''}<p class="timeline-time"><time datetime="${esc(t.quando)}">${esc(fmtRelativo(t.quando))}</time></p></div>
          </li>`).join('')}</ol>${timeline.length > 5 ? `<button type="button" class="btn btn-ghost btn-block" data-hist>${verHistorico ? 'Mostrar menos' : `Ver tudo (${Math.min(timeline.length, 60)})`}</button>` : ''}` : '<p class="text-sm muted">Nada registrado ainda.</p>'}
      </section>

      ${secao('dados', 'Dados do cliente', `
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
        </dl>`)}

      ${secao('privacidade', 'Privacidade e exclusão', `
          ${nao ? '' : c.autorizou ? `<p class="text-sm">Autorizou receber mensagens${c.consentimento_em ? ` em <strong>${esc(fmtData(c.consentimento_em, { day: '2-digit', month: '2-digit', year: 'numeric' }))}</strong>` : ''}${c.consentimento_origem ? ` · ${esc(c.consentimento_origem)}` : ''}.</p>${c.consentimento_texto ? `<p class="text-sm muted">${esc(c.consentimento_texto)}</p>` : ''}` : '<p class="text-sm">Ainda não autorizou receber mensagens.</p>'}
          <div class="btn-group">
            ${nao ? `<button type="button" class="btn btn-sm" data-autorizar>${icon('shield-check', { size: 16 })}Registrar nova autorização</button>` : `<button type="button" class="btn btn-sm" data-nao>${icon('ban', { size: 16 })}Não contatar mais</button>`}
            <button type="button" class="btn btn-sm btn-danger" data-excluir>${icon('trash', { size: 16 })}Excluir cliente</button>
          </div>
          <p class="text-xs muted">Exclua quando o cliente pedir para apagar os dados (LGPD). Apaga também visitas e histórico.</p>`, nao ? '<span class="chip chip-perigo">Não contatar</span>' : c.autorizou ? `<span class="chip chip-sucesso">${icon('check', { size: 14 })}Autorizou</span>` : '<span class="chip chip-alerta">Pendente</span>')}`;
  };
  desenhar();

  // Documentos: grava na hora (otimista), em fila (cliques rápidos não se atropelam), e devolve o foco ao item.
  let docSalvo = c.documentos;
  let filaDoc = Promise.resolve();
  let rodada = 0; // uma falha cancela o que já estava na fila: tela e banco voltam a dizer a mesma coisa
  const gravarDoc = (mudanca, foco) => {
    c.documentos = { ...docDe(c), ...mudanca };
    const snap = c.documentos;
    const minha = rodada;
    desenhar();
    if (foco) root.querySelector(foco)?.focus({ preventScroll: true });
    filaDoc = filaDoc
      .then(async () => { if (minha !== rodada) return; await ctx.api.salvarCliente({ id: c.id, documentos: snap }); docSalvo = snap; })
      .catch((err) => { rodada++; c.documentos = docSalvo; erro(err); if (ctx.vivo()) recarregar(); });
  };
  // Negócio (financiamento, valor, comissão, previsão): mesma gravação otimista e em fila.
  let negSalvo = c.negocio;
  const gravarNeg = (mudanca, foco) => {
    c.negocio = { ...negocioDe(c), ...mudanca };
    const snap = c.negocio;
    const minha = rodada;
    desenhar();
    if (foco) root.querySelector(foco)?.focus({ preventScroll: true });
    filaDoc = filaDoc
      .then(async () => { if (minha !== rodada) return; await ctx.api.salvarCliente({ id: c.id, negocio: snap }); negSalvo = snap; })
      .catch((err) => { rodada++; c.negocio = negSalvo; erro(err); if (ctx.vivo()) recarregar(); });
  };
  const editarNegocio = () => {
    const n = negocioDe(c);
    const sugerido = parsePct(lanc?.comissao);
    abrirSheet(`
      <div class="field"><label class="field-label" for="ng-valor">Valor do imóvel</label><input id="ng-valor" name="valor" class="input" inputmode="decimal" autocomplete="off" placeholder="450 mil" value="${n.valor ? esc(String(n.valor)) : ''}"></div>
      <div class="grid-2">
        <div class="field"><label class="field-label" for="ng-pct">Comissão (%)</label><input id="ng-pct" name="comissao_pct" class="input" inputmode="decimal" autocomplete="off" placeholder="${sugerido ? esc(String(sugerido).replace('.', ',')) : '4'}" value="${n.comissao_pct ? esc(String(n.comissao_pct).replace('.', ',')) : ''}"><p class="field-hint">${sugerido ? `Vazio = ${esc(String(sugerido).replace('.', ','))}% do lançamento` : 'Vazio = sem comissão na previsão'}</p></div>
        <div class="field"><label class="field-label" for="ng-split">Parceiro (%)</label><input id="ng-split" name="split_pct" class="input" inputmode="decimal" autocomplete="off" placeholder="0" value="${n.split_pct ? esc(String(n.split_pct)) : ''}"><p class="field-hint">Parte da comissão dividida</p></div>
      </div>
      <div class="field"><label class="field-label" for="ng-prev">Assinatura prevista para</label><input id="ng-prev" name="previsao" type="month" class="input" value="${esc(n.previsao)}"></div>
      ${c.etapa === 'vendido' ? `<div class="field"><label class="field-label" for="ng-rec">Dia de receber a comissão</label><input id="ng-rec" name="receber_em" type="date" class="input" max="2099-12-31" value="${esc(n.receber_em || '')}"><p class="field-hint">O app avisa na tela Hoje se passar do dia.</p></div>` : ''}`, {
      titulo: `Negócio · ${c.nome.split(' ')[0]}`, enviar: 'Salvar',
      onSubmit: async (d) => {
        const valor = String(d.valor || '').trim() ? lerReais(d.valor, { baixoEmMil: true }) : null;
        if (String(d.valor || '').trim() && !valor) { toast('Não entendi o valor. Exemplo: 450 mil', 'alerta'); return false; }
        const pct = String(d.comissao_pct || '').trim() ? parseFloat(String(d.comissao_pct).replace(',', '.')) : null;
        if (pct != null && !(pct > 0 && pct <= 30)) { toast('Comissão entre 0 e 30%', 'alerta'); return false; }
        const split = String(d.split_pct || '').trim() ? parseFloat(String(d.split_pct).replace(',', '.')) : 0;
        if (!(split >= 0 && split < 100)) { toast('Parceiro entre 0 e 99%', 'alerta'); return false; }
        if (d.previsao && !/^\d{4}-(0[1-9]|1[0-2])$/.test(d.previsao)) { toast('Use mês e ano, por exemplo 2026-12', 'alerta'); return false; }
        // espera gravar: se a rede falhar, a janela continua aberta com o que foi digitado
        const novo = { ...negocioDe(c), valor, comissao_pct: pct, split_pct: split || 0, previsao: d.previsao || '', ...(d.receber_em !== undefined ? { receber_em: d.receber_em } : {}) };
        if (pct !== negocioDe(c).comissao_pct) delete novo.pct_auto;
        await ctx.api.salvarCliente({ id: c.id, negocio: novo });
        c.negocio = novo; negSalvo = novo;
        toast('Valores salvos', 'sucesso');
        if (ctx.vivo()) desenhar();
      },
    });
  };
  const escolherLancamento = () => {
    const ordem = lancs.filter((l) => l.ativo !== false).sort((a, b) => (b.id === c.lancamento_id) - (a.id === c.lancamento_id));
    const hojeStr = new Date();
    const itens = ordem.map((l) => {
      const msg = mensagemFicha(c, l, { corretor: ctx.corretor });
      const venc = l.tabela_validade && new Date(`${l.tabela_validade}T23:59:59-03:00`) < hojeStr;
      return `<a class="etapa-opcao" href="${esc(waLink(c.telefone, msg || ''))}" target="_blank" rel="noopener" data-lanc-wa="${esc(l.id)}">
        <span class="etapa-bola"></span><span class="grow"><strong>${esc(l.nome)}</strong><br><span class="text-sm muted">${esc([l.bairro, l.preco_a_partir ? `a partir de ${fmtMoeda(l.preco_a_partir, { compacto: true })}` : ''].filter(Boolean).join(' · '))}${venc ? ' · tabela vencida: vai sem preço' : ''}</span></span>${icon('whatsapp', { size: 18 })}</a>`;
    }).join('');
    const { dialog, fechar } = abrirSheet(`<div class="etapas-lista">${itens}</div><p class="field-hint">Abre o WhatsApp com a ficha pronta (plantas, entrega, tabela e book). Você revisa e toca em enviar.</p>`, { titulo: `Enviar a ${c.nome.split(' ')[0]}` });
    dialog.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-lanc-wa]');
      if (!a) return;
      const l = lancs.find((x) => x.id === a.dataset.lancWa);
      if (enviadasHoje() >= limiteDia()) { e.preventDefault(); toast(`Limite de ${limiteDia()} mensagens de hoje atingido. Continue amanhã para proteger seu número.`, 'alerta'); return; }
      somarEnviada(1); // conta no mesmo limite diário de lote e reativação
      fechar();
      try { await ctx.api.registrarContato(c.id, { tipo: 'imovel', detalhe: `Ficha do ${l?.nome || 'lançamento'} enviada no WhatsApp` }); toast('Registrado', 'sucesso'); recarregar(); } catch (err) { erro(err); }
    });
  };
  root.addEventListener('toggle', (e) => {
    if (e.target.matches?.('[data-docs]')) docsAberto = e.target.open;
    if (e.target.matches?.('[data-secao]')) abertas[e.target.dataset.secao] = e.target.open;
  }, true);
  root.addEventListener('change', (e) => {
    const p = e.target.closest('[data-doc-perfil]');
    if (p) gravarDoc({ perfil: p.value }, '[data-doc-perfil]');
  });
  ligarWhatsApp(root, ctx, { aoRegistrar: () => recarregar() });
  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-ligar]')) return abrirAnotar(ctx, c, { ligou: true, aoSalvar: recarregar }); // o telefone abre por cima; ao voltar, é só anotar
    if (t.closest('[data-anotar]')) return abrirAnotar(ctx, c, { aoSalvar: recarregar });
    const rm = t.closest('[data-remarcar]');
    if (rm) return abrirVisita(ctx, { visita: visitas.find((v) => v.id === rm.dataset.remarcar), aoSalvar: recarregar });
    if (t.closest('[data-agendar]')) return abrirVisita(ctx, { clienteId: c.id, aoSalvar: recarregar });
    const fin = t.closest('[data-fin]');
    if (fin) return gravarNeg({ fin: negocioDe(c).fin === fin.dataset.fin ? '' : fin.dataset.fin }, `[data-fin="${fin.dataset.fin}"]`);
    if (t.closest('[data-hist]')) { verHistorico = !verHistorico; desenhar(); root.querySelector('[data-hist]')?.focus({ preventScroll: true }); return; }
    if (t.closest('[data-negocio]')) return editarNegocio();
    if (t.closest('[data-lancamento]')) return escolherLancamento();
    const dk = t.closest('[data-doc]');
    if (dk) { const ok = new Set(docDe(c).ok); if (dk.checked) ok.add(dk.dataset.doc); else ok.delete(dk.dataset.doc); return gravarDoc({ ok: [...ok] }, `[data-doc="${dk.dataset.doc}"]`); }
    if (t.closest('[data-doc-casado]')) return gravarDoc({ casado: t.closest('[data-doc-casado]').checked }, '[data-doc-casado]');
    if (t.closest('[data-etapas]')) return abrirEtapas(ctx, c, recarregar);
    const av = t.closest('[data-avancar]');
    if (av?.dataset.avancar === 'vendido') abertas.negocio = true; // hora de conferir valor e comissão
    if (av) {
      await mudarEtapaComDesfazer(ctx, c, av.dataset.avancar, recarregar);
      if (av.dataset.avancar === 'vendido' && !negocioDe(c).valor && ctx.vivo()) editarNegocio(); // sem valor, a comissão não entra em Meu mês
      return;
    }
    if (t.closest('[data-autorizar]')) {
      return abrirAutorizacao(ctx, c, async () => {
        if (c.etapa === 'nao_contatar') await ctx.api.mudarEtapa(c.id, 'frio', 'Frio', { reabrir: true }).catch(() => {});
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
