// API da Jarvis.
//   App (celular/PC):  Authorization: Bearer <login do Supabase>; só o e-mail do dono (cofre: jarvis_dono) entra.
//   Agente do PC:      x-agente-token: <segredo jarvis_agente do cofre>.

import { db, esquecerSegredo, segredo, segredoConfere } from "../_shared/db.ts";
import { atender, estadoPC, evoluir, MANUAL_INICIAL, talvezRetomar } from "../_shared/cerebro.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void };

const ORIGEM = Deno.env.get("ALLOWED_ORIGIN") ?? "*";
const CORS = {
  "Access-Control-Allow-Origin": ORIGEM,
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info, x-agente-token",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin",
};
const json = (dados: unknown, status = 200) =>
  new Response(JSON.stringify(dados), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

const LIMITE_DIA = Number(Deno.env.get("JARVIS_LIMITE_DIA") ?? 300);

async function ehDono(req: Request): Promise<boolean> {
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const dono = (Deno.env.get("OWNER_EMAIL") || await segredo("jarvis_dono"))?.toLowerCase();
  if (!token || !dono) return false;
  const { data, error } = await db.auth.getUser(token);
  return !error && data.user?.email?.toLowerCase() === dono && !!data.user.email_confirmed_at;
}

const ehAgente = async (req: Request) => segredoConfere(req.headers.get("x-agente-token"), await segredo("jarvis_agente"));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^.*?\/jarvis/, "") || "/";
  const corpo = req.method === "POST" ? await req.json().catch(() => ({})) : {};

  try {
    // ------------------------------------------------ agente do PC
    if (rota.startsWith("/pc/")) {
      if (!(await ehAgente(req))) return json({ erro: "não autorizado" }, 401);

      if (rota === "/pc/ping") {
        const pastas = Array.isArray(corpo.pastas) ? corpo.pastas.map(String).slice(0, 30) : [];
        await db.from("agente_pc").update({ visto_em: new Date().toISOString(), sistema: String(corpo.sistema ?? "").slice(0, 100), pastas }).eq("id", 1);
        if (corpo.inicio) { // agente reiniciou: o que estava em execução se perdeu
          const { data: perdidas } = await db.from("tarefas_pc").update({ status: "erro", resultado: "O agente do PC reiniciou no meio da ação." }).eq("status", "executando").select("rodada_id");
          for (const t of perdidas ?? []) EdgeRuntime.waitUntil(talvezRetomar(t.rodada_id));
        }
        // entrega a próxima tarefa liberada, marcando como em execução
        const { data: fila } = await db.from("tarefas_pc").select("id").eq("status", "pendente").order("id").limit(1);
        if (!fila?.length) return json({ tarefa: null });
        const { data: pega } = await db.from("tarefas_pc").update({ status: "executando", atualizado_em: new Date().toISOString() })
          .eq("id", fila[0].id).eq("status", "pendente").select("id, acao, parametros");
        return json({ tarefa: pega?.[0] ?? null });
      }

      if (rota === "/pc/resultado") {
        const { data } = await db.from("tarefas_pc").update({
          status: corpo.ok ? "concluida" : "erro", resultado: String(corpo.saida ?? "").slice(0, 60000), atualizado_em: new Date().toISOString(),
        }).eq("id", Number(corpo.id)).eq("status", "executando").select("rodada_id");
        if (data?.[0]) EdgeRuntime.waitUntil(talvezRetomar(data[0].rodada_id));
        return json({ ok: true });
      }
      return json({ erro: "rota desconhecida" }, 404);
    }

    // ------------------------------------------------ rotina semanal (pg_cron)
    if (rota === "/cron/evolucao") {
      if (!segredoConfere(req.headers.get("x-cron-secret"), await segredo("jarvis_cron"))) return json({ erro: "não autorizado" }, 401);
      EdgeRuntime.waitUntil(evoluir());
      return json({ ok: true });
    }

    // ------------------------------------------------ app do dono
    if (!(await ehDono(req))) return json({ erro: "não autorizado" }, 401);

    if (rota === "/estado") {
      const desde = Number(url.searchParams.get("desde") ?? 0);
      let consulta = db.from("mensagens").select("id, papel, conteudo, origem, criado_em, feedback(nota)");
      consulta = desde > 0 ? consulta.gt("id", desde).order("id").limit(100) : consulta.order("id", { ascending: false }).limit(60);
      const [{ data: msgs }, { data: tarefas }, { data: propostas }, pc, { count: emAndamento }, { data: acoes }] = await Promise.all([
        consulta,
        db.from("tarefas_pc").select("id, acao, resumo, parametros, status, criado_em").in("status", ["aguardando_aprovacao", "pendente", "executando"]).order("id"),
        db.from("manual_versoes").select("id, conteudo, motivo, criado_em").eq("status", "proposta").order("id"),
        estadoPC(),
        db.from("rodadas").select("id", { count: "exact", head: true }).eq("status", "retomando"),
        db.from("acoes_celular").select("id, tipo, titulo, inicio, fim, destino, notas").eq("feito", false).order("id").limit(20),
      ]);
      const mensagens = desde > 0 ? msgs ?? [] : (msgs ?? []).reverse();
      return json({ mensagens, tarefas: tarefas ?? [], propostas: propostas ?? [], acoes: acoes ?? [], pc, retomando: (emAndamento ?? 0) > 0 });
    }

    if (rota === "/mensagem") {
      const texto = String(corpo.texto ?? "").trim().slice(0, 8000);
      if (!texto) return json({ erro: "mensagem vazia" }, 400);
      const umMinuto = new Date(Date.now() - 60_000).toISOString();
      const hoje = new Date(Date.now() - 86400_000).toISOString();
      const [{ count: ultimoMinuto }, { count: ultimoDia }] = await Promise.all([
        db.from("mensagens").select("id", { count: "exact", head: true }).eq("papel", "user").gte("criado_em", umMinuto),
        db.from("mensagens").select("id", { count: "exact", head: true }).eq("papel", "user").gte("criado_em", hoje),
      ]);
      if ((ultimoMinuto ?? 0) >= 15) return json({ erro: "Muitas mensagens em 1 minuto. Espere um pouco." }, 429);
      if ((ultimoDia ?? 0) >= LIMITE_DIA) return json({ erro: "Limite diário de mensagens atingido." }, 429);

      const { data, error } = await db.from("mensagens").insert({ papel: "user", conteudo: texto }).select("id").single();
      if (error) throw error;
      EdgeRuntime.waitUntil(atender(texto));
      return json({ id: data.id });
    }

    if (rota === "/aprovar") {
      const aprovar = corpo.aprovar === true;
      const { data } = await db.from("tarefas_pc").update({
        status: aprovar ? "pendente" : "recusada", atualizado_em: new Date().toISOString(),
      }).eq("id", Number(corpo.id)).eq("status", "aguardando_aprovacao").select("rodada_id");
      if (!aprovar && data?.[0]) EdgeRuntime.waitUntil(talvezRetomar(data[0].rodada_id));
      return json({ ok: !!data?.length });
    }

    if (rota === "/acao-feita") {
      await db.from("acoes_celular").update({ feito: true }).eq("id", Number(corpo.id));
      return json({ ok: true });
    }

    if (rota === "/feedback") {
      const nota = Number(corpo.nota);
      if (nota !== 1 && nota !== -1) return json({ erro: "nota inválida" }, 400);
      const { error } = await db.from("feedback").upsert({
        mensagem_id: Number(corpo.mensagem_id), nota, comentario: corpo.comentario ? String(corpo.comentario).slice(0, 1000) : null,
      }, { onConflict: "mensagem_id" });
      if (error) throw error;
      return json({ ok: true });
    }

    if (rota === "/melhoria") {
      const id = Number(corpo.id);
      if (corpo.aprovar === true) {
        const { data } = await db.from("manual_versoes").select("id").eq("id", id).eq("status", "proposta");
        if (!data?.length) return json({ ok: false });
        await db.from("manual_versoes").update({ status: "antiga" }).eq("status", "ativa");
        await db.from("manual_versoes").update({ status: "ativa" }).eq("id", id);
      } else {
        await db.from("manual_versoes").update({ status: "recusada" }).eq("id", id).eq("status", "proposta");
      }
      return json({ ok: true });
    }

    if (rota === "/manual") {
      const { data } = await db.from("manual_versoes").select("id, conteudo, motivo, status, criado_em").in("status", ["ativa", "antiga"]).order("id", { ascending: false }).limit(20);
      return json({ ativo: data?.find((v) => v.status === "ativa") ?? { id: 0, conteudo: MANUAL_INICIAL, motivo: "Versão inicial", status: "ativa" }, historico: data ?? [] });
    }

    if (rota === "/manual/voltar") { // volta para uma versão anterior
      const id = Number(corpo.id);
      await db.from("manual_versoes").update({ status: "antiga" }).eq("status", "ativa");
      if (id > 0) await db.from("manual_versoes").update({ status: "ativa" }).eq("id", id).eq("status", "antiga");
      return json({ ok: true });
    }

    if (rota === "/config") {
      const chave = Deno.env.get("ANTHROPIC_API_KEY") || await segredo("anthropic_key");
      return json({ chave_ok: !!chave });
    }

    if (rota === "/config/chave") {
      const chave = String(corpo.chave ?? "").trim();
      if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(chave)) return json({ erro: "Isso não parece uma chave do Claude (começa com sk-ant-)." }, 400);
      // testa a chave antes de guardar
      const teste = await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": chave, "anthropic-version": "2023-06-01" } });
      if (teste.status === 401 || teste.status === 403) return json({ erro: "A Anthropic recusou essa chave. Confira se copiou inteira." }, 400);
      const { error } = await db.rpc("salvar_chave_anthropic", { valor: chave });
      if (error) return json({ erro: "Não consegui guardar a chave." }, 500);
      esquecerSegredo("anthropic_key");
      return json({ ok: true });
    }

    if (rota === "/token-pc") { // mostra o token para colar no config.json do agente
      return json({ token: await segredo("jarvis_agente") });
    }

    if (rota === "/memorias") {
      const { data } = await db.from("memorias").select("id, categoria, conteudo, criado_em").order("id");
      return json({ memorias: data ?? [] });
    }

    if (rota === "/memorias/apagar") {
      await db.from("memorias").delete().eq("id", Number(corpo.id));
      return json({ ok: true });
    }

    if (rota === "/evoluir") {
      EdgeRuntime.waitUntil(evoluir());
      return json({ ok: true });
    }

    return json({ erro: "rota desconhecida" }, 404);
  } catch (e) {
    console.error(e);
    return json({ erro: "erro interno" }, 500);
  }
});
