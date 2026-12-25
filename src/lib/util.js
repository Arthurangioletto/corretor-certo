// Funções puras (testadas em test/util.test.js). Nada de DOM aqui.
import { FUSO } from '../config.js';

export const ETAPAS = [
  { id: 'novo', nome: 'Novo', plural: 'Novos' },
  { id: 'qualificado', nome: 'Qualificado', plural: 'Qualificados' },
  { id: 'visita', nome: 'Visita', plural: 'Visita' },
  { id: 'proposta', nome: 'Proposta', plural: 'Proposta' },
  { id: 'vendido', nome: 'Vendido', plural: 'Vendidos' },
  { id: 'perdido', nome: 'Perdido', plural: 'Perdidos' },
  { id: 'frio', nome: 'Frio', plural: 'Frios' },
  { id: 'nao_contatar', nome: 'Não contatar', plural: 'Não contatar' },
];
export const ETAPA_NOME = Object.fromEntries(ETAPAS.map((e) => [e.id, e.nome]));
/** Próxima etapa natural do funil (para o botão "Avançar"). */
export const PROXIMA_ETAPA = { novo: 'qualificado', qualificado: 'visita', visita: 'proposta', proposta: 'vendido', frio: 'qualificado', perdido: 'qualificado' };

export const STATUS_VISITA = {
  marcada: { nome: 'A confirmar', chip: 'chip-alerta' },
  confirmada: { nome: 'Confirmada', chip: 'chip-sucesso' },
  realizada: { nome: 'Realizada', chip: '' },
  cancelada: { nome: 'Cancelada', chip: 'chip-outline' },
  faltou: { nome: 'Faltou', chip: 'chip-perigo' },
};

/** Cadência de 7 toques (dias desde o primeiro contato). Depois disso o cliente vai para Frio. */
export const CADENCIA = [0, 1, 3, 5, 7, 10, 14];
const DIA = 864e5;

/** Escapa texto para usar em innerHTML (inclusive dentro de atributos). */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));
}

