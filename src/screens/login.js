// Login sem senha: e-mail → código de 6 a 8 dígitos. Ou "Ver demonstração".
import { icon, marca } from '../lib/icons.js';
import { esc } from '../lib/util.js';
import * as api from '../data/api.js';

const CHAVE = 'cc-login-pendente';
const VALIDADE = 15 * 60e3;

function pendente() {
  try {
    const p = JSON.parse(localStorage.getItem(CHAVE) || 'null');
    if (p && Date.now() - p.em < VALIDADE && p.email) return p.email;
  } catch { /* */ }
  return null;
}
function guardar(email) { try { localStorage.setItem(CHAVE, JSON.stringify({ email, em: Date.now() })); } catch { /* */ } }
function limpar() { try { localStorage.removeItem(CHAVE); } catch { /* */ } }

export async function render(root, { aoEntrar }) {
  document.title = 'Entrar · Corretor Certo';
  let email = pendente();
  root.innerHTML = `
    <div class="login">
      <div class="login-hero">
        <div class="marca login-marca">${marca(40)}<span>Corretor Certo</span></div>
        <h1 class="login-titulo" tabindex="-1">Seus clientes de lançamento, organizados no celular.</h1>
        <ul class="login-pontos">
          <li>${icon('hoje', { size: 18 })}Quem chamar hoje, com a mensagem pronta</li>
          <li>${icon('calendar-check', { size: 18 })}Visitas com lembrete e rota</li>
          <li>${icon('shield-check', { size: 18 })}Contato só com autorização (LGPD)</li>
        </ul>
      </div>
      <main class="login-card card" id="conteudo">
        <div data-passo></div>
        <div class="login-ou"><span>ou</span></div>
        <button type="button" class="btn btn-block" data-demo>${icon('play', { size: 18 })}Ver demonstração</button>
        <p class="text-xs muted login-rodape">Ao entrar você concorda com a <a href="/privacidade.html" target="_blank" rel="noopener">política de privacidade</a>.</p>
      </main>
    </div>`;
  const passo = root.querySelector('[data-passo]');

  const telaEmail = (msgErro = '') => {
    passo.innerHTML = `
      <form class="stack" novalidate data-f-email>
        <div><h2 class="login-h2">Entrar</h2><p class="text-sm muted">Mandamos um código para o seu e-mail. Sem senha.</p></div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="lg-email">E-mail</label>
          <input id="lg-email" name="email" type="email" class="input" autocomplete="email" inputmode="email" required placeholder="voce@email.com" value="${esc(email || '')}" ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : ''}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('send', { size: 18 })}Receber código</button>
      </form>`;
    const f = passo.querySelector('form');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = f.elements.email.value.trim();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { telaEmail('Digite um e-mail válido.'); passo.querySelector('input').focus(); return; }
      const b = f.querySelector('[type=submit]');
      b.disabled = true; b.textContent = 'Enviando…';
      try {
        await api.entrarEnviarCodigo(v);
        email = v.toLowerCase();
        guardar(email);
        telaCodigo();
      } catch (err) { email = v; telaEmail(err.message || 'Não deu certo. Tente de novo.'); }
    });
  };

  const telaCodigo = (msgErro = '') => {
    passo.innerHTML = `
      <form class="stack" novalidate data-f-codigo>
        <div><h2 class="login-h2">Digite o código</h2><p class="text-sm muted">Enviamos para <strong>${esc(email)}</strong>. Confira também o spam.</p></div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="lg-cod">Código</label>
          <input id="lg-cod" name="codigo" class="input input-codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="8" required placeholder="000000" ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : '<p class="field-hint">De 6 a 8 números. Vale por alguns minutos.</p>'}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('check', { size: 18 })}Entrar</button>
        <div class="row-between"><button type="button" class="btn btn-ghost btn-sm" data-trocar>${icon('back', { size: 16 })}Trocar e-mail</button><button type="button" class="btn btn-ghost btn-sm" data-reenviar>Reenviar código</button></div>
      </form>`;
    const f = passo.querySelector('form');
    const inp = f.elements.codigo;
    inp.focus();
    inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 8); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const cod = inp.value.replace(/\D/g, '');
      if (cod.length < 6) { telaCodigo('O código tem de 6 a 8 números.'); return; }
      const b = f.querySelector('[type=submit]');
      b.disabled = true; b.textContent = 'Entrando…';
      try { await api.entrarConfirmarCodigo(email, cod); limpar(); aoEntrar(); } catch (err) { telaCodigo(err.message || 'Código errado ou vencido.'); }
    });
    f.querySelector('[data-trocar]').addEventListener('click', () => { limpar(); telaEmail(); });
    f.querySelector('[data-reenviar]').addEventListener('click', async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await api.entrarEnviarCodigo(email); guardar(email); b.textContent = 'Código reenviado'; } catch (err) { telaCodigo(err.message); }
    });
  };

  root.querySelector('[data-demo]').addEventListener('click', () => {
    api.ativarDemo();
    aoEntrar();
  });

  if (email) telaCodigo(); else telaEmail();
}
