// Negócio do cliente: etapa do financiamento, comissão e previsão do mês.
// Os números são do próprio corretor (estimativa). Nada aqui promete aprovação de crédito.
import { diaChave, fmtMoeda } from './util.js';

// "peso" = chance usada só para estimar o mês (ponderar a comissão prevista); o corretor pode ignorar.
export const FIN_ETAPAS = [
  { id: 'pre_analise', nome: 'Pré-análise', peso: 0.3 },
  { id: 'documentacao', nome: 'Documentação', peso: 0.5 },
  { id: 'em_analise', nome: 'Em análise na Caixa', peso: 0.7 },
  { id: 'aprovado', nome: 'Aprovado (confirmado pela Caixa)', peso: 0.9 },
  { id: 'assinatura', nome: 'Assinatura', peso: 0.95 },
  { id: 'repasse', nome: 'Repasse', peso: 1 },
];
export const FIN_NOME = Object.fromEntries(FIN_ETAPAS.map((e) => [e.id, e.nome]));

/** "4% sobre o VGV" → 4 · "3,5%" → 3.5 · "" → null */
export function parsePct(texto) {
  const m = String(texto ?? '').match(/(?<![\d.,])(\d{1,2}(?:[.,]\d{1,4})?)\s*(?:%|$)/);
  if (!m) return null;
  const n = parseFloat(m[1].replace(',', '.'));
  return n > 0 && n <= 30 ? n : null;
}

export function ymDe(d = new Date()) { return diaChave(d).slice(0, 7); }

/** Normaliza o que vem do banco. */
export function negocioDe(cliente) {
  const n = cliente?.negocio && typeof cliente.negocio === 'object' ? cliente.negocio : {};
  const valor = Number(n.valor);
  const pct = Number(n.comissao_pct);
  const split = Number(n.split_pct);
  return {
    fin: FIN_NOME[n.fin] ? n.fin : '',
    valor: Number.isFinite(valor) && valor > 0 ? valor : null,
    comissao_pct: Number.isFinite(pct) && pct > 0 && pct <= 30 ? pct : null,
    split_pct: Number.isFinite(split) && split > 0 && split < 100 ? split : 0,
    previsao: /^\d{4}-(0[1-9]|1[0-2])$/.test(n.previsao || '') ? n.previsao : '',
    ...(n.vendido_em ? { vendido_em: n.vendido_em } : {}),
    ...(n.pct_auto ? { pct_auto: true } : {}),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(n.receber_em || '') ? { receber_em: n.receber_em } : {}),
    ...(n.recebido_em ? { recebido_em: n.recebido_em } : {}),
  };
}

/** Comissão líquida do corretor (já descontado o split com parceiro). null sem valor ou sem percentual. */
export function comissaoDe(cliente, lancamento) {
  const n = negocioDe(cliente);
  const pct = n.comissao_pct ?? parsePct(lancamento?.comissao);
  if (!n.valor || !pct) return null;
  return Math.round(n.valor * (pct / 100) * (1 - n.split_pct / 100));
}

/**
 * Resumo do mês `ym`: comissão já fechada (etapa Vendido), prevista (ponderada pela etapa do financiamento) e bruta.
 * Cliente sem previsão de mês entra no mês atual só se o financiamento estiver em assinatura ou repasse.
 */
