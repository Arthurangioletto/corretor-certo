// Mais (celular): atalhos para Reativação, Lançamentos, Conta, Tema e Sair.
import { icon, marca } from '../lib/icons.js';
import { esc, primeiroNome } from '../lib/util.js';
import { erro } from '../lib/ui.js';

export async function render(root, ctx) {
  ctx.appbar({ titulo: 'Mais' });
  const tema = ctx.tema.atual();
  const nomeTema = { light: 'Claro', dark: 'Escuro', sistema: 'Igual ao celular' }[tema];
  const item = (href, ic, titulo, sub) => `<a class="list-item" href="${href}"><span class="list-lead">${icon(ic)}</span><div class="list-body"><p class="list-title">${titulo}</p><p class="list-sub">${sub}</p></div><span class="list-trail">${icon('chevron-right', { size: 18 })}</span></a>`;
  root.innerHTML = `
    <div class="card row mais-perfil">
      ${marca(44)}
      <div class="grow"><p class="card-title">${esc(primeiroNome(ctx.corretor?.nome) || 'Corretor')}</p><p class="card-sub">${ctx.corretor?.creci ? `CRECI ${esc(ctx.corretor.creci)}` : 'Corretor Certo'}${ctx.api.emDemo() ? ' · demonstração' : ''}</p></div>
    </div>
    <section class="section"><h2 class="section-title">Atender</h2><div class="list">
      ${item('#/captura', 'user-plus', 'Colar conversa', 'O app lê o WhatsApp e cria o cliente')}
      ${item('#/conversas', 'whatsapp', 'Trazer do WhatsApp', 'Suas conversas viram clientes')}
      ${item('#/lote', 'send', 'Mensagem em lote', 'Uma mensagem para vários clientes')}
      ${item('#/reativacao', 'reativacao', 'Clientes antigos', 'Chame quem esfriou, um por um')}
    </div></section>
    <section class="section"><h2 class="section-title">Negócios</h2><div class="list">
      ${item('#/painel', 'chart', 'Meu mês', 'Comissão, meta e financiamentos')}
      ${item('#/simulador', 'home', 'Simulador MCMV', 'Faixa do cliente e teto do imóvel')}
      ${item('#/lancamentos', 'lancamentos', 'Lançamentos', 'Tabelas, books e quem combina')}
    </div></section>
    <section class="section"><h2 class="section-title">Aplicativo</h2><div class="list">
      ${item('#/conta', 'conta', 'Conta', 'Seus dados, avisos e segurança')}
      <span data-convites hidden>${item('#/convites', 'user-plus', 'Convites', 'Liberar acesso para corretores')}</span>
      ${item('#/ajuda', 'info', 'Ajuda', 'Dúvidas e contato')}
      ${item('/sobre.html', 'home', 'Sobre o Corretor Certo', 'Quem somos, missão e valores')}
      <button type="button" class="list-item" data-tema><span class="list-lead">${icon(ctx.tema.efetivo() === 'dark' ? 'moon' : 'sun')}</span><div class="list-body"><p class="list-title">Tema</p><p class="list-sub" data-tema-nome>${nomeTema}</p></div><span class="list-trail">Trocar</span></button>
      <button type="button" class="list-item" data-sair><span class="list-lead">${icon('log-out')}</span><div class="list-body"><p class="list-title">Sair</p><p class="list-sub">${ctx.api.emDemo() ? 'Fechar a demonstração' : 'Encerrar a sessão neste aparelho'}</p></div></button>
    </div></section>`;
  ctx.api.souAdmin().then((sim) => { if (sim && ctx.vivo()) root.querySelector('[data-convites]').hidden = false; }).catch(() => {});
  root.addEventListener('click', async (e) => {
    if (e.target.closest('[data-tema]')) {
      const ordem = ['sistema', 'light', 'dark'];
      const prox = ordem[(ordem.indexOf(ctx.tema.atual()) + 1) % 3];
      ctx.tema.aplicar(prox);
      ctx.rerender();
    }
    if (e.target.closest('[data-sair]')) {
      try { await ctx.api.sair(); } catch (err) { erro(err); }
      history.replaceState(null, '', `${location.pathname}#/login`); // também tira o ?demo
      location.reload();
    }
  });
}
