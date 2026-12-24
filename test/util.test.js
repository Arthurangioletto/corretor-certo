import { describe, it, expect } from 'vitest';
import { phone, fmtTelefone, waLink, parseValor, fmtMoeda, esc, norm, primeiroNome, iniciais, corAvatar, proximoFollowup, CADENCIA, diaChave, fmtHora, diasEntre, deInputDataHora, paraInputDataHora } from '../src/lib/util.js';

describe('phone', () => {
  it('normaliza celular com máscara', () => expect(phone('(11) 98765-4321')).toBe('5511987654321'));
  it('aceita +55 e fixo', () => {
    expect(phone('+55 11 98765-4321')).toBe('5511987654321');
    expect(phone('11 3456-7890')).toBe('551134567890');
  });
  it('tira zero e operadora', () => {
    expect(phone('011 98765-4321')).toBe('5511987654321');
    expect(phone('0 15 11 98765-4321')).toBe('5511987654321');
  });
  it('rejeita inválidos', () => {
    expect(phone('1234')).toBeNull();
    expect(phone('')).toBeNull();
    expect(phone(null)).toBeNull();
    expect(phone('11 88765-4321')).toBeNull(); // celular de 9 dígitos sem o 9
  });
  it('formata', () => expect(fmtTelefone('5511987654321')).toBe('(11) 98765-4321'));
});

describe('waLink', () => {
  it('monta link com texto codificado', () => {
    expect(waLink('11987654321', 'Oi, Ana & cia?')).toBe('https://wa.me/5511987654321?text=Oi%2C%20Ana%20%26%20cia%3F');
  });
  it('sem texto e inválido', () => {
    expect(waLink('11987654321')).toBe('https://wa.me/5511987654321');
    expect(waLink('abc', 'oi')).toBeNull();
  });
});

describe('parseValor', () => {
  it('"até 450 mil" é 450 mil (não 450 bilhões)', () => expect(parseValor('até 450 mil')).toBe(450000));
  it('milhão com vírgula', () => {
    expect(parseValor('R$ 1,2 mi')).toBe(1200000);
    expect(parseValor('1,5 milhão')).toBe(1500000);
    expect(parseValor('2 milhões')).toBe(2000000);
  });
  it('centavos e milhar com ponto', () => {
    expect(parseValor('600.000,00')).toBe(600000);
    expect(parseValor('R$ 1.234.567,89')).toBe(1234568);
    expect(parseValor('R$ 800.000')).toBe(800000);
  });
  it('k e faixa', () => {
    expect(parseValor('450k')).toBe(450000);
    expect(parseValor('de 400 a 500 mil')).toBe(500000);
    expect(parseValor('entre 350 e 420 mil')).toBe(420000);
  });
  it('número solto e vazio', () => {
    expect(parseValor('450')).toBe(450000);
    expect(parseValor(690000)).toBe(690000);
    expect(parseValor('')).toBeNull();
    expect(parseValor('sem valor')).toBeNull();
  });
  it('ignora quartos', () => expect(parseValor('2 quartos até 500 mil')).toBe(500000));
  it('fmtMoeda compacto', () => {
    expect(fmtMoeda(450000, { compacto: true })).toBe('R$ 450 mil');
    expect(fmtMoeda(1200000, { compacto: true })).toBe('R$ 1,2 mi');
  });
});

describe('esc e texto', () => {
  it('escapa HTML', () => expect(esc('<img src=x onerror="a()">\'')).toBe('&lt;img src=x onerror=&quot;a()&quot;&gt;&#39;'));
  it('null vira vazio', () => expect(esc(null)).toBe(''));
  it('norm tira acento', () => expect(norm('  Tatuapé  São PAULO ')).toBe('tatuape sao paulo'));
  it('nomes', () => {
    expect(primeiroNome('mariana souza')).toBe('Mariana');
    expect(iniciais('Rafael de Nogueira')).toBe('RN');
    expect(corAvatar('Ana')).toBeGreaterThanOrEqual(1);
    expect(corAvatar('Ana')).toBeLessThanOrEqual(6);
  });
});

describe('cadência', () => {
  const base = new Date('2026-12-15T15:00:00Z');
  const dias = (d) => Math.round((d - base) / 864e5);
  it('7 toques em 14 dias', () => expect(CADENCIA).toEqual([0, 1, 3, 5, 7, 10, 14]));
  it('intervalos entre toques', () => {
    expect(dias(proximoFollowup(1, base))).toBe(1);
    expect(dias(proximoFollowup(2, base))).toBe(2);
    expect(dias(proximoFollowup(5, base))).toBe(3);
    expect(dias(proximoFollowup(6, base))).toBe(4);
  });
  it('depois do 7º toque vai para frio (null)', () => {
    expect(proximoFollowup(7, base)).toBeNull();
    expect(proximoFollowup(9, base)).toBeNull();
  });
});

describe('datas em São Paulo', () => {
  it('dia e hora no fuso de SP', () => {
    const d = new Date('2026-12-16T02:30:00Z'); // 23:30 do dia 15 em SP
    expect(diaChave(d)).toBe('2026-12-15');
    expect(fmtHora(d)).toBe('23:30');
    expect(diasEntre(d, new Date('2026-12-16T12:00:00Z'))).toBe(1);
  });
  it('datetime-local ida e volta', () => {
    const d = deInputDataHora('2026-12-20T10:30');
    expect(d.toISOString()).toBe('2026-12-20T13:30:00.000Z');
    expect(paraInputDataHora(d)).toBe('2026-12-20T10:30');
  });
});

import { textoConvite } from '../src/screens/convites.js';
it('convite traz endereço, e-mail e nenhum segredo', () => { const t = textoConvite('Maria Souza', 'm@x.com'); expect(t).toMatch(/^Oi, Maria!/); expect(t).toContain('m@x.com'); expect(t).toContain('Primeiro acesso'); });
