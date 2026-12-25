// Interface única de dados. As telas só falam com este arquivo.
// Implementação: mock (demo, em memória) ou supabase (real). Ambas carregadas sob demanda.
import { parsePct } from '../lib/negocio.js';
import { proximoFollowup, fmtData, diaChave, phone, parseValor, fmtTelefone } from '../lib/util.js';

const CHAVE_DEMO = 'cc-demo';

export function emDemo() {
  if (import.meta.env.VITE_SO_DEMO === '1') return true; // build de prévia (só demonstração)
  try {
    return new URLSearchParams(location.search).has('demo') || sessionStorage.getItem(CHAVE_DEMO) === '1';
  } catch { return false; }
}
export function ativarDemo() {
  try { sessionStorage.setItem(CHAVE_DEMO, '1'); } catch { /* sem storage */ }
  implPromise = null;
}
export function sairDemo() {
  try { sessionStorage.removeItem(CHAVE_DEMO); } catch { /* sem storage */ }
  implPromise = null;
}

let implPromise = null;
function impl() {
  if (!implPromise) implPromise = (emDemo() ? import('./mock.js') : import('./supabase.js')).catch((e) => { implPromise = null; console.error(e); throw new Error('Sem conexão. Confira a internet e tente de novo.'); });
  return implPromise;
}
const chama = (nome) => async (...args) => (await impl())[nome](...args);

// Colunas que o app pode gravar em clientes (resumo_robo, robo_pausado, kapso_conversa_id: só o servidor).
const COLS_CLIENTE = ['nome', 'telefone', 'origem', 'objetivo', 'regiao', 'faixa_valor', 'quartos', 'fgts', 'etapa', 'autorizou',
  'consentimento_em', 'consentimento_origem', 'consentimento_texto', 'tentativas', 'ultimo_contato', 'proximo_followup', 'lancamento_id', 'observacoes', 'documentos', 'negocio'];
const COLS_CONSENT = ['consentimento_em', 'consentimento_origem', 'consentimento_texto'];
const COLS_VISITA = ['cliente_id', 'lancamento_id', 'quando', 'local', 'status', 'observacao'];
const COLS_LANC = ['nome', 'construtora', 'bairro', 'preco_a_partir', 'entrega', 'tipologias', 'detalhes', 'link_arquivos', 'link_tabela', 'tabela_validade', 'link_book', 'contato_parceria', 'comissao', 'ativo'];
const COLS_CORRETOR = ['nome', 'creci', 'whatsapp', 'avisos_pref'];

function so(obj, cols) {
  const o = {};
  for (const k of cols) if (obj[k] !== undefined) o[k] = obj[k] === '' ? null : obj[k];
  return o;
}

// ---------- Sessão ----------
export const sessao = chama('sessao');
export const aoMudarSessao = chama('aoMudarSessao');
export async function entrarEnviarCodigo(email) { return (await impl()).enviarCodigo(String(email).trim().toLowerCase()); }
export async function entrarConfirmarCodigo(email, codigo) { return (await impl()).confirmarCodigo(String(email).trim().toLowerCase(), String(codigo).replace(/\D/g, '')); }
export async function entrarComSenha(email, senha) { return (await impl()).entrarComSenha(String(email).trim().toLowerCase(), String(senha)); }
export const precisaSenha = chama('precisaSenha');
export const souAdmin = chama('souAdmin');
export const listarConvites = chama('listarConvites');
export const convidar = chama('convidar');
export async function definirSenha(senha) { return (await impl()).definirSenha(String(senha)); }
export async function sair() {
  const m = await impl();
  await m.sair();
  // celular dividido: o texto e a fila do lote não ficam para o próximo corretor
  try { for (const k of Object.keys(localStorage)) if (/^cc-lote/.test(k)) localStorage.removeItem(k); } catch { /* sem storage */ }
  if (emDemo()) sairDemo();
}

// ---------- Corretor ----------
export const meuCorretor = chama('meuCorretor');
export async function salvarCorretor(dados) {
  const d = so(dados, COLS_CORRETOR);
  if (d.whatsapp) d.whatsapp = phone(d.whatsapp) || d.whatsapp;
  return (await impl()).salvarCorretor(d);
}

// ---------- Clientes ----------
// o robô cadastra quem ainda não disse o nome: as telas sempre recebem um texto (o telefone)
const comNome = (c) => c && ({ ...c, nome: String(c.nome ?? '').trim() || fmtTelefone(c.telefone) || 'Sem nome' });
export async function listarClientes() { return (await (await impl()).listarClientes()).map(comNome); }
/** Só os clientes criados depois de `ts` (vigia de lead novo: não baixa a carteira toda a cada minuto). */
export async function clientesDesde(ts) { return (await (await impl()).clientesDesde(ts)).map(comNome); }
export async function obterCliente(id) { return comNome(await (await impl()).obterCliente(id)); }

