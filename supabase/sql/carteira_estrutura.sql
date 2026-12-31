-- Estrutura do banco principal: clientes, comercial, agenda, obras e orçamentos (projeto carteira-souza).
-- Retrato tirado do banco em 31/12/2026, sem dados, senhas ou chaves. Serve para remontar o banco e para comparar mudanças.
-- NÃO rode no banco em uso: é para um projeto novo e vazio do Supabase. Mudança feita no banco deve ser refeita aqui.
-- As tabelas coro_* ficam de fora: são de um aplicativo pessoal que está saindo deste banco.
-- O agendamento da baixa automática está em baixa_automatica_agenda.sql.

set check_function_bodies = off;

-- ---------- Extensões ----------
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema public;
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;

-- ---------- Tabelas ----------
create table if not exists public.agenda (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint agenda_pkey PRIMARY KEY (id)
);

create table if not exists public.carteira (
  user_id uuid not null,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone default now() not null,
  criado_em timestamp with time zone default now() not null,
  constraint carteira_pkey PRIMARY KEY (user_id)
);

create table if not exists public.cli_clientes (
  dono uuid not null,
  id text not null,
  dados jsonb not null,
  excluido boolean default false not null,
  atualizado_em timestamp with time zone default now() not null,
  criado_por uuid,
  alterado_por uuid,
  constraint cli_clientes_pkey PRIMARY KEY (dono, id)
);

create table if not exists public.cli_contratos (
  dono uuid not null,
  servico_id text not null,
  dados jsonb not null,
  excluido boolean default false not null,
  atualizado_em timestamp with time zone default now() not null,
  alterado_por uuid,
  constraint cli_contratos_pkey PRIMARY KEY (dono, servico_id)
);

create table if not exists public.cli_servicos (
  dono uuid not null,
  id text not null,
  dados jsonb not null,
  excluido boolean default false not null,
  atualizado_em timestamp with time zone default now() not null,
  criado_por uuid,
  alterado_por uuid,
  constraint cli_servicos_pkey PRIMARY KEY (dono, id)
);

create table if not exists public.clientes (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint clientes_pkey PRIMARY KEY (id)
);

create table if not exists public.comercial (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint comercial_pkey PRIMARY KEY (id)
);

create table if not exists public.equipe (
  dono uuid not null,
  membro uuid not null,
  papel text default 'restrito'::text not null,
  criado timestamp with time zone default now() not null,
  constraint equipe_pkey PRIMARY KEY (dono, membro)
);

create table if not exists public.obras (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint obras_pkey PRIMARY KEY (id)
);

create table if not exists public.orcamentos (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint orcamentos_pkey PRIMARY KEY (id)
);

-- ---------- Ligações entre tabelas ----------
alter table public.agenda add constraint agenda_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.carteira add constraint carteira_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.clientes add constraint clientes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.comercial add constraint comercial_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.obras add constraint obras_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.orcamentos add constraint orcamentos_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ---------- Índices ----------
create index if not exists agenda_grupo_idx ON public.agenda USING btree (grupo);
create index if not exists agenda_sync_idx ON public.agenda USING btree (user_id, servidor_em);
create index if not exists cli_clientes_idx ON public.cli_clientes USING btree (dono, atualizado_em);
create index if not exists cli_servicos_idx ON public.cli_servicos USING btree (dono, atualizado_em);
create index if not exists clientes_grupo_idx ON public.clientes USING btree (grupo);
create index if not exists clientes_sync_idx ON public.clientes USING btree (user_id, servidor_em);
create index if not exists comercial_grupo_idx ON public.comercial USING btree (grupo);
create index if not exists comercial_sync_idx ON public.comercial USING btree (user_id, servidor_em);
create index if not exists obras_grupo_idx ON public.obras USING btree (grupo);
create index if not exists obras_sync_idx ON public.obras USING btree (user_id, servidor_em);
create index if not exists orcamentos_grupo_idx ON public.orcamentos USING btree (grupo);
create index if not exists orcamentos_sync_idx ON public.orcamentos USING btree (user_id, servidor_em);

-- ---------- Funções ----------
CREATE OR REPLACE FUNCTION public.cli_dono()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select e.dono from public.equipe e where e.membro = auth.uid() limit 1), auth.uid());
$function$;

CREATE OR REPLACE FUNCTION public.cli_identidade()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select jsonb_build_object(
    'uid',   auth.uid(),
    'email', (select u.email from auth.users u where u.id = auth.uid()),
    'dono',  public.cli_dono(),
    'papel', public.cli_papel()
  );
$function$;

