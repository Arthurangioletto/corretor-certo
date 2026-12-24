// Corretor Certo — webhook chamado pelo agente da Kapso (servidor a servidor).
// Publicar com: supabase functions deploy kapso-webhook --no-verify-jwt
// (a Kapso não tem JWT do Supabase; a autenticação é feita aqui, abaixo).
//
// Contrato: POST JSON {acao, phone_number_id, ...}. Ações: status, lancamentos, salvar_cliente,
// marcar_visita. Detalhes e exemplos em docs/kapso-integracao.md.
//
// Autenticação (fail-closed):
//  - KAPSO_WEBHOOK_SECRET precisa existir (senão 503 "não configurado").
//  - Vale a chamada se o header X-CC-Secret for igual (tempo constante) a
//      a) KAPSO_WEBHOOK_SECRET, ou
//      b) corretores.webhook_segredo do corretor dono do phone_number_id (se a coluna existir;
//         vem com a migração v2). Com KAPSO_SO_SEGREDO_CORRETOR=1, só (b) é aceito.
//  - Ou, se KAPSO_WEBHOOK_HMAC_SECRET existir, se X-Webhook-Signature for o HMAC-SHA256 (hex) do
//    corpo cru com esse segredo (formato dos webhooks assinados da Kapso).
//
// O robô não faz o cliente voltar no funil, não decide venda/perda e nunca mexe em "não contatar".
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import {
  deveResponder,
  erroColunaInexistente,
  iguaisTempoConstante,
  LIMITE_CORPO,
  mesclarResumo,
  ORIGEM_CLIENTE,
  ORIGEM_CONSENTIMENTO,
  type Payload,
  proximaEtapa,
  validarPayload,
  variantesTelefone,
} from './regras.ts';

type Corretor = { id: string; robo_ativo: boolean | null; webhook_segredo?: string | null };
type Cliente = {
  id: string;
  nome: string | null;
  etapa: string | null;
  autorizou: boolean | null;
  robo_pausado: boolean | null;
  kapso_conversa_id: string | null;
  resumo_robo?: string | null;
  objetivo?: string | null;
  regiao?: string | null;
  faixa_valor?: string | null;
  quartos?: number | null;
  fgts?: boolean | null;
};
type Erro = { code?: string | null; message?: string | null } | null;

const CABECALHOS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' };
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: CABECALHOS });

let _admin: SupabaseClient | null = null;
function admin(): SupabaseClient {
  if (!_admin) {
    _admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return _admin;
}

function log(onde: string, e: Erro | unknown) {
  const x = e as { code?: string; message?: string };
  console.error(`kapso-webhook ${onde}`, x?.code ?? '', x?.message ?? String(e));
}

/** Lê o corpo cru com limite de tamanho (não confia só no Content-Length). */
async function lerCorpo(req: Request): Promise<Uint8Array | null> {
  const cl = Number(req.headers.get('content-length') ?? '0');
  if (cl > LIMITE_CORPO) return null;
  if (!req.body) return new Uint8Array();
  const leitor = req.body.getReader();
  const partes: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await leitor.read();
    if (done) break;
    total += value.byteLength;
    if (total > LIMITE_CORPO) {
      await leitor.cancel();
      return null;
    }
    partes.push(value);
  }
  const tudo = new Uint8Array(total);
  let p = 0;
  for (const parte of partes) {
    tudo.set(parte, p);
    p += parte.byteLength;
  }
  return tudo;
}

