import { describe, it, expect, beforeEach, vi } from 'vitest';
import { lerLead, pediuParar } from '../src/lib/captura.js';
import { linhasParaClientes } from '../src/lib/planilha.js';
import { prometeCredito, mensagemPara, temAvisoDeSaida, MODELOS } from '../src/lib/mensagens.js';
import { aReceber } from '../src/lib/negocio.js';
import { montarLista } from '../src/lib/conversas.js';
import { pedidosValidos } from '../src/lib/plano.js';
import { linkCalendario } from '../src/screens/agenda.js';
import { aceiteClaro } from '../supabase/functions/kapso-webhook/regras.ts';

describe('pedido de parada', () => {
  it.each(['PARAR', 'sair', 'não quero mais', 'me remove da lista', 'tira meu número', 'não quero receber mais'])('reconhece: %s', (t) => expect(pediuParar(t)).toBe(true));
  it.each(['não quero receber visita hoje', 'Quero sair do aluguel', 'pode mandar', 'para mim está ótimo'])('não confunde: %s', (t) => expect(pediuParar(t)).toBe(false));
  it('quem já está no app e pediu para parar aparece para o corretor', () => {
    const r = montarLista([{ telefone: '5511988887777', mensagens: [{ texto: 'não quero receber mais', em: '1' }] }], [{ id: 'a', nome: 'Ana', telefone: '5511988887777', etapa: 'novo' }], {});
    expect(r.pararam.map((c) => c.id)).toEqual(['a']);
  });
});
describe('aceite do robô', () => {
  it.each(['oi', 'quanto custa?', 'talvez depois', 'me esquece', 'pode ser depois', 'sim?'])('não autoriza: %s', (t) => expect(aceiteClaro(t)).toBe(false));
  it.each(['sim', 'Aceito', 'pode mandar', '👍', 'autorizo sim'])('autoriza: %s', (t) => expect(aceiteClaro(t)).toBe(true));
});
describe('colar conversa', () => {
  const conv = '[24/12, 10:15] Maria Silva: queria o apto na Mooca\n[24/12, 10:16] José Souza: Oi Maria\n[24/12, 10:17] Maria Silva: 2 quartos até 400 mil';
  it('pergunta quem é o cliente e lê de novo', () => {
    expect(lerLead(conv, { corretor: { nome: 'Teste' } }).nomes).toEqual(['Maria Silva', 'José Souza']);
    expect(lerLead(conv, { corretor: { nome: 'Teste' }, cliente: 'Maria Silva' }).campos).toMatchObject({ nome: 'Maria Silva', regiao: 'Mooca', quartos: 2 });
  });
  it('nome e número na mesma linha', () => {
    expect(lerLead('Maria 11 97777-6666').campos).toMatchObject({ nome: 'Maria' });
    expect(linhasParaClientes([['José 11 98888-1111'], ['Ana Paula 11 98888-2222']]).clientes.map((c) => c.nome)).toEqual(['José', 'Ana Paula']);
  });
});
describe('mensagens', () => {
  it('promessa de crédito nos dois sentidos', () => {
    for (const t of ['Aprovo seu crédito', 'Garanto a aprovação', 'Você foi aprovada', 'Pré-aprovado!']) expect(prometeCredito(t)).toBe(true);
    expect(prometeCredito('O crédito não é garantido')).toBe(false);
  });
  it('pedido e reativação dizem como parar', () => { for (const t of [MODELOS.autorizacao, MODELOS.reativacao, MODELOS.imovelNovo]) expect(temAvisoDeSaida(t)).toBe(true); });
  it('bairro com a preposição certa', () => expect(mensagemPara({ nome: 'Ana', regiao: 'Mooca', autorizou: true }, 'reativacao', { corretor: { nome: 'Rui' } })).toContain('na Mooca'));
});
describe('comissão a receber', () => {
  const v = (id, negocio, etapa = 'vendido') => ({ id, nome: id, etapa, negocio: { valor: 400000, comissao_pct: 4, ...negocio } });
  it('só vendas não recebidas, atrasadas primeiro', () => {
    const r = aReceber([v('b', {}), v('a', { receber_em: '2026-12-01' }), v('c', { recebido_em: '2026-12-02' }), v('d', {}, 'proposta')], [], new Date('2026-12-25T12:00:00-03:00'));
    expect(r.itens.map((i) => i.c.id)).toEqual(['a', 'b']); expect(r).toMatchObject({ total: 32000, atrasadas: 1 });
  });
});
it('calendário não leva nome nem telefone', () => {
  const u = linkCalendario({ quando: '2026-12-29T12:30:00Z', local: 'Stand', cliente_id: 'x', observacao: 'Juliana' }, { nome: 'Vivaz' });
  expect(u).toContain('dates=20261229T123000Z%2F20261229T133000Z'); expect(u).not.toContain('Juliana');
});
it('pedido desfeito não trava em outro aparelho', () => {
  expect(pedidosValidos([{ id: 'a', ultimo_contato: null }], [{ cliente_id: 'a', criado_em: '2026-12-24T10:00:00Z' }])).toEqual([]);
});

