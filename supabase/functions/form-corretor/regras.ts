// Corretor Certo — regras puras do form-corretor (sem Deno nem Supabase). Testadas em test/form-regras.test.js.

export const LIMITE_CORPO = 64 * 1024;
export const MAX_LANCAMENTOS = 15;
export const TOKEN_RE = /^[a-f0-9]{64}$/;

export type RegraPreco = 'nao' | 'a_partir' | 'tabela';

// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function limpar(v: unknown, max: number): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  const t = String(v).replace(CONTROLE, '').trim();
  return t.length > max ? t.slice(0, max) : t;
}

/** "Só o a partir de" | "Pode mandar a tabela completa" | "Não, só eu falo de preço" -> regra. Na dúvida: "nao". */
export function regraPreco(v: unknown): RegraPreco {
  const t = limpar(v, 120).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  if (!t) return 'nao';
  if (t.startsWith('nao')) return 'nao';
  if (t.includes('tabela')) return 'tabela';
  if (t.includes('partir')) return 'a_partir';
  return 'nao';
}

/** Primeiro valor em reais com 4+ dígitos ("a partir de R$ 199.000" -> 199000). Entradas pequenas (R$500) são ignoradas. */
export function primeiroValor(texto: string): number | null {
  const m = /(\d{1,3}(?:\.\d{3})+|\d{4,})(?:,\d{1,2})?/.exec(texto);
  if (!m) return null;
  const n = Number(m[1].replace(/\./g, ''));
  return Number.isFinite(n) && n >= 1000 && n <= 100_000_000 ? n : null;
}

export type Lancamento = {
  nome: string;
  bairro: string | null;
  tipologias: string | null;
  condicoes: string | null;
  preco_a_partir: number | null;
  entrega: string | null;
  detalhes: string | null;
  link_arquivos: string | null;
};

export type FormValido = {
  corretor: { nome: string | null; creci: string | null };
  config: Record<string, unknown>;
  lancamentos: Lancamento[];
};

const nul = (s: string) => (s ? s : null);

export function validarForm(corpo: unknown): { ok: true; dados: FormValido } | { ok: false; erro: string } {
  if (!corpo || typeof corpo !== 'object' || Array.isArray(corpo)) return { ok: false, erro: 'corpo deve ser um objeto JSON' };
  const b = corpo as Record<string, unknown>;

  const pasta = limpar(b.pasta, 500);
  if (pasta && !/^https?:\/\//i.test(pasta)) return { ok: false, erro: 'pasta deve ser um link http(s)' };

  const brutos = Array.isArray(b.emps) ? b.emps.slice(0, MAX_LANCAMENTOS) : [];
  const lancamentos: Lancamento[] = [];
  for (const e of brutos) {
    if (!e || typeof e !== 'object') continue;
    const x = e as Record<string, unknown>;
    const nome = limpar(x.emp, 200);
    if (!nome) continue;
    const valor = limpar(x.valor, 1000);
    const dif = limpar(x.dif, 2000);
    const decorado = limpar(x.decorado, 400);
    const detalhes = [dif, decorado ? 'Decorado/stand: ' + decorado : ''].filter(Boolean).join('\n');
    lancamentos.push({
      nome,
      bairro: nul(limpar(x.bairro, 400)),
      tipologias: nul(limpar(x.tipo, 400)),
      condicoes: nul(valor),
      preco_a_partir: valor ? primeiroValor(valor) : null,
      entrega: nul(limpar(x.entrega, 200)),
      detalhes: nul(detalhes),
      link_arquivos: nul(pasta),
    });
  }

  const checklist: Record<string, boolean> = {};
  for (const k of ['c1', 'c2', 'c3', 'c4', 'c5', 'c6']) checklist[k] = b[k] === true;

  const config: Record<string, unknown> = {
    tom: limpar(b.tom, 60),
    preco: limpar(b.preco, 120),
    preco_regra: regraPreco(b.preco),
    nunca: limpar(b.nunca, 2000),
    assumir: limpar(b.assumir, 2000),
    duvidas: limpar(b.duvidas, 3000),
    regioes: limpar(b.regiao, 400),
    aviso: limpar(b.aviso, 40),
    horario: limpar(b.horario, 200),
    pasta,
    checklist,
  };

  return {
    ok: true,
    dados: { corretor: { nome: nul(limpar(b.nome, 120)), creci: nul(limpar(b.creci, 30)) }, config, lancamentos },
  };
}
