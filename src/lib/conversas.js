// Conversas do WhatsApp (via oficial) → sugestões de cliente. Tudo é lido no aparelho; o texto não é gravado.
import { lerLead, pediuParar } from './captura.js';
import { fmtTelefone, phone, norm } from './util.js';

// sinais de que a conversa é de imóvel (para não sugerir família, amigos e fornecedores)
const IMOVEL = /\b(imove(?:l|is)|apartamento|apto|ape|casa|studio|dorm|dormitorio|quartos?|decorado|stand|plantao|visita|lancamento|planta|entrada|financi\w+|fgts|caixa|subsidio|minha casa|mcmv|condominio|metro|m2|aluguel|corretor|construtora|tabela|vivaz)\b/;

/** Várias conversas com o mesmo número viram uma só. */
export function juntar(conversas) {
  const m = new Map();
  for (const c of conversas || []) {
    const tel = phone(c.telefone);
    if (!tel) continue;
    const a = m.get(tel);
    if (!a) { m.set(tel, { ...c, telefone: tel, mensagens: [...(c.mensagens || [])] }); continue; }
    a.mensagens.push(...(c.mensagens || []));
    a.nome = a.nome || c.nome;
    if (String(c.ultima) > String(a.ultima)) a.ultima = c.ultima;
  }
  return [...m.values()].map((c) => ({ ...c, mensagens: c.mensagens.sort((a, b) => String(a.em).localeCompare(String(b.em))) }));
}

/** Uma conversa → { cliente, achados, provavel, parou } ou null (sem nenhuma mensagem do cliente). */
export function sugerir(conversa, { corretor, lancamentos = [] } = {}) {
  const textos = (conversa.mensagens || []).map((m) => m.texto).filter(Boolean);
  if (!textos.length) return null;
  // o autor é o número: assim o texto nunca é confundido com fala do corretor
  const autor = fmtTelefone(conversa.telefone);
  const linhas = conversa.mensagens.map((m) => `[01/01/2026, 10:00] ${autor}: ${String(m.texto).replace(/\n+/g, ' ')}`).join('\n');
  const { campos, achados } = lerLead(linhas, { corretor, lancamentos });
  const parou = pediuParar(textos.slice(-5).join('\n'));
  const nome = campos.nome || (/\p{L}{2}/u.test(conversa.nome || '') ? conversa.nome.trim() : '') || autor;
  const uteis = achados.filter((a) => !['Nome', 'WhatsApp'].includes(a));
  return {
    cliente: { ...campos, nome, telefone: phone(conversa.telefone), origem: 'WhatsApp', ultimo_contato: conversa.ultima || null, ...(parou ? { etapa: 'nao_contatar' } : {}) },
    achados: uteis,
    provavel: uteis.length > 0 || IMOVEL.test(norm(textos.join(' '))),
    parou,
  };
}

/** Separa o que é novo do que já está no app. Prováveis primeiro. */
export function montarLista(conversas, clientes, opcoes) {
  const ja = new Set((clientes || []).map((c) => phone(c.telefone)));
  const todas = juntar(conversas);
  const novas = todas.filter((c) => !ja.has(c.telefone)).map((c) => sugerir(c, opcoes)).filter(Boolean);
  return {
    itens: novas.sort((a, b) => Number(b.provavel) - Number(a.provavel) || b.achados.length - a.achados.length),
    jaNoApp: todas.filter((c) => ja.has(c.telefone)).length,
    // já cadastrados que pediram para parar na conversa: a tela oferece marcar "Não contatar"
    pararam: todas.filter((c) => ja.has(c.telefone) && pediuParar((c.mensagens || []).slice(-5).map((m) => m.texto).join('\n')))
      .map((c) => clientes.find((x) => phone(x.telefone) === c.telefone)).filter((c) => c && c.etapa !== 'nao_contatar'),
    semTexto: todas.length - novas.length - todas.filter((c) => ja.has(c.telefone)).length,
  };
}
