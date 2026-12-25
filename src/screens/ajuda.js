// Ajuda (#/ajuda): comece em 3 passos, perguntas frequentes e contato por e-mail.
// Abre também sem login (ctx.publico = true): sem barra do app e sem atalhos para telas internas.
// Ao mudar um botão ou um limite do app, confira as respostas daqui.
import { icon, marca } from '../lib/icons.js';
import { esc } from '../lib/util.js';
import { toast } from '../lib/ui.js';
import { LIMITE_REATIVACAO_PADRAO, LIMITE_REATIVACAO_MAX, EMAIL_SUPORTE } from '../config.js';

const PASSOS = [
  ['#/conta', 'Preencha seus dados', 'Em Conta, coloque nome e CRECI. Eles aparecem nas mensagens.'],
  ['#/captura', 'Coloque seus clientes', 'Cole uma conversa do WhatsApp ou importe uma planilha.'],
  ['#/hoje', 'Abra a tela Hoje todo dia', 'Ela mostra as visitas e quem chamar. Sem ninguém para chamar, sugere até 5 pedidos de permissão por dia. Quando responderem, toque em Disse sim ou Não quer.'],
];

// [pergunta, resposta (até 3 frases), atalho opcional [rota, texto do botão]]
const GRUPOS = [
  ['Primeiros passos', [
    ['Como instalo o app no celular?',
      'No Android, abra o app no Chrome, toque no menu ⋮ e em "Adicionar à tela inicial" ou "Instalar app". No iPhone, abra no Safari, toque em Compartilhar e em "Adicionar à Tela de Início". O app não está na Play Store nem na App Store.'],
    ['Como coloco um cliente a partir do WhatsApp?',
      'Copie a mensagem do cliente no WhatsApp, abra "Colar conversa" e toque em "Colar do celular" (ou cole no campo e toque em "Ler e preencher"). Depois toque em "Revisar e salvar", confira e toque em "Salvar cliente". Se faltar nome ou telefone, preencha na mão.',
      ['#/captura', 'Abrir Colar conversa']],
    ['O app pode ler minhas conversas sozinho?',
      'Pode, depois que seu número for ligado pela via oficial do WhatsApp Business. Em Mais, toque em "Trazer do WhatsApp": o app mostra quem parece cliente e você escolhe quem entra. Ele só lê, não envia nada e não guarda o texto das conversas.',
      ['#/conversas', 'Abrir Trazer do WhatsApp']],
    ['Como importo minha planilha?',
      'Em "Clientes antigos", toque em "Importar" e em "Escolher arquivo" (Excel ou CSV, com os nomes das colunas na primeira linha). O app mostra uma prévia, ignora telefones repetidos e lê só a primeira aba do Excel. Os clientes entram como frios e sem autorização.',
      ['#/reativacao?importar=1', 'Importar planilha']],
  ]],
  ['Mensagens e WhatsApp', [
    ['Como anoto uma ligação?',
      'Na ficha, toque em "Ligar": quando voltar ao app, diga se o cliente atendeu, escreva o que foi dito e escolha quando falar de novo. Para anotar sem ligar, toque em "Anotar". Nada é enviado ao cliente.',
      ['#/clientes', 'Abrir Clientes']],
    ['Por que existe um limite de mensagens por dia?',
      `Muitas mensagens seguidas podem fazer o WhatsApp restringir seu número. O limite começa em ${LIMITE_REATIVACAO_PADRAO} e vai até ${LIMITE_REATIVACAO_MAX} por dia, somando lote, clientes antigos, lançamentos, pedidos de autorização e chamadas a clientes frios, perdidos ou vendidos; mude em "Clientes antigos", "Mudar limite". Ele reduz o risco, mas não garante que o WhatsApp não bloqueie.`,
      ['#/reativacao', 'Abrir Clientes antigos']],
    ['Por que o cliente aparece "Sem autorização"?',
      'Porque você ainda não registrou que ele aceita receber mensagens. Até lá, o app só prepara o pedido de permissão, sem oferta. Quando ele aceitar, abra a ficha e toque em "Já autorizou? Registrar".',
      ['#/clientes?etapa=sem_autorizacao', 'Ver esses clientes']],
    ['O cliente pediu para parar. O que eu faço?',
      'No fim da ficha dele, abra "Privacidade e exclusão" e toque em "Não contatar mais". Ele sai de todas as filas e fica sem botão de WhatsApp. Se ele pedir para apagar os dados, use "Excluir cliente", no mesmo lugar; isso não tem volta.',
      ['#/clientes', 'Abrir Clientes']],
    ['O app avisa quando chega um lead?',
      'Sim: em Conta, toque em "Ativar avisos" e deixe o app aberto, mesmo em segundo plano. Com o app fechado o aviso não chega, e com a tela bloqueada pode atrasar. No iPhone, instale o app antes de ativar.',
      ['#/conta', 'Abrir Conta']],
    ['O que o robô faz?',
      'Ele responde quem escreve para o número ligado a ele e deixa um resumo na ficha; não começa conversa com ninguém. Para responder você mesmo, toque em "Assumir conversa"; para voltar, em "Devolver ao robô". Ainda não dá para ligar o robô pelo app: escreva para o suporte.'],
  ]],
  ['Conta e dados', [
    ['Como consigo acesso?',
      'O Corretor Certo funciona por convite. Escreva para o suporte com seu nome e e-mail. Quando o acesso for liberado, toque em "Primeiro acesso" na tela de entrada, digite o mesmo e-mail e abra o link que vai chegar.'],
    ['Esqueci a senha. Como entro?',
      'Na tela de entrada, digite seu e-mail e toque em "Receber link de acesso". Abra o e-mail (olhe também o spam) e toque no link. Depois crie outra senha em Conta, no quadro "Senha de acesso".'],
    ['Troquei de celular. Perco meus clientes?',
      'Não: entre no aparelho novo com o mesmo e-mail e seus clientes aparecem. A contagem de mensagens do dia vale para todos os aparelhos. O tema, os avisos e o limite escolhido são de cada um, então ajuste de novo.'],
    ['Como baixo meus clientes?',
      'Em Clientes, toque na seta para baixo, no alto da tela. O app gera um arquivo CSV, que abre no Excel, com os clientes do filtro ou da busca que estiver na tela. Visitas, histórico e lançamentos ainda não entram nesse arquivo.',
      ['#/clientes', 'Abrir Clientes']],
    ['Como controlo a comissão que falta receber?',
      'Marque o cliente como Vendido e preencha valor e comissão na ficha. Em Meu mês, "Comissão a receber" mostra o total: marque o dia combinado e toque em "Recebi" quando cair. Se passar do dia, a tela Hoje avisa.',
      ['#/painel', 'Abrir Meu mês']],
    ['O simulador diz se o crédito foi aprovado?',
      'Não. O Simulador MCMV mostra a faixa pela renda da família e o teto do imóvel. Ele não calcula parcela nem subsídio, e quem aprova é a Caixa, depois da análise de crédito.',
      ['#/simulador', 'Abrir Simulador MCMV']],
  ]],
];

