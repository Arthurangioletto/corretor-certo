import { describe, it, expect } from 'vitest';
import { parsePct, negocioDe, comissaoDe, resumoMes, ymDe } from '../src/lib/negocio.js';

const agora = new Date('2026-12-24T12:00:00-03:00');
const base = { id: 'a', nome: 'Ana', etapa: 'proposta', lancamento_id: 'l1' };
const lancs = [{ id: 'l1', comissao: '4% sobre o VGV' }];

describe('negócio e comissão', () => {
  it('lê o percentual do texto livre do lançamento', () => {
    expect(parsePct('4% sobre o VGV')).toBe(4);
    expect(parsePct('3,5%')).toBe(3.5);
    expect(parsePct('combinar')).toBeNull();
    expect(parsePct('90%')).toBeNull();
  });
  it('dado ruim do banco não quebra', () => {
    expect(negocioDe({ negocio: 'x' })).toEqual({ fin: '', valor: null, comissao_pct: null, split_pct: 0, previsao: '' });
    expect(negocioDe({ negocio: { fin: 'zzz', valor: -5, previsao: '2026-13' } }).previsao).toBe('');
  });
  it('comissão = valor × % × (1 − split)', () => {
    const c = { ...base, negocio: { valor: 400000, split_pct: 50 } };
    expect(comissaoDe(c, lancs[0])).toBe(8000);
    expect(comissaoDe({ ...base, negocio: { valor: 400000, comissao_pct: 5 } }, lancs[0])).toBe(20000);
    expect(comissaoDe({ ...base, negocio: {} }, lancs[0])).toBeNull();
    expect(comissaoDe({ ...base, negocio: { valor: 400000 } }, { comissao: 'a combinar' })).toBeNull();
  });
  it('mês: fechado, previsto ponderado e bruto', () => {
    const mk = (id, fin, extra = {}) => ({ ...base, id, negocio: { valor: 500000, fin, previsao: '2026-12' }, ...extra });
    const r = resumoMes([
      mk('1', 'em_analise'),            // 20000 × 0,7 = 14000
      mk('2', 'documentacao'),          // 20000 × 0,5 = 10000
      mk('3', 'repasse', { etapa: 'vendido' }), // fechado 20000
      mk('4', 'aprovado', { negocio: { valor: 500000, fin: 'aprovado', previsao: '2027-01' } }), // outro mês
      mk('5', 'aprovado', { etapa: 'nao_contatar' }),
    ], lancs, '2026-12', agora);
    expect(r.fechado).toBe(20000);
    expect(r.previsto).toBe(24000);
    expect(r.bruto).toBe(40000);
    expect(r.itens.map((i) => i.c.id)).toEqual(['3', '1', '2']);
  });
  it('sem previsão, só entra no mês atual se estiver em assinatura ou repasse', () => {
    const c1 = { ...base, id: 'x', negocio: { valor: 500000, fin: 'assinatura' } };
    const c2 = { ...base, id: 'y', negocio: { valor: 500000, fin: 'pre_analise' } };
    expect(resumoMes([c1, c2], lancs, ymDe(agora), agora).itens.map((i) => i.c.id)).toEqual(['x']);
  });
});

import { lerReais } from '../src/lib/negocio.js';
describe('valor digitado', () => {
  it('entende formatos comuns', () => {
    expect(lerReais('450 mil')).toBe(450000);
    expect(lerReais('450.000')).toBe(450000);
    expect(lerReais('R$ 450.000,00')).toBe(450000);
    expect(lerReais('5,5 mil')).toBe(5500);
    expect(lerReais('1,2 mi')).toBe(1200000);
    expect(lerReais('5000')).toBe(5000);
    expect(lerReais('abc')).toBeNull();
    expect(lerReais('0')).toBeNull();
  });
  it('valor de imóvel digitado em mil', () => {
    expect(lerReais('450', { baixoEmMil: true })).toBe(450000);
    expect(lerReais('450000', { baixoEmMil: true })).toBe(450000);
  });
});

