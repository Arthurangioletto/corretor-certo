import { describe, it, expect } from 'vitest';
import { planoDoDia } from '../src/lib/plano.js';
const agora = new Date('2026-12-24T15:00:00-03:00');
const ha = (d) => new Date(agora.getTime() - d * 864e5).toISOString();
const c = (id, o = {}) => ({ id, nome: `Cliente ${id}`, telefone: '11987654321', etapa: 'frio', autorizou: false, ultimo_contato: null, ...o });
const ped = (id, d) => ({ cliente_id: id, criado_em: ha(d) });

describe('plano do dia', () => {
  it('62 parados viram 5 por dia', () => {
    const p = planoDoDia(Array.from({ length: 62 }, (_, i) => c(String(i))), [], agora);
    expect(p).toMatchObject({ meta: 5, feitos: 0, faltam: 62 }); expect(p.proximo).toBeTruthy();
  });
  it('fez 5: para por hoje e todos ficam esperando resposta', () => {
    const l = Array.from({ length: 10 }, (_, i) => c(String(i), i < 5 ? { ultimo_contato: ha(0) } : {}));
    const p = planoDoDia(l, [0, 1, 2, 3, 4].map((i) => ped(String(i), 0)), agora);
    expect(p.proximo).toBeNull(); expect(p.feitos).toBe(5); expect(p.esperando).toHaveLength(5);
  });
  it('não pede de novo antes de 30 dias; some da espera depois de 14', () => {
    const p = planoDoDia([c('a', { ultimo_contato: ha(20) })], [ped('a', 20)], agora);
    expect(p.proximo).toBeNull(); expect(p.esperando).toHaveLength(0); expect(p.meta).toBe(0);
  });
  it('nunca inclui não contatar, autorizado, perdido ou vendido', () => {
    const p = planoDoDia([c('a', { etapa: 'nao_contatar' }), c('b', { autorizou: true }), c('d', { etapa: 'perdido' }), c('e', { etapa: 'vendido' })], [], agora);
    expect(p.meta).toBe(0); expect(p.proximo).toBeNull();
  });
  it('pedido desfeito não conta', () => { expect(planoDoDia([c('a')], [ped('a', 0)], agora)).toMatchObject({ feitos: 0, esperando: [], faltam: 1 }); });
  it('conversa mais recente vem primeiro', () => { expect(planoDoDia([c('a'), c('b', { ultimo_contato: ha(3) })], [], agora).proximo.id).toBe('b'); });
});
