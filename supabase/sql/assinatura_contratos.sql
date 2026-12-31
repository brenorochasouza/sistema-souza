-- Assinatura de contratos dentro do portal. Banco: RDO. Pode rodar mais de uma vez.
-- As tabelas ficam fechadas para todos (RLS ligada, sem regra e sem permissão): só a função "assinar",
-- com a chave de serviço, chama as rotinas abaixo. Os dados pessoais nunca chegam ao navegador de terceiros.
create table if not exists public.assin_config (
  id boolean primary key default true check (id),
  correio_url text not null default '',
  correio_senha text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  segredo text not null default encode(extensions.gen_random_bytes(32), 'hex')
);
insert into public.assin_config (id) values (true) on conflict do nothing;

create table if not exists public.assin_envios (
  id uuid primary key default gen_random_uuid(),
  contrato text not null,
  codigo text not null unique,
  titulo text not null,
  teste boolean not null default false,
  situacao text not null default 'aberto' check (situacao in ('aberto', 'assinado', 'concluido', 'cancelado')),
  arquivo text not null,
  paginas integer not null,
  hash_original text not null,
  hash_final text,
  drive jsonb,
  criado_em timestamptz not null default now(),
  assinado_em timestamptz,
  concluido_em timestamptz,
  cancelado_em timestamptz
);
-- um pedido aberto por contrato (os testes não contam)
create unique index if not exists assin_envio_unico on public.assin_envios (contrato) where situacao in ('aberto', 'assinado') and not teste;

create table if not exists public.assin_pessoas (
  id uuid primary key default gen_random_uuid(),
  envio uuid not null references public.assin_envios (id) on delete cascade,
  ordem integer not null,
  papel text not null check (papel in ('contratada', 'contratante', 'testemunha')),
  nome text not null,
  cargo text not null default '',
  email text not null default '',
  fone text not null default '',
  lugar jsonb not null default '{}'::jsonb,
  visto_em timestamptz,
  codigo_hash text,
  codigo_ate timestamptz,
  tentativas integer not null default 0,
  assinado_em timestamptz,
  cpf text,
  nascimento date,
  ip text,
  aparelho text,
  meio text,
  unique (envio, ordem)
);
create table if not exists public.assin_eventos (
  id bigint generated always as identity primary key,
  envio uuid not null references public.assin_envios (id) on delete cascade,
  pessoa uuid references public.assin_pessoas (id) on delete cascade,
  em timestamptz not null default clock_timestamp(),
  tipo text not null,
  ip text,
  aparelho text
);
create index if not exists assin_eventos_pessoa on public.assin_eventos (pessoa, tipo, em);
create index if not exists assin_eventos_envio on public.assin_eventos (envio);
create index if not exists assin_envios_contrato on public.assin_envios (contrato);

alter table public.assin_config enable row level security;
alter table public.assin_envios enable row level security;
alter table public.assin_pessoas enable row level security;
alter table public.assin_eventos enable row level security;
revoke all on public.assin_config, public.assin_envios, public.assin_pessoas, public.assin_eventos from anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assinaturas', 'assinaturas', false, 20971520, array['application/pdf']) on conflict (id) do nothing;

/* ---------- rotinas (só a função "assinar") ---------- */
create or replace function public.assin_cpf_ok(p text) returns boolean language plpgsql immutable set search_path = '' as $$
declare s integer; d integer;
begin
  if p is null or p !~ '^\d{11}$' or p ~ '^(\d)\1{10}$' then return false; end if;
  for k in 9..10 loop
    s := 0;
    for i in 1..k loop s := s + substr(p, i, 1)::int * (k + 2 - i); end loop;
    d := (s * 10) % 11; if d = 10 then d := 0; end if;
    if d <> substr(p, k + 1, 1)::int then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.assin_ajustes(p_url text default null) returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if p_url is not null then update public.assin_config set correio_url = p_url where id; end if;
  return (select to_jsonb(c) - 'id' from public.assin_config c where id);
end $$;

