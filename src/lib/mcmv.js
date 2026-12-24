// Enquadramento no Minha Casa Minha Vida (urbano, Caixa). NÃO calcula parcela, subsídio nem aprovação de crédito:
// a fonte oficial não traz a fórmula e a decisão é da Caixa. Serve para o corretor orientar a conversa.
// Fonte: Portaria MCID nº 333/2026 (faixas de renda) e página "Linha Financiada" do Ministério das Cidades (tetos e juros).
// Conferido em 24/12/2026. Mudanças aprovadas em 17/12/2026 só valem a partir de 2027 (ainda sem portaria).
export const FONTE = {
  conferido: '24/12/2026',
  texto: 'Portaria MCID nº 333/2026 e Ministério das Cidades (programa MCMV, linha financiada)',
};

export const FAIXAS = [
  { id: 1, ate: 3200, nome: 'Faixa 1' },
  { id: 2, ate: 5000, nome: 'Faixa 2' },
  { id: 3, ate: 9600, nome: 'Faixa 3' },
  { id: 4, ate: 13000, nome: 'Faixa 4 (classe média)' },
];

// Teto do valor do imóvel. Faixas 1 e 2 variam por município (210 a 275 mil): não decidimos por conta própria.
export const TETO = { 1: null, 2: null, 3: 400000, 4: 600000 };
export const TETO_FAIXAS_1_2 = { min: 210000, max: 275000 };

// Juros nominais ao ano de referência (varia com cotista do FGTS e região). Só informativo.
export const JUROS_REF = {
  1: '4,00% a 5,25% ao ano',
  2: '4,75% a 7,00% ao ano',
  3: '7,66% (cotista do FGTS) ou 8,16% (não cotista) ao ano',
  4: '10% ao ano',
};

export function faixaDaRenda(renda) {
  const r = Number(renda);
  if (!Number.isFinite(r) || r <= 0) return null;
  return FAIXAS.find((f) => r <= f.ate) || null;
}

/**
 * @returns {{ ok:boolean, faixa:object|null, foraDoPrograma:boolean, imovel:'sem_valor'|'dentro'|'acima'|'confirmar', teto:number|null, avisos:string[] }}
 */
export function enquadrar({ renda, valorImovel } = {}) {
  const r = Number(renda);
  if (!Number.isFinite(r) || r <= 0) return { ok: false, faixa: null, foraDoPrograma: false, imovel: 'sem_valor', teto: null, avisos: [] };
  const faixa = faixaDaRenda(r);
  if (!faixa) {
    return { ok: true, faixa: null, foraDoPrograma: true, imovel: 'sem_valor', teto: null, avisos: ['Renda acima de R$ 13.000: fora das faixas do MCMV. Vale ver o financiamento comum da Caixa.'] };
  }
  const avisos = [];
  const teto = TETO[faixa.id];
  const v = Number(valorImovel);
  let imovel = 'sem_valor';
  if (Number.isFinite(v) && v > 0) {
    if (teto) imovel = v <= teto ? 'dentro' : 'acima';
    else if (v > TETO_FAIXAS_1_2.max) imovel = 'acima';
    else if (v <= TETO_FAIXAS_1_2.min) imovel = 'dentro';
    else imovel = 'confirmar'; // entre 210 e 275 mil: depende do município
  }
  if (!teto) avisos.push('Nas faixas 1 e 2 o teto do imóvel muda por município (de R$ 210 mil a R$ 275 mil). Confirme o da cidade no simulador da Caixa.');
  // Vale para qualquer faixa: renda é a familiar bruta e quem decide é a Caixa.
  avisos.push('Use a renda familiar bruta mensal. Taxa, parcela e subsídio dependem da análise de crédito da Caixa.');
  return { ok: true, faixa, foraDoPrograma: false, imovel, teto: teto || null, avisos };
}
