-- Quando o corretor Paiva entrar pela primeira vez com o e-mail dele (código por e-mail),
-- liga esse acesso à linha dele em corretores (robô + clientes já cadastrados).
create or replace function public.cc_vincular_corretor_por_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if lower(new.email) = 'perezimoveis866@gmail.com' then
      update public.corretores set user_id = new.id where nome like 'Paiva%';
    end if;
  exception when others then
    null;
  end;
  return new;
end $$;
drop trigger if exists cc_vincular_corretor_por_email on auth.users;
create trigger cc_vincular_corretor_por_email after insert on auth.users
  for each row execute function public.cc_vincular_corretor_por_email();
