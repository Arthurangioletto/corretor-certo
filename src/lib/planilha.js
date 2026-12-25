// Importar clientes de CSV, texto colado (Excel/Sheets) ou .xlsx (xlsx carregado só quando precisa).
import { LINHA_NOME_TEL } from './captura.js';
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
    if (ch === '"' && (q || !cel.trim())) { // aspas no meio do texto (5") são só texto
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
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf);
  const binario = (b[0] === 0x50 && b[1] === 0x4b) || (b[0] === 0xd0 && b[1] === 0xcf); // xlsx/xls, mesmo com nome .csv
  if (!binario && (/\.(csv|txt|tsv)$/i.test(file.name) || /^text\//.test(file.type))) {
    let t;
    if (b[0] === 0xff && b[1] === 0xfe) t = new TextDecoder('utf-16le').decode(buf);
    else { try { t = new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { t = new TextDecoder('windows-1252').decode(buf); } }
    return parseTexto(t);
  }
  const XLSX = await import('xlsx').catch(() => { throw new Error(navigator.onLine === false ? 'Sem internet para abrir o Excel. Tente de novo com sinal.' : 'O app foi atualizado. Feche, abra de novo e escolha a planilha.'); });
  const wb = XLSX.read(buf, { type: 'array', cellDates: true });
  const cel = (c) => (c instanceof Date ? c.toLocaleDateString('pt-BR', { timeZone: 'UTC' }) : String(c ?? '').trim());
  const abas = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }).map((r) => r.map(cel)).filter((r) => r.some((c) => c)));
  const qtd = (a) => linhasParaClientes(a).clientes.length;
  return abas.reduce((m, a) => (qtd(a) > qtd(m) ? a : m), abas[0] || []); // a aba com mais clientes
}

// Ordem importa: o primeiro campo que casar com o cabeçalho leva a coluna.
const CAMPOS = [
  ['telefone', ['whatsapp', 'whats', 'zap', 'celular', 'telefone', 'fone', '=tel', '=contato', '=numero']],
  ['nome', ['nome', 'cliente', 'name', 'lead']],
  ['regiao', ['regiao', 'bairro', 'zona', 'local', 'cidade']],
  ['faixa_valor', ['faixa', 'valor', 'preco', 'orcamento', 'budget']],
  ['renda', ['renda', 'salario']],
  ['etapa', ['etapa', 'status', 'situac']],
  ['quartos', ['quarto', 'dorm']],
  ['origem', ['origem', 'fonte', 'canal', 'midia', 'campanha']],
  ['interesse', ['produto', 'empreend', 'interesse', 'imovel', 'lancamento']],
  ['observacoes', ['observ', 'obs', 'nota', 'coment']],
];

export const ROTULOS = { nome: 'Nome', telefone: 'Telefone', regiao: 'Região', faixa_valor: 'Valor', quartos: 'Quartos', origem: 'Origem', observacoes: 'Observação', renda: 'Renda', etapa: 'Etapa', interesse: 'Interesse' };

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

/** Célula de telefone: "11987654321.0", "5,51199E+12" e "fixo / celular". */
export function telCelula(v) {
  const s = String(v ?? '').trim().replace(/^(\d{10,13})[.,]0+$/, '$1');
  if (/^\d(?:[.,]\d+)?e\+?\d+$/i.test(s)) {
    const casas = (s.match(/[.,](\d+)e/i) || ['', ''])[1].length, exp = Number(s.match(/e\+?(\d+)$/i)[1]);
    return casas >= exp - 1 ? phone(String(Math.round(Number(s.replace(',', '.'))))) : null; // dígitos perdidos: não inventa
  }
  const l = s.split(/\s*(?:\/|;|,|\||\bou\b|\be\b)\s*/).map(phone).filter(Boolean);
  return l.find((p) => p.length === 13) || l[0] || phone(s);
}
const NAO_CONTATAR = /nao (?:quer (?:mais )?(?:contato|receber|mensage)|contatar|contactar|perturb|ligar mais|autoriz)|pediu (?:para|pra) (?:nao|sair|parar)|opt.?out|descadastr|bloquead/;