export async function salvarCliente(dados) {
  const m = await impl();
  const d = so(dados, COLS_CLIENTE);
  if (d.telefone) d.telefone = phone(d.telefone) || d.telefone;
  if (d.quartos != null) d.quartos = Number(d.quartos) || null;
  if (dados.id) {
    // Registro de consentimento só muda numa concessão (registrarAutorizacao).
    for (const k of COLS_CONSENT) delete d[k];
    delete d.autorizou;
    if (d.etapa === 'nao_contatar') { d.autorizou = false; d.proximo_followup = null; }
    if (d.etapa) {
      const atual = await m.obterCliente(dados.id);
      travaParada(atual, d.etapa, dados.reabrir);
      if (atual.etapa === 'vendido' && d.etapa !== 'vendido') d.negocio = semVenda({ ...(atual.negocio || {}), ...(d.negocio || {}) });
    }
    if (d.etapa === 'vendido') d.negocio = await carimbarVenda(m, dados.id, d.negocio);
    const c = await m.atualizarCliente(dados.id, d);
    return c;
  }
  if (!d.etapa) d.etapa = 'novo';
  d.autorizou = !!d.autorizou;
  if (!d.autorizou) for (const k of COLS_CONSENT) delete d[k];
  else d.consentimento_em = new Date().toISOString(); // a migração v2 também carimba no banco
  d.tentativas = d.tentativas ?? 0;
  if (d.proximo_followup === undefined) d.proximo_followup = new Date().toISOString();
  const c = await m.inserirCliente(d);
  await m.inserirEvento({ cliente_id: c.id, tipo: 'nota', detalhe: `Cliente cadastrado${d.origem ? ` (${d.origem})` : ''}` }).catch(() => {});
  return c;
}

/** Quem pediu para parar só volta com { reabrir: true }: uma tela aberta antes do pedido não reabre o contato sem querer. */
function travaParada(atual, etapa, reabrir) {
  if (atual?.etapa === 'nao_contatar' && etapa !== 'nao_contatar' && !reabrir) throw new Error('Este cliente pediu para não receber mensagens. Abra a ficha dele de novo.');
}
/** Venda desfeita: tira a data e o que foi carimbado junto (senão a comissão cai no mês errado na venda de verdade). */
function semVenda(negocio) {
  const { vendido_em, pct_auto, receber_em, recebido_em, ...n } = negocio || {};
  if (pct_auto) delete n.comissao_pct;
  return n;
}

/** Guarda o dia e a comissão da venda uma vez só: editar a ficha ou arquivar o lançamento não muda venda fechada. */
async function carimbarVenda(m, id, negocio) {
  const c = await m.obterCliente(id);
  const n = { ...(c.negocio || {}), ...(negocio || {}) };
  if (n.vendido_em) return n;
  if (!n.comissao_pct && c.lancamento_id) {
    const l = (await m.listarLancamentos({ todos: true }).catch(() => [])).find((x) => x.id === c.lancamento_id);
    const pct = parsePct(l?.comissao);
    if (pct) { n.comissao_pct = pct; n.pct_auto = true; }
  }
  return { ...n, vendido_em: new Date().toISOString() };
}

export async function mudarEtapa(id, etapa, nomeEtapa, { reabrir = false } = {}) {
  const m = await impl();
  const campos = { etapa };
  const antes = await m.obterCliente(id);
  travaParada(antes, etapa, reabrir);
  if (antes.etapa === 'vendido' && etapa !== 'vendido') campos.negocio = semVenda(antes.negocio);
  if (etapa === 'nao_contatar') { campos.autorizou = false; campos.proximo_followup = null; }
  if (etapa === 'vendido') campos.negocio = await carimbarVenda(m, id);
  if (['novo', 'qualificado', 'visita', 'proposta'].includes(etapa)) {
    if (['frio', 'perdido'].includes(antes.etapa)) { campos.tentativas = 0; campos.proximo_followup = new Date().toISOString(); } // retomou: sequência do começo
  }
  const c = await m.atualizarCliente(id, campos);
  await m.inserirEvento({ cliente_id: id, tipo: 'etapa', detalhe: `Etapa: ${nomeEtapa || etapa}` }).catch(() => {});
  return c;
}

/**
 * Registra um contato feito pelo WhatsApp. tipo 'followup' anda a cadência (7 toques; depois Frio).
 * Devolve o estado anterior, para desfazer.
 */
