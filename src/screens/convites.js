// Convites (só para o dono do app): libera o e-mail de um corretor e mostra quem já entrou.
// O banco confere a permissão (cc_convidar / cc_convites). Nenhum dado de cliente aparece aqui.
import { icon } from '../lib/icons.js';
import { esc, fmtData, primeiroNome } from '../lib/util.js';
import { toast, erro, skeletons, vazio } from '../lib/ui.js';

const ENDERECO = 'https://corretor-certo-24ec.onrender.com/';
export const textoConvite = (nome, email) => `Oi${primeiroNome(nome) ? `, ${primeiroNome(nome)}` : ''}! Seu acesso ao Corretor Certo está liberado.\n\n1. Abra ${ENDERECO}\n2. Toque em "Primeiro acesso"\n3. Digite este e-mail: ${email}\n4. Abra o link que chegar no e-mail (olhe o spam)\n5. Crie sua senha em Conta`;

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Convites', sub: 'Quem pode entrar no app' });
  root.classList.add('main-estreita');
  root.innerHTML = skeletons(3);
  const admin = await ctx.api.souAdmin().catch(() => false);
  if (!ctx.vivo()) return;
  if (!admin) { root.innerHTML = vazio({ icone: 'shield-check', titulo: 'Área do administrador', texto: 'Só o responsável pelo Corretor Certo convida corretores.', acao: '<a class="btn btn-primary" href="#/hoje">Voltar ao Hoje</a>' }); return; }
  root.innerHTML = `
    <form class="card stack" data-form novalidate>
      <h2 class="card-title">Convidar corretor</h2>
      <p class="text-sm muted">Só entra no app quem tem o e-mail liberado aqui.</p>
      <div class="field"><label class="field-label" for="cv-nome">Nome</label><input id="cv-nome" name="nome" class="input" maxlength="120" autocomplete="off" required></div>
      <div class="field"><label class="field-label" for="cv-email">E-mail</label><input id="cv-email" name="email" type="email" inputmode="email" class="input" maxlength="200" autocomplete="off" autocapitalize="off" required><p class="field-error" id="cv-erro" hidden></p></div>
      <button type="submit" class="btn btn-primary btn-block">${icon('user-plus', { size: 18 })}Liberar acesso</button>
    </form>
    <section class="section"><h2 class="section-title">Corretores</h2><div data-lista>${skeletons(2)}</div></section>`;
  let lista = [];
  const pintar = async () => {
    try { lista = await ctx.api.listarConvites(); } catch (e) { erro(e); return; }
    if (!ctx.vivo()) return;
    root.querySelector('[data-lista]').innerHTML = lista.length ? `<div class="stack-sm">${lista.map((c, i) => `
      <div class="card stack-sm">
        <div class="row-between"><strong>${esc(c.nome || c.email)}</strong><span class="chip ${c.entrou ? 'chip-sucesso' : 'chip-alerta'}">${c.entrou ? 'Já entrou' : 'Aguardando'}</span></div>
        <p class="text-sm muted" style="overflow-wrap:anywhere">${esc(c.email)}${c.criado_em ? ` · desde ${esc(fmtData(c.criado_em, { day: '2-digit', month: '2-digit', year: 'numeric' }))}` : ''}</p>
        ${c.entrou ? '' : `<button type="button" class="btn btn-soft" data-copiar="${i}">${icon('copy', { size: 18 })}Copiar convite</button>`}
      </div>`).join('')}</div>` : '<p class="text-sm muted">Nenhum corretor ainda.</p>';
  };
  const copiar = async (c) => {
    try { await navigator.clipboard.writeText(textoConvite(c.nome, c.email)); toast('Convite copiado. Cole na conversa com o corretor.', 'sucesso'); }
    catch { toast('Não consegui copiar neste aparelho.', 'alerta'); }
  };
  await pintar();
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-copiar]'); if (b) copiar(lista[Number(b.dataset.copiar)]); });
  root.querySelector('[data-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.currentTarget, nome = f.elements.nome.value.trim(), email = f.elements.email.value.trim().toLowerCase();
    const er = root.querySelector('#cv-erro');
    const falha = (m, campo) => { er.textContent = m; er.hidden = false; campo.setAttribute('aria-invalid', 'true'); campo.setAttribute('aria-describedby', 'cv-erro'); campo.focus(); };
    er.hidden = true; f.querySelectorAll('[aria-invalid]').forEach((x) => x.removeAttribute('aria-invalid'));
    if (!nome) return falha('Escreva o nome do corretor.', f.elements.nome);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return falha('Digite um e-mail válido.', f.elements.email);
    const b = f.querySelector('[type=submit]'); b.disabled = true;
    try { await ctx.api.convidar(email, nome); f.reset(); await copiar({ nome, email }); await pintar(); }
    catch (err) { falha(err.message, f.elements.email); } finally { b.disabled = false; }
  });
}
