// Lead novo: quanto tempo está esperando resposta e quais chegaram desde a última vez que o app olhou.

/** Lead que ainda ninguém respondeu: etapa Novo, ou qualificado pelo robô sem nenhum toque do corretor. */
export function aguardandoResposta(c) {
  if (!c || ['nao_contatar', 'perdido', 'vendido', 'frio'].includes(c.etapa)) return false;
  const robo = c.etapa === 'qualificado' && c.resumo_robo && !c.tentativas;
  return Boolean((c.etapa === 'novo' || robo) && !c.ultimo_contato && !c.tentativas);
}

/** {min, texto, urgente}: minutos desde que o lead chegou (a partir de 5 min já é urgente). null se não está esperando. */
export function esperaLead(c, agora = new Date()) {
  if (!aguardandoResposta(c)) return null;
  const ref = c.criado_em || c.resumo_robo_em;
  const t = ref ? new Date(ref).getTime() : NaN;
  if (!Number.isFinite(t)) return null;
  const min = Math.max(0, Math.floor((agora.getTime() - t) / 60000));
  let texto;
  if (min < 1) texto = 'chegou agora';
  else if (min < 60) texto = `espera há ${min} min`;
  else if (min < 48 * 60) texto = `espera há ${Math.floor(min / 60)} h`;
  else texto = `espera há ${Math.floor(min / 1440)} dias`;
  return { min, texto, urgente: min >= 5 };
}

/** Leads aguardando resposta que chegaram depois de `desdeISO`. */
export function leadsNovos(clientes, desdeISO) {
  const desde = new Date(desdeISO).getTime();
  if (!Number.isFinite(desde)) return [];
  return clientes.filter((c) => aguardandoResposta(c) && new Date(c.criado_em).getTime() > desde);
}

/** Mediana, em minutos, entre a chegada e o primeiro contato, só de quem teve um único toque (dá para saber o primeiro). */
export function tempoPrimeiraResposta(clientes, { dias = 30, agora = new Date() } = {}) {
  const corte = agora.getTime() - dias * 864e5;
  const mins = clientes
    .filter((c) => c.tentativas === 1 && c.ultimo_contato && c.criado_em && new Date(c.criado_em).getTime() >= corte)
    .map((c) => (new Date(c.ultimo_contato).getTime() - new Date(c.criado_em).getTime()) / 60000)
    .filter((m) => m >= 0)
    .sort((a, b) => a - b);
  if (mins.length < 3) return null;
  const meio = Math.floor(mins.length / 2);
  const mediana = mins.length % 2 ? mins[meio] : (mins[meio - 1] + mins[meio]) / 2;
  return { mediana: Math.round(mediana), amostra: mins.length };
}

export function fmtMinutos(m) {
  if (m < 1) return 'menos de 1 min';
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.round(m / 60)} h`;
  return `${Math.round(m / 1440)} dias`;
}

/** Lead que chegou sozinho (robô, formulário, anúncio, site). Cliente cadastrado ou colado pelo próprio corretor não gera alerta. */
export function ehLeadAutomatico(c) {
  return /rob[oô]|formul[aá]rio|an[uú]ncio|meta ads|site|landing/i.test(String(c?.origem || ''));
}

/** Maior criado_em do servidor (marca do "visto"): não depende do relógio do aparelho. */
export function maiorCriadoEm(clientes) {
  let max = 0;
  for (const c of clientes) { const t = new Date(c.criado_em).getTime(); if (Number.isFinite(t) && t > max) max = t; }
  return max ? new Date(max).toISOString() : null;
}
