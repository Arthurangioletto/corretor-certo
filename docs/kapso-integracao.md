# Integração com a Kapso (robô de WhatsApp)

O robô roda na [Kapso](https://docs.kapso.ai) (API oficial do WhatsApp, Meta). Ele conversa com quem chama o
número do corretor, qualifica o lead e grava tudo no Corretor Certo pela Edge Function **`kapso-webhook`**.
Quando o corretor toca em **"Pausar robô e assumir"** no app, a função **`kapso-pausar`** marca o cliente como
pausado e o robô para de responder àquela pessoa.

## Fluxo

```
Cliente no WhatsApp ──► número do corretor (Kapso) ──► agente da Kapso
                                                        │ 1. status          (antes de CADA resposta)
                                                        │ 2. lancamentos     (quando precisar oferecer)
                                                        │ 3. salvar_cliente  (a cada dado novo)
                                                        │ 4. marcar_visita   (quando o cliente topar)
                                                        ▼
                         Supabase · kapso-webhook (service role, valida tudo) ──► clientes / visitas / eventos
                                                                                     │
Corretor no app ◄── Hoje / Funil / Agenda / Ficha (resumo do robô, consentimento) ◄──┘
      │ "Pausar robô e assumir"
      ▼
Supabase · kapso-pausar (JWT do corretor + RLS) ──► clientes.robo_pausado = true
      └─► (opcional) POST em KAPSO_HANDOFF_URL
Próximo "status" do agente ──► responder:false ──► agente faz handoff e fica quieto
```

Regras fixas do lado do servidor (o prompt não consegue furar):

- O robô **só avança** o funil na ordem `novo → qualificado → visita`. Nunca volta etapa, nunca marca
  `proposta`, `vendido` ou `perdido`, e **nunca mexe em `nao_contatar`**. Exceção: um cliente `frio` que voltou
  a conversar pode ir para `qualificado`/`visita`.
- Cliente em `nao_contatar` → `status` devolve `responder:false`; `salvar_cliente` não grava nada.
- Consentimento: o robô só **concede** (com a frase do cliente, origem `robo_whatsapp`); não revoga nem reescreve
  um registro existente. Pedido de parar → `pediu_parar:true` pausa o robô e avisa o corretor no histórico;
  quem marca "não contatar" é o corretor.
- Visita: data ISO **futura** (até 366 dias), sem fuso = horário de São Paulo; **idempotente** por
  cliente + horário (repetir a chamada não duplica).
- Campos vazios não apagam dados já gravados. Textos longos são cortados (resumo: 2.000 caracteres).

## Autenticação do webhook

`kapso-webhook` é publicada **sem** verificação de JWT (a Kapso não tem login do Supabase) e se autentica sozinha,
falhando fechada:

| Mecanismo | Como | Quando usar |
|---|---|---|
| Segredo global | header `X-CC-Secret` = secret `KAPSO_WEBHOOK_SECRET` (mín. 16 caracteres) | Piloto. **Obrigatório existir**: sem ele a função responde `503 não configurado`. |
| Segredo por corretor | header `X-CC-Secret` = `corretores.webhook_segredo` do dono do `phone_number_id` | Depois da migração v2 (`20261215120000_cc_v2_seguranca_lgpd.sql`). Com `KAPSO_SO_SEGREDO_CORRETOR=1` **só** este vale — recomendado com mais de um corretor, porque um segredo vazado não abre os dados dos outros. |
| Assinatura HMAC | header `X-Webhook-Signature` = HMAC-SHA256 (hex) do corpo cru com `KAPSO_WEBHOOK_HMAC_SECRET` | Opcional. É o formato que a Kapso usa nos webhooks **que ela envia** ([docs](https://docs.kapso.ai/docs/platform/webhooks/security)). As chamadas de ferramenta do agente não são assinadas, por isso o caminho principal é o `X-CC-Secret`. |

A comparação é em tempo constante. Erro de autenticação sempre responde `401 não autorizado`, sem dizer o motivo.
Corpo limitado a 32 KB (`413`), só `POST` (`405`).

Para ver o segredo de um corretor (SQL Editor, depois da migração v2):

```sql
select id, nome, kapso_phone_number_id, webhook_segredo from corretores where id = '<uuid>';
-- trocar (vazou?): update corretores set webhook_segredo = encode(extensions.gen_random_bytes(24), 'hex') where id = '<uuid>';
```

## Contrato das ações

Todas: `POST https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/kapso-webhook`, corpo JSON com `acao` e
`phone_number_id` (o ID do número do WhatsApp na Meta/Kapso, igual a `corretores.kapso_phone_number_id`).
O `telefone` aceita qualquer formato brasileiro (`+55 (11) 98765-4321`, `11987654321`, o `wa_id` da Meta sem o
nono dígito…) e é gravado como `55DDDNUMERO`.

```bash
URL=https://tzwrfzgtndarwqbssgtv.supabase.co/functions/v1/kapso-webhook
SEG='<KAPSO_WEBHOOK_SECRET ou webhook_segredo>'
PNI='<phone_number_id>'
```

### `status` — chamar antes de cada resposta

```bash
curl -s $URL -H "X-CC-Secret: $SEG" -H 'Content-Type: application/json' \
  -d '{"acao":"status","phone_number_id":"'$PNI'","telefone":"5511987654321"}'
```

```json
{"responder": true, "etapa": "qualificado", "nome": "Ana", "autorizou": true, "cliente_novo": false}
{"responder": false, "etapa": "visita", "nome": "Ana", "autorizou": true, "cliente_novo": false, "motivo": "corretor_assumiu"}
```

`responder` = robô ligado no corretor (`robo_ativo`) **e** cliente não pausado **e** cliente fora de
`nao_contatar`. `motivo`: `robo_desligado` | `corretor_assumiu` | `nao_contatar`. Cliente desconhecido →
`cliente_novo: true`.

### `lancamentos` — empreendimentos ativos do corretor

```bash
curl -s $URL -H "X-CC-Secret: $SEG" -H 'Content-Type: application/json' \
  -d '{"acao":"lancamentos","phone_number_id":"'$PNI'"}'
```

```json
{"lancamentos": [{"id": "uuid", "nome": "Vila Jardim", "bairro": "Pinheiros", "preco_a_partir": 520000,
  "entrega": "2028-06", "tipologias": "2 e 3 dorms", "detalhes": "Lazer completo, 1 vaga"}]}
```

Só campos públicos (sem comissão, links internos, contato de parceria). Até 30, ordem alfabética; `detalhes`
cortado em 600 caracteres.

### `salvar_cliente` — cria ou atualiza pelo telefone

```bash
curl -s $URL -H "X-CC-Secret: $SEG" -H 'Content-Type: application/json' -d '{
  "acao": "salvar_cliente", "phone_number_id": "'$PNI'", "telefone": "5511987654321",
  "nome": "Ana Souza", "objetivo": "morar", "regiao": "Pinheiros ou Vila Madalena",
  "faixa_valor": "até 600 mil", "quartos": 2, "fgts": "sim",
  "resumo_robo": "Casal, primeiro imóvel, quer 2 dorms perto do metrô, entrada de 60 mil + FGTS.",
  "etapa": "qualificado", "kapso_conversa_id": "conv_123",
  "autorizou": true, "consentimento_texto": "Pode sim, pode me mandar novidades"
}'
```

```json
{"ok": true, "cliente_id": "uuid", "etapa": "qualificado", "responder": true}
```

| Campo | Tipo | Observação |
|---|---|---|
| `telefone` | texto | obrigatório |
| `nome`, `objetivo`, `regiao`, `faixa_valor` | texto | opcionais; vazio não apaga |
| `quartos` | número ou texto ("2 quartos", "studio" = 0) | 0 a 10 |
| `fgts` | `true`/`false`/"sim"/"não" | |
| `resumo_robo` | texto (≤ 2.000) | grava também `resumo_robo_em` (se a coluna existir) |
| `etapa` | `novo` \| `qualificado` \| `visita` | só avança; outra etapa → `400` |
| `kapso_conversa_id` | texto | usado no aviso de handoff |
| `autorizou` + `consentimento_texto` | `true` + frase do cliente | grava consentimento com origem `robo_whatsapp`; `autorizou:true` sem texto → `400` |
| `pediu_parar` | `true` | cliente pediu para não receber mais mensagens: pausa o robô e registra no histórico |

Cliente novo entra com `origem = robo_whatsapp` e `autorizou = false` (até o consentimento). Cada chamada grava um
evento `robo` no histórico ("Robô atualizou o cliente · campos: … · etapa: novo → qualificado").

### `marcar_visita`

```bash
curl -s $URL -H "X-CC-Secret: $SEG" -H 'Content-Type: application/json' -d '{
  "acao": "marcar_visita", "phone_number_id": "'$PNI'", "telefone": "5511987654321",
  "quando": "2026-12-20T15:00:00-03:00", "local": "Stand de vendas — R. dos Pinheiros, 1000",
  "lancamento_id": "<uuid opcional, de lancamentos>", "observacao": "Vem com a esposa"
}'
```

```json
{"ok": true, "visita_id": "uuid", "ja_existia": false, "etapa": "visita"}
```

`201` na criação, `200` se a mesma visita (cliente + horário) já existia. Cliente precisa existir
(`salvar_cliente` antes; senão `404`). `lancamento_id` de outro corretor → `400`. Data passada, a menos de 5 min,
a mais de 366 dias ou sem hora → `400`. A etapa vai para `visita` se estava em `novo`/`qualificado`/`frio`.

### Erros

`400` dado inválido (a mensagem diz qual) · `401` não autorizado · `404` número não vinculado / cliente não
encontrado · `405` método · `409` cliente em não contatar · `413` corpo grande · `500` falha interna (detalhe só no
log da função) · `503` função sem `KAPSO_WEBHOOK_SECRET`.

## `kapso-pausar` (chamada pelo app)

`POST /functions/v1/kapso-pausar` com o JWT do corretor: `{"cliente_id":"uuid","pausar":true}` →
`{"ok":true,"robo_pausado":true,"kapso":"nao_configurado"}`.

- O dono é conferido com o JWT do usuário (RLS). Só depois grava `robo_pausado` com a service role.
- Registra evento `robo_pausado` / `robo_retomado` (se houver CHECK de tipos que não os aceite, cai para `robo`).
- CORS só para `ALLOWED_ORIGIN` (padrão: `https://corretor-certo-24ec.onrender.com,http://localhost:5173,http://localhost:4173`).
- **Aviso à Kapso (opcional):** com os secrets `KAPSO_API_KEY` **e** `KAPSO_HANDOFF_URL`, ao pausar faz
  `POST KAPSO_HANDOFF_URL` (o texto `{conversa_id}` na URL é trocado por `clientes.kapso_conversa_id`), header
  `X-API-Key`, corpo `{"reason":"corretor_assumiu","conversation_id":"..."}`, timeout 5 s. Falhar aqui não desfaz a
  pausa (a resposta traz `kapso: "erro_..."`). **Não confirmamos na documentação pública da Kapso um endpoint
  de handoff externo**; a pausa funciona sem isso, pelo `status`. Se usar a API de plataforma, valide o endpoint
  na referência da Kapso antes de configurar.

## Configuração do agente na Kapso

Um agente (ou workflow com nó de agente) por número de corretor. Na Kapso, ferramentas webhook aceitam URL,
método, headers e corpo com variáveis (`{{context.phone_number}}`, `{{vars.*}}`, `${ENV:CHAVE}`) — veja
[agent node](https://docs.kapso.ai/docs/flows/step-types/agent-node) e
[webhook node](https://docs.kapso.ai/docs/flows/step-types/webhook-node).

1. Em variáveis de ambiente da Kapso, crie `CC_SECRET` = segredo (global ou do corretor).
2. Crie 4 ferramentas webhook, todas `POST` para a URL acima, com headers
   `Content-Type: application/json` e `X-CC-Secret: ${ENV:CC_SECRET}`. Coloque o `phone_number_id` **fixo** no
   corpo (a variável de contexto para ele não está documentada) e o telefone por `{{context.phone_number}}`:
   - `cc_status`: `{"acao":"status","phone_number_id":"<PNI>","telefone":"{{context.phone_number}}"}`
   - `cc_lancamentos`: `{"acao":"lancamentos","phone_number_id":"<PNI>"}`
   - `cc_salvar_cliente`: base acima + os campos que o modelo preencher (nome, objetivo, regiao, faixa_valor,
     quartos, fgts, resumo_robo, etapa, autorizou, consentimento_texto, pediu_parar, kapso_conversa_id)
   - `cc_marcar_visita`: base + `quando`, `local`, `lancamento_id`, `observacao`
3. Habilite a ferramenta nativa `handoff_to_human` e, se disponível, `get_whatsapp_context` (traz o ID da
   conversa → `kapso_conversa_id`).
4. Cole o prompt-base abaixo, trocando os dados do corretor.

### Prompt-base sugerido

```text
Você é a assistente virtual de {NOME DO CORRETOR}, corretor(a) de imóveis (CRECI {CRECI}) que trabalha com
lançamentos em São Paulo. Você atende pelo WhatsApp em português do Brasil, com mensagens curtas (até 3 linhas),
simpáticas e sem jargão. Nunca finja ser humana: se perguntarem, diga que é a assistente virtual e que o(a)
{NOME} acompanha a conversa.

REGRA 1 — ANTES DE CADA RESPOSTA chame cc_status. Se vier responder=false, NÃO responda nada ao cliente:
chame handoff_to_human com reason "corretor_assumiu" (ou o motivo recebido) e encerre.

REGRA 2 — PRIVACIDADE (LGPD). Na primeira conversa, depois de entender o que a pessoa procura, pergunte:
"Posso guardar seus dados e te mandar novidades de imóveis por aqui? Você pode pedir para parar quando quiser."
Só se a pessoa disser claramente que sim, chame cc_salvar_cliente com autorizou=true e consentimento_texto =
a frase exata dela. Se disser não, siga o atendimento sem oferecer novidades depois. Se em qualquer momento
pedir para parar/sair/não receber mais, responda uma vez confirmando ("Combinado, não vou mais te mandar
mensagens.") e chame cc_salvar_cliente com pediu_parar=true; depois chame handoff_to_human.

REGRA 3 — QUALIFICAÇÃO. Descubra, um assunto por mensagem e sem parecer formulário:
  1) objetivo (morar ou investir); 2) região/bairros; 3) faixa de valor (ou entrada + parcela);
  4) quantos quartos; 5) se vai usar FGTS; e o nome.
A cada informação nova, chame cc_salvar_cliente com o que souber, um resumo_robo de 1 a 3 frases e
etapa="qualificado" quando tiver objetivo, região e faixa de valor. Nunca invente dados.

REGRA 4 — IMÓVEIS. Para sugerir, chame cc_lancamentos e ofereça no máximo 2 que combinem com região e valor,
com nome, bairro, "a partir de R$ ..." e previsão de entrega. Não prometa preço final, condição de pagamento,
desconto, aprovação de financiamento ou disponibilidade de unidade: diga que o(a) {NOME} confirma.

REGRA 5 — VISITA. Quando a pessoa quiser conhecer, combine dia e horário (seg a sáb, 9h às 18h, salvo
orientação do corretor) e chame cc_marcar_visita com quando no formato 2026-12-20T15:00:00-03:00, o local e o
lancamento_id se souber. Confirme ao cliente só depois de ok=true. Se der erro de data, peça outro horário.

REGRA 6 — LIMITES. Você não fecha venda, não negocia, não envia contrato, não pede documento, CPF, renda
detalhada ou dados bancários. Para proposta, negociação, reclamação, dúvida jurídica ou se o cliente pedir
para falar com o corretor: avise "Vou chamar o(a) {NOME} para falar com você" e chame handoff_to_human.
```

## Como publicar

```bash
supabase link --project-ref tzwrfzgtndarwqbssgtv

# segredos (SUPABASE_URL, SUPABASE_ANON_KEY e SUPABASE_SERVICE_ROLE_KEY já existem nas funções)
supabase secrets set KAPSO_WEBHOOK_SECRET="$(openssl rand -hex 24)"
supabase secrets set ALLOWED_ORIGIN="https://corretor-certo-24ec.onrender.com,http://localhost:5173,http://localhost:4173"
# opcionais
supabase secrets set KAPSO_SO_SEGREDO_CORRETOR=1            # só segredo por corretor (após a migração v2)
supabase secrets set KAPSO_WEBHOOK_HMAC_SECRET="..."        # se usar webhooks assinados da Kapso
supabase secrets set KAPSO_API_KEY="..." KAPSO_HANDOFF_URL="https://.../{conversa_id}/..."

supabase functions deploy kapso-webhook --no-verify-jwt
supabase functions deploy kapso-pausar                       # verify_jwt continua ligado

# vincular o número ao corretor (SQL Editor)
update corretores set kapso_phone_number_id = '<PNI>', robo_ativo = true where id = '<uuid do corretor>';
```

Verificação local de tipos: `npx -y deno check supabase/functions/kapso-webhook/index.ts supabase/functions/kapso-pausar/index.ts`.
Regras puras: `npx vitest run test/webhook-regras.test.js`.

## Checklist de teste (antes de ligar para um cliente real)

- [ ] Sem `KAPSO_WEBHOOK_SECRET`: qualquer chamada → `503`.
- [ ] Sem header / segredo errado → `401`; `GET` → `405`; corpo de 40 KB → `413`.
- [ ] `status` de um telefone desconhecido → `responder:true, cliente_novo:true` (com `robo_ativo = true`).
- [ ] `salvar_cliente` com nome + `etapa:"qualificado"` → cliente aparece no app (Hoje/Funil) com resumo do robô e
      evento no histórico.
- [ ] Mandar `etapa:"novo"` para quem está em `visita` → etapa não muda. Mudar o cliente para `proposta` no app e
      chamar `salvar_cliente` com `etapa:"visita"` → continua `proposta`.
- [ ] `autorizou:true` sem `consentimento_texto` → `400`; com texto → ficha mostra consentimento "robo_whatsapp".
- [ ] Marcar o cliente como "não contatar" no app → `status` devolve `responder:false, motivo:"nao_contatar"` e
      `salvar_cliente` responde `ignorado:true` sem gravar.
- [ ] `marcar_visita` duas vezes com o mesmo horário (uma em `-03:00`, outra em `Z`) → uma visita só
      (`ja_existia:true` na segunda); data passada → `400`.
- [ ] No app, "Pausar robô e assumir" → `status` passa a `responder:false, motivo:"corretor_assumiu"`; evento
      `robo_pausado` no histórico. "Devolver ao robô" → `responder:true`.
- [ ] `kapso-pausar` com o JWT de outro corretor para esse `cliente_id` → `404`.
- [ ] Na Kapso: conversa de teste do seu próprio celular, do "oi" até a visita marcada, e depois o handoff.

## Formulário do corretor → CRM (v3)

- Página: `/formulario.html?t=<corretores.form_token>` (gera o link de cada corretor com o token dele; o token só autoriza o envio do formulário daquele corretor).
- Edge Function `form-corretor` (`--no-verify-jwt`, CORS pelo `ALLOWED_ORIGIN`): grava `corretores.robo_config` (tom, regra de preço, nunca falar, quando assumir, dúvidas, regiões, aviso, horário), atualiza nome/CRECI e insere os lançamentos (`origem = 'formulario'`), desativando os antigos do formulário (não apaga).
- `cc_lancamentos` (kapso-webhook, ação `lancamentos`) devolve os lançamentos ativos + `regras` e `regra_preco`. Preço só sai se a regra permitir: `nao` (padrão) esconde `preco_a_partir` e `condicoes`; `a_partir` mostra `preco_a_partir`; `tabela` mostra também `condicoes` e `link_tabela`.
