-- Verificação pública de documentos assinados (página /verificar e relatórios da Fiscalização).
-- Banco: RDO (vtdeumwhmmffzhxhmnur). Pode rodar mais de uma vez. Não altera nenhum registro.
-- Quem tem o código lê só o registro daquele código; a tabela "portal" continua fechada a anônimos.
create or replace function public.assin_verificar(p_codigo text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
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
$$;

revoke all on function public.assin_verificar(text) from public;
grant execute on function public.assin_verificar(text) to anon, authenticated;

-- a API do Supabase passa a enxergar a função na hora
notify pgrst, 'reload schema';

-- Para desfazer: drop function public.assin_verificar(text);
