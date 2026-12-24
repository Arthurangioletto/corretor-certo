import { describe, it, expect } from 'vitest';
import { aguardandoResposta, esperaLead, leadsNovos, tempoPrimeiraResposta, fmtMinutos } from '../src/lib/leads.js';

const agora = new Date('2026-12-24T15:00:00-03:00');
const minAtras = (m) => new Date(agora.getTime() - m * 60000).toISOString();
const lead = (o = {}) => ({ id: 'a', nome: 'Ana', etapa: 'novo', criado_em: minAtras(3), tentativas: 0, ultimo_contato: null, ...o });

describe('lead novo', () => {
  it('só espera resposta quem ninguém tocou ainda', () => {
    expect(aguardandoResposta(lead())).toBe(true);
    expect(aguardandoResposta(lead({ ultimo_contato: minAtras(1) }))).toBe(false);
    expect(aguardandoResposta(lead({ etapa: 'nao_contatar' }))).toBe(false);
    expect(aguardandoResposta(lead({ etapa: 'qualificado', resumo_robo: 'x' }))).toBe(true);
    expect(aguardandoResposta(lead({ etapa: 'qualificado' }))).toBe(false);
  });
  it('urgente a partir de 5 minutos', () => {
    expect(esperaLead(lead({ criado_em: minAtras(3) }), agora)).toMatchObject({ min: 3, urgente: false, texto: 'espera há 3 min' });
    expect(esperaLead(lead({ criado_em: minAtras(12) }), agora).urgente).toBe(true);
    expect(esperaLead(lead({ criado_em: minAtras(150) }), agora).texto).toBe('espera há 2 h');
    expect(esperaLead(lead({ ultimo_contato: minAtras(1) }), agora)).toBeNull();
  });
  it('leads novos desde a última olhada', () => {
    const l = [lead({ id: '1', criado_em: minAtras(2) }), lead({ id: '2', criado_em: minAtras(30) }), lead({ id: '3', criado_em: minAtras(1), ultimo_contato: minAtras(0) })];
    expect(leadsNovos(l, minAtras(10)).map((c) => c.id)).toEqual(['1']);
    expect(leadsNovos(l, 'lixo')).toEqual([]);
  });
  it('tempo de primeira resposta: mediana, e só com amostra mínima', () => {
    const c = (m) => lead({ tentativas: 1, criado_em: minAtras(1000), ultimo_contato: new Date(agora.getTime() - 1000 * 60000 + m * 60000).toISOString() });
    expect(tempoPrimeiraResposta([c(5), c(10)], { agora })).toBeNull();
    expect(tempoPrimeiraResposta([c(5), c(10), c(60)], { agora })).toEqual({ mediana: 10, amostra: 3 });
  });
  it('formata minutos', () => {
    expect(fmtMinutos(0)).toMatch(/menos/);
    expect(fmtMinutos(45)).toBe('45 min');
    expect(fmtMinutos(180)).toBe('3 h');
  });
});

import { ehLeadAutomatico, maiorCriadoEm } from '../src/lib/leads.js';
describe('lead automático e marca do servidor', () => {
  it('só robô/formulário/anúncio/site geram alerta; cadastro manual não', () => {
    expect(ehLeadAutomatico({ origem: 'Robô WhatsApp' })).toBe(true);
    expect(ehLeadAutomatico({ origem: 'Formulário do site' })).toBe(true);
    expect(ehLeadAutomatico({ origem: 'WhatsApp' })).toBe(false);
    expect(ehLeadAutomatico({ origem: 'Planilha' })).toBe(false);
    expect(ehLeadAutomatico({ origem: 'Indicação' })).toBe(false);
    expect(ehLeadAutomatico({})).toBe(false);
  });
  it('maior criado_em ignora data inválida', () => {
    expect(maiorCriadoEm([{ criado_em: '2026-12-01T10:00:00Z' }, { criado_em: 'lixo' }, { criado_em: '2026-12-02T10:00:00Z' }])).toBe('2026-12-02T10:00:00.000Z');
    expect(maiorCriadoEm([])).toBeNull();
  });
});
