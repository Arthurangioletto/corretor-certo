// Primeiro acesso: cria a conta do dono já confirmada, sem depender de e-mail.
// Só aceita o e-mail do dono (cofre: jarvis_dono) e só funciona enquanto não existe nenhuma conta.
// Depois do primeiro uso, fica desligada para sempre.

import { db, segredo } from "../_shared/db.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ erro: "método inválido" }, 405);

  const corpo = await req.json().catch(() => ({}));
  const email = String(corpo.email ?? "").trim().toLowerCase();
  const senha = String(corpo.senha ?? "");
  const dono = (await segredo("jarvis_dono"))?.toLowerCase();

  if (!dono || email !== dono) return json({ erro: "Este e-mail não é o do dono da Jarvis." }, 403);
  if (senha.length < 8) return json({ erro: "A senha precisa ter 8 ou mais caracteres." }, 400);

  const { data: lista, error: e1 } = await db.auth.admin.listUsers({ page: 1, perPage: 1 });
  if (e1) return json({ erro: "Não consegui verificar as contas." }, 500);
  if (lista.users.length > 0) return json({ erro: "A conta já existe. Use Entrar." }, 409);

  const { error } = await db.auth.admin.createUser({ email, password: senha, email_confirm: true });
  if (error) return json({ erro: "Não consegui criar a conta: " + error.message }, 500);
  return json({ ok: true });
});
