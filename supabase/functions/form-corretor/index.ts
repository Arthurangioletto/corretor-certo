// Corretor Certo — recebe o formulário do corretor e grava no CRM (perfil do robô + lançamentos).
// Publicar sem JWT (o formulário é público; a autorização é o token do link):
//   supabase functions deploy form-corretor --no-verify-jwt
//
// Contrato: POST JSON {token, nome, creci, regiao, aviso, horario, tom, preco, nunca, assumir, duvidas,
//   pasta, c1..c6, emps:[{emp,bairro,tipo,valor,entrega,dif,decorado}]}.
// - token = corretores.form_token (64 hex). Só dá acesso ao envio do formulário daquele corretor.
// - Grava corretores.nome/creci (se preenchidos) e corretores.robo_config; NÃO mexe em whatsapp,
//   kapso_* nem robo_ativo.
// - Lançamentos: insere os novos (origem 'formulario') e DESATIVA os antigos do formulário. Não apaga nada.
// - CORS: ALLOWED_ORIGIN (lista) — padrão: app no Render + localhost.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { LIMITE_CORPO, TOKEN_RE, validarForm } from './regras.ts';

const ORIGENS_PADRAO = 'https://corretor-certo-24ec.onrender.com,http://localhost:5173,http://localhost:4173';
const ORIGENS = (Deno.env.get('ALLOWED_ORIGIN') || ORIGENS_PADRAO)
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

let _admin: SupabaseClient | null = null;
function admin(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

function cors(req: Request): Record<string, string> {
  const h: Record<string, string> = {
    'Access-Control-Allow-Headers': 'content-type, authorization, apikey, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const o = req.headers.get('Origin');
  if (o && ORIGENS.includes(o)) h['Access-Control-Allow-Origin'] = o;
  return h;
}

Deno.serve(async (req) => {
  const c = cors(req);
  const json = (status: number, corpo: unknown) =>
    new Response(JSON.stringify(corpo), {
      status, headers: { ...c, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
    });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: c });
  if (req.method !== 'POST') return json(405, { erro: 'use POST' });

  const cl = Number(req.headers.get('content-length') ?? '0');
  if (cl > LIMITE_CORPO) return json(413, { erro: 'corpo muito grande' });
  const texto = await req.text();
  if (texto.length > LIMITE_CORPO) return json(413, { erro: 'corpo muito grande' });

  let corpo: unknown;
  try { corpo = JSON.parse(texto || '{}'); } catch { return json(400, { erro: 'JSON inválido' }); }

  const token = (corpo as { token?: unknown } | null)?.token;
  if (typeof token !== 'string' || !TOKEN_RE.test(token)) return json(401, { erro: 'link inválido' });

  const { data: cor, error: eCor } = await admin().from('corretores')
    .select('id, nome, creci, form_enviado_em').eq('form_token', token).maybeSingle();
  if (eCor) { console.error('form-corretor corretor', eCor.code, eCor.message); return json(500, { erro: 'falha interna' }); }
  if (!cor) return json(401, { erro: 'link inválido' });

  if (cor.form_enviado_em && Date.now() - Date.parse(cor.form_enviado_em) < 5000) {
    return json(429, { erro: 'aguarde alguns segundos e tente de novo' });
  }

  const v = validarForm(corpo);
  if (!v.ok) return json(400, { erro: v.erro });
  const { corretor, config, lancamentos } = v.dados;

  const agora = new Date().toISOString();
  const { error: eUp } = await admin().from('corretores').update({
    nome: corretor.nome ?? cor.nome, creci: corretor.creci ?? cor.creci,
    robo_config: config, form_enviado_em: agora,
  }).eq('id', cor.id);
  if (eUp) { console.error('form-corretor update', eUp.code, eUp.message); return json(500, { erro: 'falha ao gravar' }); }

  let novos: string[] = [];
  if (lancamentos.length) {
    const { data, error } = await admin().from('lancamentos')
      .insert(lancamentos.map((l) => ({ ...l, corretor_id: cor.id, origem: 'formulario', ativo: true })))
      .select('id');
    if (error) { console.error('form-corretor insert', error.code, error.message); return json(500, { erro: 'falha ao gravar lançamentos' }); }
    novos = (data ?? []).map((r: { id: string }) => r.id);

    const { error: eOld } = await admin().from('lancamentos').update({ ativo: false })
      .eq('corretor_id', cor.id).eq('origem', 'formulario').eq('ativo', true).not('id', 'in', `(${novos.join(',')})`);
    if (eOld) console.error('form-corretor desativar', eOld.code, eOld.message);
  }

  const { error: eEv } = await admin().from('eventos').insert({
    corretor_id: cor.id, cliente_id: null, tipo: 'formulario',
    detalhe: `Formulário recebido: ${lancamentos.length} lançamento(s), preço: ${config.preco_regra}`,
  });
  if (eEv) console.error('form-corretor evento', eEv.code, eEv.message);

  return json(200, { ok: true, lancamentos: lancamentos.length, preco_regra: config.preco_regra });
});
