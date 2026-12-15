-- Formulário do corretor -> CRM. Sem apagar nada: lançamentos antigos do formulário ficam inativos.
alter table public.corretores
  add column if not exists form_token text,
  add column if not exists robo_config jsonb not null default '{}'::jsonb,
  add column if not exists form_enviado_em timestamptz;

update public.corretores
   set form_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 where form_token is null;

create unique index if not exists corretores_form_token_uk on public.corretores (form_token);

alter table public.lancamentos
  add column if not exists origem text,
  add column if not exists condicoes text;

comment on column public.corretores.form_token is 'Segredo do link do formulário do corretor; só dá acesso ao envio do formulário dele.';
comment on column public.corretores.robo_config is 'Regras do robô vindas do formulário: tom, preco, nunca, assumir, duvidas, regioes, aviso, horario, pasta, checklist.';
comment on column public.lancamentos.condicoes is 'Texto livre de preço/entrada/condições. O robô só recebe se a regra de preço permitir.';
