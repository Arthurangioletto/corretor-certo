// Reativação: fila cartão a cartão (com consentimento), imóvel novo × clientes, importar planilha.
import { icon } from '../lib/icons.js';
import { esc, norm, diaChave, diasEntre, fmtRelativo, fmtTelefone, ETAPA_NOME } from '../lib/util.js';
import { LIMITE_REATIVACAO_PADRAO, LIMITE_REATIVACAO_MAX } from '../config.js';
import { mensagemPara, filtrarFila, podeContatar, linkPara, prometeCredito, AVISO_CREDITO } from '../lib/mensagens.js';
import { combinar } from '../lib/match.js';
import { enviadasHoje, somarEnviada, limiteDia, devolverEnviada, iniciarPausa, restaPausa, pediuHaPouco, marcarPedido, sincronizarLimite, juntarPedidos } from '../lib/limite.js';
import { registrarOuGuardar, conferirCliente } from '../lib/pendentes.js';
import { pedidosValidos } from '../lib/plano.js';
import { parseTexto, lerArquivo, linhasParaClientes, ROTULOS } from '../lib/planilha.js';
import { avatar, skeletons, vazio, toast, erro, abrirSheet, confirmar } from '../lib/ui.js';
import { precoLanc } from '../lib/formularios.js';

// ---------- limite diário (localStorage por data) ----------
function salvarLimite(n) { try { localStorage.setItem('cc-reat-limite', String(n)); } catch { /* */ } }

const SEGMENTOS = [
  ['frio', 'Frios'],
  ['perdido', 'Perdidos'],
  ['sem_contato', 'Sem contato há 30+ dias'],
  ['sem_autorizacao', 'Sem autorização'],
  ['regiao', 'Por região'],
];

/** Clientes elegíveis para um segmento (nao_contatar nunca entra). */
export function segmento(clientes, seg, { regiao = '', agora = new Date() } = {}) {
  const base = filtrarFila(clientes).filter((c) => podeContatar(c) && c.etapa !== 'vendido' && !(c.ultimo_contato && diasEntre(c.ultimo_contato, agora) === 0) && !(!c.autorizou && pediuHaPouco(c.id)));
  let l;
  switch (seg) {
    case 'frio': l = base.filter((c) => c.etapa === 'frio'); break;
    case 'perdido': l = base.filter((c) => c.etapa === 'perdido'); break;
    case 'sem_contato': l = base.filter((c) => !c.ultimo_contato || diasEntre(c.ultimo_contato, agora) >= 30); break;
    case 'sem_autorizacao': l = base.filter((c) => !c.autorizou); break;
    case 'regiao': { const r = norm(regiao); l = r ? base.filter((c) => norm(c.regiao).includes(r)) : []; break; }
    default: l = base;
  }
  return l.sort((a, b) => (b.autorizou ? 1 : 0) - (a.autorizou ? 1 : 0) || String(a.ultimo_contato || '').localeCompare(String(b.ultimo_contato || '')));
}

