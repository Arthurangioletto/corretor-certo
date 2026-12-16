import { describe, it, expect } from 'vitest';
import { parseTexto, mapearColunas, linhasParaClientes, nomeBonito } from '../src/lib/planilha.js';

describe('planilha', () => {
  it('CSV com ; e valores com vírgula', () => {
    const rows = parseTexto('Nome;Celular;Bairro;Faixa\nAna Souza;(11) 98765-4321;Moema;R$ 1,2 mi\n');
    expect(rows).toEqual([['Nome', 'Celular', 'Bairro', 'Faixa'], ['Ana Souza', '(11) 98765-4321', 'Moema', 'R$ 1,2 mi']]);
  });
  it('CSV com , e aspas', () => {
    const rows = parseTexto('nome,whatsapp,valor\n"Souza, Ana",11987654321,"600.000,00"');
    expect(rows[1]).toEqual(['Souza, Ana', '11987654321', '600.000,00']);
  });
  it('colado do Excel (tab) com BOM', () => {
    const rows = parseTexto('﻿Cliente\tTelefone\nBeto\t11 91234-5678');
    expect(rows[1][0]).toBe('Beto');
  });
  it('mapeia cabeçalhos variados', () => {
    const m = mapearColunas(['Nome completo', 'Último contato', 'WhatsApp', 'Região de interesse', 'Faixa de preço', 'Origem', 'Observação']);
    expect(m).toEqual({ nome: 0, telefone: 2, regiao: 3, faixa_valor: 4, origem: 5, observacoes: 6 });
  });
  it('deduplica por telefone e conta inválidos', () => {
    const rows = parseTexto([
      'Nome;Telefone;Bairro',
      'Ana;(11) 98765-4321;Moema',
      'Ana de novo;+55 11 98765-4321;Moema',
      'Sem fone;123;Tatuapé',
      'Caio;11 3456-7890;Pinheiros',
      'Já existe;11 91111-2222;Centro',
    ].join('\n'));
    const r = linhasParaClientes(rows, { existentes: [{ telefone: '5511911112222' }] });
    expect(r.clientes.map((c) => c.nome)).toEqual(['Ana', 'Caio']);
    expect(r.clientes[0].telefone).toBe('5511987654321');
    expect(r.duplicados).toBe(2);
    expect(r.invalidos).toBe(1);
  });
  it('sem cabeçalho acha o telefone', () => {
    const r = linhasParaClientes(parseTexto('Bia Lima,11987650000\nCadu,11987651111'));
    expect(r.clientes).toHaveLength(2);
    expect(r.clientes[0].nome).toBe('Bia Lima');
  });

  it('coluna de produto vira interesse e nome em caixa alta fica legivel', () => {
    const r = linhasParaClientes([
      ['NOME', '', 'TELEFONE', 'PRODUTO'],
      ['GIOVANA NUNES DA SILVA', '', '(11)96222-8770', 'VIVAZ OUTLET'],
      ['ANA BEATRIZ', '', '(11)97628-6945', 'CONHEÇA MAIS SOBRE A VIVAZ.'],
      ['LU ALVES', '', '(11)97852-7453', 'SEM EMPREENDIMENTO VIVAZ HOUSE SP'],
    ]);
    expect(r.clientes[0].nome).toBe('Giovana Nunes da Silva');
    expect(r.clientes[0].observacoes).toBe('Interesse: VIVAZ OUTLET');
    expect(r.clientes[1].observacoes).toBeNull();
    expect(r.clientes[2].observacoes).toBeNull();
    expect(nomeBonito('joão Pereira')).toBe('joão Pereira');
    expect(nomeBonito('?victor Oliveira')).toBe('victor Oliveira');
    const q = linhasParaClientes([['NOME', 'TELEFONE'], ['?', '(11)91298-4607']]);
    expect(q.clientes[0].nome).toBe('(11) 91298-4607');
  });
});
