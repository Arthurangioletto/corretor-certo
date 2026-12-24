-- Negócio do cliente: etapa do financiamento, valor do imóvel, comissão e previsão (painel "Meu mês"). Aditiva.
alter table public.clientes add column if not exists negocio jsonb not null default '{}'::jsonb;
comment on column public.clientes.negocio is 'Negócio: {fin, valor, comissao_pct, split_pct, previsao:"AAAA-MM"}. Preenchido pelo corretor no app.';
-- UPDATE em clientes é por coluna (migração v2): a coluna nova precisa do próprio grant. O RLS continua valendo.
grant update (negocio) on public.clientes to authenticated;
