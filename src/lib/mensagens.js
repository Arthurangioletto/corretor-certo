// Modelos de mensagem. Regra LGPD (vale para TODA a interface):
//  - cliente com autorizou=false SÓ recebe o pedido de autorização (nada de oferta);
//  - etapa nao_contatar nunca recebe nada e nunca entra em fila.
import { primeiroNome, fmtMoeda, fmtHora, fmtDia, phone, waLink } from './util.js';
import { nomeBonito } from './planilha.js';

export const MODELOS = {
  autorizacao:
    'Oi, {nome}! Aqui é {corretor}, trabalho com imóveis{creci}. Posso te mandar por aqui, de vez em quando, novidades de imóveis? Responda SIM para receber ou PARAR para eu não te chamar mais.',
  reativacao:
    'Oi, {nome}! Aqui é {corretor}, trabalho com imóveis. Você ainda procura imóvel{regiao}? Se sim, me conta o que mudou e eu vejo opções para você. Se preferir não receber mais, é só me avisar.',
  followup: [
    'Oi, {nome}! Aqui é {corretor}, trabalho com imóveis{creci}. Você procura imóvel{regiao}, certo? O que pesa mais para você: lugar, preço ou tamanho?',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Quer que eu procure opções{regiao}{faixa} e te mande por aqui? Se preferir não receber mais, é só me avisar.',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Ficou alguma dúvida sobre valores, entrada ou documentos? Pode me perguntar por aqui.',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Se quiser fazer uma visita, me diz o melhor dia que eu vejo os horários. Se preferir não receber mais, é só me avisar.',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Mudou alguma coisa no que você procura? Me conta que eu ajusto a busca.',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Você ainda está procurando? Se preferir não receber mais, é só me avisar.',
    'Oi, {nome}! Aqui é {corretor}, dos imóveis. Não quero incomodar, então paro por aqui. Se voltar a procurar, é só me chamar.',
  ],
  proposta:
    'Oi, {nome}! Aqui é {corretor}. Você conseguiu olhar a proposta? Se ficou alguma dúvida, me fala que eu te explico.',
  faltou:
    'Oi, {nome}! Aqui é {corretor}. Não conseguimos nos ver na visita, sem problema. Quer marcar outro dia?',
  posvenda:
    'Oi, {nome}! Aqui é {corretor}. Está tudo certo com o seu imóvel? Se tiver dúvida sobre documentos ou entrega, me chama. E se conhecer alguém procurando, pode me indicar.',
  lembreteVisita:
    'Oi, {nome}! Aqui é {corretor}. Nossa visita é {dia}, às {hora}{empreendimento}{local}. Se precisar mudar, me avisa.',
  confirmacaoVespera:
    'Oi, {nome}! Aqui é {corretor}. Nossa visita é amanhã, às {hora}{empreendimento}{local}. Posso confirmar?',
  imovelNovo:
    'Oi, {nome}! Aqui é {corretor}, trabalho com imóveis{creci}. Tem um lançamento que pode combinar com você: {lancamento}{bairro}{preco}. Quer que eu te mande mais informações? Se preferir não receber mais, é só me avisar.',
};

