// Checklist de documentos para financiamento (Minha Casa Minha Vida / Caixa), por perfil de renda.
// É uma lista de apoio: cada banco e cada análise pode pedir mais ou menos. Não promete aprovação de crédito.
import { primeiroNome } from './util.js';

export const PERFIS = [
  { id: 'clt', nome: 'CLT (carteira assinada)' },
  { id: 'autonomo', nome: 'Autônomo / MEI / informal' },
  { id: 'servidor', nome: 'Servidor ou aposentado' },
];

const BASE = [
  { id: 'rg', nome: 'RG ou CNH' },
  { id: 'cpf', nome: 'CPF' },
  { id: 'estado_civil', nome: 'Certidão de nascimento ou casamento' },
  { id: 'residencia', nome: 'Comprovante de residência recente' },
];
const POR_PERFIL = {
  clt: [
    { id: 'holerites', nome: 'Últimos 3 holerites' },
    { id: 'ctps', nome: 'Carteira de trabalho (digital ou física)' },
  ],
  autonomo: [
    { id: 'extratos', nome: 'Extratos bancários dos últimos 3 a 6 meses' },
    { id: 'ir_decore', nome: 'Imposto de renda ou declaração de renda (DECORE)' },
    { id: 'ctps', nome: 'Carteira de trabalho (digital ou física)' },
  ],
  servidor: [
    { id: 'contracheques', nome: 'Últimos 3 contracheques ou extrato de benefício (INSS)' },
    { id: 'ir', nome: 'Imposto de renda completo, com recibo (se declara)' },
  ],
};
const CONJUGE = [
  { id: 'conj_docs', nome: 'RG e CPF do cônjuge' },
  { id: 'conj_renda', nome: 'Comprovante de renda do cônjuge' },
  { id: 'conj_certidao', nome: 'Certidão de casamento ou união estável' },
];
const FGTS = [{ id: 'fgts', nome: 'Extrato do FGTS (se for usar)' }];

/** Itens do checklist para o perfil escolhido. */
export function itensDocumentos({ perfil = 'clt', casado = false, fgts = false } = {}) {
  return [...BASE.filter((i) => !(casado && i.id === 'estado_civil')), ...(POR_PERFIL[perfil] || POR_PERFIL.clt), ...(casado ? CONJUGE : []), ...(fgts ? FGTS : [])];
}

/** Resumo: quantos chegaram, quais faltam. */
export function resumoDocumentos(doc = {}, { fgts = false } = {}) {
  const itens = itensDocumentos({ perfil: doc.perfil || 'clt', casado: !!doc.casado, fgts });
  const ok = new Set(Array.isArray(doc.ok) ? doc.ok : []);
  const faltam = itens.filter((i) => !ok.has(i.id));
  return { total: itens.length, recebidos: itens.length - faltam.length, faltam, itens, ok };
}

/** Mensagem para o cliente com o que ainda falta. Sem promessa de crédito. */
export function mensagemDocumentos(cliente, doc, { corretor } = {}) {
  const { faltam } = resumoDocumentos(doc, { fgts: !!cliente?.fgts });
  const nome = primeiroNome(cliente?.nome) || 'tudo bem';
  const eu = primeiroNome(corretor?.nome) || 'seu corretor';
  if (!faltam.length) return `Oi, ${nome}! Aqui é ${eu}. Recebi todos os documentos da lista. Vou seguir com a análise e te aviso por aqui. A aprovação depende da análise de crédito da Caixa.`;
  const lista = faltam.map((i) => `• ${i.nome}`).join('\n');
  return `Oi, ${nome}! Aqui é ${eu}. Para a análise do financiamento, ${faltam.length === 1 ? 'falta este documento' : 'faltam estes documentos'}:\n\n${lista}\n\nPode mandar aos poucos, em foto nítida ou PDF. Uso só para o seu financiamento. A aprovação depende da análise de crédito da Caixa.`;
}

/** Só dá para cobrar documentos pelo WhatsApp de quem autorizou, não pediu para parar e ainda tem pendência. */
export function podeCobrarDocumentos(cliente, doc, { fgts = !!cliente?.fgts } = {}) {
  if (!cliente || cliente.etapa === 'nao_contatar' || !cliente.autorizou) return false;
  return resumoDocumentos(doc, { fgts }).faltam.length > 0;
}

/** Normaliza o que vem do banco. */
export function docDe(cliente) {
  const d = cliente?.documentos && typeof cliente.documentos === 'object' ? cliente.documentos : {};
  return { perfil: PERFIS.some((p) => p.id === d.perfil) ? d.perfil : 'clt', casado: !!d.casado, ok: Array.isArray(d.ok) ? d.ok : [] };
}
