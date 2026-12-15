// Corretor Certo — o corretor (logado no app) assume a conversa (pausa o robô) ou devolve ao robô.
// Publicar com verify_jwt = true:  supabase functions deploy kapso-pausar
//
// Contrato: POST {cliente_id: uuid, pausar: boolean} com Authorization: Bearer <JWT do corretor>.
// Resposta: {ok: true, robo_pausado: boolean, kapso: "nao_configurado" | "ok" | "erro_..." | ...}.
//
// 1) O dono do cliente é conferido pelo RLS: a consulta usa o JWT do próprio usuário + anon key.
// 2) Só depois dessa checagem a gravação de robo_pausado usa a service role (o app não tem grant
//    de UPDATE nessa coluna).
// 3) Mecanismo principal da pausa: o agente da Kapso chama kapso-webhook {acao:"status"} antes de
//    responder; com robo_pausado = true recebe responder:false e faz handoff.
// 4) Aviso imediato à Kapso (opcional, best-effort, 5 s): se KAPSO_API_KEY e KAPSO_HANDOFF_URL
//    existirem e o cliente tiver kapso_conversa_id, faz POST em KAPSO_HANDOFF_URL ({conversa_id} é
//    substituído) com o header X-API-Key. Falha aqui não desfaz a pausa.
// CORS: ALLOWED_ORIGIN = lista separada por vírgula (padrão: app no Render + localhost 5173/4173).
import { createClient } from 'npm:@supabase/supabase-js@2';

const ORIGENS_PADRAO = 'https://corretor-certo-24ec.onrender.com,http://localhost:5173,http://localhost:4173';
const ORIGENS = (Deno.env.get('ALLOWED_ORIGIN') || ORIGENS_PADRAO)
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LIMITE_CORPO = 4096;

function cabecalhosCors(req: Request): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const origem = req.headers.get('Origin');
  if (origem && ORIGENS.includes(origem)) h['Access-Control-Allow-Origin'] = origem;
  return h;
}

async function avisarKapso(url: string, chave: string, conversaId: string): Promise<string> {
  try {
    const r = await fetch(url.replaceAll('{conversa_id}', encodeURIComponent(conversaId)), {
      method: 'POST',
      headers: { 'X-API-Key': chave, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ reason: 'corretor_assumiu', conversation_id: conversaId }),
      signal: AbortSignal.timeout(5000),
    });
    await r.body?.cancel();
    return r.ok ? 'ok' : 'erro_' + r.status;
  } catch (e) {
    return (e as Error)?.name === 'TimeoutError' ? 'erro_timeout' : 'erro_rede';
  }
}

Deno.serve(async (req) => {
  const cors = cabecalhosCors(req);
  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status,
      headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { erro: 'use POST' });

  const origem = req.headers.get('Origin');
  if (origem && !ORIGENS.includes(origem)) return json(403, { erro: 'origem não permitida' });

  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+$/.test(auth)) return json(401, { erro: 'login necessário' });
  const jwt = auth.replace(/^Bearer\s+/, '');

  const URL_SB = Deno.env.get('SUPABASE_URL');
  const ANON = Deno.env.get('SUPABASE_ANON_KEY');
  const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!URL_SB || !ANON || !SERVICE) return json(503, { erro: 'não configurado' });

  const doUsuario = createClient(URL_SB, ANON, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eU } = await doUsuario.auth.getUser(jwt);
  if (eU || !u?.user) return json(401, { erro: 'sessão inválida' });

  if (Number(req.headers.get('content-length') ?? '0') > LIMITE_CORPO) return json(413, { erro: 'corpo muito grande' });
  let texto: string;
  try {
    texto = await req.text();
  } catch {
    return json(400, { erro: 'corpo inválido' });
  }
  if (texto.length > LIMITE_CORPO) return json(413, { erro: 'corpo muito grande' });
  let b: { cliente_id?: unknown; pausar?: unknown };
  try {
    b = JSON.parse(texto);
  } catch {
    return json(400, { erro: 'JSON inválido' });
  }
  if (typeof b?.cliente_id !== 'string' || !UUID_RE.test(b.cliente_id) || typeof b.pausar !== 'boolean') {
    return json(400, { erro: 'cliente_id (uuid) e pausar (true/false) são obrigatórios' });
  }
  const pausar = b.pausar;

  // RLS: só encontra se o cliente for do corretor logado.
  const { data: cli, error: eC } = await doUsuario.from('clientes')
    .select('id, corretor_id, kapso_conversa_id, robo_pausado')
    .eq('id', b.cliente_id)
    .maybeSingle();
  if (eC) {
    console.error('kapso-pausar select', eC.code, eC.message);
    return json(500, { erro: 'falha interna' });
  }
  if (!cli) return json(404, { erro: 'cliente não encontrado' });

  // Dono conferido acima: agora grava com a service role, presa ao mesmo id + corretor_id.
  const admin = createClient(URL_SB, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
  const mudou = cli.robo_pausado !== pausar;
  if (mudou) {
    const { error } = await admin.from('clientes')
      .update({ robo_pausado: pausar, atualizado_em: new Date().toISOString() })
      .eq('id', cli.id)
      .eq('corretor_id', cli.corretor_id);
    if (error) {
      console.error('kapso-pausar update', error.code, error.message);
      return json(500, { erro: 'falha ao gravar' });
    }
  }

  let kapso = 'nao_configurado';
  const chave = Deno.env.get('KAPSO_API_KEY');
  const urlHandoff = Deno.env.get('KAPSO_HANDOFF_URL');
  if (pausar && chave && urlHandoff) {
    kapso = cli.kapso_conversa_id ? await avisarKapso(urlHandoff, chave, cli.kapso_conversa_id) : 'sem_conversa_vinculada';
  }

  if (mudou || kapso !== 'nao_configurado') {
    const detalhe = (pausar ? 'Corretor assumiu a conversa (robô pausado)' : 'Conversa devolvida ao robô')
      + (kapso !== 'nao_configurado' ? ` · Kapso: ${kapso}` : '');
    const evento = { corretor_id: cli.corretor_id, cliente_id: cli.id, tipo: pausar ? 'robo_pausado' : 'robo_retomado', detalhe };
    let { error: eEv } = await admin.from('eventos').insert(evento);
    // se houver CHECK de tipos em eventos que não conheça os novos tipos, cai para o tipo genérico 'robo'
    if (eEv?.code === '23514') ({ error: eEv } = await admin.from('eventos').insert({ ...evento, tipo: 'robo' }));
    if (eEv) console.error('kapso-pausar evento', eEv.code, eEv.message);
  }

  return json(200, { ok: true, robo_pausado: pausar, kapso });
});
