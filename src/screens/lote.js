// Mensagem em lote: escreva uma vez, escolha os clientes e envie um a um, com um toque cada.
// O envio sai do WhatsApp do próprio corretor (assistido) e usa as mesmas travas da Reativação:
// limite por dia, quem não autorizou recebe só o pedido de permissão, quem pediu para parar fica de fora.
import { icon } from '../lib/icons.js';
import { esc, norm, phone, fmtTelefone, waLink, diaChave } from '../lib/util.js';
import { filtrarFila, podeContatar, MODELO_LOTE, VARIAVEIS_LOTE, mensagemLote, resumoLote, interesseDe, prometeCredito, AVISO_CREDITO } from '../lib/mensagens.js';
import { parseTexto, linhasParaClientes } from '../lib/planilha.js';
import { avatar, skeletons, toast, erro, confirmar } from '../lib/ui.js';
import { enviadasHoje, limiteDia, somarEnviada, devolverEnviada, iniciarPausa, restaPausa, pediuHaPouco, marcarPedido, sincronizarLimite, juntarPedidos } from '../lib/limite.js';
import { pedidosValidos } from '../lib/plano.js';
import { registrarOuGuardar, quantosPendentes, conferirCliente } from '../lib/pendentes.js';

const CHAVE_TEXTO = 'cc-lote-texto';
const lerTexto = () => { try { return localStorage.getItem(CHAVE_TEXTO) || MODELO_LOTE; } catch { return MODELO_LOTE; } };
const gravarTexto = (t) => { try { localStorage.setItem(CHAVE_TEXTO, t); } catch { /* sem storage */ } };
const MAX_LINHAS = 150;
// o que falta enviar continua marcado ao voltar (hoje ou amanhã)
const CHAVE_FILA = 'cc-lote-fila';
const lerFila = () => { try { return JSON.parse(localStorage.getItem(CHAVE_FILA)) || []; } catch { return []; } };
const gravarFila = (ids) => { try { ids.length ? localStorage.setItem(CHAVE_FILA, JSON.stringify(ids)) : localStorage.removeItem(CHAVE_FILA); } catch { /* sem storage */ } };

const FILTROS = [
  ['todos', 'Todos'],
  ['autorizaram', 'Autorizaram'],
  ['sem_aut', 'Sem autorização'],
  ['frio', 'Frios'],
  ['interesse', 'Com interesse anotado'],
  ['nunca', 'Nunca contatados'],
];

