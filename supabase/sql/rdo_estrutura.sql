-- Estrutura do banco do Diário de obra, da Área do cliente e da Fiscalização (projeto RDO).
-- Retrato tirado do banco em 31/12/2026, sem dados, senhas ou chaves. Serve para remontar o banco e para comparar mudanças.
-- NÃO rode no banco em uso: é para um projeto novo e vazio do Supabase. Mudança feita no banco deve ser refeita aqui.
-- A chave da rotina de baixa e quem é o dono ficam só no banco: as tabelas rotina_chave e rdo_dono voltam vazias.

set check_function_bodies = off;

-- ---------- Extensões ----------
create extension if not exists pg_stat_statements with schema extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists supabase_vault with schema vault;
create extension if not exists "uuid-ossp" with schema extensions;

-- ---------- Tabelas ----------
create table if not exists public.aprovacoes (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint aprovacoes_pkey PRIMARY KEY (id)
);

create table if not exists public.diarios (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint diarios_pkey PRIMARY KEY (id)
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

create table if not exists public.ocorrencias (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint ocorrencias_pkey PRIMARY KEY (id)
);

create table if not exists public.portal (
  id text not null,
  user_id uuid default auth.uid() not null,
  tipo text not null,
  grupo text,
  dados jsonb default '{}'::jsonb not null,
  atualizado_em timestamp with time zone not null,
  excluido boolean default false not null,
  servidor_em timestamp with time zone default now() not null,
  constraint portal_pkey PRIMARY KEY (id)
);

create table if not exists public.portal_falhas (
  quando timestamp with time zone default now() not null,
  origem text not null
);

create table if not exists public.rdo_acessos (
  id uuid default gen_random_uuid() not null,
  uid uuid,
  usuario text not null,
  email text not null,
  nome text default ''::text not null,
  funcao text default ''::text not null,
  registro text default ''::text not null,
  perfil text not null,
  obras text[] default '{}'::text[] not null,
  ativo boolean default true not null,
  assinatura text default ''::text not null,
  criado_em timestamp with time zone default now() not null,
  atualizado_em timestamp with time zone default now() not null,
  ultimo_acesso timestamp with time zone,
  clientes text[] default '{}'::text[] not null,
  fiscal text[] default '{}'::text[] not null,
  constraint rdo_acessos_email_key UNIQUE (email),
  constraint rdo_acessos_uid_key UNIQUE (uid),
  constraint rdo_acessos_usuario_key UNIQUE (usuario),
  constraint rdo_acessos_pkey PRIMARY KEY (id),
  constraint rdo_acessos_perfil_check CHECK ((perfil = ANY (ARRAY['engenharia'::text, 'cliente'::text, 'construtora'::text, 'condominio'::text])))
);

create table if not exists public.rdo_dono (
  uid uuid not null,
  unico boolean default true not null,
  constraint rdo_dono_unico_key UNIQUE (unico),
  constraint rdo_dono_pkey PRIMARY KEY (uid),
  constraint rdo_dono_unico_check CHECK (unico)
);

create table if not exists public.rotina_chave (
  nome text not null,
  sha256 text not null,
  constraint rotina_chave_pkey PRIMARY KEY (nome)
);

-- ---------- Ligações entre tabelas ----------
alter table public.aprovacoes add constraint aprovacoes_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.diarios add constraint diarios_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.obras add constraint obras_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.ocorrencias add constraint ocorrencias_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.portal add constraint portal_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.rdo_acessos add constraint rdo_acessos_uid_fkey FOREIGN KEY (uid) REFERENCES auth.users(id) ON DELETE SET NULL;
alter table public.rdo_dono add constraint rdo_dono_uid_fkey FOREIGN KEY (uid) REFERENCES auth.users(id) ON DELETE CASCADE;

-- ---------- Índices ----------
create index if not exists aprovacoes_grupo_idx ON public.aprovacoes USING btree (grupo);
create index if not exists aprovacoes_sync_idx ON public.aprovacoes USING btree (user_id, servidor_em);
create index if not exists diarios_grupo_idx ON public.diarios USING btree (grupo);
create index if not exists diarios_sync_idx ON public.diarios USING btree (user_id, servidor_em);
create index if not exists obras_grupo_idx ON public.obras USING btree (grupo);
create index if not exists obras_sync_idx ON public.obras USING btree (user_id, servidor_em);
create index if not exists ocorrencias_grupo_idx ON public.ocorrencias USING btree (grupo);
create index if not exists ocorrencias_sync_idx ON public.ocorrencias USING btree (user_id, servidor_em);
create index if not exists portal_falhas_idx ON public.portal_falhas USING btree (origem, quando);
create index if not exists portal_grupo_idx ON public.portal USING btree (grupo);
create index if not exists portal_sync_idx ON public.portal USING btree (user_id, servidor_em);

-- ---------- Funções ----------
CREATE OR REPLACE FUNCTION public.assin_verificar(p_codigo text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_strip_nulls(jsonb_build_object(
           'codigo',       p.id,
           'doc',          p.dados -> 'doc',
           'nome',         p.dados -> 'nome',
           'paginas',      p.dados -> 'paginas',
           'pagAssin',     p.dados -> 'pagAssin',
           'signatario',   p.dados -> 'signatario',
           'registro',     p.dados -> 'registro',
           'cargo',        p.dados -> 'cargo',
           'em',           p.dados -> 'em',
           'hashOriginal', p.dados -> 'hashOriginal',
           'hashAssinado', p.dados -> 'hashAssinado',
           'drive',        case when p.dados -> 'drive' ->> 'id' is not null
                                then jsonb_build_object('id', p.dados -> 'drive' ->> 'id') end,
           'rel',          p.dados -> 'rel',
           'cancelado',    p.dados -> 'cancelado'))
    from public.portal p
   where p.id = upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'))
     and length(p.id) = 10
     and p.tipo = 'assinatura'
     and not p.excluido
     and p.user_id = (select d.uid from public.rdo_dono d limit 1)
$function$;

CREATE OR REPLACE FUNCTION public.baixa_gravar(p_chave text, p_id text, p_em timestamp with time zone, p_financeiro jsonb, p_estrutura jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.rotina_confere(p_chave) then raise exception 'chave recusada' using errcode = '42501'; end if;
  update public.portal s set
    dados = s.dados || jsonb_build_object('financeiro', p_financeiro)
      || case when p_estrutura is null then '{}'::jsonb else jsonb_build_object('estrutura', p_estrutura) end,
    -- em milissegundos, como o portal grava
    atualizado_em = date_trunc('milliseconds', greatest(clock_timestamp(), s.atualizado_em + interval '2 milliseconds'))
  where s.id = p_id and s.tipo = 'servico' and not s.excluido and s.atualizado_em = p_em
    and coalesce(s.dados->>'contratoId', '') <> '';
  return found;
end $function$;

CREATE OR REPLACE FUNCTION public.baixa_ler(p_chave text, p_contratos text[])
 RETURNS TABLE(id text, contrato_id text, financeiro jsonb, estrutura jsonb, atualizado_em timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.rotina_confere(p_chave) then raise exception 'chave recusada' using errcode = '42501'; end if;
  return query select s.id, s.dados->>'contratoId', s.dados->'financeiro', s.dados->'estrutura', s.atualizado_em
    from public.portal s where s.tipo = 'servico' and not s.excluido and s.dados->>'contratoId' = any (p_contratos);
end $function$;

CREATE OR REPLACE FUNCTION public.fis_area()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dono uuid := (select uid from rdo_dono limit 1);
  a rdo_acessos;
begin
  select * into a from rdo_acessos where uid = auth.uid() and ativo and perfil in ('construtora', 'condominio');
  if not found then return jsonb_build_object('obras', '[]'::jsonb); end if;
  return jsonb_build_object(
    'eu', jsonb_build_object('perfil', a.perfil, 'nome', a.nome, 'empresa', a.funcao, 'usuario', a.usuario),
    'obras', coalesce((
      select jsonb_agg(jsonb_build_object('id', o.id) || (o.dados - 'obs') || jsonb_build_object(
               'ocorrencias', coalesce((select jsonb_agg(jsonb_build_object('id', c.id) || c.dados order by (c.dados ->> 'numero')::int)
                                          from ocorrencias c where c.tipo = 'ocorrencia' and c.grupo = o.id and not c.excluido and c.user_id = v_dono), '[]'::jsonb),
               'movs', coalesce((select jsonb_agg(jsonb_build_object('id', m.id) || m.dados order by m.dados ->> 'em')
                                   from ocorrencias m where m.tipo = 'mov' and m.grupo = o.id and not m.excluido and m.user_id = v_dono), '[]'::jsonb))
             order by o.dados ->> 'nome')
        from ocorrencias o
       where o.tipo = 'obra' and not o.excluido and o.user_id = v_dono and o.id = any (a.fiscal)), '[]'::jsonb));
end
$function$;

create or replace function public.fis_foto_minha(p_path text, p_obra text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_path ~ '^fiscal/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
    and split_part(p_path, '/', 2) = p_obra
    and exists (select 1 from storage.objects o where o.bucket_id = 'rdo-fotos' and o.name = p_path and o.owner_id = (select auth.uid())::text), false)
$$;

CREATE OR REPLACE FUNCTION public.fis_movimento(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dono uuid := (select uid from rdo_dono limit 1);
  a rdo_acessos;
  c ocorrencias;
  v_acao text := coalesce(p ->> 'acao', 'obs');
  v_texto text := left(trim(coalesce(p ->> 'texto', '')), 4000);
  v_assinatura text := left(trim(coalesce(p ->> 'assinatura', '')), 160);
  v_fotos jsonb := '[]'::jsonb;
  v_situacao text;
  v_visitou boolean;
  v_data date;
  v_id text := 'mv' || replace(gen_random_uuid()::text, '-', '');
  f jsonb;
  d jsonb;
begin
  select * into a from rdo_acessos where uid = auth.uid() and ativo and perfil in ('construtora', 'condominio');
  if not found then raise exception 'Este acesso não pode registrar nada na fiscalização.'; end if;
  select * into c from ocorrencias where id = p ->> 'ocorrencia' and tipo = 'ocorrencia' and not excluido and user_id = v_dono;
  if not found or not (c.grupo = any (a.fiscal)) then raise exception 'Ocorrência não encontrada.'; end if;
  -- situação atual: o último registro de etapa; reaberta volta para "visita" (se já houve visita) ou "aberta"
  select m.dados ->> 'acao' into v_situacao from ocorrencias m
   where m.tipo = 'mov' and m.grupo = c.grupo and not m.excluido and m.dados ->> 'ocorrencia' = c.id
     and m.dados ->> 'acao' in ('visita', 'corrigida', 'encerrada', 'reaberta')
   order by m.dados ->> 'em' desc limit 1;
  select exists (select 1 from ocorrencias m where m.tipo = 'mov' and m.grupo = c.grupo and not m.excluido
                  and m.dados ->> 'ocorrencia' = c.id and m.dados ->> 'acao' = 'visita') into v_visitou;
  v_situacao := coalesce(v_situacao, 'aberta');
  if v_situacao = 'reaberta' then v_situacao := case when v_visitou then 'visita' else 'aberta' end; end if;
  if v_situacao = 'encerrada' then raise exception 'A fiscalização já deu baixa nesta ocorrência.'; end if;
  for f in select value from jsonb_array_elements(coalesce(p -> 'fotos', '[]'::jsonb)) loop
    if not fis_foto_minha(f ->> 'path', c.grupo) then raise exception 'Uma das fotos não chegou. Envie de novo.'; end if; if jsonb_array_length(v_fotos) < 12 then
      v_fotos := v_fotos || jsonb_build_array(jsonb_build_object('id', split_part(split_part(f ->> 'path', '/', 4), '.', 1), 'path', f ->> 'path'));
    end if;
  end loop;
  if v_acao = 'visita' then
    if a.perfil <> 'construtora' then raise exception 'Só a construtora registra a visita.'; end if;
    if v_situacao = 'corrigida' then raise exception 'Esta ocorrência já está concluída.'; end if;
    if v_assinatura = '' then raise exception 'Assine com o nome de quem fez a visita.'; end if;
    begin v_data := nullif(p ->> 'dataVisita', '')::date; exception when others then v_data := null; end;
    if v_data is null or v_data > current_date + 1 then raise exception 'Informe a data da visita.'; end if;
  elsif v_acao = 'corrigida' then
    if a.perfil <> 'construtora' then raise exception 'Só a construtora marca a ocorrência como concluída.'; end if;
    if v_situacao = 'corrigida' then raise exception 'Esta ocorrência já está concluída.'; end if;
    if v_situacao <> 'visita' then raise exception 'Registre a visita antes de marcar como concluída.'; end if;
    if v_assinatura = '' then raise exception 'Assine com o nome de quem atesta a conclusão.'; end if;
  elsif v_acao = 'obs' then
    if v_texto = '' and jsonb_array_length(v_fotos) = 0 then raise exception 'Escreva a observação ou anexe uma foto.'; end if;
  else
    raise exception 'Ação inválida.';
  end if;
  d := jsonb_build_object('ocorrencia', c.id, 'acao', v_acao, 'texto', v_texto, 'fotos', v_fotos,
                          'perfil', a.perfil, 'nome', a.nome, 'empresa', a.funcao, 'usuario', a.usuario,
                          'assinatura', case when v_acao in ('visita', 'corrigida') then v_assinatura else '' end,
                          'em', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'));
  if v_acao = 'visita' then d := d || jsonb_build_object('dataVisita', to_char(v_data, 'YYYY-MM-DD')); end if;
  insert into ocorrencias (id, user_id, tipo, grupo, dados, atualizado_em) values (v_id, v_dono, 'mov', c.grupo, d, now());
  return jsonb_build_object('id', v_id) || d;
end
$function$;

CREATE OR REPLACE FUNCTION public.fis_obras_minhas()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select fiscal from rdo_acessos where uid = auth.uid() and ativo and perfil in ('construtora', 'condominio')), '{}'::text[])
$function$;

CREATE OR REPLACE FUNCTION public.marcar_servidor()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  new.servidor_em := clock_timestamp();
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.portal_entrar(p_codigo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  r record;
  v_cfg jsonb;
begin
  select * into r from portal_obra(p_codigo);
  if r.o_erro is not null then return jsonb_build_object('erro', r.o_erro); end if;
  select dados into v_cfg from obras where id = 'config' and user_id = r.o_user;
  return jsonb_build_object(
    'papel', r.o_papel,
    'obra', jsonb_build_object('id', r.o_id) || (r.o_dados - 'acessos' - 'drivePasta'),
    'empresa', coalesce(v_cfg -> 'empresa', '{}'::jsonb),
    'diarios', coalesce((select jsonb_agg(jsonb_build_object('id', d.id) || d.dados order by d.dados ->> 'data', d.dados ->> 'numero')
                           from diarios d
                          where d.grupo = r.o_id and not d.excluido and d.user_id = r.o_user and d.dados ->> 'status' = 'aprovado'), '[]'::jsonb),
    'aprovacoes', '[]'::jsonb
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.portal_obra(p_codigo text, OUT o_id text, OUT o_user uuid, OUT o_dados jsonb, OUT o_papel text, OUT o_erro text)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cod text := upper(regexp_replace(coalesce(p_codigo, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hdr json;
  v_origem text;
begin
  begin v_hdr := nullif(current_setting('request.headers', true), '')::json; exception when others then v_hdr := null; end;
  v_origem := coalesce(v_hdr ->> 'cf-connecting-ip', split_part(v_hdr ->> 'x-forwarded-for', ',', 1), 'geral');
  delete from portal_falhas where quando < now() - interval '1 day';
  if (select count(*) from portal_falhas where origem = v_origem and quando > now() - interval '15 minutes') >= 10 then
    o_erro := 'Muitas tentativas com código errado. Aguarde 15 minutos e tente de novo.';
    return;
  end if;
  if length(v_cod) >= 8 then
    select o.id, o.user_id, o.dados, 'cliente'
      into o_id, o_user, o_dados, o_papel
      from obras o
     where o.tipo = 'obra' and not o.excluido
       and v_cod in (upper(replace(coalesce(o.dados -> 'acessos' ->> 'cliente', ''), '-', '')),
                     upper(replace(coalesce(o.dados -> 'acessos' ->> 'fiscal', ''), '-', '')),
                     upper(replace(coalesce(o.dados -> 'acessos' ->> 'contratante', ''), '-', '')))
     limit 1;
  end if;
  if o_id is null then
    insert into portal_falhas (origem) values (v_origem);
    o_erro := 'Código não encontrado. Confira o código e tente de novo.';
  end if;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_acesso_excluir(p_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_uid uuid;
begin
  if not rdo_eh_dono() then raise exception 'Só o acesso master exclui acessos.'; end if;
  delete from rdo_acessos where id = p_id returning uid into v_uid;
  if v_uid is not null then
    begin delete from auth.users where id = v_uid; exception when others then null; end;
  end if;
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_acesso_salvar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_usuario text := lower(trim(coalesce(p ->> 'usuario', '')));
  v_perfil text := coalesce(p ->> 'perfil', '');
  v_obras text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'obras', '[]'::jsonb)) as x), '{}'::text[]);
  v_clientes text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'clientes', '[]'::jsonb)) as x), '{}'::text[]);
  v_fiscal text[] := coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'fiscal', '[]'::jsonb)) as x), '{}'::text[]);
  v_eh_fiscal boolean := coalesce(p ->> 'perfil', '') in ('construtora', 'condominio');
  a rdo_acessos;
