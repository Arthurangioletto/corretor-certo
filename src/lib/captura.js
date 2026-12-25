// Captura rápida: lê um texto colado (conversa de WhatsApp, e-mail de portal, anúncio) e sugere os campos do cliente.
// Tudo local, sem IA e sem custo. O corretor sempre revisa antes de salvar.
import { norm, phone, parseValor, primeiroNome, fmtMoeda } from './util.js';
import { ZONAS } from './match.js';

const NUM_PALAVRA = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4 };

// "[12/12/2026 14:03] Maria: oi" · "12/12/2026 14:03 - Maria: oi" · "12/12/26, 14:03 - Maria: oi"
const RE_LINHA = /^\u200e?\[?(?:\d{1,2}\/\d{1,2}(?:\/\d{2,4})?[,\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?|\d{1,2}:\d{2}(?::\d{2})?(?:\s?[ap]m)?[,\s]+\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\]?\s*[-–]?\s*([^:]{1,60}?):\s*(.*)$/i; // também "[24/12, 10:15] Maria: oi" e "[13:23, 24/12/2026] Maria: oi" (copiar mensagens)

const BAIRROS = (() => {
  const set = new Set();
  for (const lista of Object.values(ZONAS)) for (const b of lista) if (b.length > 3) set.add(b);
  return [...set].sort((a, b) => b.length - a.length);
})();

const titulo = (s) => s.replace(/(?<!\p{L})(\p{L})(\p{L}*)/gu, (m, a, b) => (b.length <= 1 && /^(de|da|do|e|o|a)$/i.test(m) ? m.toLowerCase() : a.toUpperCase() + b.toLowerCase()));

function nomeLimpo(s) {
  const t = String(s || '').replace(/[~\u200e\u202a-\u202e]/g, '').replace(/[^\p{L}\s'.-]/gu, ' ').replace(/\s+/g, ' ').trim();
  if (t.length < 2 || !/\p{L}{2}/u.test(t) || t.includes('@')) return '';
  return titulo(t.slice(0, 60));
}

/** Separa uma conversa exportada do WhatsApp em mensagens [{quem, texto}]. Texto solto vira uma mensagem sem autor. */
export function lerMensagens(texto) {
  const linhas = String(texto || '').replace(/\r/g, '').split('\n');
  const msgs = [];
  for (const l of linhas) {
    const m = l.match(RE_LINHA);
    if (m) msgs.push({ quem: m[1].replace(/[\u200e\u200f\u202a-\u202e]/g, '').trim(), texto: m[2] });
    else if (msgs.length && l.trim()) msgs[msgs.length - 1].texto += `\n${l.trim()}`;
  }
  return msgs;
}

// Trecho da mesma frase antes de uma posição ("não quero", "moro", "minha esposa" só valem dentro dela)
const clausula = (t, i) => t.slice(0, i).split(/[,;.!?\n]|\b(?:mas|porem|agora)\b/).pop();
const NEGA = /\b(?:nao|nem|sem|nunca)\b/;
const ATUAL = /\b(?:moro|mora|moramos|morava|trabalho|hoje|atual)\b/;
const QUER = /\b(?:quer|queria|procur|busc|precis|prefir|gostaria)/;
const TERCEIRO = /espos|marido|mulher|\bmae\b|\bpai\b|irma|filh|amig|stand|plantao|corretor|\bcpf\b|\brg\b/;

function achaTelefone(texto) {
  const re = /(?<![\d-])(?:\+?\s?55[\s.-]*)?\(?\d{2}\)?[\s.-]*9?\d{4}[\s.-]?\d{4}(?![\d-])/g;
  const validos = [];
  for (const m of String(texto).matchAll(re)) {
    const p = phone(m[0]);
    const dep = norm(String(texto).slice(m.index + m[0].length)).split(/[,;.\n]|\bo meu\b/)[0].slice(0, 30);
    if (p && !TERCEIRO.test(norm(clausula(String(texto), m.index))) && !/^\W*(?:e|eh) d[ao]\b/.test(dep)) validos.push(p);
  }
  // celular (13 dígitos com o 55) vale mais que fixo
  return validos.find((p) => p.length === 13) || validos[0] || null;
}

function achaQuartos(t) {
  const s = norm(String(t).replace(/\n/g, '; '));
  const ms = [...s.matchAll(/\b(\d|um|uma|dois|duas|tres|quatro)\s*(?:quartos?|qtos?|qts?|dorms?|dormitorios?)\b/g)]
    .filter((x) => { const a = clausula(s, x.index); return !NEGA.test(a) && (!ATUAL.test(a) || QUER.test(a)); });
  const m = ms[0];
  if (!m) return null;
  const n = /^\d$/.test(m[1]) ? Number(m[1]) : NUM_PALAVRA[m[1]];
  return n >= 1 && n <= 6 ? Math.min(n, 4) : null;
}

function achaValor(t) {
  const re = /(?:at[eé]|or[cç]amento(?:\s+de)?|valor(?:\s+m[aá]ximo)?(?:\s+de)?|no\s+m[aá]ximo)\s*:?\s*(?:uns?\s*)?(?:r\$\s*)?(\d[\d.,]*\s*(?:milh[aã]o|milh[oõ]es|mil|k|mi)?)/gi;
  const txt = String(t);
  let ultimo = null; // vale o último valor dito
  for (const m of txt.matchAll(re)) {
    // "entrada de até 30 mil" não é o valor do imóvel
    const frase = txt.slice(0, m.index).split(/[,;.\n]/).pop();
    const depois = norm(txt.slice(m.index + m[0].length)).split(/[,;.]/)[0].slice(0, 40);
    if (/entrada|sinal|renda|parcela|presta|mensal/i.test(frase) || /^\W*(?:de |pra |para )?(?:entrada|sinal|guardad|juntad|por mes|mensa|\/ ?mes|de renda|de fgts)/.test(depois)) continue;
    const bruto = m[1].trim().replace(/[.,]+$/, '');
    const tem = /milh|mil|k|mi$/i.test(bruto) || /\d{3}[.,]\d{3}/.test(bruto) || bruto.replace(/\D/g, '').length >= 5;
    const v = tem ? parseValor(bruto) : null;
    if (v && v >= 80000 && v <= 5000000) ultimo = `até ${bruto}`;
  }
  return ultimo;
}

function achaRenda(t) {
  const m = String(t).match(/(?:ganho|renda(?:\s+familiar)?(?:\s+de)?|sal[aá]rio(?:\s+de)?|recebo)\s*:?\s*(?:uns?\s*)?(?:r\$\s*)?(\d[\d.,]*\s*(?:mil|k)?)/i);
  if (!m) return null;
  // renda é valor em reais por mês: "3.500", "3500", "4 mil", "4,5 mil" (parseValor trataria 3.500 como milhões)
  const raw = m[1].trim();
  const mil = /(mil|k)\s*$/i.test(raw);
  const num = raw.replace(/\s*(mil|k)\s*$/i, '');
  const n = mil ? parseFloat(num.replace(/\./g, '').replace(',', '.')) * 1000 : parseFloat(num.replace(/\.(?=\d{3}\b)/g, '').replace(',', '.'));
  return Number.isFinite(n) && n >= 800 && n <= 100000 ? fmtMoeda(n) : null;
}

// Bairros que também são palavras comuns: só valem com "na/no/em/bairro/região" antes (nunca "de": "plano de saúde").
const AMBIGUOS = new Set(['saude', 'liberdade', 'republica', 'paraiso', 'belem', 'se', 'bras', 'sumare', 'pompeia', 'consolacao']);
const RE_BAIRRO = new RegExp(`(?<![a-z0-9])(${BAIRROS.map((b) => b.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![a-z0-9])`, 'g');
const INTENCAO = /(quero|procuro|busco|gostaria|interesse|preciso|prefiro|pensando|olhando|mudar)/;

// Procura o bairro no texto original, para devolver com acento ("Tatuapé", não "Tatuape").
function comAcento(t, b) {
  const classes = { a: 'aáàâãä', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõö', u: 'uúùûü', c: 'cç' };
  const padrao = b.split('').map((ch) => (ch === ' ' ? '\\s+' : classes[ch] ? `[${classes[ch]}]` : ch)).join('');
  const m = String(t).match(new RegExp(padrao, 'i'));
  return titulo(m ? m[0] : b);
}

function achaRegiao(t) {
  // 1) rótulo explícito ("Bairro: Tatuapé") vale mais que qualquer palavra solta ("Vivaz Mooca" é o empreendimento)
  const lab = String(t).match(/(?:bairro|regi[aã]o|local)[ \t]*(?:de interesse)?[ \t]*:[ \t]*([^\n,;]{3,40})/i);
  if (lab) return titulo(lab[1].trim());
  const n = ` ${norm(String(t).replace(/\n/g, '; ')).replace(/[^a-z0-9,;.!?]+/g, ' ').replace(/([,;.!?])/g, ' $1 ')} `;
  const achados = [];
  for (const m of n.matchAll(RE_BAIRRO)) {
    const antes = n.slice(Math.max(0, m.index - 30), m.index);
    if (AMBIGUOS.has(m[1]) && !/\b(na|no|em|bairro|regiao) $/.test(antes)) continue;
    const cl = clausula(n, m.index);
    if (NEGA.test(cl) || (ATUAL.test(cl) && !QUER.test(cl))) continue; // bairro recusado, ou onde mora/trabalha hoje
    achados.push({ b: m[1], intencao: INTENCAO.test(cl) });
  }
  // "moro na Lapa mas quero na Mooca": vale o bairro perto de uma frase de intenção; senão, o primeiro citado
  const escolhido = achados.findLast((a) => a.intencao) || achados[0];
  if (escolhido) return comAcento(t, escolhido.b);
  const z = n.match(/\bzona (sul|norte|leste|oeste)\b/);
  if (z) return `Zona ${z[1][0].toUpperCase()}${z[1].slice(1)}`;
  return null;
}

/** "Ana Paula 11 98888-1111" (anotação simples, sem colunas). */
export const LINHA_NOME_TEL = /^\s*(\p{L}[\p{L}' .]*?)[\s:,-]+(\(?\+?\d[\d\s().-]{8,})\s*$/u;

/**
 * Lê o texto e devolve { campos, achados[], origemTexto }.
 * opcoes: { corretor, lancamentos } (nome do corretor para não confundir quem é o cliente).
 */
export function lerLead(texto, { corretor = null, lancamentos = [], cliente = '' } = {}) {
  const bruto = String(texto || '').trim();
  const msgs = lerMensagens(bruto);
  const campos = { origem: 'WhatsApp' };
  const achados = [];

  // quem é o cliente numa conversa exportada
  let corpo = bruto;
  let remetente = '';
  let nomes = []; // quem fala na conversa, para perguntar "Quem é o cliente?"
  let desconhecido = false; // conversa em que não deu para saber quem é o cliente
  if (msgs.length) {
    const meuNome = norm(corretor?.nome);
    const minhasPalavras = new Set(meuNome.split(' ').filter(Boolean));
    // é o corretor se o nome inteiro do autor cabe no nome dele ("Paiva" cabe em "Paiva Cavalcante"); "João Pedro" não cabe em "João Silva"
    const ehCorretor = (q) => {
      const nq = norm(q);
      if (/^(voce|eu|me)$/.test(nq)) return true;
      const pal = nq.split(' ').filter(Boolean);
      return !!minhasPalavras.size && pal.length > 0 && pal.every((w) => minhasPalavras.has(w));
    };
    const contagem = new Map();
    for (const m of msgs) contagem.set(m.quem, (contagem.get(m.quem) || 0) + 1);
    const autores = [...contagem.keys()];
    const outros = autores.filter((q) => !ehCorretor(q)).sort((a, b) => contagem.get(b) - contagem.get(a));
    const comNumero = outros.find((q) => achaTelefone(q));
    if (autores.some(ehCorretor) || autores.length === 1) remetente = outros.length > 1 ? '' : outros[0] || ''; // grupo: não chuta quem é o cliente
    else remetente = autores.length === 2 ? comNumero || '' : '';
    if (cliente && autores.includes(cliente)) remetente = cliente;
    desconhecido = !remetente;
    if (desconhecido) nomes = autores.slice(0, 6);
    corpo = msgs.filter((m) => !remetente || m.quem === remetente).map((m) => m.texto).join('\n');
    if (desconhecido) corpo = ''; // sem saber quem é o cliente, não grava dados de outra pessoa
  }

  // "Maria 11 97777-6666": uma linha só com nome e número
  const simples = !msgs.length && corpo.match(LINHA_NOME_TEL);

  // 1) campos rotulados ("Nome: João", "Telefone: ...")
  const rot = (re) => { const m = corpo.match(re); return m ? m[1].trim() : ''; };
  let nome = nomeLimpo(rot(/(?:^|\n)[ \t]*(?:nome(?:[ \t]+(?:completo|do[ \t]+cliente))?|cliente|lead)[ \t]*:[ \t]*([^\n]*)/i));
  let tel = achaTelefone(rot(/(?:^|\n)[ \t]*(?:telefone|celular|whats(?:app)?|tel|contato|fone)(?:[ \t]+do[ \t]+cliente)?[ \t]*:[ \t]*([^\n]*)/i));

  if (simples && !nome) nome = nomeLimpo(simples[1]);

  // 2) conversa: nome do remetente (se for número, é o telefone)
  if (remetente) {
    if (!tel) tel = achaTelefone(remetente);
    if (!nome) nome = nomeLimpo(remetente);
  }
  // o número só vem do texto quando sabemos que foi o cliente quem escreveu (ou quando não é uma conversa)
  if (!tel && !desconhecido) tel = achaTelefone(corpo);
  if (nome) { campos.nome = nome; achados.push('Nome'); }
  if (tel) { campos.telefone = tel; achados.push('WhatsApp'); }

  const regiao = achaRegiao(corpo); if (regiao) { campos.regiao = regiao; achados.push('Região'); }
  const faixa = achaValor(corpo); if (faixa) { campos.faixa_valor = faixa; achados.push('Valor'); }
  const q = achaQuartos(corpo); if (q) { campos.quartos = q; achados.push('Quartos'); }
  // só marca FGTS quando o cliente afirma: "não tenho", "já usei" e "aceita FGTS?" não contam
  const temFgts = norm(corpo.replace(/\n/g, '; ')).split(/(?<=[?;.!,])/).some((f) => /fgts/.test(f) && !/\?/.test(f) && !/\b(?:nao|sem|nunca|nem|zerad\w*|ja (?:usei|saquei|gastei))\b/.test(f));
  if (temFgts) { campos.fgts = true; achados.push('FGTS'); }
  const n = norm(corpo);
  const semNegar = n.replace(/\bnao\b[^,;.]{0,20}\binvest\w*/g, '');
  if (/\binvest/.test(semNegar)) { campos.objetivo = 'Investir'; achados.push('Objetivo'); }
  else if (/\b(morar|moradia|primeiro imovel|casa propria|meu apartamento)\b/.test(n)) { campos.objetivo = 'Morar'; achados.push('Objetivo'); }

  // 3) interesse e dados úteis ficam nas observações (o corretor edita antes de salvar)
  const notas = [];
  const lanc = lancamentos.find((l) => l?.nome && n.includes(norm(l.nome)));
  if (lanc) { campos.lancamento_id = lanc.id; achados.push('Lançamento'); }
  else {
    const m = corpo.match(/\b(?:[Vv]ivaz|[Ll]iving|[Cc]yrela|[Tt]egra|[Mm]rv|[Dd]irecional)\s+[A-ZÀ-Ú][\p{L}]+(?:\s+[A-ZÀ-Ú][\p{L}]+)?/u);
    if (m) notas.push(`Interesse: ${m[0].trim()}`);
  }
  const renda = achaRenda(corpo); if (renda) { notas.push(`Renda informada: ${renda}`); achados.push('Renda'); }
  if (/aut[oô]nom|mei\b|por conta propria|conta própria|informal/i.test(corpo)) notas.push('Perfil: autônomo');
  else if (/\bclt|carteira assinada|registrad/i.test(corpo) && !/(?:nao|sem)\b[^,;.]{0,15}(?:clt|carteira|registrad)/.test(n)) notas.push('Perfil: CLT');
  if (/casad|uniao estavel|união estável|esposa|marido|namorad|conjuge|cônjuge/i.test(corpo)) notas.push('Compra em conjunto');
  const quando = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });
  campos.observacoes = [...notas, `Capturado do WhatsApp em ${quando} — confirmar autorização`].join(' · ');

  return { campos, achados, mensagens: msgs.length, desconhecido, nomes };
}

/** O cliente pediu para não receber mais mensagens? */
export const pediuParar = (t) => String(t ?? '').split('\n').some((l) => /^\W*(?:parar|pare|para|sair|stop|remover|cancelar|descadastrar)\W*$/i.test(l)
  || /\bn[ãa]o (?:quero|queria|gostaria de|me) (?:mais )?(?:receber? (?:mais|mensag|nada|isso|oferta|propaganda)|receber\W*$|mand|cham|contat|perturb)|\bn[ãa]o quero mais\W*$|quero parar de receber|\b(?:me )?(?:tir[ae]|remov[ae])\b[^.!?]{0,20}\b(?:lista|n[úu]mero|contato)|\bpar[ae] de (?:me )?(?:mandar|enviar|chamar)/i.test(l));
