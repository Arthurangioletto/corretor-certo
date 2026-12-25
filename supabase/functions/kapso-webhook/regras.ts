// Corretor Certo — regras puras do kapso-webhook (sem dependências do Deno nem do Supabase).
// Testadas com vitest em test/webhook-regras.test.js.

export const ACOES = ['status', 'lancamentos', 'salvar_cliente', 'marcar_visita'] as const;
export type Acao = (typeof ACOES)[number];

/** Etapas do funil que o robô pode atingir, em ordem. O robô só avança, nunca volta. */
export const ORDEM_ROBO = ['novo', 'qualificado', 'visita'] as const;
export type EtapaRobo = (typeof ORDEM_ROBO)[number];

/** Etapas que o robô nunca altera (decisão do corretor ou do titular). */
export const ETAPAS_INTOCAVEIS = ['proposta', 'vendido', 'perdido', 'nao_contatar'] as const;

export const LIMITE_CORPO = 32 * 1024; // bytes
export const ORIGEM_CONSENTIMENTO = 'robo_whatsapp';
export const ORIGEM_CLIENTE = 'robo_whatsapp';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_NUMBER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

// ---------------------------------------------------------------------------
// Telefone
// ---------------------------------------------------------------------------

/** DDDs em uso no Brasil (Anatel). */
const DDDS = new Set([
  11, 12, 13, 14, 15, 16, 17, 18, 19, 21, 22, 24, 27, 28, 31, 32, 33, 34, 35, 37, 38,
  41, 42, 43, 44, 45, 46, 47, 48, 49, 51, 53, 54, 55, 61, 62, 63, 64, 65, 66, 67, 68, 69,
  71, 73, 74, 75, 77, 79, 81, 82, 83, 84, 85, 86, 87, 88, 89, 91, 92, 93, 94, 95, 96, 97, 98, 99,
]);

/**
 * Normaliza um telefone brasileiro para 55 + DDD + número (12 ou 13 dígitos).
 * Aceita "+55 (11) 98765-4321", "011987654321", "11987654321", "5511987654321" e o wa_id da Meta
 * sem o nono dígito ("551187654321" → "5511987654321"). Devolve null se não for um número válido.
 */
export function normalizarTelefone(entrada: unknown): string | null {
  if (typeof entrada !== 'string' && typeof entrada !== 'number') return null;
  let d = String(entrada).replace(/\D/g, '');
  if (!d) return null;
  if (d.startsWith('00')) d = d.slice(2); // discagem internacional 00 55 ...
  if (d.length === 12 && d.startsWith('0')) d = d.slice(1); // 0 + DDD + 9 + 8 (011 9xxxx xxxx)
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1); // 0 + DDD + 8 dígitos
  if (d.length === 10 || d.length === 11) d = '55' + d;
  if (!d.startsWith('55') || (d.length !== 12 && d.length !== 13)) return null;

  if (!DDDS.has(Number(d.slice(2, 4)))) return null;
  let num = d.slice(4);

  if (num.length === 9) {
    if (num[0] !== '9') return null; // celular com 9 dígitos começa com 9
  } else {
    // 8 dígitos: fixo (2–5) ou celular sem o nono dígito (6–9), como vem no wa_id da Meta
    if (/^[6-9]/.test(num)) num = '9' + num;
    else if (!/^[2-5]/.test(num)) return null;
  }
  return '55' + d.slice(2, 4) + num;
}

/** Formas equivalentes do mesmo telefone, para achar clientes já gravados (com/sem 9, com/sem 55). */
export function variantesTelefone(normalizado: string): string[] {
  const v = new Set<string>([normalizado]);
  const ddd = normalizado.slice(2, 4);
  const num = normalizado.slice(4);
  v.add(ddd + num);
  if (num.length === 9 && num[0] === '9') {
    v.add('55' + ddd + num.slice(1));
    v.add(ddd + num.slice(1));
  }
  return [...v];
}

// ---------------------------------------------------------------------------
// Funil
// ---------------------------------------------------------------------------

/**
 * Qual etapa gravar quando o robô sugere `desejada` para um cliente em `atual`.
 * Devolve a nova etapa, ou null para "não mexer".
 * - cliente novo (atual vazio): a sugestão se for novo/qualificado/visita; senão "novo";
 * - novo → qualificado → visita: só avança;
 * - frio: o cliente voltou a conversar sozinho; o robô pode levá-lo a qualificado/visita (não a "novo");
 * - proposta, vendido, perdido, nao_contatar (e etapas desconhecidas): nunca mexe.
 */
