// Modo demonstração: dados realistas de SP em memória (somem ao recarregar). Corretor "Arthur".
import { deInputDataHora, diaChave } from '../lib/util.js';
import { ymDe } from '../lib/negocio.js';

const DIA = 864e5, H = 36e5, MIN = 6e4;
const agora = () => new Date();
/** Data em SP: `dias` a partir de hoje, na hora "HH:MM". */
function em(dias, hhmm) {
  const base = new Date(Date.now() + dias * DIA);
  return deInputDataHora(`${diaChave(base)}T${hhmm}`).toISOString();
}
const ha = (ms) => new Date(Date.now() - ms).toISOString();
const espera = (ms = 120) => new Promise((r) => setTimeout(r, ms));
const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
let seq = 100;
const novoId = (p) => `${p}${++seq}`;

const corretor = {
  id: 'cor1', user_id: 'demo', nome: 'Arthur', creci: '123456-F', whatsapp: '5511999990000', robo_ativo: true,
  avisos_pref: { qualificado: true, sem_resposta: true, resumo_diario: true, visita_amanha: true },
  kapso_customer_id: null, kapso_phone_number_id: null, criado_em: ha(90 * DIA),
};

const lancamentos = [
  { id: 'l1', nome: 'Vista Ibirapuera', construtora: 'Horizonte Incorporadora', bairro: 'Moema', preco_a_partir: 690000, entrega: 'Dez/2028', tipologias: '2 e 3 dorms · 68 a 94 m²', detalhes: 'Lazer completo, 600 m do metrô Eucaliptos. Decorado aberto todos os dias das 9h às 19h.', link_tabela: 'https://example.com/tabela-vista', tabela_validade: em(20, '12:00').slice(0, 10), link_book: 'https://example.com/book-vista', link_arquivos: 'https://example.com/drive-vista', contato_parceria: 'Paula (gerente) · 11 98888-1234', comissao: '4% sobre o VGV', ativo: true, criado_em: ha(40 * DIA) },
  { id: 'l2', nome: 'Reserva Pinheiros', construtora: 'Urbe Construtora', bairro: 'Pinheiros', preco_a_partir: 520000, entrega: 'Jun/2027', tipologias: 'Studio, 1 e 2 dorms', detalhes: 'A 4 quadras do metrô Fradique Coutinho. Ideal para investidor.', link_tabela: 'https://example.com/tabela-reserva', tabela_validade: em(-2, '12:00').slice(0, 10), link_book: 'https://example.com/book-reserva', link_arquivos: '', contato_parceria: 'Marcos · 11 97777-4321', comissao: '5%', ativo: true, criado_em: ha(25 * DIA) },
  { id: 'l3', nome: 'Jardim Mariana', construtora: 'Casa Viva', bairro: 'Vila Mariana', preco_a_partir: 610000, entrega: 'Mar/2029', tipologias: '2 dorms com suíte', detalhes: 'Rua tranquila perto do metrô Ana Rosa. Aceita FGTS.', link_tabela: 'https://example.com/tabela-jardim', tabela_validade: em(5, '12:00').slice(0, 10), link_book: '', link_arquivos: 'https://example.com/drive-jardim', contato_parceria: 'Renata · 11 96666-5555', comissao: '4%', ativo: true, criado_em: ha(15 * DIA) },
  { id: 'l4', nome: 'Parque Tatuapé', construtora: 'Lótus Incorporações', bairro: 'Tatuapé', preco_a_partir: 480000, entrega: 'Set/2028', tipologias: '2 e 3 dorms', detalhes: 'Perto do Shopping Anália Franco. Minha Casa Minha Vida faixa 3.', link_tabela: 'https://example.com/tabela-parque', tabela_validade: em(40, '12:00').slice(0, 10), link_book: 'https://example.com/book-parque', link_arquivos: '', contato_parceria: 'Diego · 11 95555-1111', comissao: '3,5%', ativo: true, criado_em: ha(5 * DIA) },
];

const cli = (o) => ({
  corretor_id: 'cor1', origem: 'Indicação', objetivo: 'Morar', regiao: null, faixa_valor: null, quartos: null, fgts: false,
  etapa: 'novo', autorizou: true, consentimento_em: null, consentimento_origem: null, consentimento_texto: null,
  resumo_robo: null, resumo_robo_em: null, robo_pausado: false, kapso_conversa_id: null, tentativas: 0,
  ultimo_contato: null, proximo_followup: null, lancamento_id: null, observacoes: null,
  criado_em: ha(10 * DIA), atualizado_em: ha(DIA), ...o,
});

