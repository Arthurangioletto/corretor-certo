import { describe, it, expect } from 'vitest';
import { itensDocumentos, resumoDocumentos, mensagemDocumentos, docDe } from '../src/lib/documentos.js';

describe('checklist de documentos', () => {
  it('autônomo pede extratos e CLT pede holerites', () => {
    expect(itensDocumentos({ perfil: 'autonomo' }).map((i) => i.id)).toContain('extratos');
    expect(itensDocumentos({ perfil: 'clt' }).map((i) => i.id)).toContain('holerites');
    expect(itensDocumentos({ perfil: 'clt' }).map((i) => i.id)).not.toContain('extratos');
  });
  it('casado soma os documentos do cônjuge; FGTS só se for usar', () => {
    const a = itensDocumentos({ perfil: 'clt' }).length;
    expect(itensDocumentos({ perfil: 'clt', casado: true }).length).toBe(a + 2);
    expect(itensDocumentos({ perfil: 'clt', fgts: true }).length).toBe(a + 1);
  });
  it('resumo conta o que chegou e lista o que falta', () => {
    const r = resumoDocumentos({ perfil: 'clt', ok: ['rg', 'cpf'] });
    expect(r.recebidos).toBe(2);
    expect(r.faltam.find((i) => i.id === 'rg')).toBeUndefined();
    expect(r.faltam.length).toBe(r.total - 2);
  });
  it('ids antigos que não existem mais não contam como recebidos', () => {
    expect(resumoDocumentos({ perfil: 'clt', ok: ['nao_existe'] }).recebidos).toBe(0);
  });
  it('mensagem lista só o que falta e não promete crédito', () => {
    const m = mensagemDocumentos({ nome: 'Maria Souza' }, { perfil: 'clt', ok: ['rg'] }, { corretor: { nome: 'Paiva Cavalcante' } });
    expect(m).toMatch(/Oi, Maria!/);
    expect(m).not.toMatch(/RG ou CNH/);
    expect(m).toMatch(/CPF/);
    expect(m).toMatch(/análise de crédito da Caixa/);
    expect(m).not.toMatch(/aprovad[oa] garantid|garantimos|crédito aprovado/i);
  });
  it('docDe tolera dado ruim', () => {
    expect(docDe({ documentos: 'x' })).toEqual({ perfil: 'clt', casado: false, ok: [] });
    expect(docDe({ documentos: { perfil: 'zzz', ok: 'x' } }).perfil).toBe('clt');
  });
});

import { podeCobrarDocumentos } from '../src/lib/documentos.js';
describe('cobrar documentos no WhatsApp (LGPD)', () => {
  const doc = { perfil: 'clt', ok: [] };
  it('só com autorização, fora de "não contatar" e com pendência', () => {
    expect(podeCobrarDocumentos({ autorizou: true, etapa: 'qualificado' }, doc)).toBe(true);
    expect(podeCobrarDocumentos({ autorizou: false, etapa: 'qualificado' }, doc)).toBe(false);
    expect(podeCobrarDocumentos({ autorizou: true, etapa: 'nao_contatar' }, doc)).toBe(false);
    const todos = { perfil: 'clt', ok: ['rg', 'cpf', 'estado_civil', 'residencia', 'holerites', 'ctps'] };
    expect(podeCobrarDocumentos({ autorizou: true, etapa: 'visita' }, todos)).toBe(false);
  });
});
