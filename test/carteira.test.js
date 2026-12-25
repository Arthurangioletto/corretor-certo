import { describe, it, expect } from 'vitest';
import { criarCarteira } from '../src/lib/carteira.js';
const T0 = Date.parse('2026-12-25T12:00:00Z');
function cena() {
  const s = { t: T0, db: [], n: { tudo: 0, desde: 0 } };
  const iso = (d = 0) => new Date(s.t + d).toISOString();
  s.por = (id, o = {}, d = 0) => { s.db = s.db.filter((x) => x.id !== id).concat({ id, etapa: 'novo', atualizado_em: iso(d), ...o }); };
  s.c = criarCarteira({
    tudo: async () => { s.n.tudo++; return structuredClone(s.db); },
    desde: async (i) => { s.n.desde++; return structuredClone(s.db.filter((x) => x.atualizado_em >= i)); },
    total: async () => s.db.length,
  }, () => s.t);
  return s;
}
const achar = async (s, id) => (await s.c.listar()).find((x) => x.id === id);
describe('carteira em memória', () => {
  it('busca tudo uma vez e depois só o que mudou, inclusive quem pediu para parar', async () => {
    const s = cena(); s.por('a', {}, -864e5); s.por('b', {}, -864e5); await s.c.listar();
    s.t += 30e3; s.por('a', { etapa: 'nao_contatar' });
    expect((await achar(s, 'a')).etapa).toBe('nao_contatar'); expect(s.n).toEqual({ tudo: 1, desde: 1 });
  });
  it('excluído em outro aparelho some, mesmo se outro entrou', async () => {
    const s = cena(); s.por('a', {}, -864e5); s.por('b', {}, -864e5); await s.c.listar();
    s.db = s.db.filter((x) => x.id !== 'a'); s.t += 1e3; s.por('c');
    expect((await s.c.listar()).map((x) => x.id).sort()).toEqual(['b', 'c']);
  });
  it('relógio errado em outro celular: aparece em até 3 minutos', async () => {
    const s = cena(); s.por('a', {}, -1e3); await s.c.listar();
    s.por('a', { etapa: 'nao_contatar' }, -5 * 36e5); s.t += 181e3;
    expect((await achar(s, 'a')).etapa).toBe('nao_contatar');
  });
  it('o que este aparelho gravou entra na hora, e a tela não altera a memória', async () => {
    const s = cena(); s.por('a', { negocio: { valor: 1 } }); await s.c.listar();
    s.c.guardar({ ...s.db[0], etapa: 'visita', atualizado_em: new Date(T0 - 864e5).toISOString() });
    const a = await achar({ ...s, c: s.c }, 'a'); a.negocio.valor = 99;
    expect((await achar(s, 'a')).negocio.valor).toBe(1);
  });
  it('sair no meio de uma busca não guarda a carteira do corretor anterior', async () => {
    const s = cena(); s.por('a'); const p = s.c.listar(); s.c.limpar(); await p;
    s.db = []; expect(await s.c.listar()).toEqual([]); expect(s.n.tudo).toBe(2);
  });
});