begin
  if not rdo_eh_dono() then raise exception 'Só o acesso master cria e altera acessos.'; end if;
  if v_perfil not in ('engenharia', 'cliente', 'construtora', 'condominio') then raise exception 'Escolha o tipo de acesso.'; end if;
  if v_eh_fiscal then v_obras := '{}'::text[]; v_clientes := '{}'::text[]; else v_fiscal := '{}'::text[]; end if;
  if coalesce(trim(p ->> 'nome'), '') = '' then raise exception 'Informe o nome da pessoa.'; end if;
  if nullif(p ->> 'id', '') is null then
    if v_usuario !~ '^[a-z0-9][a-z0-9._-]{2,29}$' then
      raise exception 'O usuário precisa ter de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado, sem espaço e sem acento.';
    end if;
    if exists (select 1 from rdo_acessos where usuario = v_usuario) then raise exception 'Já existe um acesso com o usuário %.', v_usuario; end if;
    insert into rdo_acessos (usuario, email, nome, funcao, registro, perfil, obras, clientes, fiscal)
    values (v_usuario, 'rdo.' || v_usuario || '@souzaengenharia.com', trim(p ->> 'nome'), trim(coalesce(p ->> 'funcao', '')),
            trim(coalesce(p ->> 'registro', '')), v_perfil, v_obras, case when v_perfil = 'cliente' then v_clientes else '{}'::text[] end, v_fiscal)
    returning * into a;
  else
    update rdo_acessos set
      nome = trim(p ->> 'nome'),
      funcao = trim(coalesce(p ->> 'funcao', '')),
      registro = trim(coalesce(p ->> 'registro', '')),
      perfil = v_perfil,
      obras = v_obras,
      clientes = case when v_perfil = 'cliente' then v_clientes else '{}'::text[] end,
      fiscal = v_fiscal,
      ativo = coalesce((p ->> 'ativo')::boolean, ativo),
      atualizado_em = now()
    where id = (p ->> 'id')::uuid
    returning * into a;
    if not found then raise exception 'Acesso não encontrado.'; end if;
  end if;
  return to_jsonb(a) - 'uid' || jsonb_build_object('ativado', a.uid is not null);
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_acesso_senha(p_id uuid, p_senha text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
declare v_uid uuid;
begin
  if not rdo_eh_dono() then raise exception 'Só o acesso master gera códigos.'; end if;
  if length(coalesce(p_senha, '')) < 8 then raise exception 'O código precisa ter pelo menos 8 caracteres.'; end if;
  select uid into v_uid from rdo_acessos where id = p_id;
  if v_uid is null then raise exception 'Este acesso ainda não foi ativado.'; end if;
  update auth.users set encrypted_password = crypt(p_senha, gen_salt('bf')), updated_at = now() where id = v_uid;
  -- encerra as entradas abertas em todos os aparelhos (apaga junto os refresh tokens)
  delete from auth.sessions where user_id = v_uid;
  update rdo_acessos set atualizado_em = now() where id = p_id;
  return true;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_acessos_lista()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not rdo_eh_dono() then raise exception 'Só o acesso master vê os acessos.'; end if;
  return coalesce((select jsonb_agg(to_jsonb(a) - 'uid' || jsonb_build_object('ativado', a.uid is not null) order by a.perfil, lower(a.nome))
                     from rdo_acessos a), '[]'::jsonb);
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_antes_cadastro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  if not exists (select 1 from rdo_dono) then return new; end if;
  if exists (select 1 from rdo_acessos where lower(email) = lower(new.email) and uid is null) then return new; end if;
  raise exception 'Cadastro fechado: os acessos ao Diário de obra são criados pela Souza Engenharia.';
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_area()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dono uuid := (select uid from rdo_dono limit 1);
  a rdo_acessos;
begin
  select * into a from rdo_acessos where uid = auth.uid() and ativo and perfil = 'cliente';
  if not found then return jsonb_build_object('clientes', '[]'::jsonb); end if;
  return jsonb_build_object('clientes', coalesce((
    select jsonb_agg(jsonb_build_object('id', c.id) || (c.dados - 'obs' - 'carteiraId') || jsonb_build_object(
             'servicos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id) || (s.dados - 'estrutura' - 'contratoId' - 'obs')
                                                   || case when s.dados ? 'estrutura' then jsonb_build_object('estrutura', rdo_area_limpar(s.dados -> 'estrutura')) else '{}'::jsonb end
                                                   order by s.dados ->> 'data' desc, s.atualizado_em desc)
                                     from portal s where s.tipo = 'servico' and s.grupo = c.id and not s.excluido and s.user_id = v_dono), '[]'::jsonb))
           order by c.dados ->> 'nome')
      from portal c
     where c.tipo = 'cliente' and not c.excluido and c.user_id = v_dono and c.id = any (a.clientes)), '[]'::jsonb));
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_area_limpar(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare
  r jsonb := '[]'::jsonb;
  x jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  for x in select value from jsonb_array_elements(p) loop
    if coalesce((x -> 'bloqueio' ->> 'ativo')::boolean, false) then
      x := (x - 'url' - 'filhos') || jsonb_build_object('filhos', '[]'::jsonb);
    elsif x ? 'filhos' then
      x := jsonb_set(x, '{filhos}', rdo_area_limpar(x -> 'filhos'));
    end if;
    r := r || jsonb_build_array(x);
  end loop;
  return r;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_cliente_obra(p_obra text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dono uuid := (select uid from rdo_dono limit 1);
  v_obra jsonb;
  v_cfg jsonb;
begin
  if not (p_obra = any (rdo_obras_visiveis())) then return jsonb_build_object('erro', 'Esta obra não está liberada para você.'); end if;
  select dados into v_obra from obras where id = p_obra and tipo = 'obra' and not excluido and user_id = v_dono;
  if v_obra is null then return jsonb_build_object('erro', 'Obra não encontrada.'); end if;
  select dados into v_cfg from obras where id = 'config' and user_id = v_dono;
  return jsonb_build_object(
    'papel', 'cliente',
    'obra', jsonb_build_object('id', p_obra) || (v_obra - 'acessos' - 'drivePasta'),
    'empresa', coalesce(v_cfg -> 'empresa', '{}'::jsonb),
    'diarios', coalesce((select jsonb_agg(jsonb_build_object('id', d.id) || d.dados order by d.dados ->> 'data', d.dados ->> 'numero')
                           from diarios d
                          where d.grupo = p_obra and not d.excluido and d.user_id = v_dono and d.dados ->> 'status' = 'aprovado'), '[]'::jsonb),
    'aprovacoes', '[]'::jsonb
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_cliente_obras()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_obras text[] := rdo_obras_visiveis();
begin
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', o.id, 'nome', o.dados ->> 'nome', 'contrato', o.dados ->> 'contrato', 'contratante', o.dados ->> 'contratante',
             'local', o.dados ->> 'local', 'situacao', o.dados ->> 'situacao', 'logoCliente', o.dados -> 'logoCliente',
             'cliente', o.dados ->> 'areaCliente',
             'diarios', (select count(*) from diarios d where d.grupo = o.id and not d.excluido and d.dados ->> 'status' = 'aprovado'),
             'ultimo', (select max(d.dados ->> 'data') from diarios d where d.grupo = o.id and not d.excluido and d.dados ->> 'status' = 'aprovado'))
           order by o.dados ->> 'nome')
      from obras o
     where o.tipo = 'obra' and not o.excluido and o.id = any (v_obras) and o.user_id = (select uid from rdo_dono limit 1)), '[]'::jsonb);
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_depois_cadastro()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update rdo_acessos set uid = new.id, atualizado_em = now() where lower(email) = lower(new.email) and uid is null;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_eh_dono()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select auth.uid() is not null and auth.uid() = (select uid from rdo_dono limit 1)
$function$;

