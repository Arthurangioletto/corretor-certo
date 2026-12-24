// Corretor Certo — lê as conversas do WhatsApp do corretor (via oficial: Kapso/Meta) para ele escolher quem vira cliente.
// Publicar com verify_jwt = true. SOMENTE LEITURA: só faz GET na Kapso. Não envia mensagem e não grava nada no banco.
//
// Contrato: POST {cursor?: string} com o JWT do corretor.
// Resposta: {estado:'ok', conversas:[{telefone,nome,ultima,mensagens:[{texto,em}]}], proximo:string|null}
//        ou {estado:'sem_numero'} (corretor sem número ligado) ou {estado:'desligado'} (falta KAPSO_API_KEY).
// O número vem do cadastro do corretor logado (RLS), nunca do pedido: ninguém lê conversa de outro número.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { cursorValido, resumirConversa, textosDoCliente, urlConversas, urlMensagens } from './regras.ts';

const ORIGENS = (Deno.env.get('ALLOWED_ORIGIN') || 'https://corretor-certo-24ec.onrender.com,http://localhost:5173,http://localhost:4173')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

async function lerKapso(url: string, chave: string): Promise<Record<string, unknown>> {
  const r = await fetch(url, { headers: { 'X-API-Key': chave, Accept: 'application/json' }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) {
    await r.body?.cancel();
    throw new Error(`kapso_${r.status}`);
  }
  return await r.json();
}

Deno.serve(async (req) => {
  const cors: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const origem = req.headers.get('Origin');
  if (origem && ORIGENS.includes(origem)) cors['Access-Control-Allow-Origin'] = origem;
  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { erro: 'use POST' });
  if (origem && !ORIGENS.includes(origem)) return json(403, { erro: 'origem não permitida' });
  const auth = req.headers.get('Authorization') ?? '';
  if (!/^Bearer\s+\S+$/.test(auth)) return json(401, { erro: 'login necessário' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eU } = await sb.auth.getUser(auth.replace(/^Bearer\s+/, ''));
  if (eU || !u?.user) return json(401, { erro: 'sessão inválida' });

  let cursor: string | null | undefined;
  try {
    const t = await req.text();
    if (t.length > 2048) return json(413, { erro: 'corpo muito grande' });
    cursor = cursorValido(t ? JSON.parse(t)?.cursor : null);
  } catch {
    return json(400, { erro: 'JSON inválido' });
  }
  if (cursor === undefined) return json(400, { erro: 'cursor inválido' });

  const { data: c, error: eC } = await sb.from('corretores').select('kapso_phone_number_id').eq('user_id', u.user.id).maybeSingle();
  if (eC) {
    console.error('kapso-conversas corretor', eC.code);
    return json(500, { erro: 'falha interna' });
  }
  const pnid = c?.kapso_phone_number_id;
  if (!pnid) return json(200, { estado: 'sem_numero' });
  const chave = Deno.env.get('KAPSO_API_KEY');
  if (!chave) return json(200, { estado: 'desligado' });

  try {
    const pag = await lerKapso(urlConversas(pnid, cursor), chave);
    const lista = (Array.isArray(pag.data) ? pag.data : []).map(resumirConversa).filter((x) => !!x);
    const conversas = [];
    for (let i = 0; i < lista.length; i += 5) {
      conversas.push(...await Promise.all(lista.slice(i, i + 5).map(async (x) => {
        const m = await lerKapso(urlMensagens(pnid, x!.id), chave);
        return { telefone: x!.telefone, nome: x!.nome, ultima: x!.ultima, mensagens: textosDoCliente(m.data, x!.telefone) };
      })));
    }
    const paging = pag.paging as { cursors?: { after?: string } } | undefined;
    const proximo = paging?.cursors?.after;
    return json(200, { estado: 'ok', conversas, proximo: typeof proximo === 'string' && proximo && proximo !== cursor && lista.length ? proximo : null });
  } catch (e) {
    console.error('kapso-conversas', (e as Error)?.message); // sem telefone nem texto no log
    return json(502, { erro: 'não consegui ler as conversas agora' });
  }
});
