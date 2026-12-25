// Agenda: visitas por dia (próximos 180 dias ou últimos 30), agendar, confirmar na véspera, mudar status.
import { icon } from '../lib/icons.js';
import { esc, diaChave, fmtDia, fmtData, STATUS_VISITA, diasEntre } from '../lib/util.js';
import { skeletons, vazio, abrirSheet, erro, toast } from '../lib/ui.js';
import { abrirVisita, abrirPosVisita, ligarWhatsApp } from '../lib/formularios.js';
import { cardVisita } from './hoje.js';

const DIA = 864e5;

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Agenda', sub: 'Próximas visitas' });
  let modo = ctx.query.ver === 'passadas' ? 'passadas' : 'proximas';
  root.innerHTML = `
    <div class="row-between agenda-topo">
      <div class="segmented grow" role="group" aria-label="Período">
        <button type="button" data-modo="proximas" aria-pressed="${modo === 'proximas'}">Próximas</button>
        <button type="button" data-modo="passadas" aria-pressed="${modo === 'passadas'}">Passadas</button>
      </div>
      <button type="button" class="btn btn-primary" data-agendar>${icon('calendar-plus', { size: 18 })}<span class="so-desktop">Agendar visita</span><span class="so-mobile">Agendar</span></button>
    </div>
    <div data-lista class="stack-lg agenda-lista">${skeletons(3, 'visita')}</div>`;

  let visitas = [], clientes = [], lancs = [];
  const carregar = async () => {
    const agora = Date.now();
    const inicioHoje = new Date(`${diaChave()}T00:00:00-03:00`).getTime();
    const doModo = modo;
    const filtro = modo === 'proximas' ? { de: new Date(inicioHoje), ate: new Date(agora + 180 * DIA) } : { de: new Date(agora - 30 * DIA), ate: new Date(agora) };
    const r = await Promise.all([ctx.api.listarVisitas(filtro), ctx.api.listarClientes(), ctx.api.listarLancamentos()]);
    if (doModo !== modo) return;
    [visitas, clientes, lancs] = r;
    if (modo === 'passadas') visitas.reverse();
  };
  const desenhar = () => {
    const el = root.querySelector('[data-lista]');
    ctx.appbar({ titulo: 'Agenda', sub: modo === 'proximas' ? 'Próximas visitas' : 'Visitas dos últimos 30 dias' });
    if (!visitas.length) {
      el.innerHTML = modo === 'proximas'
        ? vazio({ icone: 'agenda', titulo: 'Nenhuma visita marcada', texto: 'Quando você ou o robô marcar uma visita, ela aparece aqui.', acao: `<button type="button" class="btn btn-primary" data-agendar>${icon('calendar-plus', { size: 18 })}Agendar visita</button>` })
        : vazio({ icone: 'clock', titulo: 'Sem visitas nos últimos 30 dias' });
      return;
    }
    const porC = Object.fromEntries(clientes.map((c) => [c.id, c]));
    const porL = Object.fromEntries(lancs.map((l) => [l.id, l]));
    const grupos = new Map();
    for (const v of visitas) {
      const k = diaChave(v.quando);
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(v);
    }
    el.innerHTML = [...grupos.entries()].map(([k, vs]) => {
      const d = vs[0].quando;
      const rel = fmtDia(d);
      const semana = fmtData(d, { weekday: 'long' }).replace('-feira', '');
      const titulo = ['Hoje', 'Amanhã', 'Ontem'].includes(rel)
        ? `${rel} <span class="muted">· ${esc(semana)}, ${fmtData(d)}</span>`
        : `${esc(semana.charAt(0).toUpperCase() + semana.slice(1))} <span class="muted">· ${fmtData(d)}</span>`;
      const vesp = diasEntre(new Date(), d) === 1 ? vs.filter((v) => v.status === 'marcada').length : 0;
      return `<section class="section agenda-dia" aria-label="${esc(rel)}">
        <div class="section-head"><h2 class="section-title">${titulo}</h2>${vesp ? `<span class="chip chip-alerta">${vesp} a confirmar</span>` : `<span class="badge">${vs.length}</span>`}</div>
        <div class="card-grid">${vs.map((v) => cardVisita({ ...v, _dia: rel.length <= 7 ? rel : fmtData(v.quando, { weekday: 'short' }).replace('.', '') }, { cliente: porC[v.cliente_id], lancamento: porL[v.lancamento_id], corretor: ctx.corretor, modo: 'agenda' })).join('')}</div>
      </section>`;
    }).join('');
  };

  let pedido = 0; // troca rápida de aba: só vale a última resposta
  const recarregar = async () => {
    root.querySelector('[data-lista]').innerHTML = skeletons(3, 'visita');
    const minha = ++pedido;
    try { await carregar(); } catch (e) {
      if (minha !== pedido || !ctx.vivo()) return;
      erro(e);
      root.querySelector('[data-lista]').innerHTML = vazio({ icone: 'alerta', titulo: 'Não carregou', texto: 'Suas visitas estão guardadas. Confira a internet e tente de novo.', acao: '<button type="button" class="btn btn-primary" data-recarregar>Tentar de novo</button>' });
      return;
    }
    if (minha === pedido && ctx.vivo()) desenhar();
  };
  await carregar();
  if (!ctx.vivo()) return;
  desenhar();

  ligarWhatsApp(root, ctx, { tipoPadrao: 'visita' });
  root.addEventListener('click', async (e) => {
    const t = e.target;
    if (t.closest('[data-recarregar]')) { recarregar(); return; }
    const m = t.closest('[data-modo]');
    if (m) {
      modo = m.dataset.modo;
      root.querySelectorAll('[data-modo]').forEach((b) => b.setAttribute('aria-pressed', String(b === m)));
      history.replaceState(null, '', `#/agenda${modo === 'passadas' ? '?ver=passadas' : ''}`);
      recarregar();
      return;
    }
    if (t.closest('[data-agendar]')) { abrirVisita(ctx, { aoSalvar: recarregar }); return; }
    const op = t.closest('[data-opcoes]');
    if (op) {
      const v = visitas.find((x) => x.id === op.closest('[data-visita]').dataset.visita);
      if (v) opcoesVisita(ctx, v, recarregar, clientes.find((c) => c.id === v.cliente_id), lancs.find((l) => l.id === v.lancamento_id));
    }
  });
}

