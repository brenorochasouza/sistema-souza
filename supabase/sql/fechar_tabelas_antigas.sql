-- Banco principal (carteira-souza). Tira o acesso pela internet às tabelas do sistema antigo de clientes, que o portal não usa.
-- Aplicado em 31/12/2026. Não apaga nada. Conferido em 31/12/2026: tudo o que estava ativo nelas existe nas tabelas atuais; o resto já estava marcado como excluído.
revoke all on table public.cli_clientes, public.cli_servicos, public.cli_contratos, public.carteira, public.equipe from anon, authenticated;
revoke execute on function public.cli_dono(), public.cli_papel(), public.cli_identidade() from public, anon, authenticated;

-- Para desfazer:
-- grant select, insert, update, delete on table public.cli_clientes, public.cli_servicos, public.cli_contratos, public.carteira, public.equipe to authenticated;
-- grant execute on function public.cli_dono(), public.cli_papel(), public.cli_identidade() to authenticated;