export function resumoMes(clientes, lancamentos = [], ym = ymDe(), agora = new Date()) {
  const lancPorId = Object.fromEntries(lancamentos.map((l) => [l.id, l]));
  const atual = ymDe(agora);
  const itens = [];
  for (const c of clientes) {
    if (['nao_contatar', 'perdido', 'frio'].includes(c.etapa)) continue;
    const n = negocioDe(c);
    const comissao = comissaoDe(c, lancPorId[c.lancamento_id]);
    if (!comissao) continue;
    const vendido = c.etapa === 'vendido';
    // vendido sem previsão conta no mês em que foi marcado (não reaparece todo mês)
    // previsão que já passou e não assinou: continua no mês atual, marcada como vencida
    const vencida = !vendido && !!n.previsao && n.previsao < atual;
    const mesDele = vencida ? atual : n.previsao || (vendido ? ymDe(n.vendido_em || c.atualizado_em || agora) : ['assinatura', 'repasse'].includes(n.fin) ? atual : '');
    if (mesDele !== ym) continue;
    const peso = vendido ? 1 : (FIN_ETAPAS.find((e) => e.id === n.fin)?.peso ?? 0.2);
    itens.push({ c, n, comissao, peso, vendido, vencida });
  }
  const soma = (f) => itens.filter(f).reduce((s, i) => s + i.comissao, 0);
  return {
    itens: itens.sort((a, b) => b.peso - a.peso || b.comissao - a.comissao),
    fechado: soma((i) => i.vendido),
    previsto: Math.round(itens.filter((i) => !i.vendido).reduce((s, i) => s + i.comissao * i.peso, 0)),
    bruto: soma((i) => !i.vendido),
  };
}

/** Vendas com comissão ainda não recebida: vencidas primeiro, depois por data; sem data no fim. */
export function aReceber(clientes, lancamentos = [], agora = new Date()) {
  const lancPorId = Object.fromEntries(lancamentos.map((l) => [l.id, l]));
  const hoje = diaChave(agora);
  const itens = clientes.filter((c) => c.etapa === 'vendido').map((c) => {
    const n = negocioDe(c);
    return { c, n, comissao: comissaoDe(c, lancPorId[c.lancamento_id]), atrasada: !!n.receber_em && n.receber_em < hoje };
  }).filter((i) => i.comissao && !i.n.recebido_em)
    .sort((a, b) => String(a.n.receber_em || '9').localeCompare(String(b.n.receber_em || '9')) || b.comissao - a.comissao);
  return { itens, total: itens.reduce((s, i) => s + i.comissao, 0), atrasadas: itens.filter((i) => i.atrasada).length };
}

export const brl = (v) => fmtMoeda(v);

/**
 * Valor em reais digitado pelo corretor: "450 mil", "450.000", "R$ 450.000,00", "5,5 mil", "1,2 mi".
 * Com { baixoEmMil: true } (valor de imóvel), "450" vira 450 mil. Sem unidade e sem isso, vale o número como está.
 */
export function lerReais(texto, { baixoEmMil = false } = {}) {
  const t = String(texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/r\$/g, ' ').trim();
  if (/^-/.test(t)) return null;
  const m = t.match(/(\d[\d.,]*)\s*(milhoes|milhao|mi|mm|mil|k)?\b/);
  if (!m) return null;
  let raw = m[1].replace(/[.,]+$/, '');
  let n;
  if (raw.includes('.') && raw.includes(',')) n = parseFloat(raw.replace(/\./g, '').replace(',', '.'));
  else if (raw.includes(',')) n = parseFloat(raw.replace(',', '.'));
  else if (/^\d{1,3}(\.\d{3})+$/.test(raw)) n = parseFloat(raw.replace(/\./g, ''));
  else n = parseFloat(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (/[a-z0-9]$/.test(t.slice(0, m.index)) || /\d/.test(t.slice(m.index + m[0].length))) return null; // "1 200 000", "1e5": ambíguo, melhor perguntar de novo
  if (/\be\s+(?:meio|meia)\b/.test(t)) return null; // "1 milhão e meio": melhor pedir o número
  const un = m[2];
  if (un === 'mil' || un === 'k') n *= 1000;
  else if (un) n *= 1e6;
  else if (baixoEmMil && n < 1000) n *= 1000;
  if (baixoEmMil && n < 1500) return null; // "1.200" em valor de imóvel ou meta: não dá para adivinhar
  return n > 1e10 ? null : Math.round(n);
}
