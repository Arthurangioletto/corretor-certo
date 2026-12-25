// Implementação real (Supabase). Só a anon/publishable key no front: quem protege é o RLS.
import { criarCarteira } from '../lib/carteira.js';
import { createClient } from '@supabase/supabase-js';
import { diaChave } from '../lib/util.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, FUNCOES_URL } from '../config.js';

const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  // rede que não responde: desiste em 25 s e avisa, em vez de carregar para sempre
  global: { fetch: (url, op = {}) => fetch(url, { ...op, signal: op.signal || (AbortSignal.timeout ? AbortSignal.timeout(25000) : undefined) }) },
});

// Nunca selecionar webhook_segredo (o banco nem deixa).
const COLS_CORRETOR = 'id,user_id,nome,creci,whatsapp,robo_ativo,avisos_pref,kapso_customer_id,kapso_phone_number_id,criado_em';
const COLS_LANC = 'id,corretor_id,nome,construtora,bairro,preco_a_partir,entrega,tipologias,detalhes,link_arquivos,link_tabela,tabela_validade,link_book,contato_parceria,comissao,ativo,criado_em';

class ErroApp extends Error {
  constructor(msg, causa) { super(msg); this.causa = causa; }
}
function amigavel(error) {
  const m = String(error?.message || error || '');
  if (/abort|timeout|timed out|fetch|network|Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Confira a internet e tente de novo.';
  if (/JWT|expired|not authenticated|401/i.test(m)) return 'Sua sessão expirou. Entre de novo.';
  if (/permission|42501|row-level/i.test(m)) return 'Sem permissão para essa ação.';
  if (/duplicate|23505/i.test(m)) return 'Esse registro já existe.';
  return 'Não deu certo agora. Tente de novo.';
}
function ok({ data, error }) {
  if (error) { console.error('[supabase]', error.code || error.message); throw new ErroApp(amigavel(error), error); }
  return data;
}

// ---------- Sessão ----------
export async function sessao() {
  const { data, error } = await sb.auth.getSession();
  // sem internet com o acesso para renovar: não é "deslogado"
  if (!data?.session && error?.name === 'AuthRetryableFetchError') throw new ErroApp('Sem conexão. Confira a internet e tente de novo.', error);
  return data?.session || null;
}
export function aoMudarSessao(cb) {
  const { data } = sb.auth.onAuthStateChange((ev, s) => cb(ev, s));
  return () => data.subscription.unsubscribe();
}
export async function enviarCodigo(email) {
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
  if (error) {
    console.error('[auth]', error);
    // o banco só cria acesso para e-mail convidado (gatilho cc_so_convidado)
    if (/cc_sem_convite|saving new user/i.test(error.message)) throw new ErroApp('Este e-mail ainda não tem convite. Confira se digitou certo ou peça acesso na Ajuda.');
    if (/email rate limit|over_email/i.test(error.message + (error.code || ''))) throw new ErroApp('O limite de e-mails do sistema foi atingido. Tente de novo daqui a cerca de 1 hora, ou entre com senha.');
    if (/rate|seconds|too many/i.test(error.message)) throw new ErroApp('Aguarde um minuto antes de pedir outro código.');
    if (/invalid/i.test(error.message)) throw new ErroApp('Confira o e-mail digitado.');
    throw new ErroApp(amigavel(error));
  }
}
export async function confirmarCodigo(email, token) {
  const { data, error } = await sb.auth.verifyOtp({ email, token, type: 'email' });
  if (error) {
    console.error('[auth]', error);
    if (/expired|invalid|otp/i.test(error.message)) throw new ErroApp('Código errado ou vencido. Peça outro.');
    throw new ErroApp(amigavel(error));
  }
  return data.session;
}
export async function entrarComSenha(email, senha) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) {
    console.error('[auth]', error);
    if (/invalid login|credentials/i.test(error.message)) throw new ErroApp('E-mail ou senha incorretos. Se ainda não criou uma senha, entre pelo link do e-mail.');
    if (/rate|seconds|too many/i.test(error.message)) throw new ErroApp('Muitas tentativas. Aguarde um minuto.');
    throw new ErroApp(amigavel(error));
  }
  return data.session;
}
export async function definirSenha(senha) {
  const { error } = await sb.auth.updateUser({ password: senha, data: { tem_senha: true } });
  if (error) {
    console.error('[auth]', error);
    if (/same/i.test(error.message)) throw new ErroApp('Essa já é a sua senha atual. Escolha outra.');
    if (/weak|short|characters|password/i.test(error.message)) throw new ErroApp('Senha fraca. Use pelo menos 8 caracteres, com letras e números.');
    throw new ErroApp(amigavel(error));
  }
}
export async function sair() {
  corretorCache = null;
  carteira.limpar();
  const { error } = await sb.auth.signOut().catch((e) => ({ error: e }));
  // sem internet o Supabase não apaga o acesso do aparelho: apaga aqui, para "Sair" sempre sair
  if (error) for (const k of Object.keys(localStorage)) if (/^sb-.*auth-token/.test(k)) localStorage.removeItem(k);
}

