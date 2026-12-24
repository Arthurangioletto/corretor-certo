// Login: e-mail → link (ou código) enviado por e-mail, ou e-mail + senha (criada na Conta). Ou "Ver demonstração".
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
        <h1 class="login-titulo" tabindex="-1">Saiba quem chamar hoje e não esqueça nenhum cliente.</h1>
        <p class="login-resumo">O CRM do corretor autônomo, do primeiro contato à comissão.</p>
        <ul class="login-pontos">
          <li>${icon('hoje', { size: 18 })}Lista do dia com mensagem pronta</li>
          <li>${icon('calendar-check', { size: 18 })}Visitas, lançamentos e comissão juntos</li>
          <li>${icon('shield-check', { size: 18 })}Oferta só para quem autorizou (LGPD)</li>
        </ul>
      </div>
      <main class="login-card card" id="conteudo">
        <div data-passo></div>
        <div class="login-ou"><span>ou</span></div>
        <button type="button" class="btn btn-soft btn-block" data-demo>${icon('play', { size: 18 })}Ver demonstração, sem cadastro</button>
        <p class="text-xs muted login-rodape">Ao entrar você concorda com a <a href="/privacidade.html" target="_blank" rel="noopener">política de privacidade</a>.</p>
        <p class="login-links"><a href="/sobre.html">Quem somos</a><a href="#/ajuda">Ajuda</a></p>
      </main>
    </div>`;
  const passo = root.querySelector('[data-passo]');

  const telaEmail = (msgErro = '') => {
    passo.innerHTML = `
      <form class="stack" novalidate data-f-email>
        <div><h2 class="login-h2">Entrar</h2><p class="text-sm muted">Mandamos um link para o seu e-mail. É só tocar nele para entrar.</p></div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="lg-email">E-mail</label>
          <input id="lg-email" name="email" type="email" class="input" autocomplete="email" inputmode="email" required placeholder="voce@email.com" value="${esc(email || '')}" ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : ''}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('send', { size: 18 })}Receber link de acesso</button>
        <div class="login-alt"><button type="button" class="btn" data-senha>Usar senha</button><button type="button" class="btn" data-criar>Primeiro acesso</button></div>
      </form>`;
    const f = passo.querySelector('form');
    f.querySelector('[data-senha]').addEventListener('click', () => { email = f.elements.email.value.trim() || email; telaSenha(); });
    f.querySelector('[data-criar]').addEventListener('click', () => { email = f.elements.email.value.trim() || email; telaCriar(); });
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
        <div><h2 class="login-h2">Confira seu e-mail</h2><p class="text-sm muted">Enviamos para <strong>${esc(email)}</strong>. Toque no link do e-mail para entrar. Confira também o spam. Se o e-mail trouxer um código, digite abaixo.</p></div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="lg-cod">Código</label>
          <input id="lg-cod" name="codigo" class="input input-codigo" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="8" placeholder="000000" ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : '<p class="field-hint">Só se o e-mail trouxer um código de 6 a 8 números.</p>'}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('check', { size: 18 })}Entrar</button>
        <div class="row-between"><button type="button" class="btn btn-ghost btn-sm" data-trocar>${icon('back', { size: 16 })}Trocar e-mail</button><button type="button" class="btn btn-ghost btn-sm" data-reenviar>Reenviar link</button></div>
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
      try { await api.entrarEnviarCodigo(email); guardar(email); b.textContent = 'Link reenviado'; } catch (err) { telaCodigo(err.message); }
    });
  };

  const telaSenha = (msgErro = '') => {
    passo.innerHTML = `
      <form class="stack" novalidate data-f-senha>
        <div><h2 class="login-h2">Entrar com senha</h2><p class="text-sm muted">Use o e-mail e a senha que você criou em Conta.</p></div>
        <div class="field">
          <label class="field-label" for="lg-email2">E-mail</label>
          <input id="lg-email2" name="email" type="email" class="input" autocomplete="username" inputmode="email" required placeholder="voce@email.com" value="${esc(email || '')}">
        </div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="lg-senha">Senha</label>
          <input id="lg-senha" name="senha" type="password" class="input" autocomplete="current-password" required ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : ''}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('check', { size: 18 })}Entrar</button>
        <button type="button" class="btn btn-ghost btn-block" data-link>Esqueci a senha: entrar pelo link do e-mail</button>
        <button type="button" class="btn btn-ghost btn-block" data-criar>Primeiro acesso</button>
      </form>`;
    const f = passo.querySelector('form');
    f.querySelector('[data-criar]').addEventListener('click', () => { email = f.elements.email.value.trim() || email; telaCriar(); });
    f.querySelector('[data-link]').addEventListener('click', () => { email = f.elements.email.value.trim() || email; limpar(); telaEmail(); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = f.elements.email.value.trim();
      const senha = f.elements.senha.value;
      email = v;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { telaSenha('Digite um e-mail válido.'); return; }
      if (!senha) { telaSenha('Digite a senha.'); passo.querySelector('#lg-senha').focus(); return; }
      const b = f.querySelector('[type=submit]');
      b.disabled = true; b.textContent = 'Entrando…';
      try { await api.entrarComSenha(v, senha); limpar(); aoEntrar(); } catch (err) { telaSenha(err.message || 'E-mail ou senha incorretos.'); }
    });
  };

  // Primeiro acesso: o e-mail prova quem é; a senha só é criada depois, já dentro do app.
  const telaCriar = (msgErro = '') => {
    passo.innerHTML = `
      <form class="stack" novalidate data-f-criar>
        <div><h2 class="login-h2">Primeiro acesso</h2><p class="text-sm muted">Digite o e-mail que recebeu o convite. Mandamos um link: toque nele para entrar e depois crie sua senha em Conta.</p></div>
        <div class="field"${msgErro ? ' data-invalido' : ''}>
          <label class="field-label" for="cr-email">E-mail do convite</label>
          <input id="cr-email" name="email" type="email" class="input" autocomplete="username" inputmode="email" required placeholder="voce@email.com" value="${esc(email || '')}" ${msgErro ? 'aria-invalid="true" aria-describedby="lg-erro"' : ''}>
          ${msgErro ? `<p class="field-error" id="lg-erro" role="alert">${esc(msgErro)}</p>` : ''}
        </div>
        <button type="submit" class="btn btn-primary btn-lg btn-block">${icon('send', { size: 18 })}Receber link</button>
        <button type="button" class="btn btn-ghost btn-block" data-voltar>${icon('back', { size: 16 })}Já tenho senha</button>
        <p class="text-sm muted">O acesso é por convite. Ainda não tem? <a href="#/ajuda">Fale com a gente</a>.</p>
      </form>`;
    const f = passo.querySelector('form');
    f.querySelector('[data-voltar]').addEventListener('click', () => { email = f.elements.email.value.trim() || email; telaSenha(); });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = f.elements.email.value.trim();
      email = v;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { telaCriar('Digite um e-mail válido.'); passo.querySelector('input').focus(); return; }
      const b = f.querySelector('[type=submit]');
      b.disabled = true; b.textContent = 'Enviando…';
      try { await api.entrarEnviarCodigo(v); email = v.toLowerCase(); guardar(email); telaCodigo(); } catch (err) { telaCriar(err.message || 'Não deu certo. Tente de novo.'); }
    });
  };

  root.querySelector('[data-demo]').addEventListener('click', () => {
    api.ativarDemo();
    aoEntrar();
  });

  let aviso = '';
  try { aviso = sessionStorage.getItem('cc-aviso-login') || ''; sessionStorage.removeItem('cc-aviso-login'); } catch { /* */ }
  if (aviso) telaEmail(aviso); else if (email) telaCodigo(); else telaEmail();
}
