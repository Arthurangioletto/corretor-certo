// Proteção do número: limite diário e pausa valem juntos para lote, reativação, lançamento, frios e pedidos de autorização.
// Ficam no aparelho; se o navegador não deixar gravar, contam em memória (nunca "sem limite").
import { diaChave } from './util.js';
import { LIMITE_REATIVACAO_PADRAO, LIMITE_REATIVACAO_MAX } from '../config.js';

const memoria = new Map();
const ler = (k) => { try { const v = localStorage.getItem(k); if (v != null) return v; } catch { /* sem storage */ } return memoria.get(k) ?? null; };
const gravar = (k, v) => { memoria.set(k, String(v)); try { localStorage.setItem(k, String(v)); } catch { /* fica em memória */ } };

const chaveDia = () => `cc-reat-${diaChave()}`;
export function enviadasHoje() { return Number(ler(chaveDia())) || 0; }
export function somarEnviada(n = 1) { gravar(chaveDia(), Math.max(0, enviadasHoje() + n)); }
export function limiteDia() { return Math.min(LIMITE_REATIVACAO_MAX, Number(ler('cc-reat-limite')) || LIMITE_REATIVACAO_PADRAO); }

/** "Desfazer" devolve a mensagem ao limite só 3 vezes por dia: senão vira atalho para passar do limite. */
const MAX_DEVOLUCOES = 3;
export function devolverEnviada() {
  const k = `cc-devolvidas-${diaChave()}`;
  const n = Number(ler(k)) || 0;
  if (n >= MAX_DEVOLUCOES) return false;
  gravar(k, n + 1); somarEnviada(-1);
  return true;
}

/** Pausa irregular entre envios em massa (20 a 45 s; 3 s na demonstração). Continua valendo ao sair e voltar da tela. */
const CHAVE_PAUSA = 'cc-pausa-ate';
export function iniciarPausa(demo = false) { gravar(CHAVE_PAUSA, Date.now() + (demo ? 3000 : (20 + Math.floor(Math.random() * 26)) * 1000)); }
export function restaPausa() { const ms = (Number(ler(CHAVE_PAUSA)) || 0) - Date.now(); return ms > 0 && ms <= 60e3 ? ms : 0; }

/** Pedido de autorização: um por cliente a cada 7 dias neste aparelho. */
const CHAVE_PEDIDOS = 'cc-pedidos-autorizacao';
let pedTxt = null, pedObj = {};
const pedidos = () => { const t = ler(CHAVE_PEDIDOS); if (t !== pedTxt) { pedTxt = t; try { pedObj = JSON.parse(t) || {}; } catch { pedObj = {}; } } return pedObj; };
export function pediuHaPouco(id, agora = Date.now()) { return agora - (pedidos()[id] || 0) < 7 * 864e5; }
export function marcarPedido(id, valor = Date.now()) {
  const p = Object.fromEntries(Object.entries(pedidos()).filter(([, t]) => Date.now() - t < 7 * 864e5));
  if (valor) p[id] = valor; else delete p[id];
  gravar(CHAVE_PEDIDOS, JSON.stringify(p));
}

/** Pedidos feitos em outro aparelho entram na mesma trava. `lista`: só os que valem (plano.js). */
export function juntarPedidos(lista) {
  for (const p of lista || []) { const t = new Date(p.criado_em).getTime(); if (t > (pedidos()[p.cliente_id] || 0) && Date.now() - t < 7 * 864e5) marcarPedido(p.cliente_id, t); }
}

/** Eventos do dia no servidor → quantas mensagens contam no limite. Conversa com cliente ativo e visita não contam. */
export function contarDoServidor(eventos) {
  const fora = /^(?:Follow-up|Cobrança|Mensagem no WhatsApp)/;
  const n = (eventos || []).filter((e) => e.tipo === 'whatsapp' && !fora.test(e.detalhe || '')).length;
  const desfeitas = (eventos || []).filter((e) => e.tipo === 'nota' && e.detalhe === 'Registro de contato desfeito').length;
  return Math.max(0, n - Math.min(MAX_DEVOLUCOES, desfeitas));
}
/** Dois celulares, um limite só: vale o maior entre este aparelho e o servidor. */
export async function sincronizarLimite(api) {
  const n = contarDoServidor(await api.enviadasServidor());
  if (n > enviadasHoje()) somarEnviada(n - enviadasHoje());
  return enviadasHoje();
}
