-- Baixa automática, agendamento. Rodar no projeto carteira-souza, depois de publicar a função cobranca 1.3.0.
-- Antes, guardar no cofre (Vault), sem deixar os valores neste arquivo:
--   select vault.create_secret('<mesmo valor do segredo ROTINA_CHAVE da função>', 'rotina_chave');
--   select vault.create_secret('<chave anon do projeto>', 'cobranca_anon');
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- De hora em hora, aos 7 minutos. Para parar: select cron.unschedule('baixa-boletos');
select cron.schedule('baixa-boletos', '7 * * * *', $$
  select net.http_post(
    url := 'https://vbuzdissrgabtvscfhdj.supabase.co/functions/v1/cobranca',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cobranca_anon'),
      'x-rotina', (select decrypted_secret from vault.decrypted_secrets where name = 'rotina_chave')),
    body := '{"acao":"rotina.baixa"}'::jsonb,
    timeout_milliseconds := 120000)
$$);