const AINDA_NAO = [
  'Avisar de lead com o app fechado.',
  'Ligar o robô ao seu número sem ajuda do suporte.',
  'Encerrar a conta por um botão. Peça por e-mail.',
  'Suporte por telefone ou chat. O contato é por e-mail.',
];

/** Aparelho em palavras simples, para o suporte não precisar perguntar. */
function aparelho() {
  const ua = navigator.userAgent || '';
  const nome = /iPhone|iPad|iPod/i.test(ua) ? 'iPhone ou iPad' : /Android/i.test(ua) ? 'Android' : 'computador';
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  return `${nome}, ${instalado ? 'app instalado' : 'aberto no navegador'}`;
}

/** mailto com assunto e corpo prontos. Nada de cliente nem do corretor entra aqui. */
export function linkEmail(tipo = 'duvida') {
  const problema = tipo === 'problema';
  const assunto = problema ? 'Corretor Certo: problema no app' : 'Corretor Certo: dúvida';
  const linhas = problema
    ? ['Olá! Encontrei um problema no Corretor Certo.', '', 'Em que tela eu estava: ', 'O que eu toquei: ', 'O que aconteceu: ', '']
    : ['Olá! Tenho uma dúvida sobre o Corretor Certo.', '', 'Minha dúvida: ', ''];
  linhas.push(`Aparelho: ${aparelho()}`, `Versão: ${__VERSAO__}`, '', '(Não coloque aqui senha, nem nome, telefone ou documento de cliente.)');
  return `mailto:${EMAIL_SUPORTE}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(linhas.join('\r\n'))}`;
}

