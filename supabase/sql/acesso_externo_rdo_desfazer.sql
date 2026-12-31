-- Projeto RDO. Volta ao estado de 30/12/2026 (desfaz acesso_externo_rdo.sql e acesso_externo_rdo_senha.sql).
begin;
create or replace function pg_temp.voltar(p_funcao regprocedure, p_de text, p_para text) returns void language plpgsql as $$
begin execute replace(pg_get_functiondef(p_funcao), p_de, p_para); end $$;

select pg_temp.voltar('public.fis_movimento(jsonb)',
  $b$if not fis_foto_minha(f ->> 'path', c.grupo) then raise exception 'Uma das fotos não chegou. Envie de novo.'; end if; if jsonb_array_length(v_fotos) < 12 then$b$,
  $a$if coalesce(f ->> 'path', '') like 'fiscal/' || c.grupo || '/%' and jsonb_array_length(v_fotos) < 12 then$a$);
select pg_temp.voltar('public.fis_movimento(jsonb)',
  $b$split_part(split_part(f ->> 'path', '/', 4), '.', 1)$b$, $a$coalesce(f ->> 'id', md5(f ->> 'path'))$a$);
select pg_temp.voltar('public.rdo_cliente_obra(text)', $b$(v_obra - 'acessos' - 'drivePasta')$b$, $a$(v_obra - 'acessos')$a$);
select pg_temp.voltar('public.portal_entrar(text)', $b$(r.o_dados - 'acessos' - 'drivePasta')$b$, $a$(r.o_dados - 'acessos')$a$);
select pg_temp.voltar('public.rdo_eu()',
  $b$jsonb_build_object('ponte', jsonb_build_object('url', case when coalesce(v_cfg #>> '{ponte,url}', '') <> '' then 'funcao' else '' end))$b$,
  $a$jsonb_build_object('ponte', coalesce(v_cfg -> 'ponte', '{}'::jsonb))$a$);
alter policy rdo_fotos_trocar on storage.objects using (bucket_id = 'rdo-fotos' and rdo_pode_arquivo(name));
update storage.buckets set file_size_limit = null where id = 'rdo-fotos';
drop function if exists public.fis_foto_minha(text, text);
drop function if exists public.ponte_autoriza(text, text, text);
drop function if exists public.ponte_registra(text, text, text, uuid, text);
-- a tabela ponte_envios fica: guarda só quem enviou cada original
commit;
