// Chamada a cada minuto pelo pg_cron (header x-cron-secret): entrega lembretes vencidos na conversa.
// A revisão semanal de evolução é chamada direto na função jarvis (rota /cron/evolucao).

import { db, segredo, segredoConfere } from "../_shared/db.ts";

Deno.serve(async (req) => {
  if (!segredoConfere(req.headers.get("x-cron-secret"), await segredo("jarvis_cron"))) {
    return new Response("forbidden", { status: 403 });
  }
  const { data: vencidos, error } = await db.from("lembretes").select("id, texto")
    .eq("enviado", false).lte("quando", new Date().toISOString()).order("quando").limit(20);
  if (error) return new Response(error.message, { status: 500 });

  let enviados = 0;
  for (const l of vencidos ?? []) {
    const { data: marcado } = await db.from("lembretes").update({ enviado: true }).eq("id", l.id).eq("enviado", false).select("id");
    if (marcado?.length) {
      await db.from("mensagens").insert({ papel: "assistant", conteudo: `⏰ Lembrete: ${l.texto}`, origem: "lembrete" });
      enviados++;
    }
  }
  return new Response(JSON.stringify({ enviados }), { headers: { "Content-Type": "application/json" } });
});
