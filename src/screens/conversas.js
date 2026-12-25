// Trazer do WhatsApp: busca as conversas pela via oficial, mostra quem parece cliente e o corretor confirma.
// O app só lê. Não envia mensagem, e o texto das conversas não é gravado.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, fmtRelativo } from '../lib/util.js';
import { montarLista } from '../lib/conversas.js';
import { toast, erro, vazio } from '../lib/ui.js';

const MAX_PAGINAS = 100; // 1.000 conversas por busca

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Trazer do WhatsApp', sub: 'Suas conversas viram clientes' });
  root.classList.add('main-estreita');
  let itens = [];
  const sel = new Set();
  let buscando = false;

  const inicio = () => {
    root.innerHTML = `
      <div class="notice notice-info">${icon('whatsapp')}<div class="notice-body">
        <p class="notice-title">Sem copiar e colar</p>
        <p class="notice-text">O app lê suas conversas pela ligação oficial do WhatsApp Business e mostra quem parece cliente. Você escolhe quem entra.</p>
      </div></div>
      <button type="button" class="btn btn-primary btn-lg btn-block" data-buscar>${icon('search', { size: 18 })}Buscar minhas conversas</button>
      <div class="stack" data-saida aria-live="polite"></div>
      <ul class="lote-dicas-lista text-sm muted">
        <li>O app só lê. Nenhuma mensagem é enviada.</li>
        <li>O texto das conversas não fica guardado: só nome, telefone e o que o cliente procura.</li>
        <li>Todos entram sem autorização. Antes de oferecer imóvel, peça permissão.</li>
      </ul>`;
  };
  inicio();
  const saida = () => root.querySelector('[data-saida]');

  const buscar = async (b) => {
    if (buscando) return;
    buscando = true; b.disabled = true;
    const tudo = [];
    let cursor = null, falhou = false;
    try {
      for (let i = 0; i < MAX_PAGINAS; i++) {
        saida().innerHTML = `<p class="text-sm" role="status">Lendo suas conversas… ${tudo.length ? `${tudo.length} até agora` : ''}</p>`;
        const r = await ctx.api.lerConversas(cursor);
        if (!ctx.vivo()) return;
        if (r.estado === 'sem_numero' || r.estado === 'desligado') { naoLigado(); return; }
        tudo.push(...(r.conversas || []));
        cursor = r.proximo;
        if (!cursor) break;
      }
    } catch (e) { if (!ctx.vivo()) return; erro(e); falhou = true; } finally { buscando = false; b.disabled = false; }
    if (falhou && !tudo.length) { saida().innerHTML = ''; return; }
    try {
      const [clientes, lancs] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarLancamentos().catch(() => [])]);
      if (!ctx.vivo()) return;
      const r = montarLista(tudo, clientes, { corretor: ctx.corretor, lancamentos: lancs });
      itens = r.itens;
      sel.clear();
      itens.forEach((x, i) => { if (x.provavel) sel.add(i); });
      mostrar(r, falhou);
    } catch (e) { erro(e); saida().innerHTML = ''; }
  };

  const naoLigado = () => {
    saida().innerHTML = `<div class="notice notice-alerta">${icon('info')}<div class="notice-body">
      <p class="notice-title">Seu WhatsApp ainda não está ligado</p>
      <p class="notice-text">Para o app ler as conversas, seu número precisa estar no WhatsApp Business e ligado pela via oficial da Meta. Você continua usando o WhatsApp no celular normalmente.</p>
      <div class="notice-actions"><a class="btn btn-sm" href="#/ajuda">Falar com o suporte</a><a class="btn btn-sm" href="#/captura">Colar uma conversa</a></div>
    </div></div>`;
  };

  const linha = (x, i) => {
    const c = x.cliente;
    const quer = [c.regiao, c.faixa_valor, c.quartos && `${c.quartos} dorm.`, c.fgts && 'FGTS'].filter(Boolean).join(' · ');
    return `<label class="lote-linha"><input type="checkbox" data-i="${i}" ${sel.has(i) ? 'checked' : ''} aria-label="Trazer ${esc(c.nome)}">
      <span class="lote-info"><strong>${esc(c.nome)}</strong><span class="text-xs muted">${esc(fmtTelefone(c.telefone))}${c.ultimo_contato ? ` · ${esc(fmtRelativo(c.ultimo_contato))}` : ''}</span>${quer ? `<span class="text-xs">${esc(quer)}</span>` : ''}</span>
      ${x.parou ? '<span class="chip chip-perigo">Pediu para parar</span>' : ''}</label>`;
  };
  const botao = () => { const b = root.querySelector('[data-trazer]'); if (b) { b.disabled = !sel.size; b.textContent = sel.size ? `Trazer ${sel.size} ${sel.size === 1 ? 'cliente' : 'clientes'}` : 'Escolha quem trazer'; } };

  const mostrar = (r, parcial) => {
    const avisoParar = r.pararam?.length ? `<div class="notice notice-alerta">${icon('ban')}<div class="notice-body"><p class="notice-title">${r.pararam.length === 1 ? '1 cliente parece ter pedido' : `${r.pararam.length} clientes parecem ter pedido`} para parar</p><p class="notice-text">Abra a ficha e marque "Não contatar mais": ${r.pararam.slice(0, 10).map((c) => `<a href="#/clientes/${esc(c.id)}">${esc(c.nome)}</a>`).join(', ')}.</p></div></div>` : '';
    if (!itens.length) {
      saida().innerHTML = avisoParar + vazio({ icone: 'check-circle', titulo: 'Nada novo', texto: r.jaNoApp ? `${r.jaNoApp} ${r.jaNoApp === 1 ? 'conversa já está' : 'conversas já estão'} no app.` : 'Não encontrei conversas com mensagens de clientes.' });
      return;
    }
    const sim = itens.map((x, i) => [x, i]).filter(([x]) => x.provavel), nao = itens.map((x, i) => [x, i]).filter(([x]) => !x.provavel);
    saida().innerHTML = `${avisoParar}
      ${parcial ? `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-text">A internet caiu no meio. Estas são as conversas lidas até aqui; depois você pode buscar de novo.</p></div></div>` : ''}
      <section class="card stack-sm">
        <h2 class="card-title">${sim.length} ${sim.length === 1 ? 'parece cliente' : 'parecem clientes'}</h2>
        ${r.jaNoApp ? `<p class="text-sm muted">${r.jaNoApp} ${r.jaNoApp === 1 ? 'conversa já estava' : 'conversas já estavam'} no app e ${r.jaNoApp === 1 ? 'ficou' : 'ficaram'} de fora.</p>` : ''}
        ${sim.length ? `<div class="lote-lista">${sim.map(([x, i]) => linha(x, i)).join('')}</div>` : '<p class="text-sm muted">Nenhuma conversa fala de imóvel.</p>'}
      </section>
      ${nao.length ? `<details class="card secao"><summary><h3 class="card-title">Talvez não sejam clientes</h3><span class="chip">${nao.length}</span></summary><div class="lote-lista">${nao.map(([x, i]) => linha(x, i)).join('')}</div></details>` : ''}
      <button type="button" class="btn btn-primary btn-lg btn-block" data-trazer></button>`;
    botao();
  };

  root.addEventListener('change', (e) => {
    const i = e.target.dataset?.i;
    if (i == null) return;
    if (e.target.checked) sel.add(Number(i)); else sel.delete(Number(i));
    botao();
  });
  root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-buscar]');
    if (b) { buscar(b); return; }
    const t = e.target.closest('[data-trazer]');
    if (!t || t.disabled) return;
    t.disabled = true;
    try {
      const novos = await ctx.api.importarClientes([...sel].map((i) => itens[i].cliente));
      const parados = novos.filter((c) => c.etapa === 'nao_contatar').length;
      if (!ctx.vivo()) return;
      root.innerHTML = vazio({ icone: 'check-circle', titulo: `${novos.length} ${novos.length === 1 ? 'cliente trazido' : 'clientes trazidos'}`,
        texto: `Entraram sem autorização. O próximo passo é pedir permissão, com calma.${parados ? ` ${parados} ${parados === 1 ? 'tinha pedido' : 'tinham pedido'} para parar e ${parados === 1 ? 'ficou' : 'ficaram'} em "Não contatar".` : ''}`,
        acao: `<a class="btn btn-primary" href="#/reativacao?seg=sem_autorizacao">Pedir autorização</a><a class="btn btn-ghost" href="#/clientes">Ver clientes</a>` });
      toast('Clientes no app', 'sucesso');
    } catch (err) { erro(err); t.disabled = false; }
  });
}
