// Conta: dados do corretor, tema, avisos, privacidade e sair.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, phone } from '../lib/util.js';
import { toast, erro } from '../lib/ui.js';

const AVISOS = [
  ['qualificado', 'Lead qualificado pelo robô'],
  ['visita_amanha', 'Visita amanhã (confirmar na véspera)'],
  ['sem_resposta', 'Cliente sem resposta há dias'],
  ['resumo_diario', 'Resumo do dia de manhã'],
];

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Conta', voltar: matchMedia('(min-width: 900px)').matches ? null : '#/mais' });
  let c = ctx.corretor;
  try { c = await ctx.api.meuCorretor(); } catch (e) { erro(e); }
  if (!ctx.vivo()) return;
  c = c || {};
  const pref = { qualificado: true, visita_amanha: true, sem_resposta: true, resumo_diario: true, ...(c.avisos_pref || {}) };
  const tema = ctx.tema.atual();
  root.innerHTML = `
    <form class="card stack" data-form novalidate>
      <h2 class="card-title">Seus dados</h2>
      <div class="field"><label class="field-label" for="co-nome">Nome</label><input id="co-nome" name="nome" class="input" autocomplete="name" value="${esc(c.nome || '')}" required><p class="field-hint">Como aparece nas mensagens.</p></div>
      <div class="grid-2">
        <div class="field"><label class="field-label" for="co-creci">CRECI</label><input id="co-creci" name="creci" class="input" value="${esc(c.creci || '')}" placeholder="123456-F"></div>
        <div class="field"><label class="field-label" for="co-wa">Seu WhatsApp</label><input id="co-wa" name="whatsapp" class="input" inputmode="tel" autocomplete="tel" value="${esc(c.whatsapp ? fmtTelefone(c.whatsapp) : '')}" placeholder="(11) 98765-4321"><p class="field-error" hidden>Número incompleto</p></div>
      </div>
      <div><button type="submit" class="btn btn-primary">${icon('check', { size: 18 })}Salvar dados</button></div>
    </form>

    <section class="card stack-sm" aria-labelledby="h-tema">
      <h2 class="card-title" id="h-tema">Tema</h2>
      <div class="segmented" role="group" aria-label="Tema">
        <button type="button" data-tema="light" aria-pressed="${tema === 'light'}">${icon('sun', { size: 16 })}Claro</button>
        <button type="button" data-tema="dark" aria-pressed="${tema === 'dark'}">${icon('moon', { size: 16 })}Escuro</button>
        <button type="button" data-tema="sistema" aria-pressed="${tema === 'sistema'}">Sistema</button>
      </div>
    </section>

    <section class="stack-sm" aria-labelledby="h-avisos">
      <h2 class="section-title" id="h-avisos">Avisos</h2>
      <div class="list">${AVISOS.map(([k, n]) => `<label class="list-item check"><span class="grow">${esc(n)}</span><input class="switch" type="checkbox" role="switch" data-aviso="${k}" ${pref[k] ? 'checked' : ''}></label>`).join('')}</div>
    </section>

    <div class="list">
      <a class="list-item" href="/privacidade.html" target="_blank" rel="noopener"><span class="list-lead">${icon('shield-check')}</span><div class="list-body"><p class="list-title">Privacidade e LGPD</p><p class="list-sub">Como os dados dos clientes são tratados</p></div><span class="list-trail">${icon('external-link', { size: 18 })}</span></a>
      <button type="button" class="list-item" data-sair><span class="list-lead">${icon('log-out')}</span><div class="list-body"><p class="list-title">Sair</p><p class="list-sub">${ctx.api.emDemo() ? 'Fechar a demonstração' : 'Encerrar a sessão neste aparelho'}</p></div></button>
    </div>
    ${ctx.api.emDemo() ? '<p class="text-xs muted">Você está no modo demonstração: nada é salvo de verdade.</p>' : ''}`;

  const form = root.querySelector('[data-form]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const waField = form.elements.whatsapp.closest('.field');
    if (d.whatsapp && !phone(d.whatsapp)) { waField.setAttribute('data-invalido', ''); waField.querySelector('.field-error').hidden = false; form.elements.whatsapp.focus(); return; }
    waField.removeAttribute('data-invalido'); waField.querySelector('.field-error').hidden = true;
    if (!d.nome.trim()) { form.elements.nome.focus(); return; }
    const b = form.querySelector('[type=submit]');
    b.disabled = true;
    try { const novo = await ctx.api.salvarCorretor(d); ctx.setCorretor(novo); toast('Dados salvos', 'sucesso'); } catch (err) { erro(err); } finally { b.disabled = false; }
  });
  root.addEventListener('change', async (e) => {
    const k = e.target.dataset.aviso;
    if (!k) return;
    pref[k] = e.target.checked;
    try { const novo = await ctx.api.salvarCorretor({ avisos_pref: { ...pref } }); ctx.setCorretor(novo); toast('Preferência salva', 'sucesso'); } catch (err) { e.target.checked = !e.target.checked; pref[k] = e.target.checked; erro(err); }
  });
  root.addEventListener('click', async (e) => {
    const t = e.target.closest('[data-tema]');
    if (t) {
      ctx.tema.aplicar(t.dataset.tema);
      root.querySelectorAll('[data-tema]').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      return;
    }
    if (e.target.closest('[data-sair]')) {
      try { await ctx.api.sair(); } catch (err) { erro(err); }
      location.href = location.pathname + '#/login';
      location.reload();
    }
  });
}
