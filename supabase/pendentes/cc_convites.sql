-- Entrada só por convite, e quem confirma o e-mail nunca herda uma senha criada por outra pessoa.

-- Quem pode convidar (dono do produto). Sem acesso pela API: só as funções abaixo leem.
create table if not exists public.cc_admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.cc_admins enable row level security;
revoke all on public.cc_admins from anon, authenticated;
insert into public.cc_admins(user_id)
  select id from auth.users where lower(email) = 'arthurangioletto@gmail.com' and email_confirmed_at is not null
  on conflict do nothing;

-- 1) Só cria usuário se o e-mail foi convidado (existe em corretores.email).
create or replace function public.cc_so_convidado() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if new.email is null or not exists (select 1 from public.corretores c where lower(c.email) = lower(new.email)) then
    raise exception 'cc_sem_convite' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists cc_so_convidado on auth.users;
create trigger cc_so_convidado before insert on auth.users for each row execute function public.cc_so_convidado();

-- 2) Na primeira confirmação do e-mail, apaga a senha definida antes: ela pode ser de um terceiro.
--    O dono do e-mail entra pelo link e cria a senha dele no app.
create or replace function public.cc_limpar_senha_previa() returns trigger
language plpgsql security definer set search_path to '' as $$
begin
  if old.email_confirmed_at is null and new.email_confirmed_at is not null then
    new.encrypted_password := '';
  end if;
  return new;
end $$;
drop trigger if exists cc_limpar_senha_previa on auth.users;
create trigger cc_limpar_senha_previa before update of email_confirmed_at on auth.users for each row execute function public.cc_limpar_senha_previa();

-- 3) Convites pelo app. O dono vê nome, e-mail e se entrou; nunca clientes de outro corretor.
create or replace function public.cc_sou_admin() returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.cc_admins where user_id = auth.uid())
$$;
create or replace function public.cc_convidar(p_email text, p_nome text) returns void
language plpgsql security definer set search_path to '' as $$
declare v_email text := lower(trim(p_email)); v_nome text := left(trim(p_nome), 120);
begin
  if not public.cc_sou_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 200 then raise exception 'e-mail inválido' using errcode = '22023'; end if;
  if coalesce(v_nome, '') = '' then raise exception 'nome obrigatório' using errcode = '22023'; end if;
  insert into public.corretores(nome, email, robo_ativo) values (v_nome, v_email, false);
end $$;
create or replace function public.cc_convites() returns table(nome text, email text, entrou boolean, criado_em timestamptz)
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.cc_sou_admin() then raise exception 'sem permissão' using errcode = '42501'; end if;
  return query select c.nome, c.email, c.user_id is not null, c.criado_em from public.corretores c where c.email is not null order by c.criado_em desc;
end $$;
revoke all on function public.cc_so_convidado(), public.cc_limpar_senha_previa(), public.cc_sou_admin(), public.cc_convidar(text, text), public.cc_convites() from public, anon, authenticated;
grant execute on function public.cc_sou_admin(), public.cc_convidar(text, text), public.cc_convites() to authenticated;
