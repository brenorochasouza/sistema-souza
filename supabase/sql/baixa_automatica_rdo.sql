-- Baixa automática, lado da Área do cliente. Rodar no projeto RDO.
-- A função "cobranca" (outro projeto) só alcança, com a chave desta rotina, os serviços ligados a um contrato,
-- e só grava pagamentos (financeiro) e travas por pagamento (estrutura). Nada de logins, obras ou diários.
-- No lugar de <SHA256_DA_CHAVE>, o SHA-256 em hexadecimal da chave. A chave em si fica só nos segredos da função.

create table if not exists public.rotina_chave (nome text primary key, sha256 text not null);
alter table public.rotina_chave enable row level security; -- sem política: ninguém lê pela API
revoke all on public.rotina_chave from anon, authenticated;
insert into public.rotina_chave (nome, sha256) values ('baixa', '<SHA256_DA_CHAVE>')
  on conflict (nome) do update set sha256 = excluded.sha256;

create or replace function public.rotina_confere(p_chave text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.rotina_chave where nome = 'baixa' and length(p_chave) >= 32
    and sha256 = encode(sha256(convert_to(p_chave, 'UTF8')), 'hex'))
$$;
revoke all on function public.rotina_confere(text) from public, anon, authenticated;

create or replace function public.baixa_ler(p_chave text, p_contratos text[])
returns table (id text, contrato_id text, financeiro jsonb, estrutura jsonb, atualizado_em timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.rotina_confere(p_chave) then raise exception 'chave recusada' using errcode = '42501'; end if;
  return query select s.id, s.dados->>'contratoId', s.dados->'financeiro', s.dados->'estrutura', s.atualizado_em
    from public.portal s where s.tipo = 'servico' and not s.excluido and s.dados->>'contratoId' = any (p_contratos);
end $$;

-- Só grava se o registro ainda é o que foi lido (p_em): mudança feita no portal no meio do caminho nunca se perde.
create or replace function public.baixa_gravar(p_chave text, p_id text, p_em timestamptz, p_financeiro jsonb, p_estrutura jsonb)
returns boolean language plpgsql volatile security definer set search_path = '' as $$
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
end $$;
revoke all on function public.baixa_ler(text, text[]) from public;
revoke all on function public.baixa_gravar(text, text, timestamptz, jsonb, jsonb) from public;
grant execute on function public.baixa_ler(text, text[]) to anon;
grant execute on function public.baixa_gravar(text, text, timestamptz, jsonb, jsonb) to anon;
