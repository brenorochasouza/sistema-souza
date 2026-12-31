-- Conversas do WhatsApp no portal. Banco: carteira-souza. Pode rodar mais de uma vez.
-- As tabelas ficam fechadas para todos (RLS ligada, sem regra e sem permissão): só a função "zap", com a chave de serviço, lê e grava.
-- O portal não envia mensagens. Fotos, áudios e documentos não são guardados aqui, só o aviso de que chegaram.
create table if not exists public.zap_config (
  id boolean primary key default true check (id),
  rotina text not null default encode(extensions.gen_random_bytes(32), 'hex'),
  leitura_em timestamptz            -- a IA só lê depois que Breno separa as conversas pessoais e libera
);
insert into public.zap_config (id) values (true) on conflict do nothing;

create table if not exists public.zap_conversas (
  fone text primary key,
  nome text not null default '',
  anuncio jsonb,
  anuncio_em timestamptz,
  ultima_em timestamptz,
  espera_desde timestamptz,          -- primeira mensagem da pessoa depois da última resposta (ou do "não precisa responder")
  dispensada_ate timestamptz,        -- "não precisa responder" vale até esta mensagem
  ignorar boolean not null default false,
  analisada_ate timestamptz,
  tentando_ate timestamptz,
  falhas integer not null default 0,
  analise jsonb not null default '{}'::jsonb
);
create table if not exists public.zap_mensagens (
  id text primary key,
  fone text not null references public.zap_conversas (fone) on delete cascade,
  minha boolean not null,
  tipo text not null,
  texto text not null default '',
  em timestamptz not null
);
create index if not exists zap_mensagens_fone on public.zap_mensagens (fone, em desc);
create table if not exists public.zap_tarefas (
  id uuid primary key default gen_random_uuid(),
  fone text not null references public.zap_conversas (fone) on delete cascade,
  texto text not null,
  trecho text not null default '',
  prazo date,
  criada_em timestamptz not null default now(),
  feita_em timestamptz
);
create index if not exists zap_tarefas_fone on public.zap_tarefas (fone);

alter table public.zap_config enable row level security;
alter table public.zap_conversas enable row level security;
alter table public.zap_mensagens enable row level security;
alter table public.zap_tarefas enable row level security;
revoke all on public.zap_config, public.zap_conversas, public.zap_mensagens, public.zap_tarefas from public, anon, authenticated;