/** Entrou pelo convite e ainda não criou senha? (contas de antes dos convites não são cobradas) */
export async function precisaSenha() {
  const u = (await sessao())?.user;
  return !!u && !u.user_metadata?.tem_senha && String(u.created_at || '') >= '2026-12-24T23:00:00';
}

// ---------- Convites (só o dono do app; quem confere é o banco) ----------
export async function souAdmin() { return ok(await sb.rpc('cc_sou_admin')) === true; }
export async function listarConvites() { return ok(await sb.rpc('cc_convites')) || []; }
export async function convidar(email, nome) {
  const { error } = await sb.rpc('cc_convidar', { p_email: email, p_nome: nome });
  if (error?.code === '23505') throw new ErroApp('Este e-mail já está liberado.');
  ok({ data: null, error });
}

// ---------- Corretor ----------
let corretorCache = null;
sb.auth.onAuthStateChange((_ev, s) => { if (corretorCache && s?.user?.id !== corretorCache.user_id) corretorCache = null; }); // trocou de conta em outra aba
let corretorEmVoo = null; // duas telas pedindo ao mesmo tempo não criam dois cadastros
export function meuCorretor() {
  if (corretorCache) return Promise.resolve(corretorCache);
  corretorEmVoo ||= buscarCorretor().finally(() => { corretorEmVoo = null; });
  return corretorEmVoo;
}
async function buscarCorretor() {
  const s = await sessao();
  if (!s) throw new ErroApp('Entre para continuar.');
  const uid = s.user.id;
  let c = ok(await sb.from('corretores').select(COLS_CORRETOR).eq('user_id', uid).maybeSingle());
  if (!c) {
    const nome = (s.user.email || '').split('@')[0].replace(/[._-]+/g, ' ').replace(/\d+/g, '').trim();
    c = ok(await sb.from('corretores').insert({ user_id: uid, nome: nome ? nome.charAt(0).toUpperCase() + nome.slice(1) : null }).select(COLS_CORRETOR).single());
  }
  corretorCache = c;
  return c;
}
async function cid() { return (await meuCorretor()).id; }

export async function salvarCorretor(dados) {
  const id = await cid();
  corretorCache = ok(await sb.from('corretores').update(dados).eq('id', id).select(COLS_CORRETOR).single());
  return corretorCache;
}

// ---------- Clientes ----------
/** O Supabase devolve no máximo 1.000 linhas por consulta: busca em páginas até o fim. */
async function todas(consulta) {
  const tudo = [];
  for (;;) {
    const r = await consulta().range(tudo.length, tudo.length + 999);
    const parte = ok(r);
    tudo.push(...parte);
    // o total vem do servidor: vale mesmo se o teto do projeto for menor que 1.000
    if (!parte.length || (r.count != null ? tudo.length >= r.count : parte.length < 1000)) break;
  }
  return [...new Map(tudo.map((x) => [x.id, x])).values()]; // linha que mudou de página no meio não aparece duas vezes
}
const carteira = criarCarteira({
  tudo: () => todas(() => sb.from('clientes').select('*', { count: 'exact' }).order('atualizado_em', { ascending: false, nullsFirst: false }).order('id')),
  desde: (iso) => todas(() => sb.from('clientes').select('*', { count: 'exact' }).gte('atualizado_em', iso).order('atualizado_em', { ascending: false }).order('id')),
  total: async () => { const r = await sb.from('clientes').select('id', { count: 'exact', head: true }); ok(r); return r.count; },
});
let donoCarteira = null;
sb.auth.onAuthStateChange((_ev, s) => { const u = s?.user?.id || null; if (u !== donoCarteira) { donoCarteira = u; carteira.limpar(); } });
export function listarClientes() { return carteira.listar(); }
export async function clientesDesde(ts) {
  let q = sb.from('clientes').select('*').order('criado_em', { ascending: false }).limit(ts ? 200 : 1);
  if (ts) q = q.gt('criado_em', ts);
  return ok(await q);
}
export async function obterCliente(id) {
  const c = ok(await sb.from('clientes').select('*').eq('id', id).maybeSingle());
  if (!c) { carteira.tirar(id); throw new ErroApp('Cliente não encontrado.'); }
  return c;
}
export async function inserirCliente(d) {
  const c = ok(await sb.from('clientes').insert({ ...d, corretor_id: await cid() }).select('*').single());
  carteira.guardar(c);
  return c;
}
export async function inserirClientes(lista) {
  const c = await cid();
  const out = [];
  for (let i = 0; i < lista.length; i += 200) {
    const parte = ok(await sb.from('clientes').insert(lista.slice(i, i + 200).map((d) => ({ ...d, corretor_id: c }))).select('*'));
    carteira.guardar(...parte);
    out.push(...parte);
  }
  return out;
}
export async function atualizarCliente(id, d) {
  const c = ok(await sb.from('clientes').update({ ...d, atualizado_em: new Date().toISOString() }).eq('id', id).select('*').single());
  carteira.guardar(c);
  return c;
}
export async function excluirCliente(id) {
  carteira.limpar();
  const { error } = await sb.rpc('excluir_cliente', { p_id: id });
  carteira.limpar();
  if (!error) return true;
  // Função ainda não criada no banco: apaga na mão (visitas, eventos, cliente).
  if (/PGRST202|could not find the function|does not exist/i.test(`${error.code} ${error.message}`)) {
    ok(await sb.from('visitas').delete().eq('cliente_id', id));
    await sb.from('eventos').delete().eq('cliente_id', id); // pode ser bloqueado pelo banco (trilha só de inclusão)
    ok(await sb.from('clientes').delete().eq('id', id));
    return true;
  }
  ok({ error });
}

