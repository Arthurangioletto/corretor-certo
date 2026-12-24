# Regras de proteção da conta de WhatsApp do corretor

Regra de produto (Arthur, 24/12/2026): **nada neste app pode colocar em risco a conta de WhatsApp de quem o usa.**
Tudo que facilitar o uso no WhatsApp e no app deve ser buscado e incluído, desde que respeite as regras abaixo.

## Nunca fazer
- Envio automático em massa pelo número pessoal ou por robôs não oficiais (WhatsApp Web automatizado, extensões, "disparadores").
- Mensagem iniciada pelo robô ou pelo app para quem nunca falou com o corretor (lista fria, números comprados/raspados).
- Mandar oferta a quem não autorizou (só o pedido de autorização) ou a quem pediu para parar (`nao_contatar`).
- Aumentar o limite diário acima do teto (`LIMITE_REATIVACAO_MAX` = 40) ou remover a pausa de 20–45 s entre envios em lote.
- Mensagem em massa sem o aviso de como parar de receber (o app acrescenta `AVISO_SAIDA` automaticamente).
- Prometer crédito aprovado, subsídio ou taxa (sempre "sujeito à análise de crédito da Caixa").
- Usar API não oficial. Só Meta/Kapso oficial; modelos (templates) aprovados para mensagens fora da janela de 24 h.

## O que o app já faz
- Envio sempre manual: o app abre o WhatsApp com a mensagem pronta e o corretor toca em enviar, uma conversa por vez.
- Limite diário compartilhado entre Mensagem em lote, Reativação e Enviar lançamento (ficha). Padrão 20, teto 40.
- Pausa irregular entre envios em lote e bloqueio de atalhos para acelerar.
- Aviso de saída automático em toda mensagem em massa; pedido de autorização para quem não autorizou.
- Dicas de proteção na tela de lote e em Conta; orientação para parar se houver restrição, bloqueios ou "quem é você?".

## Ao criar novas funções
1. O app só prepara; quem envia é o corretor (toque), ou o robô oficial responde dentro da janela de 24 h.
2. Conta no limite diário se for mensagem de iniciativa do corretor para vários clientes.
3. Respeita `autorizou` e `nao_contatar` (testes em `test/mensagens.test.js`).
4. Texto com opt-out e sem promessa de crédito.
