// Contato feito com a internet caída: guarda no aparelho e registra quando a rede volta.
// Só o id do cliente, o tipo e a hora. Sem nome, telefone ou texto.
const CHAVE = 'cc-contatos-pendentes';
const ler = () => { try { return JSON.parse(localStorage.getItem(CHAVE)) || []; } catch { return []; } };
const gravar = (l) => { try { l.length ? localStorage.setItem(CHAVE, JSON.stringify(l)) : localStorage.removeItem(CHAVE); return true; } catch { return false; } };
export const quantosPendentes = () => ler().length;

/** Devolve { antes } se registrou, { pendente: true } se guardou para depois. Relança se nem guardar deu. */
export async function registrarOuGuardar(api, id, opcoes) {
  try { return { antes: await api.registrarContato(id, opcoes) }; } catch (e) {
    if (/não encontrado|permissão/i.test(e?.message || '')) throw e;
    if (!gravar([...ler(), { id, ...opcoes, em: new Date().toISOString() }])) throw e;
    return { pendente: true };
  }
}

let enviando = false;
/** Tenta registrar o que ficou para trás. Devolve quantos conseguiu. */
export async function enviarPendentes(api) {
  if (enviando) return 0;
  enviando = true;
  let feitos = 0;
  try {
    for (const p of ler()) {
      const { id, ...op } = p;
      try { await api.registrarContato(id, op); feitos++; } catch (e) { if (!/não encontrado|permissão/i.test(e?.message || '')) break; }
      const l = ler(); l.splice(l.findIndex((x) => x.id === id && x.em === p.em), 1); gravar(l);
    }
  } finally { enviando = false; }
  return feitos;
}

/** Relê o cliente antes de liberar o WhatsApp (pode ter pedido para parar no robô ou em outro celular). Sem rede em 4 s, segue com o que tem. */
export async function conferirCliente(api, c, espera = 4000) {
  await Promise.race([
    api.obterCliente(c.id).then((novo) => { Object.assign(c, novo); }).catch(() => {}),
    new Promise((ok) => { setTimeout(ok, espera); }),
  ]);
}
