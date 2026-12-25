// Carteira em memória: a primeira busca traz tudo; as seguintes, só o que mudou.
// Fica só na memória (nunca no aparelho) e some ao sair ou trocar de conta.
const FOLGA = 10 * 60e3;   // relógio de outro celular pode estar um pouco errado
const COMPLETA = 3 * 60e3; // de tempos em tempos busca tudo de novo, por garantia

/** @param fonte { tudo(), desde(iso), total() }  */
export function criarCarteira(fonte, agora = () => Date.now()) {
  let mapa = null;
  let completaEm = 0;
  let geracao = 0; // aumenta ao sair ou gravar: uma busca antiga não sobrescreve
  const copia = (x) => (typeof structuredClone === 'function' ? structuredClone(x) : JSON.parse(JSON.stringify(x)));
  const lista = () => copia([...mapa.values()].sort((a, b) => String(b.atualizado_em || '').localeCompare(String(a.atualizado_em || '')) || String(a.id).localeCompare(String(b.id))));

  async function completa() {
    const g = geracao;
    const inicio = agora();
    const linhas = await fonte.tudo();
    if (g !== geracao) return linhas; // saiu da conta ou gravou no meio: usa, mas não guarda
    mapa = new Map(linhas.map((c) => [c.id, c]));
    completaEm = inicio;
    return lista();
  }

  return {
    async listar() {
      if (!mapa || agora() - completaEm > COMPLETA || agora() < completaEm) return completa();
      const g = geracao;
      const ultimo = Math.max(0, ...[...mapa.values()].map((c) => Date.parse(c.atualizado_em) || 0));
      const [novas, total] = await Promise.all([fonte.desde(new Date(Math.min(ultimo, agora()) - FOLGA).toISOString()), fonte.total()]);
      if (g !== geracao) return completa();
      for (const c of novas) mapa.set(c.id, c);
      return mapa.size === total ? lista() : completa(); // alguém foi excluído em outro aparelho
    },
    /** O que este aparelho acabou de gravar entra na hora. */
    guardar(...linhas) { if (mapa) { geracao++; for (const c of linhas) mapa.set(c.id, copia(c)); } },
    tirar(id) { if (mapa) { geracao++; mapa.delete(id); } },
    limpar() { geracao++; mapa = null; completaEm = 0; },
  };
}
