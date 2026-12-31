-- Banco principal (carteira-souza). Apaga as tabelas do sistema antigo de clientes e as funções que só elas usavam.
-- Pedido por Breno em 31/12/2026. Não tem volta pelo banco: a cópia dos registros está nos arquivos do projeto, fora do repositório.
-- Sem "cascade": se algo ainda dependesse delas, o banco recusaria.
drop table public.cli_clientes, public.cli_servicos, public.cli_contratos, public.carteira, public.equipe;
drop function public.cli_identidade(), public.cli_dono(), public.cli_papel();
