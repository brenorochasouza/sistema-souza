-- Ajuste de segurança de 31/12/2026, já aplicado nos dois bancos. Não mexe em dados. Pode rodar mais de uma vez.
-- A função rls_auto_enable só serve ao gatilho que protege tabelas novas; ninguém precisa poder chamá-la de fora.

-- 1) No banco principal (carteira-souza):
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
alter function public.marcar_servidor() set search_path = '';

-- 2) No banco do Diário (RDO), só esta linha:
-- alter function public.marcar_servidor() set search_path = '';

-- Para desfazer:
-- grant execute on function public.rls_auto_enable() to public, anon, authenticated;
-- alter function public.marcar_servidor() reset search_path;