describe('valor digitado: casos ambíguos e limites', () => {
  it('rejeita o que é ambíguo em vez de adivinhar', () => {
    expect(lerReais('1 200 000')).toBeNull();
    expect(lerReais('1e5')).toBeNull();
    expect(lerReais('99999999999999')).toBeNull();
  });
  it('450k e 3000 sem multiplicar sozinho', () => {
    expect(lerReais('450k', { baixoEmMil: true })).toBe(450000);
    expect(lerReais('3000', { baixoEmMil: true })).toBe(3000);
  });
});
describe('virada de mês e vendido sem previsão', () => {
  const lancs = [{ id: 'l1', comissao: '4%' }];
  const base = { id: 'a', nome: 'Ana', lancamento_id: 'l1', negocio: { valor: 500000, fin: 'repasse' } };
  it('vendido antigo sem previsão fica no mês em que foi marcado', () => {
    const c = { ...base, etapa: 'vendido', atualizado_em: '2026-10-10T12:00:00-03:00' };
    const agora = new Date('2026-12-24T12:00:00-03:00');
    expect(resumoMes([c], lancs, '2026-12', agora).itens).toHaveLength(0);
    expect(resumoMes([c], lancs, '2026-10', agora).fechado).toBe(20000);
  });
  it('31/12 23:30 em São Paulo ainda é dezembro (já é janeiro em UTC)', () => {
    expect(ymDe(new Date('2026-12-31T23:30:00-03:00'))).toBe('2026-12');
  });
  it('cliente frio não entra na previsão', () => {
    const c = { ...base, etapa: 'frio', negocio: { valor: 500000, fin: 'assinatura', previsao: '2026-12' } };
    expect(resumoMes([c], lancs, '2026-12').itens.length).toBe(0); // frio parou de andar: só volta a somar quando for retomado
  });
});

import * as N from '../src/lib/negocio.js';
import { phone as fone } from '../src/lib/util.js';
describe('achados do teste de contas', () => {
  it('percentual com 3 casas, sem símbolo e absurdo', () => { expect(N.parsePct('3,125%')).toBe(3.125); expect(N.parsePct('4')).toBe(4); expect(N.parsePct('105%')).toBeNull(); });
  it('valor ambíguo não é adivinhado', () => { expect(N.lerReais('1 milhão e meio')).toBeNull(); expect(N.lerReais('1.200', { baixoEmMil: true })).toBeNull(); expect(N.lerReais('450', { baixoEmMil: true })).toBe(450000); });
  it('previsão vencida segue no mês atual; frio não soma', () => {
    const c = { id: 'a', etapa: 'proposta', negocio: { valor: 100000, comissao_pct: 5, previsao: '2026-12' } };
    const j = new Date('2027-01-05T12:00:00-03:00');
    expect(N.resumoMes([c], [], '2027-01', j).itens[0].vencida).toBe(true);
    expect(N.resumoMes([{ ...c, etapa: 'frio' }], [], '2027-01', j).itens).toHaveLength(0);
  });
  it('venda fica no mês em que foi fechada', () => {
    const c = { id: 'a', etapa: 'vendido', atualizado_em: '2027-01-02T12:00:00Z', negocio: { valor: 100000, comissao_pct: 5, vendido_em: '2026-12-31T18:00:00Z' } };
    expect(N.resumoMes([c], [], '2026-12').fechado).toBe(5000); expect(N.resumoMes([c], [], '2027-01').fechado).toBe(0);
  });
  it('celular sem o 9 é a mesma pessoa; estrangeiro é recusado', () => { expect(fone('(11) 8765-0012')).toBe('5511987650012'); expect(fone('+351 912 345 678')).toBeNull(); expect(fone('(11) 3456-7890')).toBe('551134567890'); });
});
