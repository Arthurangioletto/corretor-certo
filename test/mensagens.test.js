import { describe, it, expect } from 'vitest';
import { AVISO_SAIDA, temAvisoDeSaida, mensagemPara, fill, filtrarFila, podeContatar, linkPara, mensagemLote, resumoLote } from '../src/lib/mensagens.js';

const corretor = { nome: 'Arthur Lima', creci: '123456-F' };
const lanc = { nome: 'Vista Ibirapuera', bairro: 'Moema', preco_a_partir: 690000 };
const base = { nome: 'mariana souza', telefone: '11987654321', regiao: 'Moema', etapa: 'frio' };

describe('mensagens', () => {
  it('fill some com chaves vazias sem espaço sobrando', () => {
    expect(fill('Oi, {nome}{x}. Tudo {y} bem?', { nome: 'Ana' })).toBe('Oi, Ana. Tudo bem?');
  });
  it('não autorizado recebe só pedido de autorização, sem oferta', () => {
    const c = { ...base, autorizou: false };
    for (const tipo of ['reativacao', 'imovel', 'followup', 'lembrete']) {
      const m = mensagemPara(c, tipo, { corretor, lancamento: lanc });
      expect(m).toMatch(/Posso te mandar/);
      expect(m).not.toMatch(/Vista Ibirapuera|R\$|690|tabela|lançamento/i);
      expect(m).toMatch(/Mariana/);
    }
  });
  it('autorizado recebe a oferta do imóvel novo', () => {
    const m = mensagemPara({ ...base, autorizou: true }, 'imovel', { corretor, lancamento: lanc });
    expect(m).toContain('Vista Ibirapuera');
    expect(m).toContain('R$ 690 mil');
    expect(m).toMatch(/não receber mais/);
  });
  it('nao_contatar nunca recebe nada e sai das filas', () => {
    const c = { ...base, autorizou: true, etapa: 'nao_contatar' };
    expect(mensagemPara(c, 'reativacao', { corretor })).toBeNull();
    expect(podeContatar(c)).toBe(false);
    expect(linkPara(c, 'reativacao', { corretor })).toBeNull();
    expect(filtrarFila([c, { ...base, autorizou: true }])).toHaveLength(1);
  });
  it('follow-up muda conforme o toque', () => {
    const a = mensagemPara({ ...base, autorizou: true, tentativas: 0 }, 'followup', { corretor });
    const b = mensagemPara({ ...base, autorizou: true, tentativas: 3 }, 'followup', { corretor });
    expect(a).not.toBe(b);
  });
  it('lembrete de visita traz hora e empreendimento', () => {
    const m = mensagemPara({ ...base, autorizou: true }, 'lembrete', { corretor, lancamento: lanc, visita: { quando: '2026-12-15T13:30:00Z', local: 'Av. Ibirapuera, 100' } });
    expect(m).toContain('10:30');
    expect(m).toContain('Vista Ibirapuera');
  });
  it('link do WhatsApp usa o telefone do cliente', () => {
    expect(linkPara({ ...base, autorizou: true }, 'reativacao', { corretor })).toMatch(/^https:\/\/wa\.me\/5511987654321\?text=/);
  });
});

import { emLugar } from '../src/lib/mensagens.js';
describe('preposição de lugar', () => {
  it('na zona, na vila, no tatuapé, em moema', () => {
    expect(emLugar('Zona Sul')).toBe('na Zona Sul');
    expect(emLugar('Vila Mariana')).toBe('na Vila Mariana');
    expect(emLugar('Tatuapé')).toBe('no Tatuapé');
    expect(emLugar('Moema')).toBe('em Moema');
  });
});

describe('linkPara com texto editado (revisão)', () => {
  it('sem autorização ignora o texto editado e manda só o pedido de permissão', () => {
    const c = { ...base, autorizou: false };
    const url = linkPara(c, 'reativacao', { corretor }, 'Promoção imperdível! Compre já');
    const txt = decodeURIComponent(url.split('?text=')[1]);
    expect(txt).not.toMatch(/Promoção/);
    expect(txt).toBe(mensagemPara(c, 'autorizacao', { corretor }));
  });
  it('com autorização usa o texto editado, codificado na URL', () => {
    const url = linkPara({ ...base, autorizou: true }, 'reativacao', { corretor }, 'Oi & tchau #1 ?');
    expect(url).toBe('https://wa.me/5511987654321?text=' + encodeURIComponent(`Oi & tchau #1?\n\n${AVISO_SAIDA}`));
  });
  it('não contatar nunca gera link, nem com texto editado', () => {
    expect(linkPara({ ...base, autorizou: true, etapa: 'nao_contatar' }, 'reativacao', {}, 'oi')).toBeNull();
  });
});

