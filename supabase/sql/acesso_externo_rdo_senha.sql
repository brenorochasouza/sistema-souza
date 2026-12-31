-- Projeto RDO. PASSO 2: só depois de a função ponte-drive e a versão nova do portal estarem no ar.
-- A equipe passa a receber apenas o aviso de que a ponte existe, sem endereço nem senha.
-- Depois deste passo, trocar a senha no Apps Script e no portal: a antiga já esteve nos aparelhos.
do $do$
declare v text := pg_get_functiondef('public.rdo_eu()'::regprocedure);
  v_de text := $a$jsonb_build_object('ponte', coalesce(v_cfg -> 'ponte', '{}'::jsonb))$a$;
  v_para text := $b$jsonb_build_object('ponte', jsonb_build_object('url', case when coalesce(v_cfg #>> '{ponte,url}', '') <> '' then 'funcao' else '' end))$b$;
begin
  if position(v_de in v) = 0 then raise exception 'Trecho não encontrado em rdo_eu'; end if;
  execute replace(v, v_de, v_para);
end $do$;
