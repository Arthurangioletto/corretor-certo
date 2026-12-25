// Formulários em sheet usados por várias telas: cliente, visita, etapa, autorização; e o "um toque" no WhatsApp.
import { icon } from './icons.js';
import { esc, phone, fmtTelefone, ETAPAS, ETAPA_NOME, paraInputDataHora, deInputDataHora, diaChave, fmtMoeda } from './util.js';
import { abrirSheet, toast, erro, confirmar } from './ui.js';
import { enviadasHoje, limiteDia, somarEnviada, devolverEnviada, pediuHaPouco, marcarPedido, iniciarPausa, restaPausa } from './limite.js';
import { linkPara } from './mensagens.js';
import { registrarOuGuardar } from './pendentes.js';

const ORIGENS = ['Indicação', 'Instagram', 'Facebook', 'ZAP', 'Viva Real', 'OLX', 'Outro portal', 'Stand', 'Feirão', 'Robô WhatsApp', 'Planilha'];

const campo = (id, rotulo, inputHtml, dica = '') => `<div class="field"><label class="field-label" for="${id}">${rotulo}</label>${inputHtml}${dica ? `<p class="field-hint">${dica}</p>` : ''}<p class="field-error" hidden></p></div>`;
const opt = (v, t, sel) => `<option value="${esc(v)}"${sel ? ' selected' : ''}>${esc(t)}</option>`;

function erroCampo(form, nome, msg) {
  const el = form.elements[nome];
  const f = el.closest('.field');
  f.setAttribute('data-invalido', '');
  el.setAttribute('aria-invalid', 'true');
  const p = f.querySelector('.field-error');
  p.hidden = false; p.textContent = msg; p.id = `${el.id}-erro`;
  el.setAttribute('aria-describedby', p.id);
  el.focus();
  return false;
}

