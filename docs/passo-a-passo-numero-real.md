# Passo a passo: ligar o número real do Paiva ao robô

Quando o Arthur pedir "passo a passo do número", recapitular esta lista. Hoje o Kapso só tem o número de teste (Sandbox, +56 9 2040 3095). O número real do Paiva ainda NÃO foi ligado.

Quem faz cada passo: **Paiva** (celular, Facebook, cartão) ou **Claude** (Kapso, robô, modelo de mensagem). Claude só liga o número real com o OK explícito do Arthur.

## Antes de tudo (Arthur)
- Colocar crédito de IA no Kapso (mínimo US$ 10 em Billing) **ou** criar a chave da API da Anthropic e colar em Kapso → Agents → Model providers. A assinatura do Claude não serve; a API é cobrada à parte. Claude troca o modelo do robô para o Claude Haiku 5.5 depois.
- Pedir ao Paiva que confirme o e-mail de verificação do Kapso (avisos de lead).

## Passos
1. **Paiva prepara o celular.** WhatsApp Business atualizado (versão 2.24.17 ou mais nova), número ativo, etiquetas automáticas e qualquer IA do Business desligadas. Abrir o app pelo menos a cada 13 dias, senão a ligação cai.
2. **Paiva tem a conta da Meta (Facebook) à mão.** Login ligado ao negócio dele. Se não tiver portfólio empresarial, a tela de conexão ajuda a criar. Claude não vê nem digita senhas.
3. **Claude gera o link de conexão no Kapso** (método coexistência) e o Arthur encaminha ao Paiva. Só com o OK do Arthur.
4. **Paiva conecta o app existente.** Abre o link, entra no Facebook, escolhe conectar o WhatsApp Business que já usa e lê o QR code no celular (WhatsApp Business → Aparelhos conectados ou opção indicada pela Meta).
5. **Autorizar o histórico e confirmar.** Pode aceitar compartilhar o histórico. Depois o número aparece como conectado no Kapso (Claude confere na lista de números).
6. **Paiva cadastra a forma de pagamento na Meta** (WhatsApp Manager), no cartão dele. As mensagens por modelo são cobradas pela Meta. Conferir o valor por mensagem na tabela oficial antes.
7. **Claude liga o robô ao número real** e cria o modelo de mensagem de autorização para a Meta aprovar (de minutos a um dia).
8. **Só depois da aprovação**, ligar o disparo automático com limite diário e lote aprovado pelo Paiva. Até lá o envio é assistido: o app abre o WhatsApp com a mensagem pronta, um cliente por vez.

## Rascunho do modelo de autorização (Paiva confere antes)
"Olá, {{1}}! Aqui é o Paiva, corretor de imóveis. Você demonstrou interesse no {{2}}. Posso te mandar novidades e te ajudar a encontrar seu apartamento por aqui? Responda SIM para continuar ou PARAR para não receber mais."

{{1}} = nome do cliente; {{2}} = interesse anotado na ficha. Para clientes sem interesse definido, preparar versão sem o empreendimento.

## Depois de ligar, testar
- Cliente novo fala com o robô: ficha aparece no CRM com resumo.
- Responder "PARAR": vira "não contatar".
- Pedir para falar com o Paiva: chega o aviso por e-mail e o robô pausa.