async function hmacHex(segredo: string, dados: Uint8Array): Promise<string> {
  const chave = await crypto.subtle.importKey('raw', new TextEncoder().encode(segredo), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', chave, dados as BufferSource));
  return Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Corretor pelo phone_number_id. Lê webhook_segredo se a coluna existir. */
async function buscarCorretor(pni: string): Promise<{ corretor: Corretor | null; erro: boolean }> {
  const tentar = (cols: string) =>
    admin().from('corretores').select(cols).eq('kapso_phone_number_id', pni).limit(2);
  let { data, error } = await tentar('id, robo_ativo, webhook_segredo');
  if (error && erroColunaInexistente(error)) ({ data, error } = await tentar('id, robo_ativo'));
  if (error) {
    log('corretor', error);
    return { corretor: null, erro: true };
  }
  const linhas = (data ?? []) as unknown as Corretor[];
  if (linhas.length > 1) {
    console.error('kapso-webhook: phone_number_id ligado a mais de um corretor — recusado');
    return { corretor: null, erro: false };
  }
  return { corretor: linhas[0] ?? null, erro: false };
}

async function buscarCliente(corretorId: string, telefone: string): Promise<{ cliente: Cliente | null; erro: Erro }> {
  const { data, error } = await admin().from('clientes')
    .select('id, nome, etapa, autorizou, robo_pausado, kapso_conversa_id, resumo_robo, objetivo, regiao, faixa_valor, quartos, fgts')
    .eq('corretor_id', corretorId)
    .in('telefone', variantesTelefone(telefone))
    .order('criado_em', { ascending: true })
    .limit(1);
  return { cliente: ((data ?? [])[0] as Cliente | undefined) ?? null, erro: error };
}

async function registrarEvento(corretorId: string, clienteId: string | null, detalhe: string) {
  const { error } = await admin().from('eventos').insert({
    corretor_id: corretorId, cliente_id: clienteId, tipo: 'robo', detalhe: detalhe.slice(0, 1000),
  });
  if (error) log('evento', error);
}

/** update/insert tolerante à falta de resumo_robo_em (migração v2 ainda não aplicada). */
async function gravarCliente(
  modo: 'update' | 'insert',
  valores: Record<string, unknown>,
  filtro?: { id: string; corretor_id: string },
): Promise<{ id: string | null; erro: Erro }> {
  const exec = (v: Record<string, unknown>) => {
    const t = admin().from('clientes');
    const q = modo === 'insert'
      ? t.insert(v).select('id')
      : t.update(v).eq('id', filtro!.id).eq('corretor_id', filtro!.corretor_id).select('id');
    return q.maybeSingle();
  };
  let { data, error } = await exec(valores);
  if (error && erroColunaInexistente(error) && 'resumo_robo_em' in valores) {
    const { resumo_robo_em: _, ...sem } = valores;
    ({ data, error } = await exec(sem));
  }
  return { id: (data as { id: string } | null)?.id ?? null, erro: error };
}

// ---------------------------------------------------------------------------
// Ações
// ---------------------------------------------------------------------------

async function acaoStatus(c: Corretor, p: Extract<Payload, { acao: 'status' }>) {
  const { cliente, erro } = await buscarCliente(c.id, p.telefone);
  if (erro) {
    log('status', erro);
    return json(500, { erro: 'falha interna' });
  }
  const responder = deveResponder(c, cliente);
  return json(200, {
    responder,
    etapa: cliente?.etapa ?? null,
    nome: cliente?.nome ?? null,
    autorizou: cliente?.autorizou === true,
    cliente_novo: !cliente,
    // O que já foi contado: o robô não deve perguntar de novo.
    ja_sabemos: cliente
      ? Object.fromEntries(Object.entries({
        objetivo: cliente.objetivo, regiao: cliente.regiao, faixa_valor: cliente.faixa_valor,
        quartos: cliente.quartos, fgts: cliente.fgts, resumo: cliente.resumo_robo,
      }).filter(([, val]) => val !== null && val !== undefined && val !== ''))
      : {},
    ...(responder ? {} : { motivo: c.robo_ativo !== true ? 'robo_desligado' : cliente?.etapa === 'nao_contatar' ? 'nao_contatar' : 'corretor_assumiu' }),
  });
}

async function acaoLancamentos(c: Corretor) {
  // Regras do formulário do corretor (corretores.robo_config). Sem config ou com erro: o mais restritivo (sem preço).
  let cfg: Record<string, unknown> = {};
  {
    const { data, error } = await admin().from('corretores').select('robo_config').eq('id', c.id).maybeSingle();
    if (error) log('lancamentos/config', error);
    else if (data?.robo_config && typeof data.robo_config === 'object') cfg = data.robo_config as Record<string, unknown>;
  }
  const regra = cfg.preco_regra === 'tabela' || cfg.preco_regra === 'a_partir' ? cfg.preco_regra : 'nao';

  const { data, error } = await admin().from('lancamentos')
    .select('id, nome, bairro, preco_a_partir, condicoes, entrega, tipologias, detalhes, link_arquivos, link_tabela, tabela_validade')
    .eq('corretor_id', c.id)
    .eq('ativo', true)
    .order('nome', { ascending: true })
    .limit(30);
  if (error) {
    log('lancamentos', error);
    return json(500, { erro: 'falha interna' });
  }
  const lancamentos = (data ?? []).map((l) => {
    const { preco_a_partir, condicoes, link_tabela, tabela_validade, ...resto } = l;
    // tabela vencida: sem preço, condição nem link (o corretor confirma)
    const vencida = !!tabela_validade && new Date(`${tabela_validade}T23:59:59-03:00`).getTime() < Date.now();
    const detalhes = typeof l.detalhes === 'string' && l.detalhes.length > 600 ? l.detalhes.slice(0, 600) + '\u2026' : l.detalhes;
    return {
      ...resto,
      detalhes,
      ...(regra !== 'nao' && !vencida ? { preco_a_partir } : {}),
      ...(regra === 'tabela' && !vencida ? { condicoes, link_tabela } : {}),
    };
  });
  const txt = (k: string) => (typeof cfg[k] === 'string' && cfg[k] ? (cfg[k] as string) : undefined);
  return json(200, {
    lancamentos,
    regra_preco: regra,
    regras: {
      tom: txt('tom'), nunca: txt('nunca'), assumir: txt('assumir'), duvidas: txt('duvidas'), regioes: txt('regioes'),
      horario_corretor: txt('horario'),
    },
  });
}

async function acaoSalvarCliente(c: Corretor, p: Extract<Payload, { acao: 'salvar_cliente' }>) {
  const agora = new Date().toISOString();
  let { cliente, erro } = await buscarCliente(c.id, p.telefone);
  if (erro) {
    log('salvar/buscar', erro);
    return json(500, { erro: 'falha interna' });
  }

  if (cliente?.etapa === 'nao_contatar') {
    // O titular pediu para não ser contatado: o robô não grava nada e não deve responder.
    return json(200, { ok: true, cliente_id: cliente.id, etapa: 'nao_contatar', responder: false, ignorado: true });
  }

  const v: Record<string, unknown> = { ...p.campos, atualizado_em: agora };
  if (p.campos.resumo_robo) {
    v.resumo_robo = mesclarResumo(cliente?.resumo_robo, p.campos.resumo_robo);
    v.resumo_robo_em = agora;
  }

  const novaEtapa = proximaEtapa(cliente?.etapa ?? null, p.etapa);
  if (novaEtapa) v.etapa = novaEtapa;

  // Consentimento: só concede (nunca revoga nem reescreve um registro existente).
  const concedeu = !!p.consentimento && cliente?.autorizou !== true;
  if (concedeu) {
    v.autorizou = true;
    v.consentimento_em = agora;
    v.consentimento_origem = ORIGEM_CONSENTIMENTO;
    v.consentimento_texto = p.consentimento!.texto;
  }
  // Pediu para parar: sai de todas as filas na hora (LGPD e proteção do número). O corretor pode reverter na ficha.
  if (p.pediu_parar) Object.assign(v, { robo_pausado: true, etapa: 'nao_contatar', autorizou: false, proximo_followup: null });

  let clienteId: string | null;
  if (cliente) {
    const r = await gravarCliente('update', v, { id: cliente.id, corretor_id: c.id });
    if (r.erro) {
      log('salvar/update', r.erro);
      return json(500, { erro: 'falha ao gravar' });
    }
    clienteId = cliente.id;
  } else {
    if (!v.autorizou) v.autorizou = false;
    const r = await gravarCliente('insert', {
      ...v, corretor_id: c.id, telefone: p.telefone, origem: ORIGEM_CLIENTE, nome: p.campos.nome ?? null,
    });
    if (r.erro?.code === '23505') {
      // outra chamada criou o mesmo cliente ao mesmo tempo: atualiza o que existe
      ({ cliente } = await buscarCliente(c.id, p.telefone));
      if (!cliente) return json(500, { erro: 'falha ao gravar' });
      if (cliente.etapa === 'nao_contatar') return json(200, { ok: true, cliente_id: cliente.id, etapa: 'nao_contatar', responder: false, ignorado: true });
      if (!p.pediu_parar) { delete v.etapa; if (!concedeu) delete v.autorizou; }
      const r2 = await gravarCliente('update', v, { id: cliente.id, corretor_id: c.id });
      if (r2.erro) {
        log('salvar/update2', r2.erro);
        return json(500, { erro: 'falha ao gravar' });
      }
      clienteId = cliente.id;
    } else if (r.erro || !r.id) {
      log('salvar/insert', r.erro);
      return json(500, { erro: 'falha ao gravar' });
    } else {
      clienteId = r.id;
    }
  }

  const partes: string[] = [cliente ? 'Robô atualizou o cliente' : 'Robô cadastrou o cliente pelo WhatsApp'];
  const nomes: Record<string, string> = {
    nome: 'nome', objetivo: 'objetivo', regiao: 'região', faixa_valor: 'faixa', quartos: 'quartos', fgts: 'FGTS', resumo_robo: 'resumo',
  };
  const campos = Object.keys(p.campos).filter((k) => k in nomes).map((k) => nomes[k]);
  if (campos.length) partes.push('campos: ' + campos.join(', '));
  if (v.etapa && v.etapa !== cliente?.etapa) partes.push(`etapa: ${cliente?.etapa ?? '—'} → ${v.etapa}`);
  if (concedeu) partes.push('consentimento registrado pelo robô');
  if (p.pediu_parar) partes.push('cliente pediu para parar: marcado como "não contatar" e robô pausado. Se foi engano, mude a etapa na ficha');
  await registrarEvento(c.id, clienteId, partes.join(' · '));

  return json(200, {
    ok: true,
    cliente_id: clienteId,
    etapa: (v.etapa as string | undefined) ?? cliente?.etapa ?? null,
    responder: !p.pediu_parar && deveResponder(c, cliente),
  });
}

async function acaoMarcarVisita(c: Corretor, p: Extract<Payload, { acao: 'marcar_visita' }>) {
  const { cliente, erro } = await buscarCliente(c.id, p.telefone);
  if (erro) {
    log('visita/buscar', erro);
    return json(500, { erro: 'falha interna' });
  }
  if (!cliente) return json(404, { erro: 'cliente não encontrado: chame salvar_cliente antes' });
  if (cliente.etapa === 'nao_contatar') return json(409, { erro: 'cliente marcado como não contatar', responder: false });

  if (p.lancamento_id) {
    const { data: l, error } = await admin().from('lancamentos').select('id')
      .eq('id', p.lancamento_id).eq('corretor_id', c.id).maybeSingle();
    if (error) {
      log('visita/lancamento', error);
      return json(500, { erro: 'falha interna' });
    }
    if (!l) return json(400, { erro: 'lancamento_id não é deste corretor' });
  }

  const buscarVisita = () =>
    admin().from('visitas').select('id, status').eq('cliente_id', cliente.id).eq('quando', p.quando).limit(1).maybeSingle();

  let { data: visita, error: eV } = await buscarVisita();
  if (eV) {
    log('visita/existente', eV);
    return json(500, { erro: 'falha interna' });
  }
  let criada = false;
  if (!visita) {
    const ins = await admin().from('visitas').insert({
      corretor_id: c.id, cliente_id: cliente.id, lancamento_id: p.lancamento_id ?? null,
      quando: p.quando, local: p.local ?? null, status: 'marcada', observacao: p.observacao ?? null,
    }).select('id, status').maybeSingle();
    if (ins.error?.code === '23505') {
      ({ data: visita } = await buscarVisita()); // corrida com outra chamada idêntica
    } else if (ins.error) {
      log('visita/insert', ins.error);
      return json(500, { erro: 'falha ao gravar' });
    } else {
      visita = ins.data;
      criada = true;
    }
  }

  let etapa = cliente.etapa;
  if (criada) {
    const nova = proximaEtapa(cliente.etapa, 'visita');
    const v: Record<string, unknown> = { atualizado_em: new Date().toISOString() };
    if (nova) v.etapa = nova;
    if (p.kapso_conversa_id && !cliente.kapso_conversa_id) v.kapso_conversa_id = p.kapso_conversa_id;
    const { error } = await admin().from('clientes').update(v).eq('id', cliente.id).eq('corretor_id', c.id);
    if (error) log('visita/etapa', error);
    else if (nova) etapa = nova;

    const quandoSP = new Date(p.quando).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    await registrarEvento(c.id, cliente.id,
      `Robô marcou visita para ${quandoSP}` + (p.local ? ` · ${p.local}` : '') + (nova ? ` · etapa: ${cliente.etapa} → ${nova}` : ''));
  }

  return json(criada ? 201 : 200, { ok: true, visita_id: visita?.id ?? null, ja_existia: !criada, etapa });
}

// ---------------------------------------------------------------------------
// Servidor
// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ erro: 'use POST' }), { status: 405, headers: { ...CABECALHOS, Allow: 'POST' } });

  const segredoGlobal = Deno.env.get('KAPSO_WEBHOOK_SECRET') ?? '';
  const segredoHmac = Deno.env.get('KAPSO_WEBHOOK_HMAC_SECRET') ?? '';
  if (segredoGlobal.length < 16) return json(503, { erro: 'não configurado' });

  const bruto = await lerCorpo(req);
  if (!bruto) return json(413, { erro: 'corpo muito grande' });

  let corpo: unknown;
  try {
    corpo = JSON.parse(new TextDecoder().decode(bruto));
  } catch {
    return json(400, { erro: 'JSON inválido' });
  }

  // 1) segredos que não dependem do banco
  const enviado = req.headers.get('x-cc-secret') ?? '';
  const soPorCorretor = Deno.env.get('KAPSO_SO_SEGREDO_CORRETOR') === '1';
  let autenticado = !soPorCorretor && enviado.length > 0 && iguaisTempoConstante(enviado, segredoGlobal);
  if (!autenticado && segredoHmac) {
    const assinatura = (req.headers.get('x-webhook-signature') ?? '').trim().toLowerCase().replace(/^sha256=/, '');
    if (assinatura) autenticado = iguaisTempoConstante(assinatura, await hmacHex(segredoHmac, bruto));
  }

  // 2) corretor pelo phone_number_id (também serve para o segredo por corretor)
  const pniBruto = (corpo as { phone_number_id?: unknown } | null)?.phone_number_id;
  const pni = typeof pniBruto === 'number' ? String(pniBruto) : pniBruto;
  let corretor: Corretor | null = null;
  if (typeof pni === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(pni)) {
    if (!autenticado && !enviado) return json(401, { erro: 'não autorizado' }); // nem consulta o banco
    const r = await buscarCorretor(pni);
    if (r.erro) return json(500, { erro: 'falha interna' });
    corretor = r.corretor;
    // segredo por corretor (coluna webhook_segredo, migração v2)
    if (!autenticado && corretor?.webhook_segredo && enviado) {
      autenticado = iguaisTempoConstante(enviado, corretor.webhook_segredo);
    }
  }
  if (!autenticado) return json(401, { erro: 'não autorizado' }); // não diz o que estava errado

  const v = validarPayload(corpo);
  // Consulta de status com telefone que não é brasileiro (ex.: número simulado do painel de teste da Kapso): não é erro.
  // Não grava nada; o robô segue atendendo se estiver ligado. Gravar cliente continua exigindo telefone válido.
  if (!v.ok && (corpo as { acao?: unknown } | null)?.acao === 'status' && v.erro === 'telefone inválido') {
    if (!corretor) return json(404, { erro: 'número não vinculado a um corretor' });
    return json(200, {
      responder: corretor.robo_ativo === true, etapa: null, nome: null, autorizou: false, cliente_novo: true, telefone_valido: false,
    });
  }
  if (!v.ok) return json(400, { erro: v.erro });
  const p = v.dados;
  if (!corretor) return json(404, { erro: 'número não vinculado a um corretor' });

  try {
    switch (p.acao) {
      case 'status':
        return await acaoStatus(corretor, p);
      case 'lancamentos':
        return await acaoLancamentos(corretor);
      case 'salvar_cliente':
        return await acaoSalvarCliente(corretor, p);
      case 'marcar_visita':
        return await acaoMarcarVisita(corretor, p);
    }
  } catch (e) {
    log('inesperado', e);
    return json(500, { erro: 'falha interna' });
  }
});
