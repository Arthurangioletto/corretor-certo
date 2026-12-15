import { describe, it, expect } from 'vitest';
import { mensagemPara, fill, filtrarFila, podeContatar, linkPara } from '../src/lib/mensagens.js';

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
    expect(url).toBe('https://wa.me/5511987654321?text=' + encodeURIComponent('Oi & tchau #1 ?'));
  });
  it('não contatar nunca gera link, nem com texto editado', () => {
    expect(linkPara({ ...base, autorizou: true, etapa: 'nao_contatar' }, 'reativacao', {}, 'oi')).toBeNull();
  });
});