CREATE OR REPLACE FUNCTION public.cli_papel()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select e.papel from public.equipe e where e.membro = auth.uid() limit 1), 'dono');
$function$;

CREATE OR REPLACE FUNCTION public.marcar_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
  new.servidor_em := clock_timestamp();
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        EXECUTE format('alter table if exists %s enable row level security', cmd.object_identity);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

CREATE OR REPLACE FUNCTION public.sincronizar_lote(p_tabela text, p_lote jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  n integer;
begin
  if p_tabela not in ('clientes', 'comercial', 'agenda', 'obras', 'orcamentos') then
    raise exception 'Tabela inválida: %', p_tabela;
  end if;
  execute format($f$
    insert into public.%I as r (id, user_id, tipo, grupo, dados, atualizado_em, excluido)
    select x ->> 'id',
           auth.uid(),
           x ->> 'tipo',
           x ->> 'grupo',
           coalesce(x -> 'dados', '{}'::jsonb),
           (x ->> 'atualizado_em')::timestamptz,
           coalesce((x ->> 'excluido')::boolean, false)
    from jsonb_array_elements($1) as x
    on conflict (id) do update
      set tipo          = excluded.tipo,
          grupo         = excluded.grupo,
          dados         = excluded.dados,
          atualizado_em = excluded.atualizado_em,
          excluido      = excluded.excluido
      where r.atualizado_em <= excluded.atualizado_em
    $f$, p_tabela)
  using p_lote;
  get diagnostics n = row_count;
  return n;
end
$function$;

-- ---------- Quem pode chamar cada função ----------
revoke all on function cli_dono() from public, anon, authenticated;
grant execute on function cli_dono() to authenticated, service_role;
revoke all on function cli_identidade() from public, anon, authenticated;
grant execute on function cli_identidade() to authenticated, service_role;
revoke all on function cli_papel() from public, anon, authenticated;
grant execute on function cli_papel() to authenticated, service_role;
revoke all on function marcar_servidor() from public, anon, authenticated;
grant execute on function marcar_servidor() to public, anon, authenticated, service_role;
revoke all on function rls_auto_enable() from public, anon, authenticated;
grant execute on function rls_auto_enable() to public, anon, authenticated, service_role;
revoke all on function sincronizar_lote(text,jsonb) from public, anon, authenticated;
grant execute on function sincronizar_lote(text,jsonb) to authenticated, service_role;

-- ---------- Gatilhos ----------
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.agenda FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.clientes FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.comercial FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.obras FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.orcamentos FOR EACH ROW EXECUTE FUNCTION marcar_servidor();

-- ---------- Acesso por linha (RLS) ----------
alter table public.agenda enable row level security;
alter table public.carteira enable row level security;
alter table public.cli_clientes enable row level security;
alter table public.cli_contratos enable row level security;
alter table public.cli_servicos enable row level security;
alter table public.clientes enable row level security;
alter table public.comercial enable row level security;
alter table public.equipe enable row level security;
alter table public.obras enable row level security;
alter table public.orcamentos enable row level security;

-- ---------- Regras de acesso ----------
create policy dono_altera on public.agenda as PERMISSIVE for UPDATE to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy dono_insere on public.agenda as PERMISSIVE for INSERT to authenticated
  with check ((user_id = auth.uid()));

create policy dono_le on public.agenda as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy "dono apaga" on public.carteira as PERMISSIVE for DELETE to public
  using ((auth.uid() = user_id));

create policy "dono atualiza" on public.carteira as PERMISSIVE for UPDATE to public
  using ((auth.uid() = user_id))
  with check ((auth.uid() = user_id));

create policy "dono insere" on public.carteira as PERMISSIVE for INSERT to public
  with check ((auth.uid() = user_id));

create policy "dono le" on public.carteira as PERMISSIVE for SELECT to public
  using ((auth.uid() = user_id));

create policy "cli altera" on public.cli_clientes as PERMISSIVE for UPDATE to public
  using ((dono = ( SELECT cli_dono() AS cli_dono)))
  with check ((dono = ( SELECT cli_dono() AS cli_dono)));

create policy "cli apaga" on public.cli_clientes as PERMISSIVE for DELETE to public
  using ((dono = ( SELECT cli_dono() AS cli_dono)));

create policy "cli insere" on public.cli_clientes as PERMISSIVE for INSERT to public
  with check ((dono = ( SELECT cli_dono() AS cli_dono)));

create policy "cli le" on public.cli_clientes as PERMISSIVE for SELECT to public
  using ((dono = ( SELECT cli_dono() AS cli_dono)));

create policy "ctr dono" on public.cli_contratos as PERMISSIVE for ALL to public
  using (((dono = auth.uid()) AND (( SELECT cli_papel() AS cli_papel) = 'dono'::text)))
  with check (((dono = auth.uid()) AND (( SELECT cli_papel() AS cli_papel) = 'dono'::text)));

create policy "srv altera" on public.cli_servicos as PERMISSIVE for UPDATE to public
  using (((dono = ( SELECT cli_dono() AS cli_dono)) AND ((( SELECT cli_papel() AS cli_papel) = 'dono'::text) OR ((COALESCE((dados ->> 'etapa'::text), 'agendar'::text) <> ALL (ARRAY['aprovado'::text, 'recusado'::text])) AND (NOT (EXISTS ( SELECT 1
   FROM cli_contratos c
  WHERE ((c.dono = cli_servicos.dono) AND (c.servico_id = cli_servicos.id)))))))))
  with check (((dono = ( SELECT cli_dono() AS cli_dono)) AND ((( SELECT cli_papel() AS cli_papel) = 'dono'::text) OR (COALESCE((dados ->> 'etapa'::text), 'agendar'::text) <> ALL (ARRAY['aprovado'::text, 'recusado'::text])))));

create policy "srv apaga" on public.cli_servicos as PERMISSIVE for DELETE to public
  using (((dono = ( SELECT cli_dono() AS cli_dono)) AND ((( SELECT cli_papel() AS cli_papel) = 'dono'::text) OR ((COALESCE((dados ->> 'etapa'::text), 'agendar'::text) <> ALL (ARRAY['aprovado'::text, 'recusado'::text])) AND (NOT (EXISTS ( SELECT 1
   FROM cli_contratos c
  WHERE ((c.dono = cli_servicos.dono) AND (c.servico_id = cli_servicos.id)))))))));

create policy "srv insere" on public.cli_servicos as PERMISSIVE for INSERT to public
  with check (((dono = ( SELECT cli_dono() AS cli_dono)) AND ((( SELECT cli_papel() AS cli_papel) = 'dono'::text) OR (COALESCE((dados ->> 'etapa'::text), 'agendar'::text) <> ALL (ARRAY['aprovado'::text, 'recusado'::text])))));

create policy "srv le" on public.cli_servicos as PERMISSIVE for SELECT to public
  using ((dono = ( SELECT cli_dono() AS cli_dono)));

create policy dono_altera on public.clientes as PERMISSIVE for UPDATE to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy dono_insere on public.clientes as PERMISSIVE for INSERT to authenticated
  with check ((user_id = auth.uid()));

create policy dono_le on public.clientes as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy dono_altera on public.comercial as PERMISSIVE for UPDATE to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy dono_insere on public.comercial as PERMISSIVE for INSERT to authenticated
  with check ((user_id = auth.uid()));

create policy dono_le on public.comercial as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy "dono gerencia" on public.equipe as PERMISSIVE for ALL to public
  using ((auth.uid() = dono))
  with check ((auth.uid() = dono));

create policy "membro consulta" on public.equipe as PERMISSIVE for SELECT to public
  using ((auth.uid() = membro));

create policy dono_altera on public.obras as PERMISSIVE for UPDATE to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy dono_insere on public.obras as PERMISSIVE for INSERT to authenticated
  with check ((user_id = auth.uid()));

create policy dono_le on public.obras as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy dono_altera on public.orcamentos as PERMISSIVE for UPDATE to authenticated
  using ((user_id = auth.uid()))
  with check ((user_id = auth.uid()));

create policy dono_insere on public.orcamentos as PERMISSIVE for INSERT to authenticated
  with check ((user_id = auth.uid()));

create policy dono_le on public.orcamentos as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

-- ---------- Permissões das tabelas ----------
revoke all on table public.agenda from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.agenda to authenticated;
revoke all on table public.carteira from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.carteira to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.carteira to authenticated;
revoke all on table public.cli_clientes from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_clientes to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_clientes to authenticated;
revoke all on table public.cli_contratos from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_contratos to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_contratos to authenticated;
revoke all on table public.cli_servicos from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_servicos to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.cli_servicos to authenticated;
revoke all on table public.clientes from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.clientes to authenticated;
revoke all on table public.comercial from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.comercial to authenticated;
revoke all on table public.equipe from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.equipe to anon;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.equipe to authenticated;
revoke all on table public.obras from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.obras to authenticated;
revoke all on table public.orcamentos from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.orcamentos to authenticated;

-- ---------- Gatilhos de evento ----------
create event trigger ensure_rls on ddl_command_end when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO') execute function rls_auto_enable();
