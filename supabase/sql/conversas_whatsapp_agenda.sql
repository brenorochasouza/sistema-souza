-- Leitura das conversas por IA, a cada 2 minutos e só quando há mensagem nova. Banco: carteira-souza.
-- Rodar depois de conversas_whatsapp.sql e de publicar a função "zap". Para parar: select cron.unschedule('zap-ler');
select cron.schedule('zap-ler', '*/2 * * * *', $$
  select net.http_post(
    url := 'https://vbuzdissrgabtvscfhdj.supabase.co/functions/v1/zap',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-rotina', public.zap_segredo()),
    body := '{"acao":"ler"}'::jsonb, timeout_milliseconds := 120000)
  where exists (select 1 from public.zap_conversas c where not c.ignorar and c.ultima_em is distinct from c.analisada_ate and c.falhas < 3
    and (select g.leitura_em from public.zap_config g) is not null and c.ultima_em < now() - interval '1 minute' and coalesce(c.tentando_ate, '-infinity') < now())
$$);