export async function registrarContato(id, { tipo = 'followup', detalhe, em } = {}) {
  const m = await impl();
  const c = await m.obterCliente(id);
  const antes = { tentativas: c.tentativas ?? 0, ultimo_contato: c.ultimo_contato ?? null, proximo_followup: c.proximo_followup ?? null, etapa: c.etapa, autorizou: !!c.autorizou };
  const agora = em ? new Date(em) : new Date();
  // reenvio depois de queda da internet: se a primeira tentativa já tinha gravado, não conta em dobro
  const jaGravou = em && c.ultimo_contato && Math.abs(new Date(c.ultimo_contato) - agora) < 12e4;
  const campos = { ultimo_contato: agora.toISOString() };
  if (tipo === 'followup') {
    const t = (c.tentativas || 0) + 1;
    const prox = proximoFollowup(t, agora);
    campos.tentativas = t;
    const marcado = c.proximo_followup;
    // data combinada com o cliente (mais adiante que a sequência) vale mais que a sequência
    campos.proximo_followup = prox && marcado && new Date(marcado) > prox ? marcado : prox ? prox.toISOString() : null;
    if (!prox && ['novo', 'qualificado'].includes(c.etapa)) campos.etapa = 'frio';
  } else if (tipo === 'autorizacao') {
    campos.proximo_followup = null; // pediu permissão: espera a resposta, sem insistir
  } else if (['imovel', 'lote'].includes(tipo) && c.proximo_followup && diaChave(c.proximo_followup) <= diaChave(agora)) {
    campos.proximo_followup = em9h(2, agora); // já falou hoje: sai da fila e volta em 2 dias
  }
  if (jaGravou) { // o cliente já foi atualizado; só falta o histórico, se ele não chegou a entrar
    const tem = (await m.listarEventos(id)).some((e) => e.tipo === 'whatsapp' && Math.abs(new Date(e.criado_em) - agora) < 12e4);
    if (tem) return antes;
    campos.tentativas = c.tentativas;
  } else await m.atualizarCliente(id, campos);
  const txt = detalhe || { followup: `Follow-up no WhatsApp (toque ${campos.tentativas})`, reativacao: 'Reativação no WhatsApp', posvenda: 'Pós-venda no WhatsApp', autorizacao: 'Pedido de autorização no WhatsApp', imovel: 'Imóvel novo enviado no WhatsApp', documentos: 'Cobrança de documentos no WhatsApp' }[tipo] || 'Mensagem no WhatsApp';
  await m.inserirEvento({ cliente_id: id, tipo: 'whatsapp', detalhe: txt, ...(em ? { criado_em: agora.toISOString() } : {}) }).catch(() => {});
  return antes;
}

const em9h = (dias, base = new Date()) => new Date(`${diaChave(new Date(base.getTime() + dias * 864e5))}T09:00:00-03:00`).toISOString();

/** Anotação datada no histórico; pode marcar quando falar de novo ("AAAA-MM-DD"). Não envia nada. */
export async function anotar(id, { texto = '', ligou = false, atendeu = true, dia = '' } = {}) {
  const m = await impl();
  const c = await m.obterCliente(id);
  const campos = {};
  if (ligou && atendeu) campos.ultimo_contato = new Date().toISOString();
  if (dia && !['vendido', 'nao_contatar'].includes(c.etapa)) {
    campos.proximo_followup = new Date(`${dia}T09:00:00-03:00`).toISOString();
    if (['frio', 'perdido'].includes(c.etapa)) { campos.etapa = 'qualificado'; campos.tentativas = 0; } // combinou de falar: volta para a tela Hoje
  }
  if (Object.keys(campos).length) await m.atualizarCliente(id, campos);
  const partes = [ligou ? (atendeu ? 'Ligação: atendeu' : 'Ligação: não atendeu') : '', String(texto).trim()].filter(Boolean);
  if (campos.proximo_followup) partes.push(`Falar de novo em ${dia.split('-').reverse().join('/')}`);
  await m.inserirEvento({ cliente_id: id, tipo: 'nota', detalhe: partes.join('. ').slice(0, 1500) });
  return m.obterCliente(id);
}

export async function desfazerContato(id, antes) {
  const m = await impl();
  const c = await m.obterCliente(id);
  if (c.etapa === 'nao_contatar') return; // pediu para parar depois do toque: um "Desfazer" antigo não reabre o contato
  const { etapa, autorizou, ...resto } = antes;
  if (c.autorizou && autorizou === false) return; // já respondeu "sim" depois do pedido: um "Desfazer" antigo não o tira da lista
  await m.atualizarCliente(id, c.etapa === 'frio' ? { ...resto, etapa } : resto); // só volta a etapa se a cadência é que mudou
  await m.inserirEvento({ cliente_id: id, tipo: 'nota', detalhe: 'Registro de contato desfeito' }).catch(() => {});
}