/** Novo cliente ou edição. aoSalvar(cliente). */
let abrindo = false; // toques repetidos com a rede lenta não abrem várias janelas
export async function abrirCliente(ctx, { cliente = null, aoSalvar } = {}) {
  if (abrindo) return;
  abrindo = true;
  let lancs = [];
  try { lancs = await ctx.api.listarLancamentos(); } catch { /* opcional */ } finally { abrindo = false; }
  if (ctx.vivo && !ctx.vivo()) return;
  const c = cliente || {};
  const novo = !c.id;
  const corpo = `
    ${campo('cl-nome', 'Nome', `<input id="cl-nome" name="nome" class="input" maxlength="120" autocomplete="off" required value="${esc(c.nome || '')}">`)}
    ${campo('cl-tel', 'WhatsApp', `<input id="cl-tel" name="telefone" class="input" inputmode="tel" autocomplete="off" required placeholder="(11) 98765-4321" value="${esc(c.telefone ? fmtTelefone(c.telefone) : '')}">`)}
    <div class="grid-2">
      ${campo('cl-reg', 'Região ou bairro', `<input id="cl-reg" name="regiao" class="input" maxlength="120" placeholder="Vila Mariana" value="${esc(c.regiao || '')}">`)}
      ${campo('cl-faixa', 'Até quanto', `<input id="cl-faixa" name="faixa_valor" class="input" placeholder="até 650 mil" value="${esc(c.faixa_valor || '')}">`)}
      ${campo('cl-q', 'Quartos', `<select id="cl-q" name="quartos" class="select">${opt('', '—', !c.quartos)}${[1, 2, 3, 4].map((n) => opt(n, n === 4 ? '4 ou mais' : String(n), Number(c.quartos) === n)).join('')}</select>`)}
      ${campo('cl-obj', 'Objetivo', `<select id="cl-obj" name="objetivo" class="select">${opt('', '—', !c.objetivo)}${['Morar', 'Investir'].map((o) => opt(o, o, c.objetivo === o)).join('')}</select>`)}
    </div>
    <label class="check"><input type="checkbox" name="fgts" ${c.fgts ? 'checked' : ''}> Vai usar FGTS</label>
    <div class="grid-2">
      ${campo('cl-etapa', 'Etapa', `<select id="cl-etapa" name="etapa" class="select">${ETAPAS.filter((e) => novo ? e.id !== 'nao_contatar' : true).map((e) => opt(e.id, e.nome, (c.etapa || 'novo') === e.id)).join('')}</select>`)}
      ${campo('cl-origem', 'Origem', `<input id="cl-origem" name="origem" class="input" list="cl-origens" value="${esc(c.origem || '')}" placeholder="Indicação"><datalist id="cl-origens">${ORIGENS.map((o) => `<option value="${esc(o)}">`).join('')}</datalist>`)}
    </div>
    ${lancs.length ? campo('cl-lanc', 'Lançamento de interesse', `<select id="cl-lanc" name="lancamento_id" class="select">${opt('', 'Nenhum', !c.lancamento_id)}${lancs.map((l) => opt(l.id, `${l.nome} · ${l.bairro || ''}`, c.lancamento_id === l.id)).join('')}</select>`) : ''}
    ${campo('cl-obs', 'Observações', `<textarea id="cl-obs" name="observacoes" class="textarea" maxlength="4000" rows="3">${esc(c.observacoes || '')}</textarea>`)}
    ${novo ? `
    <div class="consent-box">
      <label class="check"><input type="checkbox" name="autorizou" data-autorizou> Cliente autorizou receber mensagens (LGPD)</label>
      <div class="field" data-como hidden>
        <label class="field-label" for="cl-como">Como autorizou?</label>
        <input id="cl-como" name="consentimento_origem" class="input" placeholder="Ex.: pediu informações no stand"><p class="field-error" hidden></p>
      </div>
      <p class="field-hint">Sem autorização, o app só deixa mandar o pedido de permissão.</p>
    </div>` : ''}`;
  const { form } = abrirSheet(corpo, {
    titulo: novo ? 'Novo cliente' : 'Editar cliente',
    enviar: novo ? 'Salvar cliente' : 'Salvar',
    onSubmit: async (d, { form: f }) => {
      if (!phone(d.telefone)) return erroCampo(f, 'telefone', 'Número incompleto. Use DDD + número.');
      if (d.autorizou && !String(d.consentimento_origem || '').trim()) return erroCampo(f, 'consentimento_origem', 'Diga como o cliente autorizou.');
      const tel = phone(d.telefone);
      if (novo || tel !== phone(c.telefone)) {
        const ja = (await ctx.api.listarClientes()).find((x) => x.id !== c.id && phone(x.telefone) === tel);
        if (ja) return erroCampo(f, 'telefone', ja.etapa === 'nao_contatar' ? `${ja.nome} pediu para não ser contatado.` : `${ja.nome} já está cadastrado com este número.`);
      }
      if (c.etapa === 'nao_contatar' && d.etapa !== 'nao_contatar' && !(await confirmar(`${c.nome} pediu para não receber mensagens. Só reabra se foi engano ou se o cliente voltou a falar com você.`, { titulo: 'Reabrir este contato?', ok: 'Reabrir' }))) return false;
      const dados = { ...d, id: c.id, quartos: d.quartos || null, reabrir: c.etapa === 'nao_contatar' };
      if (!dados.lancamento_id) dados.lancamento_id = null;
      const salvo = await ctx.api.salvarCliente(dados);
      toast(novo ? 'Cliente salvo' : 'Alterações salvas', 'sucesso');
      aoSalvar?.(salvo);
    },
  });
  const chk = form.querySelector('[data-autorizou]');
  chk?.addEventListener('change', () => { form.querySelector('[data-como]').hidden = !chk.checked; });
}