/** Minúsculo, sem acento, espaços normalizados. */
export function norm(v) {
  return String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

// Criar um formatador de data é caro: com milhares de clientes travava a tela. Um por formato basta.
const DTF = new Map();
function dtf(l, o) {
  const k = l + JSON.stringify(o);
  let f = DTF.get(k);
  if (!f) DTF.set(k, f = new Intl.DateTimeFormat(l, o));
  return f;
}
/** Guarda o resultado de uma função pura de textos (mesma região e mesmo valor se repetem em centenas de clientes). */
export function memo(fn, max = 5000) {
  const m = new Map();
  return (...a) => {
    const k = a.join('\u0001');
    if (m.has(k)) return m.get(k);
    if (m.size >= max) m.clear();
    const v = fn(...a); m.set(k, v); return v;
  };
}

/** Telefone BR → '55DDDNUMERO' (12 ou 13 dígitos) ou null. */
export function phone(texto) {
  let d = String(texto ?? '').replace(/\D/g, '');
  if (!d) return null;
  if (/^\s*\+(?!\s*55)/.test(String(texto))) return null; // número estrangeiro
  const comZero = d[0] === '0';
  if (d.startsWith('55') && (d.length === 12 || d.length === 13)) d = d.slice(2);
  d = d.replace(/^0+/, '');
  // 0 + operadora + DDD + número (ex.: 0 15 11 98765-4321)
  if (comZero && (d.length === 12 || d.length === 13)) d = d.slice(2);
  if (d.length === 10 && /[6-9]/.test(d[2])) d = `${d.slice(0, 2)}9${d.slice(2)}`; // celular antigo, sem o 9: é a mesma pessoa
  if (d.length !== 10 && d.length !== 11) return null;
  if (d[0] === '0' || d[1] === '0') return null; // DDD inválido
  if (d.length === 11 && d[2] !== '9') return null; // celular com 9 dígitos começa com 9
  return '55' + d;
}

export function fmtTelefone(texto) {
  const p = phone(texto);
  if (!p) return String(texto ?? '');
  const d = p.slice(2);
  const ddd = d.slice(0, 2), n = d.slice(2);
  return n.length === 9 ? `(${ddd}) ${n.slice(0, 5)}-${n.slice(5)}` : `(${ddd}) ${n.slice(0, 4)}-${n.slice(4)}`;
}

/** Link do WhatsApp do próprio corretor (o app nunca dispara mensagem). null se o telefone for inválido. */
export function waLink(telefone, texto = '') {
  const p = phone(telefone);
  if (!p) return null;
  return `https://wa.me/${p}` + (texto ? `?text=${encodeURIComponent(texto)}` : '');
}

/**
 * Valor em reais a partir de texto livre. Em faixas devolve o MAIOR valor (teto do cliente).
 * "até 450 mil" → 450000 · "R$ 1,2 mi" → 1200000 · "600.000,00" → 600000 · "450k" → 450000
 * "de 400 a 500 mil" → 500000. Número solto pequeno: < 10 → milhões, < 10.000 → mil.
 */
export function parseValor(texto) {
  if (texto == null || texto === '') return null;
  if (typeof texto === 'number') return Number.isFinite(texto) && texto > 0 ? texto : null;
  const s = norm(texto).replace(/r\$/g, ' ');
  const re = /(\d[\d.,]*)\s*(milhoes|milhao|mil|mi|mm|k|m(?![a-z]))?(?:\s*(quartos?|dorms?|dormitorios?|suites?|vagas?|m2|m²|%|anos?))?/g;
  const toks = [];
  for (const m of s.matchAll(re)) {
    if (m[3]) continue; // "2 quartos", "70 m2" etc.
    let raw = m[1].replace(/[.,]$/, '');
    let n;
    const temPonto = raw.includes('.'), temVirg = raw.includes(',');
    if (temPonto && temVirg) n = parseFloat(raw.replace(/\./g, '').replace(',', '.'));
    else if (temVirg) n = /^\d{1,3}(,\d{3})+$/.test(raw) && !m[2] ? parseFloat(raw.replace(/,/g, '')) : parseFloat(raw.replace(',', '.'));
    else if (temPonto) n = /^\d{1,3}(\.\d{3})+$/.test(raw) ? parseFloat(raw.replace(/\./g, '')) : parseFloat(raw);
    else n = parseFloat(raw);
    if (!Number.isFinite(n) || n <= 0) continue;
    const suf = m[2] || '';
    const mult = suf === 'mil' || suf === 'k' ? 1e3 : suf ? 1e6 : 0; // "mil" NÃO é "mi"
    toks.push({ n, mult });
  }
  if (!toks.length) return null;
  // "de 400 a 500 mil": o multiplicador do fim vale para os números soltos anteriores
  for (let i = toks.length - 2; i >= 0; i--) if (!toks[i].mult && toks[i + 1].mult && toks[i].n < 1000) toks[i].mult = toks[i + 1].mult;
  const vals = toks.map(({ n, mult }) => {
    if (mult) return n * mult;
    if (n < 10) return n * 1e6;
    if (n < 10000) return n * 1e3;
    return n;
  });
  return Math.round(Math.max(...vals));
}

export function fmtMoeda(v, { compacto = false } = {}) {
  const n = typeof v === 'number' ? v : parseValor(v);
  if (n == null || !Number.isFinite(n)) return '';
  if (compacto) {
    if (n >= 1e6) return `R$ ${(n / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
    if (n >= 1e3) return `R$ ${Math.round(n / 1e3).toLocaleString('pt-BR')} mil`;
  }
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
}

// ---------- Datas (sempre no fuso de São Paulo) ----------
const toDate = (d) => (d instanceof Date ? d : new Date(d));
const valida = (d) => d != null && d !== '' && !Number.isNaN(toDate(d).getTime());

/** 'YYYY-MM-DD' no fuso de SP. */
export function diaChave(d = new Date()) {
  if (!valida(d)) return '';
  return dtf('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' }).format(toDate(d));
}
/** Diferença em dias de calendário (SP) entre b e a: diasEntre(hoje, amanhã) = 1. */
export function diasEntre(a, b) {
  const da = Date.parse(diaChave(a) + 'T00:00:00Z'), db = Date.parse(diaChave(b) + 'T00:00:00Z');
  return Math.round((db - da) / DIA);
}
export function fmtData(d, opts = { day: '2-digit', month: '2-digit' }) {
  if (!valida(d)) return '';
  return dtf('pt-BR', { timeZone: FUSO, ...opts }).format(toDate(d));
}
export function fmtDataLonga(d = new Date()) {
  const s = fmtData(d, { weekday: 'long', day: 'numeric', month: 'long' }).replace('-feira', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
}
export function fmtHora(d) {
  if (!valida(d)) return '';
  return dtf('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false }).format(toDate(d));
}
/** "Hoje", "Amanhã", "Ontem" ou "qua., 17/12". */
export function fmtDia(d, agora = new Date()) {
  const n = diasEntre(agora, d);
  if (n === 0) return 'Hoje';
  if (n === 1) return 'Amanhã';
  if (n === -1) return 'Ontem';
  return fmtData(d, { weekday: 'short', day: '2-digit', month: '2-digit' });
}
export function fmtRelativo(d, agora = new Date()) {
  if (!valida(d)) return '';
  const ms = toDate(agora) - toDate(d);
  const min = Math.round(ms / 6e4);
  if (Math.abs(min) < 1) return 'agora';
  if (min > 0 && min < 60) return `há ${min} min`;
  if (min < 0 && min > -60) return `em ${-min} min`;
  const dias = diasEntre(d, agora);
  if (dias === 0) return min > 0 ? `há ${Math.round(min / 60)} h` : `hoje, ${fmtHora(d)}`;
  if (dias === 1) return 'ontem';
  if (dias === -1) return 'amanhã';
  if (dias > 1 && dias < 30) return `há ${dias} dias`;
  if (dias < -1 && dias > -30) return `em ${-dias} dias`;
  return fmtData(d, { day: '2-digit', month: '2-digit', year: '2-digit' });
}

/**
 * Próximo follow-up depois de um contato. `tentativas` = toques já feitos (contando o de agora).
 * Toque 1 no dia 0, 2 no dia 1, 3 no dia 3… 7 no dia 14. Depois do 7º → null (vai para Frio).
 */
export function proximoFollowup(tentativas, base = new Date()) {
  const t = Math.max(0, Math.floor(Number(tentativas) || 0));
  if (t >= CADENCIA.length) return null;
  const passo = t === 0 ? 0 : CADENCIA[t] - CADENCIA[t - 1];
  return new Date(toDate(base).getTime() + passo * DIA);
}

// ---------- Pessoas ----------
export function primeiroNome(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/);
  while (partes.length > 1 && /^(?:dr|dra|sr|sra|dona|seu)\.?$/i.test(partes[0])) partes.shift(); // "Dr. Paulo" → Paulo
  const p = partes[0] || '';
  // telefone ou e-mail no lugar do nome não vira "Oi, (11)!"
  if (!/\p{L}/u.test(p) || p.includes('@')) return '';
  return p ? p.charAt(0).toUpperCase() + p.slice(1).toLowerCase() : '';
}
export function iniciais(nome) {
  const partes = String(nome ?? '').trim().split(/\s+/).filter((p) => p.length > 2 || /^[A-ZÀ-Ú]/.test(p));
  if (!partes.length) return '?';
  const a = partes[0][0] || '';
  const b = partes.length > 1 ? partes[partes.length - 1][0] : '';
  return (a + b).toUpperCase();
}
export function corAvatar(nome) {
  let s = 0;
  for (const c of String(nome ?? '')) s += c.charCodeAt(0);
  return (s % 6) + 1;
}

/** "Toque 3 de 7" a partir de tentativas. */
export function toqueTexto(tentativas, { curto = false } = {}) {
  const t = Number(tentativas) || 0;
  if (t >= CADENCIA.length) return curto ? '7 contatos feitos' : '7 contatos feitos';
  return curto ? `Contato ${t + 1} de ${CADENCIA.length}` : `Contato ${t + 1} de ${CADENCIA.length}`;
}

/** Saudação pela hora em SP. */
export function saudacao(d = new Date()) {
  const h = Number(dtf('en-US', { timeZone: FUSO, hour: 'numeric', hour12: false }).format(toDate(d))) % 24;
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

/** Para <input type="datetime-local">: 'YYYY-MM-DDTHH:MM' em SP. */
export function paraInputDataHora(d) {
  if (!valida(d)) return '';
  return `${diaChave(d)}T${fmtHora(d)}`;
}
/** Inverso: valor de datetime-local (hora de SP, UTC−3, sem horário de verão desde 2019) → Date. */
export function deInputDataHora(v) {
  if (!v) return null;
  const d = new Date(`${v}:00-03:00`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function csvCelula(v) {
  let s = v == null ? '' : String(v).replace(/[\r\n]+/g, ' ');
  if (/^[=+\-@]/.test(s)) s = "'" + s; // evita fórmula ao abrir no Excel
  return /[";,]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