const clientes = [
  cli({ id: 'c1', nome: 'Juliana Prado', telefone: '5511987650001', origem: 'Robô WhatsApp', etapa: 'qualificado', regiao: 'Vila Mariana', faixa_valor: 'até R$ 650 mil', quartos: 2, fgts: true, consentimento_em: ha(40 * MIN), consentimento_origem: 'Robô WhatsApp', resumo_robo: 'Quer 2 dormitórios perto do metrô Ana Rosa, até R$ 650 mil. Vai usar FGTS. Mora de aluguel e quer mudar até o fim de 2028. Prefere visitar no sábado de manhã.', resumo_robo_em: ha(12 * MIN), kapso_conversa_id: 'k1', proximo_followup: ha(30 * MIN), criado_em: ha(40 * MIN), lancamento_id: 'l3' }),
  cli({ id: 'c2', nome: 'Fernanda Alves', telefone: '5511987650002', origem: 'Robô WhatsApp', etapa: 'qualificado', regiao: 'Pinheiros', faixa_valor: 'até 900 mil', quartos: 2, consentimento_em: ha(2 * DIA), consentimento_origem: 'Robô WhatsApp', resumo_robo: 'Investidora. Procura studio ou 1 dorm em Pinheiros para alugar. Pagamento à vista em parte, resto financiado.', resumo_robo_em: ha(3 * H), kapso_conversa_id: 'k2', tentativas: 1, ultimo_contato: ha(DIA), proximo_followup: ha(2 * H), objetivo: 'Investir' }),
  cli({ id: 'c3', nome: 'Rafael Nogueira', telefone: '5511987650003', etapa: 'visita', regiao: 'Vila Mariana', faixa_valor: '600 mil', quartos: 2, tentativas: 2, ultimo_contato: ha(2 * DIA), proximo_followup: em(1, '10:00'), lancamento_id: 'l3', consentimento_em: ha(9 * DIA), consentimento_origem: 'Pediu informações no stand' }),
  cli({ id: 'c4', nome: 'Mariana Souza', telefone: '5511987650004', etapa: 'visita', regiao: 'Moema', faixa_valor: 'até 750 mil', quartos: 2, tentativas: 3, ultimo_contato: ha(DIA), proximo_followup: em(2, '10:00'), lancamento_id: 'l1', origem: 'Instagram', consentimento_em: ha(12 * DIA), consentimento_origem: 'Formulário do Instagram' }),
  cli({ id: 'c5', nome: 'Carlos Lima', telefone: '5511987650005', etapa: 'qualificado', regiao: 'Tatuapé', faixa_valor: 'de 450 a 550 mil', quartos: 3, fgts: true, tentativas: 2, ultimo_contato: ha(3 * DIA), proximo_followup: ha(DIA), lancamento_id: 'l4', origem: 'Portal' }),
  cli({ id: 'c6', negocio: { valor: 1200000, fin: 'documentacao', previsao: ymDe() }, nome: 'Bruno Tavares', telefone: '5511987650006', etapa: 'proposta', regiao: 'Moema', faixa_valor: 'R$ 1,2 mi', quartos: 3, tentativas: 4, ultimo_contato: ha(2 * DIA), proximo_followup: em(0, '17:00'), observacoes: 'Aguardando aprovação do banco. Entrada de 20%.', lancamento_id: 'l1' }),
  cli({ id: 'c7', negocio: { valor: 550000, previsao: ymDe() }, nome: 'Patrícia Ramos', telefone: '5511987650007', etapa: 'vendido', regiao: 'Pinheiros', faixa_valor: '550 mil', quartos: 1, tentativas: 5, ultimo_contato: ha(8 * DIA), lancamento_id: 'l2', objetivo: 'Investir' }),
  cli({ id: 'c8', nome: 'Roberto Dias', telefone: '5511987650008', etapa: 'perdido', regiao: 'Tatuapé', faixa_valor: 'até 500 mil', quartos: 2, tentativas: 7, ultimo_contato: ha(60 * DIA), observacoes: 'Comprou usado na Mooca.' }),
  cli({ id: 'c9', nome: 'Luciana Costa', telefone: '5511987650009', etapa: 'frio', regiao: 'Zona Sul', faixa_valor: 'até 800 mil', quartos: 2, tentativas: 7, ultimo_contato: ha(45 * DIA), origem: 'Feirão' }),
  cli({ id: 'c10', nome: 'Thiago Martins', telefone: '5511987650010', etapa: 'frio', autorizou: false, regiao: 'Tatuapé', faixa_valor: '500 mil', quartos: 2, ultimo_contato: ha(120 * DIA), origem: 'Planilha', observacoes: 'Importado em 02/11 — confirmar autorização' }),
  cli({ id: 'c11', nome: 'Camila Rocha', telefone: '5511987650011', etapa: 'novo', autorizou: false, regiao: 'Moema', faixa_valor: '700 mil', origem: 'Planilha', observacoes: 'Importado em 02/11 — confirmar autorização', proximo_followup: ha(3 * H) }),
  cli({ id: 'c12', nome: 'Diego Fernandes', telefone: '5511987650012', etapa: 'nao_contatar', autorizou: false, regiao: 'Pinheiros', observacoes: 'Pediu para não receber mensagens.', ultimo_contato: ha(30 * DIA) }),
  cli({ id: 'c13', nome: 'Aline Barbosa', telefone: '5511987650013', etapa: 'novo', autorizou: false, regiao: 'Vila Mariana', faixa_valor: '650 mil', quartos: 2, origem: 'Portal', proximo_followup: ha(5 * H), criado_em: ha(5 * H) }),
  cli({ id: 'c14', negocio: { valor: 680000, fin: 'em_analise', previsao: ymDe() }, nome: 'Gustavo Pereira', telefone: '5511987650014', etapa: 'proposta', regiao: 'Vila Mariana', faixa_valor: 'até 750 mil', quartos: 2, tentativas: 5, ultimo_contato: ha(DIA), proximo_followup: em(3, '10:00'), lancamento_id: 'l3' }),
  cli({ id: 'c15', nome: 'Renata Oliveira', telefone: '5511987650015', etapa: 'frio', autorizou: false, regiao: 'Pinheiros', faixa_valor: '1 mi', quartos: 2, tentativas: 7, ultimo_contato: ha(90 * DIA), origem: 'Feirão' }),
  cli({ id: 'c16', nome: 'Eduardo Santos', telefone: '5511987650016', etapa: 'perdido', regiao: 'Vila Mariana', faixa_valor: '700 mil', quartos: 2, tentativas: 6, ultimo_contato: ha(35 * DIA), observacoes: 'Achou a entrada alta.' }),
];

