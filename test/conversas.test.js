import { describe, it, expect } from 'vitest';
import { cursorValido, resumirConversa, textosDoCliente, urlConversas, urlMensagens } from '../supabase/functions/kapso-conversas/regras.ts';
import { juntar, sugerir, montarLista } from '../src/lib/conversas.js';
import { contarDoServidor } from '../src/lib/limite.js';
import { readFileSync } from 'node:fs';

describe('kapso-conversas (servidor)', () => {
  it('só lê: nenhum método além de GET na Kapso', () => {
    const f = readFileSync('supabase/functions/kapso-conversas/index.ts', 'utf8');
    expect(f).not.toMatch(/method:\s*['"](POST|PUT|PATCH|DELETE)/);
    expect(f).not.toMatch(/\.(insert|update|upsert|delete)\(/);
  });
  it('endereços e cursor', () => {
    expect(urlConversas('123', null)).toMatch(/\/123\/conversations\?limit=10&fields=kapso/);
    expect(urlMensagens('123', 'a b')).toMatch(/conversation_id=a\+b/);
    expect(cursorValido('abc_-=')).toBe('abc_-='); expect(cursorValido('')).toBeNull(); expect(cursorValido('x y')).toBeUndefined(); expect(cursorValido({})).toBeUndefined();
  });
  it('conversa sem telefone é ignorada', () => {
    expect(resumirConversa({ id: '1', phone_number: null })).toBeNull();
    expect(resumirConversa({ id: '1', phone_number: '+55 11 98765-4321', kapso: { contact_name: 'Ana' } })).toMatchObject({ telefone: '+5511987654321', nome: 'Ana' });
  });
  it('devolve só o que o cliente escreveu, em ordem', () => {
    const r = textosDoCliente([
      { type: 'text', text: { body: 'segundo' }, timestamp: '1739230970', kapso: { direction: 'inbound' } },
      { type: 'text', text: { body: 'fala do corretor' }, timestamp: '1739230960', kapso: { direction: 'outbound' } },
      { type: 'text', text: { body: 'primeiro' }, timestamp: '1739230955', from: '5511987654321' },
      { type: 'image', image: { caption: 'foto da planta' }, timestamp: '1739230980', kapso: { direction: 'inbound' } },
      { type: 'audio', timestamp: '1739230990', kapso: { direction: 'inbound' } }, null,
    ], '+5511987654321');
    expect(r.map((x) => x.texto)).toEqual(['primeiro', 'segundo', 'foto da planta']);
  });
});

describe('conversas viram clientes', () => {
  const conv = (telefone, nome, ...t) => ({ telefone, nome, ultima: '2026-12-20T10:00:00Z', mensagens: t.map((texto, i) => ({ texto, em: `2026-12-20T10:0${i}:00Z` })) });
  it('preenche o que o cliente procura, sem autorização', () => {
    const s = sugerir(conv('+5511955550101', 'Vanessa Prates', 'Quero 2 quartos na Mooca, até 280 mil', 'Tenho FGTS'), { corretor: { nome: 'Paiva' } });
    expect(s.cliente).toMatchObject({ nome: 'Vanessa Prates', telefone: '5511955550101', regiao: 'Mooca', quartos: 2, fgts: true, origem: 'WhatsApp' });
    expect(s.provavel).toBe(true); expect(s.cliente.autorizou).toBeUndefined();
  });
  it('cliente com o mesmo nome do corretor não é confundido', () => {
    expect(sugerir(conv('+5511955550101', 'Paiva', 'Procuro apartamento no Tatuapé'), { corretor: { nome: 'Paiva Cavalcante' } }).cliente).toMatchObject({ nome: 'Paiva', regiao: 'Tatuapé' });
  });
  it('família não é sugerida; quem pediu para parar entra bloqueado', () => {
    expect(sugerir(conv('+5511955550103', 'Mãe', 'Filho, passa aqui no domingo')).provavel).toBe(false);
    expect(sugerir(conv('+5511955550104', 'Regina', 'Não quero mais receber mensagens')).cliente.etapa).toBe('nao_contatar');
  });
  it('junta conversas do mesmo número e tira quem já está no app', () => {
    const l = [conv('+5511955550101', '', 'oi, tem apartamento?'), conv('5511955550101', 'Ana', 'na Mooca'), conv('+5511955550102', 'Bia', 'imóvel')];
    expect(juntar(l)).toHaveLength(2);
    const r = montarLista(l, [{ telefone: '(11) 95555-0102' }]);
    expect(r.itens).toHaveLength(1); expect(r.jaNoApp).toBe(1); expect(r.itens[0].cliente.nome).toBe('Ana');
  });
});

it('limite somado entre aparelhos: conta só mensagem de iniciativa e aceita até 3 desfeitas', () => {
  const w = (d) => ({ tipo: 'whatsapp', detalhe: d });
  const n = { tipo: 'nota', detalhe: 'Registro de contato desfeito' };
  expect(contarDoServidor([w('Mensagem em lote no WhatsApp'), w('Pedido de autorização no WhatsApp'), w('Follow-up no WhatsApp (toque 2)'), w('Mensagem no WhatsApp')])).toBe(2);
  expect(contarDoServidor([...Array(10).fill(w('Reativação no WhatsApp')), n, n, n, n, n])).toBe(7);
});