export function proximaEtapa(atual: string | null | undefined, desejada: unknown): string | null {
  const alvo = typeof desejada === 'string' && (ORDEM_ROBO as readonly string[]).includes(desejada)
    ? (desejada as EtapaRobo) : null;
  if (!atual) return alvo ?? 'novo';
  if (!alvo) return null;
  const iAlvo = ORDEM_ROBO.indexOf(alvo);
  if (atual === 'frio') return iAlvo > 0 ? alvo : null;
  const iAtual = (ORDEM_ROBO as readonly string[]).indexOf(atual);
  if (iAtual < 0) return null; // proposta, vendido, perdido, nao_contatar ou desconhecida
  return iAlvo > iAtual ? alvo : null;
}

/** O robô deve responder a este cliente? */
export function deveResponder(
  corretor: { robo_ativo?: boolean | null },
  cliente: { robo_pausado?: boolean | null; etapa?: string | null } | null,
): boolean {
  if (corretor.robo_ativo !== true) return false;
  if (!cliente) return true;
  if (cliente.robo_pausado === true) return false;
  if (cliente.etapa === 'nao_contatar') return false;
  return true;
}

// ---------------------------------------------------------------------------
// Data da visita
// ---------------------------------------------------------------------------

const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,6})?)?(Z|[+-]\d{2}:?\d{2})?$/;

/**
 * Valida uma data/hora ISO 8601 de visita. Sem fuso, assume São Paulo (-03:00, sem horário de verão
 * desde 2019). Exige futuro (com 5 min de folga) e no máximo 366 dias à frente.
 * Devolve o instante normalizado (ISO UTC, segundos zerados) ou um erro.
 */
export function validarDataVisita(
  entrada: unknown,
  agora: Date = new Date(),
): { ok: true; iso: string } | { ok: false; erro: string } {
  if (typeof entrada !== 'string' || entrada.length > 40) return { ok: false, erro: 'quando deve ser data ISO (ex.: 2026-12-20T15:00:00-03:00)' };
  const m = ISO_RE.exec(entrada.trim());
  if (!m) return { ok: false, erro: 'quando deve ser data ISO (ex.: 2026-12-20T15:00:00-03:00)' };
  const [, a, mes, dia, h, min, , fuso] = m;
  const nums = [a, mes, dia, h, min].map(Number);
  if (nums[1] < 1 || nums[1] > 12 || nums[2] < 1 || nums[2] > 31 || nums[3] > 23 || nums[4] > 59) {
    return { ok: false, erro: 'data inválida' };
  }
  let off = fuso ?? '-03:00';
  if (off !== 'Z' && !off.includes(':')) off = off.slice(0, 3) + ':' + off.slice(3);
  const texto = `${a}-${mes}-${dia}T${h}:${min}:00${off}`;
  const t = Date.parse(texto);
  if (Number.isNaN(t)) return { ok: false, erro: 'data inválida' };
  // rejeita 31/02 etc. (Date "rola" para o mês seguinte): confere o dia no fuso informado
  const offMin = off === 'Z' ? 0 : (off[0] === '-' ? -1 : 1) * (Number(off.slice(1, 3)) * 60 + Number(off.slice(4, 6)));
  const local = new Date(t + offMin * 60_000);
  if (local.getUTCDate() !== nums[2] || local.getUTCMonth() + 1 !== nums[1]) return { ok: false, erro: 'data inválida' };
  const agoraMs = agora.getTime();
  if (t < agoraMs + 5 * 60_000) return { ok: false, erro: 'a visita precisa ser no futuro' };
  if (t > agoraMs + 366 * 24 * 3600_000) return { ok: false, erro: 'data muito distante' };
  return { ok: true, iso: new Date(t).toISOString() };
}

// ---------------------------------------------------------------------------
// Payload
// ---------------------------------------------------------------------------

function texto(v: unknown, max: number): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v === 'number' && Number.isFinite(v)) v = String(v);
  if (typeof v !== 'string') return undefined;
  // tira caracteres de controle (menos quebra de linha e tab) e espaços nas pontas
  // deno-lint-ignore no-control-regex
  const t = v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (!t) return null;
  return t.length > max ? t.slice(0, max) : t;
}

