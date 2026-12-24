// Lançamento × clientes: quem combina com o imóvel novo.
import { norm, parseValor, memo } from './util.js';

// Bairros de SP por zona (para cliente que escreveu "zona sul" etc.).
export const ZONAS = {
  'zona sul': ['moema', 'vila mariana', 'ibirapuera', 'saude', 'campo belo', 'brooklin', 'vila olimpia', 'itaim', 'itaim bibi', 'jabaquara', 'santo amaro', 'chacara santo antonio', 'vila clementino', 'cursino', 'ipiranga', 'morumbi', 'campo limpo', 'interlagos', 'cidade ademar', 'aclimacao', 'paraiso', 'jardim marajoara'],
  'zona oeste': ['pinheiros', 'vila madalena', 'perdizes', 'butanta', 'lapa', 'pompeia', 'alto de pinheiros', 'vila leopoldina', 'barra funda', 'sumare', 'jaguare', 'rio pequeno', 'vila sonia', 'agua branca'],
  'zona leste': ['tatuape', 'mooca', 'analia franco', 'jardim analia franco', 'penha', 'vila formosa', 'belem', 'carrao', 'vila prudente', 'aricanduva', 'itaquera', 'sapopemba', 'vila carrao', 'agua rasa'],
  'zona norte': ['santana', 'tucuruvi', 'casa verde', 'vila guilherme', 'mandaqui', 'freguesia do o', 'jacana', 'vila maria', 'parada inglesa', 'imirim'],
  centro: ['bela vista', 'consolacao', 'republica', 'liberdade', 'se', 'cambuci', 'santa cecilia', 'higienopolis', 'bom retiro', 'vila buarque', 'brás', 'bras', 'jardins', 'jardim paulista', 'cerqueira cesar'],
};
const SINONIMOS = { zs: 'zona sul', zo: 'zona oeste', zl: 'zona leste', zn: 'zona norte', sul: 'zona sul', oeste: 'zona oeste', leste: 'zona leste', norte: 'zona norte' };

const FORA = new Set(['nao_contatar', 'perdido', 'vendido']);

function zonaDe(bairro) {
  const b = norm(bairro);
  for (const [z, lista] of Object.entries(ZONAS)) if (lista.some((x) => ` ${b} `.includes(` ${x} `))) return z;
  return null;
}

/** Região do cliente combina com o bairro do lançamento? true/false; null quando o cliente não informou. */
export function regiaoCombina(regiaoCliente, bairroLanc) {
  const r = norm(regiaoCliente);
  const b = norm(bairroLanc);
  if (!r) return null;
  if (!b) return true;
  const partes = r.split(/\s*(?:,|;|\/|\bou\b|\be\b)\s*/).map((p) => SINONIMOS[p] || p).filter(Boolean);
  const zonaLanc = zonaDe(b);
  return partes.some((p) => p === b || b.includes(p) || p.includes(b) || (zonaLanc && (p === zonaLanc || p.includes(zonaLanc) || zonaDe(p) === zonaLanc)));
}

/** Números de dormitórios citados na tipologia: "2 e 3 dorms" → [2,3]; "studio" → [1]. */
export function quartosDaTipologia(t) {
  const s = norm(t);
  const nums = new Set();
  const m = s.match(/(\d(?:\s*(?:,|e|a|ou|-)\s*\d)*)\s*(?:dorm|quarto|suite|qto|dts?\b)/g) || [];
  for (const trecho of m) for (const d of trecho.match(/\d/g)) nums.add(Number(d));
  if (/studio|estudio|kitnet/.test(s)) nums.add(1);
  return [...nums].sort();
}

/**
 * Clientes que combinam com o lançamento, autorizados primeiro.
 * Devolve [{ cliente, pontos, motivos: string[] }].
 */
const regiaoMemo = memo((r, b) => regiaoCombina(r, b), 20000);
const valorMemo = memo((v) => parseValor(v));
export function combinar(lancamento, clientes) {
  if (!lancamento) return [];
  const preco = parseValor(lancamento.preco_a_partir);
  const tip = quartosDaTipologia(lancamento.tipologias);
  const out = [];
  for (const c of clientes || []) {
    if (!c || FORA.has(c.etapa)) continue;
    const motivos = [];
    let pontos = 0;
    const reg = regiaoMemo(c.regiao || '', lancamento.bairro || '');
    if (reg === false) continue;
    if (reg) { pontos += 3; motivos.push('Região'); }
    const teto = c.faixa_valor ? valorMemo(String(c.faixa_valor)) : null;
    if (teto && preco) {
      if (preco > teto * 1.1) continue; // até 10% acima do teto ainda vale mostrar
      pontos += 2; motivos.push('Valor');
    }
    if (c.quartos && tip.length) {
      if (!tip.includes(Number(c.quartos)) && Math.max(...tip) < Number(c.quartos)) continue;
      if (tip.includes(Number(c.quartos))) { pontos += 1; motivos.push('Quartos'); }
    }
    if (!motivos.length) continue; // sem nenhum critério em comum não é "combina"
    out.push({ cliente: c, pontos, motivos });
  }
  return out.sort((a, b) => (b.cliente.autorizou ? 1 : 0) - (a.cliente.autorizou ? 1 : 0) || b.pontos - a.pontos || String(a.cliente.nome).localeCompare(String(b.cliente.nome)));
}
