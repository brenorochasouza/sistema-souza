'use strict';
/* =========================================================
   Diário de obra: dados no aparelho, login e sincronização com
   o projeto Supabase do RDO (separado do projeto principal) e a
   fila de fotos: a cópia reduzida vai para o Storage do Supabase
   e a original vai para o Google Drive pela ponte do Apps Script.
   Tudo funciona sem internet e sobe quando a conexão volta.
   ========================================================= */
window.RDOB = (function () {
  const TAB = ['obras', 'diarios', 'aprovacoes', 'portal', 'ocorrencias'];
  // tabela nova: enquanto o SQL novo não roda no Supabase, o resto sincroniza normal
  const OPCIONAIS = ['ocorrencias'];
  const faltaNoBanco = (t, e) => OPCIONAIS.includes(t) && (e.status === 404 || /does not exist|Could not find|schema cache|Tabela inv/i.test((e && e.message) || ''));
  const BUCKET = 'rdo-fotos';
  const ID_CONFIG = 'config';

  /* ---------------- IndexedDB próprio ---------------- */
  let _db;
  function idb() {
    if (!_db) {
      _db = new Promise((res, rej) => {
        const r = indexedDB.open('souza-rdo', 1);
        r.onupgradeneeded = () => {
          const db = r.result;
          db.createObjectStore('kv');
          db.createObjectStore('reg', { keyPath: 'k' });
          db.createObjectStore('pend', { keyPath: 'k' });
          db.createObjectStore('fotos', { keyPath: 'id' });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return _db;
  }
  async function op(store, modo, fn) {
    const db = await idb();
    return new Promise((res, rej) => {
      const t = db.transaction(store, modo);
      let out;
      const r = fn(t.objectStore(store));
      if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  /** Registro e fila gravados juntos: outra janela nunca vê um sem o outro. */
  async function regEFila(modo, fn) {
    const db = await idb();
    return new Promise((res, rej) => {
      const t = db.transaction(['reg', 'pend'], modo);
      fn(t.objectStore('reg'), t.objectStore('pend'));
      t.oncomplete = () => res();
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error);
    });
  }
  const kv = {
    get: (k) => op('kv', 'readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => op('kv', 'readwrite', (s) => { s.put(v, k); }).catch(() => {}),
    del: (k) => op('kv', 'readwrite', (s) => { s.delete(k); }).catch(() => {}),
  };

  /* ---------------- registros ---------------- */
  const mapas = {};
  TAB.forEach((t) => { mapas[t] = new Map(); });
  const pend = new Map();
  const bases = new Map(); // "tabela|id" -> { em, dados, ex }: a versão do servidor em que a edição daqui se apoiou
  const ouvintes = new Set();
  let fila = Promise.resolve();
  /** Grava no aparelho na ordem em que as coisas aconteceram. */
  const naFila = (fn) => { const p = fila.then(fn); fila = p.catch(() => {}); return p; };
  /** O último conteúdo recebido ou enviado de cada registro, como ESTA janela viu. É nele que uma edição nova se apoia.
      O que está gravado no aparelho não serve: outra janela pode já ter posto ali uma versão que esta ainda não mostrou. */
  const vistas = new Map(); // "tabela|id" -> { em, j, ex }
  const anotarVista = (k, r) => vistas.set(k, { em: r.atualizado_em, j: JSON.stringify(r.dados || {}), ex: !!r.excluido });
  /** Guarda a versão em comum de cada edição nova. Se ela veio por cima de uma edição de outra janela que ainda não subiu, vale a base daquela,
      e `her` guarda o que foi herdado: no mesmo campo, o herdado perde para a nuvem, porque a outra janela pode já ter mudado de novo. */
  async function guardarBases(novos) {
    if (!novos.length) return;
    const naFilaDe = new Map();
    try { await regEFila('readonly', (s, f) => { novos.forEach(({ k }) => { const q = f.get(k); q.onsuccess = () => { if (q.result) naFilaDe.set(k, q.result); }; }); }); } catch (e) { /* sem a fila das outras janelas */ }
    novos.forEach(({ k, v }) => {
      if (!pend.has(k) || bases.has(k)) return;
      const p = naFilaDe.get(k);
      if (p && v && p.em === v.em) { if (p.base) bases.set(k, Object.assign({}, p.base, { her: JSON.parse(v.j) })); }
      else if (v) bases.set(k, { em: v.em, dados: JSON.parse(v.j), ex: v.ex });
    });
  }
  let versao = 0;
  const avisar = (origem) => { versao++; ouvintes.forEach((fn) => { try { fn(origem); } catch (e) { console.error(e); } }); };
  /** Tira da fila do aparelho só a edição que subiu: outra janela pode ter posto uma mais nova no lugar. */
  const tirarDaFila = (p, l) => l.forEach(({ k, em }) => { const q = p.get(k); q.onsuccess = () => { if (q.result && q.result.em === em && !pend.has(k)) p.delete(k); }; });
  /* O navegador pode recusar a gravação (disco cheio, modo privado). O que falhou fica só na memória desta janela até subir:
     o indicador avisa enquanto durar, cada sincronização tenta de novo, e a próxima abertura baixa tudo outra vez. */
  const naoGravados = new Set(); let erroLocal = null;
  function falhouGravar(ks, e) {
    ks.forEach((k) => naoGravados.add(k)); try { localStorage.setItem('souza.falhaLocalRdo', '1'); } catch { /* sem armazenamento */ }
    if (!erroLocal) Sis.ui.toast('Não foi possível gravar no aparelho: ' + e.message + '. Deixe esta janela aberta até sincronizar.', 'erro');
    erroLocal = e.message || String(e); avisarEstado();
  }
  /** Tenta de novo o que não coube. Não interrompe a sincronização: na nuvem o dado fica a salvo. */
  function regravar() {
    if (!naoGravados.size) return Promise.resolve();
    const ks = [...naoGravados];
    return naFila(() => regEFila('readwrite', (s, f) => ks.forEach((k) => {
      const i = k.indexOf('|'), t = k.slice(0, i), r = mapas[t] && mapas[t].get(k.slice(i + 1)); if (!r) return;
      s.put(Object.assign({ k, t }, r)); if (pend.has(k)) f.put({ k, em: pend.get(k), base: bases.get(k) || null });
    }))).then(() => { ks.forEach((k) => naoGravados.delete(k)); if (!naoGravados.size) { erroLocal = null; try { localStorage.removeItem('souza.falhaLocalRdo'); } catch { /* sem armazenamento */ } avisarEstado(); } }, (e) => falhouGravar(ks, e));
  }
  const cursores = {}; // até onde ESTA janela já baixou de cada tabela

  /* Janelas do mesmo aparelho (app instalado e abas): o que uma grava ou recebe chega na hora nas outras. */
  let carregado = false;
  const quem = () => (S.eu && S.eu.uid) || '';
  const canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('souza-rdo') : null;
  function repassar(t, rows, nuvem = false, ants = []) { if (canal && rows.length) { try { canal.postMessage({ t, rows, nuvem, ants, u: quem() }); } catch { /* sem canal */ } } }
  if (canal) {
    canal.onmessage = (ev) => {
      const { t, rows, nuvem, ants = [], u } = ev.data || {};
      if (!carregado || !mapas[t] || !Array.isArray(rows) || u !== quem()) return;
      let mudou = false;
      for (const [i, row] of rows.entries()) {
        const loc = mapas[t].get(row.id);
        // editado aqui e ainda não enviado: só entra o que foi feito por cima desta edição. O resto se junta pela nuvem, como se fosse outro aparelho
        if (pend.has(t + '|' + row.id) && (nuvem || !loc || ants[i] !== loc.atualizado_em)) continue;
        if (loc && Date.parse(loc.atualizado_em) >= Date.parse(row.atualizado_em)) continue;
        mapas[t].set(row.id, row); mudou = true;
        const k = t + '|' + row.id;
        anotarVista(k, row);
        if (pend.has(k)) pend.set(k, row.atualizado_em);
      }
      if (mudou) avisar('remoto');
    };
  }

  const store = {
    versao: () => versao,
    get(t, id) { const r = mapas[t].get(id); return r && !r.excluido ? r : null; },
    /** O registro como está no aparelho, inclusive excluído (null: ainda não chegou aqui). */
    bruto(t, id) { return mapas[t].get(id) || null; },
    lista(t, tipo) { const out = []; for (const r of mapas[t].values()) if (!r.excluido && (!tipo || r.tipo === tipo)) out.push(r); return out; },
    dados(t, tipo) { return store.lista(t, tipo).map((r) => Object.assign({ id: r.id }, r.dados)); },
    gravar(t, linhas, { silencioso = false } = {}) {
      if (!linhas.length) return;
      const agora = new Date().toISOString();
      const regs = [], novos = [], ants = [], feitos = [];
      for (const l of linhas) {
        ants.push((mapas[t].get(String(l.id)) || {}).atualizado_em || null);
        const row = { id: String(l.id), tipo: l.tipo, grupo: l.grupo ?? null, dados: l.dados || {}, atualizado_em: Sis.util.depoisDe(mapas[t].get(String(l.id)), l.atualizado_em || agora), excluido: !!l.excluido };
        const k = t + '|' + row.id;
        if (!pend.has(k)) { const v = vistas.get(k), a = mapas[t].get(row.id); bases.delete(k); novos.push({ k, v: v && a && v.em === a.atualizado_em ? v : null }); }
        mapas[t].set(row.id, row); feitos.push(row);
        pend.set(k, row.atualizado_em);
        regs.push(Object.assign({ k, t }, row));
      }
      fila = fila.then(() => guardarBases(novos)).then(() => regEFila('readwrite', (s, f) => { regs.forEach((r) => { s.put(r); f.put({ k: r.k, em: r.atualizado_em, base: bases.get(r.k) || null }); }); }))
        .catch((e) => falhouGravar(regs.map((r) => r.k), e))
        .then(() => repassar(t, feitos, false, ants));
      if (!silencioso) avisar('local'); else versao++;
      sync.agendar();
    },
    salvar(t, id, tipo, dados, grupo = null) { store.gravar(t, [{ id, tipo, grupo, dados }]); },
    excluir(t, id) { const r = mapas[t].get(id); if (r) store.gravar(t, [Object.assign({}, r, { excluido: true, atualizado_em: null })]); },
    /** Exclui e mostra um aviso com o botão Desfazer, que traz de volta exatamente o que saiu. */
    excluirComDesfazer(t, ids, msg, depois) {
      const antes = [].concat(ids).map((id) => mapas[t].get(id)).filter((r) => r && !r.excluido).map((r) => Object.assign({}, r));
      if (!antes.length) return;
      store.gravar(t, antes.map((r) => Object.assign({}, r, { excluido: true, atualizado_em: null })));
      Sis.ui.toast(msg, '', { rot: 'Desfazer', fn: () => {
        store.gravar(t, antes.map((r) => Object.assign({}, r, { excluido: false, atualizado_em: null })));
        if (depois) depois();
        Sis.desenhar(true); Sis.ui.toast('Pronto, voltou como estava.');
      } });
    },
    async carregar() {
      let incompleto = false; try { incompleto = !!localStorage.getItem('souza.falhaLocalRdo'); } catch { /* sem armazenamento */ }
      await Promise.all(TAB.map(async (t) => { cursores[t] = (!incompleto && (await kv.get('cursor:' + t))) || null; }));
      const [regs, pends] = await Promise.all([op('reg', 'readonly', (s) => s.getAll()), op('pend', 'readonly', (s) => s.getAll())]);
      TAB.forEach((t) => mapas[t].clear());
      (regs || []).forEach((r) => { if (mapas[r.t]) mapas[r.t].set(r.id, { id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: r.excluido }); });
      vistas.clear();
      (regs || []).forEach((r) => { if (mapas[r.t]) anotarVista(r.k, r); });
      pend.clear();
      bases.clear();
      (pends || []).forEach((p) => { pend.set(p.k, p.em); if (p.base) bases.set(p.k, p.base); });
      carregado = true; versao++;
    },
    /** Todos os registros, para o backup (a senha da ponte do Drive não vai junto). */
    tamanhos: () => TAB.map((t) => { let bytes = 0, n = 0; mapas[t].forEach((r) => { bytes += JSON.stringify(r.dados || {}).length + 160; if (!r.excluido) n++; }); return { t, n, bytes }; }),
    exportar() {
      const tabelas = {};
      TAB.forEach((t) => { tabelas[t] = Array.from(mapas[t].values()).filter((r) => !r.excluido).map((r) => (r.id === ID_CONFIG && r.dados.ponte ? Object.assign({}, r, { dados: Object.assign({}, r.dados, { ponte: Object.assign({}, r.dados.ponte, { senha: '' }) }) }) : r)); });
      return { app: 'sistema-souza-diario', versao: 1, geradoEm: new Date().toISOString(), tabelas };
    },
    /** O que um backup do Diário tem de diferente do aparelho (não grava nada). A configuração só entra se não houver
        nenhuma aqui, e o que é de obra apagada de vez não volta: o banco recusa. */
    comparar(obj) {
      if (!obj || obj.app !== 'sistema-souza-diario' || !obj.tabelas) throw new Error('Este arquivo não é um backup do Diário de obra.');
      const apagada = (id) => { const o = id && mapas.obras.get(id); return !!(o && o.dados && o.dados.apagada); };
      return Sis.util.compararBackup(obj, TAB, mapas, (t, r, atual) => (r.id === ID_CONFIG && atual) || (t === 'obras' && apagada(r.id)) || apagada(r.grupo));
    },
    /** Pega as edições de outras janelas que ainda não subiram (podem ter sido fechadas antes de enviar).
        Se esta janela já recebeu da nuvem uma versão mais nova do registro, junta as duas. */
    async adotarFila() {
      if (!carregado) return;
      const achados = [];
      try {
        await regEFila('readonly', (s, f) => {
          const q = f.getAll();
          q.onsuccess = () => (q.result || []).forEach((p) => { if (!pend.has(p.k)) { const g = s.get(p.k); g.onsuccess = () => { if (g.result && g.result.atualizado_em === p.em) achados.push([p, g.result]); }; } });
        });
      } catch (e) { return; }
      for (const [p, r] of achados) {
        const t = r.t, loc = mapas[t] && mapas[t].get(r.id);
        if (!mapas[t] || pend.has(p.k)) continue;
        const nova = !loc || loc.atualizado_em !== r.atualizado_em;
        if (nova) { mapas[t].set(r.id, { id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: !!r.excluido }); }
        pend.set(p.k, p.em); if (p.base) bases.set(p.k, Object.assign({}, p.base, { her: JSON.parse(JSON.stringify(r.dados || {})) })); else bases.delete(p.k);
        if (nova && loc && Date.parse(loc.atualizado_em) > Date.parse(r.atualizado_em)) { const ac = novoAc(); await receber(t, loc, ac); await guardarRecebidos(t, ac); }
        if (nova) avisar('remoto');
      }
    },
    async limpar() {
      TAB.forEach((t) => { mapas[t].clear(); cursores[t] = null; });
      pend.clear(); bases.clear(); vistas.clear();
      await op('reg', 'readwrite', (s) => { s.clear(); });
      await op('pend', 'readwrite', (s) => { s.clear(); });
      for (const t of TAB) await kv.del('cursor:' + t);
    },
    ouvir(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    /** Tira do aparelho tudo de uma obra apagada (diários, aprovações e, se pedir, a própria obra). */
    async purgarObra(obraId, { obra = false } = {}) {
      const ks = [];
      for (const t of ['diarios', 'aprovacoes']) {
        for (const r of [...mapas[t].values()]) if (r.grupo === obraId || (r.dados && r.dados.obraId === obraId)) { mapas[t].delete(r.id); ks.push(t + '|' + r.id); }
      }
      if (obra && mapas.obras.has(obraId)) { mapas.obras.delete(obraId); ks.push('obras|' + obraId); }
      ks.forEach((k) => pend.delete(k));
      if (ks.length) {
        await fila;
        await op('reg', 'readwrite', (s) => { ks.forEach((k) => s.delete(k)); });
        await op('pend', 'readwrite', (s) => { ks.forEach((k) => s.delete(k)); });
      }
      await fotos.purgarObra(obraId);
      return ks.length;
    },
  };

  /* ---------------- conexão com o projeto do RDO ---------------- */
  const S = { sb: null, sessao: null, eu: null, expirada: false, online: navigator.onLine, sincronizando: false, deNovo: false, ultima: null, erro: null, ausente: false, iniciado: null, falta: new Set() };
  /** Login de quem entra com usuário (sem e-mail): vira um e-mail interno que nunca recebe mensagens. */
  const emailUsuario = (u) => 'rdo.' + String(u || '').trim().toLowerCase() + '@souzaengenharia.com';
  /** Perfil de quem está logado: master (você), engenharia ou cliente. Sem a resposta do banco, só quem entrou com
      e-mail próprio é tratado como master: quem usa um acesso criado em Acessos fica sem perfil até o banco responder. */
  const contaCriada = () => /^rdo\..*@souzaengenharia\.com$/i.test((S.sessao && S.sessao.user && S.sessao.user.email) || '');
  const perfil = () => (S.eu && Object.prototype.hasOwnProperty.call(S.eu, 'perfil') ? S.eu.perfil : contaCriada() ? null : 'master');
  const chaveEu = (e) => (e ? [e.perfil, e.uid, (e.obras || []).slice().sort().join(','), (e.fiscal || []).slice().sort().join(',')].join('|') : '');
  class ErroSb extends Error { constructor(m, status) { super(m); this.status = status; } }
  const semConexao = (e) => e instanceof TypeError || (e && /Failed to fetch|NetworkError|Load failed/i.test(e.message || ''));
  const url = (p) => S.sb.url.replace(/\/+$/, '') + p;

  async function req(caminho, { method = 'GET', json, body, headers = {}, auth = true, tentativa = 0 } = {}) {
    const h = Object.assign({ apikey: S.sb.chave }, json !== undefined ? { 'Content-Type': 'application/json' } : {}, headers);
    if (auth) { await renovar(false); h.Authorization = 'Bearer ' + S.sessao.access_token; }
    const res = await fetch(url(caminho), { method, headers: h, body: json !== undefined ? Sis.util.jsonSeguro(json) : body });
    if (res.status === 401 && auth && tentativa === 0) { await renovar(true); return req(caminho, { method, json, body, headers, auth, tentativa: 1 }); }
    if (!res.ok) {
      let msg = res.statusText || 'Erro ' + res.status;
      try { const j = await res.json(); msg = j.msg || j.message || j.error_description || j.error || msg; } catch { /* sem corpo */ }
      throw new ErroSb(msg, res.status);
    }
    const txt = await res.text();
    try { return txt ? JSON.parse(txt) : null; } catch { return txt; }
  }
  const sessaoDe = (j, ant) => ({
    access_token: j.access_token, refresh_token: j.refresh_token,
    expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
    user: j.user ? { id: j.user.id, email: j.user.email } : (ant && ant.user) || null,
  });
  let _renovando = null;
  /** Uma janela de cada vez renova a sessão (app instalado e abas do navegador dividem o mesmo login). */
  const travar = (fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request('souza-rdo-sessao', fn) : fn());
  const valida = (s) => s && s.expires_at - 90 > Date.now() / 1000;
  /** Outra janela pode ter renovado: o token de renovação antigo não vale mais, então usa o guardado. */
  async function adotarGuardada() {
    const g = await kv.get('sessao');
    if (!g || !g.refresh_token || !S.sessao || g.refresh_token === S.sessao.refresh_token) return false;
    if (S.sessao.user && g.user && g.user.id !== S.sessao.user.id) return false;
    S.sessao = g; S.expirada = false;
    return true;
  }
  async function renovar(forcar) {
    if (!S.sessao) throw new ErroSb('Sessão encerrada.', 401);
    if (!forcar && valida(S.sessao)) return;
    if (_renovando) return _renovando;
    _renovando = (async () => {
      try {
        await travar(async () => {
          if ((await adotarGuardada()) && valida(S.sessao)) return;
          try {
            const j = await req('/auth/v1/token?grant_type=refresh_token', { method: 'POST', json: { refresh_token: S.sessao.refresh_token }, auth: false });
            S.sessao = sessaoDe(j, S.sessao); S.expirada = false;
            await kv.set('sessao', S.sessao);
          } catch (e) {
            if (!semConexao(e) && [400, 401, 403].includes(e.status)) {
              if ((await adotarGuardada()) && valida(S.sessao)) return;
              S.expirada = true;
            }
            throw e;
          }
        });
      } finally { _renovando = null; }
    })();
    return _renovando;
  }
  const projetoFixo = () => { const c = window.SOUZA_CONFIG || {}; return c.rdoUrl && c.rdoChave ? { url: c.rdoUrl.replace(/\/+$/, ''), chave: c.rdoChave } : null; };

  /** Entra no projeto do RDO. "email" pode ser o e-mail (master) ou o usuário criado em Acessos. */
  async function conectar({ url: u, chave, email, usuario, senha }) {
    const fixo = projetoFixo();
    const sb = fixo || { url: String(u || '').trim().replace(/\/+$/, ''), chave: String(chave || '').trim() };
    if (!/^https?:\/\//.test(sb.url) || !sb.chave) throw new Error('Informe o endereço do projeto do RDO e a chave pública.');
    const login = String(email || usuario || '').trim();
    if (!login || !senha) throw new Error(login ? 'Informe a senha.' : 'Informe o usuário.');
    const porUsuario = !login.includes('@');
    const id = porUsuario ? emailUsuario(login) : login;
    const antes = S.sb;
    S.sb = sb;
    let j;
    const tentar = (pw) => req('/auth/v1/token?grant_type=password', { method: 'POST', json: { email: id, password: pw }, auth: false });
    try {
      try { j = await tentar(senha); }
      catch (e) {
        // código de acesso digitado sem o hífen ou em minúsculas
        const cod = String(senha).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
        const fmt = cod.slice(0, 4) + '-' + cod.slice(4);
        if (/invalid login credentials/i.test(e.message) && cod.length === 8 && fmt !== senha) j = await tentar(fmt);
        else throw e;
      }
    } catch (e) {
      S.sb = antes;
      if (semConexao(e)) throw new Error('Sem conexão com a internet. A primeira entrada precisa de internet.');
      if (/invalid login credentials/i.test(e.message)) throw new Error(porUsuario ? 'Usuário ou senha incorretos.' : 'E-mail ou senha incorretos neste projeto.');
      if (/email not confirmed/i.test(e.message)) throw new Error('Este acesso ainda não foi confirmado. Peça um código novo para a Souza Engenharia.');
      throw e;
    }
    const sessao = sessaoDe(j);
    const sessaoAntes = S.sessao;
    S.sessao = sessao; S.expirada = false;
    let eu;
    try { eu = await buscarEu(); }
    catch (e) { S.sessao = sessaoAntes; S.sb = antes; throw e; }
    if (!eu.perfil) {
      try { await req('/auth/v1/logout', { method: 'POST' }); } catch { /* ignora */ }
      S.sessao = sessaoAntes; S.sb = antes;
      throw new Error(eu.motivo === 'desativado' ? 'Este acesso foi desativado. Fale com a Souza Engenharia.' : 'Este usuário não tem acesso ao Diário de obra.');
    }
    const anterior = await kv.get('usuario');
    if (anterior && sessao.user && anterior !== sessao.user.id) await store.limpar();
    if (!fixo) await kv.set('supabase', sb);
    await kv.set('sessao', sessao);
    if (sessao.user) await kv.set('usuario', sessao.user.id);
    S.eu = eu; await kv.set('eu', eu);
    await store.carregar();
    avisar('remoto');
    sync.agora();
    return eu;
  }
  async function desconectar() {
    try { if (navigator.onLine && S.sessao) await req('/auth/v1/logout', { method: 'POST' }); } catch { /* ignora */ }
    S.sessao = null; S.eu = null;
    await kv.del('sessao'); await kv.del('usuario'); await kv.del('eu');
    await store.limpar();
    avisar('remoto');
  }
  /** Pergunta ao banco quem está logado. Resposta vazia ou função fora do ar não muda o perfil de ninguém: é erro, e vale o último conhecido. */
  async function buscarEu() {
    const eu = await req('/rest/v1/rpc/rdo_eu', { method: 'POST', json: {} });
    if (!eu || !Object.prototype.hasOwnProperty.call(eu, 'perfil')) throw new ErroSb('O banco do Diário não informou o seu perfil. Tente de novo.', 502);
    return eu;
  }
  /** Atualiza o perfil. Se mudaram as obras liberadas (ou o acesso caiu), refaz os dados do aparelho. */
  async function atualizarEu() {
    const eu = await buscarEu();
    const antes = S.eu;
    S.eu = eu; await kv.set('eu', eu);
    if (eu.perfil === 'master' || !antes) return false;
    if (chaveEu(antes) === chaveEu(eu)) { if (JSON.stringify(antes) !== JSON.stringify(eu)) avisar('acesso'); return false; }
    await store.limpar();
    avisar('acesso');
    return true;
  }
  /** Cria o login de um acesso novo (o banco só aceita se o acesso foi criado antes pelo master). */
  async function criarLogin(email, senha) {
    let j;
    try { j = await req('/auth/v1/signup', { method: 'POST', json: { email, password: senha }, auth: false }); }
    catch (e) {
      const m = e.message || '';
      if (semConexao(e)) throw new Error('Sem internet. Para criar um acesso é preciso estar conectado.');
      if (/signups? not allowed|signup_disabled|disabled/i.test(m)) throw new Error('O cadastro de novos usuários está desligado no Supabase do Diário. Ligue "Allow new users to sign up" em Authentication > Sign In / Providers. O banco só aceita quem você criar aqui.');
      if (/confirmation email|sending.*email/i.test(m)) throw new Error('O Supabase do Diário está pedindo confirmação por e-mail. Desligue "Confirm email" em Authentication > Sign In / Providers > Email e tente de novo.');
      if (/already registered|already exists/i.test(m)) throw new Error('Este usuário já tem login. Use "Novo código" no acesso.');
      if (/database error/i.test(m)) throw new Error('O Supabase recusou o cadastro. Rode de novo o arquivo rdo_estrutura.sql no SQL Editor do projeto do Diário.');
      throw e;
    }
    if (j && !j.access_token && !(j.user && j.user.email_confirmed_at) && !j.email_confirmed_at && j.confirmation_sent_at) {
      throw new Error('O Supabase do Diário está pedindo confirmação por e-mail. Desligue "Confirm email" em Authentication > Sign In / Providers > Email e use "Novo código" no acesso.');
    }
    return j;
  }
  /** Troca a senha de quem está logado. */
  /** Deixa a senha deste projeto igual à do login do sistema (o Supabase confere o mínimo dele). */
  async function igualarSenha(nova) {
    try { await req('/auth/v1/user', { method: 'PUT', json: { password: nova } }); return true; }
    catch (e) { if (/different from the old/i.test(e.message || '')) return true; throw e; }
  }
  async function trocarSenha(nova) {
    if (String(nova || '').length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres.');
    try { await req('/auth/v1/user', { method: 'PUT', json: { password: nova } }); }
    catch (e) {
      if (semConexao(e)) throw new Error('Sem internet. Para trocar a senha é preciso estar conectado.');
      if (/different from the old/i.test(e.message)) throw new Error('A senha nova precisa ser diferente da atual.');
      if (/weak|at least|characters/i.test(e.message)) throw new Error('Senha fraca. Use pelo menos 8 caracteres, misturando letras e números.');
      throw e;
    }
  }

  /* ---------------- sincronização ---------------- */
  let _timer = null;
  const sync = {
    agendar(ms = 1200) { clearTimeout(_timer); _timer = setTimeout(sync.agora, ms); avisarEstado(); },
    async agora() {
      if (!S.sessao || !S.sb) return;
      if (S.sincronizando) { S.deNovo = true; return; }
      if (!navigator.onLine) { S.online = false; avisarEstado(); return; }
      // sessão expirada: só tenta de novo se outra janela já entrou de novo
      if (S.expirada && !(await adotarGuardada())) { avisarEstado(); return; }
      S.sincronizando = true; avisarEstado();
      try {
        await fila;
        await regravar();
        // primeiro recebe (e junta o que mudou nos dois lados), depois envia. Um problema num lado não impede o outro
        const mudouEu = await atualizarEu();
        if (!perfil()) { S.erro = null; S.online = true; return; }
        // cliente, construtora e condomínio leem só pelas funções do banco: nada das tabelas internas para baixar ou enviar
        if (perfil() !== 'master' && perfil() !== 'engenharia') { S.erro = null; S.online = true; S.ultima = new Date(); if (mudouEu) avisar('remoto'); return; }
        let recusa = null, mudou = mudouEu;
        try { mudou = (await baixar()) || mudouEu; } catch (e) { if (semConexao(e) || S.expirada || e.status === 404 || !pend.size) throw e; recusa = e.message || String(e); }
        try { const l = await enviar(); if (l.length) recusa = `O banco recusou ${l.length === 1 ? 'um registro' : l.length + ' registros'}. O resto sincronizou. Motivo: ${String(l[0].motivo || '').split('\n')[0]}`; }
        catch (e) { if (semConexao(e) || S.expirada || e.status === 404) { if (mudou) avisar('remoto'); throw e; } recusa = e.message || String(e); }
        S.ultima = new Date(); S.erro = recusa; S.online = true; S.ausente = false;
        if (mudou) avisar('remoto');
      } catch (e) {
        if (semConexao(e)) { S.online = false; S.erro = null; }
        else if (e.status === 404 || /does not exist|Could not find|schema cache|Tabela inv/i.test(e.message || '')) { S.ausente = true; S.erro = null; }
        else S.erro = e.message || String(e);
      } finally {
        S.sincronizando = false;
        avisarEstado();
        if (S.deNovo) { S.deNovo = false; sync.agendar(300); }
      }
      fotos.processar();
    },
  };
  const conflitos = new Map(); // quantas vezes seguidas a versão do banco mudou antes de a edição chegar
  /** Envia a fila. Devolve os registros que o banco recusou (continuam no aparelho e na fila). */
  async function enviar() {
    const recusados = [];
    for (const t of TAB) {
      // edição feita durante o recebimento: espera a versão em que ela se apoia
      for (let f = null; f !== fila;) { f = fila; await f; }
      const ids = [...pend.keys()].filter((k) => k.startsWith(t + '|')).map((k) => k.slice(t.length + 1));
      // só o master grava obras e configuração; o resto nem sai do aparelho
      if (perfil() !== 'master' && t !== 'diarios') {
        if (ids.length) { ids.forEach((id) => pend.delete(t + '|' + id)); await op('pend', 'readwrite', (s) => { ids.forEach((id) => s.delete(t + '|' + id)); }); }
        continue;
      }
      const daFila = ids.map((id) => mapas[t].get(id)).filter(Boolean).map((r) => ({ id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: !!r.excluido }));
      for (const lote of Sis.util.emLotes(daFila, 100)) {
        let r;
        try {
          // master: cada edição confere a versão do banco. Equipe (e muitas de uma vez): pela função do banco, que confere as permissões
          const c = perfil() === 'master' && lote.length <= 20 ? await Sis.util.enviarConferindo(lote, (x) => ((conflitos.get(t + '|' + x.id) || 0) < 5 ? bases.get(t + '|' + x.id) : null), (q, corpo) => req(`/rest/v1/${t}?${q}`, { method: 'PATCH', json: corpo, headers: { Prefer: 'return=representation' } })) : { foi: [], resto: lote, mudou: [] };
          r = c.resto.length ? await Sis.util.enviarLote(c.resto, (l) => req('/rest/v1/rpc/sincronizar_lote', { method: 'POST', json: { p_tabela: t, p_lote: l } })) : { foi: [], recusados: [], pulados: [] };
          r.foi = c.foi.concat(r.foi); r.foi.forEach((x) => conflitos.delete(t + '|' + x.id));
          c.mudou.forEach((x) => { const k = t + '|' + x.id; conflitos.set(k, (conflitos.get(k) || 0) + 1); S.deNovo = true; });
          // o banco não gravou: a edição segue na fila. Recebe de novo, junta e tenta outra vez; se não resolver, avisa
          r.pulados.forEach((x) => { const k = t + '|' + x.id, n = (conflitos.get(k) || 0) + 1; conflitos.set(k, n); if (n < 5) S.deNovo = true; else r.recusados.push({ x, motivo: Sis.util.MOTIVO_PULADO }); });
          S.falta.delete(t);
        } catch (e) { if (faltaNoBanco(t, e)) { S.falta.add(t); break; } throw e; }
        r.recusados.forEach((y) => recusados.push(y));
        const ok = [], seguem = [];
        for (const x of r.foi) {
          const k = t + '|' + x.id;
          if (pend.get(k) === x.atualizado_em) { pend.delete(k); bases.delete(k); anotarVista(k, x); ok.push({ k, em: x.atualizado_em }); }
          // mudou de novo durante o envio: a edição nova se apoia na versão que acabou de subir
          else if (pend.has(k)) { const bs = { em: x.atualizado_em, dados: JSON.parse(JSON.stringify(x.dados)), ex: x.excluido }; bases.set(k, bs); seguem.push({ k, base: bs }); }
        }
        await naFila(() => op('pend', 'readwrite', (s) => { tirarDaFila(s, ok); seguem.forEach((p) => { if (pend.has(p.k)) s.put(Object.assign({}, p, { em: pend.get(p.k) })); }); }));
      }
    }
    return recusados;
  }
  const novoAc = () => ({ salvar: [], limpos: [], juntos: [], apagadas: [], mudou: false });
  /** Recebe um registro da nuvem na memória, juntando com a edição daqui se houver. O que falta gravar no aparelho fica em `ac`. */
  async function receber(t, rem, ac) {
    const k = t + '|' + rem.id;
    const loc = mapas[t].get(rem.id);
    const tRem = Date.parse(rem.atualizado_em);
    if (loc && Date.parse(loc.atualizado_em) === tRem && !!loc.excluido === !!rem.excluido && Sis.util.igual(loc.dados, rem.dados || {})) {
      if (pend.has(k)) { ac.limpos.push({ k, em: pend.get(k) }); pend.delete(k); bases.delete(k); conflitos.delete(k); }
      anotarVista(k, loc);
      return;
    }
    if (loc && pend.has(k)) {
      if (!bases.has(k)) await fila; // editado agora mesmo: espera a versão em comum
      const bs = bases.get(k);
      if (bs && Date.parse(bs.em) === tRem) return; // lá não mudou nada: a edição daqui sobe em seguida
      const fechado = t === 'diarios' && perfil() !== 'master' && (rem.dados || {}).status === 'aprovado'; // aprovado não aceita mais edição da equipe: vale o que está lá
      if (bs && !bs.ex && !loc.excluido && !rem.excluido && !fechado) {
        // o mesmo registro mudou aqui e em outro aparelho: junta as duas mudanças
        const la = bs.her ? Sis.util.mesclar(bs.dados, rem.dados || {}, bs.her) : rem.dados || {};
        const dados = Sis.util.mesclar(bs.her || bs.dados, loc.dados, la);
        if (!Sis.util.igual(dados, rem.dados || {})) {
          const em = new Date(Math.max(Date.now(), tRem + 1, Date.parse(loc.atualizado_em) + 1)).toISOString(), base = { em: new Date(tRem).toISOString(), dados: JSON.parse(JSON.stringify(rem.dados || {})), ex: false };
          if (bs.her) base.her = JSON.parse(JSON.stringify(la));
          const junto = { id: rem.id, tipo: loc.tipo, grupo: loc.grupo, dados, atualizado_em: em, excluido: false };
          mapas[t].set(junto.id, junto); const antes = pend.get(k); pend.set(k, em); bases.set(k, base);
          ac.salvar.push(Object.assign({ k, t }, junto)); ac.juntos.push({ k, antes, base }); ac.mudou = true;
          return;
        }
      } else if (Date.parse(loc.atualizado_em) > tRem && !fechado) {
        const base = { em: new Date(tRem).toISOString(), dados: JSON.parse(JSON.stringify(rem.dados || {})), ex: !!rem.excluido };
        bases.set(k, base); ac.juntos.push({ k, antes: pend.get(k), base });
        return;
      }
    }
    const row = { id: rem.id, tipo: rem.tipo, grupo: rem.grupo, dados: rem.dados || {}, atualizado_em: new Date(tRem).toISOString(), excluido: !!rem.excluido };
    if (t === 'obras' && row.excluido && row.dados.apagada) ac.apagadas.push(row.id);
    mapas[t].set(row.id, row); anotarVista(k, row);
    ac.salvar.push(Object.assign({ k, t }, row));
    if (pend.has(k)) { ac.limpos.push({ k, em: pend.get(k) }); pend.delete(k); bases.delete(k); conflitos.delete(k); }
    ac.mudou = true;
  }
  /** Grava no aparelho o que foi recebido e avisa as outras janelas. Edição de outra janela que está na fila não é coberta: ela mesma junta. */
  async function guardarRecebidos(t, ac) {
    if (!ac.salvar.length && !ac.limpos.length && !ac.juntos.length) return;
    const limpo = new Map(ac.limpos.map((x) => [x.k, x.em])), junto = new Map(ac.juntos.map((x) => [x.k, x]));
    await naFila(() => regEFila('readwrite', (s, f) => {
      const salvar = new Map(ac.salvar.map((r) => [r.k, r]));
      new Set([...salvar.keys(), ...junto.keys()]).forEach((k) => {
        const q = f.get(k);
        q.onsuccess = () => {
          const x = q.result, r = salvar.get(k), j = junto.get(k);
          if (x && x.em !== (j ? j.antes : limpo.get(k)) && x.em !== pend.get(k)) return;
          const m = r && mapas[t].get(r.id);
          if (m && m.atualizado_em === r.atualizado_em) s.put(r);
          if (j && pend.has(k)) f.put({ k, em: pend.get(k), base: j.base });
        };
      });
      tirarDaFila(f, ac.limpos);
    })).catch((e) => falhouGravar([...new Set([...ac.salvar, ...ac.limpos, ...ac.juntos].map((x) => x.k))], e));
    repassar(t, ac.salvar.map((r) => mapas[t].get(r.id)).filter(Boolean), true);
  }
  async function baixar() {
    let mudou = false;
    const apagadas = [];
    for (const t of TAB) {
      const cursor = t in cursores ? cursores[t] : (await kv.get('cursor:' + t)) || null;
      const desde = cursor ? new Date(Date.parse(cursor) - 120000).toISOString() : '1970-01-01T00:00:00Z';
      let maior = cursor, onde = `servidor_em=gt.${encodeURIComponent(desde)}`;
      for (let pag = 0; pag < 100; pag++) {
        let lista;
        try { lista = await req(`/rest/v1/${t}?select=id,tipo,grupo,dados,atualizado_em,excluido,servidor_em&${onde}&order=servidor_em.asc,id.asc&limit=1000`); S.falta.delete(t); }
        catch (e) { if (faltaNoBanco(t, e)) { S.falta.add(t); break; } throw e; }
        // o que outra janela editou e ainda não subiu entra na conta antes de aceitar a versão da nuvem
        await store.adotarFila();
        const ac = novoAc();
        for (const rem of lista) {
          if (!maior || Date.parse(rem.servidor_em) > Date.parse(maior)) maior = rem.servidor_em;
          await receber(t, rem, ac);
        }
        await guardarRecebidos(t, ac);
        if (ac.mudou) mudou = true; apagadas.push(...ac.apagadas);
        if (lista.length < 1000) break;
        onde = Sis.util.depoisDaLinha(lista[lista.length - 1]);
      }
      if (maior && maior !== cursor) {
        cursores[t] = maior;
        const g = await kv.get('cursor:' + t);
        if (!g || Date.parse(g) < Date.parse(maior)) await kv.set('cursor:' + t, maior);
      }
    }
    // obra apagada em outro aparelho: some daqui também
    for (const id of apagadas) { if (await store.purgarObra(id)) mudou = true; }
    return mudou;
  }
  window.addEventListener('online', () => { S.online = true; sync.agora(); });
  window.addEventListener('offline', () => { S.online = false; avisarEstado(); });
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState !== 'visible' || !S.iniciado) return; await store.adotarFila(); sync.agora(); });
  setInterval(() => { if (document.visibilityState === 'visible' && S.iniciado) sync.agora(); }, 60000);

  const estadoOuvintes = new Set();
  function avisarEstado() { estadoOuvintes.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); }
  function estado() {
    const n = pend.size, f = fotos.contagem();
    const parts = [];
    if (f.enviar) parts.push(`${f.enviar} ${f.enviar === 1 ? 'foto enviando' : 'fotos enviando'}`);
    if (f.ponte) parts.push(`${f.ponte} ${f.ponte === 1 ? 'foto aguardando' : 'fotos aguardando'} a ponte do Drive`);
    const extra = parts.length ? ' · ' + parts.join(' · ') : '';
    if (S.expirada) return { cls: 'erro', txt: 'Sessão do diário expirada, entre de novo', acao: 'relogin' };
    if (erroLocal) return { cls: 'erro', txt: 'Este aparelho não está gravando. Não feche esta janela sem sincronizar', title: `O navegador recusou a gravação: ${erroLocal}. Libere espaço no aparelho e toque para tentar de novo.`, acao: 'sync' };
    if (!S.online || !navigator.onLine) return { cls: 'offline', txt: (n ? `Sem internet, ${n} ${n === 1 ? 'alteração' : 'alterações'} no aparelho` : 'Sem internet, dados salvos no aparelho') + extra };
    if (S.ausente) return { cls: 'erro', txt: 'Falta rodar o SQL do RDO no Supabase', title: 'Rode o arquivo rdo_estrutura.sql no SQL Editor do projeto do RDO.' };
    if (S.sincronizando) return { cls: 'pendente', txt: 'Sincronizando…' + extra };
    if (S.erro) return { cls: 'erro', txt: 'Erro ao sincronizar' + extra, title: S.erro, acao: 'sync' };
    if (f.erro) return { cls: 'erro', txt: 'Erro ao enviar fotos' + extra, title: f.erro, acao: 'sync' };
    if (n) return { cls: 'pendente', txt: `${n} ${n === 1 ? 'alteração aguardando' : 'alterações aguardando'} envio` + extra, acao: 'sync' };
    const h = S.ultima ? S.ultima.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
    return { cls: f.enviar || f.ponte ? 'pendente' : 'ok', txt: (h ? `Sincronizado às ${h}` : 'Sincronizado') + extra, acao: 'sync' };
  }

  /* ---------------- configuração do RDO (registro "config") ---------------- */
  const CONFIG_PADRAO = {
    empresa: { nome: 'Souza Engenharia', telefone: '(71) 99723-7168', email: 'obras@souzaengenharia.com', site: 'www.souzaengenharia.com' },
    responsavel: { nome: 'Eng. Breno Rocha Souza', email: 'obras@souzaengenharia.com', cargo: 'Engenheiro Responsável', registro: 'CREA-BA 052098151-0' },
    assinatura: '',
    ponte: { url: '', senha: '' },
  };
  function config() {
    const r = perfil() === 'master' ? store.get('obras', ID_CONFIG) : null;
    const c = (r && r.dados) || (perfil() !== 'master' && S.eu && S.eu.config) || {};
    return {
      empresa: Object.assign({}, CONFIG_PADRAO.empresa, c.empresa || {}),
      responsavel: Object.assign({}, CONFIG_PADRAO.responsavel, c.responsavel || {}),
      assinatura: c.assinatura || '',
      rubrica: c.rubrica || '',
      ponte: Object.assign({}, CONFIG_PADRAO.ponte, c.ponte || {}),
    };
  }
  function salvarConfig(c) { if (perfil() === 'master') store.salvar('obras', ID_CONFIG, 'config', c); }

  /* ---------------- arquivos no Storage ---------------- */
  const urlPublica = (path) => (S.sb ? url(`/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`) : '');
  async function enviarArquivo(path, blob, tipo) {
    await req(`/storage/v1/object/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`, { method: 'POST', body: blob, headers: { 'Content-Type': tipo || blob.type || 'application/octet-stream', 'x-upsert': 'true', 'cache-control': '31536000' } });
    return urlPublica(path);
  }
  async function apagarArquivos(paths) {
    if (!paths.length) return;
    await req(`/storage/v1/object/${BUCKET}`, { method: 'DELETE', json: { prefixes: paths } });
  }
  /** Lista os arquivos de uma pasta do Storage, com as subpastas: [{ path, size }]. */
  async function listarArquivos(pasta) {
    const out = [];
    const ler = async (pfx, nivel) => {
      for (let ini = 0; ini < 100000; ini += 1000) {
        const itens = (await req(`/storage/v1/object/list/${BUCKET}`, { method: 'POST', json: { prefix: pfx, limit: 1000, offset: ini, sortBy: { column: 'name', order: 'asc' } } })) || [];
        for (const it of itens) {
          if (!it.name || it.name === '.emptyFolderPlaceholder') continue;
          if (it.id === null || it.id === undefined) { if (nivel < 4) await ler(`${pfx}/${it.name}`, nivel + 1); }
          else out.push({ path: `${pfx}/${it.name}`, size: Number((it.metadata && it.metadata.size) || 0) });
        }
        if (itens.length < 1000) break;
      }
    };
    await ler(String(pasta).replace(/\/+$/, ''), 0);
    return out;
  }
  const rpc = (fn, body = {}) => req('/rest/v1/rpc/' + fn, { method: 'POST', json: body });

  /* ---------------- ponte do Google Drive ---------------- */
  async function ponte(payload, cfg = config()) {
    if (!cfg.ponte.url) throw new Error('A ponte do Google Drive ainda não foi configurada.');
    let txt;
    try { txt = await comPrazo((payload.base64 || '').length, async (signal) => { const x = await fetch(cfg.ponte.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ senha: cfg.ponte.senha }, payload)), signal }); return x.text(); }); }
    catch (e) { throw new Error(e.parou || 'Não foi possível falar com a ponte do Drive. Confira o endereço e a internet.'); }
    let j;
    try { j = JSON.parse(txt); } catch { throw new Error('A ponte do Drive não respondeu como esperado. Confira se ela foi implantada como "App da Web" com acesso "Qualquer pessoa".'); }
    if (!j.ok) throw new Error(j.erro || 'A ponte do Drive recusou o envio.');
    return j;
  }
  /* O celular congela a página quando a pessoa sai do app, e o envio que estava no meio pode nunca mais responder.
     Todo envio ao Drive tem prazo, e o que ficou parado enquanto o app esteve fechado recomeça na volta. */
  const envios = new Set(); let saiuEm = 0;
  async function comPrazo(tamanho, fn) {
    const c = typeof AbortController === 'function' ? new AbortController() : null;
    const env = { parar() { env.parou = 'O envio parou no meio e vai recomeçar. Deixe o app aberto até terminar.'; if (c) c.abort(); } };
    const t = setTimeout(env.parar, 90000 + tamanho / 25); // no mínimo 25 KB por segundo
    envios.add(env);
    try { return await fn(c ? c.signal : undefined); }
    catch (e) { if (env.parou) throw Object.assign(new Error(env.parou), { parou: env.parou }); throw e; }
    finally { clearTimeout(t); envios.delete(env); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { saiuEm = Date.now(); return; }
    manterAcesa();
    if (!saiuEm || Date.now() - saiuEm < 20000) return;
    const parados = [...envios]; // 8 s para a resposta que já estava a caminho
    if (parados.length) setTimeout(() => parados.forEach((x) => { if (envios.has(x)) x.parar(); }), 8000);
  });
  /** Tela acesa enquanto uma original sobe: se ela apaga, o celular interrompe o envio. */
  let trava = null;
  async function manterAcesa() {
    if (!F.rodando.drive || trava || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
    try {
      const x = await navigator.wakeLock.request('screen');
      if (!F.rodando.drive) { x.release().catch(() => {}); return; }
      trava = x; x.addEventListener('release', () => { if (trava === x) trava = null; });
    } catch { /* bateria fraca ou navegador sem o recurso */ }
  }
  const soltarTela = () => { if (trava) { trava.release().catch(() => {}); trava = null; } };
  /** Equipe: a original vai pela função ponte-drive, que confere o login e guarda a senha da ponte.
      Vale quando o banco responde url 'funcao' (acesso_externo_rdo_senha.sql); até lá, o envio é o de sempre. */
  const pelaFuncao = (cfg) => cfg.ponte.url === 'funcao';
  async function ponteEquipe(dados, corpo) {
    await renovar(false);
    let j;
    try { j = await comPrazo((corpo || '').length, async (signal) => { const x = await fetch(url('/functions/v1/ponte-drive'), { method: 'POST', headers: { apikey: S.sb.chave, Authorization: 'Bearer ' + S.sessao.access_token, 'Content-Type': 'text/plain', 'x-dados': encodeURIComponent(JSON.stringify(dados)) }, body: corpo || '', signal }); return JSON.parse(await x.text() || 'null'); }); }
    catch (e) { if (e instanceof SyntaxError) j = null; else throw new Error(e.parou || 'Não foi possível falar com a ponte do Drive. Confira a internet.'); }
    if (!j || !j.ok) throw new Error((j && j.erro) || 'A ponte do Drive não respondeu como esperado.');
    return j;
  }
  /** Chama uma função do banco do Diário com o login aberto. Devolve a resposta; recusa vira erro com a mensagem dela. */
  async function funcao(nome, dados) {
    if (!S.sb || !S.sessao) throw new Error('Entre de novo no sistema para continuar.');
    await renovar(false);
    let res;
    try { res = await fetch(url('/functions/v1/' + nome), { method: 'POST', headers: { apikey: S.sb.chave, Authorization: 'Bearer ' + S.sessao.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(dados) }); }
    catch (e) { throw new Error('Não foi possível falar com o servidor. Confira a internet.'); }
    const j = await res.json().catch(() => null);
    if (!j || !j.ok) throw new Error((j && j.erro) || 'O servidor não respondeu como esperado. Tente de novo em instantes.');
    return j;
  }
  const blobBase64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });

  /* ---------------- fila de fotos ---------------- */
  const locais = new Map(); // id da foto -> URL local da cópia reduzida
  const F = { recs: new Map(), rodando: { print: false, drive: false }, erros: { print: null, drive: null }, get erro() { return this.erros.print || this.erros.drive; } };
  /* As fotos ficam no aparelho como bytes. Guardadas como arquivo, o iPhone às vezes não consegue mais abri-las depois que o app fecha. */
  const bytes = (b) => new Promise((ok, erro) => { const l = new FileReader(); l.onload = () => ok(l.result); l.onerror = () => erro(l.error); l.readAsArrayBuffer(b); });
  const comoBlob = (x, tipo) => (x instanceof ArrayBuffer ? new Blob([x], { type: tipo || 'image/jpeg' }) : x);
  const pasta = (s) => String(s || '').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim();
  const p3 = (n) => String(n || 0).padStart(3, '0');
  const fotos = {
    async carregar() {
      const recs = (await op('fotos', 'readonly', (s) => s.getAll())) || [];
      F.recs.clear();
      recs.forEach((r) => { F.recs.set(r.id, { id: r.id, obraId: r.obraId, diarioId: r.diarioId, path: r.path, printOk: r.printOk, driveOk: r.driveOk, apagar: r.apagar, pasta: r.pasta }); if (r.print && !locais.has(r.id)) locais.set(r.id, URL.createObjectURL(comoBlob(r.print))); });
    },
    contagem() {
      let enviar = 0, ponteN = 0, ilegiveis = 0;
      const temPonte = !!config().ponte.url;
      F.recs.forEach((r) => { if (r.apagar) return; if (r.ilegivel && r.printOk) ilegiveis++; else if (!r.printOk || (temPonte && !r.driveOk)) enviar++; else if (!r.driveOk) ponteN++; });
      return { enviar, ponte: ponteN, ilegiveis, erro: F.erro };
    },
    /** Guarda a foto no aparelho e coloca na fila de envio. */
    async adicionar({ id, obraId, diarioId, path, print, original, tipo }) {
      let pb, ob;
      try { [pb, ob] = await Promise.all([bytes(print), bytes(original)]); if (!ob.byteLength) throw new Error('vazia'); }
      catch (e) { throw new Error('o celular não conseguiu ler esta foto. Escolha de novo; se ela estiver na nuvem, abra na galeria antes.'); }
      const rec = { id, obraId, diarioId, path, print: pb, original: ob, tipo: tipo || original.type || 'image/jpeg', printOk: false, driveOk: false, criadoEm: Date.now() };
      // pede ao navegador para não descartar a fila quando faltar espaço
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch { /* navegador antigo */ }
      try { await op('fotos', 'readwrite', (s) => { s.put(rec); }); }
      catch (e) { throw (/quota/i.test(`${e && e.name} ${e && e.message}`) ? new Error('O aparelho está sem espaço. Conecte-se à internet para as fotos da fila subirem, libere espaço e adicione esta foto de novo.') : e || new Error('O aparelho não conseguiu guardar a foto.')); }
      F.recs.set(id, { id, obraId, diarioId, path, printOk: false, driveOk: false });
      locais.set(id, URL.createObjectURL(print));
      avisarEstado();
      setTimeout(() => fotos.processar(), 300);
    },
    src(f) { return locais.get(f.id) || (f.path ? urlPublica(f.path) : ''); },
    pendente(f) { const r = F.recs.get(f.id); return r ? { print: !r.printOk, drive: !r.driveOk, ilegivel: !!r.ilegivel } : null; },
    /** Fotos desta obra ainda na fila deste aparelho (sem contar as marcadas para apagar). */
    daObra(obraId) { return [...F.recs.values()].filter((r) => r.obraId === obraId && !r.apagar); },
    async purgarObra(obraId) {
      const ids = [...F.recs.values()].filter((r) => r.obraId === obraId).map((r) => r.id);
      if (!ids.length) return;
      ids.forEach((id) => { F.recs.delete(id); const u = locais.get(id); if (u) { URL.revokeObjectURL(u); locais.delete(id); } });
      await op('fotos', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
      avisarEstado();
    },
    naFila(id) { return F.recs.has(id); },
    ultimaVez() { return F.ultimaVez || null; },
    /** A cópia reduzida está no Supabase? */
    async existe(path) { try { const r = await fetch(urlPublica(path), { method: 'HEAD', cache: 'no-store' }); return r.ok; } catch { return null; } },
    /** Tira a foto do diário: apaga a cópia do Storage e manda a original para a lixeira do Drive. */
    async apagar(f) {
      const r = F.recs.get(f.id);
      if (r && !r.printOk && !r.driveOk) {
        await op('fotos', 'readwrite', (s) => { s.delete(f.id); });
        F.recs.delete(f.id);
      } else {
        const rec = { id: f.id, path: f.path, driveId: f.drive && f.drive.id, apagar: true, printOk: true, driveOk: true };
        await op('fotos', 'readwrite', (s) => { s.put(rec); });
        F.recs.set(f.id, rec);
      }
      if (locais.has(f.id)) { URL.revokeObjectURL(locais.get(f.id)); locais.delete(f.id); }
      avisarEstado();
      setTimeout(() => fotos.processar(), 300);
    },
    /** Diário excluído: a pasta dele no Drive vai para a lixeira (fica lá 30 dias). Entra na fila, então vale também sem internet. */
    async apagarPasta(endereco) {
      const id = idPasta(endereco); if (!id) return;
      const rec = { id: 'pasta-' + id, driveId: id, pasta: true, apagar: true, printOk: true, driveOk: true };
      await op('fotos', 'readwrite', (s) => { s.put(rec); });
      F.recs.set(rec.id, rec);
      setTimeout(() => fotos.processar(), 300);
    },
    /** Envia a fila: primeiro a cópia reduzida (Supabase) de todas as fotos, depois as originais (Drive).
        As duas etapas andam separadas: uma original demorada não segura a cópia de uma foto nova. */
    async processar() { await rodarFase('print'); await rodarFase('drive'); },
    /** Confere no Supabase se a cópia de cada foto das obras existe. Devolve as que faltam. */
    async conferir(progresso) {
      const lista = [];
      store.lista('diarios').forEach((r) => (r.dados.fotos || []).forEach((f) => { if (f.path) lista.push({ f, diarioId: r.id, obraId: r.grupo, d: r.dados }); }));
      const faltam = [];
      let feitas = 0, i = 0;
      const vai = async () => {
        while (i < lista.length) {
          const x = lista[i++];
          let ok = false;
          try { const res = await fetch(urlPublica(x.f.path), { method: 'HEAD', cache: 'no-store' }); ok = res.ok; } catch { ok = false; }
          if (!ok) faltam.push(Object.assign(x, { naFila: F.recs.has(x.f.id) }));
          feitas++; if (progresso) progresso(feitas, lista.length);
        }
      };
      await Promise.all([vai(), vai(), vai(), vai(), vai(), vai()]);
      return { total: lista.length, faltam };
    },
  };
  const idPasta = (u) => (String(u || '').match(/\/folders\/([\w-]{10,})/) || [])[1] || '';
  /** Algum diário que não foi excluído ainda usa esta pasta? */
  const pastaEmUso = (id) => [...mapas.diarios.values()].some((r) => !r.excluido && idPasta(r.dados && r.dados.drivePasta) === id);
  /** Nome da pasta do dia. Se já houve um diário com a mesma data e o mesmo número, excluído antes de este nascer,
      a pasta ganha um número: assim as fotos novas nunca caem na pasta que foi para a lixeira. */
  function nomeDia(r) {
    const d = r.dados, criado = Date.parse(d.criadoEm || '') || 0;
    const antes = criado ? [...mapas.diarios.values()].filter((x) => x.excluido && x.id !== r.id && x.grupo === r.grupo && x.dados && x.dados.data === d.data && Number(x.dados.numero) === Number(d.numero) && x.dados.drivePasta && Date.parse(x.atualizado_em) <= criado).length : 0;
    return `${d.data} - RDO nº ${p3(d.numero)}${antes ? ` (${antes + 1})` : ''}`;
  }
  /** Uma etapa da fila. Uma foto com problema não segura as outras; o último erro fica no aviso. */
  async function rodarFase(fase) {
    if (F.rodando[fase] || !S.sessao || !S.sb || !navigator.onLine) return;
    const cfg = config();
    if (fase === 'drive' && !cfg.ponte.url) { F.erros.drive = null; return; }
    const falta = (m) => (fase === 'print' ? m.apagar || !m.printOk : !m.apagar && !m.driveOk);
    if (![...F.recs.values()].some(falta)) { if (F.erros[fase]) { F.erros[fase] = null; avisarEstado(); } return; }
    F.rodando[fase] = true;
    if (fase === 'drive') manterAcesa();
    avisarEstado();
    const inicio = new Set(F.recs.keys());
    let erro = null, semRede = false, falhas = 0;
    try {
      for (const meta of [...F.recs.values()].filter(falta)) {
        if (!F.recs.has(meta.id)) continue;
        try { await passoFoto(meta, fase, cfg); }
        catch (e) {
          if (semConexao(e)) { semRede = true; break; }
          if (e.ilegivel) continue; // tem aviso próprio
          erro = (fase === 'drive' ? 'Drive: ' : '') + (e.message || String(e));
          // a ponte com problema costuma falhar em todas: depois de 3 erros seguidos, espera a próxima rodada
          if (++falhas >= 3) break;
          continue;
        }
        falhas = 0;
      }
      F.erros[fase] = erro;
    } finally {
      F.rodando[fase] = false;
      F.ultimaVez = Date.now();
      if (fase === 'drive') soltarTela();
      avisarEstado();
      // fotos que entraram na fila durante o envio (importação, várias fotos de uma vez)
      if (!erro && !semRede && navigator.onLine && [...F.recs.keys()].some((k) => !inicio.has(k))) setTimeout(() => fotos.processar(), 500);
    }
  }
  /** Um passo da fila para uma foto: 'print' (exclusão e cópia reduzida) ou 'drive' (original). */
  async function passoFoto(meta, fase, cfg) {
    const tirar = async (id) => { await op('fotos', 'readwrite', (s) => { s.delete(id); }); F.recs.delete(id); };
    const apagarNoDrive = (id) => (pelaFuncao(cfg) ? ponteEquipe({ acao: 'apagar', id }) : ponte({ acao: 'apagar', ids: [id] }, cfg)).catch(() => { /* fica no Drive */ });
    const rec = await op('fotos', 'readonly', (s) => s.get(meta.id));
    if (!rec) { F.recs.delete(meta.id); return; }
    if (rec.apagar) {
      if (fase !== 'print') return;
      if (rec.pasta) {
        if (!cfg.ponte.url) return; // espera a ponte
        if (!pastaEmUso(rec.driveId)) await (pelaFuncao(cfg) ? apagarNoDrive(rec.driveId) : ponte({ acao: 'apagar', ids: [rec.driveId] }, cfg));
        await tirar(rec.id);
        return;
      }
      try { if (rec.path) await apagarArquivos([rec.path]); } catch (e) { if (e.status !== 404 && e.status !== 400) throw e; }
      if (rec.driveId && cfg.ponte.url) await apagarNoDrive(rec.driveId);
      await tirar(rec.id);
      return;
    }
    const dRec = store.get('diarios', rec.diarioId);
    if (!dRec) { await tirar(rec.id); return; }
    let resp = null;
    if (fase === 'print' && !rec.printOk) await enviarArquivo(rec.path, comoBlob(rec.print), 'image/jpeg');
    if (fase === 'drive' && !rec.driveOk) {
      const d = dRec.dados, oRec = store.get('obras', rec.obraId);
      const obra = (oRec && oRec.dados) || {};
      const lista = window.RDO.servicos(obra);
      const f = (d.fotos || []).find((x) => x.id === rec.id);
      if (!f) { await tirar(rec.id); return; }
      const sv = lista.find((x) => x.id === f.servicoId);
      const seq = (d.fotos || []).indexOf(f) + 1;
      const ext = /png/i.test(rec.tipo) ? 'png' : /heic|heif/i.test(rec.tipo) ? 'heic' : 'jpg';
      const nome = pasta(`RDO ${p3(d.numero)} - ${sv ? `${sv.num ? sv.num + ' ' : ''}${sv.desc}` : String(f.legenda || '').trim().slice(0, 60) || 'Geral da obra'} - ${String(seq).padStart(2, '0')} (${rec.id.slice(0, 6)})`) + '.' + ext;
      let base64 = '';
      try { base64 = await blobBase64(comoBlob(rec.original, rec.tipo)); } catch { /* o aparelho não abre mais o arquivo */ }
      const m = F.recs.get(rec.id);
      if (m) m.ilegivel = !base64;
      if (!base64) { avisarEstado(); throw Object.assign(new Error('A original não pôde ser lida neste aparelho.'), { ilegivel: true }); }
      resp = pelaFuncao(cfg) ? await ponteEquipe({ acao: 'foto', diario: rec.diarioId, foto: rec.id, nome, tipo: rec.tipo }, base64) : await ponte({
        acao: 'foto',
        obra: pasta(`${obra.contrato ? obra.contrato + ' - ' : ''}${obra.nome || 'Obra'}`),
        dia: pasta(nomeDia(dRec)),
        nome,
        tipo: rec.tipo,
        base64,
      }, cfg);
    }
    // relê e grava de uma vez: a outra etapa pode ter avançado, ou a foto pode ter sido excluída durante o envio
    let at = null;
    await op('fotos', 'readwrite', (s) => {
      const q = s.get(rec.id);
      q.onsuccess = () => {
        at = q.result || null;
        if (!at || at.apagar) return;
        if (fase === 'print') at.printOk = true;
        if (resp) { at.driveOk = true; at.original = null; } // já está no Drive: libera o espaço do aparelho
        if (at.printOk && at.driveOk) s.delete(at.id); else s.put(at);
      };
    });
    if (!at || at.apagar) {
      if (resp && resp.id) await apagarNoDrive(resp.id);
      else if (fase === 'print') await apagarArquivos([rec.path]).catch(() => {});
      return;
    }
    if (resp) marcarDrive(rec.diarioId, rec.obraId, rec.id, resp);
    if (at.printOk && at.driveOk) F.recs.delete(at.id);
    else { const m = F.recs.get(at.id); if (m) Object.assign(m, { printOk: at.printOk, driveOk: at.driveOk }); }
    avisarEstado();
  }
  /** Grava no diário o endereço da original no Drive (sem mexer no resto do diário). */
  function marcarDrive(diarioId, obraId, fotoId, resp) {
    const r = store.get('diarios', diarioId);
    if (r) {
      const d = Object.assign({}, r.dados);
      d.fotos = (d.fotos || []).map((f) => (f.id === fotoId ? Object.assign({}, f, { drive: { id: resp.id, url: resp.url } }) : f));
      if (resp.pasta) d.drivePasta = resp.pasta;
      store.gravar('diarios', [{ id: r.id, tipo: r.tipo, grupo: r.grupo, dados: d }]);
    }
    const o = perfil() === 'master' ? store.get('obras', obraId) : null;
    if (o && resp.pastaObra && o.dados.drivePasta !== resp.pastaObra) store.gravar('obras', [{ id: o.id, tipo: o.tipo, grupo: o.grupo, dados: Object.assign({}, o.dados, { drivePasta: resp.pastaObra }) }]);
  }

  /* ---------------- início ---------------- */
  function iniciar() {
    if (S.iniciado) return S.iniciado;
    S.iniciado = (async () => {
      S.sb = projetoFixo() || (await kv.get('supabase')) || null;
      S.sessao = (await kv.get('sessao')) || null;
      S.eu = S.sessao ? (await kv.get('eu')) || null : null;
      await store.carregar();
      await fotos.carregar();
      S.pronto = true;
      if (S.sessao) setTimeout(sync.agora, 200);
    })();
    return S.iniciado;
  }

  return {
    TAB, store, sync, estado, iniciar, conectar, desconectar, config, salvarConfig, fotos, ponte, enviarArquivo, apagarArquivos, listarArquivos, urlPublica, rpc,
    funcao, nomePasta: (s) => pasta(s), blobBase64: (b) => blobBase64(b), p3: (n) => p3(n),
    perfil, eu: () => S.eu, atualizarEu, criarLogin, trocarSenha, igualarSenha, emailUsuario,
    conectado: () => !!(S.sb && S.sessao),
    pronto: () => !!S.pronto,
    projeto: () => S.sb,
    projetoFixo,
    conta: () => (S.sessao && S.sessao.user ? S.sessao.user.email : ''),
    ultima: () => S.ultima,
    ouvirEstado: (fn) => { estadoOuvintes.add(fn); return () => estadoOuvintes.delete(fn); },
    pendentes: () => pend.size,
    /** Este registro ainda não subiu para o servidor. */
    pendente: (t, id) => pend.has(t + '|' + id),
    /** A tabela ainda não existe no Supabase (falta rodar o SQL novo). */
    falta: (t) => S.falta.has(t),
    ocupado: () => S.sincronizando,
  };
})();
