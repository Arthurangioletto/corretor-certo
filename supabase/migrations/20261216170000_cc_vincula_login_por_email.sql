-- Cada corretor tem um e-mail; quem entra com esse e-mail (confirmado) e ligado ao corretor e ao robo dele.
alter table public.corretores add column if not exists email text;
create unique index if not exists corretores_email_uk on public.corretores (lower(email)) where email is not null;
update public.corretores set email = 'perezimoveis866@gmail.com' where nome like 'Paiva%' and email is null;

create or replace function public.cc_vincular_corretor_por_email()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.email_confirmed_at is not null then
    begin
      update public.corretores set user_id = new.id
       where lower(email) = lower(new.email) and user_id is null;
    exception when others then
      null;
    end;
  end if;
  return new;
end $$;
revoke all on function public.cc_vincular_corretor_por_email() from public, anon, authenticated;

drop trigger if exists cc_vincular_corretor_por_email on auth.users;
create trigger cc_vincular_corretor_por_email
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.cc_vincular_corretor_por_email();
