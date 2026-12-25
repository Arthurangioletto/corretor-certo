// Captura rápida: cole uma conversa do WhatsApp, um lead de portal ou um anúncio e o app preenche o cliente.
// Tudo é lido no próprio aparelho (sem IA, sem custo). O corretor revisa e salva.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, phone } from '../lib/util.js';
import { lerLead, pediuParar } from '../lib/captura.js';
import { abrirCliente } from '../lib/formularios.js';
import { toast, erro } from '../lib/ui.js';

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Colar conversa', sub: 'O app lê e preenche o cliente' });
  let lancs = [];
  ctx.api.listarLancamentos().then((l) => { lancs = l; }).catch(() => { /* opcional: a tela não espera */ });

  let inicial = String(ctx.query.texto || '').slice(0, 20000);
  if (inicial) history.replaceState(null, '', `${location.pathname}${location.search}#/captura`); // não deixa a conversa no histórico
  try { // texto vindo do "Compartilhar" do celular (guardado só na sessão, fora da URL)
    const comp = sessionStorage.getItem('cc-compartilhado');
    if (comp) { inicial = inicial || comp; sessionStorage.removeItem('cc-compartilhado'); }
  } catch { /* sem storage */ }
  root.classList.add('main-estreita');
  root.innerHTML = `
    <div class="notice notice-info">${icon('whatsapp')}<div class="notice-body">
      <p class="notice-title">Cole e pronto</p>
      <p class="notice-text">Copie a mensagem do cliente no WhatsApp e toque em Colar. Também serve conversa exportada ou lead de portal. Você confere antes de salvar.</p>
    </div></div>
    <button type="button" class="btn btn-primary btn-lg btn-block" data-colar>${icon('copy', { size: 18 })}Colar do celular</button>
    <div class="field">
      <label class="field-label" for="cap-txt">Texto do cliente</label>
      <textarea id="cap-txt" class="textarea captura-txt" rows="7" data-txt placeholder="Ou cole aqui…">${esc(inicial)}</textarea>
    </div>
    <button type="button" class="btn btn-soft btn-lg btn-block" data-ler>${icon('check', { size: 18 })}Ler e preencher</button>
    <div data-achou></div>
    <a class="btn btn-ghost btn-block" href="#/conversas">${icon('whatsapp', { size: 18 })}Trazer todas as conversas de uma vez</a>
    <p class="text-sm muted">A leitura é feita no aparelho; o cadastro só é gravado quando você salvar. O cliente entra sem autorização: antes de oferecer imóvel, peça permissão.</p>`;

  const txt = root.querySelector('[data-txt]');
  const achou = root.querySelector('[data-achou]');

  const ler = (cliente = '') => {
    const t = txt.value.trim();
    if (t.length < 5) { toast('Cole um texto primeiro', 'alerta'); txt.focus(); return; }
    const { campos, achados, mensagens, desconhecido, nomes } = lerLead(t, { corretor: ctx.corretor, lancamentos: lancs, cliente });
    const uteis = achados.length > 0;
    if (desconhecido && nomes.length > 1) {
      achou.innerHTML = `<div class="card stack-sm"><p class="card-title">Quem é o cliente?</p><p class="text-sm muted">Toque no nome dele para o app ler a conversa certa.</p>
        ${nomes.map((n) => `<button type="button" class="btn btn-soft btn-block" data-quem="${esc(n)}">${icon('user', { size: 18 })}${esc(n)}</button>`).join('')}</div>`;
    } else if (!uteis) {
      achou.innerHTML = `<div class="notice notice-alerta">${icon('alerta')}<div class="notice-body"><p class="notice-title">Não achei nome nem telefone</p><p class="notice-text">Você ainda pode salvar e preencher na mão.</p><div class="notice-actions"><button type="button" class="btn btn-sm" data-abrir>Abrir cadastro</button></div></div></div>`;
    } else {
      const chips = achados.map((a) => `<span class="chip chip-sucesso">${icon('check', { size: 14 })}${esc(a)}</span>`).join('');
      const resumo = [
        campos.nome && `<strong>${esc(campos.nome)}</strong>`,
        campos.telefone && esc(fmtTelefone(campos.telefone)),
        campos.regiao && esc(campos.regiao),
        campos.quartos && `${campos.quartos} dorm.`,
        campos.faixa_valor && esc(campos.faixa_valor),
      ].filter(Boolean).join(' · ');
      achou.innerHTML = `<div class="card stack-sm captura-achou">
        <p class="card-title">Encontrei${mensagens ? ` (em ${mensagens} mensagens)` : ''}</p>
        <div class="captura-chips">${chips}</div>
        <p class="text-sm">${resumo}</p>
        ${!campos.nome || !campos.telefone ? `<p class="text-sm">Falta só ${!campos.nome && !campos.telefone ? 'o nome e o WhatsApp' : !campos.nome ? 'o nome' : 'o WhatsApp'}.</p>` : ''}
        ${desconhecido ? '<p class="text-sm muted">Não deu para saber quem é o cliente na conversa, então deixei nome e telefone para você preencher.</p>' : ''}
        <button type="button" class="btn btn-primary" data-abrir>${icon('user-plus', { size: 18 })}Revisar e salvar</button>
      </div>`;
    }
    achou.dataset.campos = JSON.stringify(campos);
    achou.querySelector('[data-abrir], [data-quem]')?.focus({ preventScroll: true });
    if (pediuParar(t)) achou.insertAdjacentHTML('afterbegin', `<div class="notice notice-alerta">${icon('ban')}<div class="notice-body"><p class="notice-title">Parece um pedido para parar</p><p class="notice-text">Se o cliente pediu para não receber mensagens, não cadastre para oferta. Se ele já está no app, marque "Não contatar" na ficha.</p></div></div>`);
    achou.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  };

  txt.addEventListener('input', () => { achou.innerHTML = ''; delete achou.dataset.campos; }); // texto mudou: ler de novo
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ler]')) { ler(); return; }
    const quem = e.target.closest('[data-quem]');
    if (quem) { ler(quem.dataset.quem); return; }
    if (e.target.closest('[data-colar]')) {
      try { const t = await navigator.clipboard.readText(); if (t) { txt.value = t; ler(); } else toast('A área de transferência está vazia', 'alerta'); }
      catch { toast('Não deu para colar sozinho. Segure no campo e toque em Colar.', 'alerta'); }
      return;
    }
    if (e.target.closest('[data-abrir]')) {
      let campos = {};
      try { campos = JSON.parse(achou.dataset.campos || '{}'); } catch { /* vazio */ }
      try {
        // mesmo telefone já no CRM: abre a ficha em vez de duplicar (e respeita quem pediu para não ser contatado)
        const tel = phone(campos.telefone);
        const existente = tel ? (await ctx.api.listarClientes()).find((c) => phone(c.telefone) === tel) : null;
        if (existente) {
          if (existente.etapa === 'nao_contatar') { toast(`${existente.nome} pediu para não ser contatado. Nada foi criado.`, 'alerta'); return; }
          toast(`${existente.nome} já está no CRM`, 'sucesso');
          location.hash = `#/clientes/${existente.id}`;
          return;
        }
        await abrirCliente(ctx, { cliente: campos, aoSalvar: (c) => { location.hash = `#/clientes/${c.id}`; } });
      } catch (err) { erro(err); }
    }
  });
  if (inicial) ler();
}
