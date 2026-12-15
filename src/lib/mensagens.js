// Modelos de mensagem. Regra LGPD (vale para TODA a interface):
//  - cliente com autorizou=false SÓ recebe o pedido de autorização (nada de oferta);
//  - etapa nao_contatar nunca recebe nada e nunca entra em fila.
import { primeiroNome, fmtMoeda, fmtHora, fmtDia, phone, waLink } from './util.js';

export const MODELOS = {
  autorizacao:
    'Oi, {nome}! Aqui é {corretor}, corretor de imóveis{creci}. Posso te mandar por aqui, de vez em quando, novidades de imóveis que combinem com você? Se preferir não receber, é só responder "não" que eu não mando mais.',
  reativacao:
    'Oi, {nome}! Aqui é {corretor}, corretor de imóveis. Faz um tempo que a gente conversou{sobre}. Ainda está nos seus planos? Tenho opções novas{regiao} e posso te mandar as que fizerem sentido. Se preferir não receber mais, é só me avisar.',
  followup: [
    'Oi, {nome}! Aqui é {corretor}, corretor de imóveis. Vi seu interesse{sobre}. Posso te ajudar a achar o imóvel certo? Me conta o que é mais importante pra você.',
    'Oi, {nome}, tudo bem? Separei algumas opções{regiao}{faixa}. Quer que eu te mande?',
    '{nome}, passando pra saber se ficou alguma dúvida. Se quiser, te explico a tabela e as condições de entrada.',
    'Oi, {nome}! Tem decorado aberto pra visita essa semana. Quer conhecer? Eu te acompanho.',
    '{nome}, as condições de lançamento costumam mudar rápido. Quer que eu reserve um horário pra te mostrar?',
    'Oi, {nome}! Ainda está procurando imóvel? Se os planos mudaram, tudo bem, só me avisa.',
    '{nome}, vou deixar de te mandar mensagem por enquanto. Quando quiser retomar, é só me chamar aqui.',
  ],
  lembreteVisita:
    'Oi, {nome}! Passando pra lembrar da nossa visita {dia} às {hora}{empreendimento}{local}. Qualquer coisa, me avisa por aqui.',
  confirmacaoVespera:
    'Oi, {nome}! Tudo certo pra nossa visita amanhã às {hora}{empreendimento}{local}? Me confirma, por favor.',
  imovelNovo:
    'Oi, {nome}! Aqui é {corretor}. Entrou um lançamento que combina com o que você procura: {lancamento}{bairro}{preco}. Quer que eu te mande a planta e a tabela? Se preferir não receber mais, é só me avisar.',
};

/** Troca {chave} pelos valores; chaves vazias somem sem deixar espaço sobrando. */
export function fill(tpl, vars = {}) {
  return String(tpl)
    .replace(/\{(\w+)\}/g, (_, k) => (vars[k] == null ? '' : String(vars[k])))
    .replace(/\s+([?.!,:])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/** "em Moema", "na Zona Sul", "no Centro". */
export function emLugar(r) {
  const n = String(r || '').trim();
  if (/^(zona|regi[aã]o|vila|rua|avenida|av\.)/i.test(n)) return `na ${n}`;
  if (/^(centro|brooklin|morumbi|itaim|jardim|butant[aã]|ipiranga|tatuap[eé]|cambuci|belenzinho|bom retiro|paraíso|para[ií]so)/i.test(n)) return `no ${n}`;
  return `em ${n}`;
}

function baseVars(cliente = {}, corretor = {}) {
  return {
    nome: primeiroNome(cliente.nome) || 'tudo bem',
    corretor: primeiroNome(corretor?.nome) || 'seu corretor',
    creci: corretor?.creci ? ` (CRECI ${corretor.creci})` : '',
    regiao: cliente.regiao ? ` ${emLugar(cliente.regiao)}` : '',
    sobre: cliente.regiao ? ` sobre imóvel ${emLugar(cliente.regiao)}` : '',
    faixa: cliente.faixa_valor ? ` até ${fmtMoeda(cliente.faixa_valor, { compacto: true }) || cliente.faixa_valor}` : '',
  };
}

/** O cliente pode ser contatado (aparece em fila / tem botão de WhatsApp)? */
export function podeContatar(c) {
  return !!c && c.etapa !== 'nao_contatar' && !!phone(c.telefone);
}

/** Remove quem não pode receber nada (nao_contatar). Use antes de montar QUALQUER fila. */
export function filtrarFila(lista) {
  return (lista || []).filter((c) => c && c.etapa !== 'nao_contatar');
}

/**
 * Mensagem pronta respeitando o consentimento.
 * tipo: 'reativacao' | 'followup' | 'lembrete' | 'vespera' | 'imovel' | 'autorizacao'
 * Devolve null para nao_contatar.
 */
export function mensagemPara(cliente, tipo, { corretor, lancamento, visita } = {}) {
  if (!cliente || cliente.etapa === 'nao_contatar') return null;
  const v = baseVars(cliente, corretor);
  if (!cliente.autorizou || tipo === 'autorizacao') return fill(MODELOS.autorizacao, v);
  switch (tipo) {
    case 'followup': {
      const i = Math.min(Math.max(0, Number(cliente.tentativas) || 0), MODELOS.followup.length - 1);
      return fill(MODELOS.followup[i], v);
    }
    case 'lembrete':
    case 'vespera': {
      const lanc = lancamento?.nome ? ` no ${lancamento.nome}` : '';
      const local = visita?.local ? ` (${visita.local})` : '';
      const dia = visita?.quando ? fmtDia(visita.quando).toLowerCase() : 'hoje';
      return fill(tipo === 'vespera' ? MODELOS.confirmacaoVespera : MODELOS.lembreteVisita, {
        ...v, dia, hora: visita?.quando ? fmtHora(visita.quando) : '', empreendimento: lanc, local,
      });
    }
    case 'imovel':
      return fill(MODELOS.imovelNovo, {
        ...v,
        lancamento: lancamento?.nome || 'um lançamento novo',
        bairro: lancamento?.bairro ? `, ${emLugar(lancamento.bairro)}` : '',
        preco: lancamento?.preco_a_partir ? `, a partir de ${fmtMoeda(lancamento.preco_a_partir, { compacto: true })}` : '',
      });
    case 'reativacao':
    default:
      return fill(MODELOS.reativacao, v);
  }
}

/** Link wa.me já com a mensagem certa, ou null se não pode contatar. */
export function linkPara(cliente, tipo, ctx = {}, textoEditado) {
  if (!podeContatar(cliente)) return null;
  // Sem autorização, o texto é sempre o pedido de permissão: edição livre não pode virar oferta.
  const txt = cliente.autorizou ? (textoEditado ?? mensagemPara(cliente, tipo, ctx)) : mensagemPara(cliente, 'autorizacao', ctx);
  return txt == null ? null : waLink(cliente.telefone, txt);
}
