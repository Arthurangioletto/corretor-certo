-- Corretor Certo v2 — endurecimento de permissões, trilha LGPD e integridade entre corretores.
-- Migração ADITIVA: só grant/revoke (estreitando), add column, create index/function/trigger.
-- Não altera FKs, não apaga dados, não toca em objetos jarvis.

-- ---------------------------------------------------------------------------
-- 1) Permissões de tabela: o app (authenticated) não trunca, não cria trigger, não referencia.
-- ---------------------------------------------------------------------------
revoke truncate, trigger, references on
  public.corretores, public.lancamentos, public.clientes, public.visitas,
  public.eventos, public.avisos, public.push_inscricoes
from authenticated, anon;

-- anon não usa nenhuma tabela do Corretor Certo (sem login não há dados).
revoke all on
  public.corretores, public.lancamentos, public.clientes, public.visitas,
  public.eventos, public.avisos, public.push_inscricoes
from anon;

-- avisos: o app só marca como lido.
revoke update on public.avisos from authenticated;
grant update (lido) on public.avisos to authenticated;

-- clientes: colunas do robô (resumo_robo, robo_pausado, kapso_conversa_id) só pela service role.
revoke insert on public.clientes from authenticated;
grant insert (id, corretor_id, nome, telefone, origem, objetivo, regiao, faixa_valor, fgts, quartos,
              etapa, autorizou, consentimento_em, consentimento_origem, consentimento_texto,
              ultimo_contato, proximo_followup, tentativas, lancamento_id, observacoes,
              criado_em, atualizado_em)
  on public.clientes to authenticated;
-- UPDATE já é por coluna (sem resumo_robo/robo_pausado/kapso_conversa_id/corretor_id/id/criado_em).

-- eventos: histórico só de inclusão (trilha LGPD).
revoke update, delete on public.eventos from authenticated;

-- ---------------------------------------------------------------------------
-- 2) Segredo do webhook por corretor (ilegível pelo app).
-- ---------------------------------------------------------------------------
alter table public.corretores
  add column if not exists webhook_segredo text not null
  default encode(extensions.gen_random_bytes(24), 'hex');

create unique index if not exists corretores_webhook_segredo_uk on public.corretores (webhook_segredo);

revoke select on public.corretores from authenticated;
grant select (id, user_id, nome, creci, whatsapp, kapso_customer_id, kapso_phone_number_id,
              robo_ativo, avisos_pref, criado_em)
  on public.corretores to authenticated;
-- INSERT/UPDATE já são por coluna e não incluem webhook_segredo.

-- ---------------------------------------------------------------------------
-- 3) Visita idempotente do robô.
-- ---------------------------------------------------------------------------
create unique index if not exists visitas_cliente_quando_uk on public.visitas (cliente_id, quando);

-- ---------------------------------------------------------------------------
-- 4) Origem da operação (para os eventos automáticos).
-- ---------------------------------------------------------------------------
create or replace function public.cc_origem_atual()
returns text
language sql
stable
set search_path = public, pg_temp
as $$
  select case
    when current_user = 'authenticated' then 'app'
    when current_user = 'service_role' then 'servidor'
    else current_user::text
  end
$$;