export async function render(root, ctx) {
  let aba = ctx.query.importar ? 'importar' : ctx.query.lanc ? 'imovel' : 'fila';
  let seg = ctx.query.seg || 'frio';
  let regiao = ctx.query.regiao || '';
  let lancSel = ctx.query.lanc || '';
  let filaImovel = null; // [{cliente,motivos}] quando a fila vem do "imóvel novo"
  const pulados = new Set();
  const editadas = new Map();
  const conferidos = new Set(); // relidos do servidor antes de liberar o envio
  let idx = 0;
  let relogio = null;

  const sub = () => `Hoje: ${enviadasHoje()} de ${limiteDia()} mensagens`;
  ctx.appbar({ titulo: 'Clientes antigos', sub: sub() });
  root.innerHTML = `
    <div class="segmented" role="group" aria-label="Seção">
      <button type="button" data-aba="fila" aria-pressed="${aba === 'fila'}">${icon('send', { size: 16 })}Fila</button>
      <button type="button" data-aba="imovel" aria-pressed="${aba === 'imovel'}">${icon('lancamentos', { size: 16 })}Imóvel novo</button>
      <button type="button" data-aba="importar" aria-pressed="${aba === 'importar'}">${icon('upload', { size: 16 })}Importar</button>
    </div>
    <div data-conteudo class="stack reat-conteudo">${skeletons(2)}</div>`;

  let clientes = [], lancs = [];
  [clientes, lancs] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarLancamentos(), sincronizarLimite(ctx.api).catch(() => {})]);
  juntarPedidos(pedidosValidos(clientes, await ctx.api.pedidosAutorizacao().catch(() => [])));
  if (!ctx.vivo()) return;
  const el = root.querySelector('[data-conteudo]');

  if (lancSel && ctx.query.lanc) {
    const l = lancs.find((x) => x.id === lancSel);
    if (l && ctx.query.fila) { filaImovel = combinar(l, clientes); seg = 'imovel'; aba = 'fila'; }
  }

  // ---------- FILA ----------
  const filaAtual = () => {
    if (seg === 'imovel' && filaImovel) return filtrarFila(filaImovel.map((m) => m.cliente)).filter((c) => podeContatar(c) && !pulados.has(c.id) && !(c.ultimo_contato && diasEntre(c.ultimo_contato, new Date()) === 0));
    return segmento(clientes, seg, { regiao }).filter((c) => !pulados.has(c.id));
  };
  const lancImovel = () => lancs.find((l) => l.id === lancSel);

  function desenharFila() {
    ctx.appbar({ titulo: 'Clientes antigos', sub: sub() });
    const fila = filaAtual();
    if (idx >= fila.length) idx = 0;
    const c = fila[idx];
    const env = enviadasHoje(), lim = limiteDia();
    const cheio = env >= lim;
    const regioes = [...new Set(filtrarFila(clientes).map((x) => (x.regiao || '').trim()).filter(Boolean))].sort();
    const contagem = Object.fromEntries(SEGMENTOS.map(([k]) => [k, k === 'regiao' ? null : segmento(clientes, k).filter((x) => !pulados.has(x.id)).length]));

    const tipoMsg = seg === 'imovel' ? 'imovel' : 'reativacao';
    const ctxMsg = { corretor: ctx.corretor, lancamento: lancImovel() };
    const texto = c ? ((c.autorizou && editadas.get(c.id)) || mensagemPara(c, tipoMsg, ctxMsg)) : '';
    const href = c ? linkPara(c, tipoMsg, ctxMsg, texto) : null;

    el.innerHTML = `
      <div class="reat-topo card">
        <div class="row-between"><span class="text-sm"><strong class="num">${env}</strong> de <span class="num">${lim}</span> enviadas hoje</span>
          <button type="button" class="btn btn-ghost btn-sm" data-limite>Mudar limite</button></div>
        <div class="progress${cheio ? ' progress-accent' : ''}" role="progressbar" aria-label="Mensagens enviadas hoje" aria-valuenow="${env}" aria-valuemin="0" aria-valuemax="${lim}"><span style="--valor:${Math.min(100, Math.round((env / lim) * 100))}%"></span></div>
        <p class="text-xs muted">${icon('shield-check', { size: 14, cls: 'inline-icon' })} Só quem autorizou recebe oferta. Para os outros, a mensagem pede permissão. Envie com calma para proteger seu número.</p>
      </div>

      ${seg === 'imovel' && filaImovel ? `
        <div class="notice notice-info">${icon('lancamentos')}<div class="notice-body"><p class="notice-title">Fila do ${esc(lancImovel()?.nome || 'imóvel novo')}</p><p class="notice-text">${filaImovel.length} cliente${filaImovel.length === 1 ? ' combina' : 's combinam'}.</p><div class="notice-actions"><button type="button" class="btn btn-sm" data-sair-imovel>Voltar aos grupos</button></div></div></div>`
      : `<div class="tabs" role="tablist" aria-label="Segmento">${SEGMENTOS.map(([k, n]) => `<button type="button" class="tabs-item" role="tab" aria-selected="${seg === k}" data-seg="${k}">${esc(n)}${contagem[k] != null ? ` <span class="badge">${contagem[k]}</span>` : ''}</button>`).join('')}</div>
        ${seg === 'regiao' ? `<div class="field"><label class="field-label" for="re-reg">Região</label><select id="re-reg" class="select" data-regiao>${['<option value="">Escolha a região</option>', ...regioes.map((r) => `<option ${norm(r) === norm(regiao) ? 'selected' : ''}>${esc(r)}</option>`)].join('')}</select></div>` : ''}`}

      ${c ? `
      <article class="card reat-card" data-cliente="${esc(c.id)}" aria-label="Cliente ${idx + 1} de ${fila.length}">
        <div class="reat-pos text-xs muted"><span class="num">${idx + 1}</span> de <span class="num">${fila.length}</span></div>
        <div class="row reat-quem">
          ${avatar(c.nome)}
          <div class="grow">
            <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
            <div class="cliente-meta"><span class="chip" data-etapa="${esc(c.etapa)}">${esc(ETAPA_NOME[c.etapa])}</span>${c.autorizou ? `<span class="chip chip-sucesso">${icon('check', { size: 14 })}Autorizou</span>` : '<span class="chip chip-alerta">Pedir permissão</span>'}</div>
          </div>
        </div>
        <p class="text-sm muted reat-info">${esc([fmtTelefone(c.telefone), c.regiao, c.faixa_valor, c.ultimo_contato ? `último contato ${fmtRelativo(c.ultimo_contato)}` : 'nunca contatado'].filter(Boolean).join(' · '))}</p>
        <div class="field">
          <label class="field-label" for="re-msg">Mensagem ${c.autorizou ? '' : '<span class="muted">(pedido de autorização)</span>'}</label>
          <textarea id="re-msg" class="textarea reat-msg" rows="5" data-msg${c.autorizou ? '' : ' readonly aria-describedby="re-msg-dica"'}>${esc(texto)}</textarea>
          ${c.autorizou ? '' : '<p class="field-hint" id="re-msg-dica">Sem autorização, a mensagem é fixa: só o pedido de permissão.</p>'}
        </div>
        ${cheio ? `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-title">Limite do dia atingido</p><p class="notice-text">Continue amanhã para proteger seu número.</p></div></div>`
          : restaPausa() ? `<button type="button" class="btn btn-lg btn-block" disabled data-espera>${icon('clock', { size: 18 })}Próximo libera em <span data-seg>${Math.ceil(restaPausa() / 1000)}</span> s</button><p class="text-xs muted">Uma pausa entre os envios protege seu número.</p>`
          : !conferidos.has(c.id) ? '<button type="button" class="btn btn-lg btn-block" disabled>Conferindo o cliente…</button>'
          : href ? `<a class="btn btn-wa btn-lg btn-block" href="${esc(href)}" target="_blank" rel="noopener" data-enviar>${icon('whatsapp')}Enviar no WhatsApp</a>` : ''}
        <div class="btn-group">
          <button type="button" class="btn" data-pular>${icon('chevron-right', { size: 18 })}Pular</button>
          <button type="button" class="btn btn-ghost btn-ghost-perigo" data-nao>${icon('ban', { size: 18 })}Não contatar</button>
        </div>
      </article>` : vazio({
        icone: 'check-circle',
        titulo: seg === 'regiao' && !regiao ? 'Escolha uma região' : 'Ninguém para chamar',
        texto: seg === 'regiao' && !regiao ? 'Mostramos quem procura imóvel nessa região.' : 'Escolha outro grupo acima ou importe uma planilha.',
        acao: seg === 'regiao' && !regiao ? '' : `<button type="button" class="btn" data-aba="importar">${icon('upload', { size: 18 })}Importar planilha</button>`,
      })}`;
    if (c && !conferidos.has(c.id)) conferirCliente(ctx.api, c).then(() => {
      if (conferidos.has(c.id)) return;
      conferidos.add(c.id);
      if (ctx.vivo() && aba === 'fila' && el.contains(document.querySelector(`[data-cliente="${CSS.escape(c.id)}"]`))) { const foco = document.activeElement?.matches?.('[data-msg]'); if (foco) editadas.set(c.id, document.activeElement.value); desenharFila(); }
    });
    clearInterval(relogio);
    if (el.querySelector('[data-espera]')) relogio = setInterval(() => {
      const alvo = el.querySelector('[data-seg]');
      if (!ctx.vivo() || !alvo) { clearInterval(relogio); return; }
      if (!restaPausa()) { clearInterval(relogio); desenharFila(); return; }
      alvo.textContent = String(Math.ceil(restaPausa() / 1000));
    }, 500);
  }

  // ---------- IMÓVEL NOVO ----------
  function desenharImovel() {
    ctx.appbar({ titulo: 'Clientes antigos', sub: sub() });
    if (!lancs.length) {
      el.innerHTML = vazio({ icone: 'lancamentos', titulo: 'Nenhum lançamento', texto: 'Cadastre um lançamento para ver quem combina com ele.', acao: `<a class="btn btn-primary" href="#/lancamentos">${icon('plus', { size: 18 })}Cadastrar lançamento</a>` });
      return;
    }
    const l = lancs.find((x) => x.id === lancSel);
    const res = l ? combinar(l, clientes) : [];
    const aut = res.filter((r) => r.cliente.autorizou).length;
    el.innerHTML = `
      <div class="field">
        <label class="field-label" for="re-lanc">Entrou imóvel novo? Veja quem combina</label>
        <select id="re-lanc" class="select" data-lanc>${['<option value="">Escolha o lançamento</option>', ...lancs.map((x) => `<option value="${esc(x.id)}" ${x.id === lancSel ? 'selected' : ''}>${esc(x.nome)} · ${esc(x.bairro || '')}</option>`)].join('')}</select>
      </div>
      ${l ? `
        <div class="card row-between wrap reat-match-topo">
          <div><p class="card-title">${res.length} cliente${res.length === 1 ? ' combina' : 's combinam'}</p><p class="card-sub">${esc([l.bairro, precoLanc(l), l.tipologias].filter(Boolean).join(' · '))}</p><p class="text-xs muted">${aut} ${aut === 1 ? 'autorizou' : 'autorizaram'} · ${res.length - aut} só com pedido de permissão</p></div>
          ${res.length ? `<button type="button" class="btn btn-primary" data-fila-imovel>${icon('send', { size: 18 })}Começar fila</button>` : ''}
        </div>
        ${res.length ? `<div class="card-grid">${res.map(({ cliente: c, motivos }) => `
          <a class="card card-cliente" href="#/clientes/${esc(c.id)}">
            ${avatar(c.nome)}
            <div class="grow"><div class="cliente-nome">${esc(c.nome)}</div>
              <div class="cliente-meta">${c.autorizou ? '<span class="chip chip-sucesso">Autorizou</span>' : '<span class="chip chip-alerta">Pedir permissão</span>'}<span>${esc(motivos.join(', '))}</span>${c.regiao ? `<span>${esc(c.regiao)}</span>` : ''}</div></div>
            ${icon('chevron-right', { size: 18 })}
          </a>`).join('')}</div>`
        : vazio({ icone: 'search', titulo: 'Ninguém combina ainda', texto: 'Confira região, faixa de valor e quartos dos clientes.' })}` : ''}`;
  }

  // ---------- IMPORTAR ----------
  let previa = null;
  function desenharImportar() {
    ctx.appbar({ titulo: 'Clientes antigos', sub: 'Importar planilha de clientes' });
    el.innerHTML = `
      <div class="card stack">
        <p class="text-sm">Aceita Excel (.xlsx) ou CSV. Colunas úteis: <strong>nome, telefone/WhatsApp, região/bairro, valor, origem, observação</strong>. Telefones repetidos são ignorados.</p>
        <label class="arquivo">
          <input type="file" accept=".xlsx,.xls,.csv,.txt" data-arquivo class="sr-only">
          <span class="btn btn-primary">${icon('upload', { size: 18 })}Escolher arquivo</span>
          <span class="text-sm muted" data-arquivo-nome>Nenhum arquivo</span>
        </label>
        <div class="field">
          <label class="field-label" for="re-colar">Ou cole as células da planilha</label>
          <textarea id="re-colar" class="textarea" rows="4" placeholder="Nome;Telefone;Bairro;Valor" data-colar></textarea>
        </div>
        <div class="btn-group"><button type="button" class="btn" data-ler>Ler texto colado</button></div>
      </div>
      <div data-previa></div>
      <div class="notice notice-info">${icon('shield-check')}<div class="notice-body"><p class="notice-title">Importados entram sem autorização</p><p class="notice-text">Eles só recebem o pedido de permissão até você registrar que autorizaram. Não importe CPF, RG ou dados bancários.</p></div></div>`;
  }
  function mostrarPrevia(rows) {
    const p = root.querySelector('[data-previa]');
    previa = linhasParaClientes(rows, { existentes: clientes });
    if (!previa.clientes.length) {
      p.innerHTML = `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-title">Nenhum cliente novo encontrado</p><p class="notice-text">${previa.duplicados ? `${previa.duplicados} já estavam na sua lista. ` : ''}${previa.invalidos ? `${previa.invalidos} sem telefone válido. ` : ''}A primeira linha deve ter os nomes das colunas.</p></div></div>`;
      return;
    }
    const cols = Object.keys(previa.mapa).filter((k) => previa.mapa[k] != null && previa.mapa[k] >= 0);
    p.innerHTML = `
      <section class="card stack">
        <div class="row-between wrap"><h3 class="card-title">${previa.clientes.length} cliente${previa.clientes.length > 1 ? 's' : ''} para importar</h3>
          <div class="chips">${previa.duplicados ? `<span class="chip">${previa.duplicados} repetido${previa.duplicados > 1 ? 's' : ''}</span>` : ''}${previa.invalidos ? `<span class="chip chip-alerta">${previa.invalidos} sem telefone</span>` : ''}</div></div>
        <p class="text-xs muted">Colunas reconhecidas: ${esc(cols.map((k) => ROTULOS[k]).join(', '))}</p>
        <div class="tabela-wrap"><table class="tabela">
          <thead><tr><th>Nome</th><th>WhatsApp</th><th>Região</th><th>Valor</th></tr></thead>
          <tbody>${previa.clientes.slice(0, 8).map((c) => `<tr><td>${esc(c.nome)}</td><td class="num">${esc(fmtTelefone(c.telefone))}</td><td>${esc(c.regiao || '—')}</td><td>${esc(c.faixa_valor || '—')}</td></tr>`).join('')}</tbody>
        </table></div>
        ${previa.clientes.length > 8 ? `<p class="text-xs muted">e mais ${previa.clientes.length - 8}…</p>` : ''}
        <button type="button" class="btn btn-primary btn-lg btn-block" data-importar>${icon('upload')}Importar ${previa.clientes.length} cliente${previa.clientes.length > 1 ? 's' : ''}</button>
      </section>`;
  }

  const desenhar = () => {
    root.querySelectorAll('[data-aba]').forEach((b) => { if (b.closest('.segmented')) b.setAttribute('aria-pressed', String(b.dataset.aba === aba)); });
    if (aba === 'fila') desenharFila();
    else if (aba === 'imovel') desenharImovel();
    else desenharImportar();
  };
  desenhar();

  // ---------- eventos ----------
  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-msg]')) {
      const card = e.target.closest('[data-cliente]');
      const c = clientes.find((x) => x.id === card.dataset.cliente);
      editadas.set(c.id, e.target.value);
      const a = card.querySelector('[data-enviar]');
      const tipoMsg = seg === 'imovel' ? 'imovel' : 'reativacao';
      if (a) a.href = linkPara(c, tipoMsg, {}, e.target.value) || a.href;
    }
  });
  root.addEventListener('change', async (e) => {
    if (e.target.matches('[data-regiao]')) { regiao = e.target.value; idx = 0; desenharFila(); }
    if (e.target.matches('[data-lanc]')) { lancSel = e.target.value; desenharImovel(); }
    if (e.target.matches('[data-arquivo]')) {
      const f = e.target.files[0];
      if (!f) return;
      previa = null; root.querySelector('[data-previa]').innerHTML = ''; // não deixar a prévia do arquivo anterior
      root.querySelector('[data-arquivo-nome]').textContent = f.name;
      try { mostrarPrevia(await lerArquivo(f)); } catch (err) { toast(/^(O app foi|Sem internet)/.test(err?.message || '') ? err.message : 'Não consegui ler esse arquivo. Salve como CSV ou cole as células.', 'erro', { duracao: 7000 }); }
      finally { e.target.value = ''; } // permite escolher de novo o mesmo arquivo corrigido
    }
  });
  root.addEventListener('click', async (e) => {
    const t = e.target;
    const ab = t.closest('[data-aba]');
    if (ab) { aba = ab.dataset.aba; if (aba === 'fila' && seg === 'imovel' && !filaImovel) seg = 'frio'; desenhar(); return; }
    const sg = t.closest('[data-seg]');
    if (sg) { seg = sg.dataset.seg; idx = 0; desenharFila(); return; }
    if (t.closest('[data-sair-imovel]')) { filaImovel = null; seg = 'frio'; idx = 0; desenharFila(); return; }
    if (t.closest('[data-fila-imovel]')) {
      const l = lancs.find((x) => x.id === lancSel);
      filaImovel = combinar(l, clientes); seg = 'imovel'; aba = 'fila'; idx = 0; desenhar(); return;
    }
    if (t.closest('[data-limite]')) {
      abrirSheet(`<div class="field"><label class="field-label" for="re-lim">Mensagens de reativação por dia</label><input id="re-lim" name="limite" type="number" inputmode="numeric" min="5" max="${LIMITE_REATIVACAO_MAX}" class="input" value="${limiteDia()}" required><p class="field-hint">Mandar muitas de uma vez pode bloquear seu WhatsApp. ${LIMITE_REATIVACAO_PADRAO} é um bom começo e o máximo é ${LIMITE_REATIVACAO_MAX}, para proteger seu número.</p></div>`, {
        titulo: 'Limite por dia',
        onSubmit: (d) => { salvarLimite(Math.min(LIMITE_REATIVACAO_MAX, Math.max(5, Number(d.limite) || LIMITE_REATIVACAO_PADRAO))); desenharFila(); },
      });
      return;
    }
    const card = t.closest('[data-cliente]');
    if (card && t.closest('[data-enviar]')) {
      const c = clientes.find((x) => x.id === card.dataset.cliente);
      if (enviadasHoje() >= limiteDia() || restaPausa()) { e.preventDefault(); desenharFila(); return; }
      if (c.autorizou && prometeCredito(editadas.get(c.id))) { e.preventDefault(); toast(AVISO_CREDITO, 'alerta', { duracao: 7000 }); return; }
      const tipo = !c.autorizou ? 'autorizacao' : seg === 'imovel' ? 'imovel' : 'reativacao';
      somarEnviada(); iniciarPausa(ctx.api.emDemo());
      if (!c.autorizou) marcarPedido(c.id);
      try {
        const { antes, pendente } = await registrarOuGuardar(ctx.api, c.id, { tipo });
        c.ultimo_contato = new Date().toISOString();
        editadas.delete(c.id);
        if (pendente) toast('Sem conexão: o contato será registrado quando a internet voltar.', 'alerta', { duracao: 9000 });
        else toast('Registrado · próximo', 'sucesso', {
          topo: true,
          desfazer: async () => { await ctx.api.desfazerContato(c.id, antes); c.ultimo_contato = antes.ultimo_contato; devolverEnviada(); if (!c.autorizou) marcarPedido(c.id, 0); if (ctx.vivo() && aba === 'fila') desenharFila(); },
        });
      } catch (err) { erro(err); }
      if (ctx.vivo()) setTimeout(desenharFila, 250);
      return;
    }
    if (card && t.closest('[data-pular]')) { pulados.add(card.dataset.cliente); desenharFila(); return; }
    if (card && t.closest('[data-nao]')) {
      const c = clientes.find((x) => x.id === card.dataset.cliente);
      if (!(await confirmar(`${c.nome} sai de todas as filas e não terá mais botão de WhatsApp.`, { titulo: 'Não contatar mais?', ok: 'Não contatar' }))) return;
      try { await ctx.api.naoContatar(c.id); c.etapa = 'nao_contatar'; c.autorizou = false; toast('Marcado: não contatar', 'sucesso'); desenharFila(); } catch (err) { erro(err); }
      return;
    }
    if (t.closest('[data-ler]')) {
      const txt = root.querySelector('[data-colar]').value;
      if (!txt.trim()) { toast('Cole as células da planilha primeiro', 'alerta'); return; }
      mostrarPrevia(parseTexto(txt));
      return;
    }
    if (t.closest('[data-importar]') && previa) {
      const b = t.closest('[data-importar]');
      b.disabled = true;
      try {
        const novos = await ctx.api.importarClientes(previa.clientes);
        clientes = [...novos, ...clientes];
        toast(`${novos.length} cliente${novos.length > 1 ? 's' : ''} importado${novos.length > 1 ? 's' : ''}`, 'sucesso');
        previa = null;
        aba = 'fila'; seg = 'sem_autorizacao'; idx = 0; desenhar();
      } catch (err) {
        erro(err);
        // parte pode ter entrado: tira da prévia quem já está no app antes de tentar de novo
        try {
          clientes = await ctx.api.listarClientes();
          const ja = new Set(clientes.map((c) => c.telefone));
          previa.clientes = previa.clientes.filter((c) => !ja.has(c.telefone));
          b.textContent = `Importar os ${previa.clientes.length} que faltam`;
        } catch { /* sem rede: tenta de novo depois */ }
        b.disabled = !previa.clientes.length;
      }
    }
  });
}