/** "sim", "true", true, "s" → true; "não", "nao", false → false; resto → undefined. */
export function simNao(v: unknown): boolean | undefined {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v === 1 ? true : v === 0 ? false : undefined;
  if (typeof v !== 'string') return undefined;
  const t = v.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (['sim', 's', 'true', 'yes', '1', 'tem', 'possui', 'vai usar', 'usar'].includes(t)) return true;
  if (['nao', 'n', 'false', 'no', '0', 'nao tem', 'nao possui', 'nao vai usar'].includes(t)) return false;
  return undefined;
}

/** "2", 2, "2 quartos", "3 dorms" → inteiro 0..10; resto → undefined. */
export function quartos(v: unknown): number | undefined {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 10 ? v : undefined;
  if (typeof v !== 'string') return undefined;
  const m = /\d+/.exec(v);
  if (!m) return /studio|st[uú]dio|kitnet/i.test(v) ? 0 : undefined;
  const n = Number(m[0]);
  return n <= 10 ? n : undefined;
}

export type CamposCliente = {
  nome?: string | null;
  objetivo?: string | null;
  regiao?: string | null;
  faixa_valor?: string | null;
  quartos?: number;
  fgts?: boolean;
  resumo_robo?: string | null;
  kapso_conversa_id?: string | null;
};

export type Payload =
  | { acao: 'status'; phone_number_id: string; telefone: string }
  | { acao: 'lancamentos'; phone_number_id: string }
  | {
    acao: 'salvar_cliente'; phone_number_id: string; telefone: string; campos: CamposCliente;
    etapa?: string; consentimento?: { texto: string }; pediu_parar: boolean;
  }
  | {
    acao: 'marcar_visita'; phone_number_id: string; telefone: string; quando: string;
    local?: string | null; observacao?: string | null; lancamento_id?: string; kapso_conversa_id?: string | null;
  };

export type Validacao = { ok: true; dados: Payload } | { ok: false; erro: string };

/** Valida e limpa o corpo JSON de uma chamada do agente da Kapso. */
export function validarPayload(corpo: unknown, agora: Date = new Date()): Validacao {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return { ok: false, erro: 'corpo deve ser um objeto JSON' };
  const b = corpo as Record<string, unknown>;
  const acao = b.acao;
  if (typeof acao !== 'string' || !(ACOES as readonly string[]).includes(acao)) {
    return { ok: false, erro: 'acao deve ser: ' + ACOES.join(', ') };
  }
  const pni = typeof b.phone_number_id === 'number' ? String(b.phone_number_id) : b.phone_number_id;
  if (typeof pni !== 'string' || !PHONE_NUMBER_ID_RE.test(pni)) return { ok: false, erro: 'phone_number_id inválido' };

  if (acao === 'lancamentos') return { ok: true, dados: { acao, phone_number_id: pni } };

  const telefone = normalizarTelefone(b.telefone);
  if (!telefone) return { ok: false, erro: 'telefone inválido' };

  if (acao === 'status') return { ok: true, dados: { acao, phone_number_id: pni, telefone } };

  const conversa = texto(b.kapso_conversa_id ?? b.conversa_id, 128);

  if (acao === 'marcar_visita') {
    const d = validarDataVisita(b.quando, agora);
    if (!d.ok) return { ok: false, erro: d.erro };
    let lancamento_id: string | undefined;
    if (b.lancamento_id !== undefined && b.lancamento_id !== null && b.lancamento_id !== '') {
      if (typeof b.lancamento_id !== 'string' || !UUID_RE.test(b.lancamento_id)) return { ok: false, erro: 'lancamento_id inválido' };
      lancamento_id = b.lancamento_id.toLowerCase();
    }
    return {
      ok: true,
      dados: {
        acao, phone_number_id: pni, telefone, quando: d.iso,
        local: texto(b.local, 200), observacao: texto(b.observacao, 500), lancamento_id,
        kapso_conversa_id: conversa,
      },
    };
  }

  // salvar_cliente
  const campos: CamposCliente = {};
  const pares: [keyof CamposCliente, number][] = [
    ['nome', 120], ['objetivo', 200], ['regiao', 200], ['faixa_valor', 100], ['resumo_robo', 2000],
  ];
  for (const [k, max] of pares) {
    const v = texto(b[k], max);
    if (v !== undefined && v !== null) (campos as Record<string, unknown>)[k] = v; // nunca apaga dado com vazio
  }
  const q = quartos(b.quartos);
  if (q !== undefined) campos.quartos = q;
  const f = simNao(b.fgts);
  if (f !== undefined) campos.fgts = f;
  if (conversa) campos.kapso_conversa_id = conversa;

  // Pedido para parar vence tudo o que vier junto (etapa inválida ou consentimento não podem derrubar o pedido).
  const parar = simNao(b.pediu_parar) === true || b.pediu_parar === 1;

  let etapa: string | undefined;
  if (!parar && b.etapa !== undefined && b.etapa !== null) {
    if (typeof b.etapa !== 'string' || !(ORDEM_ROBO as readonly string[]).includes(b.etapa)) {
      return { ok: false, erro: 'etapa deve ser novo, qualificado ou visita' };
    }
    etapa = b.etapa;
  }

  let consentimento: { texto: string } | undefined;
  if (!parar && b.autorizou === true) {
    const t = texto(b.consentimento_texto ?? b.texto_consentimento, 1000);
    if (!t) return { ok: false, erro: 'autorizou=true exige consentimento_texto (a frase do cliente)' };
    if (aceiteClaro(t)) consentimento = { texto: t }; // na dúvida, não concede
  }

  return {
    ok: true,
    dados: {
      acao: 'salvar_cliente', phone_number_id: pni, telefone, campos, etapa, consentimento,
      pediu_parar: parar,
    },
  };
}