-- ---------------------------------------------------------------------------
-- 5) Consentimento: carimbo automático + trilha intocável.
-- ---------------------------------------------------------------------------
create or replace function public.cc_clientes_consentimento_antes()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  concedendo boolean;
begin
  if tg_op = 'INSERT' then
    if coalesce(new.autorizou, false) then
      if new.consentimento_em is null or new.consentimento_em > now() then
        new.consentimento_em := now();
      end if;
      new.consentimento_origem := coalesce(nullif(btrim(new.consentimento_origem), ''), public.cc_origem_atual());
    else
      new.autorizou := false;
      new.consentimento_em := null;
      new.consentimento_origem := null;
      new.consentimento_texto := null;
    end if;
    return new;
  end if;

  -- UPDATE
  concedendo := not coalesce(old.autorizou, false) and coalesce(new.autorizou, false);
  if concedendo then
    -- (re)concessão: novo registro de consentimento
    if new.consentimento_em is null
       or new.consentimento_em is not distinct from old.consentimento_em
       or new.consentimento_em > now() then
      new.consentimento_em := now();
    end if;
    if new.consentimento_origem is null
       or btrim(new.consentimento_origem) = ''
       or new.consentimento_origem is not distinct from old.consentimento_origem then
      new.consentimento_origem := public.cc_origem_atual();
    end if;
    if new.consentimento_texto is not distinct from old.consentimento_texto
       and old.consentimento_texto is not null then
      new.consentimento_texto := null;
    end if;
  else
    -- fora de uma concessão, o registro de consentimento não muda (inclusive na revogação,
    -- o registro anterior fica guardado; a revogação vai para eventos).
    if new.consentimento_em is distinct from old.consentimento_em
       or new.consentimento_origem is distinct from old.consentimento_origem
       or new.consentimento_texto is distinct from old.consentimento_texto then
      insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
      values (old.corretor_id, old.id, 'consentimento',
              'Tentativa de alterar o registro de consentimento ignorada (origem: '
              || public.cc_origem_atual() || ').');
      new.consentimento_em := old.consentimento_em;
      new.consentimento_origem := old.consentimento_origem;
      new.consentimento_texto := old.consentimento_texto;
    end if;
  end if;
  new.autorizou := coalesce(new.autorizou, false);
  return new;
end
$$;

create or replace function public.cc_clientes_consentimento_depois()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  origem text := public.cc_origem_atual();
  etapa_antiga text := case when tg_op = 'UPDATE' then old.etapa end;
  aut_antigo boolean := case when tg_op = 'UPDATE' then coalesce(old.autorizou, false) else false end;