const visitas = [
  { id: 'v1', corretor_id: 'cor1', cliente_id: 'c3', lancamento_id: 'l3', quando: em(0, '10:30'), local: 'R. Domingos de Morais, 1200 · Vila Mariana', status: 'confirmada', observacao: null, criado_em: ha(3 * DIA) },
  { id: 'v2', corretor_id: 'cor1', cliente_id: 'c4', lancamento_id: 'l1', quando: em(0, '15:00'), local: 'Av. Ibirapuera, 2500 · Moema', status: 'marcada', observacao: null, criado_em: ha(2 * DIA) },
  { id: 'v3', corretor_id: 'cor1', cliente_id: 'c5', lancamento_id: 'l4', quando: em(1, '11:00'), local: 'R. Tuiuti, 900 · Tatuapé', status: 'marcada', observacao: 'Vem com a esposa', criado_em: ha(DIA) },
  { id: 'v4', corretor_id: 'cor1', cliente_id: 'c14', lancamento_id: 'l3', quando: em(3, '14:00'), local: 'R. Domingos de Morais, 1200 · Vila Mariana', status: 'marcada', observacao: null, criado_em: ha(DIA) },
  { id: 'v5', corretor_id: 'cor1', cliente_id: 'c1', lancamento_id: 'l3', quando: em(4, '09:30'), local: 'R. Domingos de Morais, 1200 · Vila Mariana', status: 'marcada', observacao: 'Marcada pelo robô', criado_em: ha(10 * MIN) },
  { id: 'v6', corretor_id: 'cor1', cliente_id: 'c6', lancamento_id: 'l1', quando: em(-2, '16:00'), local: 'Av. Ibirapuera, 2500 · Moema', status: 'realizada', observacao: null, criado_em: ha(6 * DIA) },
  { id: 'v7', corretor_id: 'cor1', cliente_id: 'c8', lancamento_id: 'l4', quando: em(-5, '10:00'), local: 'R. Tuiuti, 900 · Tatuapé', status: 'faltou', observacao: null, criado_em: ha(9 * DIA) },
];