/** Troca {chave} pelos valores; chaves vazias somem sem deixar espaço sobrando. */
export function fill(tpl, vars = {}) {
  return String(tpl)
    // aceita {Nome}, { nome } e {região}; variável que não existe some
    .replace(/\{+\s*([\p{L}_]+)\s*\}+/gu, (_, k) => { const c = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return vars[c] == null ? '' : String(vars[c]); })
    .replace(/[ \t]+([?.!,:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .trim();
}

/** "em Moema", "na Mooca", "no Tatuapé", "nos Jardins". */
const NA = /^(zona|regi[aã]o|vila|rua|avenida|av\.|ch[aá]cara|cidade|mooca|lapa|penha|bela vista|barra funda|sa[uú]de|liberdade|rep[uú]blica|aclima[cç][aã]o|consola[cç][aã]o|casa verde|freguesia|[aá]gua|parada|s[eé]$)/i;
const NO = /^(centro|brooklin|morumbi|itaim|jardim|parque|butant[aã]|ipiranga|tatuap[eé]|cambuci|belenzinho|bel[eé]m|br[aá]s|bom retiro|para[ií]so|campo|jabaquara|cursino|jaguar[eé]|mandaqui|tucuruvi|carr[aã]o|alto|rio|imirim|ja[cç]an[aã]|abc)/i;
const SIGLA = { zs: 'Zona Sul', zn: 'Zona Norte', zl: 'Zona Leste', zo: 'Zona Oeste' };
export function emLugar(r) {
  const t = String(r || '').trim();
  const n = SIGLA[t.toLowerCase()] || (t.length > 3 ? nomeBonito(t) : t);
  if (/^jardins\b/i.test(n)) return `nos ${n}`;
  return `${NA.test(n) ? 'na' : NO.test(n) ? 'no' : 'em'} ${n}`;
}

function baseVars(cliente = {}, corretor = {}) {
  return {
    nome: primeiroNome(cliente.nome) || 'tudo bem',
    corretor: primeiroNome(corretor?.nome) || 'seu corretor',
    creci: corretor?.creci ? ` (CRECI ${String(corretor.creci).replace(/^\s*creci\W*/i, '')})` : '',
    regiao: cliente.regiao ? ` ${emLugar(cliente.regiao)}` : '',
    sobre: cliente.regiao ? ` sobre imóvel ${emLugar(cliente.regiao)}` : '',
    faixa: fmtMoeda(cliente.faixa_valor, { compacto: true }) && !/acima|a partir|m[ií]nimo/i.test(cliente.faixa_valor) ? ` até ${fmtMoeda(cliente.faixa_valor, { compacto: true })}` : '',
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
      if (cliente.etapa === 'proposta') return fill(MODELOS.proposta, v);
      const i = Math.min(Math.max(0, Number(cliente.tentativas) || 0), MODELOS.followup.length - 1);
      return fill(MODELOS.followup[i], v);
    }
    case 'faltou': return fill(MODELOS.faltou, v);
    case 'posvenda': return fill(MODELOS.posvenda, v);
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
        lancamento: nomeBonito(lancamento?.nome) || 'um lançamento novo',
        bairro: lancamento?.bairro ? `, ${emLugar(lancamento.bairro)}` : '',
        preco: lancamento?.preco_a_partir && !(lancamento.tabela_validade && new Date(`${lancamento.tabela_validade}T23:59:59-03:00`) < new Date()) ? `, a partir de ${fmtMoeda(lancamento.preco_a_partir, { compacto: true })}` : '',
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
  let txt = cliente.autorizou ? (textoEditado != null ? fill(textoEditado, { ...baseVars(cliente, ctx.corretor), interesse: interesseDe(cliente) }) : mensagemPara(cliente, tipo, ctx)) : mensagemPara(cliente, 'autorizacao', ctx);
  if (txt && cliente.autorizou && ['reativacao', 'imovel'].includes(tipo) && !temAvisoDeSaida(txt)) txt = `${txt}\n\n${AVISO_SAIDA}`;
  return !txt ? null : waLink(cliente.telefone, txt);
}

/** Texto livre com promessa de crédito: o app não deixa enviar (quem aprova é a Caixa). */
const RESSALVA = /\bn[ãa]o\s+(?:[ée]|est[áa]|h[áa]|existe|prometo|garanto)(?!\p{L})|sujeit|depend|(?:ap[óo]s|mediante|s[óo] com)\s+(?:a\s+)?an[áa]lise/iu;
const PROMESSA = /(?:cr[ée]dito|financiamento|subs[íi]dio)[^.!?\n]{0,40}(?:aprovad|garantid|liberad)|(?:aprovad|garantid|liberad)[oa]s?\s+(?:o\s+)?(?:seu\s+)?(?:cr[ée]dito|financiamento|subs[íi]dio)|pr[ée][- ]?aprovad|aprova[çc][ãa]o\s+(?:(?:est[áa]|[ée])\s+)?(?:garantid|cert[ao]|facilitad|na hora|imediata)|cr[ée]dito\s+cert[ao]|garant(?:o|imos)[^.!?\n]{0,30}(?:aprova|cr[ée]dito|financiamento)|aprov(?:o|amos|ar)\s+(?:o\s+)?(?:seu|teu|mesmo)|voc[êe]\s+(?:j[áa]\s+)?(?:foi|est[áa])\s+aprovad|nome sujo/iu;
export const prometeCredito = (t) => String(t ?? '').split(/[.!?\n]+/).some((f) => PROMESSA.test(f) && !RESSALVA.test(f));
export const AVISO_CREDITO = 'Não prometa crédito aprovado ou garantido. Troque por "sujeito à análise de crédito da Caixa".';

// ---------- Mensagem em lote ----------
export const MODELO_LOTE = 'Oi, {nome}! Aqui é {corretor}, trabalho com imóveis. Tenho novidades que podem combinar com você. Quer que eu te mande os detalhes? Se preferir não receber mais, é só me avisar.';
export const VARIAVEIS_LOTE = [['{nome}', 'Nome do cliente'], ['{corretor}', 'Seu nome'], ['{interesse}', 'Imóvel de interesse']];

/** "Interesse: VIVAZ MOOCA · Importado..." → " no Vivaz Mooca" (vazio se a ficha não tem interesse). */
export function interesseDe(cliente) {
  const m = /Interesse:\s*([^·]+)/i.exec(String(cliente?.observacoes || ''));
  const nome = m ? nomeBonito(m[1].trim()) : '';
  return nome ? ` no ${nome}` : '';
}

/**
 * Texto final de UM cliente numa mensagem em lote. Mesma regra LGPD de todo o app:
 * quem não autorizou recebe SÓ o pedido de autorização (o texto escrito pelo corretor não vale);
 * quem pediu para não ser contatado não recebe nada (devolve null).
 */
export function mensagemLote(cliente, texto, { corretor } = {}) {
  if (!cliente || cliente.etapa === 'nao_contatar') return null;
  if (!cliente.autorizou) return mensagemPara(cliente, 'autorizacao', { corretor });
  const base = String(texto ?? '').trim();
  if (!base) return null;
  const msg = fill(base, { ...baseVars(cliente, corretor), interesse: interesseDe(cliente) });
  return temAvisoDeSaida(msg) ? msg : `${msg}\n\n${AVISO_SAIDA}`;
}

// Toda mensagem em massa precisa deixar claro como parar de receber (protege o número e cumpre a LGPD).
export const AVISO_SAIDA = 'Se preferir não receber mais mensagens, é só me avisar.';
export const temAvisoDeSaida = (t) => /(?:n[ãa]o\s+(?:quiser|quero|desej\w+)|prefer\w+\s+n[ãa]o)\s+(?:mais\s+)?(?:receb|mensag)|parar\s+de\s+(?:receber|mandar|enviar)|descadastr|respond(?:a|e|er)\b[^.!?\n]{0,40}\b(?:sair|parar)\b/i.test(String(t ?? ''));

/** Quantos recebem a mensagem escrita e quantos só o pedido de autorização. */
export function resumoLote(clientes, ids) {
  let oferta = 0, pedido = 0;
  for (const c of clientes) { if (!ids.has(c.id) || !podeContatar(c)) continue; if (c.autorizou) oferta++; else pedido++; }
  return { oferta, pedido, total: oferta + pedido };
}

/**
 * Ficha do lançamento para mandar ao cliente (só dados cadastrados pelo corretor; nada inventado).
 * Tabela vencida: não manda preço nem link da tabela. Quem não autorizou recebe só o pedido de permissão.
 */
export function mensagemFicha(cliente, lancamento, { corretor, agora = new Date() } = {}) {
  if (!cliente || !lancamento || !podeContatar(cliente)) return null;
  if (!cliente.autorizou) return mensagemPara(cliente, 'autorizacao', { corretor });
  const nome = primeiroNome(cliente.nome) || 'tudo bem';
  const eu = primeiroNome(corretor?.nome) || 'seu corretor';
  const creci = corretor?.creci ? ` (CRECI ${String(corretor.creci).replace(/^\s*creci\W*/i, '')})` : '';
  const vencida = lancamento.tabela_validade && new Date(`${lancamento.tabela_validade}T23:59:59-03:00`) < agora;
  const linhas = [`Oi, ${nome}! Aqui é ${eu}${creci}. Separei as informações do ${lancamento.nome}${lancamento.bairro ? `, ${emLugar(lancamento.bairro)}` : ''}:`, ''];
  if (lancamento.tipologias) linhas.push(`• Plantas: ${lancamento.tipologias}`);
  if (lancamento.entrega) linhas.push(`• Entrega: ${lancamento.entrega}`);
  if (lancamento.preco_a_partir && !vencida) linhas.push(`• A partir de ${fmtMoeda(lancamento.preco_a_partir)}, sujeito a confirmação na tabela vigente`);
  if (lancamento.link_tabela && !vencida) linhas.push(`• Tabela: ${lancamento.link_tabela}`);
  if (lancamento.link_book) linhas.push(`• Book: ${lancamento.link_book}`);
  if (linhas.length === 2) linhas.splice(0, 2, `Oi, ${nome}! Aqui é ${eu}${creci}. Quero te mostrar o ${lancamento.nome}${lancamento.bairro ? `, ${emLugar(lancamento.bairro)}` : ''}.`);
  linhas.push('', 'Quer que eu agende uma visita? Se preferir não receber mais mensagens, é só me avisar.');
  return linhas.join('\n');
}