-- p: { contrato, codigo, titulo, teste, arquivo, paginas, hash, pessoas: [{ papel, nome, cargo, email, fone, lugar }] }
create or replace function public.assin_criar(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare v uuid; x jsonb; n integer := 0;
begin
  insert into public.assin_envios (contrato, codigo, titulo, teste, arquivo, paginas, hash_original)
  values (p ->> 'contrato', p ->> 'codigo', p ->> 'titulo', coalesce((p ->> 'teste')::boolean, false), p ->> 'arquivo', (p ->> 'paginas')::int, p ->> 'hash')
  returning id into v;
  for x in select value from jsonb_array_elements(p -> 'pessoas') loop
    n := n + 1;
    insert into public.assin_pessoas (envio, ordem, papel, nome, cargo, email, fone, lugar)
    values (v, n, x ->> 'papel', x ->> 'nome', coalesce(x ->> 'cargo', ''), lower(coalesce(x ->> 'email', '')), coalesce(x ->> 'fone', ''), coalesce(x -> 'lugar', '{}'::jsonb));
  end loop;
  insert into public.assin_eventos (envio, tipo) values (v, 'criado');
  return v;
end $$;

create or replace function public.assin_envio(p_envio uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select to_jsonb(e) || jsonb_build_object(
           'pessoas', (select jsonb_agg(to_jsonb(x) - 'codigo_hash' order by x.ordem) from public.assin_pessoas x where x.envio = e.id),
           'eventos', (select coalesce(jsonb_agg(to_jsonb(v) order by v.id), '[]'::jsonb) from public.assin_eventos v where v.envio = e.id))
    from public.assin_envios e where e.id = p_envio
$$;
create or replace function public.assin_da_pessoa(p_pessoa uuid) returns jsonb language sql stable security definer set search_path = '' as $$
  select public.assin_envio(x.envio) from public.assin_pessoas x where x.id = p_pessoa
$$;
-- pedidos de um contrato, ou (sem contrato) os que ainda interessam a todos os contratos
create or replace function public.assin_lista(p_contrato text default null) returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(public.assin_envio(e.id) order by e.criado_em desc), '[]'::jsonb)
    from public.assin_envios e
   where case when p_contrato is null then not e.teste and e.situacao <> 'cancelado' else e.contrato = p_contrato end
$$;

create or replace function public.assin_evento(p_pessoa uuid, p_tipo text, p_ip text, p_ap text) returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.assin_eventos (envio, pessoa, tipo, ip, aparelho) select x.envio, x.id, p_tipo, p_ip, left(p_ap, 300) from public.assin_pessoas x where x.id = p_pessoa;
  if p_tipo = 'visto' then update public.assin_pessoas set visto_em = now() where id = p_pessoa and visto_em is null; end if;
end $$;

-- a vez é de quem não assinou e não tem ninguém de grupo anterior pendente; as testemunhas assinam em qualquer ordem entre si
create or replace function public.assin_vez(p_pessoa uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select e.situacao = 'aberto' and x.assinado_em is null
     and not exists (select 1 from public.assin_pessoas a where a.envio = x.envio and a.ordem < x.ordem and a.assinado_em is null and a.papel <> x.papel)
    from public.assin_pessoas x join public.assin_envios e on e.id = x.envio where x.id = p_pessoa
$$;

create or replace function public.assin_codigo(p_pessoa uuid, p_hash text, p_ip text, p_ap text) returns text language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.assin_pessoas where id = p_pessoa for update;
  if not found or not public.assin_vez(p_pessoa) then return 'fora_da_vez'; end if;
  if exists (select 1 from public.assin_eventos where pessoa = p_pessoa and tipo = 'codigo_enviado' and em > now() - interval '45 seconds') then return 'espere'; end if;
  if (select count(*) from public.assin_eventos where pessoa = p_pessoa and tipo = 'codigo_enviado' and em > now() - interval '1 hour') >= 5 then return 'muitos'; end if;
  update public.assin_pessoas set codigo_hash = p_hash, codigo_ate = now() + interval '10 minutes', tentativas = 0 where id = p_pessoa;
  perform public.assin_evento(p_pessoa, 'codigo_enviado', p_ip, p_ap);
  return 'ok';
end $$;

-- quem assina informa o próprio e-mail ao pedir o código: não repete no mesmo contrato e só vale se o código puder sair
alter table public.assin_eventos add column if not exists detalhe text;
create or replace function public.assin_codigo_email(p_pessoa uuid, p_email text, p_hash text, p_ip text, p_ap text) returns text language plpgsql security definer set search_path = '' as $$
declare v uuid; r text; v_email text := lower(trim(coalesce(p_email, '')));
begin
  select envio into v from public.assin_pessoas where id = p_pessoa;
  perform 1 from public.assin_envios where id = v for update; -- duas pessoas com o mesmo e-mail ao mesmo tempo
  if v_email = '' then return 'email'; end if;
  if exists (select 1 from public.assin_pessoas a where a.envio = v and a.id <> p_pessoa and a.email = v_email) then return 'email_repetido'; end if;
  r := public.assin_codigo(p_pessoa, p_hash, p_ip, p_ap);
  if r <> 'ok' then return r; end if;
  update public.assin_pessoas set email = v_email where id = p_pessoa;
  insert into public.assin_eventos (envio, pessoa, tipo, ip, aparelho, detalhe) values (v, p_pessoa, 'email_informado', p_ip, left(p_ap, 300), v_email);
  return 'ok';
end $$;

-- p_hash nulo só para o master, que já entrou com o login dele
create or replace function public.assin_assinar(p_pessoa uuid, p_hash text, p_meio text, p_nome text, p_cargo text, p_cpf text, p_nasc date, p_ip text, p_ap text) returns text language plpgsql security definer set search_path = '' as $$
declare x public.assin_pessoas; v uuid;
begin
  select envio into v from public.assin_pessoas where id = p_pessoa;
  perform 1 from public.assin_envios where id = v for update;
  select * into x from public.assin_pessoas where id = p_pessoa for update;
  if x.id is null then return 'nao_achei'; end if;
  if x.assinado_em is not null then return 'ja_assinou'; end if;
  if not public.assin_vez(p_pessoa) then return 'fora_da_vez'; end if;
  if p_meio = 'login' then
    if x.papel <> 'contratada' then return 'nao_achei'; end if;
  else
    if x.papel = 'contratada' then return 'nao_achei'; end if;
    if x.codigo_hash is null or x.codigo_ate < now() then return 'codigo_vencido'; end if;
    if x.tentativas >= 5 then return 'codigo_bloqueado'; end if;
    if p_hash is null or x.codigo_hash <> p_hash then
      update public.assin_pessoas set tentativas = tentativas + 1 where id = p_pessoa;
      perform public.assin_evento(p_pessoa, 'codigo_errado', p_ip, p_ap);
      return 'codigo_errado';
    end if;
    if p_nasc is null or p_nasc > current_date - interval '18 years' or p_nasc < date '1900-01-01' then return 'nascimento'; end if;
  end if;
  if not public.assin_cpf_ok(p_cpf) then return 'cpf'; end if;
  if exists (select 1 from public.assin_pessoas a where a.envio = v and a.id <> x.id and a.cpf = p_cpf) then return 'cpf_repetido'; end if;
  if length(trim(coalesce(p_nome, ''))) < 5 or trim(p_nome) !~ '\S\s+\S' then return 'nome'; end if;
  update public.assin_pessoas set nome = trim(p_nome), cargo = trim(coalesce(p_cargo, '')), cpf = p_cpf, nascimento = p_nasc, assinado_em = clock_timestamp(),
         ip = p_ip, aparelho = left(p_ap, 300), meio = p_meio, codigo_hash = null, codigo_ate = null where id = p_pessoa;
  perform public.assin_evento(p_pessoa, 'assinou', p_ip, p_ap);
  if not exists (select 1 from public.assin_pessoas a where a.envio = v and a.assinado_em is null) then
    update public.assin_envios set situacao = 'assinado', assinado_em = clock_timestamp() where id = v;
    return 'todos';
  end if;
  return 'ok';
end $$;

-- o PDF final já está guardado. Fora do teste, entra na verificação pública, sem CPF nem nascimento
create or replace function public.assin_concluir(p_envio uuid, p_hash text, p_drive jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare e public.assin_envios; v_dono uuid := (select uid from public.rdo_dono limit 1);
begin
  select * into e from public.assin_envios where id = p_envio for update;
  if e.id is null or e.situacao not in ('assinado', 'concluido') then return; end if;
  update public.assin_envios set situacao = 'concluido', concluido_em = coalesce(concluido_em, now()), hash_final = coalesce(hash_final, p_hash), drive = coalesce(p_drive, drive) where id = p_envio returning * into e;
  if e.teste then return; end if;
  insert into public.portal (id, user_id, tipo, dados, atualizado_em)
  values (e.codigo, v_dono, 'assinatura', jsonb_strip_nulls(jsonb_build_object('doc', 'contrato', 'nome', e.titulo, 'paginas', e.paginas,
            'signatario', (select string_agg(x.nome || case when x.papel = 'testemunha' then ' (testemunha' || case when x.cargo <> '' then ', ' || x.cargo else '' end || ')' when x.cargo <> '' then ' (' || x.cargo || ')' else '' end, ', ' order by x.ordem) from public.assin_pessoas x where x.envio = e.id),
            'em', to_char(e.assinado_em at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'hashOriginal', e.hash_original, 'hashAssinado', e.hash_final, 'drive', e.drive)), now())
  on conflict (id) do update set dados = excluded.dados, atualizado_em = excluded.atualizado_em where portal.tipo = 'assinatura';
end $$;

create or replace function public.assin_cancelar(p_envio uuid) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.assin_envios set situacao = 'cancelado', cancelado_em = now() where id = p_envio and situacao = 'aberto';
  if not found then return false; end if;
  insert into public.assin_eventos (envio, tipo) values (p_envio, 'cancelado');
  return true;
end $$;
-- apaga de vez, com os dados pessoais: só teste ou pedido cancelado
create or replace function public.assin_apagar(p_envio uuid) returns text language sql security definer set search_path = '' as $$
  delete from public.assin_envios where id = p_envio and (teste or situacao = 'cancelado') returning arquivo
$$;

do $$ declare f record; begin
  for f in select p.oid::regprocedure s from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname in ('assin_cpf_ok','assin_ajustes','assin_criar','assin_envio','assin_da_pessoa','assin_lista','assin_evento','assin_vez','assin_codigo','assin_codigo_email','assin_assinar','assin_concluir','assin_cancelar','assin_apagar') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.s);
    execute format('grant execute on function %s to service_role', f.s);
  end loop;
end $$;
notify pgrst, 'reload schema';

-- Para desfazer (apaga também as assinaturas colhidas):
--   drop table public.assin_eventos, public.assin_pessoas, public.assin_envios, public.assin_config;
--   e apagar as funções assin_* acima, menos assin_verificar.