/** Cabeçalho → { campo: índiceDaColuna }. */
export function mapearColunas(cabecalho) {
  const mapa = {};
  Object.defineProperty(mapa, 'telefones', { value: [], enumerable: false }); // todas as colunas de telefone
  const usadas = new Set();
  (cabecalho || []).forEach((h, i) => {
    const n = norm(h);
    if (!n || /corretor|vendedor|atendente|gerente|responsavel|captador/.test(n)) return; // coluna da equipe, não do cliente
    if (/^nome/.test(n) && /empreend|imovel|produto|campanha|anuncio/.test(n)) { mapa.interesse ??= i; return; }
    if (/whats|zap|celular|fone|^tel$/.test(n)) mapa.telefones.push(i);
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
  return !linha.some((c) => telCelula(c)) && mapearColunas(linha).telefone != null && Object.keys(mapearColunas(linha)).length > 0;
}

/**
 * Matriz → clientes prontos para importar.
 * Deduplica por telefone (dentro do arquivo e contra `existentes`).
 * Devolve { clientes, duplicados, invalidos, mapa }.
 */
export function linhasParaClientes(rows, { existentes = [] } = {}) {
  const linhas = (rows || []).filter((r) => r && r.some((c) => String(c ?? '').trim()))
    .map((r) => { const m = r.length === 1 && String(r[0]).match(LINHA_NOME_TEL); return m ? [m[1], m[2]] : r; });
  if (!linhas.length) return { clientes: [], duplicados: 0, invalidos: 0, mapa: {} };
  let mapa, corpo;
  const iCab = linhas.slice(0, 10).findIndex(ehCabecalho); // título ou "sep=;" pode vir antes
  if (iCab >= 0) { mapa = mapearColunas(linhas[iCab]); corpo = linhas.slice(iCab + 1); }
  else {
    // sem cabeçalho: descobre a coluna do telefone e assume nome na primeira coluna de texto
    const base = linhas.find((r) => r.some((c) => telCelula(c))) || linhas[0];
    const t = base.findIndex((c) => telCelula(c));
    const nIdx = base.findIndex((c, i) => i !== t && /\p{L}{2}/u.test(c) && !/\d/.test(c));
    mapa = { telefone: t, nome: nIdx >= 0 ? nIdx : undefined };
    corpo = linhas;
  }
  const vistos = new Set(existentes.map((c) => phone(c.telefone)).filter(Boolean));
  const clientes = [];
  let duplicados = 0, invalidos = 0;
  const pega = (r, campo) => (mapa[campo] != null && mapa[campo] >= 0 ? String(r[mapa[campo]] ?? '').trim() : '');
  for (const r of corpo) {
    const tels = (mapa.telefones?.length ? mapa.telefones : [mapa.telefone]).map((i) => telCelula(r[i])).filter(Boolean);
    const tel = tels.find((p) => p.length === 13) || tels[0];
    if (!tel) { invalidos++; continue; }
    if (vistos.has(tel)) { duplicados++; continue; }
    vistos.add(tel);
    const q = parseInt(pega(r, 'quartos'), 10);
    const interesse = interesseUtil(pega(r, 'interesse'));
    const obs = [interesse && `Interesse: ${interesse}`, pega(r, 'renda') && `Renda: ${pega(r, 'renda')}`, pega(r, 'etapa') && `Etapa na planilha: ${pega(r, 'etapa')}`, pega(r, 'observacoes')].filter(Boolean).join(' · ');
    clientes.push({
      ...(NAO_CONTATAR.test(norm(`${pega(r, 'etapa')} ${pega(r, 'observacoes')}`)) ? { etapa: 'nao_contatar' } : {}),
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