/** Agendar (ou editar) visita. */
export async function abrirVisita(ctx, { clienteId = null, visita = null, aoSalvar } = {}) {
  if (abrindo) return;
  abrindo = true;
  let clientes = [], lancs = [];
  try { [clientes, lancs] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarLancamentos()]); } catch (e) { erro(e); return; } finally { abrindo = false; }
  if (ctx.vivo && !ctx.vivo()) return;
  clientes = clientes.filter((c) => c.etapa !== 'nao_contatar').sort((a, b) => a.nome.localeCompare(b.nome));
  if (!clientes.length) { toast('Primeiro cadastre o cliente. Depois marque a visita.', 'alerta'); return abrirCliente(ctx, { aoSalvar: (c) => abrirVisita(ctx, { clienteId: c.id, aoSalvar }) }); }
  const v = visita || {};
  const cid = v.cliente_id || clienteId;
  const amanha10 = new Date(Date.now() + 864e5);
  const quando = v.quando ? paraInputDataHora(v.quando) : `${paraInputDataHora(amanha10).slice(0, 10)}T10:00`;
  const clienteSel = clientes.find((c) => c.id === cid);
  const corpo = `
    ${campo('vi-cli', 'Cliente', `<select id="vi-cli" name="cliente_id" class="select" required>${opt('', 'Escolha o cliente', !cid)}${clientes.map((c) => opt(c.id, c.nome, c.id === cid)).join('')}</select>`)}
    ${campo('vi-lanc', 'Lançamento', `<select id="vi-lanc" name="lancamento_id" class="select">${opt('', 'Nenhum', !(v.lancamento_id || clienteSel?.lancamento_id))}${lancs.map((l) => opt(l.id, `${l.nome} · ${l.bairro || ''}`, (v.lancamento_id || clienteSel?.lancamento_id) === l.id)).join('')}</select>`)}
    ${campo('vi-quando', 'Data e hora', `<input id="vi-quando" name="quando" type="datetime-local" class="input" max="2099-12-31T23:59" required value="${esc(quando)}" step="900">`)}
    ${campo('vi-local', 'Local', `<input id="vi-local" name="local" class="input" placeholder="Endereço do decorado ou stand" value="${esc(v.local || '')}">`, 'Usado no botão Rota e na mensagem de lembrete.')}
    ${campo('vi-obs', 'Observação', `<input id="vi-obs" name="observacao" class="input" value="${esc(v.observacao || '')}">`)}`;
  const { form } = abrirSheet(corpo, {
    titulo: v.id ? 'Remarcar visita' : 'Agendar visita',
    enviar: v.id ? 'Salvar' : 'Agendar',
    onSubmit: async (d) => {
      const q = deInputDataHora(d.quando);
      if (!q) return erroCampo(form, 'quando', 'Escolha data e hora.');
      if (q < new Date() && (!v.id || q.toISOString() !== new Date(v.quando).toISOString())) return erroCampo(form, 'quando', 'Essa data já passou. Escolha outra.');
      const salvo = await ctx.api.salvarVisita({ ...d, id: v.id, quando: q.toISOString(), lancamento_id: d.lancamento_id || null, ...(v.id && q > new Date() && ['faltou', 'realizada', 'cancelada'].includes(v.status) && q.toISOString() !== new Date(v.quando).toISOString() ? { status: 'marcada' } : {}) }); // remarcou: volta a ficar aberta
      // cliente avança para "visita" se estava antes no funil
      const c = clientes.find((x) => x.id === d.cliente_id);
      if (!v.id && c && ['novo', 'qualificado', 'frio', 'perdido'].includes(c.etapa)) await ctx.api.mudarEtapa(c.id, 'visita', 'Visita').catch(() => {});
      // o próximo retorno passa a ser o dia seguinte à visita (o lembrete da visita fica na Agenda)
      const remarcou = v.id && q.getTime() !== new Date(v.quando).getTime();
      if (remarcou) ctx.api.registrarEvento(d.cliente_id, 'visita', `Visita remarcada para ${paraInputDataHora(q).slice(0, 10).split('-').reverse().join('/')} às ${paraInputDataHora(q).slice(11, 16)}`).catch(() => {});
      if ((!v.id || remarcou) && c) await ctx.api.salvarCliente({ id: c.id, proximo_followup: new Date(`${paraInputDataHora(new Date(q.getTime() + 864e5)).slice(0, 10)}T09:00:00-03:00`).toISOString() }).catch(() => {});
      toast(v.id ? 'Visita atualizada' : 'Visita agendada', 'sucesso');
      ctx.indicadores?.();
      aoSalvar?.(salvo);
    },
  });
  // preenche o local com o endereço do lançamento quando vazio
  form.elements.lancamento_id.addEventListener('change', () => {
    const l = lancs.find((x) => x.id === form.elements.lancamento_id.value);
    if (l && !form.elements.local.value) form.elements.local.value = `${l.nome}${l.bairro ? ` · ${l.bairro}` : ''}`;
  });
  if (!v.id && clienteSel?.lancamento_id) form.elements.lancamento_id.dispatchEvent(new Event('change'));
  form.elements.cliente_id.addEventListener('change', () => {
    const c = clientes.find((x) => x.id === form.elements.cliente_id.value);
    if (c?.lancamento_id && !form.elements.lancamento_id.value) { form.elements.lancamento_id.value = c.lancamento_id; form.elements.lancamento_id.dispatchEvent(new Event('change')); }
  });
}

