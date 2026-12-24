// Meu mês: comissão fechada e prevista, meta e o que falta preencher. Os números são estimativas do próprio corretor.
import { icon } from '../lib/icons.js';
import { esc, fmtMoeda } from '../lib/util.js';
import { FIN_NOME, comissaoDe, negocioDe, resumoMes, ymDe, lerReais } from '../lib/negocio.js';
import { tempoPrimeiraResposta, fmtMinutos } from '../lib/leads.js';
import { avatar, skeletons, abrirSheet, toast } from '../lib/ui.js';

const CHAVE_META = 'cc-meta-comissao';
const lerMeta = () => { try { return Number(localStorage.getItem(CHAVE_META)) || 0; } catch { return 0; } };
const gravarMeta = (v) => { try { v ? localStorage.setItem(CHAVE_META, String(v)) : localStorage.removeItem(CHAVE_META); } catch { /* sem storage */ } };

const somaMes = (ym, n) => { const [a, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const nomeMes = (ym) => new Date(`${ym}-15T12:00:00-03:00`).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'America/Sao_Paulo' });

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Meu mês', sub: 'Comissão, meta e financiamentos' });
  root.innerHTML = skeletons(3);
  let ym = ymDe();
  const [clientes, lancs] = await Promise.all([ctx.api.listarClientes(), ctx.api.listarLancamentos({ todos: true }).catch(() => [])]);
  let visitas = [];
  if (!ctx.vivo()) return;

  const carregarVisitas = async () => {
    const ini = new Date(`${ym}-01T00:00:00-03:00`);
    const fim = new Date(`${somaMes(ym, 1)}-01T00:00:00-03:00`);
    const pedido = ym;
    let v = [];
    try { v = await ctx.api.listarVisitas({ de: ini, ate: new Date(fim.getTime() - 1) }); } catch { v = []; }
    if (pedido === ym) visitas = v; // clique rápido em outro mês: ignora resposta atrasada
  };

  const desenhar = () => {
    const r = resumoMes(clientes, lancs, ym);
    const meta = lerMeta();
    const total = r.fechado + r.previsto;
    const pctFechado = meta ? Math.min(100, Math.round((r.fechado / meta) * 100)) : 0;
    const pctPrev = meta ? Math.min(100 - pctFechado, Math.round((r.previsto / meta) * 100)) : 0;
    const semValor = clientes.filter((c) => (['visita', 'proposta'].includes(c.etapa) && !negocioDe(c).valor) || (c.etapa === 'vendido' && comissaoDe(c, lancs.find((l) => l.id === c.lancamento_id)) == null));
    const realizadas = visitas.filter((v) => v.status === 'realizada').length;
    const tpr = tempoPrimeiraResposta(clientes);

    root.innerHTML = `
      <div class="painel-mes">
        <button type="button" class="btn-icon btn-outline" data-mes="-1" aria-label="Mês anterior">${icon('chevron-left')}</button>
        <h2 class="painel-mes-nome">${esc(nomeMes(ym))}</h2>
        <button type="button" class="btn-icon btn-outline" data-mes="1" aria-label="Próximo mês">${icon('chevron-right')}</button>
      </div>

      <section class="card stack-sm" aria-labelledby="h-meta">
        <div class="row-between"><h3 class="card-title" id="h-meta">Meta de comissão</h3>${meta ? `<button type="button" class="btn btn-ghost btn-sm" data-meta>${icon('edit', { size: 16 })}Mudar</button>` : ''}</div>
        ${meta ? `
          <p class="painel-grande num">${esc(fmtMoeda(total))} <span class="muted text-base">de ${esc(fmtMoeda(meta))}</span></p>
          <div class="docs-barra painel-barra" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100, Math.round((total / meta) * 100))}" aria-label="Progresso da meta">
            <span class="painel-fechado" style="width:${pctFechado}%"></span><span class="painel-previsto" style="width:${pctPrev}%"></span>
          </div>
          <p class="text-sm muted">Fechado + previsto. ${total >= meta ? 'Meta no bolso, se tudo seguir no ritmo.' : `Faltam ${esc(fmtMoeda(meta - total))}.`}</p>`
          : '<p class="text-sm muted">Defina quanto você quer ganhar de comissão neste mês e acompanhe aqui.</p><button type="button" class="btn btn-soft" data-meta>Definir minha meta</button>'}
      </section>

      <div class="painel-stats">
        <div class="stat-card"><span class="stat-label">Fechado</span><span class="stat-num num">${esc(fmtMoeda(r.fechado))}</span></div>
        <div class="stat-card"><span class="stat-label">Previsto</span><span class="stat-num num">${esc(fmtMoeda(r.previsto))}</span></div>
        <div class="stat-card"><span class="stat-label">Se tudo assinar</span><span class="stat-num num">${esc(fmtMoeda(r.fechado + r.bruto))}</span></div>
      </div>
      <p class="text-xs muted">Previsto = comissão de cada negócio × chance pela etapa do financiamento. É uma estimativa sua, não uma garantia.</p>

      <section class="section" aria-labelledby="h-negocios">
        <div class="section-head"><h3 class="section-title" id="h-negocios">Negócios do mês</h3></div>
        ${r.itens.length ? `<div class="card-grid">${r.itens.map(({ c, n, comissao, vendido, vencida }) => `
          <a class="card card-cliente" href="#/clientes/${esc(c.id)}">
            ${avatar(c.nome)}
            <div class="grow"><span class="cliente-nome">${esc(c.nome)}</span>
              <div class="cliente-meta"><span class="chip ${vendido ? 'chip-sucesso' : ''}">${esc(vendido ? 'Vendido' : (FIN_NOME[n.fin] || 'Sem etapa de financiamento'))}</span>${vencida ? '<span class="chip chip-alerta">Previsão vencida</span>' : ''}</div></div>
            <span class="num painel-valor">${esc(fmtMoeda(comissao))}</span>
          </a>`).join('')}</div>`
          : `<div class="card card-vazio-mini">${icon('wallet', { size: 20 })}<span class="grow">Nenhum negócio previsto para este mês.</span><a class="btn btn-soft btn-sm" href="#/funil">Abrir funil</a></div>`}
      </section>

      ${semValor.length ? `<section class="notice notice-info">${icon('info')}<div class="notice-body">
        <p class="notice-title">${semValor.length} cliente${semValor.length > 1 ? 's' : ''} sem valor ou comissão</p>
        <p class="notice-text">Preencha o valor do imóvel e a sua comissão para entrarem na conta: ${semValor.slice(0, 4).map((c) => `<a href="#/clientes/${esc(c.id)}">${esc(c.nome.split(' ')[0])}</a>`).join(', ')}${semValor.length > 4 ? '…' : ''}.</p>
      </div></section>` : ''}

      <section class="section" aria-labelledby="h-ritmo">
        <div class="section-head"><h3 class="section-title" id="h-ritmo">Seu ritmo</h3></div>
        <div class="painel-stats">
          <div class="stat-card"><span class="stat-label">Visitas feitas no mês</span><span class="stat-num num">${realizadas}</span></div>
          <div class="stat-card"><span class="stat-label">Tempo até o 1º contato (aprox.)</span><span class="stat-num num">${tpr ? esc(fmtMinutos(tpr.mediana)) : '—'}</span></div>
        </div>
        <p class="text-xs muted">${tpr ? `Mediana de ${tpr.amostra} leads dos últimos 30 dias (só quem teve um único toque). ` : 'Aparece quando houver pelo menos 3 leads respondidos. '}Meta boa: menos de 5 minutos.</p>
      </section>`;
  };

  await carregarVisitas();
  if (!ctx.vivo()) return;
  desenhar();

  root.addEventListener('click', async (e) => {
    const mes = e.target.closest('[data-mes]');
    if (mes) { ym = somaMes(ym, Number(mes.dataset.mes)); await carregarVisitas(); if (ctx.vivo()) desenhar(); return; }
    if (e.target.closest('[data-meta]')) {
      const atual = lerMeta();
      abrirSheet(`<div class="field"><label class="field-label" for="meta-v">Quanto quer ganhar de comissão por mês?</label>
        <input id="meta-v" name="meta" class="input" inputmode="decimal" autocomplete="off" placeholder="10.000" value="${atual ? esc(String(atual)) : ''}">
        <p class="field-hint">Fica guardada neste aparelho. Deixe vazio para tirar a meta.</p><p class="field-error" hidden></p></div>`, {
        titulo: 'Meta do mês', enviar: 'Salvar meta',
        onSubmit: async (d) => {
          const txt = String(d.meta || '').trim();
          if (!txt) { gravarMeta(0); toast('Meta removida', 'sucesso'); desenhar(); return; }
          const v = lerReais(txt, { baixoEmMil: true });
          if (!v || v < 100) { toast('Digite um valor, por exemplo 10.000', 'alerta'); return false; }
          gravarMeta(v); toast(`Meta salva: ${fmtMoeda(v)}`, 'sucesso'); desenhar();
        },
      });
    }
  });
}