// ---------- Visitas ----------
export async function listarVisitas({ de, ate, clienteId } = {}) {
  return todas(() => {
    let q = sb.from('visitas').select('*', { count: 'exact' }).order('quando', { ascending: true }).order('id');
    if (clienteId) q = q.eq('cliente_id', clienteId);
    if (de) q = q.gte('quando', new Date(de).toISOString());
    if (ate) q = q.lte('quando', new Date(ate).toISOString());
    return q;
  });
}
export async function inserirVisita(d) {
  return ok(await sb.from('visitas').insert({ ...d, corretor_id: await cid() }).select('*').single());
}
export async function atualizarVisita(id, d) {
  return ok(await sb.from('visitas').update(d).eq('id', id).select('*').single());
}

// ---------- Eventos ----------
export async function listarEventos(clienteId) {
  return ok(await sb.from('eventos').select('*').eq('cliente_id', clienteId).order('criado_em', { ascending: false }).limit(200));
}
export async function inserirEvento(d) {
  ok(await sb.from('eventos').insert({ ...d, corretor_id: await cid() }));
}

// ---------- Lançamentos ----------
export async function listarLancamentos({ todos = false } = {}) {
  const q = sb.from('lancamentos').select(COLS_LANC);
  return ok(await (todos ? q : q.neq('ativo', false)).order('criado_em', { ascending: false }));
}
export async function inserirLancamento(d) {
  return ok(await sb.from('lancamentos').insert({ ...d, corretor_id: await cid() }).select(COLS_LANC).single());
}
export async function atualizarLancamento(id, d) {
  return ok(await sb.from('lancamentos').update(d).eq('id', id).select(COLS_LANC).single());
}

// ---------- Robô ----------
export async function pausarRobo(clienteId, pausar) {
  const s = await sessao();
  if (!s) throw new ErroApp('Entre para continuar.');
  let r;
  try {
    r = await fetch(`${FUNCOES_URL}/kapso-pausar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ cliente_id: clienteId, pausar: !!pausar }),
    });
  } catch (e) {
    throw new ErroApp('Sem conexão. Confira a internet e tente de novo.', e);
  }
  if (!r.ok) {
    console.error('[kapso-pausar]', r.status, await r.text().catch(() => ''));
    throw new ErroApp(pausar ? 'Não consegui pausar o robô agora.' : 'Não consegui devolver ao robô agora.');
  }
  return r.json().catch(() => ({}));
}

/** Lê uma página de conversas do WhatsApp do corretor logado (função kapso-conversas; nunca envia nada). */
export async function lerConversas(cursor) {
  const s = await sessao();
  if (!s) throw new ErroApp('Entre para continuar.');
  let r;
  try {
    r = await fetch(`${FUNCOES_URL}/kapso-conversas`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${s.access_token}`, apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify(cursor ? { cursor } : {}),
    });
  } catch (e) { throw new ErroApp('Sem conexão. Confira a internet e tente de novo.', e); }
  if (r.status === 404) return { estado: 'desligado' };
  if (!r.ok) throw new ErroApp('Não consegui ler as conversas agora. Tente de novo em alguns minutos.');
  return r.json();
}

/** Conta no servidor as mensagens do dia que entram no limite (vale para todos os aparelhos). */
export async function enviadasServidor() {
  const ini = new Date(`${diaChave()}T00:00:00-03:00`).toISOString();
  return ok(await sb.from('eventos').select('tipo,detalhe').in('tipo', ['whatsapp', 'nota']).gte('criado_em', ini).limit(1000));
}

export async function pedidosAutorizacao() {
  const desde = new Date(Date.now() - 30 * 864e5).toISOString();
  return todas(() => sb.from('eventos').select('id,cliente_id,criado_em', { count: 'exact' }).eq('tipo', 'whatsapp').ilike('detalhe', 'Pedido de autorização%').gte('criado_em', desde).order('criado_em').order('id'));
}

// ---------- Avisos ----------
export async function listarAvisos() {
  return ok(await sb.from('avisos').select('*').order('criado_em', { ascending: false }).limit(50));
}
export async function marcarAvisoLido(id) {
  ok(await sb.from('avisos').update({ lido: true }).eq('id', id));
}