-- Guarda uma mensagem. Repetida não entra de novo; conversa ignorada não guarda nada.
create or replace function public.zap_receber(p jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_fone text := p->>'fone'; v_em timestamptz := (p->>'em')::timestamptz; v_minha boolean := (p->>'minha')::boolean; v_novo integer;
begin
  insert into public.zap_conversas (fone) values (v_fone) on conflict do nothing;
  perform 1 from public.zap_conversas c where c.fone = v_fone and not c.ignorar for update;
  if not found then return false; end if;
  insert into public.zap_mensagens (id, fone, minha, tipo, texto, em)
    values (p->>'id', v_fone, v_minha, p->>'tipo', coalesce(p->>'texto', ''), v_em) on conflict do nothing;
  get diagnostics v_novo = row_count;
  if v_novo = 0 then return false; end if;
  update public.zap_conversas c set
    nome = case when coalesce(p->>'nome', '') <> '' then p->>'nome' else c.nome end,
    anuncio = case when p->'anuncio' is not null and jsonb_typeof(p->'anuncio') = 'object' and v_em >= coalesce(c.anuncio_em, '-infinity') then p->'anuncio' else c.anuncio end,
    anuncio_em = case when jsonb_typeof(p->'anuncio') = 'object' then greatest(c.anuncio_em, v_em) else c.anuncio_em end,
    ultima_em = greatest(c.ultima_em, v_em),
    falhas = 0,
    -- o histórico chega fora de ordem: a espera é sempre refeita pelas mensagens
    espera_desde = (select min(m.em) from public.zap_mensagens m where m.fone = v_fone and not m.minha
      and m.em > coalesce(greatest((select max(x.em) from public.zap_mensagens x where x.fone = v_fone and x.minha), c.dispensada_ate), '-infinity'))
  where c.fone = v_fone;
  return true;
end $$;

-- Conversas a ler: paradas há mais de 1 minuto. Reserva por 5 minutos. Nada sai daqui antes de Breno liberar.
-- A primeira leitura leva a conversa inteira (o histórico da ligação tem até 6 meses); as seguintes, as últimas 80 mensagens e o resumo.
create or replace function public.zap_a_ler(p_max integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v jsonb;
begin
  with alvo as (
    select c.fone from public.zap_conversas c
    where not c.ignorar and c.ultima_em is distinct from c.analisada_ate and c.falhas < 3
      and (select g.leitura_em from public.zap_config g) is not null
      and c.ultima_em < now() - interval '1 minute'
      and coalesce(c.tentando_ate, '-infinity') < now()
    order by c.ultima_em desc limit least(p_max, 20) for update skip locked
  ), dono as (
    update public.zap_conversas c set tentando_ate = now() + interval '5 minutes', falhas = c.falhas + 1
    from alvo where c.fone = alvo.fone returning c.fone, c.nome, c.anuncio, c.ultima_em, c.analisada_ate is null as primeira, c.analise
  )
  select coalesce(jsonb_agg(to_jsonb(d) || jsonb_build_object(
    'mensagens', (select coalesce(jsonb_agg(to_jsonb(m) order by m.em), '[]') from (select x.minha, x.tipo, left(x.texto, 2000) as texto, x.em from public.zap_mensagens x where x.fone = d.fone order by x.em desc limit case when d.primeira then 3000 else 80 end) m),
    'tarefas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'texto', t.texto, 'prazo', t.prazo, 'feita', t.feita_em is not null)), '[]') from public.zap_tarefas t where t.fone = d.fone and coalesce(t.feita_em, now()) > now() - interval '30 days')
  )), '[]') into v from dono d;
  return v;
end $$;

create or replace function public.zap_lida(p_fone text, p_ate timestamptz, p_analise jsonb, p_novas jsonb, p_feitas uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.zap_conversas set analise = p_analise, analisada_ate = p_ate, tentando_ate = null, falhas = 0 where fone = p_fone and not ignorar;
  if not found then return; end if;
  update public.zap_tarefas set feita_em = now() where fone = p_fone and id = any (p_feitas) and feita_em is null;
  insert into public.zap_tarefas (fone, texto, trecho, prazo)
    select p_fone, n->>'texto', coalesce(n->>'trecho', ''), (n->>'prazo')::date from jsonb_array_elements(p_novas) n
    where not exists (select 1 from public.zap_tarefas t where t.fone = p_fone and lower(t.texto) = lower(n->>'texto'));
end $$;

create or replace function public.zap_lista() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'liberada', (select g.leitura_em is not null from public.zap_config g),
    'conversas', (select coalesce(jsonb_agg(jsonb_build_object('fone', c.fone, 'nome', c.nome, 'anuncio', c.anuncio, 'anuncioEm', c.anuncio_em, 'ultimaEm', c.ultima_em,
        'espera', c.espera_desde,
        'emDia', c.analisada_ate is not distinct from c.ultima_em, 'analise', c.analise,
        'ultima', (select jsonb_build_object('minha', m.minha, 'tipo', m.tipo, 'texto', left(m.texto, 160)) from public.zap_mensagens m where m.fone = c.fone order by m.em desc limit 1)) order by c.ultima_em desc), '[]')
      from (select * from public.zap_conversas where not ignorar and ultima_em is not null order by ultima_em desc limit 1000) c),
    'ignoradas', (select coalesce(jsonb_agg(jsonb_build_object('fone', i.fone, 'nome', i.nome) order by i.nome), '[]') from public.zap_conversas i where i.ignorar),
    'tarefas', (select coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'fone', t.fone, 'nome', c.nome, 'texto', t.texto, 'trecho', t.trecho, 'prazo', t.prazo, 'feitaEm', t.feita_em) order by t.feita_em nulls first, t.prazo nulls last, t.criada_em), '[]')
      from public.zap_tarefas t join public.zap_conversas c using (fone) where t.feita_em is null or t.feita_em > now() - interval '1 day'));
$$;

create or replace function public.zap_conversa(p_fone text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(m) order by m.em), '[]') from (select x.minha, x.tipo, x.texto, x.em from public.zap_mensagens x where x.fone = p_fone order by x.em desc limit 200) m;
$$;

create or replace function public.zap_marcar(p_acao text, p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_acao = 'feita' then update public.zap_tarefas set feita_em = now() where id = p_id::uuid;
  elsif p_acao = 'reabrir' then update public.zap_tarefas set feita_em = null where id = p_id::uuid;
  elsif p_acao = 'dispensar' then update public.zap_conversas set dispensada_ate = ultima_em, espera_desde = null where fone = p_id;
  elsif p_acao = 'ignorar' then
    delete from public.zap_mensagens where fone = p_id; delete from public.zap_tarefas where fone = p_id;
    update public.zap_conversas set ignorar = true, analise = '{}', anuncio = null, anuncio_em = null, ultima_em = null, espera_desde = null, analisada_ate = null where fone = p_id;
  elsif p_acao = 'voltar' then update public.zap_conversas set ignorar = false where fone = p_id;
  else raise exception 'Ação desconhecida'; end if;
end $$;

-- Fim da separação: apaga as pessoais e libera a leitura das outras.
create or replace function public.zap_liberar(p_pessoais text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare f text;
begin
  foreach f in array p_pessoais loop perform public.zap_marcar('ignorar', f); end loop;
  update public.zap_config set leitura_em = coalesce(leitura_em, now());
end $$;

create or replace function public.zap_segredo() returns text language sql stable security definer set search_path = '' as $$ select rotina from public.zap_config $$;

do $$ declare f text; begin
  foreach f in array array['zap_receber(jsonb)', 'zap_a_ler(integer)', 'zap_lida(text,timestamptz,jsonb,jsonb,uuid[])', 'zap_lista()', 'zap_conversa(text)', 'zap_marcar(text,text)', 'zap_liberar(text[])', 'zap_segredo()'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;
