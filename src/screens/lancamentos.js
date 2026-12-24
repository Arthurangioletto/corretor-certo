// Lançamentos: lista, ficha com links e parceria, edição, quem combina.
import { icon } from '../lib/icons.js';
import { esc, diasEntre, fmtData, fmtMoeda, waLink, primeiroNome } from '../lib/util.js';
import { combinar } from '../lib/match.js';
import { skeletons, vazio, abrirSheet, toast, erro, confirmar, linkExt } from '../lib/ui.js';
import { precoLanc } from '../lib/formularios.js';
import { lerReais } from '../lib/negocio.js';

export function chipTabela(validade, agora = new Date()) {
  if (!validade) return '<span class="chip chip-outline">Sem validade da tabela</span>';
  const d = diasEntre(agora, `${validade}T12:00:00-03:00`);
  if (d < 0) return `<span class="chip chip-perigo">${icon('alerta', { size: 14 })}Tabela vencida</span>`;
  if (d === 0) return `<span class="chip chip-alerta">${icon('clock', { size: 14 })}Tabela vence hoje</span>`;
  if (d <= 7) return `<span class="chip chip-alerta">${icon('clock', { size: 14 })}Tabela vence em ${d} dia${d > 1 ? 's' : ''}</span>`;
  return `<span class="chip">Tabela até ${esc(fmtData(`${validade}T12:00:00-03:00`))}</span>`;
}

function waGerente(l, corretor) {
  const txt = `Oi, tudo bem? Aqui é ${primeiroNome(corretor?.nome) || 'o corretor'}${corretor?.creci ? ` (CRECI ${corretor.creci})` : ''}. Pode me mandar a tabela atualizada do ${l.nome}?`;
  return waLink(l.contato_parceria, txt);
}

function cardLanc(l, n) {
  return `<button type="button" class="card lanc-card" data-lanc="${esc(l.id)}">
    <div class="lanc-topo">
      <span class="list-lead">${icon('lancamentos')}</span>
      <div class="grow"><h3 class="card-title ellipsis">${esc(l.nome)}</h3><p class="card-sub ellipsis">${esc([l.bairro, l.construtora].filter(Boolean).join(' · '))}</p></div>
      ${icon('chevron-right', { size: 18, cls: 'muted' })}
    </div>
    <div class="lanc-numeros">
      <div><span class="lanc-rot">A partir de</span><span class="lanc-val num">${esc(l.preco_a_partir ? fmtMoeda(l.preco_a_partir, { compacto: true }) : '—')}</span></div>
      <div><span class="lanc-rot">Entrega</span><span class="lanc-val">${esc(l.entrega || '—')}</span></div>
      <div><span class="lanc-rot">Combinam</span><span class="lanc-val num">${n}</span></div>
    </div>
    <div class="chips">${chipTabela(l.tabela_validade)}${l.tipologias ? `<span class="chip">${esc(l.tipologias)}</span>` : ''}</div>
  </button>`;
}

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Lançamentos', sub: 'Tabelas, books e parcerias' });
  root.innerHTML = `
    <div class="row-between"><p class="text-sm muted" data-resumo>&nbsp;</p><button type="button" class="btn btn-primary" data-novo>${icon('plus', { size: 18 })}Novo lançamento</button></div>
    <div data-lista>${skeletons(3)}</div>`;
  let [lancs, clientes] = await Promise.all([ctx.api.listarLancamentos(), ctx.api.listarClientes()]);
  if (!ctx.vivo()) return;

  const desenhar = () => {
    const el = root.querySelector('[data-lista]');
    const alerta = lancs.filter((l) => l.tabela_validade && diasEntre(new Date(), `${l.tabela_validade}T12:00:00-03:00`) <= 7).length;
    root.querySelector('[data-resumo]').textContent = lancs.length ? `${lancs.length} ativo${lancs.length > 1 ? 's' : ''}${alerta ? ` · ${alerta} tabela${alerta > 1 ? 's' : ''} para atualizar` : ''}` : '';
    el.innerHTML = lancs.length
      ? `<div class="card-grid">${lancs.map((l) => cardLanc(l, combinar(l, clientes).length)).join('')}</div>`
      : vazio({ icone: 'lancamentos', titulo: 'Nenhum lançamento', texto: 'Cadastre os empreendimentos que você vende para achar clientes que combinam.', acao: `<button type="button" class="btn btn-primary" data-novo>${icon('plus', { size: 18 })}Novo lançamento</button>` });
  };
  desenhar();

  const recarregar = async () => { try { lancs = await ctx.api.listarLancamentos(); } catch (e) { erro(e); } if (ctx.vivo()) desenhar(); };

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-novo]')) { editar(ctx, null, recarregar); return; }
    const b = e.target.closest('[data-lanc]');
    if (b) ficha(ctx, lancs.find((l) => l.id === b.dataset.lanc), clientes, recarregar);
  });
}

