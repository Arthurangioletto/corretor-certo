import { describe, it, expect } from 'vitest';
import { motivoHoje, precisaAtencao } from '../src/screens/hoje.js';

const agora = new Date('2026-12-24T15:00:00-03:00');
const dia = (n) => new Date(agora.getTime() - n * 864e5).toISOString();
const base = { id: 'a', nome: 'Ana', etapa: 'qualificado', autorizou: true, telefone: '11987654321', tentativas: 1 };

describe('motivo do Hoje', () => {
  it('robô que já conversou vem primeiro', () => {
    expect(motivoHoje({ ...base, resumo_robo: 'x', tentativas: 0 }, agora)).toMatch(/robô/i);
  });
  it('atraso em dias', () => {
    expect(motivoHoje({ ...base, proximo_followup: dia(3) }, agora)).toBe('Retorno atrasado há 3 dias.');
    expect(motivoHoje({ ...base, proximo_followup: dia(1) }, agora)).toBe('Retorno era para ontem.');
  });
  it('sem autorização avisa antes de tudo', () => {
    expect(motivoHoje({ ...base, autorizou: false, proximo_followup: dia(5) }, agora)).toMatch(/autoriza/i);
  });
});

describe('esfriando', () => {
  it('pega quem está sem próximo passo ou parado há 7 dias, e ignora quem já está na fila', () => {
    const lista = [
      { ...base, id: '1', proximo_followup: null, ultimo_contato: dia(4) },
      { ...base, id: '6', proximo_followup: null, ultimo_contato: dia(1), autorizou: false },
      { ...base, id: '2', proximo_followup: dia(-3), ultimo_contato: dia(9) },
      { ...base, id: '3', proximo_followup: dia(-3), ultimo_contato: dia(1) },
      { ...base, id: '4', proximo_followup: null },
      { ...base, id: '5', etapa: 'nao_contatar', proximo_followup: null },
    ];
    const r = precisaAtencao(lista, agora, new Set(['4'])).map((x) => x.c.id);
    expect(r).toEqual(['2', '1']);
  });
});
