// Corretor Certo — regras puras do kapso-conversas (sem Deno nem Supabase). Testadas em test/conversas.test.js.
export const POR_PAGINA = 10;
export const MAX_MENSAGENS = 100;
export const BASE = 'https://api.kapso.ai/meta/whatsapp/v24.0';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const txt = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Cursor opaco vindo do app: só caracteres de cursor, tamanho limitado. */
export function cursorValido(v: unknown): string | null | undefined {
  if (v === undefined || v === null || v === '') return null;
  return typeof v === 'string' && v.length <= 500 && /^[\w\-+/=.:]+$/.test(v) ? v : undefined;
}

export function urlConversas(pnid: string, after: string | null): string {
  const q = new URLSearchParams({ limit: String(POR_PAGINA), fields: 'kapso(contact_name,messages_count,last_message_timestamp)' });
  if (after) q.set('after', after);
  return `${BASE}/${encodeURIComponent(pnid)}/conversations?${q}`;
}
export function urlMensagens(pnid: string, conversa: string): string {
  const q = new URLSearchParams({ conversation_id: conversa, limit: String(MAX_MENSAGENS), fields: 'kapso(direction)' });
  return `${BASE}/${encodeURIComponent(pnid)}/messages?${q}`;
}

export function resumirConversa(c: unknown): { id: string; telefone: string; nome: string; ultima: string } | null {
  const o = obj(c), k = obj(o.kapso);
  const id = txt(o.id, 100);
  const digitos = txt(o.phone_number, 40).replace(/\D/g, '');
  if (!id || digitos.length < 10) return null; // sem telefone (só nome de usuário): não dá para cadastrar
  return { id, telefone: `+${digitos}`, nome: txt(k.contact_name, 120), ultima: txt(k.last_message_timestamp, 40) || txt(o.last_active_at, 40) };
}

const iso = (v: unknown): string => {
  const s = typeof v === 'number' ? String(v) : txt(v, 40);
  const d = /^\d{9,11}$/.test(s) ? new Date(Number(s) * 1000) : new Date(s);
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

/** Só o que o CLIENTE escreveu, em ordem. As mensagens do corretor não saem daqui. */
export function textosDoCliente(lista: unknown, telefone: string): { texto: string; em: string }[] {
  const tel = telefone.replace(/\D/g, '');
  return (Array.isArray(lista) ? lista : [])
    .map((m) => {
      const o = obj(m);
      const direcao = txt(obj(o.kapso).direction, 20) || (txt(o.from, 40).replace(/\D/g, '') === tel ? 'inbound' : 'outbound');
      if (direcao !== 'inbound') return null;
      const tipo = txt(o.type, 30);
      const texto = txt(obj(o.text).body, 1000) || txt(obj(o[tipo]).caption, 500);
      return texto ? { texto, em: iso(o.timestamp) } : null;
    })
    .filter((x): x is { texto: string; em: string } => !!x)
    .sort((a, b) => a.em.localeCompare(b.em));
}
