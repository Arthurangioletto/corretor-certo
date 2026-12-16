-- v4: aviso quando o robô qualifica um lead + manutenção apontada pelo advisor do Supabase.

-- 1) Aviso "Lead qualificado" (o app já tem o ícone e a preferência; faltava gerar o aviso).
create or replace function public.cc_aviso_qualificado() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    if new.etapa = 'qualificado' and (tg_op = 'INSERT' or old.etapa is distinct from new.etapa) then
      insert into public.avisos(corretor_id, tipo, titulo, corpo, cliente_id, chave)
      select new.corretor_id, 'qualificado',
             'Lead qualificado: ' || coalesce(new.nome, new.telefone),
             trim(both ' ·' from concat_ws(' · ', new.regiao,
               case when new.quartos is not null then new.quartos || ' dorm.' end,
               case when new.autorizou then 'autorizou contato' end)) || '. Chame no WhatsApp.',
             new.id, 'qualificado:' || new.id
      from public.corretores k
      where k.id = new.corretor_id and coalesce((k.avisos_pref->>'qualificado')::boolean, true)
      on conflict do nothing;
    end if;
  exception when others then
    null; -- nunca impede o robô de salvar o cliente
  end;
  return new;
end $$;
revoke execute on function public.cc_aviso_qualificado() from public, anon, authenticated;
drop trigger if exists cc_aviso_qualificado on public.clientes;
create trigger cc_aviso_qualificado after insert or update of etapa on public.clientes
  for each row execute function public.cc_aviso_qualificado();

-- 2) A função que liga o e-mail do Paiva não precisa ser chamável pela API.
revoke execute on function public.cc_vincular_corretor_por_email() from public, anon, authenticated;

-- 3) Política de corretores: avalia auth.uid() uma vez por consulta, não por linha.
alter policy dono on public.corretores using (user_id = (select auth.uid()));

-- 4) Índices duplicados (iguais a outros que ficam) e índices que faltavam nas chaves estrangeiras.
drop index if exists public.clientes_followup_idx;
drop index if exists public.visitas_quando_idx;
drop index if exists public.clientes_corretor_telefone_uk;
create index if not exists avisos_cliente_id_idx on public.avisos(cliente_id);
create index if not exists clientes_lancamento_id_idx on public.clientes(lancamento_id);
create index if not exists eventos_corretor_id_idx on public.eventos(corretor_id);
create index if not exists lancamentos_corretor_id_idx on public.lancamentos(corretor_id);
create index if not exists push_inscricoes_corretor_id_idx on public.push_inscricoes(corretor_id);
create index if not exists visitas_cliente_id_idx on public.visitas(cliente_id);
create index if not exists visitas_lancamento_id_idx on public.visitas(lancamento_id);