export async function render(root, ctx) {
  const publico = !!ctx.publico;
  if (publico) document.title = 'Ajuda · Corretor Certo';
  else ctx.appbar({ titulo: 'Ajuda', sub: 'Dúvidas e contato', voltar: '#/mais' });
  if (!publico) root.classList.add('main-estreita');

  const passo = ([href, titulo, texto], i) => {
    const miolo = `<span class="list-lead" aria-hidden="true"><strong>${i + 1}</strong></span><div class="list-body"><p class="list-title">${esc(titulo)}</p><p class="list-sub aviso-corpo">${esc(texto)}</p></div>`;
    return publico
      ? `<li class="list-item">${miolo}</li>`
      : `<li${i ? ' style="border-top:1px solid var(--c-border)"' : ''}><a class="list-item" href="${href}">${miolo}<span class="list-trail">${icon('chevron-right', { size: 18 })}</span></a></li>`;
  };
  const pergunta = ([p, r, atalho]) => `
    <details class="card secao">
      <summary><h3 class="card-title">${esc(p)}</h3></summary>
      <p class="text-sm">${esc(r)}</p>
      ${atalho && !publico ? `<p style="margin-top:var(--sp-3)"><a class="btn btn-soft" href="${atalho[0]}">${esc(atalho[1])}${icon('chevron-right', { size: 16 })}</a></p>` : ''}
    </details>`;

  const html = `
    ${publico ? `
    <div class="row-between wrap"><span class="marca">${marca(32)}<span>Corretor Certo</span></span><a class="btn btn-ghost" href="#/login">${icon('back', { size: 16 })}Voltar para entrar</a></div>
    <h1 tabindex="-1" data-titulo style="outline:none">Ajuda</h1>` : ''}

    <section class="section" aria-labelledby="aj-passos">
      <h2 class="section-title" id="aj-passos">Comece em 3 passos</h2>
      <ol class="list" role="list" style="margin:0;padding:0;list-style:none">${PASSOS.map(passo).join('')}</ol>
    </section>

    ${GRUPOS.map(([titulo, itens], i) => `
    <section class="section" aria-labelledby="aj-g${i}">
      <h2 class="section-title" id="aj-g${i}">${esc(titulo)}</h2>
      <div class="stack-sm">${itens.map(pergunta).join('')}</div>
    </section>`).join('')}

    <section class="notice notice-info" aria-labelledby="aj-nao">${icon('info')}<div class="notice-body">
      <h2 class="notice-title" id="aj-nao">O que o app ainda não faz</h2>
      <ul class="lote-dicas-lista" style="margin-top:var(--sp-2)">${AINDA_NAO.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
    </div></section>

    <section class="card stack" aria-labelledby="aj-contato">
      <h2 class="card-title" id="aj-contato">Fale com o suporte</h2>
      <p class="text-sm">Não achou a resposta? Escreva para <strong style="overflow-wrap:anywhere">${esc(EMAIL_SUPORTE)}</strong>. O e-mail já abre com o assunto e as perguntas prontas; você completa e envia.</p>
      <a class="btn btn-primary btn-lg btn-block" href="${esc(linkEmail('duvida'))}">${icon('send', { size: 18 })}Tirar uma dúvida</a>
      <a class="btn btn-block" href="${esc(linkEmail('problema'))}">${icon('alerta', { size: 18 })}Contar um problema</a>
      <button type="button" class="btn btn-ghost btn-block" data-copiar-email>${icon('copy', { size: 18 })}Copiar e-mail do suporte</button>
      <p class="text-xs muted">Não mande senha nem dados de clientes. Em prints, cubra nomes e telefones. Versão do app: ${__VERSAO__}.</p>
    </section>`;

  // Sem login, a raiz é o #app, que não é trocado a cada tela: os ouvintes ficam no <main> daqui.
  let alvo = root;
  if (publico) {
    root.innerHTML = '<main class="main" id="conteudo" tabindex="-1" style="max-width:720px;margin:0 auto;padding-top:calc(var(--sp-4) + env(safe-area-inset-top))"></main>';
    alvo = root.firstElementChild;
  }
  alvo.innerHTML = html;
  if (publico) { window.scrollTo(0, 0); alvo.querySelector('[data-titulo]').focus({ preventScroll: true }); }

  alvo.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-copiar-email]')) return;
    try { await navigator.clipboard.writeText(EMAIL_SUPORTE); toast('E-mail copiado', 'sucesso'); }
    catch { toast(`Não consegui copiar. O e-mail é ${EMAIL_SUPORTE}`, 'alerta', { duracao: 8000 }); }
  });
}
