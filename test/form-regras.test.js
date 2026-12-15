// Regras puras do form-corretor (supabase/functions/form-corretor/regras.ts).
import { describe, it, expect } from 'vitest';
import { regraPreco, primeiroValor, validarForm, limpar, TOKEN_RE } from '../supabase/functions/form-corretor/regras.ts';

describe('regraPreco', () => {
  it('mapeia as três opções do formulário', () => {
    expect(regraPreco('Só o “a partir de”')).toBe('a_partir');
    expect(regraPreco('Pode mandar a tabela completa')).toBe('tabela');
    expect(regraPreco('Não, só eu falo de preço')).toBe('nao');
  });
  it('na dúvida, não informa preço', () => {
    expect(regraPreco('')).toBe('nao');
    expect(regraPreco(undefined)).toBe('nao');
    expect(regraPreco('qualquer coisa')).toBe('nao');
  });
});

describe('primeiroValor', () => {
  it('lê "a partir de 199.000"', () => expect(primeiroValor('a partir de R$ 199.000, entrada R$500')).toBe(199000));
  it('ignora valores pequenos', () => expect(primeiroValor('entrada a partir de R$500')).toBeNull());
  it('sem número, null', () => expect(primeiroValor('consulte')).toBeNull());
});

describe('validarForm', () => {
  it('monta lançamentos e config', () => {
    const r = validarForm({
      nome: ' Paiva ', creci: '153902', preco: 'Não, só eu falo de preço', pasta: 'https://exemplo.com/p',
      emps: [{ emp: 'Vivaz X', valor: 'a partir de 199.000', dif: 'lazer', decorado: 'Rua A, 8h-20h' }, { emp: '' }],
    });
    expect(r.ok).toBe(true);
    expect(r.dados.lancamentos).toHaveLength(1);
    expect(r.dados.lancamentos[0].preco_a_partir).toBe(199000);
    expect(r.dados.lancamentos[0].detalhes).toContain('Decorado/stand: Rua A');
    expect(r.dados.config.preco_regra).toBe('nao');
    expect(r.dados.corretor.nome).toBe('Paiva');
  });
  it('rejeita pasta que não é link', () => expect(validarForm({ pasta: 'javascript:alert(1)' }).ok).toBe(false));
  it('rejeita corpo inválido', () => expect(validarForm([]).ok).toBe(false));
  it('limita a 15 lançamentos', () => {
    const emps = Array.from({ length: 40 }, (_, i) => ({ emp: 'E' + i }));
    expect(validarForm({ emps }).dados.lancamentos).toHaveLength(15);
  });
});

describe('limpar / token', () => {
  it('remove controles e corta', () => expect(limpar('a\u0000b', 5)).toBe('ab'));
  it('token tem 64 hex', () => {
    expect(TOKEN_RE.test('a'.repeat(64))).toBe(true);
    expect(TOKEN_RE.test('a'.repeat(63))).toBe(false);
  });
});
