import { describe, it, expect } from 'vitest';
import { combinar, regiaoCombina, quartosDaTipologia } from '../src/lib/match.js';

const lanc = { nome: 'Vista Ibirapuera', bairro: 'Moema', preco_a_partir: 690000, tipologias: '2 e 3 dorms' };
const c = (o) => ({ id: o.nome, telefone: '11987654321', etapa: 'frio', autorizou: true, ...o });

describe('match', () => {
  it('região por bairro, zona e acento', () => {
    expect(regiaoCombina('moema', 'Moema')).toBe(true);
    expect(regiaoCombina('Zona Sul', 'Moema')).toBe(true);
    expect(regiaoCombina('ZS', 'Vila Mariana')).toBe(true);
    expect(regiaoCombina('Tatuapé', 'Tatuape')).toBe(true);
    expect(regiaoCombina('Pinheiros', 'Moema')).toBe(false);
    expect(regiaoCombina('', 'Moema')).toBeNull();
  });
  it('tipologia', () => {
    expect(quartosDaTipologia('2 e 3 dorms')).toEqual([2, 3]);
    expect(quartosDaTipologia('Studio e 1 dorm')).toEqual([1]);
  });
  it('filtra por valor, região, quartos e etapa; autorizados primeiro', () => {
    const lista = [
      c({ nome: 'Ana', regiao: 'Moema', faixa_valor: 'até 700 mil', autorizou: false }),
      c({ nome: 'Bia', regiao: 'Zona Sul', faixa_valor: 'até 450 mil' }),   // valor baixo
      c({ nome: 'Caio', regiao: 'Pinheiros', faixa_valor: '1 mi' }),        // região
      c({ nome: 'Duda', regiao: 'Vila Mariana', faixa_valor: '800 mil', quartos: 2 }),
      c({ nome: 'Edu', regiao: 'Moema', etapa: 'nao_contatar' }),
      c({ nome: 'Fê', regiao: 'Moema', etapa: 'vendido' }),
      c({ nome: 'Gil', regiao: 'Moema', quartos: 4 }),                       // quartos
      c({ nome: 'Hugo', regiao: 'Moema', faixa_valor: '650 mil' }),          // 690 ≤ 650*1.1
    ];
    const r = combinar(lanc, lista).map((x) => x.cliente.nome);
    expect(r).toEqual(['Duda', 'Hugo', 'Ana']);
  });
});