function ficha(ctx, l, clientes, recarregar) {
  const res = combinar(l, clientes);
  const aut = res.filter((r) => r.cliente.autorizou).length;
  const wa = waGerente(l, ctx.corretor);
  const links = [
    linkExt(l.link_tabela, `${icon('file-text', { size: 18 })}Tabela`, 'btn'),
    linkExt(l.link_book, `${icon('star', { size: 18 })}Book`, 'btn'),
    linkExt(l.link_arquivos, `${icon('external-link', { size: 18 })}Arquivos`, 'btn'),
  ].filter(Boolean).join('');
  const corpo = `
    <div class="stack-sm">
      <p class="text-sm muted">${esc([l.construtora, l.bairro].filter(Boolean).join(' · '))}</p>
      <div class="chips">${chipTabela(l.tabela_validade)}</div>
    </div>
    <dl class="kv">
      <div><dt>A partir de</dt><dd class="num">${esc(l.preco_a_partir ? fmtMoeda(l.preco_a_partir) : '—')}</dd></div>
      <div><dt>Entrega</dt><dd>${esc(l.entrega || '—')}</dd></div>
      <div><dt>Tipologias</dt><dd>${esc(l.tipologias || '—')}</dd></div>
      <div><dt>Comissão</dt><dd>${esc(l.comissao || '—')}</dd></div>
      ${l.detalhes ? `<div class="kv-full"><dt>Detalhes</dt><dd class="pre">${esc(l.detalhes)}</dd></div>` : ''}
      ${l.contato_parceria ? `<div class="kv-full"><dt>Parceria</dt><dd>${esc(l.contato_parceria)}</dd></div>` : ''}
    </dl>
    ${links ? `<div class="btn-group">${links}</div>` : ''}
    ${wa ? `<a class="btn btn-wa btn-block" href="${esc(wa)}" target="_blank" rel="noopener">${icon('whatsapp')}Pedir tabela ao gerente</a>` : ''}
    <div class="card combina-card">
      <div class="row-between"><div><p class="card-title">${res.length} cliente${res.length === 1 ? ' combina' : 's combinam'}</p><p class="card-sub">${aut} ${aut === 1 ? 'autorizou' : 'autorizaram'} · ${res.length - aut} só com pedido de permissão</p></div>
      ${res.length ? `<a class="btn btn-primary btn-sm" href="#/reativacao?lanc=${esc(l.id)}&fila=1" data-fechar>${icon('send', { size: 16 })}Abrir fila</a>` : ''}</div>
      ${res.length ? `<p class="text-sm muted">${esc(res.slice(0, 5).map((r) => r.cliente.nome.split(' ')[0]).join(', '))}${res.length > 5 ? ` e mais ${res.length - 5}` : ''}</p>` : ''}
    </div>`;
  const { dialog, fechar } = abrirSheet(corpo, {
    titulo: l.nome,
    rodape: `<div class="sheet-foot"><button type="button" class="btn btn-danger" data-arquivar>${icon('trash', { size: 18 })}Arquivar</button><button type="button" class="btn btn-primary" data-editar>${icon('edit', { size: 18 })}Editar</button></div>`,
  });
  dialog.addEventListener('click', async (e) => {
    if (e.target.closest('[data-editar]')) { fechar(); editar(ctx, l, recarregar); }
    if (e.target.closest('[data-arquivar]')) {
      fechar();
      if (!(await confirmar(`${l.nome} some da lista e do "imóvel novo". Clientes e visitas continuam.`, { titulo: 'Arquivar lançamento?', ok: 'Arquivar', perigo: true }))) return;
      try { await ctx.api.excluirLancamento(l.id); toast('Lançamento arquivado', 'sucesso'); recarregar(); } catch (err) { erro(err); }
    }
  });
}

