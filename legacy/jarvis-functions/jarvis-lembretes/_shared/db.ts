import { createClient } from "jsr:@supabase/supabase-js@2";

// Cliente com a service role key: só roda dentro das Edge Functions, nunca no navegador.
export const db = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

// Comparação de segredos em tempo constante
export function segredoConfere(recebido: string | null, esperado: string | undefined): boolean {
  if (!recebido || !esperado) return false;
  const a = new TextEncoder().encode(recebido);
  const b = new TextEncoder().encode(esperado);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

// Segredos gerados no cofre do banco (jarvis_cron, jarvis_agente). Guardados em memória por 5 minutos.
const cacheSegredos = new Map<string, { valor: string; ate: number }>();
export type NomeSegredo = "jarvis_cron" | "jarvis_agente" | "jarvis_dono" | "anthropic_key";
export function esquecerSegredo(nome: NomeSegredo) { cacheSegredos.delete(nome); }
export async function segredo(nome: NomeSegredo): Promise<string | undefined> {
  const c = cacheSegredos.get(nome);
  if (c && c.ate > Date.now()) return c.valor;
  const { data, error } = await db.rpc("segredo_jarvis", { nome });
  if (error || !data) return undefined;
  cacheSegredos.set(nome, { valor: String(data), ate: Date.now() + 300_000 });
  return String(data);
}
