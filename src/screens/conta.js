// Conta: dados do corretor, tema, avisos, privacidade e sair.
import { icon } from '../lib/icons.js';
import { esc, fmtTelefone, phone } from '../lib/util.js';
import { toast, erro } from '../lib/ui.js';
import { LIMITE_REATIVACAO_MAX } from '../config.js';

const AVISOS = [
  ['qualificado', 'Lead qualificado pelo robô'],
  ['visita_amanha', 'Visita amanhã (confirmar na véspera)'],
  ['sem_resposta', 'Cliente sem resposta há dias'],
  ['resumo_diario', 'Resumo do dia de manhã'],
];

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Conta', voltar: matchMedia('(min-width: 900px)').matches ? null : '#/mais' });
  let c = await ctx.api.meuCorretor(); // se falhar, a tela diz "Não carregou": formulário vazio apagaria CRECI e WhatsApp
  if (!ctx.vivo()) return;
  c = c || {};
  const pref = { qualificado: true, visita_amanha: true, sem_resposta: true, resumo_diario: true, ...(c.avisos_pref || {}) };
  const tema = ctx.tema.atual();
  root.classList.add('main-estreita');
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

    <a class="btn btn-soft" href="#/convites" data-convites hidden>${icon('user-plus', { size: 18 })}Convidar corretores</a>

    ${ctx.api.emDemo() ? '' : `<form class="card stack" data-senha novalidate>
      <h2 class="card-title">Senha de acesso</h2>
      <p class="text-sm muted">Crie uma senha para entrar sem esperar e-mail. Você continua podendo entrar pelo link do e-mail.</p>
      <div class="field"><label class="field-label" for="co-senha">Nova senha</label><input id="co-senha" name="senha" type="password" class="input" autocomplete="new-password" minlength="8" required><p class="field-hint">Mínimo de 8 caracteres.</p><p class="field-error" hidden></p></div>
      <div class="field"><label class="field-label" for="co-senha2">Repita a senha</label><input id="co-senha2" name="senha2" type="password" class="input" autocomplete="new-password" required></div>
      <div><button type="submit" class="btn btn-primary">${icon('check', { size: 18 })}Salvar senha</button></div>
    </form>`}

    ${'Notification' in window ? `<section class="card stack-sm" aria-labelledby="h-notif">
      <h2 class="card-title" id="h-notif">Aviso de lead neste aparelho</h2>
      <p class="text-sm muted">Com o app aberto (mesmo em segundo plano), o celular avisa quando chega um lead novo. Responder em até 5 minutos faz diferença.</p>
      <div data-notif></div>
    </section>` : ''}

    <section class="card stack-sm" aria-labelledby="h-protecao">
      <h2 class="card-title" id="h-protecao">${icon('shield-check', { size: 18 })}Proteção do seu WhatsApp</h2>
      <ul class="text-sm muted lote-dicas-lista">
        <li>No app, é você quem envia cada mensagem, uma conversa por vez. O robô, quando contratado, só responde a quem escreve.</li>
        <li>Há um limite diário (até ${LIMITE_REATIVACAO_MAX}) e uma pausa entre os envios em lote.</li>
        <li>Só recebe oferta quem autorizou. Quem pediu para parar nunca entra em fila.</li>
        <li>Toda mensagem em massa leva o aviso para parar de receber.</li>
      </ul>
    </section>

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

  ctx.api.souAdmin().then((sim) => { if (sim && ctx.vivo()) root.querySelector('[data-convites]').hidden = false; }).catch(() => {});
  const formSenha = root.querySelector('[data-senha]');
  formSenha?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = formSenha.elements;
    const campo = f.senha.closest('.field');
    const erroEl = campo.querySelector('.field-error');
    const falha = (m) => { campo.setAttribute('data-invalido', ''); erroEl.textContent = m; erroEl.hidden = false; f.senha.focus(); };
    if (f.senha.value.length < 8) return falha('A senha precisa ter pelo menos 8 caracteres.');
    if (f.senha.value !== f.senha2.value) return falha('As duas senhas não são iguais.');
    campo.removeAttribute('data-invalido'); erroEl.hidden = true;
    const b = formSenha.querySelector('[type=submit]');
    b.disabled = true;
    try { await ctx.api.definirSenha(f.senha.value); f.senha.value = ''; f.senha2.value = ''; toast('Senha salva. Já pode entrar com ela.'); }
    catch (err) { falha(err.message || 'Não deu certo. Tente de novo.'); }
    finally { b.disabled = false; }
  });

  const form = root.querySelector('[data-form]');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const waField = form.elements.whatsapp.closest('.field');
    if (d.whatsapp && !phone(d.whatsapp)) { waField.setAttribute('data-invalido', ''); waField.querySelector('.field-error').hidden = false; form.elements.whatsapp.focus(); return; }
    waField.removeAttribute('data-invalido'); waField.querySelector('.field-error').hidden = true;
    if (!d.nome.trim()) { toast('Escreva seu nome: ele aparece nas mensagens.', 'alerta'); form.elements.nome.focus(); return; }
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
  const pintarNotif = () => {
    const el = root.querySelector('[data-notif]');
    if (!el) return;
    const p = Notification.permission;
    el.innerHTML = p === 'granted' ? `<span class="chip chip-sucesso">${icon('check', { size: 14 })}Ativado</span>`
      : p === 'denied' ? '<p class="text-sm">Bloqueado no navegador. Libere nas configurações do site para ativar.</p>'
      : `<button type="button" class="btn" data-ativar-notif>${icon('bell', { size: 18 })}Ativar avisos</button>`;
  };
  pintarNotif();
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-ativar-notif]')) { try { await Notification.requestPermission(); } catch { /* */ } pintarNotif(); return; }
    const t = e.target.closest('[data-tema]');
    if (t) {
      ctx.tema.aplicar(t.dataset.tema);
      root.querySelectorAll('[data-tema]').forEach((b) => b.setAttribute('aria-pressed', String(b === t)));
      return;
    }
    if (e.target.closest('[data-sair]')) {
      try { await ctx.api.sair(); } catch (err) { erro(err); }
      history.replaceState(null, '', `${location.pathname}#/login`); // também tira o ?demo
      location.reload();
    }
  });
}