begin
  if coalesce(new.autorizou, false) is distinct from aut_antigo then
    if new.autorizou then
      insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
      values (new.corretor_id, new.id, 'consentimento',
        'Consentimento concedido em '
        || to_char(new.consentimento_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
        || ' · origem: ' || coalesce(new.consentimento_origem, origem)
        || coalesce(' · texto: "' || left(new.consentimento_texto, 500) || '"', ''));
    else
      insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
      values (new.corretor_id, new.id, 'consentimento',
        'Consentimento revogado em '
        || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
        || ' · origem: ' || origem
        || ' · registro anterior: '
        || coalesce(to_char(old.consentimento_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'), 'sem data')
        || ' / ' || coalesce(old.consentimento_origem, 'sem origem'));
    end if;
  end if;

  if (new.etapa = 'nao_contatar') is distinct from (coalesce(etapa_antiga, '') = 'nao_contatar') then
    if new.etapa = 'nao_contatar' then
      insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
      values (new.corretor_id, new.id, 'nao_contatar',
        'Marcado como NÃO CONTATAR em '
        || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
        || ' · origem: ' || origem
        || coalesce(' · etapa anterior: ' || etapa_antiga, ''));
    elsif tg_op = 'UPDATE' then
      insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
      values (new.corretor_id, new.id, 'nao_contatar',
        'Saiu de NÃO CONTATAR em '
        || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
        || ' · origem: ' || origem || ' · nova etapa: ' || new.etapa);
    end if;
  end if;
  return null;
end
$$;

create or replace trigger cc_clientes_consentimento_antes
  before insert or update on public.clientes
  for each row execute function public.cc_clientes_consentimento_antes();

create or replace trigger cc_clientes_consentimento_depois
  after insert or update of autorizou, etapa on public.clientes
  for each row execute function public.cc_clientes_consentimento_depois();

-- ---------------------------------------------------------------------------
-- 6) Integridade entre corretores (lançamento/cliente de outro corretor é recusado).
--    SECURITY INVOKER: para o app, o RLS já esconde linhas de outros corretores (=> recusa).
-- ---------------------------------------------------------------------------
create or replace function public.cc_checar_mesmo_corretor()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  dono uuid;
begin
  if tg_table_name = 'clientes' then
    if new.lancamento_id is not null then
      select corretor_id into dono from public.lancamentos where id = new.lancamento_id;
      if dono is distinct from new.corretor_id then
        raise exception 'lançamento não pertence a este corretor' using errcode = '23514';
      end if;
    end if;
  elsif tg_table_name = 'visitas' then
    select corretor_id into dono from public.clientes where id = new.cliente_id;
    if dono is distinct from new.corretor_id then
      raise exception 'cliente não pertence a este corretor' using errcode = '23514';
    end if;
    if new.lancamento_id is not null then
      dono := null;
      select corretor_id into dono from public.lancamentos where id = new.lancamento_id;
      if dono is distinct from new.corretor_id then
        raise exception 'lançamento não pertence a este corretor' using errcode = '23514';
      end if;
    end if;
  end if;
  return new;
end
$$;

create or replace trigger cc_clientes_mesmo_corretor
  before insert or update of lancamento_id, corretor_id on public.clientes
  for each row execute function public.cc_checar_mesmo_corretor();

create or replace trigger cc_visitas_mesmo_corretor
  before insert or update of cliente_id, lancamento_id, corretor_id on public.visitas
  for each row execute function public.cc_checar_mesmo_corretor();

-- ---------------------------------------------------------------------------
-- 7) Exclusão a pedido do titular (LGPD).
-- ---------------------------------------------------------------------------
create or replace function public.excluir_cliente(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_corretor uuid := public.meu_corretor_id();
  n_avisos int; n_eventos int; n_visitas int;
begin
  if v_corretor is null then
    raise exception 'não autorizado' using errcode = '42501';
  end if;
  if p_id is null or not exists (select 1 from public.clientes where id = p_id and corretor_id = v_corretor) then
    raise exception 'cliente não encontrado' using errcode = 'P0002';
  end if;

  delete from public.avisos  where cliente_id = p_id and corretor_id = v_corretor;
  get diagnostics n_avisos = row_count;
  delete from public.eventos where cliente_id = p_id and corretor_id = v_corretor;
  get diagnostics n_eventos = row_count;
  delete from public.visitas where cliente_id = p_id and corretor_id = v_corretor;
  get diagnostics n_visitas = row_count;
  delete from public.clientes where id = p_id and corretor_id = v_corretor;

  -- Registro mínimo, sem dados pessoais, de que houve uma exclusão a pedido do titular.
  insert into public.eventos (corretor_id, cliente_id, tipo, detalhe)
  values (v_corretor, null, 'exclusao_titular',
          'Cliente excluído a pedido do titular (LGPD) em '
          || to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'));

  return jsonb_build_object('ok', true, 'avisos', n_avisos, 'eventos', n_eventos, 'visitas', n_visitas);
end
$$;

-- ---------------------------------------------------------------------------
-- 8) EXECUTE: nada para public/anon; RPC de exclusão só para authenticated.
-- ---------------------------------------------------------------------------
revoke execute on function public.excluir_cliente(uuid) from public, anon;
grant execute on function public.excluir_cliente(uuid) to authenticated, service_role;

revoke execute on function public.gerar_avisos() from public, anon, authenticated;
revoke execute on function public.cc_origem_atual() from public, anon;
grant execute on function public.cc_origem_atual() to authenticated, service_role;
revoke execute on function public.cc_clientes_consentimento_antes() from public, anon, authenticated;
revoke execute on function public.cc_clientes_consentimento_depois() from public, anon, authenticated;
revoke execute on function public.cc_checar_mesmo_corretor() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 9) Quando o robô atualizou o resumo (mostrado na ficha). Gravado só pelo servidor.
-- ---------------------------------------------------------------------------
alter table public.clientes add column if not exists resumo_robo_em timestamptz;