CREATE OR REPLACE FUNCTION public.rdo_espaco()
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v bigint := 0;
begin
  if not rdo_eh_dono() or to_regclass('storage.objects') is null then return 0; end if;
  execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects where bucket_id = ''rdo-fotos''' into v;
  return v;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_eu()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_eu uuid := auth.uid();
  v_dono uuid;
  a rdo_acessos;
  v_cfg jsonb;
begin
  if v_eu is null then return jsonb_build_object('perfil', null, 'motivo', 'sessao'); end if;
  select uid into v_dono from rdo_dono limit 1;
  if v_dono is null and not exists (select 1 from rdo_acessos where uid = v_eu) then
    insert into rdo_dono (uid) values (v_eu) on conflict do nothing;
    select uid into v_dono from rdo_dono limit 1;
  end if;
  if v_eu = v_dono then return jsonb_build_object('perfil', 'master', 'uid', v_eu); end if;
  select * into a from rdo_acessos where uid = v_eu;
  if not found then return jsonb_build_object('perfil', null, 'motivo', 'sem_acesso'); end if;
  if not a.ativo then return jsonb_build_object('perfil', null, 'motivo', 'desativado', 'nome', a.nome); end if;
  update rdo_acessos set ultimo_acesso = now() where id = a.id and (ultimo_acesso is null or ultimo_acesso < now() - interval '10 minutes');
  select dados into v_cfg from obras where id = 'config' and user_id = v_dono;
  return jsonb_build_object(
    'perfil', a.perfil, 'uid', v_eu, 'id', a.id, 'usuario', a.usuario,
    'nome', a.nome, 'funcao', a.funcao, 'registro', a.registro, 'assinatura', a.assinatura,
    'obras', to_jsonb(a.obras), 'fiscal', to_jsonb(a.fiscal), 'versao', a.atualizado_em,
    'config', jsonb_build_object('empresa', coalesce(v_cfg -> 'empresa', '{}'::jsonb), 'responsavel', coalesce(v_cfg -> 'responsavel', '{}'::jsonb))
      || case when a.perfil = 'engenharia' then jsonb_build_object('ponte', jsonb_build_object('url', case when coalesce(v_cfg #>> '{ponte,url}', '') <> '' then 'funcao' else '' end)) else '{}'::jsonb end
  );
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_minha_assinatura(p_url text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  update rdo_acessos set assinatura = coalesce(p_url, ''), atualizado_em = now()
   where uid = auth.uid() and ativo and perfil = 'engenharia';
  return found;
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_obra_apagar(p_obra text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_dono uuid := (select uid from rdo_dono limit 1);
  o obras;
  n_d integer := 0;
  n_a integer := 0;
begin
  if not rdo_eh_dono() then raise exception 'Só o acesso master apaga obras.'; end if;
  select * into o from obras where id = p_obra and tipo = 'obra' and user_id = v_dono;
  if not found then raise exception 'Obra não encontrada.'; end if;
  if o.dados ->> 'apagada' = 'true' then return jsonb_build_object('diarios', 0, 'ja_apagada', true); end if;
  if coalesce(o.dados ->> 'situacao', '') <> 'concluida' and exists (select 1 from diarios where grupo = p_obra and not excluido) then
    raise exception 'Marque a obra como Concluída antes de apagar.';
  end if;
  delete from diarios where grupo = p_obra;
  get diagnostics n_d = row_count;
  delete from aprovacoes where grupo = p_obra or dados ->> 'obraId' = p_obra;
  get diagnostics n_a = row_count;
  update obras
     set dados = jsonb_build_object('nome', o.dados ->> 'nome', 'contrato', o.dados ->> 'contrato', 'apagada', true, 'apagadaEm', now()),
         excluido = true,
         atualizado_em = greatest(clock_timestamp(), o.atualizado_em + interval '1 millisecond')
   where id = p_obra;
  update rdo_acessos set obras = array_remove(obras, p_obra), atualizado_em = now() where p_obra = any (obras);
  return jsonb_build_object('diarios', n_d, 'aprovacoes', n_a);
end
$function$;

CREATE OR REPLACE FUNCTION public.rdo_obras_de(p_perfil text)
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce((select obras from rdo_acessos where uid = auth.uid() and ativo and perfil = p_perfil), '{}'::text[])
$function$;

CREATE OR REPLACE FUNCTION public.rdo_obras_visiveis()
 RETURNS text[]
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select coalesce(array_agg(o.id), '{}'::text[])
    from obras o, rdo_acessos a
   where a.uid = auth.uid() and a.ativo and a.perfil = 'cliente'
     and o.tipo = 'obra' and not o.excluido and o.user_id = (select uid from rdo_dono limit 1)
     and (o.id = any (a.obras) or coalesce(o.dados ->> 'areaCliente', '') = any (a.clientes))
$function$;

CREATE OR REPLACE FUNCTION public.rdo_pode_arquivo(p_nome text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_eu uuid := auth.uid();
  v_p text[] := string_to_array(coalesce(p_nome, ''), '/');
begin
  if v_eu is null then return false; end if;
  if exists (select 1 from obras where id = v_p[1] and dados ->> 'apagada' = 'true') then return false; end if;
  if not exists (select 1 from rdo_dono) then return not exists (select 1 from rdo_acessos where uid = v_eu); end if;
  if rdo_eh_dono() then return true; end if;
  -- fiscalização: a construtora e o condomínio só enviam fotos na pasta temporária da obra liberada
  -- (o sistema do master leva para o Drive e apaga daqui)
  if v_p[1] = 'fiscal' then return v_p[2] = any (fis_obras_minhas()) and cardinality(v_p) = 4; end if;
  if not exists (select 1 from rdo_acessos where uid = v_eu and ativo and perfil = 'engenharia') then return false; end if;
  if v_p[1] = 'equipe' then return v_p[2] = v_eu::text; end if;
  return v_p[1] = any (rdo_obras_de('engenharia'));
end
$function$;

CREATE OR REPLACE FUNCTION public.rotina_confere(p_chave text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.rotina_chave where nome = 'baixa' and length(p_chave) >= 32
    and sha256 = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex'))
$function$;

CREATE OR REPLACE FUNCTION public.sincronizar_lote(p_tabela text, p_lote jsonb)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  n integer := 0;
  v_eu uuid := auth.uid();
  v_dono uuid;
  v_obras text[];
begin
  if p_tabela not in ('obras', 'diarios', 'aprovacoes', 'portal', 'ocorrencias') then
    raise exception 'Tabela inválida: %', p_tabela;
  end if;
  if v_eu is null then raise exception 'Sessão encerrada. Entre de novo.'; end if;
  select uid into v_dono from rdo_dono limit 1;
  if v_dono is null and not exists (select 1 from rdo_acessos where uid = v_eu) then
    -- primeira instalação: quem sincroniza primeiro vira o master
    insert into rdo_dono (uid) values (v_eu) on conflict do nothing;
    select uid into v_dono from rdo_dono limit 1;
  end if;

  if v_eu = v_dono then
    execute format($f$
      insert into public.%I as r (id, user_id, tipo, grupo, dados, atualizado_em, excluido)
      select x ->> 'id', $2, x ->> 'tipo', x ->> 'grupo', coalesce(x -> 'dados', '{}'::jsonb),
             (x ->> 'atualizado_em')::timestamptz, coalesce((x ->> 'excluido')::boolean, false)
      from jsonb_array_elements($1) as x
      where not exists (select 1 from public.obras ob where ob.id = coalesce(x ->> 'grupo', '') and ob.dados ->> 'apagada' = 'true')
      on conflict (id) do update
        set tipo = excluded.tipo, grupo = excluded.grupo, dados = excluded.dados,
            atualizado_em = excluded.atualizado_em, excluido = excluded.excluido
        where r.atualizado_em <= excluded.atualizado_em
          and coalesce(r.dados ->> 'apagada', '') <> 'true'
      $f$, p_tabela)
    using p_lote, v_dono;
    get diagnostics n = row_count;
    return n;
  end if;

  -- engenharia: só diários das obras liberadas, em rascunho ou aguardando aprovação
  if p_tabela <> 'diarios' then return 0; end if;
  v_obras := rdo_obras_de('engenharia');
  if cardinality(v_obras) = 0 then return 0; end if;
  insert into public.diarios as r (id, user_id, tipo, grupo, dados, atualizado_em, excluido)
  select x ->> 'id', v_dono, 'diario', x ->> 'grupo', coalesce(x -> 'dados', '{}'::jsonb),
         (x ->> 'atualizado_em')::timestamptz, coalesce((x ->> 'excluido')::boolean, false)
  from jsonb_array_elements(p_lote) as x
  where x ->> 'tipo' = 'diario'
    and x ->> 'grupo' = any (v_obras)
    and coalesce(x -> 'dados' ->> 'status', 'rascunho') in ('rascunho', 'revisao')
    and not exists (select 1 from public.obras ob where ob.id = x ->> 'grupo' and ob.dados ->> 'apagada' = 'true')
  on conflict (id) do update
    set grupo = excluded.grupo, dados = excluded.dados,
        atualizado_em = excluded.atualizado_em, excluido = excluded.excluido
    where r.atualizado_em <= excluded.atualizado_em
      and r.grupo = any (v_obras)
      and not r.excluido
      and coalesce(r.dados ->> 'status', 'rascunho') <> 'aprovado';
  get diagnostics n = row_count;
  return n;
end
$function$;

-- ---------- Quem pode chamar cada função ----------
revoke all on function assin_verificar(text) from public, anon, authenticated;
grant execute on function assin_verificar(text) to anon, authenticated, service_role;
revoke all on function baixa_gravar(text,text,timestamp with time zone,jsonb,jsonb) from public, anon, authenticated;
grant execute on function baixa_gravar(text,text,timestamp with time zone,jsonb,jsonb) to anon, authenticated, service_role;
revoke all on function baixa_ler(text,text[]) from public, anon, authenticated;
grant execute on function baixa_ler(text,text[]) to anon, authenticated, service_role;
revoke all on function fis_area() from public, anon, authenticated;
grant execute on function fis_area() to authenticated, service_role;
revoke all on function fis_foto_minha(text, text) from public, anon, authenticated;
revoke all on function fis_movimento(jsonb) from public, anon, authenticated;
grant execute on function fis_movimento(jsonb) to authenticated, service_role;
revoke all on function fis_obras_minhas() from public, anon, authenticated;
grant execute on function fis_obras_minhas() to authenticated, service_role;
revoke all on function marcar_servidor() from public, anon, authenticated;
grant execute on function marcar_servidor() to public, anon, authenticated, service_role;
revoke all on function portal_entrar(text) from public, anon, authenticated;
grant execute on function portal_entrar(text) to anon, authenticated, service_role;
revoke all on function portal_obra(text) from public, anon, authenticated;
grant execute on function portal_obra(text) to service_role;
revoke all on function rdo_acesso_excluir(uuid) from public, anon, authenticated;
grant execute on function rdo_acesso_excluir(uuid) to authenticated, service_role;
revoke all on function rdo_acesso_salvar(jsonb) from public, anon, authenticated;
grant execute on function rdo_acesso_salvar(jsonb) to authenticated, service_role;
revoke all on function rdo_acesso_senha(uuid,text) from public, anon, authenticated;
grant execute on function rdo_acesso_senha(uuid,text) to authenticated, service_role;
revoke all on function rdo_acessos_lista() from public, anon, authenticated;
grant execute on function rdo_acessos_lista() to authenticated, service_role;
revoke all on function rdo_antes_cadastro() from public, anon, authenticated;
grant execute on function rdo_antes_cadastro() to service_role;
revoke all on function rdo_area() from public, anon, authenticated;
grant execute on function rdo_area() to authenticated, service_role;
revoke all on function rdo_area_limpar(jsonb) from public, anon, authenticated;
grant execute on function rdo_area_limpar(jsonb) to public, anon, authenticated, service_role;
revoke all on function rdo_cliente_obra(text) from public, anon, authenticated;
grant execute on function rdo_cliente_obra(text) to authenticated, service_role;
revoke all on function rdo_cliente_obras() from public, anon, authenticated;
grant execute on function rdo_cliente_obras() to authenticated, service_role;
revoke all on function rdo_depois_cadastro() from public, anon, authenticated;
grant execute on function rdo_depois_cadastro() to service_role;
revoke all on function rdo_eh_dono() from public, anon, authenticated;
grant execute on function rdo_eh_dono() to authenticated, service_role;
revoke all on function rdo_espaco() from public, anon, authenticated;
grant execute on function rdo_espaco() to authenticated, service_role;
revoke all on function rdo_eu() from public, anon, authenticated;
grant execute on function rdo_eu() to authenticated, service_role;
revoke all on function rdo_minha_assinatura(text) from public, anon, authenticated;
grant execute on function rdo_minha_assinatura(text) to authenticated, service_role;
revoke all on function rdo_obra_apagar(text) from public, anon, authenticated;
grant execute on function rdo_obra_apagar(text) to authenticated, service_role;
revoke all on function rdo_obras_de(text) from public, anon, authenticated;
grant execute on function rdo_obras_de(text) to authenticated, service_role;
revoke all on function rdo_obras_visiveis() from public, anon, authenticated;
grant execute on function rdo_obras_visiveis() to authenticated, service_role;
revoke all on function rdo_pode_arquivo(text) from public, anon, authenticated;
grant execute on function rdo_pode_arquivo(text) to authenticated, service_role;
revoke all on function rotina_confere(text) from public, anon, authenticated;
grant execute on function rotina_confere(text) to service_role;
revoke all on function sincronizar_lote(text,jsonb) from public, anon, authenticated;
grant execute on function sincronizar_lote(text,jsonb) to authenticated, service_role;

-- ---------- Gatilhos ----------
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.aprovacoes FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.diarios FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.obras FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.ocorrencias FOR EACH ROW EXECUTE FUNCTION marcar_servidor();
create or replace trigger marcar_servidor BEFORE INSERT OR UPDATE ON public.portal FOR EACH ROW EXECUTE FUNCTION marcar_servidor();

-- ---------- Gatilhos no login (auth.users) ----------
-- em auth.users:
create or replace trigger rdo_antes_cadastro BEFORE INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION rdo_antes_cadastro();
-- em auth.users:
create or replace trigger rdo_depois_cadastro AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION rdo_depois_cadastro();

-- ---------- Acesso por linha (RLS) ----------
alter table public.aprovacoes enable row level security;
alter table public.diarios enable row level security;
alter table public.obras enable row level security;
alter table public.ocorrencias enable row level security;
alter table public.portal enable row level security;
alter table public.portal_falhas enable row level security;
alter table public.rdo_acessos enable row level security;
alter table public.rdo_dono enable row level security;
alter table public.rotina_chave enable row level security;

-- ---------- Regras de acesso ----------
create policy dono_altera on public.aprovacoes as PERMISSIVE for UPDATE to authenticated
  using (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)))
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_insere on public.aprovacoes as PERMISSIVE for INSERT to authenticated
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_le on public.aprovacoes as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy dono_altera on public.diarios as PERMISSIVE for UPDATE to authenticated
  using (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)))
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_insere on public.diarios as PERMISSIVE for INSERT to authenticated
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_le on public.diarios as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy equipe_le on public.diarios as PERMISSIVE for SELECT to authenticated
  using ((grupo IN ( SELECT unnest(rdo_obras_de('engenharia'::text)) AS unnest)));

create policy dono_altera on public.obras as PERMISSIVE for UPDATE to authenticated
  using (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)))
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_insere on public.obras as PERMISSIVE for INSERT to authenticated
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_le on public.obras as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy equipe_le on public.obras as PERMISSIVE for SELECT to authenticated
  using (((tipo = 'obra'::text) AND (id IN ( SELECT unnest(rdo_obras_de('engenharia'::text)) AS unnest))));

create policy dono_altera on public.ocorrencias as PERMISSIVE for UPDATE to authenticated
  using (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)))
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_insere on public.ocorrencias as PERMISSIVE for INSERT to authenticated
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_le on public.ocorrencias as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy dono_altera on public.portal as PERMISSIVE for UPDATE to authenticated
  using (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)))
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_insere on public.portal as PERMISSIVE for INSERT to authenticated
  with check (((user_id = auth.uid()) AND ( SELECT rdo_eh_dono() AS rdo_eh_dono)));

create policy dono_le on public.portal as PERMISSIVE for SELECT to authenticated
  using ((user_id = auth.uid()));

create policy rdo_fotos_apagar on storage.objects as PERMISSIVE for DELETE to authenticated
  using (((bucket_id = 'rdo-fotos'::text) AND (( SELECT rdo_eh_dono() AS rdo_eh_dono) OR ((owner_id = (( SELECT auth.uid() AS uid))::text) AND rdo_pode_arquivo(name)))));

create policy rdo_fotos_enviar on storage.objects as PERMISSIVE for INSERT to authenticated
  with check (((bucket_id = 'rdo-fotos'::text) AND rdo_pode_arquivo(name)));

create policy rdo_fotos_ler on storage.objects as PERMISSIVE for SELECT to authenticated
  using (((bucket_id = 'rdo-fotos'::text) AND ((owner_id = (( SELECT auth.uid() AS uid))::text) OR rdo_pode_arquivo(name))));

create policy rdo_fotos_trocar on storage.objects as PERMISSIVE for UPDATE to authenticated
  using (bucket_id = 'rdo-fotos' and rdo_pode_arquivo(name)
    and (split_part(name, '/', 1) <> 'fiscal' or owner_id = (select auth.uid())::text or (select rdo_eh_dono())));

-- ---------- Permissões das tabelas ----------
revoke all on table public.aprovacoes from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.aprovacoes to authenticated;
revoke all on table public.diarios from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.diarios to authenticated;
revoke all on table public.obras from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.obras to authenticated;
revoke all on table public.ocorrencias from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.ocorrencias to authenticated;
revoke all on table public.portal from anon, authenticated;
grant delete, insert, maintain, references, select, trigger, truncate, update on table public.portal to authenticated;
revoke all on table public.portal_falhas from anon, authenticated;
revoke all on table public.rdo_acessos from anon, authenticated;
revoke all on table public.rdo_dono from anon, authenticated;
revoke all on table public.rotina_chave from anon, authenticated;

-- ---------- Pastas de arquivos ----------
-- ---------- Ponte do Drive (função ponte-drive) ----------
create table if not exists public.ponte_envios (
  drive_id text primary key, foto text not null, diario text not null, uid uuid not null, em timestamptz not null default now());
alter table public.ponte_envios enable row level security; -- sem política: só a função ponte-drive grava e lê
revoke all on public.ponte_envios from public, anon, authenticated;
grant select, insert, delete on public.ponte_envios to service_role;

/** Diz se quem está logado pode enviar esta foto (devolve as pastas) ou mandar esta original para a lixeira. */
create or replace function public.ponte_autoriza(p_acao text, p_diario text, p_foto text) returns jsonb
language plpgsql stable security definer set search_path = 'public' as $$
declare v_obras text[] := rdo_obras_de('engenharia'); d diarios; v_o jsonb; v_e ponte_envios;
begin
  if cardinality(v_obras) = 0 then raise exception 'Este acesso não envia fotos ao Drive.'; end if;
  if p_acao = 'foto' then
    select * into d from diarios where id = p_diario and not excluido and grupo = any (v_obras);
    if not found then raise exception 'O diário desta foto ainda não chegou ao banco.'; end if;
    if not exists (select 1 from jsonb_array_elements(coalesce(d.dados -> 'fotos', '[]')) x where x ->> 'id' = p_foto) then
      raise exception 'Esta foto ainda não está no diário do banco.'; end if;
    select dados into v_o from obras where id = d.grupo and tipo = 'obra' and not excluido and coalesce(dados ->> 'apagada', '') <> 'true';
    if v_o is null then raise exception 'Obra não encontrada.'; end if;
    return jsonb_build_object('uid', auth.uid(),
      'obra', coalesce(nullif(v_o ->> 'contrato', '') || ' - ', '') || coalesce(nullif(v_o ->> 'nome', ''), 'Obra'),
      'dia', (d.dados ->> 'data') || ' - RDO nº ' || lpad(coalesce(d.dados ->> 'numero', '0'), greatest(3, length(d.dados ->> 'numero')), '0'));
  elsif p_acao = 'apagar' then
    select * into v_e from ponte_envios where drive_id = p_foto and uid = auth.uid();
    if not found then raise exception 'Esta original não foi enviada por este acesso.'; end if;
    if exists (select 1 from diarios x where x.id = v_e.diario and x.dados ->> 'status' = 'aprovado') then
      raise exception 'O diário já foi aprovado: a original fica guardada.'; end if;
    return jsonb_build_object('uid', auth.uid());
  end if;
  raise exception 'Ação inválida.';
end $$;
revoke all on function public.ponte_autoriza(text, text, text) from public, anon;
grant execute on function public.ponte_autoriza(text, text, text) to authenticated;

/** Depois do envio: guarda quem mandou a original e, em obra nova, o endereço da pasta geral (só o master vê). */
create or replace function public.ponte_registra(p_drive text, p_foto text, p_diario text, p_uid uuid, p_pasta text) returns void
language plpgsql security definer set search_path = 'public' as $$
begin
  insert into ponte_envios (drive_id, foto, diario, uid) values (p_drive, p_foto, p_diario, p_uid) on conflict do nothing;
  if p_pasta ~ '^https://drive\.google\.com/' then
    update obras o set dados = o.dados || jsonb_build_object('drivePasta', p_pasta), atualizado_em = now()
      from diarios d
     where d.id = p_diario and o.id = d.grupo and o.tipo = 'obra' and not o.excluido and coalesce(o.dados ->> 'drivePasta', '') = '';
  end if;
end $$;
revoke all on function public.ponte_registra(text, text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.ponte_registra(text, text, text, uuid, text) to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values ('rdo-fotos', 'rdo-fotos', true, 10485760, null) on conflict (id) do nothing;
