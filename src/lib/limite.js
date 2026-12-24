// Limite diário de mensagens de iniciativa do corretor (lote, reativação, lançamento, frios). Protege o número.
import { diaChave } from './util.js';
import { LIMITE_REATIVACAO_PADRAO, LIMITE_REATIVACAO_MAX } from '../config.js';

const chaveDia = () => `cc-reat-${diaChave()}`;
export function enviadasHoje() { try { return Number(localStorage.getItem(chaveDia())) || 0; } catch { return 0; } }
export function somarEnviada(n = 1) { try { localStorage.setItem(chaveDia(), String(Math.max(0, enviadasHoje() + n))); } catch { /* */ } }
export function limiteDia() { try { return Math.min(LIMITE_REATIVACAO_MAX, Number(localStorage.getItem('cc-reat-limite')) || LIMITE_REATIVACAO_PADRAO); } catch { return LIMITE_REATIVACAO_PADRAO; } }
