import { describe, it, expect } from 'vitest';
import { faixaDaRenda, enquadrar } from '../src/lib/mcmv.js';

describe('MCMV: faixa pela renda (Portaria 333/2026)', () => {
  it('limites de cada faixa', () => {
    expect(faixaDaRenda(3200).id).toBe(1);
    expect(faixaDaRenda(3200.01).id).toBe(2);
    expect(faixaDaRenda(5000).id).toBe(2);
    expect(faixaDaRenda(5000.01).id).toBe(3);
    expect(faixaDaRenda(9600).id).toBe(3);
    expect(faixaDaRenda(9600.01).id).toBe(4);
    expect(faixaDaRenda(13000).id).toBe(4);
    expect(faixaDaRenda(13000.01)).toBeNull();
  });
  it('renda inválida', () => {
    for (const r of [0, -1, NaN, null, undefined, 'abc']) expect(faixaDaRenda(r)).toBeNull();
    expect(enquadrar({ renda: 0 }).ok).toBe(false);
  });
});

describe('MCMV: teto do imóvel', () => {
  it('faixa 3 e 4 têm teto fixo', () => {
    expect(enquadrar({ renda: 7000, valorImovel: 400000 }).imovel).toBe('dentro');
    expect(enquadrar({ renda: 7000, valorImovel: 400001 }).imovel).toBe('acima');
    expect(enquadrar({ renda: 12000, valorImovel: 600000 }).imovel).toBe('dentro');
    expect(enquadrar({ renda: 12000, valorImovel: 650000 }).imovel).toBe('acima');
  });
  it('faixas 1 e 2 não decidem por município: pede para confirmar', () => {
    const r = enquadrar({ renda: 4000, valorImovel: 260000 });
    expect(r.imovel).toBe('confirmar');
    expect(r.teto).toBeNull();
    expect(enquadrar({ renda: 4000, valorImovel: 200000 }).imovel).toBe('dentro');
    expect(enquadrar({ renda: 4000, valorImovel: 300000 }).imovel).toBe('acima');
  });
  it('sem valor do imóvel', () => {
    expect(enquadrar({ renda: 7000 }).imovel).toBe('sem_valor');
  });
  it('renda acima de 13 mil fica fora do programa', () => {
    const r = enquadrar({ renda: 15000, valorImovel: 300000 });
    expect(r.foraDoPrograma).toBe(true);
    expect(r.faixa).toBeNull();
  });
  it('sempre avisa que a análise é da Caixa e nunca promete aprovação', () => {
    const r = enquadrar({ renda: 7000, valorImovel: 300000 });
    expect(r.avisos.join(' ')).toMatch(/análise de crédito da Caixa/);
    expect(r.avisos.join(' ')).not.toMatch(/aprovad/i);
  });
});