/** Anotar uma ligação ou conversa e, se quiser, marcar quando falar de novo. Não manda mensagem. */
export function abrirAnotar(ctx, cliente, { ligou = false, titulo, aoSalvar } = {}) {
  const nome = cliente.nome.split(' ')[0];
  const comData = !['vendido', 'nao_contatar'].includes(cliente.etapa);
  const dia = (n) => diaChave(new Date(Date.now() + n * 864e5));
  const corpo = `
    ${ligou ? `<fieldset class="field anotar-atendeu"><legend class="field-label">${esc(nome)} atendeu?</legend><div class="grid-2">
      <label class="check opcao-caixa"><input type="radio" name="atendeu" value="sim" checked> Atendeu</label>
      <label class="check opcao-caixa"><input type="radio" name="atendeu" value="nao"> Não atendeu</label></div></fieldset>` : ''}
    ${campo('an-txt', ligou ? 'O que foi dito (opcional)' : 'Anotação', `<textarea id="an-txt" name="texto" class="textarea" rows="3" maxlength="1000" ${ligou ? '' : 'required'} placeholder="Ex.: vai falar com a esposa e me responde na sexta"></textarea>`)}
    ${comData ? campo('an-quando', 'Falar de novo', `<select id="an-quando" name="quando" class="select">${opt('', 'Não mudar', !ligou)}${opt(dia(1), 'Amanhã')}${opt(dia(3), 'Em 3 dias', ligou)}${opt(dia(7), 'Em 1 semana')}${opt(dia(30), 'Em 1 mês')}${opt('data', 'Escolher o dia')}</select>`, 'O cliente aparece na tela Hoje nesse dia.') : ''}
    ${comData ? `<div class="field" data-dia hidden><label class="field-label" for="an-dia">Dia</label><input id="an-dia" name="dia" type="date" class="input" min="${dia(1)}" max="2099-12-31"><p class="field-error" hidden></p></div>` : ''}`;
  const { form } = abrirSheet(corpo, {
    titulo: titulo || (ligou ? `Ligação para ${nome}` : `Anotar · ${nome}`), enviar: 'Salvar', cancelar: ligou ? 'Não anotar' : 'Cancelar',
    onSubmit: async (d, { form: f }) => {
      let quando = d.quando || '';
      if (quando === 'data') {
        quando = d.dia || '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(quando) || quando <= diaChave()) return erroCampo(f, 'dia', 'Escolha um dia depois de hoje.');
      }
      const novo = await ctx.api.anotar(cliente.id, { texto: d.texto, ligou, atendeu: d.atendeu !== 'nao', dia: quando });
      toast(quando ? `Anotado. ${nome} volta em ${quando.split('-').reverse().slice(0, 2).join('/')}` : 'Anotado', 'sucesso');
      ctx.indicadores?.();
      aoSalvar?.(novo);
    },
  });
  form.elements.quando?.addEventListener('change', (e) => { form.querySelector('[data-dia]').hidden = e.target.value !== 'data'; });
}

/** Sheet com todas as etapas. aoMudar(etapa). */
export function abrirEtapas(ctx, cliente, aoMudar) {
  const corpo = `<div class="etapas-lista">${ETAPAS.map((e) => `
    <button type="button" class="etapa-opcao" data-etapa="${e.id}" ${cliente.etapa === e.id ? 'aria-current="true"' : ''}>
      <span class="etapa-bola"></span><span class="grow">${esc(e.nome)}</span>${cliente.etapa === e.id ? icon('check', { size: 18 }) : ''}
    </button>`).join('')}</div>
    <p class="field-hint">"Não contatar" tira o cliente de todas as filas e do WhatsApp.</p>`;
  const { dialog, fechar } = abrirSheet(corpo, { titulo: `Mudar etapa · ${cliente.nome}` });
  dialog.addEventListener('click', async (e) => {
    const b = e.target.closest('.etapa-opcao');
    if (!b) return;
    const etapa = b.dataset.etapa;
    fechar();
    if (etapa === cliente.etapa) return;
    await mudarEtapaComDesfazer(ctx, cliente, etapa, aoMudar);
  });
}