describe('api (modo demonstração)', () => {
  let api;
  beforeEach(async () => { vi.resetModules(); vi.stubGlobal('location', { search: '?demo' }); vi.stubGlobal('sessionStorage', { getItem: () => '1', setItem() {}, removeItem() {} }); api = await import('../src/data/api.js'); });
  const algum = async (f) => (await api.listarClientes()).find(f);
  it('tela velha não reabre quem pediu para parar', async () => {
    const c = await algum((x) => x.etapa === 'qualificado'); await api.naoContatar(c.id);
    await expect(api.mudarEtapa(c.id, 'visita')).rejects.toThrow(/pediu para não receber/);
    await expect(api.salvarCliente({ id: c.id, etapa: 'novo', nome: 'X' })).rejects.toThrow(/pediu para não receber/);
    expect((await api.mudarEtapa(c.id, 'frio', 'Frio', { reabrir: true })).etapa).toBe('frio');
  });
  it('data combinada não é apagada pela sequência', async () => {
    const c = await algum((x) => x.etapa === 'qualificado' && x.autorizou);
    const n = await api.anotar(c.id, { texto: 'viajando', ligou: true, dia: '2099-01-10' });
    expect(n.proximo_followup).toBe('2099-01-10T12:00:00.000Z');
    await api.registrarContato(c.id, { tipo: 'followup' });
    expect((await api.obterCliente(c.id)).proximo_followup).toBe('2099-01-10T12:00:00.000Z');
    expect((await api.listarEventos(c.id)).some((e) => e.detalhe === 'Ligação: atendeu. viajando. Falar de novo em 10/01/2099')).toBe(true);
  });
  it('não atendeu não conta como contato', async () => {
    const c = await algum((x) => x.etapa === 'qualificado');
    expect((await api.anotar(c.id, { ligou: true, atendeu: false })).ultimo_contato).toBe(c.ultimo_contato);
  });
  it('venda desfeita perde a data', async () => {
    const c = await algum((x) => x.etapa === 'proposta');
    await api.mudarEtapa(c.id, 'vendido'); expect((await api.obterCliente(c.id)).negocio.vendido_em).toBeTruthy();
    await api.mudarEtapa(c.id, 'proposta'); expect((await api.obterCliente(c.id)).negocio.vendido_em).toBeUndefined();
  });
  it('pedido feito sem internet vale com a hora do toque', async () => {
    const c = await algum((x) => !x.autorizou && x.etapa !== 'nao_contatar');
    const em = new Date(Date.now() - 20 * 60e3).toISOString();
    await api.registrarContato(c.id, { tipo: 'autorizacao', em });
    expect(pedidosValidos(await api.listarClientes(), await api.pedidosAutorizacao()).some((p) => p.cliente_id === c.id && p.criado_em === em)).toBe(true);
  });
  it('"Desfazer" antigo não tira da lista quem já disse sim', async () => {
    const c = await algum((x) => !x.autorizou && x.etapa !== 'nao_contatar');
    const antes = await api.registrarContato(c.id, { tipo: 'autorizacao' });
    await api.registrarAutorizacao(c.id, {}); await api.desfazerContato(c.id, antes);
    expect((await api.obterCliente(c.id)).proximo_followup).toBeTruthy();
  });
  it('agendar de novo a mesma visita não duplica', async () => {
    const c = await algum((x) => x.etapa === 'novo'); const v = { cliente_id: c.id, quando: '2099-01-10T13:00:00.000Z' };
    const a = await api.salvarVisita(v); const b = await api.salvarVisita(v);
    expect(b.id).toBe(a.id);
  });
  it('contato que já tinha gravado não conta em dobro no reenvio', async () => {
    const c = await algum((x) => x.etapa === 'qualificado' && x.autorizou);
    await api.registrarContato(c.id, {}); const t = (await api.obterCliente(c.id)).tentativas;
    await api.registrarContato(c.id, { em: new Date().toISOString() });
    expect((await api.obterCliente(c.id)).tentativas).toBe(t);
  });
});