describe('mensagem em lote', () => {
  const corretor = { nome: 'Paiva Cavalcante', creci: '153902' };
  const base = (o = {}) => ({ id: 'c', nome: 'Maria Souza', telefone: '11999990000', etapa: 'frio', autorizou: true, observacoes: 'Interesse: VIVAZ MOOCA · Importado em 16/12', ...o });

  it('autorizado recebe o texto do corretor, com nome, corretor e interesse', () => {
    const m = mensagemLote(base(), 'Oi, {nome}! Aqui é {corretor}. Novidade{interesse}.', { corretor });
    expect(m).toBe(`Oi, Maria! Aqui é Paiva. Novidade no Vivaz Mooca.\n\n${AVISO_SAIDA}`);
  });
  it('sem interesse anotado, a variável some sem deixar espaço', () => {
    expect(mensagemLote(base({ observacoes: null }), 'Novidade{interesse}.', { corretor })).toBe(`Novidade.\n\n${AVISO_SAIDA}`);
  });
  it('quem não autorizou recebe SÓ o pedido de autorização, nunca o texto escrito', () => {
    const m = mensagemLote(base({ autorizou: false }), 'Compre agora o apartamento!', { corretor });
    expect(m).not.toMatch(/Compre agora/);
    expect(m).toMatch(/Posso te mandar/);
  });
  it('não contatar nunca recebe nada', () => {
    expect(mensagemLote(base({ etapa: 'nao_contatar' }), 'Oi', { corretor })).toBeNull();
  });
  it('texto vazio não gera mensagem para autorizado', () => {
    expect(mensagemLote(base(), '   ', { corretor })).toBeNull();
  });
  it('resumo separa quem recebe a oferta de quem recebe o pedido', () => {
    const l = [base({ id: 'a' }), base({ id: 'b', autorizou: false }), base({ id: 'c', etapa: 'nao_contatar' }), base({ id: 'd', telefone: '' })];
    expect(resumoLote(l, new Set(['a', 'b', 'c', 'd']))).toEqual({ oferta: 1, pedido: 1, total: 2 });
  });
});

describe('nome vazio ou sem letras', () => {
  it('telefone ou e-mail no lugar do nome vira saudação neutra', () => {
    const c = { id: 'x', nome: '(11) 98765-4321', telefone: '11987654321', etapa: 'frio', autorizou: true };
    expect(mensagemLote(c, 'Oi, {nome}!', { corretor })).toBe(`Oi, tudo bem!\n\n${AVISO_SAIDA}`);
    expect(mensagemLote({ ...c, nome: 'Marta@hotmail.com' }, 'Oi, {nome}!', { corretor })).toBe(`Oi, tudo bem!\n\n${AVISO_SAIDA}`);
  });
});

describe('quebras de linha no lote', () => {
  it('mantém parágrafos escritos pelo corretor', () => {
    const c = { id: 'x', nome: 'Ana Lima', telefone: '11987654321', etapa: 'frio', autorizou: true };
    expect(mensagemLote(c, 'Oi {nome}!\n\nNovidade.', { corretor })).toBe(`Oi Ana!\n\nNovidade.\n\n${AVISO_SAIDA}`);
  });
});

