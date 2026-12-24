import { describe, it, expect } from 'vitest';
import { lerLead, lerMensagens } from '../src/lib/captura.js';

const corretor = { nome: 'Paiva Cavalcante' };

describe('captura rápida', () => {
  it('lê conversa exportada do WhatsApp e acha o cliente, não o corretor', () => {
    const t = [
      '[12/12/2026 14:03] Paiva Cavalcante: Olá! Em que posso ajudar?',
      '[12/12/2026 14:04] Maria Souza: Oi, queria um apartamento de 2 quartos na Mooca, até 250 mil',
      '[12/12/2026 14:05] Maria Souza: Vou usar FGTS. Ganho 3.500 e sou autônoma',
      '[12/12/2026 14:06] Paiva Cavalcante: Anotado, me passa seu número',
      '[12/12/2026 14:07] Maria Souza: 11 98765-4321',
    ].join('\n');
    const { campos } = lerLead(t, { corretor });
    expect(campos.nome).toBe('Maria Souza');
    expect(campos.telefone).toBe('5511987654321');
    expect(campos.regiao).toBe('Mooca');
    expect(campos.quartos).toBe(2);
    expect(campos.faixa_valor).toBe('até 250 mil');
    expect(campos.fgts).toBe(true);
    expect(campos.observacoes).toMatch(/Renda informada: R\$\s?3\.500/);
    expect(campos.observacoes).toMatch(/autônomo/);
    expect(campos.observacoes).toMatch(/confirmar autorização/);
  });

  it('lê formulário de portal com campos rotulados', () => {
    const t = 'Nome: JOÃO PEREIRA\nTelefone: (11) 91234-5678\nBairro: Tatuapé\nMensagem: tenho interesse no Vivaz Mooca, 3 dormitórios';
    const { campos } = lerLead(t, { corretor });
    expect(campos.nome).toBe('João Pereira');
    expect(campos.telefone).toBe('5511912345678');
    expect(campos.regiao).toBe('Tatuapé');
    expect(campos.quartos).toBe(3);
    expect(campos.observacoes).toMatch(/Interesse: Vivaz Mooca/);
  });

  it('número como remetente vira o telefone, sem inventar nome', () => {
    const t = '[12/12/2026 14:04] +55 11 98765-4321: bom dia, tem apto na zona leste?';
    const { campos } = lerLead(t, { corretor });
    expect(campos.telefone).toBe('5511987654321');
    expect(campos.nome).toBeUndefined();
    expect(campos.regiao).toMatch(/Zona Leste|Leste/i);
  });

  it('"até 2 quartos" não vira valor, e renda não vira orçamento', () => {
    const { campos } = lerLead('quero até 2 quartos, ganho 4 mil', { corretor });
    expect(campos.faixa_valor).toBeUndefined();
    expect(campos.quartos).toBe(2);
  });

  it('texto sem nada útil devolve só a origem', () => {
    const { campos, achados } = lerLead('oi tudo bem?', { corretor });
    expect(achados).toEqual([]);
    expect(campos.origem).toBe('WhatsApp');
  });

  it('mensagens multilinha ficam juntas', () => {
    const m = lerMensagens('[12/12/2026 14:04] Ana: linha 1\nlinha 2\n[12/12/2026 14:05] Ana: outra');
    expect(m).toHaveLength(2);
    expect(m[0].texto).toBe('linha 1\nlinha 2');
  });
});

describe('captura: casos de borda da revisão', () => {
  const corretor = { nome: 'Paiva Cavalcante' };
  it('o número digitado pelo corretor não vira o do cliente', () => {
    const t = '[12/12/2026 14:03] Paiva Cavalcante: Me chama no 11 91111-2222\n[12/12/2026 14:04] Rita Alves: ok, procuro 2 quartos na Penha';
    const { campos } = lerLead(t, { corretor });
    expect(campos.nome).toBe('Rita Alves');
    expect(campos.telefone).toBeUndefined();
  });
  it('cliente com o mesmo primeiro nome do corretor não é descartado', () => {
    const t = '[12/12/2026 14:03] João Silva: Olá\n[12/12/2026 14:04] João Pedro: quero apto na Mooca, 11 95555-4444';
    const { campos } = lerLead(t, { corretor: { nome: 'João Silva' } });
    expect(campos.nome).toBe('João Pedro');
    expect(campos.telefone).toBe('5511955554444');
  });
  it('telefone sem separadores e com 55 colado', () => {
    expect(lerLead('Telefone: 5511987654321', { corretor }).campos.telefone).toBe('5511987654321');
    expect(lerLead('meu whats 11987654321 e o fixo 11 3333-4444', { corretor }).campos.telefone).toBe('5511987654321');
  });
  it('valor: milhão, ponto final, e entrada não é orçamento', () => {
    expect(lerLead('quero algo até 1 milhão.', { corretor }).campos.faixa_valor).toBe('até 1 milhão');
    expect(lerLead('tenho entrada de até 30 mil, imóvel até 250.000.', { corretor }).campos.faixa_valor).toBe('até 250.000');
    expect(lerLead('entrada de até 100 mil', { corretor }).campos.faixa_valor).toBeUndefined();
    expect(lerLead('até 100 milhões', { corretor }).campos.faixa_valor).toBeUndefined();
  });
  it('bairro: palavras comuns não viram bairro e a intenção vence', () => {
    expect(lerLead('tenho plano de saúde e liberdade financeira', { corretor }).campos.regiao).toBeUndefined();
    expect(lerLead('moro na Lapa mas quero na Mooca', { corretor }).campos.regiao).toBe('Mooca');
    expect(lerLead('quero morar na Saúde', { corretor }).campos.regiao).toBe('Saúde');
  });
  it('rótulo vazio não vira nome, e "não quero investir" não é investidor', () => {
    expect(lerLead('Nome:\nTelefone: 11 98888-7777', { corretor }).campos.nome).toBeUndefined();
    expect(lerLead('não quero investir, quero morar', { corretor }).campos.objetivo).toBe('Morar');
  });
});

describe('formatos de mensagem copiada do WhatsApp', () => {
  it.each(['[24/12, 10:15] Maria Silva: oi', '[13:23, 24/12/2026] Maria Silva: oi', '24/12/2026 14:03 - Maria Silva: oi', '[12/12/26, 14:03:11] Maria Silva: oi'])('%s', (l) => {
    expect(lerMensagens(l)).toEqual([{ quem: 'Maria Silva', texto: 'oi' }]);
  });
});