let evSeq = 1;
const ev = (cliente_id, tipo, detalhe, quando) => ({ id: evSeq++, corretor_id: 'cor1', cliente_id, tipo, detalhe, criado_em: quando });
const eventos = [
  ev('c1', 'robo', 'Robô qualificou o lead: faixa, quartos e FGTS registrados.', ha(12 * MIN)),
  ev('c1', 'visita', 'Robô marcou visita no Jardim Mariana', ha(10 * MIN)),
  ev('c1', 'consentimento', 'Autorizou contato (Robô WhatsApp)', ha(40 * MIN)),
  ev('c1', 'nota', 'Cliente cadastrado (Robô WhatsApp)', ha(41 * MIN)),
  ev('c2', 'robo', 'Robô qualificou o lead', ha(3 * H)),
  ev('c2', 'whatsapp', 'Follow-up no WhatsApp (toque 1)', ha(DIA)),
  ev('c3', 'etapa', 'Etapa: Visita', ha(3 * DIA)),
  ev('c3', 'whatsapp', 'Follow-up no WhatsApp (toque 2)', ha(2 * DIA)),
  ev('c4', 'whatsapp', 'Follow-up no WhatsApp (toque 3)', ha(DIA)),
  ev('c6', 'etapa', 'Etapa: Proposta', ha(2 * DIA)),
  ev('c6', 'visita', 'Visita realizada no Vista Ibirapuera', ha(2 * DIA)),
  ev('c12', 'consentimento', 'Pediu para não receber mensagens', ha(30 * DIA)),
];

const avisos = [
  { id: 1, corretor_id: 'cor1', tipo: 'qualificado', titulo: 'Lead qualificado pelo robô', corpo: 'Juliana Prado quer 2 dorms na Vila Mariana até R$ 650 mil.', cliente_id: 'c1', chave: 'q-c1', lido: false, criado_em: ha(12 * MIN) },
  { id: 2, corretor_id: 'cor1', tipo: 'visita_amanha', titulo: 'Visita amanhã às 11:00', corpo: 'Carlos Lima no Parque Tatuapé. Confirme hoje.', cliente_id: 'c5', chave: 'v-v3', lido: false, criado_em: ha(2 * H) },
  { id: 3, corretor_id: 'cor1', tipo: 'sem_resposta', titulo: 'Sem resposta há 3 dias', corpo: 'Carlos Lima não respondeu o último contato.', cliente_id: 'c5', chave: 's-c5', lido: true, criado_em: ha(DIA) },
];

// ---------- API (mesma forma do supabase.js) ----------
let logado = true;
export async function sessao() { await espera(30); return logado ? { user: { id: 'demo', email: 'arthur@demo.corretorcerto' }, access_token: 'demo' } : null; }
export function aoMudarSessao() { return () => {}; }
export async function enviarCodigo() { await espera(); }
export async function confirmarCodigo() { await espera(); logado = true; return sessao(); }
export async function entrarComSenha() { await espera(); logado = true; return sessao(); }
export async function definirSenha() { await espera(); }
export async function sair() { logado = false; }

export async function meuCorretor() { await espera(30); return clone(corretor); }
export async function salvarCorretor(d) { await espera(); Object.assign(corretor, d); return clone(corretor); }

export async function listarClientes() { await espera(); return clone(clientes).sort((a, b) => String(b.atualizado_em).localeCompare(String(a.atualizado_em))); }
export async function obterCliente(id) {
  await espera(60);
  const c = clientes.find((x) => x.id === id);
  if (!c) throw new Error('Cliente não encontrado.');
  return clone(c);
}
export async function inserirCliente(d) {
  await espera();
  const c = cli({ ...d, id: novoId('c'), criado_em: agora().toISOString(), atualizado_em: agora().toISOString() });
  if (c.autorizou) { c.consentimento_em = agora().toISOString(); c.consentimento_origem = c.consentimento_origem || 'app'; }
  clientes.unshift(c);
  return clone(c);
}
export async function inserirClientes(lista) {
  const out = [];
  for (const d of lista) out.push(await inserirCliente(d));
  return out;
}
export async function atualizarCliente(id, d) {
  await espera(80);
  const c = clientes.find((x) => x.id === id);
  if (!c) throw new Error('Cliente não encontrado.');
  if (d.autorizou && !c.autorizou) d = { ...d, consentimento_em: agora().toISOString() };
  Object.assign(c, d, { atualizado_em: agora().toISOString() });
  return clone(c);
}
export async function excluirCliente(id) {
  await espera();
  const i = clientes.findIndex((x) => x.id === id);
  if (i >= 0) clientes.splice(i, 1);
  for (const arr of [visitas, eventos, avisos]) for (let j = arr.length - 1; j >= 0; j--) if (arr[j].cliente_id === id) arr.splice(j, 1);
  return true;
}