export async function render(root, ctx) {
  let fase = 'montar';
  let texto = lerTexto();
  let filtro = 'todos';
  let busca = '';
  const sel = new Set();
  let fila = [];
  const enviados = new Set();
  const pulados = new Set();
  const conferidos = new Set(); // clientes relidos do servidor antes do envio
  let timer = null;

  ctx.appbar({ titulo: 'Mensagem em lote', sub: 'Uma mensagem para vários clientes' });
  root.innerHTML = `<div class="stack" data-tela>${skeletons(3)}</div>`;
  let clientes = await ctx.api.listarClientes();
  await sincronizarLimite(ctx.api).catch(() => {}); // conta também o que saiu de outro aparelho
  juntarPedidos(pedidosValidos(clientes, await ctx.api.pedidosAutorizacao().catch(() => [])));
  if (!ctx.vivo()) return;
  const el = root.querySelector('[data-tela]');

  // fora do lote: quem já recebeu hoje, quem já comprou e quem recebeu pedido de autorização há pouco
  const elegiveis = () => {
    const hoje = diaChave();
    const jaHoje = (c) => !!c.ultimo_contato && diaChave(c.ultimo_contato) === hoje;
    return filtrarFila(clientes).filter((c) => podeContatar(c) && c.etapa !== 'vendido' && !jaHoje(c) && !(!c.autorizou && pediuHaPouco(c.id)));
  };
  const passa = (c) => {
    switch (filtro) {
      case 'autorizaram': return !!c.autorizou;
      case 'sem_aut': return !c.autorizou;
      case 'frio': return c.etapa === 'frio';
      case 'interesse': return !!interesseDe(c);
      case 'nunca': return !c.ultimo_contato;
      default: return true;
    }
  };
  const lista = () => {
    const q = norm(busca), qd = busca.replace(/\D/g, '');
    return elegiveis().filter(passa).filter((c) => !q || norm(`${c.nome} ${c.regiao || ''} ${c.observacoes || ''}`).includes(q) || (qd.length >= 3 && String(c.telefone || '').includes(qd)));
  };
  const restoHoje = () => Math.max(0, limiteDia() - enviadasHoje());
  const horarioRuim = () => { const d = new Date(); const h = Number(new Intl.DateTimeFormat('pt-BR', { hour: 'numeric', hourCycle: 'h23', timeZone: 'America/Sao_Paulo' }).format(d)); const dia = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'America/Sao_Paulo' }).format(d); return dia === 'Sat' || dia === 'Sun' || h < 9 || h >= 18; };

  // ---------- MONTAR ----------
  function desenharMontar() {
    fase = 'montar';
    ctx.appbar({ titulo: 'Mensagem em lote', sub: 'Uma mensagem para vários clientes' });
    el.innerHTML = `
      <div class="notice notice-info">${icon('send')}<div class="notice-body">
        <p class="notice-title">Escreva uma vez, mande para vários</p>
        <p class="notice-text">Você toca em Enviar, um por vez. Quem não autorizou recebe só o pedido de permissão.</p>
      </div></div>
      ${horarioRuim() ? `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-title">Fora do horário comercial</p><p class="notice-text">Mensagem fora de hora aumenta bloqueios e denúncias. O melhor é enviar em dia útil, entre 9h e 18h.</p></div></div>` : ''}

      <section class="card stack" aria-labelledby="h-quem">
        <h2 class="card-title" id="h-quem">1. Quem recebe</h2>
        <div class="search">${icon('search', { size: 18 })}<input class="input" type="search" placeholder="Buscar nome, telefone ou interesse" aria-label="Buscar cliente" data-busca value="${esc(busca)}"></div>
        <div class="tabs" role="tablist" aria-label="Filtrar clientes" data-filtros></div>
        <div class="row-between">
          <label class="check"><input type="checkbox" data-todos><span data-todos-txt>Selecionar todos</span></label>
          <span class="text-sm muted" data-contagem></span>
        </div>
        <div class="lote-lista" data-lista></div>
        <details class="lote-colar">
          <summary>${icon('copy', { size: 18 })}Colar números ou uma lista</summary>
          <div class="stack">
            <p class="text-sm muted">Cole telefones, um por linha, ou "nome;telefone". Quem já está no CRM é marcado. Os novos entram sem autorização.</p>
            <textarea class="textarea" rows="4" data-colar placeholder="Maria;11 91234-5678&#10;João;11 98765-4321" aria-label="Números para adicionar"></textarea>
            <button type="button" class="btn" data-adicionar>${icon('plus', { size: 18 })}Adicionar à lista</button>
          </div>
        </details>
      </section>

      <section class="card stack" aria-labelledby="h-msg">
        <h2 class="card-title" id="h-msg">2. Sua mensagem</h2>
        <div class="field">
          <label class="field-label" for="lt-msg">Texto</label>
          <textarea id="lt-msg" class="textarea" rows="6" data-msg>${esc(texto)}</textarea>
          <p class="field-hint">Toque para inserir no texto:</p>
          <div class="lote-vars">${VARIAVEIS_LOTE.map(([v, n]) => `<button type="button" class="lote-var" data-var="${esc(v)}" >${esc(n)}</button>`).join('')}</div>
        </div>
        <div data-resumo></div>
        <div data-previa></div>
      </section>

      <details class="card lote-dicas">
        <summary>${icon('shield-check', { size: 18 })}Como proteger seu número</summary>
        <ul class="lote-dicas-lista">
          <li>No começo, mande poucas por dia (10 a 20). O limite é seu, em "Clientes antigos", "Mudar limite".</li>
          <li>O app deixa uma pausa entre os envios. Não tente acelerar.</li>
          <li>Mude o texto de um dia para o outro. Mensagem idêntica para muita gente é sinal de spam.</li>
          <li>O app inclui o aviso "é só me avisar" para quem não quiser mais receber.</li>
          <li>Mande para quem já teve contato com você. Lista fria dá denúncia.</li>
          <li>Pare se o WhatsApp avisar que a conta está restrita, se vários clientes bloquearem ou perguntarem "quem é você?", ou se as mensagens deixarem de ser entregues.</li>
          <li>Quem responder "parar" ou "não quero" vira "não contatar" na ficha. Nunca mande de novo.</li>
        </ul>
      </details>

      <div class="lote-rodape"><button type="button" class="btn btn-primary btn-lg btn-block" data-comecar>${icon('send', { size: 18 })}<span data-comecar-txt>Começar envio</span></button></div>`;
    pintarFiltros(); pintarLista(); pintarResumo();
  }

  function pintarFiltros() {
    const base = elegiveis();
    const conta = { todos: base.length, autorizaram: base.filter((c) => c.autorizou).length, sem_aut: base.filter((c) => !c.autorizou).length, frio: base.filter((c) => c.etapa === 'frio').length, interesse: base.filter((c) => interesseDe(c)).length, nunca: base.filter((c) => !c.ultimo_contato).length };
    el.querySelector('[data-filtros]').innerHTML = FILTROS
      .filter(([k]) => k === 'todos' || k === filtro || conta[k])
      .map(([k, n]) => `<button type="button" class="tabs-item" role="tab" aria-selected="${k === filtro}" data-f="${esc(k)}">${esc(n)} <span class="badge">${conta[k]}</span></button>`).join('');
  }

  function pintarLista() {
    const l = lista();
    const vis = l.slice(0, MAX_LINHAS);
    el.querySelector('[data-lista]').innerHTML = vis.length
      ? vis.map((c) => `<label class="lote-linha">
          <input type="checkbox" data-sel="${esc(c.id)}" ${sel.has(c.id) ? 'checked' : ''} aria-label="Selecionar ${esc(c.nome)}, ${c.autorizou ? 'autorizou' : 'recebe só o pedido de permissão'}">
          ${avatar(c.nome)}
          <span class="lote-info"><span class="lote-nome">${esc(c.nome)}</span><span class="lote-sub">${esc([fmtTelefone(c.telefone), interesseDe(c).replace(/^ no /, '')].filter(Boolean).join(' · '))}</span></span>
          ${c.autorizou ? '<span class="chip chip-sucesso">Autorizou</span>' : '<span class="chip chip-alerta">Pedir permissão</span>'}
        </label>`).join('') + (l.length > vis.length ? `<p class="text-xs muted lote-mais">Mostrando ${vis.length} de ${l.length}. Use a busca ou os filtros para ver os outros.</p>` : '')
      : '<p class="text-sm muted lote-mais">Nenhum cliente neste filtro.</p>';
    pintarTodos();
  }

  function pintarTodos() {
    const l = lista();
    const marcados = l.filter((c) => sel.has(c.id)).length;
    const todos = el.querySelector('[data-todos]');
    todos.checked = l.length > 0 && marcados === l.length;
    todos.indeterminate = marcados > 0 && marcados < l.length;
    el.querySelector('[data-todos-txt]').textContent = `Selecionar todos (${l.length})`;
    el.querySelector('[data-contagem]').textContent = `${sel.size} selecionado${sel.size === 1 ? '' : 's'}`;
  }

  function pintarResumo() {
    const r = resumoLote(clientes, sel);
    const rest = restoHoje();
    const alvo = el.querySelector('[data-resumo]');
    alvo.innerHTML = r.total
      ? `<div class="notice notice-info">${icon('shield-check')}<div class="notice-body">
          <p class="notice-text"><strong>${r.oferta}</strong> recebe${r.oferta === 1 ? '' : 'm'} a sua mensagem. ${r.pedido ? `<strong>${r.pedido}</strong> ainda não ${r.pedido === 1 ? 'autorizou e recebe' : 'autorizaram e recebem'} só o pedido de permissão.` : ''}</p>
          <p class="text-xs muted">Hoje dá para enviar mais ${rest} (limite de ${limiteDia()}). Mandar muitas de uma vez pode bloquear seu WhatsApp.</p>
        </div></div>`
      : '<p class="text-sm muted">Escolha pelo menos um cliente na lista.</p>';

    // prévia: um que autorizou e um que não, para o corretor ver exatamente o que cada um recebe
    const marcados = elegiveis().filter((c) => sel.has(c.id));
    const exA = marcados.find((c) => c.autorizou) || (marcados.length ? null : { nome: 'Maria', autorizou: true, etapa: 'novo' });
    const exP = marcados.find((c) => !c.autorizou);
    const bolha = (c, rotulo) => {
      const m = mensagemLote(c, texto, { corretor: ctx.corretor });
      return m ? `<p class="lote-bolha-quem">${esc(rotulo)}</p><div class="lote-bolha">${esc(m)}</div>` : '';
    };
    el.querySelector('[data-previa]').innerHTML = [exA && bolha(exA, `Como ${exA.nome.split(' ')[0]} recebe${exA.id ? '' : ' (exemplo)'}`), exP && bolha(exP, `Como ${exP.nome.split(' ')[0]} recebe (ainda não autorizou)`)].filter(Boolean).join('');

    const b = el.querySelector('[data-comecar]');
    b.disabled = r.total === 0;
    el.querySelector('[data-comecar-txt]').textContent = r.total ? `Começar envio (${r.total})` : 'Começar envio';
    pintarTodos();
  }

  // ---------- ENVIAR ----------
  function desenharEnvio() {
    fase = 'enviar';
    const pend = fila.filter((id) => !enviados.has(id) && !pulados.has(id));
    ctx.appbar({ titulo: 'Enviando em lote', sub: `${enviados.size} de ${fila.length} enviadas` });
    const c = clientes.find((x) => x.id === pend[0]);
    const pct = fila.length ? Math.round(((enviados.size + pulados.size) / fila.length) * 100) : 0;
    const env = enviadasHoje(), lim = limiteDia(), cheio = env >= lim;
    const esperando = !cheio && restaPausa() > 0;
    clearInterval(timer);

    if (!c) {
      el.innerHTML = `<div class="card stack lote-fim">
        <h2 class="card-title">Pronto!</h2>
        <p class="text-sm">${enviados.size} ${enviados.size === 1 ? 'mensagem enviada' : 'mensagens enviadas'}${pulados.size ? ` e ${pulados.size} pulada${pulados.size === 1 ? '' : 's'}` : ''}. ${quantosPendentes() ? `${quantosPendentes()} ainda sem registro por falta de internet: o app registra sozinho quando a rede voltar.` : 'Cada envio ficou registrado na ficha do cliente.'}</p>
        <div class="btn-group"><a class="btn btn-primary" href="#/hoje">Voltar ao Hoje</a><button type="button" class="btn" data-novo>Novo lote</button></div>
      </div>`;
      return;
    }
    const final = mensagemLote(c, texto, { corretor: ctx.corretor });
    const href = final ? waLink(c.telefone, final) : null;
    el.innerHTML = `
      <div class="card stack">
        <div class="row-between"><span class="text-sm"><strong class="num">${enviados.size}</strong> de <span class="num">${fila.length}</span> deste lote</span>
          <button type="button" class="btn btn-ghost btn-sm" data-parar>Voltar e editar</button></div>
        <div class="progress" role="progressbar" aria-label="Progresso do lote" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="--valor:${pct}%"></span></div>
        <p class="text-xs muted">Hoje: ${env} de ${lim} mensagens. Envie com calma para proteger seu número.</p>
      </div>
      <article class="card reat-card" data-cliente="${esc(c.id)}">
        <div class="row reat-quem">
          ${avatar(c.nome)}
          <div class="grow">
            <a class="cliente-nome cliente-link" href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>
            <div class="cliente-meta">${c.autorizou ? `<span class="chip chip-sucesso">${icon('check', { size: 14 })}Autorizou</span>` : '<span class="chip chip-alerta">Pedido de permissão</span>'}<span class="text-xs muted">${esc(fmtTelefone(c.telefone))}</span></div>
          </div>
        </div>
        <div class="lote-bolha">${esc(final || '')}</div>
        ${cheio ? `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-title">Limite do dia atingido</p><p class="notice-text">Continue amanhã para proteger seu número. Os que faltam continuam marcados quando você voltar.</p></div></div>`
          : esperando ? `<button type="button" class="btn btn-lg btn-block" disabled data-espera>${icon('clock', { size: 18 })}Próximo libera em <span data-seg></span> s</button><p class="text-xs muted">Uma pausa entre os envios protege seu número.</p>`
          : !conferidos.has(c.id) ? '<button type="button" class="btn btn-lg btn-block" disabled>Conferindo o cliente…</button>'
          : href ? `<a class="btn btn-wa btn-lg btn-block" href="${esc(href)}" target="_blank" rel="noopener" data-enviar>${icon('whatsapp')}Enviar no WhatsApp</a>` : ''}
        <div class="btn-group">
          <button type="button" class="btn" data-pular>${icon('chevron-right', { size: 18 })}Pular</button>
        </div>
      </article>`;
    if (esperando) contagem();
    // o cliente pode ter pedido para parar em outro aparelho ou no robô: confere antes de liberar
    if (!conferidos.has(c.id)) {
      conferirCliente(ctx.api, c).then(() => {
        if (conferidos.has(c.id)) return;
        conferidos.add(c.id);
        if (!podeContatar(c)) pulados.add(c.id);
        if (ctx.vivo() && fase === 'enviar') desenharEnvio();
      });
    }
  }

  function contagem() {
    const btn = el.querySelector('[data-espera]');
    if (!btn) return;
    const tick = () => {
      const seg = Math.ceil(restaPausa() / 1000);
      if (!ctx.vivo() || fase !== 'enviar') { clearInterval(timer); return; }
      if (seg <= 0) { clearInterval(timer); desenharEnvio(); return; }
      const alvo = btn.querySelector('[data-seg]');
      if (alvo) alvo.textContent = String(seg);
    };
    tick();
    timer = setInterval(tick, 500);
  }

  // ---------- eventos ----------
  const inserirVar = (v) => {
    const ta = el.querySelector('[data-msg]');
    const a = ta.selectionStart ?? ta.value.length, b = ta.selectionEnd ?? ta.value.length;
    ta.value = ta.value.slice(0, a) + v + ta.value.slice(b);
    ta.focus(); ta.setSelectionRange(a + v.length, a + v.length);
    texto = ta.value; pintarResumo();
  };

  root.addEventListener('input', (e) => {
    if (e.target.matches('[data-busca]')) { busca = e.target.value; pintarLista(); }
    if (e.target.matches('[data-msg]')) { texto = e.target.value; pintarResumo(); }
  });
  root.addEventListener('change', (e) => {
    if (e.target.matches('[data-sel]')) {
      if (e.target.checked) sel.add(e.target.dataset.sel); else sel.delete(e.target.dataset.sel);
      pintarResumo();
    }
    if (e.target.matches('[data-todos]')) {
      const l = lista();
      if (e.target.checked) l.forEach((c) => sel.add(c.id)); else l.forEach((c) => sel.delete(c.id));
      pintarLista(); pintarResumo();
    }
  });

  root.addEventListener('click', async (e) => {
    const t = e.target;
    const f = t.closest('[data-f]');
    if (f) { filtro = f.dataset.f; pintarFiltros(); pintarLista(); return; }
    const v = t.closest('[data-var]');
    if (v) { inserirVar(v.dataset.var); return; }

    if (t.closest('[data-adicionar]')) {
      const txt = el.querySelector('[data-colar]').value.trim();
      if (!txt) { toast('Cole os números primeiro', 'alerta'); return; }
      const rows = parseTexto(txt);
      const tels = new Set();
      for (const r of rows) for (const cel of r) { const p = phone(cel); if (p) tels.add(p); }
      if (!tels.size) { toast('Não achei telefones no texto', 'alerta'); return; }
      const b = t.closest('[data-adicionar]');
      b.disabled = true;
      try {
        let achados = 0;
        for (const c of elegiveis()) if (tels.has(phone(c.telefone))) { sel.add(c.id); achados++; }
        const bloqueados = clientes.filter((c) => c.etapa === 'nao_contatar' && tels.has(phone(c.telefone))).length;
        const novos = linhasParaClientes(rows, { existentes: clientes }).clientes;
        const criados = novos.length ? await ctx.api.importarClientes(novos) : [];
        if (criados.length) { clientes = [...criados, ...clientes]; criados.forEach((c) => sel.add(c.id)); }
        filtro = 'todos'; busca = '';
        el.querySelector('[data-colar]').value = '';
        el.querySelector('[data-busca]').value = '';
        pintarFiltros(); pintarLista(); pintarResumo();
        toast(`${achados} já ${achados === 1 ? 'estava' : 'estavam'} no CRM · ${criados.length} novo${criados.length === 1 ? '' : 's'} (sem autorização)${bloqueados ? ` · ${bloqueados} ${bloqueados === 1 ? 'pediu para não ser contatado e ficou' : 'pediram para não ser contatados e ficaram'} de fora` : ''}`, 'sucesso');
      } catch (err) { erro(err); } finally { b.disabled = false; }
      return;
    }

    if (t.closest('[data-comecar]')) {
      const ids = elegiveis().filter((c) => sel.has(c.id));
      const r = resumoLote(clientes, sel);
      if (!ids.length) return;
      if (r.oferta > 0 && !texto.trim()) { toast('Escreva a mensagem primeiro', 'alerta'); el.querySelector('[data-msg]').focus(); return; }
      if (r.oferta > 0 && prometeCredito(texto)) { toast(AVISO_CREDITO, 'alerta', { duracao: 7000 }); el.querySelector('[data-msg]').focus(); return; }
      const rest = restoHoje();
      if (ids.length > rest) {
        const ok = await confirmar(`Você escolheu ${ids.length}, mas pelo seu limite de hoje dá para enviar mais ${rest}. Pode começar e continuar amanhã com o resto. Mandar muitas mensagens de uma vez pode bloquear seu WhatsApp.`, { titulo: 'Passa do limite de hoje', ok: 'Começar mesmo assim' });
        if (!ok) return;
      }
      gravarTexto(texto);
      fila = ids.map((c) => c.id); enviados.clear(); pulados.clear(); conferidos.clear();
      gravarFila(fila);
      desenharEnvio();
      return;
    }

    const card = t.closest('[data-cliente]');
    if (card && t.closest('[data-enviar]')) {
      const c = clientes.find((x) => x.id === card.dataset.cliente);
      if (!c || enviados.has(c.id) || enviadasHoje() >= limiteDia() || restaPausa() > 0 || !podeContatar(c)) { e.preventDefault(); desenharEnvio(); return; }
      somarEnviada();
      enviados.add(c.id);
      iniciarPausa(ctx.api.emDemo());
      if (!c.autorizou) marcarPedido(c.id);
      gravarFila(fila.filter((id) => !enviados.has(id) && !pulados.has(id)));
      try {
        const { antes, pendente } = await registrarOuGuardar(ctx.api, c.id, c.autorizou ? { tipo: 'lote', detalhe: 'Mensagem em lote no WhatsApp' } : { tipo: 'autorizacao' });
        c.ultimo_contato = new Date().toISOString();
        if (pendente) toast('Sem conexão: o contato será registrado quando a internet voltar.', 'alerta', { duracao: 9000 });
        else toast('Registrado · próximo', 'sucesso', {
          topo: true,
          desfazer: async () => {
            await ctx.api.desfazerContato(c.id, antes);
            c.ultimo_contato = antes.ultimo_contato; enviados.delete(c.id); devolverEnviada(); if (!c.autorizou) marcarPedido(c.id, 0);
            if (ctx.vivo() && fase === 'enviar') desenharEnvio();
          },
        });
      } catch (err) { erro(err); }
      if (ctx.vivo() && fase === 'enviar') setTimeout(desenharEnvio, 250);
      return;
    }
    if (card && t.closest('[data-pular]')) { pulados.add(card.dataset.cliente); gravarFila(fila.filter((id) => !enviados.has(id) && !pulados.has(id))); desenharEnvio(); return; }
    if (t.closest('[data-parar]')) { clearInterval(timer); enviados.forEach((id) => sel.delete(id)); desenharMontar(); return; }
    if (t.closest('[data-novo]')) { gravarFila([]); sel.clear(); fila = []; enviados.clear(); pulados.clear(); desenharMontar(); }
  });

  { const ok = new Set(elegiveis().map((c) => c.id)); lerFila().forEach((id) => { if (ok.has(id)) sel.add(id); }); }
  desenharMontar();
}
