// Modelos de mensagem. Regra LGPD (vale para TODA a interface):
//  - cliente com autorizou=false SÓ recebe o pedido de autorização (nada de oferta);
//  - etapa nao_contatar nunca recebe nada e nunca entra em fila.
import { primeiroNome, fmtMoeda, fmtHora, fmtDia, phone, waLink } from './util.js';
import { nomeBonito } from './planilha.js';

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
  proposta:
    'Oi, {nome}! Aqui é {corretor}. Passando para saber como está a proposta do seu lado e se ficou alguma dúvida. Posso ajudar em alguma coisa?',
  faltou:
    'Oi, {nome}! Aqui é {corretor}. Não conseguimos nos encontrar na visita. Quer que eu veja outro dia que fique melhor para você?',
  posvenda:
    'Oi, {nome}! Aqui é {corretor}. Passando para saber se está tudo certo com o seu imóvel e se ficou alguma dúvida sobre documentos ou entrega. Se conhecer alguém procurando, pode me indicar.',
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
    // aceita {Nome}, { nome } e {região}; variável que não existe some
    .replace(/\{+\s*([\p{L}_]+)\s*\}+/gu, (_, k) => { const c = k.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return vars[c] == null ? '' : String(vars[c]); })
    .replace(/[ \t]+([?.!,:])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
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
        lancamento: lancamento?.nome || 'um lançamento novo',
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
export const prometeCredito = (t) => /(?:cr[ée]dito|financiamento|subs[íi]dio)[^.!?\n]{0,40}(?:aprovad|garantid|liberad)|(?:aprova[çc][ãa]o|cr[ée]dito)\s+(?:garantid|cert[ao]\b)/i.test(String(t ?? ''));
export const AVISO_CREDITO = 'Não prometa crédito aprovado ou garantido. Troque por "sujeito à análise de crédito da Caixa".';

// ---------- Mensagem em lote ----------
export const MODELO_LOTE = 'Oi, {nome}! Aqui é {corretor}, corretor de imóveis. Tenho novidades que podem combinar com você{interesse}. Quer que eu te mande os detalhes? Se preferir não receber mais, é só me avisar.';
export const VARIAVEIS_LOTE = [['{nome}', 'Nome do cliente'], ['{corretor}', 'Seu nome'], ['{interesse}', 'Empreendimento de interesse']];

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
export const temAvisoDeSaida = (t) => /(?:n[ãa]o\s+(?:quiser|quero|desej\w+)|prefer\w+\s+n[ãa]o)\s+(?:mais\s+)?(?:receb|mensag)|parar\s+de\s+(?:receber|mandar|enviar)|descadastr|respond[ae]\s+["“]?(?:sair|parar)/i.test(String(t ?? ''));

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
  const creci = corretor?.creci ? ` (CRECI ${corretor.creci})` : '';
  const vencida = lancamento.tabela_validade && new Date(`${lancamento.tabela_validade}T23:59:59-03:00`) < agora;
  const linhas = [`Oi, ${nome}! Aqui é ${eu}${creci}. Separei as informações do ${lancamento.nome}${lancamento.bairro ? `, em ${lancamento.bairro}` : ''}:`, ''];
  if (lancamento.tipologias) linhas.push(`• Plantas: ${lancamento.tipologias}`);
  if (lancamento.entrega) linhas.push(`• Entrega: ${lancamento.entrega}`);
  if (lancamento.preco_a_partir && !vencida) linhas.push(`• A partir de ${fmtMoeda(lancamento.preco_a_partir)}, sujeito a confirmação na tabela vigente`);
  if (lancamento.link_tabela && !vencida) linhas.push(`• Tabela: ${lancamento.link_tabela}`);
  if (lancamento.link_book) linhas.push(`• Book: ${lancamento.link_book}`);
  linhas.push('', 'Quer que eu agende uma visita? Se preferir não receber mais mensagens, é só me avisar.');
  return linhas.join('\n');
}
