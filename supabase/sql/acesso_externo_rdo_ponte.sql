-- Projeto RDO. PASSO A da senha da ponte do Drive: autorização da função ponte-drive. Sozinho não muda nada no uso.
-- Depois: publicar a função ponte-drive e só então rodar acesso_externo_rdo_senha.sql (passo B).
begin;

-- ponte do Drive para a equipe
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
