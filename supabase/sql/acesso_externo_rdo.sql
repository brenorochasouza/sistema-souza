-- Projeto RDO (Diário, Fiscalização e Área do cliente). Pode ser aplicado antes de publicar o portal.
-- 1. Fotos da construtora e do condomínio: só entra no registro (e só é regravada) foto enviada por quem registra.
-- 2. O cliente deixa de receber o endereço da pasta geral da obra no Drive (tem diário ainda não aprovado).
-- Desfazer: acesso_externo_rdo_desfazer.sql. A senha da ponte do Drive fica em acesso_externo_rdo_ponte.sql e acesso_externo_rdo_senha.sql.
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

commit;