export async function listarVisitas({ de, ate, clienteId } = {}) {
  if (clienteId) { await espera(); return clone(visitas.filter((v) => v.cliente_id === clienteId)); }
  await espera();
  const a = de ? new Date(de).getTime() : -Infinity, b = ate ? new Date(ate).getTime() : Infinity;
  return clone(visitas.filter((v) => { const t = new Date(v.quando).getTime(); return t >= a && t <= b; }).sort((x, y) => x.quando.localeCompare(y.quando)));
}
export async function inserirVisita(d) {
  await espera();
  const v = { id: novoId('v'), corretor_id: 'cor1', status: 'marcada', observacao: null, local: null, lancamento_id: null, criado_em: agora().toISOString(), ...d };
  visitas.push(v);
  return clone(v);
}
export async function atualizarVisita(id, d) {
  await espera(80);
  const v = visitas.find((x) => x.id === id);
  if (!v) throw new Error('Visita não encontrada.');
  Object.assign(v, d);
  return clone(v);
}

export async function listarEventos(clienteId) {
  await espera(60);
  return clone(eventos.filter((e) => e.cliente_id === clienteId).sort((a, b) => b.criado_em.localeCompare(a.criado_em)));
}
export async function inserirEvento(d) { eventos.push(ev(d.cliente_id, d.tipo, d.detalhe, d.criado_em || agora().toISOString())); }

export async function clientesDesde(ts) { return clone(clientes.filter((c) => !ts || c.criado_em > ts)); }
export async function listarLancamentos({ todos = false } = {}) { await espera(); return clone(lancamentos.filter((l) => todos || l.ativo !== false)); }
export async function inserirLancamento(d) {
  await espera();
  const l = { id: novoId('l'), corretor_id: 'cor1', ativo: true, criado_em: agora().toISOString(), ...d };
  lancamentos.unshift(l);
  return clone(l);
}
export async function atualizarLancamento(id, d) {
  await espera(80);
  const l = lancamentos.find((x) => x.id === id);
  if (!l) throw new Error('Lançamento não encontrado.');
  Object.assign(l, d);
  return clone(l);
}

export async function pausarRobo(clienteId, pausar) {
  await espera(250);
  const c = clientes.find((x) => x.id === clienteId);
  if (c) c.robo_pausado = !!pausar;
  await inserirEvento({ cliente_id: clienteId, tipo: 'robo', detalhe: pausar ? 'Você assumiu a conversa (robô pausado)' : 'Conversa devolvida ao robô' });
  return { ok: true };
}

export async function listarAvisos() { await espera(60); return clone(avisos).sort((a, b) => b.criado_em.localeCompare(a.criado_em)); }
export async function marcarAvisoLido(id) { const a = avisos.find((x) => x.id === id); if (a) a.lido = true; }

/** Demonstração: conversas fictícias, em 2 páginas. */
export async function lerConversas(cursor) {
  await espera(400);
  const c = (telefone, nome, dias, ...t) => ({ telefone, nome, ultima: ha(dias * DIA), mensagens: t.map((texto, i) => ({ texto, em: ha(dias * DIA + (t.length - i) * MIN) })) });
  if (!cursor) return { estado: 'ok', proximo: 'p2', conversas: [
    c('+5511955550101', 'Vanessa Prates', 2, 'Oi, vi o anúncio do apartamento', 'Quero 2 quartos na Mooca, até 280 mil', 'Tenho FGTS'),
    c('+5511955550102', 'Seu Osvaldo', 9, 'Boa tarde, ainda tem o decorado aberto?', 'Procuro algo no Tatuapé'),
    c('+5511955550103', 'Mãe', 0, 'Filho, passa aqui no domingo'),
  ] };
  return { estado: 'ok', proximo: null, conversas: [
    c('+5511955550104', 'Regina', 40, 'Vi a planta, mas desisti', 'Não quero mais receber mensagens'),
    c('+5511955550105', '', 15, 'Aceita financiamento pela Caixa? Ganho 4.500 registrado'),
  ] };
}
export async function enviadasServidor() { return []; }
export async function precisaSenha() { return false; }
export async function souAdmin() { return false; }
export async function listarConvites() { return []; }
export async function convidar() { await espera(); }
export async function pedidosAutorizacao() { return clone(eventos.filter((e) => e.tipo === 'whatsapp' && /^Pedido de autorização/.test(e.detalhe || ''))); }
