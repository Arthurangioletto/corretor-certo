// Peças de interface reaproveitadas pelas telas (DOM).
import { icon } from './icons.js';
import { esc, iniciais, corAvatar, ETAPA_NOME, fmtTelefone, toqueTexto } from './util.js';

// ---------- Toast ----------
let wrap;
export function toast(msg, tipo = '', { desfazer, duracao = 3500, topo = false } = {}) {
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.className = 'toast-wrap';
    wrap.setAttribute('aria-live', 'polite');
  }
  // <dialog> aberto cobre a página: o aviso entra dentro dele para ser visto e tocado
  ([...document.querySelectorAll('dialog[open]')].pop() || document.body).append(wrap);
  wrap.classList.toggle('is-topo', topo); // no envio em sequência, não cobre os botões
  const t = document.createElement('div');
  t.className = `toast${tipo ? ` toast-${tipo}` : ''}`;
  t.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
  t.innerHTML = `<span class="grow">${esc(msg)}</span>${desfazer ? '<button type="button" class="btn btn-ghost">Desfazer</button>' : ''}`;
  let timer;
  const fechar = () => { clearTimeout(timer); t.remove(); };
  if (desfazer) t.querySelector('button').addEventListener('click', async () => { fechar(); try { await desfazer(); } catch (e) { erro(e); } });
  if (desfazer) { wrap.querySelectorAll('[data-desfazer]').forEach((x) => x.remove()); t.dataset.desfazer = ''; } // um "Desfazer" por vez
  wrap.append(t);
  while (wrap.children.length > 3) wrap.firstElementChild.remove();
  timer = setTimeout(fechar, desfazer ? Math.max(duracao, 6000) : duracao);
  return fechar;
}
/** Toast de erro amigável (mensagem do ErroApp, ou genérica). */
export function erro(e, padrao = 'Não deu certo agora. Tente de novo.') {
  console.error(e);
  const tecnico = e instanceof TypeError || e instanceof ReferenceError || e instanceof SyntaxError || e instanceof RangeError;
  const m = !tecnico && e?.message && e.message.length < 120 && /[áéíóúãõç ]/i.test(e.message) ? e.message : padrao;
  toast(m, 'erro', { duracao: 5000 });
}

// ---------- Sheet (<dialog class="sheet">) ----------
let sheetSeq = 0;
/**
 * Abre um bottom sheet. `corpo` é HTML (já escapado). Se `onSubmit` vier, o corpo vira <form>.
 * onSubmit(dadosDoForm, {form, fechar}) → retorne false para manter aberto.
 */
export function abrirSheet(corpo, { titulo = '', onSubmit, enviar = 'Salvar', cancelar = 'Cancelar', perigo = false, rodape, aoFechar } = {}) {
  const id = `sheet-${++sheetSeq}`;
  const d = document.createElement('dialog');
  d.className = 'sheet';
  d.setAttribute('aria-labelledby', `${id}-t`);
  const pe = rodape ?? (onSubmit
    ? `<div class="sheet-foot"><button type="button" class="btn" data-fechar>${esc(cancelar)}</button><button type="submit" class="btn ${perigo ? 'btn-danger' : 'btn-primary'}">${esc(enviar)}</button></div>`
    : '');
  const tag = onSubmit ? 'form' : 'div';
  d.innerHTML = `<${tag} class="sheet-form" ${onSubmit ? 'novalidate' : ''}>
    <div class="sheet-handle"></div>
    <div class="sheet-head"><h2 class="sheet-title" id="${id}-t">${esc(titulo)}</h2>
      <button type="button" class="btn-icon" aria-label="Fechar" data-fechar>${icon('x')}</button></div>
    <div class="sheet-body">${corpo}</div>
    ${pe}
  </${tag}>`;
  document.body.append(d);
  const fechar = () => { if (d.open) d.close(); };
  d.addEventListener('close', () => { if (wrap && d.contains(wrap)) document.body.append(wrap); d.remove(); aoFechar?.(); });
  let salvando = false; // enquanto grava, a janela não fecha (senão grava duas vezes ou some o que foi digitado)
  d.addEventListener('cancel', (e) => {
    if (salvando) { e.preventDefault(); return; }
    if (!mexeu || !onSubmit) return;
    e.preventDefault(); // botão Voltar com o formulário preenchido: pergunta antes
    confirmar('O que você digitou não foi salvo.', { titulo: 'Sair sem salvar?', ok: 'Sair sem salvar' }).then((sim) => { if (sim) fechar(); });
  });
  let mexeu = false; // toque fora não apaga o que já foi digitado
  d.addEventListener('input', () => { mexeu = true; });
  d.addEventListener('click', (e) => {
    if (salvando) return;
    if ((e.target === d && !mexeu) || e.target.closest('[data-fechar]')) fechar();
  });
  const form = d.querySelector('form');
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (salvando) return;
      form.querySelectorAll('.field-error').forEach((p) => { p.hidden = true; p.textContent = ''; });
      form.querySelectorAll('[data-invalido]').forEach((f) => f.removeAttribute('data-invalido'));
      // validação simples: required
      let invalido = null;
      form.querySelectorAll('[required]').forEach((el) => {
        const f = el.closest('.field');
        const vazio = el.type === 'checkbox' ? !el.checked : !String(el.value).trim();
        const msg = f?.querySelector('.field-error');
        if (vazio) {
          f?.setAttribute('data-invalido', ''); el.setAttribute('aria-invalid', 'true'); invalido ||= el;
          if (msg) { msg.hidden = false; msg.textContent = 'Preencha este campo.'; if (el.id) { msg.id = `${el.id}-erro`; el.setAttribute('aria-describedby', msg.id); } }
        } else {
          f?.removeAttribute('data-invalido'); el.removeAttribute('aria-invalid');
          if (msg && msg.textContent === 'Preencha este campo.') { msg.hidden = true; msg.textContent = ''; }
        }
      });
      if (invalido) { invalido.focus(); return; }
      const btn = form.querySelector('[type=submit]');
      btn && (btn.disabled = true);
      salvando = true;
      try {
        const dados = Object.fromEntries(new FormData(form));
        form.querySelectorAll('input[type=checkbox][name]').forEach((c) => { dados[c.name] = c.checked; });
        const r = await onSubmit(dados, { form, fechar });
        salvando = false;
        if (r !== false) fechar();
      } catch (err) { erro(err); } finally { salvando = false; btn && (btn.disabled = false); }
    });
  }
  d.showModal();
  // foco no primeiro campo (no celular, só se não for abrir teclado à toa)
  const primeiro = d.querySelector('.sheet-body input:not([type=hidden]):not([type=checkbox]), .sheet-body select, .sheet-body textarea');
  if (primeiro && matchMedia('(min-width: 900px)').matches) primeiro.focus();
  else d.querySelector('.sheet-head .btn-icon')?.focus();
  return { dialog: d, fechar, form };
}

