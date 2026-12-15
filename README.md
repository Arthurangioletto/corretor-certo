# Corretor Certo

CRM no celular para **corretor autônomo de lançamentos em São Paulo**. É um PWA (instala na tela inicial),
com o WhatsApp no centro e um robô de atendimento opcional (Kapso, API oficial da Meta) que qualifica o lead e
marca visita sozinho.

**O app nunca envia mensagem sozinho:** todo contato abre o WhatsApp do próprio corretor (`wa.me`) com o texto
pronto e editável.

## Telas

| Tela | Rota | O que faz |
|---|---|---|
| Hoje | `#/hoje` | Visitas do dia (lembrete pronto, "realizada"/"faltou"), follow-ups vencidos ("tentativa X de 7"), qualificados pelo robô primeiro |
| Funil | `#/funil` | Colunas por etapa (novo → qualificado → visita → proposta → vendido/perdido, frio, não contatar) |
| Agenda | `#/agenda` | Visitas dos próximos 30 dias, marcar e confirmar pelo WhatsApp |
| Clientes | `#/clientes`, `#/clientes/:id` | Busca, ficha com resumo do robô, consentimento, histórico, pausar/devolver robô, exportar CSV, excluir a pedido do titular |
| Reativação | `#/reativacao` | Fila cartão a cartão com limite diário; importa .xlsx/.csv/texto colado; sem consentimento só pede permissão |
| Lançamentos | `#/lancamentos` | Tabela com validade, book, links (Órulo/Apto/Drive), parceria, comissão e "imóvel novo × clientes que combinam" |
| Minha conta | `#/conta` | Dados do corretor, avisos, tema, robô |

## Stack

- **Front:** Vite + JavaScript puro (módulos ES), `@supabase/supabase-js@2`, ícones `lucide`, `xlsx` sob demanda.
  Mobile-first (390 px), tema claro/escuro (`docs/design.md`).
- **Back:** Supabase (Postgres com RLS, Auth por código no e-mail, Edge Functions em Deno).
- **Robô:** Kapso (agente de WhatsApp) → Edge Function `kapso-webhook`.
- **Hospedagem:** Render, Static Site gratuito (`render.yaml`).
- **Testes:** Vitest.

## Rodar localmente

```bash
npm i
npm run dev          # http://localhost:5173
# modo demonstração, sem login e com dados fictícios em memória:
# http://localhost:5173/?demo=1   (ou botão "Ver demonstração" no login)
npm run build && npm run preview   # http://localhost:4173 (build de produção + service worker)
```

A configuração pública fica em `src/config.js` (URL do Supabase e chave **publishable/anon**).

## Testes

```bash
npm test                                   # todos (vitest run)
npx vitest run test/webhook-regras.test.js # regras do robô (telefone, funil, visita, payload)
npm run check:secrets                      # depois do build: falha se houver chave secreta em dist/
npx -y deno check supabase/functions/kapso-webhook/index.ts supabase/functions/kapso-pausar/index.ts
```

## Deploy

Resumo (detalhes em [`docs/DEPLOY.md`](docs/DEPLOY.md)):

1. Render → New → Blueprint → este repositório (`render.yaml`).
2. Supabase Auth: template de e-mail com `{{ .Token }}`, Site URL/Redirect URLs com a URL do Render,
   cadastro aberto desligado no piloto.
3. Aplicar a migração `supabase/migrations/20261215120000_cc_v2_seguranca_lgpd.sql` (pendente).
4. Edge Functions: `kapso-webhook` (`--no-verify-jwt`, secret `KAPSO_WEBHOOK_SECRET`) e `kapso-pausar`
   (JWT, secret `ALLOWED_ORIGIN`). Robô: [`docs/kapso-integracao.md`](docs/kapso-integracao.md).

## Estrutura

```
index.html                 casca do app (fontes, manifest, theme-color)
src/
  main.js                  tema, login, roteador por hash
  config.js                URL do Supabase + chave anon (pública)
  data/                    api.js (interface única), supabase.js (real), mock.js (demo)
  lib/                     util, mensagens, match, planilha, icons
  screens/                 uma tela por arquivo: render(root, ctx)
  styles/                  tokens.css, base.css, components.css
public/
  manifest.webmanifest     PWA (atalhos Hoje/Agenda/Clientes)
  sw.js                    service worker: só a casca do app, nunca dados
  privacidade.html         política de privacidade (LGPD)
  icons/  robots.txt
supabase/
  migrations/              SQL (aditivo)
  functions/kapso-webhook/ index.ts (Deno) + regras.ts (lógica pura, testada)
  functions/kapso-pausar/  index.ts (Deno)
test/                      vitest
scripts/check-secrets.mjs  trava o build se vazar segredo
docs/                      ARQUITETURA, design, DEPLOY, kapso-integracao
render.yaml                Blueprint do Render
```

## Segurança

- **Só a chave anon/publishable vai para o navegador.** Quem protege os dados é o **RLS**: toda tabela filtra por
  `corretor_id = meu_corretor_id()`; um corretor não lê nem altera dados de outro; `anon` não acessa nada.
- Grants por coluna: o app não grava colunas do robô (`resumo_robo`, `robo_pausado`, `kapso_conversa_id`) nem lê
  `webhook_segredo`. Essas gravações passam pelas Edge Functions com a service role, depois de checar o dono.
- `kapso-webhook`: fail-closed (sem segredo configurado → 503), segredo comparado em tempo constante, segredo por
  corretor após a migração v2, HMAC opcional, corpo ≤ 32 KB, erros sem detalhes internos.
- `kapso-pausar`: exige JWT, confere o dono via RLS, CORS restrito a `ALLOWED_ORIGIN`.
- Site: CSP sem scripts de terceiros, HSTS, `X-Frame-Options: DENY`, `nosniff`, `Permissions-Policy`.
- Service worker nunca guarda respostas do Supabase nem requisições que não sejam GET.
- `npm run check:secrets` no build barra `service_role`/`sb_secret_` no bundle.

## LGPD

- O **corretor é o controlador** dos dados dos clientes; o Corretor Certo é **operador**. Suboperadores:
  Supabase, Render, Kapso/Meta (só com o robô), Google Fonts. Política em `public/privacidade.html` — faltam
  **[RAZÃO SOCIAL]**, **[CNPJ]** e **[E-MAIL DO ENCARREGADO]** e revisão jurídica.
- Consentimento com prova (data, origem, texto). Sem consentimento, o app só permite pedir permissão; importação
  de planilha entra como "não autorizado".
- "Não contatar" tira o cliente de todas as filas e o robô para de responder.
- Exclusão a pedido do titular apaga cliente, visitas, histórico e avisos (fica só um registro sem dados pessoais).
- Exportação em CSV dos dados do corretor (não prende os dados).