import { mensagemFicha } from '../src/lib/mensagens.js';
describe('ficha do lançamento', () => {
  const agora = new Date('2026-12-24T12:00:00-03:00');
  const cli = { id: 'x', nome: 'Maria Souza', etapa: 'qualificado', autorizou: true, telefone: '11987654321' };
  const lanc = { nome: 'Vivaz Mooca', bairro: 'Mooca', preco_a_partir: 320000, entrega: 'Jun/2028', tipologias: '1 e 2 dorms', link_tabela: 'https://x/tabela', link_book: 'https://x/book', tabela_validade: '2026-12-31' };
  it('inclui plantas, entrega, preço, tabela e book quando a tabela está válida', () => {
    const m = mensagemFicha(cli, lanc, { corretor, agora });
    expect(m).toMatch(/Oi, Maria!/);
    expect(m).toMatch(/Vivaz Mooca, em Mooca/);
    expect(m).toMatch(/A partir de R\$\s?320\.000/);
    expect(m).toMatch(/Tabela: https:\/\/x\/tabela/);
    expect(m).toMatch(/Book: https:\/\/x\/book/);
  });
  it('tabela vencida: sem preço e sem link da tabela', () => {
    const m = mensagemFicha(cli, { ...lanc, tabela_validade: '2026-12-20' }, { corretor, agora });
    expect(m).not.toMatch(/R\$/);
    expect(m).not.toMatch(/Tabela:/);
    expect(m).toMatch(/Book:/);
  });
  it('quem não autorizou recebe só o pedido de permissão; não contatar não recebe nada', () => {
    const m = mensagemFicha({ ...cli, autorizou: false }, lanc, { corretor, agora });
    expect(m).not.toMatch(/Tabela|Book|R\$/);
    expect(m).toMatch(/Posso te mandar/);
    expect(mensagemFicha({ ...cli, etapa: 'nao_contatar' }, lanc, { corretor, agora })).toBeNull();
  });
  it('não inventa campo ausente', () => {
    const m = mensagemFicha(cli, { nome: 'X', bairro: '' }, { corretor, agora });
    expect(m).not.toMatch(/undefined|null|Entrega|Plantas|A partir/);
  });
});

describe('proteção do número: aviso para parar de receber', () => {
  const c = { id: 'x', nome: 'Ana Lima', telefone: '11987654321', etapa: 'frio', autorizou: true };
  it('acrescenta o aviso quando o texto não tem', () => {
    expect(mensagemLote(c, 'Novidade no Mooca.', { corretor })).toContain(AVISO_SAIDA);
  });
  it('não repete quando o corretor já escreveu um aviso', () => {
    const m = mensagemLote(c, 'Novidade! Se não quiser mais receber, me avise.', { corretor });
    expect(m.match(/receber/g).length).toBe(1);
  });
  it('"me avise" solto (convite para visita) não conta como aviso de saída', () => {
    expect(temAvisoDeSaida('Me avise se quiser visitar o decorado.')).toBe(false);
    expect(temAvisoDeSaida('Se preferir não receber, é só responder.')).toBe(true);
    expect(temAvisoDeSaida(AVISO_SAIDA)).toBe(true);
  });
  it('quem não autorizou e quem pediu para parar continuam sem receber oferta', () => {
    expect(mensagemLote({ ...c, etapa: 'nao_contatar' }, 'Oi', { corretor })).toBeNull();
    expect(mensagemLote({ ...c, autorizou: false }, 'Compre!', { corretor })).not.toMatch(/Compre/);
  });
});

it('"se não quiser perder a condição" não é aviso de saída', () => { expect(temAvisoDeSaida('Se não quiser perder a condição, responda hoje.')).toBe(false); expect(temAvisoDeSaida('Se não quiser mais receber, me avise.')).toBe(true); });

import { prometeCredito, linkPara as lp, mensagemPara as mp } from '../src/lib/mensagens.js';
describe('brechas fechadas pelo teste de proteção', () => {
  const c = { id: 'x', nome: 'Dr. Paulo Reis', telefone: '11987654321', etapa: 'frio', autorizou: true };
  it('promessa de crédito é detectada; análise não', () => { expect(prometeCredito('Seu crédito está aprovado e garantido pela Caixa')).toBe(true); expect(prometeCredito('Crédito sujeito à análise da Caixa')).toBe(false); });
  it('variáveis com espaço, maiúscula ou acento', () => { expect(fill('Oi { Nome }, {região}{xyz}', { nome: 'Ana', regiao: 'Mooca' })).toBe('Oi Ana, Mooca'); });
  it('texto vazio não gera link; texto editado troca variáveis', () => { expect(lp(c, 'reativacao', {}, '  ')).toBeNull(); expect(decodeURIComponent(lp(c, 'reativacao', {}, 'Oi, {nome}!'))).toContain('Oi, Paulo!'); });
  it('proposta e falta têm texto próprio', () => { expect(mp({ ...c, etapa: 'proposta' }, 'followup')).toMatch(/proposta/); expect(mp(c, 'faltou')).toMatch(/outro dia/); });
});