export async function mudarEtapaComDesfazer(ctx, cliente, etapa, aoMudar) {
  if (etapa === 'nao_contatar' && !(await confirmar(`${cliente.nome} sai de todas as filas e não terá mais botão de WhatsApp.`, { titulo: 'Não contatar mais?', ok: 'Não contatar' }))) return;
  if (cliente.etapa === 'nao_contatar' && etapa !== 'nao_contatar' && !(await confirmar(`${cliente.nome} pediu para não receber mensagens. Só reabra se foi engano ou se o cliente voltou a falar com você. Ainda será preciso registrar uma nova autorização.`, { titulo: 'Reabrir este contato?', ok: 'Reabrir' }))) return;
  const antes = cliente.etapa;
  try {
    if (etapa === 'nao_contatar') await ctx.api.naoContatar(cliente.id);
    else await ctx.api.mudarEtapa(cliente.id, etapa, ETAPA_NOME[etapa], { reabrir: cliente.etapa === 'nao_contatar' });
    aoMudar?.(etapa);
    toast(`${cliente.nome.split(' ')[0]} → ${ETAPA_NOME[etapa]}`, 'sucesso', etapa === 'nao_contatar' ? {} : {
      desfazer: async () => {
        if ((await ctx.api.obterCliente(cliente.id)).etapa === 'nao_contatar') return; // pediu para parar depois: não reabre
        await ctx.api.mudarEtapa(cliente.id, antes, ETAPA_NOME[antes]); aoMudar?.(antes);
      },
    });
  } catch (e) { erro(e); }
}

/** Registrar autorização (LGPD). */
export function abrirAutorizacao(ctx, cliente, aoSalvar) {
  const corpo = `
    <p class="text-sm" style="color:var(--c-text-2)">Registre só se ${esc(cliente.nome.split(' ')[0])} disse que aceita receber mensagens. A data fica gravada.</p>
    ${campo('au-como', 'Como autorizou?', `<select id="au-como" name="origem" class="select" required>
      ${opt('', 'Escolha', true)}${['Respondeu "sim" no WhatsApp', 'Pediu informações no stand', 'Formulário do site/anúncio', 'Pessoalmente ou por telefone', 'Indicação com permissão'].map((o) => opt(o, o)).join('')}</select>`)}
    ${campo('au-txt', 'Detalhe (opcional)', `<input id="au-txt" name="texto" class="input" placeholder="Ex.: respondeu 'pode mandar' em 15/12">`)}`;
  abrirSheet(corpo, {
    titulo: 'Registrar autorização',
    enviar: 'Registrar',
    onSubmit: async (d) => {
      const c = await ctx.api.registrarAutorizacao(cliente.id, { origem: d.origem, texto: d.texto });
      toast('Autorização registrada', 'sucesso');
      aoSalvar?.(c);
    },
  });
}

/**
 * "Um toque": liga os links [data-wa-cliente] dentro de `root` para registrar o contato ao abrir o WhatsApp.
 * O <a> abre o wa.me (target=_blank); aqui só registramos e mostramos "Registrado · Desfazer".
 */
const emVoo = new Set(); // toque repetido no mesmo cliente em poucos segundos é um contato só
export function ligarWhatsApp(root, ctx, { aoRegistrar, tipoPadrao = 'followup' } = {}) {
  root.addEventListener('click', async (e) => {
    const a = e.target.closest('a[data-wa-cliente]');
    if (!a) return;
    const id = a.dataset.waCliente;
    if (emVoo.has(id)) { e.preventDefault(); return; }
    emVoo.add(id); setTimeout(() => emVoo.delete(id), 5000);
    const tipo = a.dataset.waTipo || tipoPadrao;
    const pedido = tipo === 'autorizacao';
    const conta = pedido || a.hasAttribute('data-wa-limite'); // quem ainda não autorizou, frio, perdido e vendido entram no limite do dia
    if (pedido && pediuHaPouco(id)) { e.preventDefault(); toast('Você já pediu autorização a este cliente nos últimos 7 dias. Espere a resposta dele.', 'alerta'); return; }
    if (pedido && restaPausa()) { e.preventDefault(); emVoo.delete(id); toast(`Espere ${Math.ceil(restaPausa() / 1000)} segundos até o próximo pedido. A pausa protege seu número.`, 'alerta'); return; }
    if (conta) {
      if (enviadasHoje() >= limiteDia()) { e.preventDefault(); toast(`Limite de ${limiteDia()} mensagens de hoje atingido. Continue amanhã para proteger seu número.`, 'alerta'); return; }
      somarEnviada(1);
    }
    if (pedido) { marcarPedido(id); iniciarPausa(ctx.api.emDemo()); }
    try {
      const { antes, pendente } = await registrarOuGuardar(ctx.api, id, { tipo });
      if (pendente) { const dizer = () => toast('Sem conexão: o contato será registrado quando a internet voltar.', 'alerta', { duracao: 9000 }); if (document.hidden) document.addEventListener('visibilitychange', dizer, { once: true }); else dizer(); return; }
      aoRegistrar?.(id, tipo);
      const avisar = () => toast('Contato registrado. Não enviou?', 'sucesso', {
        duracao: 10000,
        desfazer: async () => { emVoo.delete(id); await ctx.api.desfazerContato(id, antes); if (conta) devolverEnviada(); if (pedido) marcarPedido(id, 0); aoRegistrar?.(id, 'desfeito'); },
      });
      // se o WhatsApp abriu por cima, o "Desfazer" espera o corretor voltar
      setTimeout(() => { if (document.hidden) document.addEventListener('visibilitychange', avisar, { once: true }); else avisar(); }, 800);
    } catch (err) { erro(err); }
  });
}