/** Google Agenda preenchida (abre no app do celular). Sem nome nem telefone do cliente. */
export function linkCalendario(v, lanc) {
  const f = (d) => new Date(d).toISOString().replace(/[-:]|\.\d{3}/g, '');
  const q = new URLSearchParams({ action: 'TEMPLATE', text: `Visita${lanc?.nome ? ` · ${lanc.nome}` : ''}`, dates: `${f(v.quando)}/${f(new Date(v.quando).getTime() + 36e5)}`, location: v.local || '' });
  return `https://calendar.google.com/calendar/render?${q}`;
}

function opcoesVisita(ctx, v, aoMudar, cliente, lanc) {
  const corpo = `<div class="etapas-lista">${Object.entries(STATUS_VISITA).map(([k, s]) => `
    <button type="button" class="etapa-opcao" data-st="${k}" ${v.status === k ? 'aria-current="true"' : ''}><span class="grow">${esc(s.nome === 'A confirmar' ? 'Marcada (a confirmar)' : s.nome)}</span>${v.status === k ? icon('check', { size: 18 }) : ''}</button>`).join('')}
    <button type="button" class="etapa-opcao" data-editar>${icon('edit', { size: 18 })}<span class="grow">Remarcar ou mudar o local</span></button>
    ${new Date(v.quando) > new Date() ? `<a class="etapa-opcao" href="${esc(linkCalendario(v, lanc))}" target="_blank" rel="noopener">${icon('calendar-plus', { size: 18 })}<span class="grow">Pôr no Google Agenda</span></a>` : ''}
  </div>`;
  const { dialog, fechar } = abrirSheet(corpo, { titulo: 'Visita' });
  dialog.addEventListener('click', async (e) => {
    if (e.target.closest('[data-editar]')) { fechar(); abrirVisita(ctx, { visita: v, aoSalvar: aoMudar }); return; }
    const b = e.target.closest('[data-st]');
    if (!b) return;
    fechar();
    if (b.dataset.st === v.status) return;
    try {
      await ctx.api.mudarStatusVisita(v.id, b.dataset.st);
      ctx.api.registrarEvento(v.cliente_id, 'visita', `Visita: ${STATUS_VISITA[b.dataset.st].nome.toLowerCase()}`).catch(() => {});
      toast('Status atualizado', 'sucesso');
      ctx.indicadores();
      aoMudar();
      abrirPosVisita(ctx, { cliente, status: b.dataset.st, aoMudar }); // mesmo próximo passo da tela Hoje
    } catch (err) { erro(err); }
  });
}