/** Confirmação simples. Resolve true/false. */
export function confirmar(texto, { titulo = 'Tem certeza?', ok = 'Confirmar', perigo = false } = {}) {
  return new Promise((resolve) => {
    let r = false;
    abrirSheet(`<p class="text-sm" style="color:var(--c-text-2)">${esc(texto)}</p>`, {
      titulo, enviar: ok, perigo,
      onSubmit: () => { r = true; },
      aoFechar: () => resolve(r),
    });
  });
}

// ---------- Estados ----------
export function skeletons(n = 3, tipo = 'cliente') {
  const um = tipo === 'visita'
    ? '<div class="card" aria-hidden="true"><div class="row"><span class="skeleton" style="width:56px;height:40px"></span><div class="grow"><div class="skeleton skeleton-text skeleton-title"></div><div class="skeleton skeleton-text" style="width:80%"></div></div></div></div>'
    : '<div class="card row" aria-hidden="true"><span class="skeleton skeleton-avatar"></span><div class="grow"><div class="skeleton skeleton-text skeleton-title"></div><div class="skeleton skeleton-text" style="width:80%"></div></div></div>';
  return `<div class="stack" aria-busy="true" aria-label="Carregando">${um.repeat(n)}</div>`;
}
export function vazio({ icone = 'info', titulo, texto = '', acao = '' }) {
  return `<div class="empty"><span class="empty-art">${icon(icone, { size: 34 })}</span><p class="empty-title">${esc(titulo)}</p>${texto ? `<p class="empty-text">${esc(texto)}</p>` : ''}${acao}</div>`;
}

// ---------- Pedaços de HTML ----------
export function avatar(nome, cls = '') {
  return `<span class="avatar ${cls}" data-cor="${corAvatar(nome)}" aria-hidden="true">${esc(iniciais(nome))}</span>`;
}
export function chipEtapa(etapa) {
  return `<span class="chip" data-etapa="${esc(etapa)}">${esc(ETAPA_NOME[etapa] || etapa)}</span>`;
}
export function chipAutorizacao(c) {
  if (c.etapa === 'nao_contatar') return '';
  return c.autorizou ? '' : `<span class="chip chip-alerta">${icon('shield-check', { size: 14 })}Sem autorização</span>`;
}
/** Linha de metadados do cliente. */
export function metaCliente(c, extra = []) {
  const itens = [chipEtapa(c.etapa)];
  if (!c.autorizou && c.etapa !== 'nao_contatar') itens.push('<span class="chip chip-alerta">Sem autorização</span>');
  for (const x of extra) if (x) itens.push(`<span>${esc(x)}</span>`);
  return `<div class="cliente-meta">${itens.join('')}</div>`;
}
/** Link externo seguro. */
export function linkExt(href, html, cls = 'btn btn-sm', extra = '') {
  if (!href || !/^https?:\/\//i.test(href)) return '';
  return `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener" ${extra}>${html}</a>`;
}
export { fmtTelefone, toqueTexto };

/** Navegação por hash. */
export function navegar(hash) {
  if (location.hash === hash) window.dispatchEvent(new HashChangeEvent('hashchange'));
  else location.hash = hash;
}