function editar(ctx, l, aoSalvar) {
  const v = l || {};
  const f = (id, rot, input, dica = '') => `<div class="field"><label class="field-label" for="${id}">${rot}</label>${input}${dica ? `<p class="field-hint">${dica}</p>` : ''}</div>`;
  const inp = (id, name, extra = '') => `<input id="${id}" name="${name}" class="input" value="${esc(v[name] ?? '')}" ${extra}>`;
  const corpo = `
    ${f('la-nome', 'Nome', inp('la-nome', 'nome', 'required'))}
    <div class="grid-2">
      ${f('la-bairro', 'Bairro', inp('la-bairro', 'bairro', 'placeholder="Moema"'))}
      ${f('la-const', 'Construtora', inp('la-const', 'construtora'))}
      ${f('la-preco', 'A partir de (R$)', `<input id="la-preco" name="preco_a_partir" class="input" inputmode="decimal" placeholder="690 mil" value="${esc(v.preco_a_partir ? fmtMoeda(v.preco_a_partir) : '')}">`)}
      ${f('la-ent', 'Entrega', inp('la-ent', 'entrega', 'placeholder="Dez/2028"'))}
    </div>
    ${f('la-tip', 'Tipologias', inp('la-tip', 'tipologias', 'placeholder="2 e 3 dorms · 68 a 94 m²"'), 'Usado para achar clientes pelo nº de quartos.')}
    ${f('la-det', 'Detalhes', `<textarea id="la-det" name="detalhes" class="textarea" rows="3">${esc(v.detalhes || '')}</textarea>`)}
    ${f('la-tab', 'Link da tabela', inp('la-tab', 'link_tabela', 'type="url" inputmode="url" placeholder="https://"'))}
    ${f('la-val', 'Tabela válida até', `<input id="la-val" name="tabela_validade" type="date" max="2099-12-31" class="input" value="${esc(v.tabela_validade || '')}">`)}
    ${f('la-book', 'Link do book', inp('la-book', 'link_book', 'type="url" inputmode="url" placeholder="https://"'))}
    ${f('la-arq', 'Link dos arquivos (Drive)', inp('la-arq', 'link_arquivos', 'type="url" inputmode="url" placeholder="https://"'))}
    <div class="grid-2">
      ${f('la-parc', 'Contato da parceria', inp('la-parc', 'contato_parceria', 'placeholder="Paula · 11 98888-1234"'), 'Com telefone, vira botão de WhatsApp.')}
      ${f('la-com', 'Comissão', inp('la-com', 'comissao', 'placeholder="4%"'))}
    </div>`;
  abrirSheet(corpo, {
    titulo: l ? 'Editar lançamento' : 'Novo lançamento',
    enviar: 'Salvar',
    onSubmit: async (d) => {
      for (const k of ['link_tabela', 'link_book', 'link_arquivos']) {
        d[k] = String(d[k] || '').trim();
        if (!d[k]) continue;
        if (!/^https?:\/\//i.test(d[k])) d[k] = `https://${d[k]}`;
        let abre = false;
        try { abre = !/\s/.test(d[k]) && new URL(d[k]).hostname.includes('.'); } catch { /* link inválido */ }
        if (!abre) { toast('Confira o link: ele não abre. Cole o endereço completo.', 'alerta'); return false; }
      }
      if (String(d.preco_a_partir || '').trim()) {
        const p = lerReais(d.preco_a_partir, { baixoEmMil: true });
        if (!p || p < 10000) { toast('Não entendi o preço. Exemplo: 690 mil', 'alerta'); return false; }
        d.preco_a_partir = p;
      }
      await ctx.api.salvarLancamento({ ...d, id: v.id, tabela_validade: d.tabela_validade || null });
      toast('Lançamento salvo', 'sucesso');
      aoSalvar?.();
    },
  });
}

export { precoLanc };