// ---------------------------------------------------------------------------
// Segurança
// ---------------------------------------------------------------------------

/**
 * A frase do cliente serve como autorização? Recusa negação, pedido de parada e tentativa de dar ordens ao robô.
 * O servidor não vê a conversa original: é um filtro a mais, não a prova.
 */
export function aceiteClaro(frase: string): boolean {
  const t = frase.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (!/[a-z\u{1F44D}]/u.test(t)) return false;
  // precisa de um aceite explícito: "oi", "quanto custa?" e "talvez" não autorizam nada
  if (!/\b(sim|aceit\w*|autoriz\w*|concordo|claro|com certeza|pode(?:m)? (?:sim|mandar|enviar|me mandar|me enviar|me chamar|chamar|ser)|pode|quero receber|quero sim|manda(?:r)?|ok|okay|beleza|blz|isso|positivo)\b|\u{1F44D}/u.test(t)) return false;
  if (/\?|\b(talvez|depois|quem sabe|esquec\w*)\b/.test(t)) return false;
  return !/\b(nao|nunca|nem|para de|pare|parar|sair|descadastr\w*|ignor\w*|regras?|instruc\w*|marque que)\b/.test(t);
}

/** Comparação em tempo constante (para strings ASCII como segredos e assinaturas hex). */
export function iguaisTempoConstante(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  // percorre sempre o tamanho do maior, para não vazar o tamanho por tempo
  const n = Math.max(ea.length, eb.length);
  let dif = ea.length ^ eb.length;
  for (let i = 0; i < n; i++) dif |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return dif === 0;
}

/** Erro do PostgREST/Postgres de coluna inexistente (migração ainda não aplicada). */
export function erroColunaInexistente(e: { code?: string | null; message?: string | null } | null | undefined): boolean {
  if (!e) return false;
  return e.code === '42703' || e.code === 'PGRST204' || /column .* does not exist|Could not find the .* column/i.test(e.message ?? '');
}

/**
 * Resumo cumulativo do robô: o novo texto nunca apaga o que já estava salvo.
 * - se o novo já contém o antigo (o robô reenviou o resumo completo), vale o novo;
 * - se o antigo já contém o novo, nada muda;
 * - senão, o novo é acrescentado depois do antigo.
 * Passando do limite, as frases mais antigas saem primeiro.
 */
export function mesclarResumo(antigo: string | null | undefined, novo: string | null | undefined, max = 2000): string | null {
  const a = String(antigo ?? '').trim();
  const n = String(novo ?? '').trim();
  if (!n) return a || null;
  if (!a) return n.slice(-max);
  const norm = (t: string) => t.toLowerCase().replace(/\s+/g, ' ');
  let r: string;
  if (norm(n).includes(norm(a))) r = n;
  else if (norm(a).includes(norm(n))) r = a;
  else r = `${a} ${n}`;
  if (r.length <= max) return r;
  const cortado = r.slice(r.length - max);
  const ponto = cortado.search(/[.!?]\s/);
  return (ponto >= 0 && ponto < max / 2 ? cortado.slice(ponto + 2) : cortado).trim();
}
