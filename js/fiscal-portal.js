'use strict';
/* =========================================================
   Portal da fiscalização: o que a construtora e o condomínio
   veem ao entrar com usuário e senha (o mesmo endereço do portal).
   Veem as ocorrências das obras liberadas, escrevem observações
   com fotos e, só a construtora, registram a visita e a conclusão
   com a assinatura (data e hora do servidor). Abrir, dar baixa e
   reabrir é só com a Souza Engenharia. O banco confere tudo (fis_area e
   fis_movimento); as fotos passam pelo Storage até irem para o Drive.
   ========================================================= */
window.FiscalPortal = (function () {
  const R = window.RDO, F = window.Fiscal;
  const { esc, dataBR } = R;
  const $ = (s, r = document) => r.querySelector(s);
  const LOGO = `${window.SOUZA_RAIZ || '../'}img/logo.png?v=${Sis.VERSAO}`;
  const ui = Sis.ui;
  const ic = (n) => F.ICO(F.IC[n] || IC[n] || '');
  const IC = {
    esq: '<path d="m15 6-6 6 6 6"/>', dir: '<path d="m9 6 6 6-6 6"/>',
    sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    chave: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  };
  const est = { s: null, area: null, filtro: 'todas', busca: '', unidade: '' };
  const enc = encodeURIComponent, dec = decodeURIComponent;
  const ehConstrutora = () => est.area && est.area.eu && est.area.eu.perfil === 'construtora';
  const obras = () => (est.area && est.area.obras) || [];
  const obra = (id) => obras().find((o) => o.id === id);

  const topo = () => `<header class="pt-topo"><img class="pt-logo" src="${LOGO}" alt="Souza Engenharia">
    <span class="pt-topo-a"><button class="btn ghost sm" data-f="senha">${ic('chave')}<span>Senha</span></button><button class="btn ghost sm" data-f="sair">${ic('sair')}Sair</button></span></header>`;

  async function carregar() {
    est.area = await est.s.rpc('fis_area');
    if (!est.area || !Array.isArray(est.area.obras)) est.area = { obras: [] };
  }
  async function iniciar(sessao) {
    est.s = sessao;
    $('#app').innerHTML = '<div class="pt-carregando">Carregando…</div>';
    try { await carregar(); } catch (e) { telaErro(e.message); return; }
    rota();
  }
  function telaErro(msg) {
    $('#app').innerHTML = `<div class="pt">${topo()}<div class="card"><div class="empty"><b>Não foi possível abrir as ocorrências</b>${esc(msg)}<div class="actions" style="justify-content:center;margin-top:12px"><button class="btn" data-f="recarregar">Tentar de novo</button></div></div></div></div>`;
  }

  /* ---------- rotas: #/ · #/f/<obra> · #/f/<obra>/o/<ocorrência> ---------- */
  function rota() {
    const h = location.hash;
    let m = h.match(/^#\/f\/([^/]+)\/o\/([^/]+)$/);
    if (m && obra(dec(m[1]))) { telaOc(obra(dec(m[1])), dec(m[2])); return; }
    m = h.match(/^#\/f\/([^/]+)$/);
    if (m && obra(dec(m[1]))) { telaObra(obra(dec(m[1]))); return; }
    if (obras().length === 1) { location.replace('#/f/' + enc(obras()[0].id)); return; }
    telaInicio();
  }
  function telaInicio() {
    const eu = (est.area && est.area.eu) || {};
    const os = obras();
    $('#app').innerHTML = `<div class="pt pt-fis">${topo()}
      <div class="pagehead"><div><h1>Ocorrências da fiscalização</h1><p>${esc([eu.empresa, F.PERFIL[eu.perfil]].filter(Boolean).join(' · '))}</p></div></div>
      ${os.length ? `<div class="fs-obras">${os.map((o) => { const n = F.contagem(o.ocorrencias, o.movs); return `<a class="card fs-obra" href="#/f/${enc(o.id)}"><div class="fs-obra-t"><b>${esc(o.nome)}</b></div>
          <small>${esc([o.condominio, o.construtora].filter(Boolean).join(' · ') || ' ')}</small>
          <div class="fs-obra-n">${n.aberta ? `<span class="fs-chip fs-aberta">${n.aberta} ${n.aberta === 1 ? 'aberta' : 'abertas'}</span>` : ''}${n.visita ? `<span class="fs-chip fs-visita">${n.visita} com visita feita</span>` : ''}${n.corrigida ? `<span class="fs-chip fs-corrigida">${n.corrigida} aguardando baixa</span>` : ''}${n.encerrada ? `<span class="fs-chip fs-encerrada">${n.encerrada} ${n.encerrada === 1 ? 'baixada' : 'baixadas'}</span>` : ''}${!n.total ? '<span class="small muted">Nenhuma ocorrência</span>' : ''}</div></a>`; }).join('')}</div>`
        : '<div class="card"><div class="empty"><b>Nenhuma obra liberada para este acesso</b>Fale com a Souza Engenharia.</div></div>'}</div>`;
    window.scrollTo(0, 0);
  }

  const linhaOc = (o, c) => {
    const ms = F.movsDe(o.movs, c.id), s = F.situacao(ms);
    return `<a class="fs-oc" href="#/f/${enc(o.id)}/o/${enc(c.id)}"><span class="fs-oc-n">nº ${F.p3(c.numero)}</span>
      <span class="fs-oc-t"><b>${esc(F.nomeUnidade(o, c.unidade))}${c.local ? ` · ${esc(c.local)}` : ''}</b><small>${esc(c.descricao)}</small></span>
      <span class="fs-oc-s">${F.chipSit(s.sit, true)}<small>${esc(F.dataHora(F.ultimaAtividade(c, ms)).split(' às ')[0])}</small></span>${ic('dir')}</a>`;
  };
  function telaObra(o) {
    if (est.obraVista !== o.id) { est.obraVista = o.id; est.filtro = 'todas'; est.busca = ''; est.unidade = ''; }
    const ocs = o.ocorrencias || [], n = F.contagem(ocs, o.movs);
    const norm = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const lista = ocs.filter((c) => {
      const s = F.situacao(F.movsDe(o.movs, c.id)).sit;
      return (est.filtro === 'todas' || s === est.filtro) && (!est.unidade || c.unidade === est.unidade)
        && (!est.busca || norm(`${F.nomeUnidade(o, c.unidade)} ${c.local} ${c.descricao} ${c.numero}`).includes(norm(est.busca)));
    });
    const chipF = (k, rot, q) => `<button class="fs-f ${est.filtro === k ? 'on' : ''}" data-f="filtro" data-v="${k}">${rot} <span>${q}</span></button>`;
    $('#app').innerHTML = `<div class="pt pt-fis">${topo()}
      <div class="ob-topo">${obras().length > 1 ? `<a class="btn icon" href="#/" aria-label="Voltar">${ic('esq')}</a>` : ''}
        <div class="tit"><b>${esc(o.nome)}</b><span>${esc([o.condominio, o.construtora].filter(Boolean).join(' · ') || 'Fiscalização Souza Engenharia')}</span></div></div>
      <div class="fs-kpis"><div class="fs-k fs-k-aberta"><span>Abertas</span><b>${n.aberta}</b></div><div class="fs-k fs-k-visita"><span>Visita feita</span><b>${n.visita}</b></div><div class="fs-k fs-k-corrigida"><span>Aguardando baixa</span><b>${n.corrigida}</b></div><div class="fs-k fs-k-encerrada"><span>Baixadas</span><b>${n.encerrada}</b></div></div>
      <section class="card"><div class="hd"><div><h3>Ocorrências</h3>${est.unidade ? `<p>Só ${esc(F.nomeUnidade(o, est.unidade))} · <a href="#" data-f="unidade" data-u="">ver todas</a></p>` : ''}</div></div><div class="bd">
        <div class="fs-filtros">${chipF('todas', 'Todas', n.total)}${chipF('aberta', 'Abertas', n.aberta)}${chipF('visita', 'Visita feita', n.visita)}${chipF('corrigida', 'Aguardando baixa', n.corrigida)}${chipF('encerrada', 'Baixadas', n.encerrada)}
          <input class="inp fs-busca" type="search" placeholder="Buscar unidade ou texto" value="${esc(est.busca)}" data-f-busca></div>
        <div class="fs-ocs">${lista.length ? lista.map((c) => linhaOc(o, c)).join('') : `<p class="small muted">${ocs.length ? 'Nenhuma ocorrência neste filtro.' : 'Nenhuma ocorrência aberta nesta obra.'}</p>`}</div></div></section>
      <section class="card"><div class="hd"><div><h3>Unidades</h3><p>Toque numa unidade para ver só as ocorrências dela.</p></div></div><div class="bd">${F.htmlMapa(o, ocs, o.movs, { attr: (u) => `data-f="unidade" data-u="${esc(u.id)}"` })}</div></section>
    </div>`;
    const bx = $('[data-f-busca]');
    bx.addEventListener('input', () => { est.busca = bx.value; const p = bx.selectionStart; telaObra(o); const n2 = $('[data-f-busca]'); n2.focus(); n2.setSelectionRange(p, p); });
  }

  /** Relatório desta baixa, se a Souza Engenharia já gerou. */
  const relDe = (c, s) => (c.relatorio && s.marca.encerrada && c.relatorio.baixaEm === s.marca.encerrada.em ? c.relatorio : null);
  function telaOc(o, cid) {
    const c = (o.ocorrencias || []).find((x) => x.id === cid);
    if (!c) { location.replace('#/f/' + enc(o.id)); return; }
    const ms = F.movsDe(o.movs, c.id), s = F.situacao(ms);
    const acao = ehConstrutora() ? { aberta: ['visita', 'Registrar visita', 'visita'], visita: ['corrigida', 'Marcar como concluída', 'check'] }[s.sit] : null;
    $('#app').innerHTML = `<div class="pt pt-fis">${topo()}
      <div class="ob-topo"><a class="btn icon" href="#/f/${enc(o.id)}" aria-label="Voltar">${ic('esq')}</a>
        <div class="tit"><b>Ocorrência nº ${F.p3(c.numero)}</b><span>${esc(o.nome)}</span></div></div>
      ${s.reaberta ? `<div class="fs-banner fs-aberta">${ic('reabrir')}<span><b>A fiscalização não aprovou a conclusão.</b> ${esc(s.mov.texto || '')}</span></div>` : ''}
      ${s.sit === 'corrigida' ? `<div class="fs-banner fs-corrigida">${ic('selo')}<span><b>Concluída</b> por ${esc(s.mov.assinatura)} em ${esc(F.dataHora(s.mov.em))}. Aguardando a baixa da Souza Engenharia.</span></div>` : ''}
      ${s.sit === 'encerrada' ? `<div class="fs-banner fs-encerrada">${ic('selo')}<span><b>Baixa dada pela fiscalização</b> em ${esc(F.dataHora(s.mov.em))}.${relDe(c, s) ? ` <a href="${esc(F.urlRelatorio(relDe(c, s).codigo))}" target="_blank" rel="noopener">Ver o relatório</a>` : ''}</span></div>` : ''}
      <section class="card fs-oc-card"><div class="bd">
        <div class="fs-oc-cab"><div><span class="fs-oc-u">${esc(F.nomeUnidade(o, c.unidade))}</span>${c.local ? `<span class="fs-oc-l">${esc(c.local)}</span>` : ''}</div>${F.chipSit(s.sit)}</div>
        ${F.htmlEtapas(c, ms)}
        <p class="fs-desc">${esc(c.descricao)}</p>${F.htmlFotos(c.fotos)}
        ${s.sit === 'encerrada' ? '' : `<div class="actions fs-acoes">${acao ? `<button class="btn primary" data-f="${acao[0]}" data-id="${esc(c.id)}">${ic(acao[2])}${acao[1]}</button>` : ''}<button class="btn" data-f="obs" data-id="${esc(c.id)}">${ic('obs')}Escrever observação</button></div>`}</div></section>
      <section class="card"><div class="hd"><div><h3>Histórico</h3></div></div><div class="bd">${F.htmlHistorico(c, ms)}</div></section>
    </div>`;
    window.scrollTo(0, 0);
  }

  /* ---------- observação e "corrigida" ---------- */
  function modalRegistro(o, c, acao) {
    const corr = acao === 'corrigida', vis = acao === 'visita', assina = corr || vis, eu = (est.area && est.area.eu) || {};
    const hoje = R.isoData ? R.isoData(new Date()) : new Date().toISOString().slice(0, 10);
    const novos = [];
    ui.abrirModal({
      titulo: corr ? `Marcar a ocorrência nº ${F.p3(c.numero)} como concluída` : vis ? `Visita na ocorrência nº ${F.p3(c.numero)}` : `Observação na ocorrência nº ${F.p3(c.numero)}`,
      sub: esc(`${F.nomeUnidade(o, c.unidade)}${c.local ? ' · ' + c.local : ''}`),
      corpo: `${vis ? `<label class="f req"><span>Data da visita</span><input class="inp" type="date" name="dataVisita" value="${hoje}" max="${hoje}"></label>` : ''}
        <label class="f"><span>${corr ? 'O que foi feito (opcional)' : vis ? 'O que foi verificado (opcional)' : 'Observação'}</span><textarea class="inp" name="texto" rows="4"></textarea></label>
        <div class="f"><span>${corr ? 'Fotos do reparo' : 'Fotos'}</span><div class="fs-fotos-in"><div class="fs-minis" data-q="minis"></div>
          <label class="btn sm fs-add-foto">${ic('foto')}Adicionar fotos<input type="file" accept="image/*" multiple data-q="fotos" hidden></label></div></div>
        ${assina ? `<label class="f req"><span>Assinatura (${corr ? 'nome de quem atesta a conclusão' : 'nome de quem fez a visita'})</span><input class="inp" name="assinatura" value="${esc(eu.nome || '')}" autocomplete="name"></label>` : ''}
        ${corr ? '<label class="chk fs-decl"><input type="checkbox" name="declaro"> <span>Declaro que a correção desta ocorrência foi executada.</span></label>' : ''}
        ${assina ? `<p class="fs-quando">${ic('relogio')}A data e a hora ficam registradas no envio.${corr ? ' Depois disso, só a Souza Engenharia dá a baixa na ocorrência.' : ''}</p>` : ''}`,
      aoAbrir: (el) => {
        const inp = $('[data-q=fotos]', el), minis = $('[data-q=minis]', el);
        const pintar = () => { minis.innerHTML = novos.map((f, i) => `<span class="fs-mini"><img src="${esc(f.url)}" alt=""><button type="button" data-tira="${i}" aria-label="Tirar">×</button></span>`).join(''); };
        inp.addEventListener('change', () => { [...inp.files].slice(0, 12 - novos.length).forEach((f) => novos.push({ f, url: URL.createObjectURL(f) })); inp.value = ''; pintar(); });
        minis.addEventListener('click', (e) => { const b = e.target.closest('[data-tira]'); if (b) { novos.splice(+b.dataset.tira, 1); pintar(); } });
      },
      botoes: [{ rot: 'Cancelar' }, { rot: corr ? 'Marcar como concluída' : vis ? 'Registrar a visita' : 'Enviar', classe: 'primary', acao: async (m) => {
        const texto = $('[name=texto]', m.el).value.trim();
        const ass = assina ? $('[name=assinatura]', m.el).value.trim() : '';
        const dataVisita = vis ? $('[name=dataVisita]', m.el).value : '';
        if (!assina && !texto && !novos.length) { $('[name=texto]', m.el).classList.add('erro'); return; }
        if (assina && !ass) { $('[name=assinatura]', m.el).classList.add('erro'); ui.toast('Assine com o seu nome.'); return; }
        if (vis && !dataVisita) { $('[name=dataVisita]', m.el).classList.add('erro'); return; }
        if (corr && !$('[name=declaro]', m.el).checked) { ui.toast('Marque a declaração de que a correção foi executada.'); return; }
        if (!navigator.onLine) { ui.toast('Sem internet. Conecte-se para enviar.'); return; }
        const bt = $('.mf .primary', m.el), rot = bt.textContent; bt.disabled = true;
        try {
          const lote = 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
          const fotos = [];
          for (let i = 0; i < novos.length; i++) {
            bt.textContent = `Enviando foto ${i + 1} de ${novos.length}…`;
            // a original vai para o Drive; no Storage ela só passa (limite de 10 MB por arquivo)
            const blob = await window.RdoImagem.original(novos[i].f, 9.5e6, true);
            const id = `${lote}-${i + 1}`;
            const path = `fiscal/${o.id}/${lote}/${id}.jpg`;
            await est.s.enviarFoto(path, blob);
            fotos.push({ id, path });
          }
          bt.textContent = 'Registrando…';
          await est.s.rpc('fis_movimento', { p: { ocorrencia: c.id, acao, texto, fotos, assinatura: ass, dataVisita } });
          await carregar();
        } catch (e) { bt.disabled = false; bt.textContent = rot; ui.alerta({ titulo: 'Não foi possível registrar', msg: e.message }); return; }
        m.fechar();
        ui.toast(corr ? 'Marcada como concluída. A Souza Engenharia confere e dá a baixa.' : vis ? 'Visita registrada.' : 'Observação registrada.');
        rota();
      } }],
    });
  }

  function modalSenha() {
    ui.abrirModal({
      titulo: 'Trocar a senha', sub: 'Use pelo menos 8 caracteres.',
      corpo: '<label class="f"><span>Senha nova</span><input class="inp" type="password" name="s1" autocomplete="new-password"></label><label class="f" style="margin-top:10px"><span>Repita a senha nova</span><input class="inp" type="password" name="s2" autocomplete="new-password"></label>',
      botoes: [{ rot: 'Cancelar' }, { rot: 'Trocar a senha', classe: 'primary', acao: async (m) => {
        const s1 = $('[name=s1]', m.el).value, s2 = $('[name=s2]', m.el).value;
        if (s1 !== s2) { ui.toast('As duas senhas não são iguais.', 'erro'); return; }
        try { await est.s.trocarSenha(s1); m.fechar(); ui.toast('Senha trocada.'); } catch (e) { ui.toast(e.message, 'erro'); }
      } }],
    });
  }

  document.addEventListener('click', (e) => {
    if (!est.s) return;
    const b = e.target.closest('[data-f]'); if (!b) return;
    const a = b.dataset.f;
    const mo = location.hash.match(/^#\/f\/([^/]+)/), o = mo && obra(dec(mo[1]));
    if (a === 'sair') { e.preventDefault(); est.s.sair(); }
    else if (a === 'senha') { e.preventDefault(); modalSenha(); }
    else if (a === 'recarregar') { e.preventDefault(); iniciar(est.s); }
    else if (a === 'filtro' && o) { est.filtro = b.dataset.v; telaObra(o); }
    else if (a === 'unidade' && o) { e.preventDefault(); est.unidade = b.dataset.u; if (b.dataset.u) est.filtro = 'todas'; telaObra(o); if (b.dataset.u) { const l = $('.fs-ocs'); if (l) l.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }
    else if ((a === 'obs' || a === 'corrigida' || a === 'visita') && o) { const c = (o.ocorrencias || []).find((x) => x.id === b.dataset.id); if (c) modalRegistro(o, c, a); }
  });
  window.addEventListener('hashchange', () => { if (est.s && est.area) rota(); });
  // voltou para a aba: busca o que mudou (a fiscalização pode ter encerrado ou reaberto)
  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState !== 'visible' || !est.s || !est.area || document.querySelector('.modal')) return;
    try { await carregar(); rota(); } catch { /* fica o que está na tela */ }
  });

  return { iniciar };
})();
