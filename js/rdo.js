'use strict';
/* =========================================================
   Diário de obra (RDO): obras, diário do dia, avanço dos
   serviços, relatórios por categoria e acesso do cliente.
   Os dados ficam no projeto Supabase do RDO (RDOB), separado
   do projeto principal. O documento sai de RDO.diarioHTML.
   ========================================================= */
(function () {
  const { $, $$, esc, norm, hojeISO, dataBR, uid } = Sis.util;
  const { ui, icone } = Sis;
  const A = Sis.acoes;
  const R = window.RDO;
  const B = window.RDOB;

  const ICS = {
    rdo: '<path d="M9 3h6a1 1 0 0 1 1 1v1H8V4a1 1 0 0 1 1-1z"/><path d="M8 5H6a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><path d="m9 14 2 2 4-4"/>',
    camera: '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3"/>',
    galeria: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.09-3.09a2 2 0 0 0-2.82 0L6 21"/>',
    relatorio: '<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><path d="M9 17v-3M12 17v-6M15 17v-2"/>',
    chave: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
    olho: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    aprovar: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
    cadeado: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    imprimir: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    cima: '<path d="m6 15 6-6 6 6"/>',
    baixo: '<path d="m6 9 6 6 6-6"/>',
    pontos: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
    nuvemPend: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/><path d="M12 12v4M12 9v.01"/>',
    relogio: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    pessoa: '<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>',
  };
  Object.keys(ICS).forEach((k) => { if (!Sis.ICONES[k]) Sis.ICONES[k] = ICS[k]; });

  /* ---------------- dados ---------------- */
  const copia = (v) => JSON.parse(JSON.stringify(v));
  const rid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-3);
  const ALF = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function gerarCodigo() {
    const b = new Uint8Array(8);
    crypto.getRandomValues(b);
    const s = Array.from(b, (x) => ALF[x % ALF.length]).join('');
    return s.slice(0, 4) + '-' + s.slice(4);
  }
  const obras = () => B.store.dados('obras', 'obra').sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const obra = (id) => { const r = id && B.store.get('obras', id); return r && r.tipo === 'obra' ? Object.assign({ id: r.id }, copia(r.dados)) : null; };
  const diariosDe = (obraId) => B.store.lista('diarios', 'diario').filter((r) => r.grupo === obraId).map((r) => Object.assign({ id: r.id, obraId: r.grupo }, r.dados)).sort(R.ordemDiario);
  const aprovacoesDe = (obraId) => B.store.lista('aprovacoes').filter((r) => r.grupo === obraId).map((r) => r.dados);
  function salvarObra(o) {
    const d = copia(o); delete d.id;
    d.atualizadoEm = new Date().toISOString();
    B.store.salvar('obras', o.id, 'obra', d, o.clienteId || null);
  }
  function normalizarObra(o) {
    o.etapas = Array.isArray(o.etapas) ? o.etapas : [];
    o.etapas.forEach((e) => { e.id = e.id || rid(); e.servicos = Array.isArray(e.servicos) ? e.servicos : []; e.servicos.forEach((s) => { s.id = s.id || rid(); }); });
    o.grupos = Array.isArray(o.grupos) ? o.grupos : [];
    o.equipamentos = Array.isArray(o.equipamentos) ? o.equipamentos : [];
    o.assinantes = Object.assign({ responsavel: {} }, o.assinantes || {});
    o.acessos = Object.assign({}, o.acessos || {});
    return o;
  }
  /** Grava o diário sem perder o que a fila de fotos gravou enquanto ele estava aberto. */
  function gravarDiario(d) {
    const atual = B.store.get('diarios', d.id);
    const dados = copia(d); delete dados.id; delete dados.obraId;
    if (atual) {
      const rem = new Map((atual.dados.fotos || []).map((f) => [f.id, f]));
      dados.fotos = (dados.fotos || []).map((f) => { const r = rem.get(f.id); return r && r.drive && !f.drive ? Object.assign({}, f, { drive: r.drive }) : f; });
      if (!dados.drivePasta && atual.dados.drivePasta) dados.drivePasta = atual.dados.drivePasta;
    }
    B.store.salvar('diarios', d.id, 'diario', dados, d.obraId);
  }
  const cfgRdo = () => B.config();
  /** Caminho até a raiz do sistema (a entrada /rdo fica uma pasta abaixo). */
  const RAIZ = window.SOUZA_RAIZ || '';
  const urlEntrada = () => new URL(RAIZ + 'rdo/', location.href).href;
  /** Endereço onde os clientes entram (área do cliente). */
  // um endereço só para todos: você (e-mail), a equipe e os clientes (usuário)
  const URL_PORTAL = (window.SOUZA_CONFIG && window.SOUZA_CONFIG.portal) || 'https://portal.souzaengenharia.com/';
  const URL_CLIENTES = URL_PORTAL;
  const urlDe = () => URL_PORTAL;
  const clientesArea = () => B.store.dados('portal', 'cliente').sort((x, y) => (Number(y.numero) || 0) - (Number(x.numero) || 0));
  const rotaAcessos = () => (window.RdoApp ? '#/rdo/acessos' : '#/acessos');
  const nomeClienteArea = (id) => { const c = clientesArea().find((x) => x.id === id); return c ? `${c.numero ? c.numero + '. ' : ''}${c.nome}` : 'Cliente excluído'; };
  const logoSouza = () => `${RAIZ}img/logo.png?v=${Sis.VERSAO}`;
  /* perfis: master (você), engenharia (cria e edita diários) e cliente (só vê os aprovados, pela tela do portal) */
  const ehMaster = () => B.perfil() === 'master';
  const ehEng = () => B.perfil() === 'engenharia';
  const stDe = (d) => R.statusDe(d);
  const chipSt = (d) => `<span class="chip ${stDe(d)[1]}">${stDe(d)[0]}</span>`;
  /** O diário pode ser editado por quem está logado? Engenharia: só rascunho. Master: rascunho e aguardando aprovação. */
  const editavel = (d) => !!d && (d.status === 'rascunho' || !d.status || (d.status === 'revisao' && ehMaster()));
  /** Quem é você nos registros do diário (criou, enviou, devolveu). */
  function euMesmo() {
    const e = B.eu() || {};
    if (ehMaster()) { const r = cfgRdo().responsavel; return { uid: e.uid || '', nome: r.nome || 'Responsável técnico', cargo: r.cargo || '', registro: r.registro || '' }; }
    return { uid: e.uid || '', nome: e.nome || '', cargo: e.funcao || '', registro: e.registro || '', assinatura: e.assinatura || '' };
  }
  /** "2,5", "2.5", "1.250,5" e "10%" viram número. */
  function lerNum(v) {
    let t = String(v ?? '').replace('%', '').trim();
    if (!t) return null;
    t = t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t;
    const n = Number(t);
    return isFinite(n) ? n : null;
  }

  /* ---------------- imagens ---------------- */
  async function lerImagem(file) {
    if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* usa <img> */ } }
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui abrir esta imagem.')); i.src = URL.createObjectURL(file); });
  }
  /** Reduz a imagem para o maior lado caber em "max" px. */
  async function reduzir(file, max, tipo = 'image/jpeg', q = 0.72) {
    const img = await lerImagem(file);
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
    const k = Math.min(1, max / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (tipo === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(img, 0, 0, w, h);
    if (img.close) img.close();
    const gerar = (k) => new Promise((res) => c.toBlob(res, tipo, k));
    let blob = await gerar(q);
    // a cópia que fica no sistema tem sempre menos de 1 MB
    if (tipo === 'image/jpeg' && max <= 1600) while (blob && blob.size > 1e6 && q > 0.3) blob = await gerar(q -= 0.12);
    if (!blob) throw new Error('Não consegui preparar a imagem.');
    return { blob, w, h };
  }
  /** A foto como saiu da câmera. Só refaz (em alta) a que passa do limite do envio ou, com soJpeg, a que está em outro formato. */
  async function original(file, limite = 35e6, soJpeg = false) {
    if (file.size <= limite && (!soJpeg || file.type === 'image/jpeg')) return file;
    return (await reduzir(file, 4096, 'image/jpeg', 0.9)).blob;
  }
  // a fiscalização (sistema e portal) prepara as fotos do mesmo jeito
  window.RdoImagem = { reduzir, original };

  /* ---------------- estado ---------------- */
  const est = { filtro: 'andamento', d: null, dId: null, sujo: false, timer: null, servFoto: null, rel: { de: '', ate: '', aprovados: true, serv: '' }, obraRel: null };
  let _redesenhar = false;
  const digitando = () => { const a = document.activeElement; return a && $('#conteudo') && $('#conteudo').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
  function redesenhar() {
    if (Sis.rota().mod !== 'rdo') return;
    if (ui.modalAberto() || digitando() || document.body.classList.contains('imprimindo')) { _redesenhar = true; return; }
    _redesenhar = false; Sis.desenhar(true);
  }
  document.addEventListener('focusout', () => setTimeout(() => { if (_redesenhar && !ui.modalAberto() && !digitando()) { _redesenhar = false; if (Sis.rota().mod === 'rdo') Sis.desenhar(true); } }, 60));
  B.store.ouvir((origem) => {
    if (origem !== 'remoto') return;
    // chegou uma versão nova do diário aberto: a próxima tecla já parte dela, mesmo com o cursor num campo
    const r = est.d && !est.sujo && est.dId ? B.store.get('diarios', est.dId) : null;
    if (r && r.atualizado_em !== est.verD) {
      const podia = editavel(est.d);
      trocarDiario(Object.assign({ id: r.id, obraId: r.grupo }, copia(r.dados))); apoiarDiario();
      const p = Sis.rota().partes;
      if (podia && !editavel(est.d) && Sis.rota().mod === 'rdo' && p[1] === 'd' && p[2] === est.dId) {
        // aprovado ou enviado em outro aparelho com o cursor num campo daqui: fecha a edição já, para ninguém digitar o que não vai valer
        _redesenhar = false; Sis.desenhar(true);
        ui.toast(est.d.status === 'aprovado' ? 'Este diário foi aprovado agora. A edição foi fechada.' : 'Este diário foi enviado para aprovação em outro aparelho.');
        return;
      }
    }
    redesenhar();
  });
  B.ouvirEstado(pintarSync);
  // sessão do Diário expirada aparece no indicador geral (vale para Fiscalização, Área do cliente e Assinar PDF)
  if (Sis.syncExtra) {
    Sis.syncExtra(() => (B.estado().acao === 'relogin'
      ? { cls: 'erro', txt: 'Diário de obra: entre de novo', curto: 'Entrar de novo', acao: 'extra', title: 'A sessão do Diário de obra expirou. Fiscalização, Área do cliente e Assinar PDF dependem dela.' }
      : null), () => modalConectar(true));
    B.ouvirEstado(() => Sis.repintarSync());
  }
  function pintarSync() {
    const st = B.estado();
    pintarEnvio();
    $$('[data-rsync]').forEach((el) => {
      el.className = `r-sync ${st.cls}`;
      el.title = st.title || st.txt;
      el.innerHTML = `<i></i><span>${esc(st.txt)}</span>`;
      el.dataset.acao = st.acao || '';
    });
    // tira o aviso de envio das fotos que já subiram
    $$('.r-ft[data-id] .r-ft-p').forEach((i) => { const id = i.closest('.r-ft').dataset.id; if (est.d && !B.fotos.pendente({ id })) i.remove(); });
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-rsync]');
    if (!el) return;
    if (el.dataset.acao === 'sync') B.sync.agora();
    if (el.dataset.acao === 'relogin') modalConectar(true);
  });
  const syncHTML = () => '<button type="button" class="r-sync" data-rsync></button><div data-renvio role="status" hidden></div>';
  /** Situação das fotos deste aparelho em palavras: o que falta subir e o que a pessoa precisa fazer. */
  function pintarEnvio() {
    const els = $$('[data-renvio]'); if (!els.length) return;
    const f = B.fotos.contagem(), n = f.enviar, sN = n === 1 ? '1 foto' : `${n} fotos`;
    const l = [];
    if (n && !navigator.onLine) l.push(`<b>Sem internet: ${sN} para subir.</b> Estão guardadas neste aparelho. Quando a internet voltar, abra o app e deixe na tela até este aviso sumir.`);
    else if (n) l.push(`<b>${f.erro ? `${sN} ainda não ${n === 1 ? 'subiu' : 'subiram'}.` : `Subindo ${sN}.`}</b> Deixe o app aberto na tela até este aviso sumir.${f.erro ? ` O sistema tenta de novo sozinho. <small>${esc(f.erro)}</small>` : ''}`);
    if (f.ilegiveis) l.push(`<b>${f.ilegiveis === 1 ? 'A original de 1 foto não pôde ser lida' : `As originais de ${f.ilegiveis} fotos não puderam ser lidas`} neste aparelho.</b> No diário, abra a foto marcada com a nuvem, toque em "Trocar a foto" e escolha de novo na galeria.`);
    const h = l.map((t) => `<span>${t}</span>`).join('');
    els.forEach((el) => {
      el.hidden = !l.length;
      el.className = `r-aviso r-envio${f.ilegiveis || (n && f.erro) ? ' erro' : ''}`;
      if (el.dataset.txt !== h) { el.dataset.txt = h; el.innerHTML = h; }
    });
  }

  /* =========================================================
     Conexão com o projeto do RDO
     ========================================================= */
  function htmlConectar(relogin) {
    const fixo = B.projetoFixo();
    const ant = B.projeto();
    const eu = B.eu() || {};
    let email = eu.usuario || B.conta();
    if (!email) { try { email = Sis.sync.info().email || ''; } catch { email = ''; } }
    return `${fixo ? '' : `<label class="f"><span>Endereço do projeto do RDO (Project URL)</span><input class="inp" name="url" value="${esc(ant ? ant.url : '')}" placeholder="https://xxxxxxxx.supabase.co" autocapitalize="off" spellcheck="false"></label>
      <label class="f"><span>Chave pública do projeto do RDO (publishable ou anon)</span><input class="inp" name="chave" value="${esc(ant ? ant.chave : '')}" autocapitalize="off" spellcheck="false"></label>`}
      <label class="f"><span>${eu.usuario ? 'Usuário' : 'E-mail'}</span><input class="inp" ${eu.usuario ? '' : 'type="email"'} name="email" value="${esc(email)}" autocapitalize="off" spellcheck="false"></label>
      <label class="f"><span>Senha deste projeto</span><input class="inp" type="password" name="senha" autocomplete="current-password" ${relogin || email ? 'autofocus' : ''}></label>`;
  }
  async function conectarDe(raiz) {
    const senha = $('[name=senha]', raiz).value;
    await B.conectar({ url: $('[name=url]', raiz) && $('[name=url]', raiz).value, chave: $('[name=chave]', raiz) && $('[name=chave]', raiz).value, email: $('[name=email]', raiz).value, senha });
    // senha do Diário diferente da do sistema: iguala agora, e da próxima vez o login do sistema já abre os dois
    const doLogin = Sis.senhaDoLogin ? Sis.senhaDoLogin() : null;
    if (doLogin && doLogin !== senha && B.perfil() === 'master') {
      try { await B.igualarSenha(doLogin); ui.toast('Pronto: a partir de agora, a senha do sistema também abre o Diário de obra.'); }
      catch (e) { ui.toast(/weak|at least|characters/i.test((e && e.message) || '') ? 'O Diário de obra pede senha com pelo menos 6 caracteres. Troque a senha do sistema para uma mais longa e as duas passam a ser a mesma.' : 'Não foi possível usar a senha do sistema no Diário de obra agora. Ele vai pedir a senha de novo no próximo login.', 'erro'); }
    }
  }
  function modalConectar(relogin) {
    ui.abrirModal({
      titulo: relogin ? 'Entrar de novo no Diário de obra' : 'Conectar o Diário de obra', sub: relogin ? 'A sessão expirou. O que você lançou neste aparelho continua guardado.' : '',
      corpo: htmlConectar(relogin),
      botoes: [{ rot: 'Cancelar' }, { rot: 'Entrar', classe: 'primary', acao: async (m) => { try { await conectarDe(m.el); m.fechar(); ui.toast('Diário de obra conectado.'); Sis.desenhar(true); } catch (e) { ui.toast(e.message, 'erro'); } } }],
    });
  }
  function telaConectar(el) {
    el.innerHTML = `<div class="pagehead"><div><h1>Diário de obra</h1><p>Relatórios diários, fotos e acesso do cliente</p></div></div>
      <div class="card r-con"><div class="hd"><div><h3>Confirme a senha do Diário de obra</h3><p>Só desta vez: a senha do Diário está diferente da do sistema. Depois de entrar, as duas ficam iguais e o login do sistema passa a abrir o Diário de obra sozinho.</p></div></div>
      <form class="bd" id="rdo-con" onsubmit="return false">${htmlConectar(false)}<div class="actions"><button class="btn primary" type="submit">Conectar</button></div></form></div>`;
    $('#rdo-con', el).addEventListener('submit', async (ev) => {
      const b = $('button[type=submit]', ev.target); b.disabled = true;
      try { await conectarDe(ev.target); ui.toast('Diário de obra conectado.'); Sis.desenhar(); } catch (e) { ui.toast(e.message, 'erro'); b.disabled = false; }
    });
  }

  /* =========================================================
     Lista de obras
     ========================================================= */
  function resumoObra(o) {
    const ds = diariosDe(o.id);
    const prog = R.progresso(o, ds);
    const ult = ds[ds.length - 1];
    const pz = R.prazo(o, ds, R.dataRef(o, ds));
    return { ds, prog, ult, pz, rasc: ds.filter((d) => d.status !== 'aprovado' && d.status !== 'revisao').length, rev: ds.filter((d) => d.status === 'revisao').length };
  }
  const barra = (pct, cls = '') => `<div class="r-bar ${cls}"><i style="width:${Math.max(0, Math.min(100, pct || 0)).toFixed(1)}%"></i></div>`;
  /** Diários de todas as obras com a situação pedida (para a fila de aprovação e os devolvidos). */
  const diariosCom = (fn) => obras().flatMap((o) => diariosDe(o.id).filter(fn).map((d) => ({ o, d })));
  function htmlFila() {
    if (ehMaster()) {
      const fila = diariosCom((d) => d.status === 'revisao').sort((a, b) => String((a.d.elaborador || {}).em || '').localeCompare(String((b.d.elaborador || {}).em || '')));
      if (!fila.length) return '';
      return `<section class="card r-fila"><div class="hd"><div><h3>Aguardando a sua aprovação <span class="r-cont">${fila.length}</span></h3><p>Diários enviados pela engenharia. Abra, confira e aprove ou devolva para ajuste.</p></div></div>
        <div class="r-dlist">${fila.map(({ o, d }) => `<a class="r-dl" href="#/rdo/${esc(o.id)}/d/${esc(d.id)}"><span class="r-dl-n">nº ${esc(d.numero)}</span>
          <span class="r-dl-d"><b>${dataBR(d.data)}</b><small>${esc(o.nome)}</small></span>
          <span class="r-dl-i"><span>Enviado por ${esc((d.elaborador && d.elaborador.nome) || 'engenharia')}${d.elaborador && d.elaborador.em ? ' em ' + R.dataHora(d.elaborador.em) : ''}</span></span>${chipSt(d)}</a>`).join('')}</div></section>`;
    }
    if (ehEng()) {
      const dev = diariosCom((d) => (d.status === 'rascunho' || !d.status) && d.devolucao);
      if (!dev.length) return '';
      return `<section class="card r-fila dev"><div class="hd"><div><h3>Devolvidos para ajuste <span class="r-cont">${dev.length}</span></h3><p>Ajuste e envie de novo para aprovação.</p></div></div>
        <div class="r-dlist">${dev.map(({ o, d }) => `<a class="r-dl" href="#/rdo/${esc(o.id)}/d/${esc(d.id)}"><span class="r-dl-n">nº ${esc(d.numero)}</span>
          <span class="r-dl-d"><b>${dataBR(d.data)}</b><small>${esc(o.nome)}</small></span>
          <span class="r-dl-i"><span>${esc(d.devolucao.obs || 'Sem observação')}</span></span>${chipSt(d)}</a>`).join('')}</div></section>`;
    }
    return '';
  }
  function telaLista(el) {
    const todas = obras();
    const lista = todas.filter((o) => (est.filtro === 'concluida' ? o.situacao === 'concluida' : o.situacao !== 'concluida'));
    const cfg = cfgRdo();
    const master = ehMaster();
    const faltaCfg = master && (!cfg.ponte.url || !cfg.assinatura);
    const eu = B.eu() || {};
    el.innerHTML = `<div class="pagehead"><div><h1>Diário de obra</h1><p>${master ? `${todas.filter((o) => o.situacao !== 'concluida').length} em andamento` : `${esc(eu.nome || '')}${eu.funcao ? ' · ' + esc(eu.funcao) : ''}`}</p></div>
      <div class="actions">${master ? `<a class="btn" href="${rotaAcessos()}">${icone('chave')}Acessos</a><a class="btn" href="#/rdo/config">${icone('config')}Configurações</a><button class="btn primary" data-a="rdo-nova-obra">${icone('mais')}Nova obra</button>` : `<a class="btn" href="#/rdo/conta">${icone('config')}Minha conta</a>`}</div></div>
      ${syncHTML()}
      ${faltaCfg ? `<a class="r-aviso" href="${!window.PORTAL_SESSAO && cfg.ponte.url ? '#/configuracoes/empresa' : '#/rdo/config'}">${icone('info')}<span>${[!cfg.ponte.url && 'Configure a ponte do Google Drive para guardar as fotos em alta qualidade', !cfg.assinatura && 'envie a imagem da sua assinatura'].filter(Boolean).join(' e ')}.</span></a>` : ''}
      ${ehEng() && !eu.assinatura ? `<a class="r-aviso" href="#/rdo/conta">${icone('info')}<span>Envie a imagem da sua assinatura em Minha conta. Ela sai nos diários que você enviar para aprovação.</span></a>` : ''}
      ${htmlFila()}
      <div class="seg r-filtro"><button class="${est.filtro !== 'concluida' ? 'on' : ''}" data-a="rdo-filtro" data-f="andamento">Em andamento</button><button class="${est.filtro === 'concluida' ? 'on' : ''}" data-a="rdo-filtro" data-f="concluida">Concluídas</button></div>
      ${lista.length ? `<div class="r-obras">${lista.map((o) => {
        const r = resumoObra(o);
        return `<div class="card r-obra"><a class="r-obra-l" href="#/rdo/${esc(o.id)}">
          <div class="r-obra-t"><b>${esc(o.nome)}</b>${o.contrato ? `<span class="chip neutro">${esc(o.contrato)}</span>` : ''}</div>
          <small>${esc(o.contratante || 'Sem contratante')}</small>
          <div class="r-obra-p"><span>Avanço</span><b>${R.fmtPct(r.prog.geral, 1)}</b></div>${barra(r.prog.geral)}
          <div class="r-obra-m"><span>${r.pz.decorrido !== null && r.pz.atual ? `Dia ${r.pz.decorrido} de ${r.pz.atual}` : 'Prazo não informado'}</span><span>${r.ult ? `Último: nº ${esc(r.ult.numero)} em ${dataBR(r.ult.data)}` : 'Sem diários'}</span></div></a>
          <div class="r-obra-a"><span class="r-obra-ch">${r.rev ? `<span class="chip atencao">${r.rev} aguardando aprovação</span>` : ''}${r.rasc ? `<span class="chip neutro">${r.rasc} ${r.rasc === 1 ? 'rascunho' : 'rascunhos'}</span>` : ''}</span><button class="btn sm suave" data-a="rdo-novo-diario" data-o="${esc(o.id)}">${icone('mais')}Diário de hoje</button></div></div>`;
      }).join('')}</div>` : `<div class="card"><div class="empty"><b>${est.filtro === 'concluida' ? 'Nenhuma obra concluída' : master ? 'Nenhuma obra em andamento' : 'Nenhuma obra liberada para você'}</b>${est.filtro === 'concluida' ? '' : master ? 'Cadastre a obra com a lista de serviços do contrato para começar os diários.' : 'Quando a Souza Engenharia liberar uma obra para o seu acesso, ela aparece aqui.'}</div></div>`}`;
    pintarSync();
  }
  A['rdo-filtro'] = (b) => { est.filtro = b.dataset.f; Sis.desenhar(true); };

  A['rdo-nova-obra'] = () => novaObra();
  /** Etapas e serviços do Diário a partir de um orçamento (com o peso de cada item no valor, se pedir). */
  function etapasDoOrcamento(orc, comPeso) {
    const c = Sis.orcamentos.calcular(orc), tot = c.direto || 0;
    return orc.etapas.map((e, i) => ({ id: rid(), num: String(i + 1), titulo: e.titulo || '', servicos: e.itens.map((l, j) => { const v = (c.m.get(l.id) || {}).tot || 0; return { id: rid(), num: `${i + 1}.${j + 1}`, desc: l.desc || '', peso: comPeso && tot ? Math.round((v / tot) * 10000) / 100 : null }; }) }));
  }
  /** Obra nova no Diário. Com `pre` ({ servicoId }), já vem do serviço contratado em Clientes. */
  function novaObra(pre = {}) {
    if (!ehMaster()) return;
    const sv = pre.servicoId && Sis.comercial ? Sis.comercial.servico(pre.servicoId) : null;
    const O = Sis.orcamentos;
    const ligados = sv && O ? O.doServico(sv.id).filter((o) => !o.tecnico) : [];
    const orcs = ligados.length ? ligados : O && sv ? O.soltosDe(sv.clienteId).filter((o) => !o.tecnico) : [];
    const ct = sv && Sis.contratos ? Sis.contratos.doServico(sv.id) : null;
    const nc = sv ? Sis.clientes.nome(sv.clienteId) : '';
    const areaSv = sv && Sis.ligacoes ? Sis.ligacoes.doServico(sv.id).areaServicos.find((x) => x.painel && !x.painel.rdoObraId) : null;
    let sel;
    ui.abrirModal({
      titulo: 'Nova obra', sub: 'Depois você completa os serviços do contrato, a mão de obra e quem acessa a obra.',
      corpo: `<div class="grid2">
        <label class="f req span2"><span>Nome da obra</span><input class="inp" name="nome" value="${esc(ligados.length ? ligados[0].titulo.replace(` - ${nc}`, '') : sv ? sv.tipo || '' : '')}" placeholder="Ex.: Construção da quadra" autofocus></label>
        <label class="f"><span>Contrato</span><input class="inp" name="contrato" value="${esc((ct && ct.codigo) || (ligados[0] && ligados[0].codigo) || '')}" placeholder="Ex.: SE253.QUA" autocapitalize="characters"></label>
        <label class="f"><span>Data de início</span><input class="inp" type="date" name="inicio" value="${hojeISO()}"></label>
        <div class="span2" id="rdo-n-cli"></div>
        <label class="f"><span>Prazo contratual (dias)</span><input class="inp" name="prazo" inputmode="numeric" value="${esc(ct ? (String(ct.prazo || '').match(/^\s*(\d+)\s*dias?\s*(corridos)?\s*$/i) || [])[1] || '' : '')}" placeholder="Ex.: 92"></label>
        ${orcs.length ? `<label class="f span2"><span>Serviços do contrato</span><select class="inp" name="orc">${orcs.map((o) => `<option value="${esc(o.id)}">Puxar do orçamento ${esc([o.codigo, o.titulo].filter(Boolean).join(' · '))}</option>`).join('')}<option value="" ${ligados.length ? '' : 'selected'}>Cadastrar depois</option></select><small class="muted">As etapas e os itens vêm com a mesma numeração, e o peso, da participação de cada um no valor.</small></label>` : ''}
        ${areaSv ? `<label class="chk span2"><input type="checkbox" name="mostrar" checked><span>Mostrar os diários aprovados no painel da obra que o cliente vê</span></label>` : ''}
      </div>`,
      aoAbrir: (m) => { sel = Sis.seletorCliente($('#rdo-n-cli', m), { clienteId: sv ? sv.clienteId : '', rotulo: 'Contratante (cadastro de clientes)' }); },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Criar obra', classe: 'primary', acao: (m) => {
          const nome = $('[name=nome]', m.el).value.trim();
          if (!nome) { $('[name=nome]', m.el).classList.add('erro'); return; }
          const erro = sel.validar(); if (erro) { ui.toast(erro); return; }
          const cfg = cfgRdo();
          const cliId = sel.valor().clienteId;
          const cli = cliId ? Sis.clientes.get(cliId) : null;
          const prazo = parseInt($('[name=prazo]', m.el).value, 10);
          const orcSel = $('[name=orc]', m.el), orcEsc = orcSel && orcSel.value ? O.um(orcSel.value) : null;
          const o = normalizarObra({
            id: uid(), nome, contrato: $('[name=contrato]', m.el).value.trim(), clienteId: cliId || '',
            contratante: cli ? cli.nome : '', local: cli ? cli.endereco || '' : '', responsavel: cfg.responsavel.nome,
            dataInicio: $('[name=inicio]', m.el).value || '', prazoDias: prazo > 0 ? prazo : null, situacao: 'andamento',
            servicoId: sv ? sv.id : '', etapas: orcEsc ? etapasDoOrcamento(orcEsc, true) : [], grupos: R.GRUPOS_PADRAO.map(([g, fs]) => ({ id: rid(), nome: g, funcoes: fs.map((f) => ({ id: rid(), nome: f })) })), equipamentos: [],
            assinantes: { responsavel: Object.assign({}, cfg.responsavel) }, criadoEm: new Date().toISOString(),
          });
          salvarObra(o);
          if (areaSv && $('[name=mostrar]', m.el).checked) { const x = Sis.areaCliente.servico(areaSv.id); if (x && x.painel) { x.painel.rdoObraId = o.id; Sis.areaCliente.salvarServico(x); } }
          m.fechar();
          location.hash = `#/rdo/${o.id}/cadastro`;
          const ns = R.servicos(o).length;
          ui.toast(ns ? `Obra criada com ${ns} serviços do orçamento. Confira os pesos.` : 'Obra criada. Agora cadastre os serviços do contrato.');
        },
      }],
    });
  }
  Sis.rdoObra = { novaDoServico: (sid) => { if (B.pronto()) novaObra({ servicoId: sid }); else B.iniciar().then(() => novaObra({ servicoId: sid })); } };

  /* =========================================================
     Obra: topo, abas
     ========================================================= */
  const ABAS = [['diarios', 'Diários', 'rdo'], ['servicos', 'Serviços e avanço', 'lista'], ['relatorios', 'Relatórios', 'relatorio'], ['cadastro', 'Cadastro da obra', 'editar']];
  function telaObra(el, id, aba) {
    const o = obra(id);
    if (!o) { el.innerHTML = '<div class="card"><div class="empty"><b>Obra não encontrada</b><a href="#/rdo">Ver as obras</a></div></div>'; return; }
    normalizarObra(o);
    if (aba === 'cadastro' && !ehMaster()) aba = 'diarios';
    const r = resumoObra(o);
    const kpis = aba === 'diarios' || aba === 'servicos' ? `<div class="r-kpis">
      <div><span>Avanço da obra</span><b>${R.fmtPct(r.prog.geral, 1)}</b>${barra(r.prog.geral)}</div>
      <div><span>Prazo</span><b>${r.pz.decorrido !== null && r.pz.atual ? `Dia ${r.pz.decorrido} de ${r.pz.atual}` : '-'}</b><small>${r.pz.aVencer === null || !r.pz.atual ? 'Informe início e prazo no cadastro' : r.pz.aVencer >= 0 ? `${R.dias(r.pz.aVencer)} a vencer · término ${dataBR(r.pz.termino)}` : `${R.dias(-r.pz.aVencer)} além do prazo`}</small></div>
      <div><span>Diários</span><b>${r.ds.length}</b><small>${[r.rev && `${r.rev} aguardando aprovação`, r.rasc && `${r.rasc} em rascunho`].filter(Boolean).join(' · ') || (r.ds.length ? 'Todos aprovados' : 'Nenhum ainda')}</small></div>
      <div><span>Último diário</span><b>${r.ult ? `nº ${esc(r.ult.numero)}` : '-'}</b><small>${r.ult ? `${dataBR(r.ult.data)}, ${R.diaSemana(r.ult.data).toLowerCase()}` : 'Nenhum ainda'}</small></div>
    </div>` : '';
    let corpo = '';
    if (aba === 'servicos') corpo = htmlServicos(o, r);
    else if (aba === 'relatorios') corpo = htmlRelatorios(o, r);
    else if (aba === 'cadastro') corpo = htmlCadastro(o, r);
    else corpo = htmlDiarios(o, r);
    el.innerHTML = `<div class="r-ob" data-obra="${esc(o.id)}">
      <div class="ob-topo"><a class="btn icon" href="#/rdo" aria-label="Voltar para as obras">${icone('esq')}</a>
        <div class="tit"><b>${esc(o.nome)}</b><span>${esc([o.contrato, o.contratante].filter(Boolean).join(' · ') || 'Obra')}</span></div>
        <div class="actions">${o.servicoId && Sis.ligacoes && Sis.comercial && Sis.comercial.servico(o.servicoId) ? `<button class="btn icon" data-a="lg-servico" data-id="${esc(o.servicoId)}" title="Tudo deste serviço: orçamento, contrato, obra" aria-label="Tudo deste serviço">${icone('vinculo')}</button>` : ''}${o.drivePasta ? `<a class="btn icon" href="${esc(o.drivePasta)}" target="_blank" rel="noopener" title="Fotos da obra no Drive" aria-label="Fotos da obra no Drive">${icone('galeria')}</a>` : ''}<button class="btn primary" data-a="rdo-novo-diario" data-o="${esc(o.id)}">${icone('mais')}<span>Novo diário</span></button></div></div>
      ${syncHTML()}
      <nav class="ob-abas">${ABAS.filter(([k]) => k !== 'cadastro' || ehMaster()).map(([k, n, ic]) => `<a href="#/rdo/${esc(o.id)}${k === 'diarios' ? '' : '/' + k}" class="${k === aba ? 'ativo' : ''}">${icone(ic)}${n}</a>`).join('')}</nav>
      ${kpis}
      <div id="rdo-corpo">${corpo}</div></div>`;
    pintarSync();
    if (aba === 'cadastro') { ligarCadastro(el, o); pintarAcessosObra(o); }
  }
  /** Lista de quem acessa a obra, no cadastro (vem do banco, precisa de internet). */
  async function pintarAcessosObra(o) {
    const alvo = () => $('[data-q="acessos-obra"]');
    if (!navigator.onLine) { if (alvo()) alvo().innerHTML = '<p class="small muted">Sem internet para mostrar os acessos agora.</p>'; return; }
    try {
      const lista = (await B.rpc('rdo_acessos_lista')) || [];
      const daObra = lista.filter((a) => (a.obras || []).includes(o.id));
      if (!alvo()) return;
      alvo().innerHTML = daObra.length ? `<div class="r-ac-mini">${daObra.map((a) => `<span class="r-ac-p ${a.ativo ? '' : 'off'}">${icone('pessoa')}<b>${esc(a.perfil === 'cliente' ? a.usuario : a.nome)}</b><small>${a.perfil === 'engenharia' ? 'Engenharia' : 'Cliente'}${a.ativo ? '' : ' · desativado'}</small></span>`).join('')}</div>`
        : '<p class="small muted">Ninguém além de você. Em "Gerenciar acessos" você cria o acesso da engenharia e dos clientes e libera esta obra.</p>';
    } catch (e) { if (alvo()) alvo().innerHTML = `<p class="small muted">Não foi possível carregar os acessos: ${esc(e.message)}</p>`; }
  }

  /* ---------------- aba Diários ---------------- */
  function htmlDiarios(o, r) {
    const semServ = !R.servicos(o).length;
    const ds = r.ds.slice().reverse();
    const clima = (d) => R.PERIODOS.map(([k]) => (d.clima && d.clima[k] && d.clima[k].tempo ? `<span title="${esc(R.nomeDe(R.TEMPOS, d.clima[k].tempo))}">${R.iconeTempo(d.clima[k].tempo)}</span>` : '<span class="r-sem">-</span>')).join('');
    return `${semServ && ehMaster() ? `<a class="r-aviso" href="#/rdo/${esc(o.id)}/cadastro">${icone('info')}<span>Cadastre os serviços do contrato para ligar atividades e fotos a cada serviço.</span></a>` : ''}
      ${ds.length ? `<div class="card r-dlist">${ds.map((d) => `<a class="r-dl" href="#/rdo/${esc(o.id)}/d/${esc(d.id)}">
        <span class="r-dl-n">nº ${esc(d.numero)}</span>
        <span class="r-dl-d"><b>${dataBR(d.data)}</b><small>${R.diaSemana(d.data)}</small></span>
        <span class="r-dl-c">${clima(d)}</span>
        <span class="r-dl-i"><span>${(d.atividades || []).length} ${(d.atividades || []).length === 1 ? 'atividade' : 'atividades'}</span><span>${R.totalMao(o, d)} na obra</span><span>${(d.fotos || []).length} ${(d.fotos || []).length === 1 ? 'foto' : 'fotos'}</span>${(d.ocorrencias || []).length ? `<span class="r-oc-n">${(d.ocorrencias || []).length} ${(d.ocorrencias || []).length === 1 ? 'ocorrência' : 'ocorrências'}</span>` : ''}</span>
        ${chipSt(d)}</a>`).join('')}</div>`
        : `<div class="card"><div class="empty"><b>Nenhum diário ainda</b>Toque em "Novo diário" para registrar o dia de hoje.</div></div>`}`;
  }

  /* ---------------- novo diário ---------------- */
  A['rdo-novo-diario'] = (b) => {
    const o = obra(b.dataset.o); if (!o) return;
    const ds = diariosDe(o.id);
    const ult = ds[ds.length - 1];
    ui.abrirModal({
      titulo: 'Novo diário', sub: esc(o.nome),
      corpo: `<label class="f"><span>Data do diário</span><input class="inp" type="date" name="data" value="${hojeISO()}"></label>
        <p class="small aviso-campo" data-q="existe" hidden></p>
        ${ult ? `<label class="chk"><input type="checkbox" name="copiar" checked> <span>Copiar do diário nº ${esc(ult.numero)} (${dataBR(ult.data)}): clima, mão de obra, equipamentos e as atividades que ainda não foram concluídas. Fotos, ocorrências e assinaturas não são copiadas.</span></label>` : ''}`,
      aoAbrir: (m) => {
        const inp = $('[name=data]', m), av = $('[data-q=existe]', m);
        const ver = () => { const ex = ds.find((d) => d.data === inp.value); av.hidden = !ex; if (ex) av.textContent = `Já existe o diário nº ${ex.numero} nesta data. Você pode criar outro mesmo assim.`; };
        inp.addEventListener('input', ver); ver();
      },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Criar diário', classe: 'primary', acao: (m) => {
          const data = $('[name=data]', m.el).value;
          if (!data) { ui.toast('Informe a data.'); return; }
          const cp = $('[name=copiar]', m.el) && $('[name=copiar]', m.el).checked ? ult : null;
          // atividade concluída (100% nela ou no serviço até esta data) não passa para o próximo diário
          const avanco = cp ? R.progresso(o, ds, { ate: data }).por : null;
          const cheio = (v) => v !== null && v !== undefined && v !== '' && Number(v) >= 100;
          const concluida = (a) => cheio(a.pct) || !!(a.servicoId && avanco && avanco.has(a.servicoId) && avanco.get(a.servicoId).pct >= 100);
          const deixadas = cp ? (cp.atividades || []).filter(concluida).length : 0;
          const d = {
            id: uid(), obraId: o.id, numero: ds.reduce((mx, x) => Math.max(mx, Number(x.numero) || 0), 0) + 1, data, status: 'rascunho',
            clima: cp && cp.clima ? copia(cp.clima) : { manha: { tempo: '', cond: '' }, tarde: { tempo: '', cond: '' }, chuvaMm: null },
            mao: cp ? copia(cp.mao || {}) : {}, equip: cp ? copia(cp.equip || {}) : {},
            atividades: cp ? copia(cp.atividades || []).filter((a) => !concluida(a)).map((a) => Object.assign(a, { id: rid() })) : [],
            ocorrencias: [], fotos: [], obs: '', criadoEm: new Date().toISOString(),
            criadoPor: (({ uid: u, nome }) => ({ uid: u, nome }))(euMesmo()),
          };
          gravarDiario(d);
          m.fechar();
          location.hash = `#/rdo/${o.id}/d/${d.id}`;
          if (deixadas) ui.toast(`${deixadas} ${deixadas === 1 ? 'atividade concluída não foi copiada' : 'atividades concluídas não foram copiadas'}.`);
        },
      }],
    });
  };

  /* =========================================================
     Diário do dia
     ========================================================= */
  function salvarDepois() {
    est.sujo = true;
    const s = $('#rdo-salvo'); if (s) { s.textContent = 'Salvando…'; s.className = 'o-salvo salvando'; }
    clearTimeout(est.timer); est.timer = setTimeout(salvarAgora, 600);
  }
  function salvarAgora() {
    clearTimeout(est.timer); est.timer = null;
    if (!est.sujo || !est.d) return;
    est.sujo = false;
    // o mesmo diário mudou em outro aparelho enquanto este editava: ficam as duas mudanças
    const r = B.store.get('diarios', est.d.id);
    if (r && est.baseD && est.baseD.id === r.id && r.atualizado_em !== est.verD) { const meu = copia(est.d), oid = est.d.obraId; delete meu.id; delete meu.obraId; trocarDiario(Object.assign({ id: r.id, obraId: oid }, copia(Sis.util.mesclar(est.baseD.dados, meu, r.dados)))); }
    gravarDiario(est.d); apoiarDiario();
    const s = $('#rdo-salvo'); if (s) { s.textContent = 'Salvo'; s.className = 'o-salvo ok'; }
  }
  /** Guarda a versão em que a edição se apoia. */
  function apoiarDiario() { const r = est.d && B.store.get('diarios', est.d.id); est.verD = r ? r.atualizado_em : null; est.baseD = r ? { id: r.id, dados: copia(r.dados) } : null; }
  /** Troca o conteúdo mantendo o mesmo objeto, que os campos da tela já usam. */
  function trocarDiario(novo) { if (!est.d || est.d.id !== novo.id) { est.d = novo; return; } Object.keys(est.d).forEach((k) => { delete est.d[k]; }); Object.assign(est.d, novo); }
  /** Grava já a alteração feita por botão (clima, adicionar, tirar). */
  function salvarJa() { est.sujo = true; salvarAgora(); }
  window.addEventListener('beforeunload', salvarAgora);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvarAgora(); });

  function abrirDiario(id) {
    const r = B.store.get('diarios', id);
    if (!r) return null;
    const fresco = Object.assign({ id: r.id, obraId: r.grupo }, copia(r.dados));
    if (est.dId !== id) { salvarAgora(); est.dId = id; est.d = fresco; est.servFoto = null; est.titFoto = ''; apoiarDiario(); }
    else if (!est.sujo) { est.d = fresco; apoiarDiario(); }
    else {
      const rem = new Map((fresco.fotos || []).map((f) => [f.id, f]));
      est.d.fotos = (est.d.fotos || []).map((f) => { const x = rem.get(f.id); return x && x.drive && !f.drive ? Object.assign({}, f, { drive: x.drive }) : f; });
      if (!est.d.drivePasta) est.d.drivePasta = fresco.drivePasta;
    }
    const d = est.d;
    d.clima = d.clima || { manha: {}, tarde: {} };
    R.PERIODOS.forEach(([k]) => { d.clima[k] = d.clima[k] || {}; });
    d.mao = d.mao || {}; d.equip = d.equip || {};
    d.atividades = d.atividades || []; d.ocorrencias = d.ocorrencias || []; d.fotos = d.fotos || [];
    return d;
  }
  /** % de cada serviço antes deste diário. */
  function pctAntes(o, d) {
    const ds = diariosDe(o.id).filter((x) => x.id !== d.id && (x.data < d.data || (x.data === d.data && (x.numero || 0) < (d.numero || 0))));
    return R.progresso(o, ds).por;
  }
  const opcoesServ = (o, sel, comGeral) => {
    const ets = o.etapas.filter((e) => e.servicos.length);
    return (comGeral ? `<option value="" ${!sel ? 'selected' : ''}>${comGeral}</option>` : '')
      + ets.map((e) => `<optgroup label="${esc(R.rotEtapa(e))}">${e.servicos.map((s) => `<option value="${esc(s.id)}" ${sel === s.id ? 'selected' : ''}>${esc(R.rotServ(s))}</option>`).join('')}</optgroup>`).join('');
  };

  function telaDiario(el, obraId, dId) {
    const o = obra(obraId);
    const d = o && abrirDiario(dId);
    if (!o || !d) { el.innerHTML = `<div class="card"><div class="empty"><b>Diário não encontrado</b><a href="#/rdo/${esc(obraId)}">Voltar para a obra</a></div></div>`; return; }
    normalizarObra(o);
    const aprovado = d.status === 'aprovado';
    const pode = editavel(d);
    // anterior e próximo da mesma obra, sem voltar para a lista
    const seq = diariosDe(o.id), pos = seq.findIndex((x) => x.id === d.id);
    const ir = (x, dir) => (x
      ? `<a class="btn icon" href="#/rdo/${esc(o.id)}/d/${esc(x.id)}" data-nav-rdo="${dir}" title="${dir === 'ant' ? 'Diário anterior' : 'Próximo diário'}: nº ${esc(x.numero)}, ${dataBR(x.data)}" aria-label="${dir === 'ant' ? 'Diário anterior' : 'Próximo diário'}">${icone(dir === 'ant' ? 'esq' : 'dir')}</a>`
      : `<button class="btn icon" disabled aria-label="${dir === 'ant' ? 'Este é o primeiro diário' : 'Este é o último diário'}">${icone(dir === 'ant' ? 'esq' : 'dir')}</button>`);
    const nav = seq.length > 1 ? `<span class="r-ed-nav">${ir(seq[pos - 1], 'ant')}<small>${pos + 1} de ${seq.length}</small>${ir(seq[pos + 1], 'prox')}</span>` : '';
    const topo = `<div class="ob-topo r-ed-topo"><a class="btn icon" href="#/rdo/${esc(o.id)}" aria-label="Voltar para a obra">${icone('esq')}</a>
      <div class="tit"><b>RDO nº ${esc(d.numero)}</b><span>${R.diaSemana(d.data)}, ${dataBR(d.data)} · ${esc(o.nome)}</span></div>
      <div class="actions">${nav}${chipSt(d)}${pode ? '<span class="o-salvo ok" id="rdo-salvo">Salvo</span>' : ''}
        ${d.drivePasta ? `<a class="btn icon" href="${esc(d.drivePasta)}" target="_blank" rel="noopener" title="Fotos em alta qualidade no Drive" aria-label="Fotos em alta qualidade">${icone('galeria')}</a>` : ''}
        <button class="btn icon" data-a="rdo-imprimir-diario" title="Imprimir ou salvar PDF" aria-label="Imprimir ou salvar PDF">${icone('imprimir')}</button>
        <button class="btn icon" data-a="rdo-diario-mais" aria-label="Mais opções">${icone('pontos')}</button></div></div>`;
    if (!pode) {
      // aprovado (todos) ou aguardando aprovação (engenharia): só leitura
      const quem = (d.elaborador && d.elaborador.nome) || '';
      const card = aprovado
        ? `<div class="card r-apv"><div class="bd"><div class="r-apv-l">${icone('aprovar')}<div><b>Aprovado em ${R.dataHora(d.aprovadoEm)}</b><small>${esc((d.aprovador && d.aprovador.nome) || '')}${quem ? `. Elaborado por ${esc(quem)}` : ''}. Este diário aparece para os clientes da obra.</small></div></div>
          <div class="actions">${ehMaster() ? `<button class="btn" data-a="rdo-reabrir">${icone('editar')}Reabrir para editar</button>` : ''}<button class="btn" data-a="rdo-imprimir-diario">${icone('imprimir')}Imprimir ou salvar PDF</button></div></div></div>`
        : `<div class="card r-apv rev"><div class="bd"><div class="r-apv-l">${icone('relogio')}<div><b>Enviado para aprovação${d.elaborador && d.elaborador.em ? ' em ' + R.dataHora(d.elaborador.em) : ''}</b><small>Aguardando a aprovação do responsável técnico. Enquanto isso, o diário fica travado para edição.</small></div></div>
          <div class="actions"><button class="btn" data-a="rdo-puxar">${icone('editar')}Puxar de volta para editar</button><button class="btn" data-a="rdo-imprimir-diario">${icone('imprimir')}Imprimir ou salvar PDF</button></div></div></div>`;
      el.innerHTML = `<div class="r-ed">${topo}${syncHTML()}${card}
        <div class="r-papel" data-papel>${R.diarioHTML({ obra: o, diario: d, diarios: diariosDe(o.id), aprovacoes: [], empresa: cfgRdo().empresa, logoSouza: logoSouza(), fotoSrc: (f) => B.fotos.src(f) })}</div></div>`;
      pintarSync();
      R.ajustarZoom($('[data-papel]', el));
      return;
    }
    const antes = pctAntes(o, d);
    const temServ = R.servicos(o).length > 0;
    if (est.servFoto === null) est.servFoto = (d.atividades.find((a) => a.servicoId) || {}).servicoId || '';
    const seg = (p, k, lista, curto) => `<div class="r-op" data-p="${p}" data-k="${k}">${lista.map(([v, n]) => `<button type="button" data-a="rdo-clima" data-p="${p}" data-k="${k}" data-v="${v}" class="${d.clima[p][k] === v ? 'on' : ''}" title="${esc(n)}">${k === 'tempo' ? R.iconeTempo(v) : ''}<span>${esc(curto ? curto[v] : n)}</span></button>`).join('')}</div>`;
    const CT = { claro: 'Claro', parcial: 'Parcial', nublado: 'Nublado', chuvoso: 'Chuva', forte: 'Forte' };
    const CC = { praticavel: 'Praticável', parcial: 'Parcial', impraticavel: 'Impraticável' };
    const total = R.totalMao(o, d);
    const choveuSemOc = R.choveu(d) && !d.ocorrencias.some((x) => x.tipo === 'clima');
    const outro = d.criadoPor && d.criadoPor.uid && d.criadoPor.uid !== (B.eu() || {}).uid ? d.criadoPor.nome : '';
    const aviso = d.status === 'revisao'
      ? `<div class="r-aviso r-rev">${icone('relogio')}<span><b>Enviado por ${esc((d.elaborador && d.elaborador.nome) || 'engenharia')}${d.elaborador && d.elaborador.em ? ' em ' + R.dataHora(d.elaborador.em) : ''}.</b> Confira, ajuste se precisar e aprove. Se faltar algo, devolva para ajuste.</span><button class="btn sm" data-a="rdo-devolver">${icone('esq')}Devolver para ajuste</button></div>`
      : d.devolucao && ehEng() ? `<div class="r-aviso r-dev">${icone('info')}<span><b>Devolvido para ajuste${d.devolucao.nome ? ' por ' + esc(d.devolucao.nome) : ''} em ${R.dataHora(d.devolucao.em)}.</b> ${esc(d.devolucao.obs || '')}</span></div>`
      : outro && ehMaster() ? `<p class="small muted r-outro">Rascunho de ${esc(outro)}. Vocês podem editar ao mesmo tempo: o sistema junta as mudanças (no mesmo campo, vale a última).</p>` : '';
    el.innerHTML = `<div class="r-ed">${topo}${syncHTML()}${aviso}
      <section class="card"><div class="hd"><h3>Dia</h3></div><div class="bd grid2">
        <label class="f"><span>Data</span><input class="inp" type="date" data-d="data" value="${esc(d.data)}"></label>
        <label class="f"><span>Número do relatório</span><input class="inp" inputmode="numeric" data-d="numero" value="${esc(d.numero)}"></label></div></section>

      <section class="card"><div class="hd"><h3>Condição climática</h3></div><div class="bd r-clima">
        ${R.PERIODOS.map(([p, n]) => `<div class="r-cl"><b>${n}</b>${seg(p, 'tempo', R.TEMPOS, CT)}${seg(p, 'cond', R.CONDICOES, CC)}</div>`).join('')}
        <label class="f r-mm"><span>Chuva no dia (mm, opcional)</span><input class="inp" inputmode="decimal" data-d="clima.chuvaMm" value="${esc(d.clima.chuvaMm ?? '')}" placeholder="0"></label>
      </div></section>

      <section class="card"><div class="hd"><h3>Mão de obra <span class="r-cont" id="rdo-mo-total">${total}</span></h3>${o.grupos.length ? '' : `<a class="link" href="#/rdo/${esc(o.id)}/cadastro">Cadastrar funções</a>`}</div><div class="bd r-mo">
        ${o.grupos.filter((g) => g.funcoes.length).map((g) => `<div class="r-mo-g"><div class="r-mo-gt">${esc(g.nome)} <span data-gt="${esc(g.id)}">${g.funcoes.reduce((s, f) => s + (Number(d.mao[f.id]) || 0), 0)}</span></div>
          ${g.funcoes.map((f) => stepper('mao', f.id, f.nome, d.mao[f.id])).join('')}</div>`).join('') || '<p class="muted small">Nenhuma função cadastrada para esta obra.</p>'}
      </div></section>

      ${o.equipamentos.length ? `<section class="card"><div class="hd"><h3>Equipamentos</h3></div><div class="bd r-mo"><div class="r-mo-g">${o.equipamentos.map((e) => stepper('equip', e.id, e.nome, d.equip[e.id])).join('')}</div></div></section>` : ''}

      <section class="card"><div class="hd"><h3>Atividades <span class="r-cont">${d.atividades.length}</span></h3></div><div class="bd r-ats">
        ${d.atividades.map((a) => {
          const ant = a.servicoId && antes.get(a.servicoId) ? antes.get(a.servicoId).pct : null;
          const v = R.num(a.pct);
          return `<div class="r-at" data-at="${esc(a.id)}">
            <div class="r-at-l1">${temServ ? `<select class="inp" data-at-k="servicoId">${opcoesServ(o, a.servicoId, 'Atividade sem serviço do contrato')}</select>` : ''}
              <button class="btn icon" data-a="rdo-at-x" data-id="${esc(a.id)}" aria-label="Tirar atividade">${icone('lixo')}</button></div>
            ${!a.servicoId ? `<input class="inp" data-at-k="titulo" value="${esc(a.titulo || '')}" placeholder="O que foi feito">` : ''}
            <div class="r-at-l2">
              <label class="f"><span>Início</span><input class="inp" type="time" data-at-k="ini" value="${esc(a.ini || '')}"></label>
              <label class="f"><span>Fim</span><input class="inp" type="time" data-at-k="fim" value="${esc(a.fim || '')}"></label>
              <label class="f"><span>% acumulado${ant !== null ? ` (antes ${R.fmtPct(ant)})` : ''}</span><input class="inp" inputmode="decimal" data-at-k="pct" value="${esc(a.pct ?? '')}" placeholder="${ant !== null ? esc(String(ant).replace('.', ',')) : '0'}"></label>
              <span class="r-at-st" data-st="${esc(a.id)}">${v === null ? '' : R.statusPct(v)}</span></div>
            <textarea class="inp" rows="2" data-at-k="desc" placeholder="Descrição do que foi executado">${esc(a.desc || '')}</textarea></div>`;
        }).join('') || '<p class="muted small">Nenhuma atividade ainda.</p>'}
        <div class="actions"><button class="btn" data-a="rdo-at-mais">${icone('mais')}Atividade</button></div>
      </div></section>

      <section class="card"><div class="hd"><h3>Ocorrências <span class="r-cont">${d.ocorrencias.length}</span></h3></div><div class="bd r-ats">
        ${choveuSemOc ? `<div class="r-sug">${R.iconeTempo('chuvoso')}<span>Choveu neste dia. Quer registrar a ocorrência de chuva?</span><button class="btn sm suave" data-a="rdo-oc-chuva">Registrar</button></div>` : ''}
        ${d.ocorrencias.map((x) => `<div class="r-at" data-oc="${esc(x.id)}">
          <div class="r-at-l1"><select class="inp" data-oc-k="tipo">${R.OCORRENCIAS.map(([k, n]) => `<option value="${k}" ${x.tipo === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
            <button class="btn icon" data-a="rdo-oc-x" data-id="${esc(x.id)}" aria-label="Tirar ocorrência">${icone('lixo')}</button></div>
          <div class="r-at-l2"><label class="f"><span>Impacto no prazo</span><select class="inp" data-oc-k="impacto">${R.IMPACTOS.map(([k, n]) => `<option value="${k}" ${(x.impacto || 'nenhum') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            ${x.impacto && x.impacto !== 'nenhum' ? `<label class="f"><span>Dias</span><input class="inp" inputmode="numeric" data-oc-k="dias" value="${esc(x.dias ?? '')}" placeholder="0"></label>` : ''}</div>
          <textarea class="inp" rows="2" data-oc-k="desc" placeholder="O que aconteceu">${esc(x.desc || '')}</textarea></div>`).join('') || (choveuSemOc ? '' : '<p class="muted small">Nenhuma ocorrência.</p>')}
        <div class="actions"><button class="btn" data-a="rdo-oc-mais">${icone('mais')}Ocorrência</button></div>
      </div></section>

      <section class="card"><div class="hd"><h3>Fotos <span class="r-cont">${d.fotos.length}</span></h3>${d.drivePasta ? `<a class="link" href="${esc(d.drivePasta)}" target="_blank" rel="noopener">Ver em alta qualidade</a>` : ''}</div><div class="bd">
        <div class="r-fpx">${temServ ? `<label class="f"><span>O que as próximas fotos mostram</span><select class="inp" id="rdo-serv-foto">${opcoesServ(o, est.servFoto, OUTRO_ASSUNTO)}</select></label>` : ''}
          <div data-q="tit-foto" ${temServ && est.servFoto ? 'hidden' : ''}>${campoTitulo(o, est.titFoto || '', { id: 'rdo-tit-foto', rot: temServ ? 'Escreva o assunto' : 'O que as próximas fotos mostram' })}</div></div>
        <div class="actions r-foto-bt"><label class="btn primary">${icone('camera')}Tirar foto<input type="file" accept="image/*" capture="environment" data-fotos hidden></label>
          <label class="btn">${icone('galeria')}Da galeria<input type="file" accept="image/*" multiple data-fotos hidden></label></div>
        ${htmlGruposFotos(o, d)}
      </div></section>

      <section class="card"><div class="hd"><h3>Observações</h3></div><div class="bd"><textarea class="inp" rows="3" data-d="obs" placeholder="Visitas, orientações, pendências do dia">${esc(d.obs || '')}</textarea></div></section>

      ${ehMaster() ? `<div class="r-aprovar"><button class="btn primary grande" data-a="rdo-aprovar">${icone('aprovar')}Aprovar diário</button><p class="small muted">Depois de aprovado, o diário sai com a sua assinatura e aparece para os clientes da obra.</p></div>`
        : `<div class="r-aprovar"><button class="btn primary grande" data-a="rdo-enviar">${icone('enviar')}Enviar para aprovação</button><p class="small muted">O diário vai para a aprovação do responsável técnico com a sua assinatura em "Elaborado por". Enquanto ele não aprovar, você pode puxar de volta.</p></div>`}
    </div>`;
    pintarSync();
  }
  /* fotos do diário: agrupadas pelo assunto (o serviço ou o texto escrito), com um toque para mudar o grupo inteiro */
  const OUTRO_ASSUNTO = 'Outro assunto (escrever)';
  /** Assuntos já escritos nas fotos desta obra, do mais recente para o mais antigo. */
  function assuntosUsados(o, max = 6) {
    const vistos = new Map();
    diariosDe(o.id).reverse().forEach((x) => (x.fotos || []).forEach((f) => { const t = String(f.legenda || '').trim(); if (!f.servicoId && t && t.length <= 60 && !vistos.has(norm(t))) vistos.set(norm(t), t); }));
    return [...vistos.values()].slice(0, max);
  }
  function campoTitulo(o, valor, { id = '', rot = 'Escreva o assunto', dica = 'Ex.: Limpeza e organização do canteiro' } = {}) {
    const us = assuntosUsados(o);
    return `<label class="f"><span>${rot}</span><input class="inp" ${id ? `id="${id}"` : ''} data-tit-foto maxlength="120" autocapitalize="sentences" enterkeyhint="done" value="${esc(valor)}" placeholder="${esc(dica)}"></label>
      ${us.length ? `<div class="r-ass">${us.map((t) => `<button type="button" data-a="rdo-assunto" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}`;
  }
  A['rdo-assunto'] = (b) => {
    const inp = $('[data-tit-foto]', b.closest('.r-ass').parentElement); if (!inp) return;
    inp.value = b.dataset.v;
    if (inp.id === 'rdo-tit-foto') est.titFoto = inp.value;
  };
  const chaveFoto = (f) => `${f.servicoId || ''}|${String(f.legenda || '').trim()}`;
  function htmlGruposFotos(o, d) {
    if (!d.fotos.length) return '';
    const serv = R.servicos(o), gs = new Map();
    d.fotos.forEach((f) => { const k = chaveFoto(f); if (!gs.has(k)) gs.set(k, []); gs.get(k).push(f); });
    return [...gs.values()].map((fs) => {
      const f0 = fs[0], s = serv.find((x) => x.id === f0.servicoId), leg = String(f0.legenda || '').trim(), vazio = !s && !leg;
      return `<div class="r-fg"><button type="button" class="r-fg-t${vazio ? ' vazio' : ''}" data-a="rdo-foto-grupo" data-id="${esc(f0.id)}">
          <span><b>${esc(leg || (s ? R.rotServ(s) : 'Escreva o que estas fotos mostram'))}</b><small>${leg && s ? esc(R.rotServ(s)) + ' · ' : ''}${fs.length} ${fs.length === 1 ? 'foto' : 'fotos'}${vazio ? ' · no relatório sai "Geral da obra"' : ''}</small></span><i>${icone('editar')}Mudar</i></button>
        <div class="r-fts">${fs.map((f) => { const pd = B.fotos.pendente(f); return `<button type="button" class="r-ft" data-a="rdo-foto" data-id="${esc(f.id)}" aria-label="Abrir a foto"><img src="${esc(B.fotos.src(f))}" alt="" loading="lazy">${pd ? `<i class="r-ft-p" title="${pd.print ? 'Enviando' : 'Aguardando o Drive'}">${icone('nuvemPend')}</i>` : ''}</button>`; }).join('')}</div></div>`;
    }).join('');
  }
  /** Muda o assunto de todas as fotos do grupo de uma vez. */
  A['rdo-foto-grupo'] = (b) => {
    const ctx = contexto(); if (!ctx || !editavel(ctx.d)) return;
    const { o, d } = ctx, f0 = d.fotos.find((x) => x.id === b.dataset.id); if (!f0) return;
    const ids = new Set(d.fotos.filter((x) => chaveFoto(x) === chaveFoto(f0)).map((x) => x.id)), temServ = R.servicos(o).length > 0;
    ui.abrirModal({
      titulo: ids.size === 1 ? 'O que esta foto mostra' : `O que estas ${ids.size} fotos mostram`,
      corpo: `${temServ ? `<label class="f"><span>Serviço</span><select class="inp" name="serv">${opcoesServ(o, f0.servicoId, OUTRO_ASSUNTO)}</select></label>` : ''}
        <div>${campoTitulo(o, f0.legenda || '', { rot: 'Texto que sai embaixo da foto', dica: 'Vazio: usa o nome do serviço' })}</div>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => {
        const sv = $('[name=serv]', m.el), leg = $('[data-tit-foto]', m.el).value.trim();
        // est.d pode ter sido trocado por uma mudança de outro aparelho: procura as fotos de novo
        est.d.fotos.forEach((x) => { if (ids.has(x.id)) { if (sv) x.servicoId = sv.value; x.legenda = leg; } });
        est.sujo = true; salvarAgora(); m.fechar(); repintar();
      } }],
    });
  };
  const stepper = (tipo, id, nome, v) => `<div class="r-st"><span>${esc(nome)}</span><div><button type="button" class="btn icon" data-a="rdo-menos" data-t="${tipo}" data-id="${esc(id)}" aria-label="Menos">−</button><b data-q="${tipo}:${esc(id)}">${Number(v) || 0}</b><button type="button" class="btn icon" data-a="rdo-mais" data-t="${tipo}" data-id="${esc(id)}" aria-label="Mais">+</button></div></div>`;

  /* edição do diário */
  function contexto() {
    const r = Sis.rota();
    if (r.mod !== 'rdo' || r.partes[1] !== 'd' || !est.d) return null;
    const o = obra(r.partes[0]);
    return o ? { o: normalizarObra(o), d: est.d } : null;
  }
  const repintar = () => Sis.desenhar(true);
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (!t.closest || !t.closest('.r-ed') || !est.d) return;
    const d = est.d;
    if (t.id === 'rdo-tit-foto') { est.titFoto = t.value; return; }
    if (t.dataset.d) {
      let v = t.value;
      if (t.dataset.d === 'numero') v = parseInt(v, 10) || '';
      if (t.dataset.d === 'clima.chuvaMm') v = lerNum(v);
      const ks = t.dataset.d.split('.');
      let alvo = d; ks.slice(0, -1).forEach((k) => { alvo[k] = alvo[k] || {}; alvo = alvo[k]; });
      alvo[ks[ks.length - 1]] = v;
      salvarDepois();
    }
    const at = t.closest('[data-at]');
    if (at && t.dataset.atK && t.tagName !== 'SELECT') {
      const a = d.atividades.find((x) => x.id === at.dataset.at); if (!a) return;
      let v = t.value;
      if (t.dataset.atK === 'pct') { v = lerNum(v); v = v === null ? null : Math.max(0, Math.min(100, v)); const st = $(`[data-st="${a.id}"]`); if (st) st.textContent = v === null ? '' : R.statusPct(v); }
      a[t.dataset.atK] = v;
      salvarDepois();
    }
    const oc = t.closest('[data-oc]');
    if (oc && t.dataset.ocK && t.tagName !== 'SELECT') {
      const x = d.ocorrencias.find((y) => y.id === oc.dataset.oc); if (!x) return;
      x[t.dataset.ocK] = t.dataset.ocK === 'dias' ? (parseInt(t.value, 10) || null) : t.value;
      salvarDepois();
    }
  });
  document.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (!t.closest || !t.closest('.r-ed') || !est.d) return;
    const d = est.d;
    if (t.dataset.d === 'data') { salvarJa(); repintar(); return; }
    const at = t.closest('[data-at]');
    if (at && t.dataset.atK === 'servicoId') {
      const a = d.atividades.find((x) => x.id === at.dataset.at);
      if (a) { a.servicoId = t.value; if (a.servicoId) est.servFoto = a.servicoId; salvarJa(); repintar(); }
      return;
    }
    const oc = t.closest('[data-oc]');
    if (oc && t.tagName === 'SELECT') {
      const x = d.ocorrencias.find((y) => y.id === oc.dataset.oc);
      if (x) { x[t.dataset.ocK] = t.value; salvarJa(); if (t.dataset.ocK === 'impacto') repintar(); }
      return;
    }
    if (t.id === 'rdo-serv-foto') {
      est.servFoto = t.value;
      const bx = $('[data-q=tit-foto]'); if (bx) { bx.hidden = !!t.value; if (!t.value) { const i = $('input', bx); if (i) i.focus(); } }
      return;
    }
    if (t.matches('[data-fotos]') && t.files && t.files.length) {
      const arqs = Array.from(t.files); t.value = '';
      await adicionarFotos(arqs);
    }
  });
  A['rdo-clima'] = (b) => {
    if (!est.d) return;
    const c = est.d.clima[b.dataset.p] = est.d.clima[b.dataset.p] || {};
    c[b.dataset.k] = c[b.dataset.k] === b.dataset.v ? '' : b.dataset.v;
    salvarJa(); repintar();
  };
  function passo(b, delta) {
    if (!est.d) return;
    const m = b.dataset.t === 'equip' ? est.d.equip : est.d.mao;
    m[b.dataset.id] = Math.max(0, (Number(m[b.dataset.id]) || 0) + delta);
    const el = $(`[data-q="${b.dataset.t}:${b.dataset.id}"]`); if (el) el.textContent = m[b.dataset.id];
    const ctx = contexto();
    if (ctx && b.dataset.t === 'mao') {
      const tot = $('#rdo-mo-total'); if (tot) tot.textContent = R.totalMao(ctx.o, est.d);
      ctx.o.grupos.forEach((g) => { const e = $(`[data-gt="${g.id}"]`); if (e) e.textContent = g.funcoes.reduce((s, f) => s + (Number(est.d.mao[f.id]) || 0), 0); });
    }
    salvarDepois();
  }
  A['rdo-mais'] = (b) => passo(b, 1);
  A['rdo-menos'] = (b) => passo(b, -1);
  A['rdo-at-mais'] = () => {
    if (!est.d) return;
    const ult = est.d.atividades[est.d.atividades.length - 1];
    est.d.atividades.push({ id: rid(), servicoId: '', titulo: '', ini: ult ? ult.ini : '08:00', fim: ult ? ult.fim : '17:00', pct: null, desc: '' });
    salvarJa(); repintar();
    setTimeout(() => { const l = $$('.r-ats [data-at]'); const u = l[l.length - 1]; if (u) { u.scrollIntoView({ block: 'center' }); const s = $('select, input', u); if (s) s.focus(); } }, 50);
  };
  A['rdo-at-x'] = (b) => { if (!est.d) return; est.d.atividades = est.d.atividades.filter((a) => a.id !== b.dataset.id); salvarJa(); repintar(); };
  A['rdo-oc-mais'] = () => { if (!est.d) return; est.d.ocorrencias.push({ id: rid(), tipo: 'outro', impacto: 'nenhum', dias: null, desc: '' }); salvarJa(); repintar(); };
  A['rdo-oc-chuva'] = () => {
    if (!est.d) return;
    const per = R.PERIODOS.filter(([k]) => est.d.clima[k] && R.CHUVA.has(est.d.clima[k].tempo)).map(([, n]) => n.toLowerCase());
    const imp = R.impraticavel(est.d);
    est.d.ocorrencias.push({ id: rid(), tipo: 'clima', impacto: imp ? 'atraso' : 'nenhum', dias: imp ? 1 : null, desc: `Chuva${per.length ? ' no período da ' + per.join(' e da ') : ''}${imp ? ', com serviços externos impraticáveis' : ''}.` });
    salvarJa(); repintar();
  };
  A['rdo-oc-x'] = (b) => { if (!est.d) return; est.d.ocorrencias = est.d.ocorrencias.filter((x) => x.id !== b.dataset.id); salvarJa(); repintar(); };

  /* fotos */
  async function adicionarFotos(arqs) {
    const ctx = contexto(); if (!ctx) return;
    const { o, d } = ctx;
    const serv = $('#rdo-serv-foto') ? $('#rdo-serv-foto').value : '';
    const leg = serv ? '' : String(est.titFoto || '').trim();
    let n = 0;
    ui.toast(arqs.length > 1 ? `Preparando ${arqs.length} fotos…` : 'Preparando a foto…');
    for (const arq of arqs) {
      try {
        const red = await reduzir(arq, 1280, 'image/jpeg', 0.72);
        const id = uid();
        const path = `${o.id}/${d.id}/${id}.jpg`;
        d.fotos.push({ id, servicoId: serv, legenda: leg, path, w: red.w, h: red.h, drive: null, em: new Date().toISOString() });
        est.sujo = true; salvarAgora();
        try { const og = await original(arq); await B.fotos.adicionar({ id, obraId: o.id, diarioId: d.id, path, print: red.blob, original: og, tipo: og.type }); }
        catch (e) { d.fotos = d.fotos.filter((x) => x.id !== id); est.sujo = true; salvarAgora(); throw e; } // não coube no aparelho: não deixa no diário uma foto que nunca vai subir
        n++;
      } catch (e) { ui.toast(`${arq.name}: ${e.message}`, 'erro'); }
    }
    if (n) ui.toast(n === 1 ? 'Foto adicionada.' : `${n} fotos adicionadas.`);
    repintar();
  }
  const escolherFoto = (fn) => {
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', () => { if (inp.files && inp.files[0]) fn(inp.files[0]); });
    inp.click();
  };
  /** Troca a imagem de uma foto do diário: fica no mesmo lugar, com o mesmo serviço e legenda. A antiga sai do Supabase e do Drive. */
  async function trocarFoto(fotoId, arq) {
    const ctx = contexto(); if (!ctx) return;
    const { o, d } = ctx;
    const i = d.fotos.findIndex((x) => x.id === fotoId); if (i < 0) return;
    const velha = d.fotos[i];
    ui.toast('Preparando a foto…');
    try {
      const red = await reduzir(arq, 1280, 'image/jpeg', 0.72);
      const og = await original(arq);
      const id = uid(), path = `${o.id}/${d.id}/${id}.jpg`;
      d.fotos[i] = Object.assign({}, velha, { id, path, w: red.w, h: red.h, drive: null, em: new Date().toISOString() });
      est.sujo = true; salvarAgora();
      try { await B.fotos.adicionar({ id, obraId: o.id, diarioId: d.id, path, print: red.blob, original: og, tipo: og.type }); }
      catch (e) { d.fotos = d.fotos.map((x) => (x.id === id ? velha : x)); est.sujo = true; salvarAgora(); throw e; }
      await B.fotos.apagar(velha);
      repintar();
      ui.toast('Foto trocada. Ela já está subindo.');
    } catch (e) { ui.toast(`${arq.name}: ${e.message}`, 'erro'); }
  }
  A['rdo-foto-trocar'] = (b) => {
    const ctx = contexto(); if (!ctx) return;
    if (!editavel(ctx.d)) { ui.toast(ehMaster() ? 'Reabra o diário para trocar a foto.' : 'Este diário não está em rascunho. Puxe de volta (ou peça para reabrir) para trocar a foto.'); return; }
    const id = b.dataset.id;
    escolherFoto((arq) => trocarFoto(id, arq));
  };
  A['rdo-foto'] = (b) => {
    const ctx = contexto(); if (!ctx) return;
    const { o, d } = ctx;
    const f = d.fotos.find((x) => x.id === b.dataset.id); if (!f) return;
    const pd = B.fotos.pendente(f);
    ui.abrirModal({
      titulo: 'Foto', largo: true,
      corpo: `<div class="r-ft-g"><img src="${esc(B.fotos.src(f))}" alt="" data-foto="${esc(f.id)}"></div>
        <div class="grid2"><label class="f"><span>Serviço</span><select class="inp" name="serv">${opcoesServ(o, f.servicoId, OUTRO_ASSUNTO)}</select></label>
        <label class="f"><span>Texto que sai embaixo da foto</span><input class="inp" name="leg" maxlength="120" value="${esc(f.legenda || '')}" placeholder="Vazio: usa o nome do serviço"></label></div>
        <p class="small muted">${f.drive && f.drive.url ? `<a href="${esc(f.drive.url)}" target="_blank" rel="noopener">Abrir a original no Drive</a>` : pd ? (pd.ilegivel ? 'A original não pôde ser lida neste aparelho. Toque em "Trocar a foto" e escolha de novo na galeria.' : pd.print ? 'Enviando a foto…' : 'A original ainda está subindo para o Drive. Deixe o app aberto.') : ''}</p>`,
      botoes: [
        { rot: 'Trocar a foto', esq: true, acao: (m) => { m.fechar(); escolherFoto((arq) => trocarFoto(f.id, arq)); } },
        { rot: 'Excluir foto', classe: 'danger', esq: true, acao: async (m) => { d.fotos = d.fotos.filter((x) => x.id !== f.id); est.sujo = true; salvarAgora(); await B.fotos.apagar(f); m.fechar(); repintar(); ui.toast('Foto excluída.'); } },
        { rot: 'Cancelar' },
        { rot: 'Salvar', classe: 'primary', acao: (m) => { f.servicoId = $('[name=serv]', m.el).value; f.legenda = $('[name=leg]', m.el).value.trim(); est.sujo = true; salvarAgora(); m.fechar(); repintar(); } },
      ],
    });
  };

  /* aprovar, reabrir, excluir */
  A['rdo-aprovar'] = async () => {
    if (!ehMaster()) return;
    const ctx = contexto(); if (!ctx) return;
    const { o, d } = ctx;
    const cfg = cfgRdo();
    const faltas = [];
    if (!d.atividades.length) faltas.push('nenhuma atividade registrada');
    if (!R.PERIODOS.some(([k]) => d.clima[k] && d.clima[k].tempo)) faltas.push('clima não informado');
    if (!cfg.assinatura) faltas.push('sem imagem da sua assinatura (envie em Configurações)');
    const semOrig = cfg.ponte.url ? d.fotos.filter((f) => !(f.drive && f.drive.id)).length : 0;
    if (semOrig) faltas.push(`${semOrig === 1 ? '1 foto ainda não tem' : `${semOrig} fotos ainda não têm`} a original no Drive (se aprovar antes, o link pode não ser gravado no diário)`);
    const ok = await ui.confirmar({ titulo: `Aprovar o RDO nº ${d.numero}?`, msg: `${faltas.length ? 'Atenção: ' + faltas.join(', ') + '.\n\n' : ''}O diário sai aprovado com a sua assinatura, data e hora, e passa a aparecer para os clientes da obra.`, ok: 'Aprovar' });
    if (!ok) return;
    d.status = 'aprovado';
    d.aprovadoEm = new Date().toISOString();
    delete d.devolucao;
    d.aprovador = Object.assign({}, cfg.responsavel, o.assinantes.responsavel && o.assinantes.responsavel.nome ? o.assinantes.responsavel : {}, { assinatura: cfg.assinatura });
    est.sujo = true; salvarAgora();
    ui.toast('Diário aprovado.');
    repintar();
  };
  A['rdo-reabrir'] = async () => {
    if (!ehMaster()) return;
    const ctx = contexto(); if (!ctx) return;
    const { d } = ctx;
    const ok = await ui.confirmar({ titulo: 'Reabrir para editar?', msg: 'O diário volta a rascunho e some para os clientes da obra até você aprovar de novo.', ok: 'Reabrir' });
    if (!ok) return;
    d.status = 'rascunho'; delete d.aprovadoEm;
    est.sujo = true; salvarAgora();
    B.store.lista('aprovacoes').filter((r) => r.dados && r.dados.diarioId === d.id).forEach((r) => B.store.excluir('aprovacoes', r.id));
    repintar();
  };
  /** Engenharia: manda o diário para a aprovação do responsável técnico, com a assinatura de quem elaborou. */
  A['rdo-enviar'] = async () => {
    if (!ehEng()) return;
    const ctx = contexto(); if (!ctx) return;
    const { d } = ctx;
    const eu = euMesmo();
    const faltas = [];
    if (!d.atividades.length) faltas.push('nenhuma atividade registrada');
    if (!R.PERIODOS.some(([k]) => d.clima[k] && d.clima[k].tempo)) faltas.push('clima não informado');
    if (!eu.assinatura) faltas.push('você ainda não enviou a imagem da sua assinatura (Minha conta)');
    const ok = await ui.confirmar({ titulo: `Enviar o RDO nº ${d.numero} para aprovação?`, msg: `${faltas.length ? 'Atenção: ' + faltas.join(', ') + '.\n\n' : ''}O diário vai para o responsável técnico e fica travado para edição até ele aprovar ou devolver. Enquanto ele não aprovar, você pode puxar de volta.`, ok: 'Enviar' });
    if (!ok) return;
    d.status = 'revisao';
    d.elaborador = { uid: eu.uid, nome: eu.nome, cargo: eu.cargo, registro: eu.registro, assinatura: eu.assinatura, em: new Date().toISOString() };
    delete d.devolucao;
    est.sujo = true; salvarAgora();
    ui.toast(B.fotos.contagem().enviar ? 'Diário enviado. As fotos ainda estão subindo: deixe o app aberto.' : 'Diário enviado para aprovação.');
    repintar();
  };
  A['rdo-puxar'] = async () => {
    if (!ehEng()) return;
    const ctx = contexto(); if (!ctx) return;
    const { d } = ctx;
    if (d.status !== 'revisao') return;
    const ok = await ui.confirmar({ titulo: 'Puxar de volta para editar?', msg: 'O diário sai da fila de aprovação e volta a rascunho. Depois de ajustar, envie de novo.', ok: 'Puxar de volta' });
    if (!ok) return;
    const atual = B.store.get('diarios', d.id);
    if (atual && atual.dados.status === 'aprovado') { ui.toast('Este diário acabou de ser aprovado.'); repintar(); return; }
    d.status = 'rascunho'; delete d.elaborador;
    est.sujo = true; salvarAgora();
    repintar();
  };
  /** Master: devolve o diário enviado para a engenharia ajustar, com uma observação. */
  A['rdo-devolver'] = () => {
    if (!ehMaster()) return;
    const ctx = contexto(); if (!ctx) return;
    const { d } = ctx;
    ui.abrirModal({
      titulo: `Devolver o RDO nº ${d.numero}?`, sub: `Volta para ${esc((d.elaborador && d.elaborador.nome) || 'quem elaborou')} como rascunho.`,
      corpo: '<label class="f"><span>O que precisa ajustar</span><textarea class="inp" name="obs" rows="4" placeholder="Ex.: incluir as fotos da concretagem e corrigir o efetivo da tarde" autofocus></textarea></label>',
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Devolver', classe: 'primary', acao: (m) => {
          const obs = $('[name=obs]', m.el).value.trim();
          if (!obs) { $('[name=obs]', m.el).classList.add('erro'); return; }
          salvarAgora();
          d.status = 'rascunho';
          d.devolucao = { em: new Date().toISOString(), obs, nome: euMesmo().nome };
          delete d.elaborador;
          est.sujo = true; salvarAgora();
          m.fechar();
          ui.toast('Diário devolvido para ajuste.');
          repintar();
        },
      }],
    });
  };
  A['rdo-diario-mais'] = () => {
    const ctx = contexto(); if (!ctx) return;
    const { o, d } = ctx;
    ui.abrirModal({
      titulo: `RDO nº ${d.numero}`, folha: true,
      corpo: `<div class="r-menu"><button class="btn" data-q="pdf">${icone('imprimir')}Imprimir ou salvar PDF</button>${d.drivePasta ? `<a class="btn" href="${esc(d.drivePasta)}" target="_blank" rel="noopener">${icone('galeria')}Fotos em alta qualidade</a>` : ''}${ehMaster() || (ehEng() && editavel(d)) ? `<button class="btn danger" data-q="x">${icone('lixo')}Excluir este diário</button>` : ''}</div>`,
      aoAbrir: (el, m) => {
        $('[data-q=pdf]', el).addEventListener('click', () => { m.fechar(); A['rdo-imprimir-diario'](); });
        if ($('[data-q=x]', el)) $('[data-q=x]', el).addEventListener('click', async () => {
          m.fechar();
          const ok = await ui.confirmar({ titulo: `Excluir o RDO nº ${d.numero}?`, msg: `${d.fotos.length ? `${d.fotos.length === 1 ? 'A foto deste diário também será apagada' : `As ${d.fotos.length} fotos deste diário também serão apagadas`}. ` : ''}${d.drivePasta ? 'A pasta dele no Drive vai para a lixeira, onde fica por 30 dias.' : 'Esta ação não tem volta.'}`, ok: 'Excluir', perigo: true });
          if (!ok) return;
          const pastaDrive = d.drivePasta || (B.store.get('diarios', d.id) || { dados: {} }).dados.drivePasta;
          for (const f of d.fotos) await B.fotos.apagar(f);
          clearTimeout(est.timer); est.sujo = false; est.dId = null; est.d = null;
          B.store.excluir('diarios', d.id);
          if (pastaDrive) await B.fotos.apagarPasta(pastaDrive);
          location.hash = `#/rdo/${o.id}`;
          ui.toast('Diário excluído.');
        });
      },
    });
  };

  /* =========================================================
     Serviços e avanço
     ========================================================= */
  function htmlServicos(o, r) {
    const p = r.prog;
    if (!p.servicos.length) return `<div class="card"><div class="empty"><b>Nenhum serviço cadastrado</b>${ehMaster() ? `<a href="#/rdo/${esc(o.id)}/cadastro">Cadastrar os serviços do contrato</a>` : 'O responsável técnico ainda não cadastrou os serviços desta obra.'}</div></div>`;
    const linha = (s) => { const x = p.por.get(s.id); return `<tr class="r-sv" data-a="rdo-hist" data-id="${esc(s.id)}"><td class="r-num">${esc(s.num || '')}</td><td>${esc(s.desc)}${x.hist.some((h) => h.fotos.length) ? ` <span class="r-fn">${icone('camera')}${x.hist.reduce((t, h) => t + h.fotos.length, 0)}</span>` : ''}</td><td class="num r-peso">${R.num(s.peso) === null ? '-' : String(s.peso).replace('.', ',')}</td><td class="r-pc"><span>${R.fmtPct(x.pct)}</span>${barra(x.pct, x.pct >= 100 ? 'ok' : x.pct > 0 ? 'and' : '')}</td></tr>`; };
    return `<p class="small muted r-pesos">${p.pesoIgual ? 'Nenhum serviço tem peso: todos pesam igual no avanço. Defina os pesos no cadastro da obra.' : `Soma dos pesos: ${String(Math.round(p.totalPeso * 100) / 100).replace('.', ',')}. O avanço de cada etapa e da obra é a média ponderada pelos pesos.${p.semPeso ? ` ${p.semPeso} ${p.semPeso === 1 ? 'serviço está' : 'serviços estão'} sem peso e não ${p.semPeso === 1 ? 'conta' : 'contam'} no total.` : ''}`}
      · Concluídos ${p.cont.concluido} · Em andamento ${p.cont.andamento} · Não iniciados ${p.cont.nao}</p>
      <div class="card"><div class="bd flush tblwrap"><table class="tbl r-tsv"><thead><tr><th>Item</th><th>Serviço</th><th class="num r-peso">Peso</th><th>Executado</th></tr></thead><tbody>
      ${o.etapas.map((e) => `<tr class="r-et"><td class="r-num">${esc(e.num || '')}</td><td>${esc(e.titulo || 'Etapa')}</td><td class="num r-peso">${(() => { const t = e.servicos.reduce((s, x) => s + (R.num(x.peso) || 0), 0); return t ? String(Math.round(t * 100) / 100).replace('.', ',') : '-'; })()}</td><td class="r-pc"><span>${R.fmtPct(p.etapas.get(e.id), 1)}</span>${barra(p.etapas.get(e.id))}</td></tr>${e.servicos.map(linha).join('')}`).join('')}
      </tbody></table></div></div>`;
  }
  A['rdo-hist'] = (el) => {
    const id = $('.r-ob') && $('.r-ob').dataset.obra;
    const o = id && obra(id); if (!o) return;
    normalizarObra(o);
    const ds = diariosDe(o.id);
    const p = R.progresso(o, ds);
    const s = p.servicos.find((x) => x.id === el.dataset.id); if (!s) return;
    const x = p.por.get(s.id);
    const hist = x.hist.slice().reverse();
    ui.abrirModal({
      titulo: R.rotServ(s), sub: `${esc(R.rotEtapa(s.etapa))} · ${R.fmtPct(x.pct)} ${R.statusPct(x.pct).toLowerCase()}${x.horas ? ` · ${R.fmtHoras(x.horas)} registradas` : ''}`, largo: true,
      corpo: `${barra(x.pct, x.pct >= 100 ? 'ok' : 'and')}
        ${hist.length ? `<div class="r-hist">${hist.map((h) => `<div class="r-h"><div class="r-h-t"><a href="#/rdo/${esc(o.id)}/d/${esc(h.diarioId)}">${dataBR(h.data)} · RDO nº ${esc(h.numero)}</a><span>${h.horas ? R.fmtHoras(h.horas) : ''}</span><span>${h.de !== h.para ? `De <b>${R.fmtPct(h.de)}</b> para <b>${R.fmtPct(h.para)}</b>` : `<b>${R.fmtPct(h.para)}</b>`}</span></div>
          ${h.descs.length ? `<p>${h.descs.map(esc).join('<br>')}</p>` : ''}
          ${h.fotos.length ? `<div class="r-h-f">${h.fotos.map((f) => `<a href="${esc((f.drive && f.drive.url) || B.fotos.src(f))}" target="_blank" rel="noopener"><img src="${esc(B.fotos.src(f))}" alt="" loading="lazy"></a>`).join('')}</div>` : ''}</div>`).join('')}</div>`
          : '<p class="muted">Este serviço ainda não aparece em nenhum diário.</p>'}`,
      botoes: [{ rot: 'Fechar' }],
    });
  };

  /* =========================================================
     Relatórios por categoria
     ========================================================= */
  const RELS = [
    ['diarios', 'Diários do período', 'Todos os diários do período num PDF só, um por página.'],
    ['clima', 'Chuvas e clima', 'Dias com chuva, dias impraticáveis e chuva acumulada.'],
    ['ocorrencias', 'Ocorrências', 'Ocorrências por tipo, com os dias de atraso e de aditivo de prazo.'],
    ['prazo', 'Prazo da obra', 'Prazo contratual, aditivos, decorrido, a vencer e término previsto.'],
    ['mao', 'Mão de obra', 'Efetivo por dia e por função, com o total de homens-dia.'],
    ['avanco', 'Avanço físico', 'Percentual de cada serviço e etapa no início e no fim do período.'],
    ['fotos', 'Fotográfico por serviço', 'As fotos de cada serviço em ordem de data.'],
  ];
  function htmlRelatorios(o, r) {
    if (est.obraRel !== o.id) { est.obraRel = o.id; est.rel = { de: o.dataInicio || (r.ds[0] && r.ds[0].data) || hojeISO(), ate: hojeISO(), aprovados: true, serv: '' }; }
    const rel = est.rel;
    return `<div class="card r-rel-p"><div class="bd"><div class="r-rel-f">
        <label class="f"><span>De</span><input class="inp" type="date" data-rel="de" value="${esc(rel.de)}"></label>
        <label class="f"><span>Até</span><input class="inp" type="date" data-rel="ate" value="${esc(rel.ate)}"></label>
        <label class="chk"><input type="checkbox" data-rel="aprovados" ${rel.aprovados ? 'checked' : ''}> <span>Só diários aprovados</span></label></div></div></div>
      <div class="r-rels">${RELS.map(([k, n, t]) => `<div class="card"><div class="hd"><div><h3>${n}</h3><p>${t}</p></div></div><div class="bd">
        ${k === 'fotos' ? `<label class="f"><span>Serviço</span><select class="inp" data-rel="serv">${opcoesServ(o, rel.serv, 'Todos os serviços com fotos')}</select></label>` : ''}
        <button class="btn" data-a="rdo-rel" data-k="${k}">${icone('imprimir')}Imprimir ou salvar PDF</button></div></div>`).join('')}</div>`;
  }
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t.dataset || !t.dataset.rel) return;
    est.rel[t.dataset.rel] = t.type === 'checkbox' ? t.checked : t.value;
  });

  function cabRel(o, titulo, rel) {
    const e = cfgRdo().empresa;
    return `<div class="rp-head"><div class="rp-logo r-rp-logos"><img src="${esc(logoSouza())}" alt="${esc(e.nome)}">${o.logoCliente && o.logoCliente.url ? `<img src="${esc(o.logoCliente.url)}" alt="">` : ''}</div>
      <div class="rp-tit"><h1>${esc(titulo)}</h1><div>${esc(o.nome)}</div><div>${rel ? `Período de ${dataBR(rel.de)} a ${dataBR(rel.ate)}` : ''}</div></div></div>
      <div class="rp-obra"><div><b>Obra:</b> ${esc(o.nome)}</div><div><b>Contrato:</b> ${esc(o.contrato || '-')}</div>
        <div><b>Contratante:</b> ${esc(o.contratante || '-')}</div><div><b>Local:</b> ${esc(o.local || '-')}</div>
        <div><b>Responsável:</b> ${esc(o.responsavel || '-')}</div><div><b>Emitido em:</b> ${dataBR(hojeISO())}</div></div>`;
  }
  const kp = (itens) => `<div class="rp-kpis">${itens.map(([a, b]) => `<div><span>${esc(a)}</span><b>${b}</b></div>`).join('')}</div>`;
  function relatorio(k, o) {
    const rel = est.rel;
    const todos = diariosDe(o.id);
    const base = rel.aprovados ? todos.filter((d) => d.status === 'aprovado') : todos;
    const ds = base.filter((d) => (!rel.de || d.data >= rel.de) && (!rel.ate || d.data <= rel.ate));
    const nomeRel = (RELS.find((x) => x[0] === k) || [])[1];
    const vazio = '<p class="obs">Nenhum diário no período.</p>';
    if (k === 'diarios') {
      if (!ds.length) return null;
      const aps = aprovacoesDe(o.id);
      return ds.map((d, i) => R.diarioHTML({ obra: o, diario: d, diarios: todos, aprovacoes: aps, empresa: cfgRdo().empresa, logoSouza: logoSouza(), fotoSrc: (f) => B.fotos.src(f), quebra: i > 0 })).join('');
    }
    let corpo = '';
    if (k === 'clima') {
      const chuva = ds.filter(R.choveu), impr = ds.filter(R.impraticavel);
      const mm = ds.reduce((s, d) => s + (R.num(d.clima && d.clima.chuvaMm) || 0), 0);
      const per = (d, p) => { const c = (d.clima && d.clima[p]) || {}; return c.tempo ? `${R.nomeDe(R.TEMPOS, c.tempo)}${c.cond ? ', ' + R.nomeDe(R.CONDICOES, c.cond).toLowerCase() : ''}` : '-'; };
      corpo = kp([['Diários no período', ds.length], ['Dias com chuva', chuva.length], ['Dias impraticáveis', impr.length], ['Chuva acumulada', mm ? String(Math.round(mm * 10) / 10).replace('.', ',') + ' mm' : '-']])
        + (ds.length ? `<h2>Dia a dia</h2><table><thead><tr><th>Data</th><th>Dia</th><th>RDO</th><th>Manhã</th><th>Tarde</th><th class="num">Chuva (mm)</th></tr></thead><tbody>
          ${ds.map((d) => `<tr class="${R.choveu(d) ? 'sub' : ''}"><td>${dataBR(d.data)}</td><td>${R.diaSemana(d.data)}</td><td>${esc(d.numero)}</td><td>${per(d, 'manha')}</td><td>${per(d, 'tarde')}</td><td class="num">${R.num(d.clima && d.clima.chuvaMm) ? String(d.clima.chuvaMm).replace('.', ',') : ''}</td></tr>`).join('')}</tbody></table>
          ${chuva.length ? `<h2>Dias com chuva</h2><p>${chuva.map((d) => `${dataBR(d.data)} (RDO ${esc(d.numero)})`).join(', ')}.</p>` : ''}` : vazio);
    } else if (k === 'ocorrencias') {
      const ocs = [];
      ds.forEach((d) => (d.ocorrencias || []).forEach((x) => ocs.push(Object.assign({ d }, x))));
      const soma = (imp) => ocs.filter((x) => x.impacto === imp).reduce((s, x) => s + (R.num(x.dias) || 0), 0);
      const porTipo = R.OCORRENCIAS.map(([t, n]) => { const l = ocs.filter((x) => x.tipo === t); return { n, q: l.length, at: l.filter((x) => x.impacto === 'atraso').reduce((s, x) => s + (R.num(x.dias) || 0), 0), ad: l.filter((x) => x.impacto === 'aditivo').reduce((s, x) => s + (R.num(x.dias) || 0), 0) }; }).filter((x) => x.q);
      corpo = kp([['Ocorrências', ocs.length], ['Dias de atraso', soma('atraso')], ['Dias de aditivo de prazo', soma('aditivo')], ['Diários no período', ds.length]])
        + (ocs.length ? `<h2>Por tipo</h2><table><thead><tr><th>Tipo</th><th class="num">Ocorrências</th><th class="num">Dias de atraso</th><th class="num">Dias de aditivo</th></tr></thead><tbody>${porTipo.map((x) => `<tr><td>${esc(x.n)}</td><td class="num">${x.q}</td><td class="num">${x.at || ''}</td><td class="num">${x.ad || ''}</td></tr>`).join('')}</tbody></table>
          <h2>Ocorrências</h2><table><thead><tr><th style="width:11%">Data</th><th style="width:7%">RDO</th><th style="width:18%">Tipo</th><th style="width:20%">Impacto</th><th>Descrição</th></tr></thead><tbody>${ocs.map((x) => `<tr><td>${dataBR(x.d.data)}</td><td>${esc(x.d.numero)}</td><td>${esc(R.nomeDe(R.OCORRENCIAS, x.tipo))}</td><td class="${x.impacto !== 'nenhum' ? 'neg' : ''}">${R.impactoTxt(x)}</td><td>${esc(x.desc || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="obs">Nenhuma ocorrência no período.</p>');
    } else if (k === 'prazo') {
      const pz = R.prazo(o, base, rel.ate || hojeISO());
      const ads = [];
      base.filter((d) => !rel.ate || d.data <= rel.ate).forEach((d) => (d.ocorrencias || []).filter((x) => x.impacto && x.impacto !== 'nenhum').forEach((x) => ads.push(Object.assign({ d }, x))));
      corpo = kp([['Início', dataBR(pz.inicio) || '-'], ['Prazo contratual', pz.contratual ? R.dias(pz.contratual) : '-'], ['Aditivos de prazo', R.dias(pz.aditivos)], ['Prazo atualizado', pz.atual ? R.dias(pz.atual) : '-']])
        + kp([['Término previsto', dataBR(pz.termino) || '-'], [`Decorrido em ${dataBR(rel.ate)}`, pz.decorrido === null ? '-' : R.dias(pz.decorrido)], ['A vencer', pz.aVencer === null ? '-' : pz.aVencer >= 0 ? R.dias(pz.aVencer) : `${R.dias(-pz.aVencer)} vencido`], ['Dias de atraso registrados', R.dias(pz.atraso)]])
        + (ads.length ? `<h2>Atrasos e aditivos registrados</h2><table><thead><tr><th style="width:11%">Data</th><th style="width:7%">RDO</th><th style="width:18%">Tipo</th><th style="width:20%">Impacto</th><th>Descrição</th></tr></thead><tbody>${ads.map((x) => `<tr><td>${dataBR(x.d.data)}</td><td>${esc(x.d.numero)}</td><td>${esc(R.nomeDe(R.OCORRENCIAS, x.tipo))}</td><td>${R.impactoTxt(x)}</td><td>${esc(x.desc || '')}</td></tr>`).join('')}</tbody></table>` : '<p class="obs">Nenhum atraso ou aditivo registrado.</p>');
    } else if (k === 'mao') {
      const fs = o.grupos.flatMap((g) => g.funcoes.map((f) => Object.assign({ grupo: g.nome }, f)));
      const tot = ds.map((d) => R.totalMao(o, d));
      const hd = tot.reduce((s, x) => s + x, 0);
      corpo = kp([['Homens-dia no período', hd], ['Média por dia', ds.length ? String(Math.round((hd / ds.length) * 10) / 10).replace('.', ',') : '-'], ['Maior efetivo', tot.length ? Math.max(...tot) : '-'], ['Diários no período', ds.length]])
        + (ds.length ? `<h2>Por função</h2><table><thead><tr><th>Função</th><th>Grupo</th><th class="num">Homens-dia</th><th class="num">Média por dia</th><th class="num">Máximo</th></tr></thead><tbody>
          ${fs.map((f) => { const v = ds.map((d) => R.num(d.mao && d.mao[f.id]) || 0); const s = v.reduce((a, b) => a + b, 0); return s ? `<tr><td>${esc(f.nome)}</td><td>${esc(f.grupo)}</td><td class="num">${s}</td><td class="num">${String(Math.round((s / ds.length) * 10) / 10).replace('.', ',')}</td><td class="num">${Math.max(...v)}</td></tr>` : ''; }).join('')}</tbody></table>
          <h2>Dia a dia</h2><table><thead><tr><th>Data</th><th>RDO</th>${o.grupos.map((g) => `<th class="num">${esc(g.nome)}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>
          ${ds.map((d, i) => `<tr><td>${dataBR(d.data)}</td><td>${esc(d.numero)}</td>${o.grupos.map((g) => `<td class="num">${g.funcoes.reduce((s, f) => s + (R.num(d.mao && d.mao[f.id]) || 0), 0)}</td>`).join('')}<td class="num"><b>${tot[i]}</b></td></tr>`).join('')}</tbody></table>` : vazio);
    } else if (k === 'avanco') {
      const antes = R.progresso(o, base.filter((d) => rel.de && d.data < rel.de));
      const depois = R.progresso(o, base, { ate: rel.ate });
      corpo = kp([['Avanço no início do período', R.fmtPct(antes.geral, 1)], ['Avanço no fim do período', R.fmtPct(depois.geral, 1)], ['Avanço no período', R.fmtPct(depois.geral - antes.geral, 1)], ['Serviços concluídos', `${depois.cont.concluido} de ${depois.servicos.length}`]])
        + `<table><thead><tr><th style="width:8%">Item</th><th>Serviço</th><th class="num" style="width:8%">Peso</th><th class="num" style="width:12%">Em ${dataBR(rel.de)}</th><th class="num" style="width:12%">Em ${dataBR(rel.ate)}</th><th style="width:14%">Situação</th></tr></thead><tbody>
          ${o.etapas.map((e) => `<tr class="sub"><td>${esc(e.num || '')}</td><td>${esc(e.titulo)}</td><td class="num">${(() => { const t = e.servicos.reduce((s, x) => s + (R.num(x.peso) || 0), 0); return t ? String(Math.round(t * 100) / 100).replace('.', ',') : ''; })()}</td><td class="num">${R.fmtPct(antes.etapas.get(e.id), 1)}</td><td class="num">${R.fmtPct(depois.etapas.get(e.id), 1)}</td><td></td></tr>
            ${e.servicos.map((s) => { const a = antes.por.get(s.id).pct, b = depois.por.get(s.id).pct; return `<tr><td>${esc(s.num || '')}</td><td>${esc(s.desc)}</td><td class="num">${R.num(s.peso) === null ? '' : String(s.peso).replace('.', ',')}</td><td class="num">${R.fmtPct(a)}</td><td class="num">${R.fmtPct(b)}</td><td>${R.statusPct(b)}</td></tr>`; }).join('')}`).join('')}
          <tr class="tot"><td></td><td>Obra</td><td class="num"></td><td class="num">${R.fmtPct(antes.geral, 1)}</td><td class="num">${R.fmtPct(depois.geral, 1)}</td><td></td></tr></tbody></table>
          <p class="obs">${depois.pesoIgual ? 'Os serviços não têm peso: todos pesam igual.' : 'Etapas e obra: média ponderada pelo peso de cada serviço.'}</p>`;
    } else if (k === 'fotos') {
      const lista = R.servicos(o).filter((s) => !rel.serv || s.id === rel.serv);
      const blocos = lista.map((s) => {
        const fs = [];
        ds.forEach((d) => (d.fotos || []).filter((f) => f.servicoId === s.id).forEach((f) => fs.push({ f, d })));
        if (!fs.length) return '';
        return `<h2>${esc(R.rotServ(s))} <small>(${fs.length})</small></h2><div class="rdo-fotos">${fs.map(({ f, d }) => `<figure><div class="rdo-ft"><img src="${esc(B.fotos.src(f))}" alt=""></div><figcaption>${dataBR(d.data)} · RDO nº ${esc(d.numero)}${f.legenda ? ' · ' + esc(f.legenda) : ''}</figcaption></figure>`).join('')}</div>`;
      }).join('');
      corpo = blocos || '<p class="obs">Nenhuma foto ligada a serviços no período.</p>';
    }
    return `<div class="rp rdo-rel">${cabRel(o, nomeRel, rel)}${corpo}</div>`;
  }
  A['rdo-rel'] = (b) => {
    const id = $('.r-ob') && $('.r-ob').dataset.obra;
    const o = id && obra(id); if (!o) return;
    normalizarObra(o);
    if (est.rel.de && est.rel.ate && est.rel.de > est.rel.ate) { ui.toast('A data inicial é depois da final.'); return; }
    const html = relatorio(b.dataset.k, o);
    if (!html) { ui.toast('Nenhum diário no período.'); return; }
    const nome = (RELS.find((x) => x[0] === b.dataset.k) || [])[1];
    imprimir(html, { titulo: `${o.contrato ? o.contrato + ' - ' : ''}${o.nome} - ${nome} ${dataBR(est.rel.de).replace(/\//g, '-')} a ${dataBR(est.rel.ate).replace(/\//g, '-')}`, rodape: `${cfgRdo().empresa.nome} · ${o.nome}` });
  };
  A['rdo-imprimir-diario'] = () => {
    const ctx = contexto(); if (!ctx) return;
    salvarAgora();
    const { o, d } = ctx;
    const html = R.diarioHTML({ obra: o, diario: d, diarios: diariosDe(o.id), aprovacoes: aprovacoesDe(o.id), empresa: cfgRdo().empresa, logoSouza: logoSouza(), fotoSrc: (f) => B.fotos.src(f) });
    imprimir(html, { titulo: `${o.contrato ? o.contrato + ' - ' : ''}RDO nº ${String(d.numero).padStart(3, '0')} - ${dataBR(d.data).replace(/\//g, '-')}`, rodape: `Relatório ${dataBR(d.data)} nº ${d.numero} · ${o.nome}` });
  };
  const cssStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';
  function imprimir(html, { titulo, rodape }) {
    const root = $('#print-root');
    root.innerHTML = html;
    let st = $('#estilo-pagina');
    if (!st) { st = document.createElement('style'); st.id = 'estilo-pagina'; document.head.appendChild(st); }
    st.textContent = `@page{size:A4 portrait;margin:10mm 10mm 12mm 10mm;
      @bottom-left{content:${cssStr(rodape || '')};font-family:"Segoe UI",Arial,sans-serif;font-size:7.5pt;color:#777}
      @bottom-right{content:"Página " counter(page) " de " counter(pages);font-family:"Segoe UI",Arial,sans-serif;font-size:7.5pt;color:#777}}`;
    const tit = String(titulo || 'Diário de obra').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
    let ant = document.title;
    document.body.classList.add('imprimindo');
    const fim = () => { document.body.classList.remove('imprimindo'); document.title = ant; root.innerHTML = ''; window.removeEventListener('afterprint', fim); if (_redesenhar) redesenhar(); };
    window.addEventListener('afterprint', fim);
    // a página impressa fica escondida até imprimir: foto com carregamento "lazy" nunca carregaria
    const imgs = $$('img', root);
    const espera = imgs.map((i) => (i.complete && i.naturalWidth ? Promise.resolve() : new Promise((res) => { i.onload = res; i.onerror = res; })));
    imgs.forEach((i) => { i.loading = 'eager'; i.decoding = 'sync'; });
    ui.toast(imgs.length > 4 ? `Carregando ${imgs.length} imagens para imprimir…` : 'Preparando a impressão…');
    // espera todas (até 2 minutos, para muitas fotos no celular) e garante que estão prontas para desenhar
    const decodificar = () => Promise.all(imgs.map((i) => (i.naturalWidth && i.decode ? i.decode().catch(() => {}) : null)));
    Promise.race([Promise.all(espera).then(decodificar), new Promise((res) => setTimeout(res, 120000))]).then(() => {
      const falhas = imgs.filter((i) => !(i.complete && i.naturalWidth)).length;
      if (falhas) ui.toast(`${falhas} ${falhas === 1 ? 'imagem não carregou' : 'imagens não carregaram'} (sem internet?). Elas ficam em branco no PDF.`);
      setTimeout(() => { ant = document.title; document.title = tit; window.print(); }, 80);
    });
  }

  /* =========================================================
     Cadastro da obra
     ========================================================= */
  function htmlCadastro(o, r) {
    const usados = servicosUsados(o.id);
    const totalPeso = R.servicos(o).reduce((s, x) => s + (R.num(x.peso) || 0), 0);
    const codigosAntigos = ['cliente', 'fiscal', 'contratante'].some((k) => o.acessos && o.acessos[k]);
    const resp = o.assinantes.responsavel || {};
    return `<div class="r-cad">
      <section class="card"><div class="hd"><h3>Dados da obra</h3></div><div class="bd grid2">
        <label class="f req span2"><span>Nome da obra</span><input class="inp" data-ob="nome" value="${esc(o.nome)}"></label>
        <label class="f"><span>Contrato</span><input class="inp" data-ob="contrato" value="${esc(o.contrato || '')}"></label>
        <label class="f"><span>Situação</span><select class="inp" data-ob="situacao"><option value="andamento" ${o.situacao !== 'concluida' ? 'selected' : ''}>Em andamento</option><option value="concluida" ${o.situacao === 'concluida' ? 'selected' : ''}>Concluída</option></select></label>
        <div class="span2" id="rdo-c-cli"></div>
        <label class="f span2"><span>Contratante (como sai no diário)</span><input class="inp" data-ob="contratante" value="${esc(o.contratante || '')}"></label>
        <label class="f span2"><span>Local</span><input class="inp" data-ob="local" value="${esc(o.local || '')}"></label>
        <label class="f"><span>Responsável (cabeçalho)</span><input class="inp" data-ob="responsavel" value="${esc(o.responsavel || '')}"></label>
        <label class="f"><span>Data de início</span><input class="inp" type="date" data-ob="dataInicio" value="${esc(o.dataInicio || '')}"></label>
        <label class="f"><span>Prazo contratual (dias)</span><input class="inp" inputmode="numeric" data-ob="prazoDias" value="${esc(o.prazoDias ?? '')}"></label>
        <div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">Logo do cliente</span><div class="r-logo">${o.logoCliente && o.logoCliente.url ? `<img src="${esc(o.logoCliente.url)}" alt="">` : '<span class="muted small">Sem logo</span>'}
          <label class="btn sm">${icone('enviar')}${o.logoCliente ? 'Trocar' : 'Enviar'}<input type="file" accept="image/*" data-logo hidden></label>${o.logoCliente ? `<button class="btn sm ghost" data-a="rdo-logo-x">Tirar</button>` : ''}</div></div>
      </div></section>

      <section class="card"><div class="hd"><div><h3>Serviços do contrato</h3><p>Mesma numeração do contrato. O peso define quanto cada serviço conta no avanço da etapa e da obra (não precisa somar 100).</p></div>
        <div class="actions"><button class="btn sm" data-a="rdo-sv-orc">${icone('planilha')}Puxar de um orçamento</button><button class="btn sm" data-a="rdo-sv-colar">${icone('copiar')}Colar do Excel</button></div></div>
        <div class="bd r-sved">
        ${o.etapas.map((e, ie) => `<div class="r-sv-et" data-et="${esc(e.id)}">
          <div class="r-sv-l r-sv-lt"><input class="inp r-sv-n" data-et-k="num" value="${esc(e.num || '')}" placeholder="${ie + 1}"><input class="inp" data-et-k="titulo" value="${esc(e.titulo || '')}" placeholder="Nome da etapa"><span class="r-sv-pt">${(() => { const t = e.servicos.reduce((s, x) => s + (R.num(x.peso) || 0), 0); return t ? String(Math.round(t * 100) / 100).replace('.', ',') : ''; })()}</span>
            <span class="r-sv-bt"><button class="btn icon" data-a="rdo-et-mv" data-id="${esc(e.id)}" data-d="-1" ${ie === 0 ? 'disabled' : ''} aria-label="Subir">${icone('cima')}</button><button class="btn icon" data-a="rdo-et-mv" data-id="${esc(e.id)}" data-d="1" ${ie === o.etapas.length - 1 ? 'disabled' : ''} aria-label="Descer">${icone('baixo')}</button><button class="btn icon" data-a="rdo-et-x" data-id="${esc(e.id)}" aria-label="Excluir etapa">${icone('lixo')}</button></span></div>
          ${e.servicos.map((s, is) => `<div class="r-sv-l" data-sv="${esc(s.id)}"><input class="inp r-sv-n" data-sv-k="num" value="${esc(s.num || '')}" placeholder="${esc((e.num || ie + 1) + '.' + (is + 1))}"><input class="inp" data-sv-k="desc" value="${esc(s.desc || '')}" placeholder="Descrição do serviço"><input class="inp r-sv-p" data-sv-k="peso" inputmode="decimal" value="${esc(R.num(s.peso) === null ? '' : String(s.peso).replace('.', ','))}" placeholder="Peso">
            <span class="r-sv-bt"><button class="btn icon" data-a="rdo-sv-mv" data-id="${esc(s.id)}" data-d="-1" ${is === 0 ? 'disabled' : ''} aria-label="Subir">${icone('cima')}</button><button class="btn icon" data-a="rdo-sv-mv" data-id="${esc(s.id)}" data-d="1" ${is === e.servicos.length - 1 ? 'disabled' : ''} aria-label="Descer">${icone('baixo')}</button><button class="btn icon" data-a="rdo-sv-x" data-id="${esc(s.id)}" aria-label="Excluir serviço" ${usados.has(s.id) ? 'title="Usado em diários"' : ''}>${icone('lixo')}</button></span></div>`).join('')}
          <button class="btn sm ghost r-sv-add" data-a="rdo-sv-mais" data-id="${esc(e.id)}">${icone('mais')}Serviço</button></div>`).join('')}
        <div class="actions"><button class="btn" data-a="rdo-et-mais">${icone('mais')}Etapa</button><span class="small muted" id="rdo-peso-total">${totalPeso ? `Soma dos pesos: ${String(Math.round(totalPeso * 100) / 100).replace('.', ',')}` : ''}</span></div>
      </div></section>

      <section class="card"><div class="hd"><div><h3>Mão de obra</h3><p>Funções que aparecem no diário, agrupadas como no relatório.</p></div></div><div class="bd r-sved">
        ${o.grupos.map((g) => `<div class="r-sv-et" data-gr="${esc(g.id)}"><div class="r-sv-l r-sv-lt"><input class="inp" data-gr-k="nome" value="${esc(g.nome)}" placeholder="Nome do grupo"><span class="r-sv-bt"><button class="btn icon" data-a="rdo-gr-x" data-id="${esc(g.id)}" aria-label="Excluir grupo">${icone('lixo')}</button></span></div>
          ${g.funcoes.map((f) => `<div class="r-sv-l" data-fn="${esc(f.id)}" data-g="${esc(g.id)}"><input class="inp" data-fn-k="nome" value="${esc(f.nome)}" placeholder="Função"><span class="r-sv-bt"><button class="btn icon" data-a="rdo-fn-x" data-id="${esc(f.id)}" data-g="${esc(g.id)}" aria-label="Excluir função">${icone('lixo')}</button></span></div>`).join('')}
          <button class="btn sm ghost r-sv-add" data-a="rdo-fn-mais" data-id="${esc(g.id)}">${icone('mais')}Função</button></div>`).join('')}
        <div class="actions"><button class="btn" data-a="rdo-gr-mais">${icone('mais')}Grupo</button></div>
      </div></section>

      <section class="card"><div class="hd"><div><h3>Equipamentos</h3><p>Opcional. Aparecem no diário com a quantidade do dia.</p></div></div><div class="bd r-sved">
        ${o.equipamentos.map((e) => `<div class="r-sv-l" data-eq="${esc(e.id)}"><input class="inp" data-eq-k="nome" value="${esc(e.nome)}" placeholder="Equipamento"><span class="r-sv-bt"><button class="btn icon" data-a="rdo-eq-x" data-id="${esc(e.id)}" aria-label="Excluir equipamento">${icone('lixo')}</button></span></div>`).join('')}
        <div class="actions"><button class="btn" data-a="rdo-eq-mais">${icone('mais')}Equipamento</button></div>
      </div></section>

      <section class="card"><div class="hd"><div><h3>Responsável técnico</h3><p>Sai na aprovação de cada diário, com a sua assinatura. Quem elaborou (engenharia) sai ao lado, com a assinatura dele.</p></div></div><div class="bd r-assn">
        <div class="grid2">
          <label class="f"><span>Nome</span><input class="inp" data-as="responsavel" data-as-k="nome" value="${esc(resp.nome || '')}"></label>
          <label class="f"><span>Cargo</span><input class="inp" data-as="responsavel" data-as-k="cargo" value="${esc(resp.cargo || '')}"></label>
          <label class="f"><span>Registro (CREA, CAU)</span><input class="inp" data-as="responsavel" data-as-k="registro" value="${esc(resp.registro || '')}"></label>
          <label class="f"><span>E-mail</span><input class="inp" data-as="responsavel" data-as-k="email" value="${esc(resp.email || '')}"></label></div>
      </div></section>

      <section class="card"><div class="hd"><div><h3>Quem acessa esta obra</h3><p>Cada pessoa entra em <a href="${esc(URL_PORTAL)}" target="_blank" rel="noopener">${esc(URL_PORTAL.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a> com usuário e senha.</p></div>
        <div class="actions"><a class="btn sm" href="${rotaAcessos()}">${icone('chave')}Gerenciar acessos</a></div></div><div class="bd" data-q="acessos-obra"><p class="small muted">Carregando…</p></div>
        ${codigosAntigos ? `<div class="bd r-cod-ant"><div><b>Códigos antigos do portal</b><small>Esta obra ainda abre em /clientesobras com o código da obra (só consulta). Desligue quando os clientes já tiverem usuário e senha.</small></div><button class="btn sm" data-a="rdo-cod-desligar">Desligar códigos antigos</button></div>` : ''}
      </section>

      <section class="card"><div class="hd"><h3>Fotos no Drive</h3></div><div class="bd"><p class="small muted">${o.drivePasta ? `As originais em alta qualidade ficam na <a href="${esc(o.drivePasta)}" target="_blank" rel="noopener">pasta desta obra no Drive</a>, uma subpasta por diário.` : 'A pasta da obra no Drive é criada quando a primeira foto subir pela ponte.'}</p></div></section>

      <section class="card r-apg-card"><div class="hd"><div><h3>Apagar obra do sistema</h3><p>Quando a obra terminar: apaga os diários e as fotos do Supabase para liberar espaço. A pasta da obra no Google Drive continua.</p></div>
        <div class="actions"><button class="btn danger" data-a="rdo-obra-x">${icone('lixo')}Apagar obra do sistema</button></div></div></section>
    </div>`;
  }
  function servicosUsados(obraId) {
    const s = new Map();
    diariosDe(obraId).forEach((d) => { (d.atividades || []).forEach((a) => { if (a.servicoId) s.set(a.servicoId, (s.get(a.servicoId) || 0) + 1); }); (d.fotos || []).forEach((f) => { if (f.servicoId) s.set(f.servicoId, (s.get(f.servicoId) || 0) + 1); }); });
    return s;
  }
  function ligarCadastro(el, o) {
    const r = $('#rdo-c-cli', el);
    if (r) Sis.seletorCliente(r, { clienteId: o.clienteId, rotulo: 'Cliente no cadastro (opcional)', aoMudar: (id) => {
      mudarObra((x) => {
        x.clienteId = id || '';
        const c = id && Sis.clientes.get(id);
        if (c) { if (!x.contratante) x.contratante = c.nome; if (!x.local) x.local = c.endereco || ''; }
      }, false);
      const c = id && Sis.clientes.get(id);
      if (c) { const ct = $('[data-ob=contratante]'), lc = $('[data-ob=local]'); if (ct && !ct.value) ct.value = c.nome; if (lc && !lc.value) lc.value = c.endereco || ''; }
    } });
  }
  const obraAberta = () => { const id = $('.r-ob') && $('.r-ob').dataset.obra; const o = id && obra(id); return o ? normalizarObra(o) : null; };
  function mudarObra(fn, pintar = true) {
    const o = obraAberta(); if (!o) return;
    fn(o);
    salvarObra(o);
    if (pintar) Sis.desenhar(true);
  }
  /** Soma dos pesos por etapa e no total, sem redesenhar (para não tirar o cursor do campo). */
  function atualizarPesos() {
    const o = obraAberta(); if (!o) return;
    const f = (n) => (n ? String(Math.round(n * 100) / 100).replace('.', ',') : '');
    let tot = 0;
    o.etapas.forEach((e) => { const t = e.servicos.reduce((s, x) => s + (R.num(x.peso) || 0), 0); tot += t; const el = $(`[data-et="${e.id}"] .r-sv-pt`); if (el) el.textContent = f(t); });
    const el = $('#rdo-peso-total'); if (el) el.textContent = tot ? `Soma dos pesos: ${f(tot)}` : '';
  }
  const achar = (o, id) => { for (const e of o.etapas) { const i = e.servicos.findIndex((s) => s.id === id); if (i >= 0) return { e, i }; } return null; };
  document.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (!t.closest || !t.closest('.r-cad')) return;
    if (t.dataset.ob) {
      let v = t.value.trim();
      if (t.dataset.ob === 'prazoDias') v = parseInt(v, 10) > 0 ? parseInt(v, 10) : null;
      if (t.dataset.ob === 'nome' && !v) { t.classList.add('erro'); return; }
      t.classList.remove('erro');
      mudarObra((o) => { o[t.dataset.ob] = v; }, false);
      return;
    }
    const et = t.closest('[data-et]'), sv = t.closest('[data-sv]');
    if (sv && t.dataset.svK) {
      mudarObra((o) => { const f = achar(o, sv.dataset.sv); if (!f) return; const s = f.e.servicos[f.i]; if (t.dataset.svK === 'peso') s.peso = lerNum(t.value); else s[t.dataset.svK] = t.value.trim(); }, false);
      if (t.dataset.svK === 'peso') atualizarPesos();
      return;
    }
    if (et && t.dataset.etK) { mudarObra((o) => { const e = o.etapas.find((x) => x.id === et.dataset.et); if (e) e[t.dataset.etK] = t.value.trim(); }, false); return; }
    const gr = t.closest('[data-gr]'), fn = t.closest('[data-fn]');
    if (fn && t.dataset.fnK) { mudarObra((o) => { const g = o.grupos.find((x) => x.id === fn.dataset.g); const f = g && g.funcoes.find((x) => x.id === fn.dataset.fn); if (f) f.nome = t.value.trim(); }, false); return; }
    if (gr && t.dataset.grK) { mudarObra((o) => { const g = o.grupos.find((x) => x.id === gr.dataset.gr); if (g) g.nome = t.value.trim(); }, false); return; }
    const eq = t.closest('[data-eq]');
    if (eq && t.dataset.eqK) { mudarObra((o) => { const e = o.equipamentos.find((x) => x.id === eq.dataset.eq); if (e) e.nome = t.value.trim(); }, false); return; }
    if (t.dataset.as) { mudarObra((o) => { o.assinantes[t.dataset.as] = Object.assign({}, o.assinantes[t.dataset.as], { [t.dataset.asK]: t.value.trim() }); }, false); return; }
    if (t.matches('[data-logo]') && t.files && t.files[0]) {
      const arq = t.files[0]; t.value = '';
      if (!navigator.onLine) { ui.toast('Para enviar a logo é preciso internet.'); return; }
      try {
        const png = /png|svg|gif|webp/i.test(arq.type);
        const red = await reduzir(arq, 600, png ? 'image/png' : 'image/jpeg', 0.85);
        const o = obraAberta(); if (!o) return;
        const path = `obras/${o.id}/logo-${Date.now()}.${png ? 'png' : 'jpg'}`;
        const url = await B.enviarArquivo(path, red.blob, png ? 'image/png' : 'image/jpeg');
        const ant = o.logoCliente && o.logoCliente.path;
        mudarObra((x) => { x.logoCliente = { path, url }; });
        if (ant) B.apagarArquivos([ant]).catch(() => {});
        ui.toast('Logo do cliente salva.');
      } catch (e) { ui.toast('Não foi possível enviar a logo: ' + e.message, 'erro'); }
    }
  });
  A['rdo-logo-x'] = () => { const o = obraAberta(); const ant = o && o.logoCliente && o.logoCliente.path; mudarObra((x) => { x.logoCliente = null; }); if (ant) B.apagarArquivos([ant]).catch(() => {}); };
  A['rdo-et-mais'] = () => { mudarObra((o) => { o.etapas.push({ id: rid(), num: String(o.etapas.length + 1), titulo: '', servicos: [] }); }); setTimeout(() => { const l = $$('[data-et-k=titulo]'); const u = l[l.length - 1]; if (u) { u.focus(); u.scrollIntoView({ block: 'center' }); } }, 50); };
  A['rdo-sv-mais'] = (b) => {
    let novo;
    mudarObra((o) => { const e = o.etapas.find((x) => x.id === b.dataset.id); if (!e) return; novo = rid(); e.servicos.push({ id: novo, num: `${e.num || o.etapas.indexOf(e) + 1}.${e.servicos.length + 1}`, desc: '', peso: null }); });
    setTimeout(() => { const i = $(`[data-sv="${novo}"] [data-sv-k=desc]`); if (i) { i.focus(); i.scrollIntoView({ block: 'center' }); } }, 50);
  };
  A['rdo-sv-mv'] = (b) => mudarObra((o) => { const f = achar(o, b.dataset.id); if (!f) return; const j = f.i + Number(b.dataset.d); if (j < 0 || j >= f.e.servicos.length) return; const [s] = f.e.servicos.splice(f.i, 1); f.e.servicos.splice(j, 0, s); });
  A['rdo-et-mv'] = (b) => mudarObra((o) => { const i = o.etapas.findIndex((x) => x.id === b.dataset.id); const j = i + Number(b.dataset.d); if (i < 0 || j < 0 || j >= o.etapas.length) return; const [e] = o.etapas.splice(i, 1); o.etapas.splice(j, 0, e); });
  A['rdo-sv-x'] = async (b) => {
    const o = obraAberta(); if (!o) return;
    const n = servicosUsados(o.id).get(b.dataset.id);
    if (n) { ui.alerta({ titulo: 'Serviço em uso', msg: `Este serviço aparece em ${n} ${n === 1 ? 'registro' : 'registros'} dos diários (atividades ou fotos), por isso não pode ser excluído. Se precisar, mude a descrição.` }); return; }
    mudarObra((x) => { const f = achar(x, b.dataset.id); if (f) f.e.servicos.splice(f.i, 1); });
  };
  A['rdo-et-x'] = async (b) => {
    const o = obraAberta(); if (!o) return;
    const e = o.etapas.find((x) => x.id === b.dataset.id); if (!e) return;
    const us = servicosUsados(o.id);
    if (e.servicos.some((s) => us.has(s.id))) { ui.alerta({ titulo: 'Etapa em uso', msg: 'Esta etapa tem serviços que aparecem nos diários. Ela não pode ser excluída.' }); return; }
    if (e.servicos.length && !(await ui.confirmar({ titulo: 'Excluir etapa?', msg: `A etapa "${e.titulo || 'sem nome'}" e os ${e.servicos.length} serviços dela serão excluídos.`, ok: 'Excluir', perigo: true }))) return;
    mudarObra((x) => { x.etapas = x.etapas.filter((y) => y.id !== b.dataset.id); });
  };
  A['rdo-gr-mais'] = () => mudarObra((o) => { o.grupos.push({ id: rid(), nome: 'Novo grupo', funcoes: [] }); });
  A['rdo-gr-x'] = async (b) => {
    const o = obraAberta(); if (!o) return;
    const g = o.grupos.find((x) => x.id === b.dataset.id); if (!g) return;
    if (g.funcoes.length && !(await ui.confirmar({ titulo: 'Excluir grupo?', msg: `O grupo "${g.nome}" e as ${g.funcoes.length} funções dele saem dos próximos diários. Os diários já feitos ficam sem esses números.`, ok: 'Excluir', perigo: true }))) return;
    mudarObra((x) => { x.grupos = x.grupos.filter((y) => y.id !== b.dataset.id); });
  };
  A['rdo-fn-mais'] = (b) => { let novo; mudarObra((o) => { const g = o.grupos.find((x) => x.id === b.dataset.id); if (g) { novo = rid(); g.funcoes.push({ id: novo, nome: '' }); } }); setTimeout(() => { const i = $(`[data-fn="${novo}"] input`); if (i) i.focus(); }, 50); };
  A['rdo-fn-x'] = (b) => mudarObra((o) => { const g = o.grupos.find((x) => x.id === b.dataset.g); if (g) g.funcoes = g.funcoes.filter((f) => f.id !== b.dataset.id); });
  A['rdo-eq-mais'] = () => { let novo; mudarObra((o) => { novo = rid(); o.equipamentos.push({ id: novo, nome: '' }); }); setTimeout(() => { const i = $(`[data-eq="${novo}"] input`); if (i) i.focus(); }, 50); };
  A['rdo-eq-x'] = (b) => mudarObra((o) => { o.equipamentos = o.equipamentos.filter((e) => e.id !== b.dataset.id); });
  A['rdo-cod-desligar'] = async () => {
    const ok = await ui.confirmar({ titulo: 'Desligar os códigos antigos?', msg: 'Quem entrava no portal antigo com o código desta obra deixa de entrar. Os clientes passam a usar o usuário e a senha criados em Acessos.', ok: 'Desligar' });
    if (ok) mudarObra((o) => { o.acessos = {}; });
  };
  /* ---------- apagar a obra do sistema (fim da obra) ---------- */
  const fotosDaObra = (o) => diariosDe(o.id).flatMap((d) => (d.fotos || []).map((f) => ({ d, f })));
  const temDrive = (f) => !!(f.drive && (f.drive.id || f.drive.url));
  const mb = (b) => (b >= 1048576 ? `${String(Math.round(b / 104857.6) / 10).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const CHAVE_COPIAS = (id) => 'rdo-apagar-' + id;
  const lerCopias = (id) => { try { return new Set(JSON.parse(localStorage.getItem(CHAVE_COPIAS(id)) || '[]')); } catch { return new Set(); } };
  const gravarCopias = (id, set) => { try { localStorage.setItem(CHAVE_COPIAS(id), JSON.stringify([...set])); } catch { /* sem armazenamento */ } };
  /** PDF com todos os diários da obra, em ordem de data. */
  function pdfTodos(o) {
    const ds = diariosDe(o.id);
    if (!ds.length) { ui.toast('Esta obra não tem diários.'); return; }
    const aps = aprovacoesDe(o.id);
    const html = ds.map((d, i) => R.diarioHTML({ obra: o, diario: d, diarios: ds, aprovacoes: aps, empresa: cfgRdo().empresa, logoSouza: logoSouza(), fotoSrc: (f) => B.fotos.src(f), quebra: i > 0 })).join('');
    imprimir(html, { titulo: `${o.contrato ? o.contrato + ' - ' : ''}${o.nome} - Diários de obra (todos)`, rodape: `${cfgRdo().empresa.nome} · ${o.nome}` });
  }
  /** Arquivo .json com tudo o que foi digitado na obra (não inclui as imagens, que estão no Drive). */
  function baixarDados(o) {
    const r = B.store.get('obras', o.id);
    const dados = {
      sistema: 'Souza Engenharia · Diário de obra', versao: Sis.VERSAO, exportadoEm: new Date().toISOString(),
      empresa: cfgRdo().empresa, obra: Object.assign({ id: o.id }, (r && r.dados) || {}),
      diarios: diariosDe(o.id).map((d) => Object.assign({}, d)),
    };
    const blob = new Blob([JSON.stringify(dados, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = B.nomePasta(`${o.contrato ? o.contrato + ' - ' : ''}${o.nome} - dados do Diario de obra`) + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    ui.toast('Arquivo com os dados da obra baixado.');
  }
  /** Apaga de verdade: garante as fotos no Drive, apaga os arquivos do Storage e depois os dados do banco. */
  async function apagarObra(o, passo) {
    const lista = R.servicos(o);
    // 1. sem alterações presas no aparelho (ex.: a situação "Concluída" que acabou de mudar)
    for (let i = 0; i < 20 && (B.pendentes() || B.ocupado()); i++) { passo('Enviando as últimas alterações…'); await B.sync.agora(); await new Promise((r) => setTimeout(r, 400)); }
    // 2. foto sem a original no Drive: a cópia do sistema vai para o Drive antes
    const copias = lerCopias(o.id);
    const falta = fotosDaObra(o).filter(({ f }) => !temDrive(f) && f.path && !copias.has(f.id));
    let perdidas = 0;
    for (let i = 0; i < falta.length; i++) {
      const { d, f } = falta[i];
      passo(`Guardando no Drive as fotos sem original (${i + 1} de ${falta.length})…`);
      const res = await fetch(B.urlPublica(f.path), { cache: 'no-store' });
      if (res.status === 404 || res.status === 400) { perdidas++; copias.add(f.id); gravarCopias(o.id, copias); continue; }
      if (!res.ok) throw new Error(`Não foi possível ler a foto do RDO nº ${d.numero} (erro ${res.status}).`);
      const blob = await res.blob();
      const sv = lista.find((x) => x.id === f.servicoId);
      const seq = (d.fotos || []).indexOf(f) + 1;
      await B.ponte({
        acao: 'foto',
        obra: B.nomePasta(`${o.contrato ? o.contrato + ' - ' : ''}${o.nome || 'Obra'}`),
        dia: B.nomePasta(`${d.data} - RDO nº ${B.p3(d.numero)}`),
        nome: B.nomePasta(`RDO ${B.p3(d.numero)} - ${sv ? `${sv.num ? sv.num + ' ' : ''}${sv.desc}` : String(f.legenda || '').trim().slice(0, 60) || 'Geral da obra'} - ${String(seq).padStart(2, '0')} (${f.id.slice(0, 6)}) - copia do sistema`) + '.jpg',
        tipo: 'image/jpeg',
        base64: await B.blobBase64(blob),
      });
      copias.add(f.id); gravarCopias(o.id, copias);
    }
    // 3. arquivos do Storage (fotos e logo do cliente)
    passo('Conferindo os arquivos no Supabase…');
    const achados = [...(await B.listarArquivos(o.id)), ...(await B.listarArquivos(`obras/${o.id}`))];
    const caminhos = new Set(achados.map((x) => x.path));
    fotosDaObra(o).forEach(({ f }) => { if (f.path) caminhos.add(f.path); });
    if (o.logoCliente && o.logoCliente.path) caminhos.add(o.logoCliente.path);
    const todos = [...caminhos];
    const bytes = achados.reduce((s, x) => s + x.size, 0);
    for (let i = 0; i < todos.length; i += 100) {
      passo(`Apagando as fotos do Supabase (${Math.min(i + 100, todos.length)} de ${todos.length})…`);
      await B.apagarArquivos(todos.slice(i, i + 100));
    }
    // 4. os dados no banco
    passo('Apagando os diários…');
    const r = await B.rpc('rdo_obra_apagar', { p_obra: o.id });
    await B.store.purgarObra(o.id, { obra: true });
    try { localStorage.removeItem(CHAVE_COPIAS(o.id)); } catch { /* ignora */ }
    return { diarios: (r && r.diarios) || 0, arquivos: todos.length, bytes, perdidas, copiadas: falta.length - perdidas };
  }
  A['rdo-obra-x'] = async () => {
    const o = obraAberta(); if (!o || !ehMaster()) return;
    const ds = diariosDe(o.id);
    if (ds.length && o.situacao !== 'concluida') { ui.alerta({ titulo: 'Marque a obra como concluída', msg: 'Para apagar uma obra com diários, mude antes a situação para "Concluída" em Dados da obra.' }); return; }
    if (!navigator.onLine) { ui.toast('Para apagar a obra é preciso internet.'); return; }
    const naFila = B.fotos.daObra(o.id).length;
    if (naFila) { ui.alerta({ titulo: 'Ainda há fotos subindo', msg: `${naFila} ${naFila === 1 ? 'foto desta obra ainda está subindo' : 'fotos desta obra ainda estão subindo'} deste aparelho. Deixe terminar (bolinha verde) e tente de novo.` }); return; }
    const fts = fotosDaObra(o);
    const semDrive = fts.filter(({ f }) => !temDrive(f)).length;
    const cfg = cfgRdo();
    if (semDrive && !cfg.ponte.url) { ui.alerta({ titulo: 'Configure a ponte do Drive', msg: `${semDrive} ${semDrive === 1 ? 'foto não tem' : 'fotos não têm'} a original no Drive. Configure a ponte do Google Drive nas Configurações para guardar essas fotos antes de apagar.` }); return; }
    const aprov = ds.filter((d) => d.status === 'aprovado').length, nao = ds.length - aprov;
    const chave = (o.contrato || o.nome || '').trim();
    const item = (cls, ic, html) => `<li class="${cls}">${icone(ic)}<span>${html}</span></li>`;
    ui.abrirModal({
      titulo: `Apagar ${o.nome}?`,
      sub: 'Libera o espaço da obra no Supabase. Não tem como desfazer.',
      corpo: `<ul class="r-apg-l">
          ${item(nao ? 'aviso' : 'ok', nao ? 'info' : 'aprovar', `<b>${ds.length} ${ds.length === 1 ? 'diário' : 'diários'}</b>${ds.length ? ` (${aprov} ${aprov === 1 ? 'aprovado' : 'aprovados'}${nao ? `; <b>${nao} sem aprovação</b>, que somem junto` : ''})` : ''}`)}
          ${item(semDrive ? 'aviso' : 'ok', semDrive ? 'info' : 'aprovar', `<b>${fts.length} ${fts.length === 1 ? 'foto' : 'fotos'}</b>${fts.length ? (semDrive ? `: ${semDrive} sem a original no Drive. A cópia do sistema vai para o Drive antes de apagar, para nenhuma se perder.` : ', todas com a original no Drive.') : ''}`)}
          ${item('', 'nuvem', '<span data-q="espaco">Calculando o espaço que vai liberar…</span>')}
          ${item('', 'galeria', `A pasta da obra no Google Drive não é tocada${o.drivePasta ? ` (<a href="${esc(o.drivePasta)}" target="_blank" rel="noopener">abrir</a>)` : ''}.`)}
          ${item('', 'chave', 'Quem tem acesso a esta obra (engenharia e clientes) deixa de ver na hora.')}
        </ul>
        <div class="r-apg-b"><b>Antes de apagar</b><small>Salve o PDF de todos os diários e, se quiser, os dados digitados. Vale mandar o PDF final para o cliente.</small>
          <div class="actions"><button class="btn" type="button" data-q="pdf">${icone('imprimir')}PDF de todos os diários</button><button class="btn" type="button" data-q="json">${icone('baixar')}Baixar os dados (.json)</button></div></div>
        <label class="f"><span>Para confirmar, digite <b>${esc(chave)}</b></span><input class="inp" name="conf" autocomplete="off" spellcheck="false"></label>
        <p class="r-apg-prog" data-q="prog" hidden></p>`,
      aoAbrir: (el) => {
        const conf = $('[name=conf]', el);
        const bt = () => el.closest('.modal').querySelector('.mf .danger');
        const confere = () => { if (bt()) bt().disabled = norm(conf.value.trim()) !== norm(chave); };
        setTimeout(confere, 0);
        conf.addEventListener('input', confere);
        $('[data-q=pdf]', el).addEventListener('click', () => pdfTodos(o));
        $('[data-q=json]', el).addEventListener('click', () => baixarDados(o));
        Promise.all([B.listarArquivos(o.id), B.listarArquivos(`obras/${o.id}`)])
          .then(([a, b]) => { const t = [...a, ...b]; const x = $('[data-q=espaco]', el); if (x) x.textContent = t.length ? `Libera cerca de ${mb(t.reduce((s, y) => s + y.size, 0))} no Supabase (${t.length} ${t.length === 1 ? 'arquivo' : 'arquivos'}).` : 'Nenhum arquivo desta obra no Supabase.'; })
          .catch(() => { const x = $('[data-q=espaco]', el); if (x) x.textContent = 'Os arquivos da obra no Supabase também serão apagados.'; });
      },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Apagar definitivamente', classe: 'danger', acao: async (m) => {
          const conf = $('[name=conf]', m.el);
          if (norm(conf.value.trim()) !== norm(chave)) { conf.classList.add('erro'); return; }
          const prog = $('[data-q=prog]', m.el);
          const bts = [...m.el.querySelectorAll('.mf .btn, .r-apg-b .btn')];
          bts.forEach((b) => { b.disabled = true; });
          prog.hidden = false; prog.classList.remove('erro');
          try {
            const r = await apagarObra(o, (t) => { prog.textContent = t; });
            m.fechar();
            ui.alerta({ titulo: 'Obra apagada', msg: `${o.nome} saiu do sistema: ${r.diarios} ${r.diarios === 1 ? 'diário' : 'diários'} e ${r.arquivos} ${r.arquivos === 1 ? 'arquivo' : 'arquivos'}${r.bytes ? ` (${mb(r.bytes)})` : ''}.${r.copiadas ? `\n${r.copiadas} ${r.copiadas === 1 ? 'foto sem original foi guardada' : 'fotos sem original foram guardadas'} no Drive antes.` : ''}${r.perdidas ? `\n${r.perdidas} ${r.perdidas === 1 ? 'foto já não estava' : 'fotos já não estavam'} no Supabase e não puderam ser copiadas.` : ''}\nA pasta da obra no Google Drive continua.` });
            location.hash = '#/rdo';
            Sis.desenhar(true);
          } catch (e) {
            prog.textContent = `Parou no meio: ${e.message} Nada se perdeu: tente de novo, o sistema continua de onde parou.`;
            prog.classList.add('erro');
            bts.forEach((b) => { b.disabled = false; });
          }
        },
      }],
    });
  };

  /* importar serviços de um orçamento ou colar do Excel */
  A['rdo-sv-orc'] = () => {
    const lista = Sis.orcamentos ? Sis.orcamentos.lista().filter((o) => o.status !== 'recusado' && o.tipoOrc !== 'servico').sort((a, b) => String(b.data || '').localeCompare(String(a.data || ''))) : [];
    if (!lista.length) { ui.toast('Nenhum orçamento no módulo Orçamentos.'); return; }
    const o = obraAberta(); if (!o) return;
    ui.abrirModal({
      titulo: 'Puxar serviços de um orçamento', sub: 'As etapas viram etapas e os itens viram serviços, com a mesma numeração.',
      corpo: `<label class="f"><span>Orçamento</span><select class="inp" name="orc">${lista.map((x) => `<option value="${esc(x.id)}">${esc([x.codigo, x.titulo].filter(Boolean).join(' - '))}</option>`).join('')}</select></label>
        <label class="chk"><input type="checkbox" name="peso"> <span>Preencher o peso com a participação de cada item no valor do orçamento (você pode mudar depois)</span></label>
        ${R.servicos(o).length ? '<p class="small aviso-campo">A lista atual de serviços será substituída. Serviços usados em diários são mantidos.</p>' : ''}`,
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Puxar serviços', classe: 'primary', acao: (m) => {
          const orc = lista.find((x) => x.id === $('[name=orc]', m.el).value); if (!orc) return;
          const comPeso = $('[name=peso]', m.el).checked;
          const etapas = etapasDoOrcamento(orc, comPeso);
          mudarObra((x) => {
            const us = servicosUsados(x.id);
            const manter = x.etapas.map((e) => Object.assign({}, e, { servicos: e.servicos.filter((s) => us.has(s.id)) })).filter((e) => e.servicos.length);
            x.etapas = etapas.concat(manter.map((e) => Object.assign(e, { titulo: (e.titulo || 'Etapa') + ' (serviços já usados)' })));
          });
          m.fechar();
          ui.toast(`${etapas.reduce((s, e) => s + e.servicos.length, 0)} serviços em ${etapas.length} etapas.`);
        },
      }],
    });
  };
  function lerColado(txt) {
    const etapas = [];
    let atual = null;
    String(txt || '').split(/\r?\n/).forEach((linha) => {
      const cols = linha.split('\t').map((c) => c.trim());
      if (!cols.join('')) return;
      let [n, desc, peso] = cols;
      if (cols.length === 1) { const m = cols[0].match(/^(\d+(?:\.\d+)*)\s*[-–]?\s*(.+)$/); if (m) { n = m[1]; desc = m[2]; } else { n = ''; desc = cols[0]; } }
      const ehEtapa = n && /^\d+(\.0+)?$/.test(n);
      const pv = lerNum(peso);
      if (ehEtapa || !atual) {
        if (ehEtapa) { atual = { id: rid(), num: n, titulo: desc || '', servicos: [] }; etapas.push(atual); return; }
        atual = { id: rid(), num: String(etapas.length + 1), titulo: 'ETAPA', servicos: [] }; etapas.push(atual);
      }
      atual.servicos.push({ id: rid(), num: n || '', desc: desc || '', peso: pv });
    });
    return etapas;
  }
  A['rdo-sv-colar'] = () => {
    ui.abrirModal({
      titulo: 'Colar serviços do Excel', sub: 'Copie as colunas Item, Descrição e Peso (opcional) da planilha do contrato e cole abaixo. Linhas com número inteiro (1, 2.0) viram etapas.',
      corpo: `<textarea class="inp" name="txt" rows="10" placeholder="1&#9;PREPARAÇÃO DO TERRENO&#10;1.1&#9;Demarcação dos pontos diretores&#9;2&#10;1.2&#9;Movimentação de terra&#9;5"></textarea><p class="small muted" data-q="prev"></p>`,
      aoAbrir: (m) => { const t = $('[name=txt]', m), p = $('[data-q=prev]', m); t.addEventListener('input', () => { const e = lerColado(t.value); p.textContent = e.length ? `${e.length} etapas e ${e.reduce((s, x) => s + x.servicos.length, 0)} serviços.` : ''; }); },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Adicionar ao fim da lista', classe: 'primary', acao: (m) => {
          const e = lerColado($('[name=txt]', m.el).value);
          if (!e.length) { ui.toast('Nada para adicionar.'); return; }
          mudarObra((x) => { x.etapas = x.etapas.concat(e); });
          m.fechar();
          ui.toast(`${e.reduce((s, x) => s + x.servicos.length, 0)} serviços adicionados.`);
        },
      }],
    });
  };

  /* =========================================================
     Configurações do RDO
     ========================================================= */
  function telaConfig(el) {
    const c = cfgRdo();
    const p = B.projeto();
    const f = B.fotos.contagem();
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/rdo" aria-label="Voltar">${icone('esq')}</a><div class="tit"><b>Configurações do Diário de obra</b><span>Valem para todas as obras e todos os aparelhos</span></div></div>
      ${syncHTML()}
      <div class="cfg">
        <div class="card"><div class="hd"><div><h3>Ponte do Google Drive</h3><p>Guarda as fotos originais em alta qualidade no seu Drive. O passo a passo da instalação está no guia do RDO.</p></div></div><div class="bd">
          <label class="f"><span>Endereço do App da Web (termina em /exec)</span><input class="inp" data-cf="ponte.url" value="${esc(c.ponte.url)}" placeholder="https://script.google.com/macros/s/.../exec" autocapitalize="off" spellcheck="false"></label>
          <label class="f"><span>Senha da ponte (a mesma do script)</span><input class="inp" type="password" data-cf="ponte.senha" value="${esc(c.ponte.senha)}" autocomplete="off"></label>
          <div class="actions"><button class="btn" data-a="rdo-ponte-teste">${icone('check')}Testar a ponte</button><span class="small muted" id="rdo-ponte-st">${f.ponte ? `${f.ponte} ${f.ponte === 1 ? 'foto aguarda' : 'fotos aguardam'} a ponte para subir ao Drive.` : ''}</span></div></div></div>
        ${window.PORTAL_SESSAO ? `<div class="card"><div class="hd"><div><h3>Sua assinatura</h3><p>Imagem que sai no diário quando você aprova. Use uma assinatura em fundo branco ou transparente.</p></div></div><div class="bd">
          <div class="r-logo r-assimg">${c.assinatura ? `<img src="${esc(c.assinatura)}" alt="Assinatura">` : '<span class="muted small">Sem assinatura</span>'}<label class="btn sm">${icone('enviar')}${c.assinatura ? 'Trocar' : 'Enviar'} imagem<input type="file" accept="image/*" data-assinatura hidden></label></div>
          <p class="small muted">${esc([c.responsavel.nome, c.responsavel.cargo, c.responsavel.registro].filter(Boolean).join(', '))}. Seus dados vêm do cadastro da empresa, em Configurações, no portal da Souza.</p></div></div>`
          : `<div class="card"><div class="hd"><div><h3>Sua assinatura</h3><p>A assinatura, a rubrica e os seus dados agora ficam em <a href="#/configuracoes/empresa">Configurações</a>, na aba Empresa. Valem para o Diário de obra e para a assinatura de PDFs.</p></div></div></div>`}
        <div class="card"><div class="hd"><div><h3>Sua empresa nos relatórios</h3></div></div><div class="bd">
          <p>${esc([c.empresa.nome, c.empresa.telefone, c.empresa.email, c.empresa.site].filter(Boolean).join(' · '))}</p>
          <p class="small muted">Vem do cadastro da empresa, em ${window.PORTAL_SESSAO ? 'Configurações, no portal da Souza' : '<a href="#/configuracoes/empresa">Configurações</a>'}.</p></div></div>
        <div class="card"><div class="hd"><div><h3>Importar obra</h3><p>Traz uma obra de outro sistema: cadastro, diários e fotos, a partir do pacote .zip de importação.</p></div></div><div class="bd">
          <div class="actions"><label class="btn">${icone('enviar')}Escolher pacote (.zip)<input type="file" accept=".zip,application/zip" data-importar hidden></label></div>
          <p class="small muted">Use no computador, com internet, e deixe a tela aberta até as fotos terminarem de subir.</p></div></div>
        <div class="card"><div class="hd"><div><h3>Fotos</h3><p>Cada foto sobe do aparelho onde foi tirada ou importada. Enquanto não sobe, só aparece nele.</p></div></div><div class="bd" id="rdo-fotos-st">${htmlFotosSt()}</div></div>
        <div class="card"><div class="hd"><div><h3>Conexão e espaço</h3></div></div><div class="bd">
          <dl class="kv"><dt>Projeto</dt><dd>${esc(p ? p.url.replace(/^https?:\/\//, '') : '-')}</dd><dt>Conta</dt><dd>${esc(B.conta() || '-')}</dd>
            <dt>Espaço das fotos</dt><dd id="rdo-espaco">Calculando…</dd></dl>
          <p class="small muted">O plano grátis do Supabase tem 1 GB para arquivos. Cada foto reduzida ocupa cerca de 150 KB.</p>
          <div class="actions"><button class="btn" data-a="rdo-sync">${icone('nuvem')}Sincronizar agora</button><button class="btn" data-a="rdo-sair">${icone('sair')}Desconectar este aparelho</button></div></div></div>
      </div>`;
    pintarSync();
    B.rpc('rdo_espaco').then((n) => { const e = $('#rdo-espaco'); if (e) { const mb = (Number(n) || 0) / 1048576; e.textContent = `${mb < 10 ? mb.toFixed(1).replace('.', ',') : Math.round(mb)} MB de 1.024 MB (${((mb / 1024) * 100).toFixed(1).replace('.', ',')}%)`; } })
      .catch(() => { const e = $('#rdo-espaco'); if (e) e.textContent = navigator.onLine ? 'Não disponível' : 'Sem internet'; });
  }
  /** Situação da fila de fotos deste aparelho, nas configurações. */
  function htmlFotosSt() {
    const f = B.fotos.contagem(), cfg = cfgRdo();
    const n = f.enviar + f.ponte;
    const linhas = n ? `<dl class="kv"><dt>Neste aparelho</dt><dd><b>${n} ${n === 1 ? 'foto aguardando envio' : 'fotos aguardando envio'}</b></dd>
        ${f.ponte ? `<dt>Só falta o Drive</dt><dd>${f.ponte} ${f.ponte === 1 ? 'foto' : 'fotos'} (a cópia para o diário já subiu)</dd>` : ''}
        ${!cfg.ponte.url ? '<dt>Ponte do Drive</dt><dd>Não configurada: as originais esperam por ela</dd>' : ''}</dl>`
      : '<p class="r-ok-txt">Nenhuma foto esperando envio neste aparelho.</p>';
    const erro = f.erro ? `<div class="r-aviso erro"><b>O último envio deu erro</b><span>${esc(f.erro)}</span></div>` : '';
    return `${linhas}${erro}
      <div class="actions">${n ? `<button class="btn primary" data-a="rdo-fotos-enviar">${icone('nuvem')}Enviar agora</button>` : ''}<button class="btn" data-a="rdo-fotos-conferir">${icone('check')}Conferir as fotos das obras</button></div>
      <div data-q="conferir"></div>`;
  }
  A['rdo-fotos-enviar'] = async () => {
    if (!navigator.onLine) { ui.toast('Sem internet agora. As fotos sobem quando a conexão voltar.'); return; }
    ui.toast('Enviando as fotos…');
    await B.fotos.processar();
    const el = $('#rdo-fotos-st'); if (el) el.innerHTML = htmlFotosSt();
    const f = B.fotos.contagem();
    ui.toast(f.erro ? 'Algumas fotos não subiram. Veja o erro no quadro Fotos.' : f.enviar + f.ponte ? 'Ainda há fotos subindo.' : 'Todas as fotos deste aparelho foram enviadas.');
  };
  A['rdo-fotos-conferir'] = async (b) => {
    if (!navigator.onLine) { ui.toast('Para conferir é preciso internet.'); return; }
    const alvo = $('[data-q=conferir]');
    b.disabled = true;
    const r = await B.fotos.conferir((k, n) => { if (alvo) alvo.innerHTML = `<p class="small muted">Conferindo ${k} de ${n} fotos…</p>`; });
    b.disabled = false;
    if (!alvo) return;
    if (!r.faltam.length) { alvo.innerHTML = `<p class="r-ok-txt">As ${r.total} fotos das obras estão no Supabase e abrem em qualquer aparelho.</p>`; return; }
    const grupos = new Map();
    r.faltam.forEach((x) => { const k = x.diarioId; if (!grupos.has(k)) grupos.set(k, { x, n: 0, fila: 0 }); const g = grupos.get(k); g.n++; if (x.naFila) g.fila++; });
    const nFila = r.faltam.filter((x) => x.naFila).length, fora = r.faltam.length - nFila;
    alvo.innerHTML = `<div class="r-aviso"><b>${r.faltam.length} de ${r.total} fotos ainda não estão no Supabase</b>
        <span>${nFila ? `${nFila} ${nFila === 1 ? 'está' : 'estão'} neste aparelho e ${nFila === 1 ? 'sobe' : 'sobem'} com "Enviar agora". ` : ''}${fora ? `${fora} ${fora === 1 ? 'está' : 'estão'} em outro aparelho: abra o sistema no aparelho onde ${fora === 1 ? 'a foto foi tirada ou importada' : 'as fotos foram tiradas ou importadas'} e deixe a tela aberta até terminar. Se veio de uma importação, escolher o mesmo pacote de novo em "Importar obra" manda as que faltam.` : ''}</span></div>
      <ul class="r-falta">${[...grupos.values()].map(({ x, n, fila }) => { const o = obra(x.obraId); return `<li><a href="#/rdo/${esc(x.obraId)}/d/${esc(x.diarioId)}"><b>${esc(o ? o.nome : 'Obra')}</b> · RDO nº ${esc(String(x.d.numero))} (${R.dataBR(x.d.data)})</a>: ${n} ${n === 1 ? 'foto' : 'fotos'}${fila === n ? ' neste aparelho' : fila ? `, ${fila} neste aparelho` : ''}</li>`; }).join('')}</ul>
      <p class="small muted">Abra o diário (reabra, se estiver aprovado) e toque em "Escolher de novo" em cada foto que não carregou.</p>`;
  };

  /* Foto que ainda não está no Supabase: no lugar da imagem quebrada, um aviso. */
  document.addEventListener('error', (ev) => {
    const img = ev.target;
    if (!(img instanceof HTMLImageElement) || img.dataset.semfoto || !/\/storage\/v1\/object\/public\/rdo-fotos\//.test(img.src)) return;
    img.dataset.semfoto = '1';
    const ft = img.closest('.r-ft[data-id]'), gr = img.closest('.r-ft-g');
    const id = ft ? ft.dataset.id : img.dataset.foto;
    const ctx = contexto();
    const aprovado = !!(ctx && !editavel(ctx.d));
    const pode = !!(ctx && !aprovado && id && (ft || gr) && ctx.d.fotos.some((x) => x.id === id));
    const ph = document.createElement('div');
    ph.className = 'r-semfoto' + (ft ? ' mini' : '');
    ph.title = 'A foto ainda não subiu do aparelho onde foi tirada ou importada.';
    ph.innerHTML = ft
      ? `<b>Foto não enviada</b>${pode ? `<span class="r-semfoto-bt" data-a="rdo-foto-trocar" data-id="${esc(id)}">Escolher de novo</span>` : ''}`
      : `<b>Foto ainda não enviada</b><span>${pode ? 'Escolha a mesma foto (ou outra) para ela ir de novo' : aprovado ? (ehMaster() ? 'Para enviar de novo, reabra o diário' : 'Está no aparelho onde foi tirada') : 'Está no aparelho onde foi tirada'}</span>${pode ? `<button type="button" class="btn sm" data-a="rdo-foto-trocar" data-id="${esc(id)}">Escolher a foto de novo</button>` : ''}`;
    img.replaceWith(ph);
  }, true);

  /* =========================================================
     Importação de obra (pacote .zip feito a partir de outro sistema)
     ========================================================= */
  async function lerZip(arq) {
    const buf = new Uint8Array(await arq.arrayBuffer());
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let e = buf.length - 22;
    while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error('O arquivo não é um .zip válido.');
    const total = dv.getUint16(e + 10, true);
    let p = dv.getUint32(e + 16, true);
    const dec = new TextDecoder();
    const itens = new Map();
    for (let i = 0; i < total; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('O arquivo .zip está corrompido.');
      const metodo = dv.getUint16(p + 10, true), tam = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const loc = dv.getUint32(p + 42, true);
      const nome = dec.decode(buf.subarray(p + 46, p + 46 + nl));
      const ini = loc + 30 + dv.getUint16(loc + 26, true) + dv.getUint16(loc + 28, true);
      itens.set(nome, { metodo, dados: buf.subarray(ini, ini + tam) });
      p += 46 + nl + xl + cl;
    }
    return {
      nomes: [...itens.keys()],
      async bytes(nome) {
        const it = itens.get(nome);
        if (!it) return null;
        if (it.metodo === 0) return it.dados;
        if (it.metodo === 8 && typeof DecompressionStream !== 'undefined') {
          const fluxo = new Blob([it.dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
          return new Uint8Array(await new Response(fluxo).arrayBuffer());
        }
        throw new Error('Este .zip usa uma compressão que o navegador não abre.');
      },
    };
  }
  async function importarPacote(arq) {
    if (!navigator.onLine) { ui.toast('Para importar é preciso internet.'); return; }
    let z, pac;
    try {
      z = await lerZip(arq);
      const j = z.nomes.find((n) => /\.json$/i.test(n) && !n.includes('/'));
      pac = j ? JSON.parse(new TextDecoder().decode(await z.bytes(j))) : null;
    } catch (e) { ui.toast(e.message, 'erro'); return; }
    if (!pac || pac.tipo !== 'souza-rdo-importacao' || !pac.obra || !pac.obra.id || !Array.isArray(pac.diarios)) { ui.toast('Este arquivo não é um pacote de importação do Diário de obra.', 'erro'); return; }
    const cfg = cfgRdo();
    const existe = obra(pac.obra.id);
    const novos = pac.diarios.filter((d) => !B.store.get('diarios', d.id));
    const nFotos = novos.reduce((s, d) => s + (d.fotos || []).length, 0);
    const nAprov = novos.filter((d) => d.dados && d.dados.status === 'aprovado').length;
    // diários já importados: as fotos que não chegaram ao Supabase (e não estão na fila deste aparelho) vão de novo
    const repor = [];
    const jaTem = pac.diarios.filter((d) => B.store.get('diarios', d.id));
    if (jaTem.length && navigator.onLine) {
      const cands = [];
      jaTem.forEach((pd) => {
        const dS = B.store.get('diarios', pd.id).dados;
        (pd.fotos || []).forEach((pf) => { const fS = (dS.fotos || []).find((x) => x.id === pf.id); if (fS && fS.path && !B.fotos.naFila(pf.id)) cands.push({ pd, pf, path: fS.path }); });
      });
      if (cands.length) {
        ui.toast(`Conferindo ${cands.length} fotos já importadas…`);
        let k = 0;
        const vai = async () => { while (k < cands.length) { const c = cands[k++]; if ((await B.fotos.existe(c.path)) === false) repor.push(c); } };
        await Promise.all([vai(), vai(), vai(), vai(), vai(), vai()]);
      }
    }
    if (existe && !novos.length && !repor.length) { ui.alerta({ titulo: 'Nada para importar', msg: `A obra ${existe.nome} já está aqui com todos os diários deste pacote, e as fotos já estão no Supabase.` }); return; }
    const usarAss = !cfg.assinatura && pac.assinatura && z.nomes.includes(pac.assinatura);
    const avisos = [];
    if (usarAss) avisos.push('Você ainda não tem assinatura nas configurações: vou usar a assinatura que veio no pacote. Dá para trocar depois.');
    else if (!cfg.assinatura) avisos.push('Você ainda não enviou a imagem da sua assinatura: os diários aprovados vão sair sem ela.');
    if (!cfg.ponte.url) avisos.push('A ponte do Google Drive não está configurada: as fotos em alta qualidade sobem para o Drive quando você configurar.');
    const ok = await ui.confirmar({
      titulo: `Importar ${pac.obra.nome}?`,
      msg: `${existe ? 'Esta obra já está aqui. Só entram os diários que ainda não foram importados.\n\n' : ''}${novos.length || !repor.length ? `${novos.length} diários (${nAprov} aprovados e ${novos.length - nAprov} em rascunho) e ${nFotos} fotos.` : ''}${repor.length ? `${novos.length ? '\n\n' : ''}${repor.length} ${repor.length === 1 ? 'foto já importada não chegou' : 'fotos já importadas não chegaram'} ao Supabase e ${repor.length === 1 ? 'vai' : 'vão'} de novo.` : ''}${avisos.length ? '\n\n' + avisos.join('\n') : ''}\n\nDeixe esta tela aberta até as fotos terminarem de subir.`,
      ok: 'Importar',
    });
    if (!ok) return;
    const prog = ui.abrirModal({ titulo: 'Importando a obra', corpo: '<p class="msg" data-q="prog">Preparando…</p><div class="r-bar" style="margin-top:10px"><i data-q="barra" style="width:0%"></i></div>' });
    const passo = (txt, frac) => { const t = $('[data-q=prog]', prog.el), b = $('[data-q=barra]', prog.el); if (t) t.textContent = txt; if (b) b.style.width = `${Math.round(frac * 100)}%`; };
    try {
      if (usarAss) {
        const b = await z.bytes(pac.assinatura);
        const path = `config/assinatura-${Date.now()}.png`;
        const url = await B.enviarArquivo(path, new Blob([b], { type: 'image/png' }), 'image/png');
        const c = cfgRdo(); c.assinatura = url; B.salvarConfig(c);
      }
      const cf = cfgRdo();
      let o = existe;
      if (!o) {
        passo('Cadastrando a obra…', 0);
        o = normalizarObra(Object.assign({}, copia(pac.obra), {
          responsavel: pac.obra.responsavel || cf.responsavel.nome,
          assinantes: { responsavel: Object.assign({}, cf.responsavel) },
          acessos: {},
          criadoEm: new Date().toISOString(),
        }));
        if (o.clienteId && !Sis.clientes.get(o.clienteId)) { const c = pac.clienteNome && Sis.clientes.porNome(pac.clienteNome); o.clienteId = c ? c.id : ''; }
        if (pac.logo && z.nomes.includes(pac.logo)) {
          try {
            const b = await z.bytes(pac.logo);
            const path = `obras/${o.id}/logo-${Date.now()}.png`;
            o.logoCliente = { path, url: await B.enviarArquivo(path, new Blob([b], { type: 'image/png' }), 'image/png') };
          } catch (e) { ui.toast('A logo do cliente não subiu: ' + e.message, 'erro'); }
        }
        salvarObra(o);
      }
      const aprovador = Object.assign({}, cf.responsavel, o.assinantes.responsavel && o.assinantes.responsavel.nome ? o.assinantes.responsavel : {}, { assinatura: cf.assinatura });
      let feitas = 0;
      for (const [i, pd] of novos.entries()) {
        const d = Object.assign({ clima: { manha: {}, tarde: {}, chuvaMm: null }, mao: {}, equip: {}, atividades: [], ocorrencias: [], obs: '' }, copia(pd.dados), { id: pd.id, obraId: o.id, fotos: [] });
        if (d.status === 'aprovado') { d.aprovador = Object.assign({}, aprovador); if (!d.aprovadoEm) d.aprovadoEm = new Date().toISOString(); }
        const fila = [];
        for (const pf of pd.fotos || []) {
          passo(`RDO nº ${d.numero}: foto ${fila.length + 1} de ${(pd.fotos || []).length}`, (i + fila.length / Math.max(1, (pd.fotos || []).length)) / novos.length);
          const b = await z.bytes(pf.arquivo);
          if (!b) continue;
          const original = new Blob([b], { type: 'image/jpeg' });
          const red = await reduzir(original, 1280, 'image/jpeg', 0.72);
          const path = `${o.id}/${d.id}/${pf.id}.jpg`;
          d.fotos.push({ id: pf.id, servicoId: pf.servicoId || '', legenda: pf.legenda || '', path, w: red.w, h: red.h, drive: null, em: pf.em || new Date().toISOString() });
          fila.push({ id: pf.id, obraId: o.id, diarioId: d.id, path, print: red.blob, original, tipo: 'image/jpeg' });
        }
        gravarDiario(d);
        for (const x of fila) await B.fotos.adicionar(x);
        feitas += fila.length;
      }
      for (const [i, c] of repor.entries()) {
        passo(`Reenviando foto ${i + 1} de ${repor.length}`, i / repor.length);
        const b = await z.bytes(c.pf.arquivo);
        if (!b) continue;
        const original = new Blob([b], { type: 'image/jpeg' });
        const red = await reduzir(original, 1280, 'image/jpeg', 0.72);
        await B.fotos.adicionar({ id: c.pf.id, obraId: o.id, diarioId: c.pd.id, path: c.path, print: red.blob, original, tipo: 'image/jpeg' });
        feitas++;
      }
      prog.fechar();
      ui.toast(`${pac.obra.nome}: ${novos.length} diários e ${feitas} fotos importados. As fotos estão subindo.`);
      B.sync.agora();
      location.hash = `#/rdo/${o.id}`;
    } catch (e) {
      prog.fechar();
      ui.alerta({ titulo: 'A importação parou', msg: `${e.message || e}\n\nO que já entrou fica salvo. Escolha o mesmo pacote de novo para continuar de onde parou.` });
    }
  }

  document.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (!t.dataset) return;
    if (t.matches && t.matches('[data-importar]') && t.files && t.files[0]) { const arq = t.files[0]; t.value = ''; importarPacote(arq); return; }
    if (t.dataset.cf) {
      const [g, k] = t.dataset.cf.split('.');
      const c = cfgRdo();
      c[g] = Object.assign({}, c[g], { [k]: t.value.trim() });
      B.salvarConfig(c);
      ui.toast('Configuração salva.');
      if (g === 'ponte') setTimeout(() => B.fotos.processar(), 300);
      return;
    }
    if (t.matches && t.matches('[data-assinatura]') && t.files && t.files[0]) {
      const arq = t.files[0]; t.value = '';
      if (!navigator.onLine) { ui.toast('Para enviar a assinatura é preciso internet.'); return; }
      try {
        const red = await reduzir(arq, 900, 'image/png');
        const path = `config/assinatura-${Date.now()}.png`;
        const url = await B.enviarArquivo(path, red.blob, 'image/png');
        const c = cfgRdo(); c.assinatura = url; B.salvarConfig(c);
        ui.toast('Assinatura salva.');
        Sis.desenhar(true);
      } catch (e) { ui.toast('Não foi possível enviar a assinatura: ' + e.message, 'erro'); }
    }
  });
  A['rdo-ponte-teste'] = async () => {
    const st = $('#rdo-ponte-st');
    if (st) st.textContent = 'Testando…';
    try {
      const j = await B.ponte({ acao: 'teste' });
      if (st) st.innerHTML = `Ponte funcionando. <a href="${esc(j.pasta || '#')}" target="_blank" rel="noopener">Abrir a pasta no Drive</a>`;
      B.fotos.processar();
    } catch (e) { if (st) st.textContent = e.message; }
  };
  A['rdo-sync'] = () => { B.sync.agora(); ui.toast('Sincronizando…'); };
  A['rdo-sair'] = async () => {
    const n = B.pendentes(), f = B.fotos.contagem();
    const ok = await ui.confirmar({ titulo: 'Desconectar o Diário de obra?', msg: `${n || f.enviar ? `Há ${n} alterações e ${f.enviar} fotos que ainda não subiram. Elas serão perdidas neste aparelho.\n\n` : ''}Os dados que já estão no Supabase continuam lá.`, ok: 'Desconectar', perigo: !!(n || f.enviar) });
    if (!ok) return;
    await B.desconectar();
    location.hash = '#/rdo';
    Sis.desenhar();
  };


  /* =========================================================
     Acessos (só o master): engenharia e clientes, por obra
     ========================================================= */
  const ACS = { lista: null, erro: '', carregando: false, q: '', filtro: '' };
  const PERFIS = [
    ['engenharia', 'Engenharia', 'Cria e preenche os diários e envia para a sua aprovação, com a assinatura dele. Não aprova, não reabre e não mexe no cadastro da obra.'],
    ['cliente', 'Cliente', 'Um acesso por cliente, para quem estiver na gestão (síndico, conselho, administradora). Vê os serviços, os documentos e as obras liberadas (só os diários aprovados). Não assina nem cria nada.'],
    ['construtora', 'Construtora (fiscalização)', 'Vê as ocorrências das obras fiscalizadas liberadas, escreve observações com fotos e marca como corrigida, assinando com data e hora. Não abre nem encerra ocorrência.'],
    ['condominio', 'Condomínio (fiscalização)', 'Vê as ocorrências das obras fiscalizadas liberadas e escreve observações com fotos. Não abre, não marca correção e não encerra.'],
  ];
  const ehFiscal = (p) => p === 'construtora' || p === 'condominio';
  const obrasFiscal = () => (Sis.fiscal ? Sis.fiscal.obras() : B.store.dados('ocorrencias', 'obra'));
  const nomeObraFiscal = (id) => { const o = obrasFiscal().find((x) => x.id === id); return o ? o.nome : 'Obra excluída'; };
  const nomePerfil = (k) => (PERFIS.find((x) => x[0] === k) || [k, k])[1];
  async function carregarAcessos() {
    ACS.carregando = true; ACS.erro = '';
    try { ACS.lista = (await B.rpc('rdo_acessos_lista')) || []; }
    catch (e) { ACS.erro = /Could not find|does not exist|schema cache/i.test(e.message || '') ? 'Falta rodar a versão nova do rdo_estrutura.sql no SQL Editor do projeto do Diário.' : (navigator.onLine ? e.message : 'Sem internet. Para ver e mudar os acessos é preciso estar conectado.'); }
    ACS.carregando = false;
    const r = Sis.rota();
    if ((r.mod === 'rdo' && r.partes[0] === 'acessos') || r.mod === 'acessos') Sis.desenhar(true);
  }
  const recarregarAcessos = () => { ACS.lista = null; Sis.desenhar(true); };
  /** Quando entrou pela última vez, em palavras. */
  const haDias = (iso) => {
    const d = Math.round((new Date(new Date().toDateString()) - new Date(new Date(iso).toDateString())) / 864e5);
    return d <= 0 ? 'Entrou hoje' : d === 1 ? 'Entrou ontem' : d < 60 ? `Entrou há ${d} dias` : `Entrou em ${dataBR(String(iso).slice(0, 10))}`;
  };
  const GRUPOS_AC = [['cliente', 'Clientes', ['cliente']], ['equipe', 'Equipe', ['engenharia']], ['fiscal', 'Fiscalização', ['construtora', 'condominio']]];
  const obrasDoCliente = (ids) => obras().filter((o) => o.areaCliente && ids.includes(o.areaCliente));
  /** Obras em andamento que nenhum cliente consegue abrir (o login que vê vários clientes não conta). */
  function obrasSemCliente() {
    const logins = (ACS.lista || []).filter((a) => a.perfil === 'cliente' && a.ativo && a.ativado && (a.clientes || []).length < 2);
    return obras().filter((o) => o.situacao !== 'concluida' && !logins.some((a) => (a.obras || []).includes(o.id) || (o.areaCliente && a.clientes.includes(o.areaCliente))));
  }
  /** Uma linha por acesso e uma por cliente que ainda não tem acesso só dele. */
  function linhasAcessos() {
    const lista = ACS.lista || [], out = [];
    for (const a of lista) {
      const cs = a.clientes || [], varios = a.perfil === 'cliente' && cs.length > 1;
      const soUm = a.perfil === 'cliente' && cs.length === 1;
      const ve = a.perfil === 'cliente' ? cs.map(nomeClienteArea).concat(obrasDoCliente(cs).map((o) => `Obra: ${o.nome} (diários aprovados)`), (a.obras || []).filter((id) => !obrasDoCliente(cs).some((o) => o.id === id)).map((id) => (obra(id) || { nome: 'Obra excluída' }).nome))
        : ehFiscal(a.perfil) ? (a.fiscal || []).map(nomeObraFiscal) : (a.obras || []).map((id) => (obra(id) || { nome: 'Obra excluída' }).nome);
      const st = !a.ativo ? ['Desativado', 'neutro'] : !a.ativado ? ['Sem login', 'atencao'] : !a.ultimo_acesso ? ['Nunca entrou', 'atencao'] : [haDias(a.ultimo_acesso), 'ok'];
      out.push({
        id: a.id, a, perfil: a.perfil, off: !a.ativo, varios, ve,
        tit: soUm ? nomeClienteArea(cs[0]) : a.perfil === 'cliente' ? (varios ? a.usuario : ve[0] || a.usuario) : a.nome,
        sub: varios ? `Vê ${cs.length} clientes` : `${a.usuario}${a.perfil === 'cliente' ? '' : ` · ${a.funcao || nomePerfil(a.perfil)}`}`,
        st, resolver: a.ativo && (varios || !a.ativado || !a.ultimo_acesso || !ve.length),
      });
    }
    // o login que vê vários clientes não conta: cada condomínio tem o seu
    const comAcesso = new Set(lista.filter((a) => a.perfil === 'cliente' && (a.clientes || []).length === 1).map((a) => a.clientes[0]));
    clientesArea().filter((c) => !comAcesso.has(c.id)).forEach((c) => out.push({ cli: c.id, perfil: 'cliente', ve: [], tit: nomeClienteArea(c.id), sub: obrasDoCliente([c.id]).length ? `Sem acesso ao portal: não vê a obra ${obrasDoCliente([c.id]).map((o) => o.nome).join(', ')}` : 'Sem acesso ao portal', st: ['Sem acesso', 'estourado'], resolver: true }));
    // obra ligada a um cliente já aparece na linha dele; aqui só a que não está com cliente nenhum
    const naArea = new Set(clientesArea().map((c) => c.id));
    obrasSemCliente().filter((o) => !naArea.has(o.areaCliente)).forEach((o) => out.push({ obra: o.id, perfil: 'cliente', ve: [], tit: o.nome, sub: 'Obra em andamento que nenhum cliente vê', st: ['Sem cliente', 'estourado'], resolver: true }));
    return out;
  }
  function telaAcessos(el, { modulo = false } = {}) {
    if (!ehMaster()) { el.innerHTML = '<div class="card"><div class="empty"><b>Só o acesso master gerencia os acessos.</b><a href="#/rdo">Voltar</a></div></div>'; return; }
    if (ACS.lista === null && !ACS.carregando && !ACS.erro) carregarAcessos();
    const sub = `Todos entram em ${URL_PORTAL.replace(/^https?:\/\//, '').replace(/\/$/, '')}`;
    const pronto = ACS.lista !== null, todas = pronto ? linhasAcessos() : [];
    const conta = (f) => todas.filter(f).length, nRes = conta((x) => x.resolver);
    if (ACS.filtro === 'resolver' && !nRes) ACS.filtro = '';
    const filtros = [['', 'Todos', todas.length]].concat(nRes ? [['resolver', 'A resolver', nRes]] : [], GRUPOS_AC.map(([k, n, ps]) => [k, n, conta((x) => ps.includes(x.perfil))]));
    el.innerHTML = `${modulo ? `<div class="pagehead"><div><h1>Acessos</h1><p>${esc(sub)}</p></div>
        <div class="actions"><button class="btn primary" data-a="rdo-ac-novo">${icone('mais')}Novo acesso</button></div></div>`
      : `<div class="ob-topo"><a class="btn icon" href="#/rdo" aria-label="Voltar">${icone('esq')}</a><div class="tit"><b>Acessos</b><span>${esc(sub)}</span></div>
        <div class="actions"><button class="btn primary" data-a="rdo-ac-novo">${icone('mais')}<span>Novo acesso</span></button></div></div>`}
      ${ACS.erro ? `<div class="r-aviso erro"><b>Não foi possível carregar os acessos</b><span>${esc(ACS.erro)}</span><button class="btn sm" data-a="rdo-ac-recarregar">Tentar de novo</button></div>` : ''}
      ${!pronto ? (ACS.erro ? '' : '<div class="empty">Carregando os acessos…</div>') : `
      <div class="us-barra"><input class="inp" type="search" placeholder="Buscar cliente, pessoa ou usuário" aria-label="Buscar" value="${esc(ACS.q || '')}" data-us-busca></div>
      <nav class="ob-abas us-abas" aria-label="Filtrar">${filtros.map(([k, n, q]) => `<button type="button" data-a="rdo-ac-filtro" data-k="${k}" class="${(ACS.filtro || '') === k ? 'ativo' : ''}" aria-pressed="${(ACS.filtro || '') === k}">${n} <span class="r-cont${k === 'resolver' ? ' us-res' : ''}">${q}</span></button>`).join('')}</nav>
      <div data-us-lista></div>`}`;
    if (!pronto) return;
    const pintar = () => {
      const q = norm(ACS.q || ''), f = ACS.filtro || '', g = GRUPOS_AC.find((x) => x[0] === f);
      const vis = todas.filter((x) => (!q || norm([x.tit, x.sub, x.a ? x.a.usuario : '', x.a ? x.a.nome : ''].concat(x.ve).join(' ')).includes(q)) && (!f || (g ? g[2].includes(x.perfil) : x.resolver)));
      const linha = (x) => `<div class="us-l${x.off ? ' off' : ''}">
        <button type="button" class="us-ab" ${x.a ? `data-a="rdo-ac-ficha" data-id="${esc(x.id)}"` : x.obra ? `data-a="rdo-ac-obra" data-id="${esc(x.obra)}"` : `data-a="rdo-ac-criar" data-c="${esc(x.cli)}"`}>
          <span class="us-t"><b>${esc(x.tit)}</b><small>${esc(x.sub)}</small></span>
          ${x.a ? `<span class="chip ${x.st[1]}">${esc(x.st[0])}</span>` : ''}</button>
        ${x.a ? `<span class="us-ir" aria-hidden="true">${icone('dir')}</span>` : x.obra ? `<button class="btn sm primary" data-a="rdo-ac-obra" data-id="${esc(x.obra)}">Escolher cliente</button>` : `<button class="btn sm primary" data-a="rdo-ac-criar" data-c="${esc(x.cli)}">Criar acesso</button>`}</div>`;
      const ord = (l) => l.sort((a, b) => (b.resolver ? 1 : 0) - (a.resolver ? 1 : 0) || (a.off ? 1 : 0) - (b.off ? 1 : 0) || String(a.tit).replace(/^\d+\. /, '').localeCompare(String(b.tit).replace(/^\d+\. /, ''), 'pt-BR'));
      $('[data-us-lista]', el).innerHTML = vis.length ? GRUPOS_AC.map(([, n, ps]) => { const l = ord(vis.filter((x) => ps.includes(x.perfil))); return l.length ? `<section class="us-g"><h3>${n}</h3><div class="card us-c">${l.map(linha).join('')}</div></section>` : ''; }).join('')
        : `<div class="card"><div class="empty">${q ? 'Nada encontrado com essa busca.' : 'Nenhum acesso aqui ainda.'}</div></div>`;
    };
    pintar();
    $('[data-us-busca]', el).addEventListener('input', (ev) => { ACS.q = ev.target.value; pintar(); });
  }
  A['rdo-ac-filtro'] = (b) => { ACS.filtro = b.dataset.k; Sis.desenhar(true); };
  A['rdo-ac-criar'] = (b) => modalAcesso(null, { perfil: 'cliente', clientes: [b.dataset.c] });
  /** Diz de qual cliente é a obra. Se ele ainda não está na Área do cliente, entra agora, com o nome e o número do cadastro. */
  A['rdo-ac-obra'] = (b) => {
    const o = obra(b.dataset.id); if (!o) return;
    const cad = o.clienteId && Sis.clientes && Sis.clientes.get(o.clienteId) ? o.clienteId : '';
    const clis = clientesArea(), jaTem = clis.find((c) => cad && c.carteiraId === cad);
    const criar = cad && !jaTem ? `<option value="+" selected>${esc(Sis.clientes.nome(cad))} (do cadastro)</option>` : '';
    ui.abrirModal({
      titulo: 'De qual cliente é esta obra?', sub: esc(o.nome),
      corpo: `<label class="f"><span>Cliente</span><select class="inp" name="cliente"><option value="">Escolha o cliente</option>${criar}${clis.map((c) => `<option value="${esc(c.id)}" ${jaTem === c ? 'selected' : ''}>${esc(nomeClienteArea(c.id))}</option>`).join('')}</select><small class="muted">Ele passa a ver a obra e os diários aprovados. Rascunhos e diários em revisão não aparecem.</small></label>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Ligar a obra', classe: 'primary', acao: (m) => {
        let id = $('[name=cliente]', m.el).value;
        if (!id) { ui.toast('Escolha o cliente desta obra.'); return; }
        if (id === '+') {
          const num = String(Sis.clientes.numero(cad) || ''), dup = num && clis.find((c) => String(c.numero) === num);
          if (dup) { ui.toast(`O número ${num} já é de ${dup.nome} na Área do cliente. Escolha ele na lista ou corrija o número no cadastro.`); return; }
          id = Sis.util.uid();
          B.store.salvar('portal', id, 'cliente', { nome: Sis.clientes.nome(cad), numero: num, obs: '', carteiraId: cad }, null);
        }
        const r = B.store.get('obras', o.id);
        B.store.salvar('obras', o.id, 'obra', Object.assign({}, r.dados, { areaCliente: id }), r.grupo);
        m.fechar();
        const tem = (ACS.lista || []).some((a) => a.perfil === 'cliente' && a.ativo && (a.clientes || []).length === 1 && a.clientes[0] === id);
        if (tem) { ui.toast('Pronto: o cliente já vê esta obra.'); Sis.desenhar(true); } else { Sis.desenhar(true); modalAcesso(null, { perfil: 'cliente', clientes: [id] }); }
      } }],
    });
  };
  A['rdo-ac-recarregar'] = () => { ACS.lista = null; ACS.erro = ''; Sis.desenhar(true); };
  /** Tudo de um acesso num lugar só: o que vê, quando entrou e o que dá para fazer. */
  A['rdo-ac-ficha'] = (b) => {
    const x = linhasAcessos().find((l) => l.id === b.dataset.id); if (!x) return;
    const a = x.a, depois = (fn) => (m) => { m.fechar(); fn({ dataset: { id: a.id } }); };
    ui.abrirModal({
      titulo: x.tit, sub: esc(nomePerfil(a.perfil)),
      corpo: `<dl class="kv"><dt>Usuário</dt><dd><code>${esc(a.usuario)}</code></dd>
          <dt>Situação</dt><dd><span class="chip ${x.st[1]}">${esc(x.st[0])}</span></dd>
          ${a.ultimo_acesso ? `<dt>Último acesso</dt><dd>${esc(R.dataHora(a.ultimo_acesso))}</dd>` : ''}
          <dt>O que vê</dt><dd>${x.ve.length ? x.ve.map(esc).join('<br>') : 'Nada liberado'}</dd></dl>
        ${x.varios ? '<p class="aviso-campo">Este login vê os contratos e os pagamentos de todos esses clientes. O normal é um login para cada condomínio.</p>' : ''}
        <div class="us-acoes">
          <button class="btn primary" data-us="codigo">${icone('chave')}${a.ativado ? 'Gerar novo código' : 'Criar login'}</button>
          <button class="btn" data-us="editar">${icone('editar')}Editar</button>
          <button class="btn" data-us="ativo">${a.ativo ? 'Desativar' : 'Reativar'}</button></div>
        <p class="small muted">Esqueceu a senha ou mudou a gestão? Gere um novo código. Para cortar a entrada na hora, desative.</p>`,
      aoAbrir: (el, m) => el.addEventListener('click', (ev) => {
        const k = ev.target.closest('[data-us]'); if (!k) return;
        depois(A[{ codigo: 'rdo-ac-codigo', editar: 'rdo-ac-editar', ativo: 'rdo-ac-ativo' }[k.dataset.us]])(m);
      }),
    });
  };
  /** Pessoa: "Matheus Villa Nova" vira "matheus.nova". Cliente: "Edf. Piatã Residence" vira "piata.residence". Nunca repete. */
  const sugerirUsuario = (nome, cliente) => {
    let p = norm(nome).replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
    if (cliente) { while (p.length > 1 && /^(condominio|cond|edificio|edf|ed|residencial|do|da|dos|das|de)$/.test(p[0])) p.shift(); }
    else if (p.length > 1) p = [p[0], p[p.length - 1]];
    const base = p.join('.').slice(0, 27).replace(/\.+$/, '');
    if (!base) return '';
    const usados = new Set((ACS.lista || []).map((a) => a.usuario));
    let u = base, i = 2; while (usados.has(u)) u = base + i++;
    return u;
  };
  function modalAcesso(a, pre) {
    const novo = !a, aoSalvar = pre && pre.aoSalvar;
    a = a || Object.assign({ nome: '', funcao: '', registro: '', usuario: '', perfil: 'cliente', obras: [], clientes: [], fiscal: [], ativo: true }, pre || {});
    delete a.aoSalvar;
    const todas = obras(), fis = obrasFiscal(), clis = clientesArea();
    const varios = !novo && (a.clientes || []).length > 1; // só quem já vê vários continua podendo marcar vários
    const donos = new Map(); (ACS.lista || []).forEach((x) => { if (x.perfil === 'cliente' && (x.clientes || []).length === 1) donos.set(x.clientes[0], x.usuario); });
    const livres = clis.filter((c) => !donos.has(c.id)), tem = clis.filter((c) => donos.has(c.id));
    const op = (c) => `<option value="${esc(c.id)}" ${(a.clientes || [])[0] === c.id ? 'selected' : ''}>${esc(nomeClienteArea(c.id))}</option>`;
    const marcas = (nome, l, sel) => `<div class="r-ac-obras">${l.map((o) => `<label class="chk"><input type="checkbox" name="${nome}" value="${esc(o.id)}" ${(sel || []).includes(o.id) ? 'checked' : ''}> <span>${esc(o.nome)}${o.situacao === 'concluida' ? ' <small class="muted">(concluída)</small>' : ''}</span></label>`).join('')}</div>`;
    let usuarioMexido = false;
    ui.abrirModal({
      titulo: novo ? 'Novo acesso' : 'Editar acesso',
      sub: novo ? 'Ao criar, o convite sai pronto para o WhatsApp.' : `Usuário ${esc(a.usuario)}`,
      corpo: `<label class="f"><span>Quem vai entrar</span><select class="inp" name="perfil">${PERFIS.map(([k, n]) => `<option value="${k}" ${a.perfil === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><small class="muted" data-q="perfil-dica"></small></label>
        <div class="f" data-p="cliente">${varios ? `<span>Clientes liberados</span>${marcas('cli', clis.map((c) => ({ id: c.id, nome: nomeClienteArea(c.id) })), a.clientes)}<small class="muted">O normal é um login para cada condomínio.</small>`
          : `<label class="f"><span>Cliente</span><select class="inp" name="cliente"><option value="">${clis.length ? 'Escolha o cliente' : 'Nenhum cliente na Área do cliente ainda'}</option>${livres.length ? `<optgroup label="Ainda sem acesso">${livres.map(op).join('')}</optgroup>` : ''}${tem.length ? `<optgroup label="Já têm acesso">${tem.map(op).join('')}</optgroup>` : ''}</select><small class="muted" data-q="cli-dica"></small></label>`}</div>
        <div class="grid2" data-p="engenharia construtora condominio">
          <label class="f req"><span>Nome</span><input class="inp" name="nome" value="${esc(a.nome)}" placeholder="Ex.: Matheus Villa Nova"></label>
          <label class="f"><span data-q="funcao-rot">Função</span><div class="sugere"><input class="inp" name="funcao" value="${esc(a.funcao)}" autocomplete="off"><div class="lista-sug" data-q="emp-sug" hidden></div></div></label>
          <label class="f" data-p="engenharia"><span>Registro profissional (opcional)</span><input class="inp" name="registro" value="${esc(a.registro)}" placeholder="Ex.: CREA-BA 000000000-0"></label></div>
        <div class="f" data-p="construtora condominio"><span>Obras fiscalizadas que pode ver</span>${fis.length ? marcas('fis', fis, a.fiscal) : '<p class="small muted">Nenhuma obra na Fiscalização ainda.</p>'}</div>
        <div class="f" data-p="engenharia"><span>Obras que pode preencher</span>${todas.length ? marcas('obra', todas, a.obras) : '<p class="small muted">Nenhuma obra cadastrada ainda.</p>'}</div>
        ${todas.length ? `<details class="f" data-p="cliente" ${(a.obras || []).length ? 'open' : ''}><summary>Liberar também uma obra avulsa</summary>${marcas('obra-cli', todas, a.obras)}<small class="muted">As obras ligadas ao cliente já aparecem sozinhas.</small></details>` : ''}
        ${novo ? '<label class="f req"><span>Usuário para entrar</span><input class="inp" name="usuario" autocapitalize="off" autocomplete="off" spellcheck="false"><small class="muted">Sugerido pelo nome. Depois de criado, não muda.</small></label>' : ''}`,
      aoAbrir: (m) => {
        const pf = $('[name=perfil]', m), nome = $('[name=nome]', m), us = $('[name=usuario]', m), emp = $('[name=funcao]', m), sel = $('[name=cliente]', m);
        const sugerir = () => {
          if (sel) { const u = donos.get(sel.value); $('[data-q=cli-dica]', m).textContent = u && u !== a.usuario ? `Já entra com o usuário ${u}. Se ele perdeu a senha, gere um novo código em vez de criar outro.` : ''; }
          if (!us || usuarioMexido) return;
          const c = sel && clis.find((x) => x.id === sel.value);
          us.value = pf.value === 'cliente' ? (c ? sugerirUsuario(c.nome, true) : '') : sugerirUsuario(nome.value);
        };
        const daObra = () => {
          if (!ehFiscal(pf.value) || emp.value.trim()) return;
          const id = ($('[name=fis]:checked', m) || {}).value, o = id && fis.find((x) => x.id === id);
          if (o) emp.value = (pf.value === 'condominio' ? o.condominio : o.construtora) || '';
        };
        const verPerfil = () => {
          const p = pf.value;
          $$('[data-p]', m).forEach((x) => { x.hidden = !x.dataset.p.split(' ').includes(p); });
          $('[data-q=perfil-dica]', m).textContent = (PERFIS.find((x) => x[0] === p) || [])[2] || '';
          $('[data-q=funcao-rot]', m).textContent = p === 'construtora' ? 'Construtora' : p === 'condominio' ? 'Condomínio' : 'Função';
          emp.placeholder = p === 'construtora' ? 'Ex.: Construtora Alfa' : p === 'condominio' ? 'Ex.: Condomínio Residencial Beta' : 'Ex.: Assistente de engenharia';
          daObra(); sugerir();
        };
        ui.sugestoes(emp, $('[data-q=emp-sug]', m), (t) => {
          if (pf.value === 'condominio') {
            const cad = Sis.clientes && Sis.clientes.buscar ? Sis.clientes.buscar(t).map((c) => ({ titulo: c.nome, sub: c.endereco || 'cadastro de clientes' })) : [];
            return cad.concat(fis.map((o) => o.condominio).filter((n) => n && norm(n).includes(t) && !cad.some((c) => c.titulo === n)).map((n) => ({ titulo: n, sub: 'obra fiscalizada' })));
          }
          if (pf.value === 'construtora') return [...new Set(fis.map((o) => o.construtora).filter(Boolean))].filter((n) => norm(n).includes(t)).map((n) => ({ titulo: n, sub: 'construtora de obra fiscalizada' }));
          return [];
        }, (it) => { emp.value = it.titulo; });
        pf.addEventListener('change', () => {
          // trocou entre construtora e condomínio: a empresa que veio da obra é refeita
          if (ehFiscal(pf.value) && fis.some((o) => [o.condominio, o.construtora].includes(emp.value.trim()))) emp.value = '';
          verPerfil();
        });
        $$('[name=fis]', m).forEach((c) => c.addEventListener('change', daObra));
        if (sel) sel.addEventListener('change', sugerir);
        nome.addEventListener('input', sugerir);
        if (us) us.addEventListener('input', () => { usuarioMexido = !!us.value; us.value = us.value.toLowerCase().replace(/[^a-z0-9._-]/g, ''); });
        verPerfil();
        // aberto por outra tela, sem a lista ainda: busca para avisar quem já tem acesso e não repetir usuário
        if (novo && ACS.lista === null && navigator.onLine) window.RdoAcessos.carregar().then(() => { ACS.lista.forEach((x) => { if (x.perfil === 'cliente' && (x.clientes || []).length === 1) donos.set(x.clientes[0], x.usuario); }); sugerir(); }).catch(() => {});
      },
      botoes: [
        ...(novo ? [] : [{ rot: 'Excluir acesso', classe: 'danger', esq: true, acao: async (m) => {
          if (!(await ui.confirmar({ titulo: `Excluir o acesso ${a.usuario}?`, msg: `Quem usa este acesso deixa de entrar na hora.${a.perfil === 'engenharia' ? ' Os diários que a pessoa fez continuam na obra.' : ''} Para só bloquear por um tempo, use Desativar.`, ok: 'Excluir', perigo: true }))) return;
          try { await B.rpc('rdo_acesso_excluir', { p_id: a.id }); m.fechar(); ui.toast('Acesso excluído.'); recarregarAcessos(); }
          catch (e) { ui.toast(e.message, 'erro'); }
        } }]),
        { rot: 'Cancelar' },
        { rot: novo ? 'Criar acesso' : 'Salvar', classe: 'primary', acao: async (m) => {
          const campo = (n) => $(`[name=${n}]`, m.el), v = (n) => (campo(n) ? campo(n).value.trim() : ''), marc = (n) => $$(`[name=${n}]:checked`, m.el).map((x) => x.value);
          const perfil = v('perfil'), fiscal = ehFiscal(perfil), cliente = perfil === 'cliente';
          const dados = { id: a.id || null, nome: v('nome'), funcao: v('funcao'), registro: perfil === 'engenharia' ? v('registro') : '', perfil, obras: fiscal ? [] : marc(cliente ? 'obra-cli' : 'obra'), clientes: !cliente ? [] : varios ? marc('cli') : v('cliente') ? [v('cliente')] : [], fiscal: fiscal ? marc('fis') : [], ativo: a.ativo };
          if (fiscal && !dados.fiscal.length) { ui.toast('Marque a obra fiscalizada deste acesso.'); return; }
          if (novo) dados.usuario = v('usuario');
          if (cliente) {
            // acesso do cliente, não de uma pessoa: o nome é o do cliente (ou da obra)
            const nomes = (dados.clientes.length ? dados.clientes.map((id) => (clis.find((c) => c.id === id) || {}).nome) : dados.obras.map((id) => (todas.find((o) => o.id === id) || {}).nome)).filter(Boolean);
            if (!nomes.length) { ui.toast('Escolha o cliente deste acesso.'); return; }
            dados.nome = nomes.length > 2 ? `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}` : nomes.join(' e ');
            dados.funcao = '';
          }
          if (!dados.nome) { campo('nome').classList.add('erro'); return; }
          if (novo && !dados.usuario) { campo('usuario').classList.add('erro'); return; }
          if (!navigator.onLine) { ui.toast('Sem internet. Para criar ou mudar acessos é preciso estar conectado.'); return; }
          const bt = m.el.querySelector('.mf .primary'); if (bt) bt.disabled = true;
          let salvo;
          try { salvo = await B.rpc('rdo_acesso_salvar', { p: dados }); }
          catch (e) { if (bt) bt.disabled = false; ui.toast(e.message, 'erro'); return; }
          if (!novo) { m.fechar(); ui.toast('Acesso salvo.'); recarregarAcessos(); if (aoSalvar) aoSalvar(salvo); return; }
          const cod = gerarCodigo();
          try { await B.criarLogin(salvo.email, cod); }
          catch (e) {
            try { await B.rpc('rdo_acesso_excluir', { p_id: salvo.id }); } catch { /* fica sem login; dá para criar depois */ }
            if (bt) bt.disabled = false;
            ui.alerta({ titulo: 'O login não foi criado', msg: e.message });
            return;
          }
          m.fechar();
          recarregarAcessos();
          if (aoSalvar) aoSalvar(salvo);
          mostrarCodigo(Object.assign({}, salvo, { ativado: true }), cod, true);
        } },
      ],
    });
  }
  /** Mostra o código de acesso uma única vez, com a mensagem pronta para o WhatsApp. */
  function mostrarCodigo(a, cod, novo) {
    // "do Condomínio X", "da Associação Y": pelo fim da primeira palavra do nome
    const prep = (n) => (/(a|as|ção|ções|dade|ede)$/i.test(String(n || '').trim().split(/\s+/)[0] || '') ? 'da' : 'do');
    const obrasTxt = (a.fiscal || []).map(nomeObraFiscal).join(', ');
    const txt = ehFiscal(a.perfil)
      ? `Olá, ${String(a.nome).split(/\s+/)[0]}! ${novo ? 'Este é o seu acesso' : 'Este é o seu novo código de acesso'} às ocorrências da fiscalização da Souza Engenharia${obrasTxt ? ` na obra ${obrasTxt}` : ''}.\n\nPara entrar, é só acessar este link:\n${urlDe(a.perfil)}\nUsuário: ${a.usuario}\nCódigo de acesso: ${cod}\n\nLá você vê as ocorrências de cada unidade e registra observações com fotos${a.perfil === 'construtora' ? ', e marca como corrigida quando o reparo estiver feito, com a sua assinatura' : ''}.${novo ? '' : ' O código anterior deixou de funcionar.'} No primeiro acesso, troque o código por uma senha sua.`
      : a.perfil === 'cliente'
      ? `Olá! ${novo ? 'Este é o acesso' : 'Este é o novo código de acesso'} ${prep(a.nome)} ${a.nome} à Área do cliente da Souza Engenharia. Aqui você encontra toda a documentação dos serviços contratados.\n\nPara entrar no portal, é só acessar este link:\n${urlDe(a.perfil)}\nUsuário: ${a.usuario}\nCódigo de acesso: ${cod}\n\nEste acesso pode ser usado por qualquer pessoa da gestão.${novo ? '' : ' O código anterior deixou de funcionar.'} Fique à vontade para trocar o código por uma senha.`
      : `Olá, ${String(a.nome).split(/\s+/)[0]}! ${novo ? 'Seu acesso' : 'Seu novo código de acesso'} ao Diário de obra da Souza Engenharia:\n${urlDe(a.perfil)}\nUsuário: ${a.usuario}\nCódigo de acesso: ${cod}\nNo primeiro acesso, troque o código por uma senha sua em "Minha conta" e envie a imagem da sua assinatura.`;
    ui.abrirModal({
      titulo: novo ? 'Acesso criado' : 'Novo código gerado', sub: `Mande para ${a.perfil === 'cliente' ? 'a gestão do ' : ''}${esc(a.nome)}. ${novo ? '' : 'O código anterior já não funciona. '}Este código não aparece de novo: se perder, gere outro.`,
      corpo: `<div class="r-codbox"><div><span>Endereço</span><b>${esc(urlDe(a.perfil).replace(/^https?:\/\//, '').replace(/\/$/, ''))}</b></div><div><span>Usuário</span><b>${esc(a.usuario)}</b></div><div><span>Código de acesso</span><b class="r-cod-v" data-q="cod">${esc(cod)}</b></div></div>`,
      botoes: [{ rot: 'Fechar' }, { rot: 'Abrir no WhatsApp', acao: () => window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank', 'noopener') }, { rot: 'Copiar mensagem', classe: 'primary', acao: async () => {
        try { await navigator.clipboard.writeText(txt); ui.toast('Mensagem copiada. É só colar no WhatsApp.'); }
        catch { ui.alerta({ titulo: 'Mensagem', msg: txt }); }
      } }],
    });
  }
  const acessoPor = (id) => (ACS.lista || []).find((x) => x.id === id);
  /** Para a área do cliente abrir "Novo acesso" já com o cliente marcado. */
  /** Para o Início: diários esperando a sua aprovação e fotos deste aparelho que ainda não subiram. */
  Sis.rdoPendencias = () => {
    if (!B.pronto() || !B.conectado() || B.perfil() !== 'master') return null;
    const aprovar = diariosCom((d) => d.status === 'revisao')
      .map(({ o, d }) => ({ id: d.id, obraId: o.id, obra: o.nome, numero: d.numero, data: d.data, por: (d.elaborador && d.elaborador.nome) || '', em: (d.elaborador && d.elaborador.em) || '' }))
      .sort((a, b) => String(a.em || a.data).localeCompare(String(b.em || b.data)));
    const f = B.fotos.contagem();
    return { aprovar, fotos: f.enviar || 0, erro: f.erro ? String(f.erro) : '' };
  };
  window.RdoAcessos = {
    novo: (pre) => modalAcesso(null, pre),
    tela: telaAcessos,
    /** Lista atualizada (também deixa pronta para os botões de código e desativar). */
    carregar: async () => { if (ACS.lista === null) { ACS.lista = (await B.rpc('rdo_acessos_lista')) || []; } return ACS.lista; },
  };
  A['rdo-ac-novo'] = () => { if (!obras().length && !clientesArea().length && !obrasFiscal().length) { ui.toast('Cadastre uma obra ou um cliente na área do cliente antes de criar acessos.'); return; } modalAcesso(null); };
  A['rdo-ac-editar'] = (b) => { const a = acessoPor(b.dataset.id); if (a) modalAcesso(a); };
  A['rdo-ac-ativo'] = async (b) => {
    const a = acessoPor(b.dataset.id); if (!a) return;
    if (a.ativo && !(await ui.confirmar({ titulo: a.perfil === 'cliente' ? `Desativar o acesso ${a.usuario}?` : `Desativar o acesso de ${a.nome}?`, msg: a.perfil === 'cliente' ? 'Quem usa este acesso deixa de ver a área do cliente na hora, em todos os aparelhos. Dá para reativar depois.' : 'A pessoa deixa de ver as obras na hora, em todos os aparelhos. Dá para reativar depois.', ok: 'Desativar', perigo: true }))) return;
    try { await B.rpc('rdo_acesso_salvar', { p: Object.assign({}, a, { ativo: !a.ativo }) }); ui.toast(a.ativo ? 'Acesso desativado.' : 'Acesso reativado.'); ACS.lista = null; Sis.desenhar(true); }
    catch (e) { ui.toast(e.message, 'erro'); }
  };
  A['rdo-ac-codigo'] = async (b) => {
    const a = acessoPor(b.dataset.id); if (!a) return;
    if (a.ativado && !(await ui.confirmar({ titulo: a.perfil === 'cliente' ? `Gerar um código novo para ${a.usuario}?` : `Gerar um código novo para ${a.nome}?`, msg: a.perfil === 'cliente' ? 'A senha atual para de funcionar e todos os aparelhos que já entraram são desconectados em até 1 hora. Use quando mudar a gestão ou a senha se perder. Para cortar na hora, use Desativar.' : 'A senha atual para de funcionar e os aparelhos que já entraram são desconectados em até 1 hora. Use quando a pessoa esquecer a senha.', ok: 'Gerar código' }))) return;
    const cod = gerarCodigo();
    try {
      if (a.ativado) await B.rpc('rdo_acesso_senha', { p_id: a.id, p_senha: cod });
      else await B.criarLogin(a.email, cod);
    } catch (e) { ui.alerta({ titulo: 'Não foi possível gerar o código', msg: e.message }); return; }
    ACS.lista = null; Sis.desenhar(true);
    mostrarCodigo(a, cod, !a.ativado);
  };

  /* =========================================================
     Minha conta (engenharia): assinatura, senha e o aparelho
     ========================================================= */
  function telaConta(el) {
    const eu = B.eu() || {};
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/rdo" aria-label="Voltar">${icone('esq')}</a><div class="tit"><b>Minha conta</b><span>${esc(eu.nome || B.conta())}</span></div></div>
      ${syncHTML()}
      <div class="cfg">
        <div class="card"><div class="hd"><div><h3>Seus dados</h3><p>Saem em "Elaborado por" nos diários que você envia. Para mudar, fale com a Souza Engenharia.</p></div></div><div class="bd">
          <dl class="kv"><dt>Nome</dt><dd>${esc(eu.nome || '-')}</dd><dt>Função</dt><dd>${esc(eu.funcao || '-')}</dd>${eu.registro ? `<dt>Registro</dt><dd>${esc(eu.registro)}</dd>` : ''}<dt>Usuário</dt><dd>${esc(eu.usuario || '-')}</dd>
            <dt>Obras</dt><dd>${obras().map((o) => esc(o.nome)).join(', ') || 'Nenhuma liberada'}</dd></dl></div></div>
        ${ehEng() ? `<div class="card"><div class="hd"><div><h3>Sua assinatura</h3><p>Imagem que sai no diário quando você envia para aprovação. Assine num papel branco, tire uma foto bem de perto e envie.</p></div></div><div class="bd">
          <div class="r-logo r-assimg">${eu.assinatura ? `<img src="${esc(eu.assinatura)}" alt="Assinatura">` : '<span class="muted small">Sem assinatura</span>'}<label class="btn sm">${icone('enviar')}${eu.assinatura ? 'Trocar' : 'Enviar'} imagem<input type="file" accept="image/*" data-minha-ass hidden></label></div></div></div>` : ''}
        <div class="card"><div class="hd"><div><h3>Trocar a senha</h3><p>Troque o código que você recebeu por uma senha sua, com pelo menos 8 caracteres.</p></div></div>
          <form class="bd" id="rdo-senha" onsubmit="return false"><div class="grid2">
            <label class="f"><span>Senha nova</span><input class="inp" type="password" name="s1" autocomplete="new-password"></label>
            <label class="f"><span>Repita a senha nova</span><input class="inp" type="password" name="s2" autocomplete="new-password"></label></div>
            <div class="actions"><button class="btn primary" type="submit">Trocar a senha</button></div></form></div>
        ${ehEng() ? `<div class="card"><div class="hd"><div><h3>Fotos deste aparelho</h3><p>Cada foto sobe do aparelho onde foi tirada. Deixe o sistema aberto com internet até terminar.</p></div></div><div class="bd" id="rdo-fotos-st">${htmlFotosSt()}</div></div>` : ''}
        <div class="card"><div class="hd"><div><h3>Este aparelho</h3></div></div><div class="bd">
          <div class="actions"><button class="btn" data-a="rdo-sync">${icone('nuvem')}Sincronizar agora</button><button class="btn" data-a="rdo-sair">${icone('sair')}Sair deste aparelho</button></div></div></div>
      </div>`;
    pintarSync();
    $('#rdo-senha', el).addEventListener('submit', async (ev) => {
      const f = ev.target, s1 = $('[name=s1]', f).value, s2 = $('[name=s2]', f).value;
      if (s1 !== s2) { ui.toast('As duas senhas não são iguais.'); return; }
      const b = $('button[type=submit]', f); b.disabled = true;
      try { await B.trocarSenha(s1); f.reset(); ui.toast('Senha trocada. Use a nova senha da próxima vez que entrar.'); }
      catch (e) { ui.toast(e.message, 'erro'); }
      b.disabled = false;
    });
  }
  document.addEventListener('change', async (ev) => {
    const t = ev.target;
    if (!t.matches || !t.matches('[data-minha-ass]') || !t.files || !t.files[0]) return;
    const arq = t.files[0]; t.value = '';
    if (!navigator.onLine) { ui.toast('Para enviar a assinatura é preciso internet.'); return; }
    try {
      const eu = B.eu() || {};
      const red = await reduzir(arq, 900, 'image/png');
      const url = await B.enviarArquivo(`equipe/${eu.uid}/assinatura-${Date.now()}.png`, red.blob, 'image/png');
      await B.rpc('rdo_minha_assinatura', { p_url: url });
      await B.atualizarEu();
      ui.toast('Assinatura salva.');
      Sis.desenhar(true);
    } catch (e) { ui.toast('Não foi possível enviar a assinatura: ' + e.message, 'erro'); }
  });

  /* =========================================================
     Registro no sistema
     ========================================================= */
  function desenharTela(el, partes) {
    if (!B.conectado()) { if (window.RdoApp) window.RdoApp.entrada(); else telaConectar(el); return; }
    if (!B.perfil() || B.perfil() === 'cliente') { el.innerHTML = '<div class="card"><div class="empty"><b>Este acesso não abre o editor do Diário de obra</b>Entre pelo endereço do Diário para ver os diários aprovados.</div></div>'; return; }
    if (!partes[0]) telaLista(el);
    else if (partes[0] === 'acessos') { if (window.RdoApp) telaAcessos(el); else location.replace('#/acessos'); }
    else if (partes[0] === 'conta') telaConta(el);
    else if (partes[0] === 'config') { if (ehMaster()) telaConfig(el); else telaConta(el); }
    else if (partes[1] === 'd' && partes[2]) telaDiario(el, partes[0], partes[2]);
    else telaObra(el, partes[0], ABAS.some((a) => a[0] === partes[1]) ? partes[1] : 'diarios');
  }
  function render(el, partes) {
    if (est.sujo && !(partes[1] === 'd' && partes[2] === est.dId)) salvarAgora();
    if (B.pronto()) { desenharTela(el, partes); return; }
    el.innerHTML = '<div class="empty">Abrindo o Diário de obra…</div>';
    B.iniciar().then(() => { if (Sis.rota().mod === 'rdo') Sis.desenhar(true); })
      .catch((e) => { el.innerHTML = `<div class="card"><div class="empty"><b>Não foi possível abrir o Diário de obra</b>${esc(e.message)}</div></div>`; });
  }
  Sis.modulo({
    id: 'rdo', nome: 'Diário de obra', desc: 'RDO, fotos e portal do cliente', icone: 'rdo', sistema: true,
    render,
    buscar(t) {
      if (!B.conectado()) return [];
      return obras().filter((o) => Sis.util.casa(`${o.nome} ${o.contrato} ${o.contratante}`, t)).slice(0, 4)
        .map((o) => ({ tipo: 'Diário de obra', titulo: o.nome, sub: [o.contrato, o.contratante].filter(Boolean).join(' · '), rota: `#/rdo/${o.id}` }));
    },
  });
  setTimeout(() => { B.iniciar().catch(() => {}); }, 3000);
})();
