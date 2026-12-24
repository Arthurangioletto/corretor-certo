-- Checklist de documentos do cliente (perfil de renda + o que já chegou). Aditiva: não muda nada existente.
alter table public.clientes add column if not exists documentos jsonb not null default '{}'::jsonb;
comment on column public.clientes.documentos is 'Checklist de documentos: {perfil, casado, ok:[ids]}. Preenchido pelo corretor no app.';

-- O UPDATE em clientes é liberado coluna a coluna (migração v2): a nova coluna precisa do próprio grant.
-- A linha continua protegida pelo RLS (cada corretor só enxerga e altera os seus clientes).
grant update (documentos) on public.clientes to authenticated;
