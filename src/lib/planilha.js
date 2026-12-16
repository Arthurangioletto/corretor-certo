// Importar clientes de CSV, texto colado (Excel/Sheets) ou .xlsx (xlsx carregado só quando precisa).
import { norm, phone, fmtTelefone } from './util.js';

/** Texto (CSV, ; , ou tab) → matriz de células. Respeita aspas. */
export function parseTexto(texto) {
  const t = String(texto ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const linhas = t.split('\n').filter((l) => l.trim());
  if (!linhas.length) return [];
  const conta = (l, sep) => { let n = 0, q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) n++; } return n; };
  const sep = ['\t', ';', ','].map((s) => [s, conta(linhas[0], s)]).sort((a, b) => b[1] - a[1])[0][0];
  // junta linhas quebradas dentro de aspas
  const rows = [];
  let cur = [], cel = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '"') {
      if (q && t[i + 1] === '"') { cel += '"'; i++; } else q = !q;
    } else if (ch === sep && !q) { cur.push(cel.trim()); cel = ''; }
    else if (ch === '\n' && !q) { cur.push(cel.trim()); if (cur.some((c) => c)) rows.push(cur); cur = []; cel = ''; }
    else cel += ch;
  }
  cur.push(cel.trim());
  if (cur.some((c) => c)) rows.push(cur);
  return rows;
}

/** Arquivo do <input type=file> → matriz de células. */
export async function lerArquivo(file) {
  if (/\.(csv|txt|tsv)$/i.test(file.name) || /^text\//.test(file.type)) return parseTexto(await file.text());
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  return XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '' })
    .map((r) => r.map((c) => String(c ?? '').trim()))
    .filter((r) => r.some((c) => c));
}

// Ordem importa: o primeiro campo que casar com o cabeçalho leva a coluna.
const CAMPOS = [
  ['telefone', ['whatsapp', 'whats', 'zap', 'celular', 'telefone', 'fone', '=tel', '=contato', '=numero']],
  ['nome', ['nome', 'cliente', 'name', 'lead']],
  ['regiao', ['regiao', 'bairro', 'zona', 'local', 'cidade']],
  ['faixa_valor', ['faixa', 'valor', 'preco', 'orcamento', 'budget', 'renda']],
  ['quartos', ['quarto', 'dorm']],
  ['origem', ['origem', 'fonte', 'canal', 'midia', 'campanha']],
  ['interesse', ['produto', 'empreend', 'interesse', 'imovel', 'lancamento']],
  ['observacoes', ['observ', 'obs', 'nota', 'coment', 'situac', 'status']],
];

export const ROTULOS = { nome: 'Nome', telefone: 'Telefone', regiao: 'Região', faixa_valor: 'Valor', quartos: 'Quartos', origem: 'Origem', observacoes: 'Observação', interesse: 'Interesse' };

/** NOME EM CAIXA ALTA → Nome Em Caixa Alta (mantém de/da/do/dos/das/e em minúsculas). */
export function nomeBonito(n) {
  const t = String(n ?? '').trim().replace(/^[^A-Za-zÀ-ú]+/, '');
  if (!t || t !== t.toUpperCase() || t === t.toLowerCase()) return t;
  const peq = new Set(['de', 'da', 'do', 'dos', 'das', 'e']);
  return t.toLowerCase().split(/\s+/).map((w, i) => (i > 0 && peq.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
}

/** Produto genérico de formulário não diz nada sobre o interesse do cliente. */
function interesseUtil(t) {
  const v = String(t ?? '').replace(/\s+/g, ' ').trim();
  if (!v || /^(conheca mais|sem empreendimento)/.test(norm(v))) return '';
  return v;
}

/** Cabeçalho → { campo: índiceDaColuna }. */
export function mapearColunas(cabecalho) {
  const mapa = {};
  const usadas = new Set();
  (cabecalho || []).forEach((h, i) => {
    const n = norm(h);
    if (!n) return;
    for (const [campo, chaves] of CAMPOS) {
      if (mapa[campo] != null) continue;
      const casa = (k) => (k[0] === '=' ? n === k.slice(1) : n.split(/[^a-z0-9]+/).some((w) => w.startsWith(k)));
      if (chaves.some(casa)) { mapa[campo] = i; usadas.add(i); return; }
    }
  });
  return mapa;
}

/** Parece cabeçalho? (nenhuma célula é telefone e alguma casa com um campo) */
function ehCabecalho(linha) {
  return !linha.some((c) => phone(c)) && Object.keys(mapearColunas(linha)).length > 0;
}

/**
 * Matriz → clientes prontos para importar.
 * Deduplica por telefone (dentro do arquivo e contra `existentes`).
 * Devolve { clientes, duplicados, invalidos, mapa }.
 */
export function linhasParaClientes(rows, { existentes = [] } = {}) {
  const linhas = (rows || []).filter((r) => r && r.some((c) => String(c ?? '').trim()));
  if (!linhas.length) return { clientes: [], duplicados: 0, invalidos: 0, mapa: {} };
  let mapa, corpo;
  if (ehCabecalho(linhas[0])) { mapa = mapearColunas(linhas[0]); corpo = linhas.slice(1); }
  else {
    // sem cabeçalho: descobre a coluna do telefone e assume nome na primeira coluna de texto
    const t = linhas[0].findIndex((c) => phone(c));
    const nIdx = linhas[0].findIndex((c, i) => i !== t && /[a-zA-ZÀ-ú]/.test(c));
    mapa = { telefone: t, nome: nIdx >= 0 ? nIdx : undefined };
    corpo = linhas;
  }
  const vistos = new Set(existentes.map((c) => phone(c.telefone)).filter(Boolean));
  const clientes = [];
  let duplicados = 0, invalidos = 0;
  const pega = (r, campo) => (mapa[campo] != null && mapa[campo] >= 0 ? String(r[mapa[campo]] ?? '').trim() : '');
  for (const r of corpo) {
    const tel = phone(pega(r, 'telefone'));
    if (!tel) { invalidos++; continue; }
    if (vistos.has(tel)) { duplicados++; continue; }
    vistos.add(tel);
    const q = parseInt(pega(r, 'quartos'), 10);
    const interesse = interesseUtil(pega(r, 'interesse'));
    const obs = [interesse && `Interesse: ${interesse}`, pega(r, 'observacoes')].filter(Boolean).join(' · ');
    clientes.push({
      nome: nomeBonito(pega(r, 'nome')) || fmtTelefone(tel),
      telefone: tel,
      regiao: pega(r, 'regiao') || null,
      faixa_valor: pega(r, 'faixa_valor') || null,
      quartos: Number.isFinite(q) && q > 0 && q < 10 ? q : null,
      origem: pega(r, 'origem') || 'Planilha',
      observacoes: obs || null,
    });
  }
  return { clientes, duplicados, invalidos, mapa };
}