/** Concede consentimento (LGPD): o banco carimba a data. */
export async function registrarAutorizacao(id, { origem, texto } = {}) {
  const m = await impl();
  const atual = await m.obterCliente(id);
  // aceitou agora: entra na lista de Hoje (frio importado volta para o funil)
  const retomar = ['novo', 'qualificado', 'visita', 'proposta', 'frio'].includes(atual.etapa)
    ? { proximo_followup: new Date().toISOString(), ...(atual.etapa === 'frio' ? { etapa: 'qualificado' } : {}) } : {};
  const c = await m.atualizarCliente(id, { ...retomar, autorizou: true, consentimento_em: new Date().toISOString(), consentimento_origem: origem || 'Informado pelo corretor', consentimento_texto: texto || null });
  await m.inserirEvento({ cliente_id: id, tipo: 'consentimento', detalhe: `Autorizou contato (${origem || 'informado pelo corretor'})` }).catch(() => {});
  return c;
}

/** Titular pediu para não receber mais: sai de todas as filas. */
export async function naoContatar(id) {
  const m = await impl();
  const c = await m.atualizarCliente(id, { etapa: 'nao_contatar', autorizou: false, proximo_followup: null });
  await m.inserirEvento({ cliente_id: id, tipo: 'consentimento', detalhe: 'Pediu para não receber mensagens' }).catch(() => {});
  return c;
}

/** Conversas do WhatsApp pela via oficial (só leitura), em páginas. */
export const lerConversas = chama('lerConversas');
/** Mensagens de iniciativa do corretor já registradas hoje, em qualquer aparelho. */
export const enviadasServidor = chama('enviadasServidor');
/** Pedidos de autorização dos últimos 30 dias: [{ cliente_id, criado_em }]. */
export const pedidosAutorizacao = chama('pedidosAutorizacao');

export const excluirCliente = chama('excluirCliente');

/** Importa clientes de planilha: entram SEM autorização, com observação para confirmar. */
export async function importarClientes(linhas) {
  const m = await impl();
  const hoje = fmtData(new Date());
  const nota = `Importado em ${hoje} — confirmar autorização`;
  const regs = (linhas || []).map((l) => ({
    ...so(l, ['nome', 'telefone', 'origem', 'regiao', 'faixa_valor', 'quartos', 'objetivo', 'fgts', 'ultimo_contato', 'lancamento_id']),
    etapa: l.etapa === 'nao_contatar' ? 'nao_contatar' : 'frio', autorizou: false, tentativas: 0, proximo_followup: null,
    observacoes: [l.observacoes, nota].filter(Boolean).join(' · '),
  }));
  if (!regs.length) return [];
  return m.inserirClientes(regs);
}

// ---------- Visitas ----------
export const listarVisitas = chama('listarVisitas');
export async function salvarVisita(dados) {
  const m = await impl();
  const d = so(dados, COLS_VISITA);
  if (dados.id) return m.atualizarVisita(dados.id, d);
  d.status = d.status || 'marcada';
  // a internet pode cair depois de gravar: tocar em "Agendar" de novo não cria a visita duas vezes
  const igual = (await m.listarVisitas({ clienteId: d.cliente_id })).find((v) => ['marcada', 'confirmada'].includes(v.status) && new Date(v.quando).getTime() === new Date(d.quando).getTime());
  if (igual) return m.atualizarVisita(igual.id, d);
  const v = await m.inserirVisita(d);
  await m.inserirEvento({ cliente_id: d.cliente_id, tipo: 'visita', detalhe: `Visita marcada para ${fmtData(d.quando, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}` }).catch(() => {});
  return v;
}
export async function mudarStatusVisita(id, status) {
  return (await impl()).atualizarVisita(id, { status });
}

// ---------- Eventos ----------
export const listarEventos = chama('listarEventos');
export async function registrarEvento(clienteId, tipo, detalhe) {
  return (await impl()).inserirEvento({ cliente_id: clienteId, tipo, detalhe });
}

// ---------- Lançamentos ----------
export const listarLancamentos = chama('listarLancamentos');
export async function salvarLancamento(dados) {
  const m = await impl();
  const d = so(dados, COLS_LANC);
  if (d.preco_a_partir != null && typeof d.preco_a_partir === 'string') d.preco_a_partir = parseValor(d.preco_a_partir);
  if (dados.id) return m.atualizarLancamento(dados.id, d);
  d.ativo = true;
  return m.inserirLancamento(d);
}
export async function excluirLancamento(id) {
  return (await impl()).atualizarLancamento(id, { ativo: false });
}

// ---------- Robô ----------
export const pausarRobo = chama('pausarRobo');

// ---------- Avisos ----------
export const listarAvisos = chama('listarAvisos');
export const marcarAvisoLido = chama('marcarAvisoLido');
