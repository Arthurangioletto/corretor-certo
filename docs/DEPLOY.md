# Deploy do Corretor Certo

Três partes: o **site** (PWA estático no Render), o **Supabase** (banco, login e Edge Functions, projeto
`tzwrfzgtndarwqbssgtv`) e, quando houver o primeiro cliente, o **robô na Kapso** (`docs/kapso-integracao.md`).

## 1. Site no Render (Static Site gratuito)

### Opção A — Blueprint (recomendado)

1. Suba o repositório no GitHub (`main`).
2. Render → **New → Blueprint** → escolha o repositório. O `render.yaml` cria o serviço `corretor-certo`:
   - build: `npm ci && npm test && npm run build && npm run check:secrets` (falha se algum teste quebrar ou se
     aparecer chave secreta do Supabase em `dist/`);
   - publica `./dist`; Node 22 (`NODE_VERSION`); deploy a cada commit na `main`; sem previews de PR;
   - rewrite `/* → /index.html`; cabeçalhos de segurança (CSP, HSTS, `X-Frame-Options: DENY`, `nosniff`,
     `Referrer-Policy`, `Permissions-Policy`); cache `immutable` em `/assets/*` e `no-cache` em `/`,
     `/index.html`, `/sw.js` e no manifest.
3. A URL fica `https://corretor-certo-24ec.onrender.com` (se o nome estiver ocupado, o Render acrescenta um sufixo:
   ajuste `ALLOWED_ORIGIN` e o Supabase Auth com a URL real).

### Opção B — Static Site manual

New → **Static Site** → repositório → Build Command `npm ci && npm test && npm run build && npm run check:secrets`,
Publish Directory `dist`, variável `NODE_VERSION=22`. Em **Redirects/Rewrites**: `/*` → `/index.html` (Rewrite).
Em **Headers**: copie os do `render.yaml`.

### CSP — o que ela permite

`script-src 'self'` (sem scripts inline nem de CDN), estilos próprios + Google Fonts, `connect-src` só para o
próprio site, `https://tzwrfzgtndarwqbssgtv.supabase.co` (+ `wss://` do Realtime) e Google Fonts (o service
worker baixa as fontes com `fetch`). Se trocar de projeto Supabase ou usar domínio próprio, atualize a CSP no
`render.yaml`. Os links `https://wa.me/...` são navegação e não dependem da CSP.

## 2. Supabase Auth

Authentication →

- **Email Templates → Magic Link** (e **Confirm signup**): o app pede o **código de 6 dígitos**, porque o link
  mágico abre no Safari e não entra no PWA instalado no iPhone. Exemplo de corpo:

  ```html
  <h2>Seu código do Corretor Certo</h2>
  <p>Digite este código no app: <strong style="font-size:24px;letter-spacing:4px">{{ .Token }}</strong></p>
  <p>Ele vale por alguns minutos. Se não foi você, ignore este e-mail.</p>
  ```

- **URL Configuration**: Site URL = `https://corretor-certo-24ec.onrender.com`; Redirect URLs =
  `https://corretor-certo-24ec.onrender.com/**`, `http://localhost:5173/**`, `http://localhost:4173/**`.
- **Providers → Email**: para o piloto fechado, **desligue "Allow new users to sign up"** e convide os
  corretores em Authentication → Users → **Invite user**. Mantenha "Confirm email" ligado.
- **Rate limits / SMTP**: o SMTP padrão do Supabase manda poucos e-mails por hora; antes de abrir para mais
  corretores configure um SMTP próprio (Project Settings → Auth → SMTP).

## 3. Migração pendente (v2 — segurança e LGPD)

`supabase/migrations/20261215120000_cc_v2_seguranca_lgpd.sql` ainda **não** foi aplicada (o Supabase pede
confirmação humana). Ela é aditiva: estreita grants, cria `corretores.webhook_segredo` (segredo do webhook por
corretor, ilegível pelo app), `clientes.resumo_robo_em`, índice único de visita (`cliente_id, quando`), triggers
de trilha de consentimento/"não contatar", checagem de corretor em visitas/clientes e a RPC `excluir_cliente`.

Como aplicar:

1. Supabase → **SQL Editor → New query**.
2. Cole o arquivo inteiro e clique **Run**. Para garantir tudo-ou-nada, envolva o conteúdo em `begin;` … `commit;`
   (os comandos usam `if not exists`/`create or replace`, então rodar de novo não estraga nada).
   Ou, com a CLI: `supabase link --project-ref tzwrfzgtndarwqbssgtv && supabase db push`.
3. Confira:

   ```sql
   select column_name from information_schema.columns
    where table_schema = 'public' and table_name in ('corretores','clientes')
      and column_name in ('webhook_segredo','resumo_robo_em');          -- 2 linhas
   select indexname from pg_indexes where indexname = 'visitas_cliente_quando_uk'; -- 1 linha
   ```

   Se o índice único falhar por visitas duplicadas já existentes, liste-as com
   `select cliente_id, quando, count(*) from visitas group by 1,2 having count(*) > 1;`, resolva e rode de novo.

As Edge Functions funcionam **com e sem** a migração: sem ela, o webhook aceita só o segredo global e grava sem
`resumo_robo_em`.

## 4. Edge Functions e segredos

| Função | JWT | Publicar |
|---|---|---|
| `kapso-webhook` | **não** (autentica por `X-CC-Secret`/HMAC) | `supabase functions deploy kapso-webhook --no-verify-jwt` |
| `kapso-pausar` | **sim** (JWT do corretor + RLS) | `supabase functions deploy kapso-pausar` |

Segredos (`supabase secrets set NOME=valor` ou Dashboard → Edge Functions → Secrets). `SUPABASE_URL`,
`SUPABASE_ANON_KEY` e `SUPABASE_SERVICE_ROLE_KEY` já vêm prontos nas funções.

| Segredo | Função | Obrigatório | Para quê |
|---|---|---|---|
| `KAPSO_WEBHOOK_SECRET` | webhook | **sim** (≥ 16 caracteres; sem ele → 503) | segredo global do `X-CC-Secret` |
| `KAPSO_SO_SEGREDO_CORRETOR` | webhook | não | `1` = só aceita `corretores.webhook_segredo` (após a v2) |
| `KAPSO_WEBHOOK_HMAC_SECRET` | webhook | não | valida `X-Webhook-Signature` (HMAC-SHA256 hex) |
| `ALLOWED_ORIGIN` | pausar | recomendado | origens do app, separadas por vírgula |
| `KAPSO_API_KEY` + `KAPSO_HANDOFF_URL` | pausar | não | aviso imediato de handoff à Kapso (best-effort) |

Gerar um segredo: `openssl rand -hex 24`.

## 5. Depois do deploy

- Abra a URL no celular → login com código → instale (iPhone: Safari → Compartilhar → Adicionar à Tela de
  Início; Android: Chrome → Instalar app).
- Teste `?demo=1` (dados fictícios em memória, sem login).
- Nos cabeçalhos (`curl -sI https://corretor-certo-24ec.onrender.com/`) confira CSP, HSTS e `Cache-Control: no-cache`.
- Atualizações do app: o service worker busca o HTML pela rede primeiro, então um deploy novo aparece na
  próxima abertura com internet. Ao mudar o próprio `public/sw.js`, troque a constante `VERSAO`.
