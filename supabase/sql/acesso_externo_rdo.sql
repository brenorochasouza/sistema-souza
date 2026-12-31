-- Projeto RDO (Diário, Fiscalização e Área do cliente). PASSO 1: pode ser aplicado antes de publicar o portal.
-- 1. Fotos da construtora e do condomínio: só entra no registro (e só é regravada) foto enviada por quem registra.
-- 2. O cliente deixa de receber o endereço da pasta geral da obra no Drive (tem diário ainda não aprovado).
-- 3. Autorização da função ponte-drive, que manda as originais ao Drive sem entregar a senha à equipe.
-- Desfazer: acesso_externo_rdo_desfazer.sql. O passo 2 (rdo_eu) fica em acesso_externo_rdo_senha.sql.
begin;

-- troca um trecho exato de uma função; para tudo se o trecho não estiver lá uma única vez
create or replace function pg_temp.trocar(p_funcao regprocedure, p_de text, p_para text) returns void language plpgsql as $$
declare v text := pg_get_functiondef(p_funcao);
begin
  if (length(v) - length(replace(v, p_de, ''))) <> length(p_de) then raise exception 'Trecho não encontrado em %: %', p_funcao, p_de; end if;
  execute replace(v, p_de, p_para);
end $$;

-- 1. fiscalização
create or replace function public.fis_foto_minha(p_path text, p_obra text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_path ~ '^fiscal/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+/[A-Za-z0-9_-]+\.jpg$'
    and split_part(p_path, '/', 2) = p_obra
    and exists (select 1 from storage.objects o where o.bucket_id = 'rdo-fotos' and o.name = p_path and o.owner_id = (select auth.uid())::text), false)
$$;
revoke all on function public.fis_foto_minha(text, text) from public, anon, authenticated;

select pg_temp.trocar('public.fis_movimento(jsonb)',
  $a$if coalesce(f ->> 'path', '') like 'fiscal/' || c.grupo || '/%' and jsonb_array_length(v_fotos) < 12 then$a$,
  $b$if not fis_foto_minha(f ->> 'path', c.grupo) then raise exception 'Uma das fotos não chegou. Envie de novo.'; end if; if jsonb_array_length(v_fotos) < 12 then$b$);
select pg_temp.trocar('public.fis_movimento(jsonb)',
  $a$coalesce(f ->> 'id', md5(f ->> 'path'))$a$, $b$split_part(split_part(f ->> 'path', '/', 4), '.', 1)$b$);

alter policy rdo_fotos_trocar on storage.objects using (
  bucket_id = 'rdo-fotos' and rdo_pode_arquivo(name)
  and (split_part(name, '/', 1) <> 'fiscal' or owner_id = (select auth.uid())::text or (select rdo_eh_dono())));

-- cópias reduzidas têm menos de 1 MB; o limite evita que um acesso externo encha o espaço da conta
update storage.buckets set file_size_limit = 10485760 where id = 'rdo-fotos';

-- 2. pasta geral da obra
select pg_temp.trocar('public.rdo_cliente_obra(text)', $a$(v_obra - 'acessos')$a$, $b$(v_obra - 'acessos' - 'drivePasta')$b$);
select pg_temp.trocar('public.portal_entrar(text)', $a$(r.o_dados - 'acessos')$a$, $b$(r.o_dados - 'acessos' - 'drivePasta')$b$);

-- 3. ponte do Drive para a equipe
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

commit;