/** Rótulo de preço de lançamento. */
export const precoLanc = (l) => (l?.preco_a_partir ? `a partir de ${fmtMoeda(l.preco_a_partir, { compacto: true })}` : '');


/** Depois de marcar uma visita como realizada ou faltou: o que fazer em seguida (um toque). */
export function abrirPosVisita(ctx, { cliente, status, aoMudar, desfazer } = {}) {
  if (!cliente || !['realizada', 'faltou'].includes(status)) return;
  const nome = String(cliente.nome || 'cliente').split(' ')[0];
  const corpoItem = (ic, titulo, sub) => `<span class="list-lead">${icon(ic)}</span><div class="list-body"><p class="list-title">${esc(titulo)}</p><p class="list-sub">${esc(sub)}</p></div><span class="list-trail">${icon('chevron-right', { size: 18 })}</span>`;
  const botao = (acao, ic, titulo, sub) => `<button type="button" class="list-item" data-pos="${acao}">${corpoItem(ic, titulo, sub)}</button>`;
  const itens = [];
  if (status === 'realizada') {
    if (cliente.etapa === 'visita') itens.push(botao('proposta', 'funil', 'Avançar para Proposta', `${nome} gostou e vai negociar`));
    itens.push(botao('anotar', 'edit', 'Vai pensar ou não gostou', 'Anotar e marcar quando falar de novo'));
    itens.push(botao('agendar', 'calendar-plus', 'Agendar outra visita', 'Ver de novo ou conhecer outro lançamento'));
  } else {
    itens.push(botao('agendar', 'calendar-plus', 'Reagendar a visita', `Escolher um novo dia com ${nome}`));
    const wa = cliente.etapa === 'nao_contatar' ? null : linkPara(cliente, 'faltou', { corretor: ctx.corretor });
    if (wa) itens.push(`<a class="list-item" href="${esc(wa)}" target="_blank" rel="noopener" data-pos="msg" data-wa-cliente="${esc(cliente.id)}" data-wa-tipo="${cliente.autorizou ? 'visita' : 'autorizacao'}">${corpoItem('whatsapp', 'Mandar mensagem', cliente.autorizou ? `Oferecer outro dia para ${nome}` : 'Pedir autorização primeiro')}</a>`);
  }
  if (desfazer) itens.push(botao('desfazer', 'refresh', 'Marquei errado', 'Voltar a visita como estava'));
  const { dialog, fechar } = abrirSheet(`<div class="list">${itens.join('')}</div>`, {
    titulo: status === 'realizada' ? `Como foi com ${nome}?` : `${nome} faltou`,
    rodape: '<div class="sheet-foot"><button type="button" class="btn" data-fechar>Agora não</button></div>',
  });
  ligarWhatsApp(dialog, ctx, { aoRegistrar: () => aoMudar?.() });
  dialog.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-pos]');
    if (!b) return;
    const acao = b.dataset.pos;
    fechar();
    if (acao === 'desfazer') { try { await desfazer(); } catch (err) { erro(err); } }
    if (acao === 'anotar') abrirAnotar(ctx, cliente, { titulo: `O que ${nome} achou?`, aoSalvar: () => aoMudar?.() });
    if (acao === 'proposta') await mudarEtapaComDesfazer(ctx, cliente, 'proposta', aoMudar);
    if (acao === 'agendar') abrirVisita(ctx, { clienteId: cliente.id, aoSalvar: () => aoMudar?.() });
  });
}
