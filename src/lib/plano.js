// Plano do dia: carteira parada vira 5 pedidos de permissão por dia, e quem foi perguntado espera a resposta num lugar só.
import { diaChave } from './util.js';
import { filtrarFila } from './mensagens.js';

export const PEDIDOS_POR_DIA = 5; // pouco de propósito: dá resposta sem parecer disparo
const ESPERA_DIAS = 14;           // sem resposta em 2 semanas: sai da frente, sem insistir
const DESCANSO_DIAS = 30;         // não pede de novo antes disso

// pedido desfeito deixa o evento no histórico, mas devolve o último contato: não conta
const vale = (c, em) => !!c && !!c.ultimo_contato && new Date(c.ultimo_contato).getTime() >= new Date(em).getTime() - 6e5; // 10 min: relógio do celular pode estar atrasado
/** Só os pedidos que valem, para a trava de 7 dias funcionar também em outro aparelho. */
export function pedidosValidos(clientes, pedidos) {
  const porId = new Map(clientes.map((c) => [c.id, c]));
  return (pedidos || []).filter((p) => vale(porId.get(p.cliente_id), p.criado_em));
}

/**
 * @param pedidos eventos de pedido de autorização: [{ cliente_id, criado_em }]
 * @returns {{ proximo: object|null, faltam: number, feitos: number, meta: number, esperando: {c:object, em:string}[] }}
 */
export function planoDoDia(clientes, pedidos = [], agora = new Date()) {
  const ultimo = new Map();
  for (const p of pedidos) if (String(p.criado_em) > String(ultimo.get(p.cliente_id) || '')) ultimo.set(p.cliente_id, p.criado_em);
  const dias = (iso) => (agora.getTime() - new Date(iso).getTime()) / 864e5;
  const porId = new Map(clientes.map((c) => [c.id, c]));

  const hoje = diaChave(agora);
  const feitos = [...ultimo].filter(([id, em]) => diaChave(em) === hoje && vale(porId.get(id), em)).length;
  const sem = filtrarFila(clientes).filter((c) => !c.autorizou && !['perdido', 'vendido'].includes(c.etapa));
  const pediu = (c, limite) => { const em = ultimo.get(c.id); return !!em && vale(c, em) && dias(em) < limite; };
  const esperando = sem.filter((c) => pediu(c, ESPERA_DIAS)).map((c) => ({ c, em: ultimo.get(c.id) })).sort((a, b) => String(b.em).localeCompare(String(a.em)));
  const info = (c) => [c.regiao, c.faixa_valor, c.quartos].filter(Boolean).length;
  const candidatos = sem.filter((c) => !pediu(c, DESCANSO_DIAS))
    // conversa mais recente primeiro; depois quem tem mais informação
    .sort((a, b) => String(b.ultimo_contato || '').localeCompare(String(a.ultimo_contato || '')) || info(b) - info(a) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const meta = Math.min(PEDIDOS_POR_DIA, feitos + candidatos.length);
  return { proximo: feitos < meta ? candidatos[0] || null : null, faltam: candidatos.length, feitos, meta, esperando };
}
