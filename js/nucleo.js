'use strict';
/* =========================================================
   Sistema Souza Engenharia · núcleo
   Utilidades, armazenamento no aparelho, sincronização com o
   Supabase, login, navegação, componentes de tela e o
   cadastro único de clientes usado por todos os módulos.
   ========================================================= */
window.Sis = (function () {
  const VERSAO = '1.4.76';
  const TABELAS = ['clientes', 'comercial', 'agenda', 'obras', 'orcamentos'];

  /* ---------------- utilidades ---------------- */
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim();
  /** Todas as palavras de `t` (já normalizado) aparecem no texto, em qualquer ordem. */
  let _casaT = '', _casaP = [];
  const casa = (texto, t) => { if (t !== _casaT) { _casaT = t; _casaP = t.split(' ').filter(Boolean); } const n = norm(texto); return _casaP.every((p) => n.includes(p)); };
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  /** Divide um valor em n parcelas iguais, em centavos inteiros; a última leva a diferença. Usada em Clientes e nas propostas, para as duas darem o mesmo. */
  const emParcelas = (total, n) => { const c = Math.round((Number(total) || 0) * 100), b = Math.floor(c / n); return Array.from({ length: n }, (_, i) => (i === n - 1 ? c - b * (n - 1) : b) / 100); };
  /** Porcentagem de um valor, arredondada no centavo (meio centavo sobe). */
  const parteDe = (v, pct) => Math.round(Number((Math.round((Number(v) || 0) * 100) * (Number(pct) || 0) / 100).toFixed(6))) / 100;
  const _brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  const brl = (n) => _brl.format(r2(n)).replace(/ /g, ' ');
  const brl0 = (n) => 'R$ ' + Math.round(Number(n) || 0).toLocaleString('pt-BR');
  function uid() {
    if (window.crypto && crypto.randomUUID) { try { return crypto.randomUUID(); } catch { /* sem suporte */ } }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
  }
  /** JSON sem o que o banco recusa: caractere nulo (vem ao colar de PDF ou Excel) e emoji cortado ao meio. */
  const limparTexto = (s) => s.replace(/\u0000/g, '').replace(/[\uD800-\uDFFF]/gu, '');
  const jsonSeguro = (x) => { const j = JSON.stringify(x); return /\\u(?:0000|d[89a-f])/i.test(j) ? JSON.stringify(x, (k, v) => (typeof v === 'string' ? limparTexto(v) : v)) : j; };
  /** Divide a fila em lotes pequenos: até 200 registros ou cerca de 700 KB. */
  function emLotes(fila, maxN = 200, maxB = 700000) {
    const out = []; let l = [], n = 0;
    fila.forEach((x) => { const t = JSON.stringify(x.dados || {}).length + 200; if (l.length && (l.length >= maxN || n + t > maxB)) { out.push(l); l = []; n = 0; } l.push(x); n += t; });
    if (l.length) out.push(l);
    return out;
  }
  /** Envia um lote. O banco responde quantas linhas gravou: se foi menos, ou se ele recusar o lote, divide até achar quais,
      para um registro com problema não segurar os outros nem sair da fila sem ter subido.
      recusados: deram erro. pulados: o banco não gravou (tem versão mais nova, ou não aceita mais mudança no registro). */
  async function enviarLote(lote, mandar) {
    const soUm = (e) => e.status === 413 || /timeout/i.test(e.message || '') || (e.status >= 400 && e.status < 500 && ![401, 403, 404, 408, 429].includes(e.status));
    try {
      const n = await mandar(lote);
      if (typeof n !== 'number' || n >= lote.length) return { foi: lote, recusados: [], pulados: [] };
      if (!n) return { foi: [], recusados: [], pulados: lote };
    } catch (e) {
      if (!soUm(e)) throw e;
      if (lote.length === 1) return { foi: [], recusados: [{ x: lote[0], motivo: e.message }], pulados: [] };
    }
    const r = { foi: [], recusados: [], pulados: [] }, meio = Math.ceil(lote.length / 2);
    for (const l of [lote.slice(0, meio), lote.slice(meio)]) { const u = await enviarLote(l, mandar); Object.keys(r).forEach((c) => r[c].push(...u[c])); }
    return r;
  }
  /** Próxima página do recebimento: continua depois da última linha, mesmo que outras tenham o mesmo instante. */
  function depoisDaLinha(u) {
    const q = (v) => '"' + String(v).replace(/(["\\])/g, '\\$1') + '"';
    return 'or=' + encodeURIComponent(`(servidor_em.gt.${q(u.servidor_em)},and(servidor_em.eq.${q(u.servidor_em)},id.gt.${q(u.id)}))`);
  }
  const MOTIVO_PULADO = 'o banco não aceitou a alteração (o registro foi fechado, apagado ou mudou em outro lugar). Ela continua guardada neste aparelho.';
  /** Mesmo conteúdo, sem ligar para a ordem dos campos (o banco devolve em outra ordem). */
  function igual(a, b) {
    if (a === b) return true;
    if (a == null || b == null) return (a ?? null) === (b ?? null);
    if (typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
    if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => igual(x, b[i]));
    for (const k in a) if (!igual(a[k], b[k])) return false;
    for (const k in b) if (!(k in a) && b[k] != null) return false;
    return true;
  }
  const ehObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
  const comId = (l) => Array.isArray(l) && l.every((x) => ehObj(x) && x.id != null) && new Set(l.map((x) => String(x.id))).size === l.length;
  /** Lista sem identificador em que nada entrou, saiu nem trocou de lugar: dá para comparar linha com linha (parcelas antigas). */
  const mesmasLinhas = (base, l) => Array.isArray(base) && Array.isArray(l) && l.length === base.length && base.every(ehObj) && l.every((x, i) => ehObj(x) && (igual(x, base[i]) || !base.some((y, j) => j !== i && igual(x, y))));
  /** Junta o que mudou aqui com o que mudou em outro aparelho, a partir da última versão em comum.
      Campos diferentes: ficam as duas mudanças. O mesmo campo: vale o daqui. Listas são juntadas pelo id ou, sem id, linha com linha quando têm as mesmas linhas. */
  function mesclar(base, aqui, la) {
    if (igual(aqui, base) || igual(aqui, la)) return la;
    if (igual(la, base)) return aqui;
    if (ehObj(aqui) && ehObj(la)) {
      const bs = ehObj(base) ? base : {}, out = {};
      new Set([...Object.keys(la), ...Object.keys(aqui)]).forEach((k) => { const v = mesclar(bs[k], aqui[k], la[k]); if (v !== undefined) out[k] = v; });
      return out;
    }
    if (comId(aqui) && comId(la)) {
      const mapa = (l) => new Map(l.map((x) => [String(x.id), x])), bl = comId(base) ? base : [], B = mapa(bl), A = mapa(aqui), L = mapa(la);
      const decide = (id) => {
        const a = A.get(id), l = L.get(id), x = B.get(id);
        if (a && l) return mesclar(x, a, l);
        const ficou = a || l; // tirado de um lado: sai, a não ser que o outro lado tenha mexido nele (ou acabado de criar)
        return x && igual(ficou, x) ? undefined : ficou;
      };
      const ordem = (l) => l.map((x) => String(x.id)).filter((i) => A.has(i) && L.has(i) && B.has(i)).join();
      const principal = ordem(aqui) !== ordem(bl) ? aqui : la, outra = principal === aqui ? la : aqui;
      const out = principal.map((x) => [String(x.id), decide(String(x.id))]);
      outra.forEach((x, i) => {
        const id = String(x.id); if (out.some((o) => o[0] === id)) return;
        const p = i ? out.findIndex((o) => o[0] === String(outra[i - 1].id)) : -1;
        out.splice(p + 1, 0, [id, decide(id)]);
      });
      return out.map((o) => o[1]).filter((v) => v !== undefined);
    }
    if (mesmasLinhas(base, aqui) && mesmasLinhas(base, la)) return aqui.map((x, i) => mesclar(base[i], x, la[i]));
    return aqui;
  }
  /** Compara um backup com o que está no aparelho. Não grava nada.
      novos: não existem aqui ou são mais novos no arquivo. excluidos: estão no arquivo e foram excluídos depois.
      alterados: existem nos dois, com conteúdo diferente, e o daqui é mais novo. `pular` tira o que nunca deve voltar. */
  function compararBackup(obj, tabelas, mapas, pular = () => false) {
    const out = { novos: [], excluidos: [], alterados: [] };
    for (const t of tabelas) for (const r of (Array.isArray(obj.tabelas[t]) ? obj.tabelas[t] : [])) {
      if (!r || !r.id || r.excluido) continue;
      const atual = mapas[t].get(String(r.id)) || null;
      if (pular(t, r, atual)) continue;
      const x = { t, r, atual };
      if (!atual || Date.parse(r.atualizado_em) > Date.parse(atual.atualizado_em)) out.novos.push(x);
      else if (atual.excluido) out.excluidos.push(x);
      else if (!igual(r.dados || {}, atual.dados)) out.alterados.push(x);
    }
    return out;
  }
  /** Data de uma edição nova: sempre depois da versão que ela substitui, mesmo que o relógio do outro aparelho esteja adiantado (o banco recusa versão mais velha).
      O sorteio evita que duas janelas deem a mesma data a edições diferentes. */
  const depoisDe = (ant, em) => { const x = ant && ant.atualizado_em ? Date.parse(ant.atualizado_em) : 0; return x && Date.parse(em) <= x ? new Date(x + 1 + Math.floor(Math.random() * 90)).toISOString() : em; };
  /** Envia as edições uma a uma, cada uma só se o banco ainda estiver na versão em que ela se apoiou.
      Se outro aparelho gravou no meio tempo, a edição fica na fila, o sistema recebe a versão nova, junta e tenta de novo.
      `pedir` faz o PATCH e devolve as linhas alteradas. Sem versão de apoio (registro novo), vai pelo lote. */
  async function enviarConferindo(lote, baseDe, pedir) {
    const foi = [], resto = [], mudou = [];
    for (const x of lote) {
      const bs = baseDe(x); if (!bs) { resto.push(x); continue; }
      const t = Date.parse(bs.em), iso = (n) => encodeURIComponent(new Date(n).toISOString());
      let r;
      try { r = await pedir(`id=eq.${encodeURIComponent(x.id)}&atualizado_em=gte.${iso(t)}&atualizado_em=lt.${iso(t + 1)}&select=id`, { tipo: x.tipo, grupo: x.grupo, dados: x.dados, atualizado_em: x.atualizado_em, excluido: x.excluido }); }
      catch (e) { if (!(e.status >= 400 && e.status < 500) || [401, 408, 429].includes(e.status)) throw e; resto.push(x); continue; } // recusou: o lote decide
      if (Array.isArray(r) && r.length) foi.push(x); else mudou.push(x);
    }
    return { foi, resto, mudou };
  }
  const idCurto = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const p2 = (n) => String(n).padStart(2, '0');
  const isoData = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
  const hojeISO = () => isoData(new Date());
  const deISO = (s) => { const [a, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(a, m - 1, d); };
  const somaDias = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
  const segundaDe = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); const w = x.getDay(); x.setDate(x.getDate() - (w === 0 ? 6 : w - 1)); return x; };
  const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const MESES_LONGOS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const DIAS_LONGOS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const dataBR = (iso) => { if (!iso) return ''; const [a, m, d] = String(iso).slice(0, 10).split('-'); return d && m && a ? `${d}/${m}/${a}` : ''; };
  const dataCurta = (iso) => { if (!iso) return ''; const [, m, d] = String(iso).slice(0, 10).split('-'); return `${d}/${m}`; };
  const dataLonga = (d) => `${DIAS_LONGOS[d.getDay()]}, ${d.getDate()} de ${MESES_LONGOS[d.getMonth()]}`;
  const diasDesde = (iso) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  const minutos = (t) => { const [h, m] = String(t || '00:00').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
  const hhmm = (m) => `${p2(Math.floor(m / 60))}:${p2(m % 60)}`;
  const duracaoTexto = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? p2(m % 60) : ''}`);
  /** Compara nomes em português (bem mais rápido que localeCompare em listas grandes). */
  const _colador = new Intl.Collator('pt-BR');
  const cmpNome = (a, b) => _colador.compare(String(a || ''), String(b || ''));
  /** Endereço do WhatsApp com a mensagem pronta. O número só entra quando é celular (DDD + 9 dígitos); senão, você escolhe o contato. */
  function zap(fone, texto = '') {
    let d = String(fone || '').replace(/\D/g, '');
    if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
    return `https://wa.me/${d.length === 11 && d[2] === '9' ? '55' + d : ''}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`;
  }
  const kvLocal = {
    get(k, padrao = null) { try { const v = localStorage.getItem('souza.' + k); return v === null ? padrao : JSON.parse(v); } catch { return padrao; } },
    set(k, v) { try { localStorage.setItem('souza.' + k, JSON.stringify(v)); } catch { /* sem armazenamento */ } },
  };

  /* ---------------- ícones (traço) ---------------- */
  const ICONES = {
    inicio: '<path d="M5 12H3l9-9 9 9h-2"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/><path d="M9 21v-6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v6"/>',
    agenda: '<rect x="4" y="5" width="16" height="16" rx="2"/><path d="M16 3v4M8 3v4M4 11h16"/>',
    clientes: '<circle cx="9" cy="7" r="4"/><path d="M3 21v-2a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v2"/><path d="M16 3.13a4 4 0 0 1 0 7.75M21 21v-2a4 4 0 0 0-3-3.85"/>',
    obras: '<path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1"/><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/>',
    sistemas: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
    config: '<path d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37 1 .608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3"/>',
    busca: '<circle cx="10" cy="10" r="7"/><path d="m21 21-6-6"/>',
    mapa: '<circle cx="12" cy="11" r="3"/><path d="M17.657 16.657 13.414 20.9a2 2 0 0 1-2.827 0l-4.244-4.243a8 8 0 1 1 11.314 0z"/>',
    mic: '<rect x="9" y="2" width="6" height="11" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M8 21h8M12 17v4"/>',
    ia: '<path d="M16 18a2 2 0 0 1 2 2 2 2 0 0 1 2-2 2 2 0 0 1-2-2 2 2 0 0 1-2 2zm0-12a2 2 0 0 1 2 2 2 2 0 0 1 2-2 2 2 0 0 1-2-2 2 2 0 0 1-2 2zM9 18a6 6 0 0 1 6-6 6 6 0 0 1-6-6 6 6 0 0 1-6 6 6 6 0 0 1 6 6z"/>',
    mais: '<path d="M12 5v14M5 12h14"/>',
    fechar: '<path d="M18 6 6 18M6 6l12 12"/>',
    cadeado: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    esq: '<path d="m15 6-6 6 6 6"/>',
    dir: '<path d="m9 6 6 6-6 6"/>',
    lista: '<path d="M9 6h11M9 12h11M9 18h11M5 6v.01M5 12v.01M5 18v.01"/>',
    nuvem: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
    baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>',
    enviar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m17 8-5-5-5 5M12 3v12"/>',
    lixo: '<path d="M3 6h18M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
    editar: '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>',
    copiar: '<rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
    alerta: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>',
    sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5M21 12H9"/>',
    compartilhar: '<circle cx="6" cy="12" r="3"/><circle cx="18" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="m8.7 10.7 6.6-3.4M8.7 13.3l6.6 3.4"/>',
    repetir: '<path d="M4 12V9a3 3 0 0 1 3-3h13m-3-3 3 3-3 3M20 12v3a3 3 0 0 1-3 3H4m3 3-3-3 3-3"/>',
    pasta: '<path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2"/>',
    nota: '<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2zM9 9h1M9 13h6M9 17h6"/>',
    instalar: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>',
    servico: '<path d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M8 5V3h8v2"/>',
  };
  const icone = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES[n] || ''}</svg>`;

  /* ---------------- banco local (IndexedDB) ---------------- */
  let _db;
  function idb() {
    if (!_db) {
      _db = new Promise((res, rej) => {
        const r = indexedDB.open('souza-sistema', 1);
        r.onupgradeneeded = () => {
          const db = r.result;
          db.createObjectStore('kv');
          db.createObjectStore('reg', { keyPath: 'k' });
          db.createObjectStore('pend', { keyPath: 'k' });
        };
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      });
    }
    return _db;
  }
  async function idbOp(store, modo, fn) {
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
    get: (k) => idbOp('kv', 'readonly', (s) => s.get(k)).catch(() => undefined),
    set: (k, v) => idbOp('kv', 'readwrite', (s) => { s.put(v, k); }).catch(() => {}),
    del: (k) => idbOp('kv', 'readwrite', (s) => { s.delete(k); }).catch(() => {}),
  };

  /* ---------------- armazenamento dos registros ----------------
     Cada registro: { id, tipo, grupo, dados, atualizado_em, excluido }.
     Toda alteração vai primeiro para o aparelho e entra na fila de envio. */
  const mapas = {};
  TABELAS.forEach((t) => { mapas[t] = new Map(); });
  const pend = new Map(); // "tabela|id" -> atualizado_em
  const bases = new Map(); // "tabela|id" -> { em, dados, ex }: a versão do servidor em que a edição daqui se apoiou
  const ouvintes = new Set();
  let versao = 0;
  const vers = {}; TABELAS.forEach((t) => { vers[t] = 0; }); // muda a cada registro gravado ou recebido na tabela
  let _filaIdb = Promise.resolve();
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
  /** Grava no aparelho na ordem em que as coisas aconteceram. */
  const naFila = (fn) => { const p = _filaIdb.then(fn); _filaIdb = p.catch(() => {}); return p; };
  /** Tira da fila do aparelho só a edição que subiu: outra janela pode ter posto uma mais nova no lugar. */
  const tirarDaFila = (p, l) => l.forEach(({ k, em }) => { const q = p.get(k); q.onsuccess = () => { if (q.result && q.result.em === em && !pend.has(k)) p.delete(k); }; });
  /* O navegador pode recusar a gravação (disco cheio, modo privado). O que falhou fica só na memória desta janela até subir:
     o indicador avisa enquanto durar, cada sincronização tenta de novo, e a próxima abertura baixa tudo outra vez. */
  const naoGravados = new Set(); let erroLocal = null;
  function falhouGravar(ks, e) {
    ks.forEach((k) => naoGravados.add(k)); try { localStorage.setItem('souza.falhaLocal', '1'); } catch { /* sem armazenamento */ }
    if (!erroLocal) ui.toast('Não foi possível gravar no aparelho: ' + e.message + '. Deixe esta janela aberta até sincronizar.', 'erro');
    erroLocal = e.message || String(e); atualizarIndicador();
  }
  /** Tenta de novo o que não coube. Não interrompe a sincronização: na nuvem o dado fica a salvo. */
  function regravar() {
    if (!naoGravados.size) return Promise.resolve();
    const ks = [...naoGravados];
    return naFila(() => regEFila('readwrite', (s, f) => ks.forEach((k) => {
      const i = k.indexOf('|'), t = k.slice(0, i), r = mapas[t] && mapas[t].get(k.slice(i + 1)); if (!r) return;
      s.put(Object.assign({ k, t }, r)); if (pend.has(k)) f.put({ k, em: pend.get(k), base: bases.get(k) || null });
    }))).then(() => { ks.forEach((k) => naoGravados.delete(k)); if (!naoGravados.size) { erroLocal = null; try { localStorage.removeItem('souza.falhaLocal'); } catch { /* sem armazenamento */ } atualizarIndicador(); } }, (e) => falhouGravar(ks, e));
  }
  const cursores = {}; // até onde ESTA janela já baixou de cada tabela

  /* ---------------- janelas do mesmo aparelho ----------------
     O app instalado e as abas do navegador dividem o banco do aparelho, mas cada janela trabalha com os
     registros na memória. O que uma grava ou recebe da nuvem chega na hora nas outras, para ninguém
     editar uma cópia velha. */
  let _carregado = false;
  const canal = typeof BroadcastChannel === 'function' ? new BroadcastChannel('souza-sistema') : null;
  function repassar(t, rows, nuvem = false, ants = []) { if (canal && rows.length) { try { canal.postMessage({ t, rows, nuvem, ants }); } catch { /* sem canal */ } } }
  if (canal) {
    canal.onmessage = (ev) => {
      const { t, rows, nuvem, ants = [] } = ev.data || {};
      if (!_carregado || !mapas[t] || !Array.isArray(rows)) return;
      let mudou = false;
      for (const [i, row] of rows.entries()) {
        const loc = mapas[t].get(row.id);
        // editado aqui e ainda não enviado: só entra o que foi feito por cima desta edição. O resto se junta pela nuvem, como se fosse outro aparelho
        if (pend.has(t + '|' + row.id) && (nuvem || !loc || ants[i] !== loc.atualizado_em)) continue;
        if (loc && Date.parse(loc.atualizado_em) >= Date.parse(row.atualizado_em)) continue; // esta janela já tem esta versão ou uma mais nova
        mapas[t].set(row.id, row); mudou = true; vers[t]++;
        const k = t + '|' + row.id;
        anotarVista(k, row);
        if (pend.has(k)) pend.set(k, row.atualizado_em);
      }
      if (mudou) avisar(new Set([t]), 'remoto');
    };
  }

  function avisar(tabelas, origem) {
    versao++;
    ouvintes.forEach((fn) => { try { fn({ tabelas, origem }); } catch (e) { console.error(e); } });
  }
  const store = {
    mapa: (t) => mapas[t],
    get(t, id) { const r = mapas[t].get(id); return r && !r.excluido ? r : null; },
    lista(t, tipo) {
      const out = [];
      for (const r of mapas[t].values()) if (!r.excluido && (!tipo || r.tipo === tipo)) out.push(r);
      return out;
    },
    dados(t, tipo) { return store.lista(t, tipo).map((r) => Object.assign({ id: r.id }, r.dados)); },
    /** Grava uma ou mais linhas na tabela (cria, altera ou marca como excluída). */
    gravar(t, linhas, { silencioso = false } = {}) {
      if (!linhas.length) return;
      const agora = new Date().toISOString();
      const regs = [], pends = [], novos = [], ants = [], feitos = [];
      for (const l of linhas) {
        ants.push((mapas[t].get(String(l.id)) || {}).atualizado_em || null);
        const row = { id: String(l.id), tipo: l.tipo, grupo: l.grupo ?? null, dados: l.dados || {}, atualizado_em: depoisDe(mapas[t].get(String(l.id)), l.atualizado_em || agora), excluido: !!l.excluido };
        const k = t + '|' + row.id;
        if (!pend.has(k)) { const v = vistas.get(k), a = mapas[t].get(row.id); bases.delete(k); novos.push({ k, v: v && a && v.em === a.atualizado_em ? v : null }); }
        mapas[t].set(row.id, row); feitos.push(row); vers[t]++;
        pend.set(k, row.atualizado_em);
        regs.push(Object.assign({ k, t }, row));
        pends.push({ k, em: row.atualizado_em });
      }
      _filaIdb = _filaIdb.then(() => guardarBases(novos)).then(() => regEFila('readwrite', (s, f) => { regs.forEach((r) => s.put(r)); pends.forEach((p) => f.put(Object.assign(p, { base: bases.get(p.k) || null }))); }))
        .catch((e) => falhouGravar(regs.map((r) => r.k), e))
        .then(() => repassar(t, feitos, false, ants));
      if (!silencioso) avisar(new Set([t]), 'local'); else versao++;
      sync.agendar();
    },
    salvar(t, id, tipo, dados, grupo = null) { store.gravar(t, [{ id, tipo, grupo, dados }]); },
    excluir(t, id) {
      const r = mapas[t].get(id);
      if (!r) return;
      store.gravar(t, [Object.assign({}, r, { excluido: true, atualizado_em: null })]);
    },
    /** Exclui e mostra um aviso com o botão Desfazer, que traz de volta exatamente o que saiu. */
    excluirComDesfazer(t, ids, msg, depois) {
      const antes = [].concat(ids).map((id) => mapas[t].get(id)).filter((r) => r && !r.excluido);
      if (!antes.length) return;
      store.gravar(t, antes.map((r) => Object.assign({}, r, { excluido: true, atualizado_em: null })));
      ui.toast(msg, '', { rot: 'Desfazer', fn: () => {
        store.gravar(t, antes.map((r) => Object.assign({}, r, { excluido: false, atualizado_em: null })));
        if (depois) depois(); else desenhar(true);
        ui.toast('Pronto, voltou como estava.');
      } });
    },
    ouvir(fn) { ouvintes.add(fn); return () => ouvintes.delete(fn); },
    pendentes: () => pend.size,
    versao: () => versao,
    /** Guarda o resultado de uma conta até alguma das tabelas mudar. */
    memo(tabelas, fn) {
      let k = null, v;
      return () => { const n = tabelas.map((t) => vers[t]).join('.'); if (n !== k) { v = fn(); k = n; } return v; };
    },
    async carregar() {
      let incompleto = false; try { incompleto = !!localStorage.getItem('souza.falhaLocal'); } catch { /* sem armazenamento */ }
      // o cursor vem antes dos registros: se outra janela gravar no meio, esta baixa de novo em vez de pular
      await Promise.all(TABELAS.map(async (t) => { cursores[t] = (!incompleto && (await kv.get('cursor:' + t))) || null; }));
      const [regs, pends] = await Promise.all([idbOp('reg', 'readonly', (s) => s.getAll()), idbOp('pend', 'readonly', (s) => s.getAll())]);
      TABELAS.forEach((t) => { mapas[t].clear(); vers[t]++; });
      (regs || []).forEach((r) => { if (mapas[r.t]) mapas[r.t].set(r.id, { id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: r.excluido }); });
      vistas.clear();
      (regs || []).forEach((r) => { if (mapas[r.t]) anotarVista(r.k, r); });
      pend.clear();
      bases.clear();
      (pends || []).forEach((p) => { pend.set(p.k, p.em); if (p.base) bases.set(p.k, p.base); });
      _carregado = true;
    },
    /** Pega as edições de outras janelas que ainda não subiram (podem ter sido fechadas antes de enviar).
        Se esta janela já recebeu da nuvem uma versão mais nova do registro, junta as duas. */
    async adotarFila() {
      if (!_carregado) return;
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
        if (nova) { mapas[t].set(r.id, { id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: !!r.excluido }); vers[t]++; }
        pend.set(p.k, p.em); if (p.base) bases.set(p.k, Object.assign({}, p.base, { her: JSON.parse(JSON.stringify(r.dados || {})) })); else bases.delete(p.k);
        if (nova && loc && Date.parse(loc.atualizado_em) > Date.parse(r.atualizado_em)) { const ac = novoAc(); await receber(t, loc, ac); await guardarRecebidos(t, ac); }
        if (nova) avisar(new Set([t]), 'remoto');
      }
    },
    async limpar() {
      TABELAS.forEach((t) => { mapas[t].clear(); vers[t]++; cursores[t] = null; });
      pend.clear(); bases.clear(); vistas.clear();
      await idbOp('reg', 'readwrite', (s) => { s.clear(); });
      await idbOp('pend', 'readwrite', (s) => { s.clear(); });
      try { localStorage.removeItem('souza.recentes'); } catch (e) { /* sem armazenamento */ }
      for (const t of TABELAS) await kv.del('cursor:' + t);
    },
    /** Todos os registros, para backup. */
    /** Quanto cada tabela ocupa, aproximadamente (com os excluídos). */
    tamanhos: () => TABELAS.map((t) => { let bytes = 0, n = 0; mapas[t].forEach((r) => { bytes += JSON.stringify(r.dados || {}).length + 160; if (!r.excluido) n++; }); return { t, n, bytes }; }),
    /** Registros excluídos há mais de `dias` que ainda guardam o conteúdo no Supabase. */
    excluidosAntigos(dias) {
      const lim = Date.now() - dias * 86400000, ids = []; let bytes = 0;
      TABELAS.forEach((t) => mapas[t].forEach((r) => { if (r.excluido && r.atualizado_em && Date.parse(r.atualizado_em) < lim && r.dados && Object.keys(r.dados).length) { ids.push([t, r.id]); bytes += JSON.stringify(r.dados).length; } }));
      return { n: ids.length, bytes, ids };
    },
    /** Apaga o conteúdo desses excluídos. A marca de excluído fica, para os outros aparelhos saberem. */
    esvaziar(ids) {
      TABELAS.forEach((t) => {
        const l = ids.filter((x) => x[0] === t).map((x) => mapas[t].get(x[1])).filter((r) => r && r.excluido);
        if (l.length) store.gravar(t, l.map((r) => ({ id: r.id, tipo: r.tipo, grupo: r.grupo, dados: {}, excluido: true })));
      });
    },
    exportar() {
      const tabelas = {};
      TABELAS.forEach((t) => { tabelas[t] = Array.from(mapas[t].values()).filter((r) => !r.excluido); });
      return { app: 'sistema-souza', versao: 1, geradoEm: new Date().toISOString(), tabelas };
    },
    /** O que um backup tem de diferente do aparelho (não grava nada). */
    comparar(obj) {
      if (!obj || obj.app !== 'sistema-souza' || !obj.tabelas) throw new Error('Este arquivo não é um backup do sistema.');
      return compararBackup(obj, TABELAS, mapas);
    },
  };

  /* ---------------- Supabase: configuração e login ---------------- */
  const S = { sb: null, sessao: null, sessaoExpirada: false, online: navigator.onLine, sincronizando: false, deNovo: false, ultimaSync: null, erroSync: null, ausentes: new Set() };
  const sbUrl = (p) => S.sb.url.replace(/\/+$/, '') + p;
  class ErroSb extends Error { constructor(m, status) { super(m); this.status = status; } }
  const semConexao = (e) => e instanceof TypeError || (e && /Failed to fetch|NetworkError|Load failed/i.test(e.message || ''));
  /* Tabela de um módulo novo que ainda não foi criada no Supabase: os dados ficam no
     aparelho e a sincronização dos outros módulos segue normalmente. */
  const tabelaAusente = (e) => !semConexao(e) && (e.status === 404 || /Tabela inv[aá]lida|Could not find the table|does not exist|schema cache/i.test(e.message || ''));

  async function sbFetch(caminho, { method = 'GET', body, auth = true, tentativa = 0, headers = {} } = {}) {
    const h = Object.assign({ apikey: S.sb.chave, 'Content-Type': 'application/json' }, headers);
    if (auth) { await renovarToken(false); h.Authorization = 'Bearer ' + S.sessao.access_token; }
    const res = await fetch(sbUrl(caminho), { method, headers: h, body: body === undefined ? undefined : jsonSeguro(body) });
    if (res.status === 401 && auth && tentativa === 0) { await renovarToken(true); return sbFetch(caminho, { method, body, auth, tentativa: 1, headers }); }
    if (!res.ok) {
      let msg = res.statusText || 'Erro ' + res.status;
      try { const j = await res.json(); msg = j.msg || j.message || j.error_description || j.error || msg; } catch { /* sem corpo */ }
      throw new ErroSb(msg, res.status);
    }
    const txt = await res.text();
    return txt ? JSON.parse(txt) : null;
  }
  /** Chama uma Edge Function do Supabase com o login do sistema. Erro HTTP vira exceção com o { erro } que a função mandou. */
  async function funcao(nome, corpo, tentativa = 0) {
    if (!S.sessao || !S.sb) throw new ErroSb('Entre no sistema.', 401);
    await renovarToken(false);
    let res;
    try {
      res = await fetch(sbUrl('/functions/v1/' + nome), { method: 'POST', headers: { apikey: S.sb.chave, Authorization: 'Bearer ' + S.sessao.access_token, 'Content-Type': 'application/json' }, body: JSON.stringify(corpo || {}) });
    } catch { throw new ErroSb('Sem conexão com o servidor.', 0); }
    if (res.status === 401 && tentativa === 0) { await renovarToken(true); return funcao(nome, corpo, 1); }
    const txt = await res.text();
    let j = null; try { j = txt ? JSON.parse(txt) : null; } catch { /* sem JSON */ }
    if (res.status === 404 && !(j && j.erro)) throw new ErroSb(`A função "${nome}" ainda não foi publicada no Supabase.`, 404);
    if (!res.ok) throw Object.assign(new ErroSb((j && (j.erro || j.message || j.msg)) || 'Erro ' + res.status, res.status), { dados: j });
    return j;
  }
  function sessaoDe(j, ant) {
    return {
      access_token: j.access_token,
      refresh_token: j.refresh_token,
      expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
      user: j.user ? { id: j.user.id, email: j.user.email } : (ant && ant.user) || null,
    };
  }
  let _renovando = null;
  /** Uma janela de cada vez renova a sessão (app instalado e abas do navegador dividem o mesmo login). */
  const travar = (fn) => (navigator.locks && navigator.locks.request ? navigator.locks.request('souza-sistema-sessao', fn) : fn());
  const valida = (s) => s && s.expires_at - 90 > Date.now() / 1000;
  /** Outra janela pode ter renovado: o token de renovação antigo não vale mais, então usa o guardado. */
  async function adotarGuardada() {
    const g = await kv.get('sessao');
    if (!g || !g.refresh_token || !S.sessao || g.refresh_token === S.sessao.refresh_token) return false;
    if (S.sessao.user && g.user && g.user.id !== S.sessao.user.id) return false;
    S.sessao = g; S.sessaoExpirada = false;
    return true;
  }
  async function renovarToken(forcar) {
    if (!S.sessao) throw new ErroSb('Sessão encerrada.', 401);
    if (!forcar && valida(S.sessao)) return;
    if (_renovando) return _renovando;
    _renovando = (async () => {
      try {
        await travar(async () => {
          if ((await adotarGuardada()) && valida(S.sessao)) return;
          try {
            const j = await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: S.sessao.refresh_token }, auth: false });
            S.sessao = sessaoDe(j, S.sessao);
            S.sessaoExpirada = false;
            await kv.set('sessao', S.sessao);
          } catch (e) {
            if (!semConexao(e) && [400, 401, 403].includes(e.status)) {
              if ((await adotarGuardada()) && valida(S.sessao)) return;
              S.sessaoExpirada = true;
            }
            throw e;
          }
        });
      } finally { _renovando = null; }
    })();
    return _renovando;
  }
  async function entrar(email, senha) {
    let j;
    try { j = await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email.trim(), password: senha }, auth: false }); }
    catch (e) {
      if (semConexao(e)) throw new Error('Sem conexão com a internet. O primeiro acesso em cada aparelho precisa de internet.');
      if (/invalid login credentials/i.test(e.message)) throw new Error('E-mail ou senha incorretos.');
      throw e;
    }
    const sessao = sessaoDe(j);
    const anterior = await kv.get('usuario');
    if (anterior && sessao.user && anterior !== sessao.user.id) await store.limpar();
    S.sessao = sessao;
    S.sessaoExpirada = false;
    await kv.set('sessao', sessao);
    if (sessao.user) await kv.set('usuario', sessao.user.id);
  }
  /* ---------------- login único ----------------
     Quem entra com e-mail é você: abre o seu sistema e, com a mesma senha, já conecta o
     Diário de obra e a Área do cliente (outro projeto do Supabase). Quem entra com usuário
     (cliente ou equipe) vai para o portal (rdo/), que mostra só o que foi liberado. */
  let senhaLogin = null; // só na memória, até igualar a senha do Diário de obra (nunca é gravada)
  async function conectarRdo(email, senha) {
    const B = window.RDOB;
    if (!B || !B.projetoFixo || !B.projetoFixo()) return;
    try {
      await B.iniciar();
      if (B.conectado() && B.perfil() === 'master') return;
      const conta = B.conta() && B.conta().includes('@') && !/^rdo\./.test(B.conta()) ? B.conta() : email;
      try { await B.conectar({ email: conta, senha }); }
      catch (e) { if (conta !== email) await B.conectar({ email, senha }); else throw e; }
    } catch (e) { senhaLogin = senha; }
  }
  async function entrarPortal(usuario, senha) {
    const B = window.RDOB;
    await B.iniciar();
    await B.conectar({ usuario, senha });
    location.href = 'rdo/';
  }
  async function sair() {
    if (pend.size) {
      const ok = await ui.confirmar({ titulo: 'Sair com alterações não enviadas?', msg: `Há ${pend.size} alteração(ões) que ainda não chegaram ao servidor. Ao sair, elas serão apagadas deste aparelho.\nConecte-se à internet e aguarde a sincronização antes de sair.`, ok: 'Sair mesmo assim', perigo: true });
      if (!ok) return;
    }
    try { if (navigator.onLine) await sbFetch('/auth/v1/logout', { method: 'POST' }); } catch { /* ignora */ }
    try { if (window.RDOB && window.RDOB.conectado()) await window.RDOB.desconectar(); } catch { /* ignora */ }
    senhaLogin = null;
    S.sessao = null;
    await kv.del('sessao');
    await kv.del('usuario');
    await store.limpar();
    location.hash = '#/inicio';
    iniciar();
  }

  /* ---------------- sincronização ---------------- */
  let _timerSync = null;
  const sync = {
    agendar(ms = 1200) { clearTimeout(_timerSync); _timerSync = setTimeout(sync.agora, ms); atualizarIndicador(); },
    async agora() {
      if (!S.sessao || !S.sb) return;
      if (S.sincronizando) { S.deNovo = true; return; }
      if (!navigator.onLine) { S.online = false; atualizarIndicador(); return; }
      // sessão expirada: só tenta de novo se outra janela já entrou de novo
      if (S.sessaoExpirada && !(await adotarGuardada())) { atualizarIndicador(); return; }
      S.sincronizando = true; atualizarIndicador();
      try {
        await _filaIdb;
        await regravar();
        // primeiro recebe (e junta o que mudou nos dois lados), depois envia. Um problema num lado não impede o outro
        let recusa = null, mudou = new Set();
        try { mudou = await baixarAlteracoes(); } catch (e) { if (semConexao(e) || S.sessaoExpirada || !pend.size) throw e; recusa = e.message || String(e); }
        try { recusa = textoRecusa(await enviarPendentes()) || recusa; } catch (e) { if (semConexao(e) || S.sessaoExpirada) { if (mudou.size) avisar(mudou, 'remoto'); throw e; } recusa = e.message || String(e); }
        S.ultimaSync = new Date(); S.erroSync = recusa; S.online = true; if (recusa) anotarErro('Sincronização: ' + recusa);
        if (mudou.size) avisar(mudou, 'remoto');
      } catch (e) {
        if (semConexao(e)) { S.online = false; S.erroSync = null; }
        else S.erroSync = e.message || String(e);
      } finally {
        S.sincronizando = false;
        atualizarIndicador();
        if (S.deNovo) { S.deNovo = false; sync.agendar(300); }
      }
    },
    estado() {
      const n = pend.size;
      const alt = (k) => `${k} alteraç${k === 1 ? 'ão' : 'ões'}`;
      if (S.sessaoExpirada) return { cls: 'erro', txt: 'Sessão expirada, entre de novo', curto: 'Entrar de novo', acao: 'relogin' };
      if (erroLocal && (!S.online || !navigator.onLine)) return { cls: 'erro', txt: 'Sem internet e o aparelho não está gravando. Não feche esta janela', curto: 'Não gravou', title: erroLocal, acao: 'sync' };
      if (!S.online || !navigator.onLine) return { cls: 'offline', txt: n ? `Sem internet, ${alt(n)} no aparelho` : 'Sem internet, dados salvos no aparelho', curto: 'Sem internet' };
      if (S.sincronizando) return { cls: 'pendente', txt: 'Sincronizando…', curto: 'Sincronizando…' };
      if (erroLocal) return { cls: 'erro', txt: 'Este aparelho não está gravando. Não feche esta janela sem sincronizar', curto: 'Não gravou', title: `O navegador recusou a gravação: ${erroLocal}. Libere espaço no aparelho e toque para tentar de novo.`, acao: 'sync' };
      if (S.erroSync) return { cls: 'erro', txt: 'Erro ao sincronizar, tentar de novo', curto: 'Erro', title: S.erroSync, acao: 'sync' };
      if (S.ausentes.size) return { cls: 'pendente', txt: `Falta criar no Supabase: ${[...S.ausentes].join(', ')}`, curto: 'Tabela pendente', title: 'Rode o script da tabela no SQL Editor do Supabase. Os dados estão guardados no aparelho.', acao: 'sync' };
      if (n) return { cls: 'pendente', txt: `${alt(n)} aguardando envio`, curto: `${n} aguardando`, acao: 'sync' };
      const h = S.ultimaSync ? S.ultimaSync.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
      return { cls: 'ok', txt: h ? `Sincronizado às ${h}` : 'Sincronizado', curto: 'Sincronizado', acao: 'sync' };
    },
    info: () => ({ ultima: S.ultimaSync, erro: S.erroSync || erroLocal, pendentes: pend.size, online: S.online, url: S.sb && S.sb.url, email: S.sessao && S.sessao.user && S.sessao.user.email, ausentes: [...S.ausentes] }),
    ausentes: () => S.ausentes,
  };
  const conflitos = new Map(); // quantas vezes seguidas a versão do banco mudou antes de a edição chegar
  /** Envia a fila. Devolve os registros que o banco recusou (continuam no aparelho e na fila). */
  async function enviarPendentes() {
    const recusados = [];
    for (const t of TABELAS) {
      // edição feita durante o recebimento: espera a versão em que ela se apoia
      for (let f = null; f !== _filaIdb;) { f = _filaIdb; await f; }
      const fila = [...pend.keys()].filter((k) => k.startsWith(t + '|')).map((k) => mapas[t].get(k.slice(t.length + 1))).filter(Boolean)
        .map((r) => ({ id: r.id, tipo: r.tipo, grupo: r.grupo, dados: r.dados, atualizado_em: r.atualizado_em, excluido: !!r.excluido }));
      for (const lote of emLotes(fila)) {
        let r;
        try {
          // poucas edições: cada uma confere a versão do banco. Muitas (importação): em lote, vale a mais nova
          const c = lote.length <= 20 ? await enviarConferindo(lote, (x) => ((conflitos.get(t + '|' + x.id) || 0) < 5 ? bases.get(t + '|' + x.id) : null), (q, corpo) => sbFetch(`/rest/v1/${t}?${q}`, { method: 'PATCH', body: corpo, headers: { Prefer: 'return=representation' } })) : { foi: [], resto: lote, mudou: [] };
          r = c.resto.length ? await enviarLote(c.resto, (l) => sbFetch('/rest/v1/rpc/sincronizar_lote', { method: 'POST', body: { p_tabela: t, p_lote: l } })) : { foi: [], recusados: [], pulados: [] };
          r.foi = c.foi.concat(r.foi); r.foi.forEach((x) => conflitos.delete(t + '|' + x.id));
          c.mudou.forEach((x) => { const k = t + '|' + x.id; conflitos.set(k, (conflitos.get(k) || 0) + 1); S.deNovo = true; });
          // o banco não gravou: a edição segue na fila. Recebe de novo, junta e tenta outra vez; se não resolver, avisa
          r.pulados.forEach((x) => { const k = t + '|' + x.id, n = (conflitos.get(k) || 0) + 1; conflitos.set(k, n); if (n < 5) S.deNovo = true; else r.recusados.push({ x, motivo: MOTIVO_PULADO }); });
        } catch (e) { if (tabelaAusente(e)) { S.ausentes.add(t); break; } throw e; }
        r.recusados.forEach((y) => recusados.push(Object.assign({ t }, y)));
        const enviados = [], seguem = [];
        for (const x of r.foi) {
          const k = t + '|' + x.id;
          if (pend.get(k) === x.atualizado_em) { pend.delete(k); bases.delete(k); anotarVista(k, x); enviados.push({ k, em: x.atualizado_em }); }
          // mudou de novo durante o envio: a edição nova se apoia na versão que acabou de subir
          else if (pend.has(k)) { const bs = { em: x.atualizado_em, dados: JSON.parse(JSON.stringify(x.dados)), ex: x.excluido }; bases.set(k, bs); seguem.push({ k, em: pend.get(k), base: bs }); }
        }
        await naFila(() => idbOp('pend', 'readwrite', (s) => { tirarDaFila(s, enviados); seguem.forEach((p) => { if (pend.has(p.k)) s.put(Object.assign({}, p, { em: pend.get(p.k) })); }); }));
      }
    }
    return recusados;
  }
  const textoRecusa = (l) => (l.length ? `O banco recusou ${l.length === 1 ? 'um registro' : l.length + ' registros'} (${[...new Set(l.map((y) => y.t))].join(', ')}). O resto sincronizou. Motivo: ${String(l[0].motivo || '').split('\n')[0]}` : null);
  async function baixarAlteracoes() {
    const mudou = new Set();
    for (const t of TABELAS) {
      try { await baixarTabela(t, mudou); S.ausentes.delete(t); }
      catch (e) { if (tabelaAusente(e)) S.ausentes.add(t); else throw e; }
    }
    return mudou;
  }
  const novoAc = () => ({ salvar: [], limpos: [], juntos: [], apagadas: [], mudou: false });
  /** Recebe um registro da nuvem na memória, juntando com a edição daqui se houver. O que falta gravar no aparelho fica em `ac`. */
  async function receber(t, rem, ac) {
    const k = t + '|' + rem.id;
    const loc = mapas[t].get(rem.id);
    const tRem = Date.parse(rem.atualizado_em);
    if (loc && Date.parse(loc.atualizado_em) === tRem && !!loc.excluido === !!rem.excluido && igual(loc.dados, rem.dados || {})) {
      if (pend.has(k)) { ac.limpos.push({ k, em: pend.get(k) }); pend.delete(k); bases.delete(k); conflitos.delete(k); }
      anotarVista(k, loc);
      return;
    }
    if (loc && pend.has(k)) {
      if (!bases.has(k)) await _filaIdb; // editado agora mesmo: espera a versão em comum
      const bs = bases.get(k);
      if (bs && Date.parse(bs.em) === tRem) return; // lá não mudou nada: a edição daqui sobe em seguida
      if (bs && !bs.ex && !loc.excluido && !rem.excluido) {
        // o mesmo registro mudou aqui e em outro aparelho: junta as duas mudanças
        const la = bs.her ? mesclar(bs.dados, rem.dados || {}, bs.her) : rem.dados || {};
        const dados = mesclar(bs.her || bs.dados, loc.dados, la);
        if (!igual(dados, rem.dados || {})) {
          const em = new Date(Math.max(Date.now(), tRem + 1, Date.parse(loc.atualizado_em) + 1)).toISOString(), base = { em: new Date(tRem).toISOString(), dados: JSON.parse(JSON.stringify(rem.dados || {})), ex: false };
          if (bs.her) base.her = JSON.parse(JSON.stringify(la));
          const row = { id: rem.id, tipo: loc.tipo, grupo: loc.grupo, dados, atualizado_em: em, excluido: false };
          mapas[t].set(row.id, row); vers[t]++; const antes = pend.get(k); pend.set(k, em); bases.set(k, base);
          ac.salvar.push(Object.assign({ k, t }, row)); ac.juntos.push({ k, antes, base }); ac.mudou = true;
          return;
        }
      } else if (Date.parse(loc.atualizado_em) > tRem) {
        // excluído de um lado e mexido do outro: vale o mais novo, agora apoiado na versão que está no banco
        const base = { em: new Date(tRem).toISOString(), dados: JSON.parse(JSON.stringify(rem.dados || {})), ex: !!rem.excluido };
        bases.set(k, base); ac.juntos.push({ k, antes: pend.get(k), base });
        return;
      }
    }
    const row = { id: rem.id, tipo: rem.tipo, grupo: rem.grupo, dados: rem.dados || {}, atualizado_em: new Date(tRem).toISOString(), excluido: !!rem.excluido };
    mapas[t].set(row.id, row); vers[t]++; anotarVista(k, row);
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
  async function baixarTabela(t, mudou) {
    {
      const cursor = t in cursores ? cursores[t] : (await kv.get('cursor:' + t)) || null;
      const desde = cursor ? new Date(Date.parse(cursor) - 120000).toISOString() : '1970-01-01T00:00:00Z';
      let maior = cursor, onde = `servidor_em=gt.${encodeURIComponent(desde)}`;
      for (let pag = 0; pag < 100; pag++) {
        const lista = await sbFetch(`/rest/v1/${t}?select=id,tipo,grupo,dados,atualizado_em,excluido,servidor_em&${onde}&order=servidor_em.asc,id.asc&limit=1000`);
        // o que outra janela editou e ainda não subiu entra na conta antes de aceitar a versão da nuvem
        await store.adotarFila();
        const ac = novoAc();
        for (const rem of lista) {
          if (!maior || Date.parse(rem.servidor_em) > Date.parse(maior)) maior = rem.servidor_em;
          await receber(t, rem, ac);
        }
        await guardarRecebidos(t, ac);
        if (ac.mudou) mudou.add(t);
        if (lista.length < 1000) break;
        onde = depoisDaLinha(lista[lista.length - 1]);
      }
      if (maior && maior !== cursor) {
        cursores[t] = maior;
        const g = await kv.get('cursor:' + t);
        if (!g || Date.parse(g) < Date.parse(maior)) await kv.set('cursor:' + t, maior);
      }
    }
  }
  window.addEventListener('online', () => { S.online = true; sync.agora(); });
  window.addEventListener('offline', () => { S.online = false; atualizarIndicador(); });
  document.addEventListener('visibilitychange', async () => { if (document.visibilityState !== 'visible') return; await store.adotarFila(); sync.agora(); });
  setInterval(() => { if (document.visibilityState === 'visible') sync.agora(); }, 60000);

  /** Outro banco (o do Diário de obra) pode pôr um aviso no indicador, como a sessão dele expirada. */
  const syncExtra = { estado: null, acao: null };
  function atualizarIndicador() {
    let st = S.sessao ? sync.estado() : null;
    if (st && st.cls !== 'erro' && syncExtra.estado) { try { st = syncExtra.estado() || st; } catch { /* ignora */ } }
    $$('[data-sync]').forEach((el) => {
      if (!st) { el.innerHTML = ''; return; }
      el.className = el.dataset.sync === 'ponto' ? `sync-ponto ${st.cls}` : `syncstate ${st.cls}`;
      el.title = st.title || st.txt;
      el.innerHTML = el.dataset.sync === 'ponto' ? '<i></i>' : `<i></i><span>${esc(st.txt)}</span>`;
      el.dataset.acao = st.acao || '';
    });
  }
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-sync]');
    if (!el) return;
    if (el.dataset.acao === 'extra') { if (syncExtra.acao) syncExtra.acao(); return; }
    if (el.dataset.sync === 'ponto') { location.hash = '#/configuracoes'; return; }
    if (el.dataset.acao === 'sync') { S.erroSync = null; sync.agora(); }
    else if (el.dataset.acao === 'relogin') modalRelogin();
  });
  function modalRelogin() {
    ui.abrirModal({
      titulo: 'Entrar novamente', sub: 'Sua sessão expirou. O que você lançou neste aparelho continua guardado e será enviado depois do login.',
      corpo: `<div class="grid2"><label class="f span2"><span>E-mail</span><input class="inp" type="email" name="email" value="${esc(S.sessao && S.sessao.user ? S.sessao.user.email : '')}"></label>
        <label class="f span2"><span>Senha</span><input class="inp" type="password" name="senha" autocomplete="current-password"></label></div>`,
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Entrar', classe: 'primary', acao: async (m) => {
          try {
            const j = await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: $('[name=email]', m.el).value.trim(), password: $('[name=senha]', m.el).value }, auth: false });
            const nova = sessaoDe(j);
            if (S.sessao && S.sessao.user && nova.user && nova.user.id !== S.sessao.user.id) { ui.toast('Use a mesma conta desta sessão.', 'erro'); return; }
            S.sessao = nova; S.sessaoExpirada = false; await kv.set('sessao', nova);
            m.fechar(); sync.agora();
          } catch (e) { ui.toast(/invalid login/i.test(e.message) ? 'E-mail ou senha incorretos.' : e.message, 'erro'); }
        },
      }],
    });
  }

  /* ---------------- componentes de tela ---------------- */
  /** No celular, o botão Voltar fecha a janela aberta em vez de sair da tela. Devolve a função que desliga. */
  function aoVoltar(fechar) {
    if (typeof window.CloseWatcher !== 'function') return () => {};
    let w;
    try { w = new CloseWatcher(); } catch (e) { return () => {}; }
    w.onclose = () => { if (w) { w = null; fechar(); } };
    return () => { if (w) { const x = w; w = null; x.destroy(); } };
  }
  const pilha = [];
  const ui = {
    abrirModal({ titulo, sub = '', corpo = '', botoes = [], largo = false, folha = false, aoAbrir, aoCancelar }) {
      const bg = document.createElement('div');
      bg.className = 'modal-bg' + (folha ? ' folha' : '');
      bg.innerHTML = `<div class="modal ${largo ? 'lg' : ''}" role="dialog" aria-modal="true" aria-label="${esc(titulo)}">
        <div class="mh"><div><h2>${esc(titulo)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>
          <button class="btn icon" data-m="x" aria-label="Fechar">${icone('fechar')}</button></div>
        <div class="mb">${corpo}</div>
        ${botoes.length ? `<div class="mf">${botoes.map((b, i) => `<button class="btn ${b.classe || ''} ${b.esq ? 'esq' : ''}" data-mb="${i}">${b.icone ? icone(b.icone) : ''}${esc(b.rot)}</button>`).join('')}</div>` : ''}
      </div>`;
      document.body.appendChild(bg);
      document.body.classList.add('com-modal');
      const m = { el: bg, fechado: false };
      m.fechar = () => {
        if (m.fechado) return;
        m.fechado = true; bg.remove(); vigia();
        const i = pilha.indexOf(m); if (i >= 0) pilha.splice(i, 1);
        if (!pilha.length) { document.body.classList.remove('com-modal'); redesenharSePendente(); }
      };
      m.cancelar = () => { m.fechar(); if (aoCancelar) aoCancelar(); };
      const vigia = aoVoltar(() => { if (!m.fechado) m.cancelar(); });
      pilha.push(m);
      $('[data-m="x"]', bg).addEventListener('click', m.cancelar);
      bg.addEventListener('mousedown', (e) => { bg._fora = e.target === bg; });
      bg.addEventListener('mouseup', (e) => { if (e.target === bg && bg._fora) m.cancelar(); bg._fora = false; });
      botoes.forEach((b, i) => $(`[data-mb="${i}"]`, bg).addEventListener('click', () => (b.acao ? b.acao(m) : m.cancelar())));
      // Enter confirma (Ctrl+Enter num texto longo). Só para guardar dados: emitir, enviar, excluir e assinar pedem o clique
      bg.addEventListener('keydown', (e) => {
        if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || pilha[pilha.length - 1] !== m) return;
        const t = e.target, simples = t.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|file)$/.test(t.type);
        if (!simples && !(t.tagName === 'TEXTAREA' && (e.ctrlKey || e.metaKey))) return;
        const p = $('.mf .btn.primary:not(.perigo):not([disabled])', bg); if (!p || !/^(Salvar|Criar|Registrar|Adicionar|Cadastrar|Continuar|Remarcar|Entrar|Ligar$|Mover|Incluir)/.test(p.textContent.trim())) return;
        e.preventDefault(); t.blur(); p.click(); if (!m.fechado && !bg.contains(document.activeElement)) t.focus();
      });
      bg.addEventListener('click', (e) => { if (e.target.closest('[data-fecha]')) m.fechar(); });
      if (aoAbrir) aoAbrir($('.modal', bg), m);
      if (!matchMedia('(max-width: 760px)').matches) {
        setTimeout(() => { if (bg.contains(document.activeElement)) return; const f = $('[autofocus]', bg) || $('.mb input:not([type=hidden]):not([type=checkbox]):not([disabled]),.mb select,.mb textarea', bg); if (f) f.focus(); }, 30);
      }
      return m;
    },
    modalAberto: () => pilha.length > 0,
    confirmar({ titulo, msg, ok = 'Confirmar', perigo = false }) {
      return new Promise((res) => {
        ui.abrirModal({ titulo, corpo: `<p class="msg">${esc(msg)}</p>`, botoes: [{ rot: 'Cancelar' }, { rot: ok, classe: perigo ? 'primary perigo' : 'primary', acao: (m) => { m.fechar(); res(true); } }], aoCancelar: () => res(false) });
      });
    },
    alerta({ titulo, msg }) {
      return new Promise((res) => { ui.abrirModal({ titulo, corpo: `<p class="msg">${esc(msg)}</p>`, botoes: [{ rot: 'Entendi', classe: 'primary', acao: (m) => { m.fechar(); res(); } }], aoCancelar: () => res() }); });
    },
    escolher({ titulo, msg, opcoes }) {
      return new Promise((res) => {
        const botoes = [{ rot: 'Cancelar', esq: true }];
        opcoes.slice().reverse().forEach((o) => botoes.push({ rot: o.rot, classe: o.primario ? 'primary' : '', acao: (m) => { m.fechar(); res(o.v); } }));
        ui.abrirModal({ titulo, corpo: `<p class="msg">${esc(msg)}</p>`, botoes, aoCancelar: () => res(null) });
      });
    },
    /** Aviso curto. Com `acao` ({ rot, fn }), ganha um botão, como o Desfazer de uma exclusão. */
    toast(msg, tipo = '', acao = null) {
      let w = $('.toast-wrap');
      if (!w) { w = document.createElement('div'); w.className = 'toast-wrap'; w.setAttribute('aria-live', 'polite'); document.body.appendChild(w); }
      const t = document.createElement('div');
      t.className = 'toast ' + tipo;
      t.textContent = msg;
      if (acao) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = acao.rot;
        b.addEventListener('click', () => { t.remove(); acao.fn(); });
        t.classList.add('com-acao'); t.appendChild(b);
      }
      w.appendChild(t);
      setTimeout(() => t.remove(), acao ? 9000 : tipo === 'erro' ? 8000 : 3800);
    },
    realce(texto, t) {
      const alvo = String(texto || '');
      const i = t ? norm(alvo).indexOf(t) : -1;
      if (i < 0) return esc(alvo);
      return esc(alvo.slice(0, i)) + '<mark>' + esc(alvo.slice(i, i + t.length)) + '</mark>' + esc(alvo.slice(i + t.length));
    },
    /** Lista de sugestões própria: abre ao digitar, até 6 itens, setas, Enter e Esc. */
    sugestoes(entrada, caixa, fonte, aoEscolher, { aoFocar = false, enterPrimeiro = false } = {}) {
      let itens = [], marcado = -1, fechando = null;
      const fechar = () => { caixa.hidden = true; caixa.innerHTML = ''; itens = []; marcado = -1; };
      function abrir() {
        clearTimeout(fechando);
        const t = norm(entrada.value);
        if (!t && !aoFocar) { fechar(); return; }
        itens = fonte(t).slice(0, 6);
        if (!itens.length) { fechar(); return; }
        caixa.innerHTML = itens.map((it, i) => `<button type="button" class="sug ${it.cls || ''}" data-i="${i}" aria-selected="false"><span class="n">${it.html || `<span>${ui.realce(it.titulo, t)}</span>`}</span>${it.sub ? `<span class="e">${ui.realce(it.sub, t)}</span>` : ''}</button>`).join('');
        caixa.hidden = false;
        marcado = -1;
      }
      const marcar = () => $$('.sug', caixa).forEach((b, i) => b.setAttribute('aria-selected', String(i === marcado)));
      function escolher(i) { const it = itens[i]; fechar(); if (it) aoEscolher(it); }
      entrada.addEventListener('input', abrir);
      entrada.addEventListener('focus', () => { if (aoFocar || entrada.value.trim()) abrir(); });
      entrada.addEventListener('blur', () => { fechando = setTimeout(fechar, 180); });
      entrada.addEventListener('keydown', (ev) => {
        if (caixa.hidden) return;
        if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
          ev.preventDefault();
          if (marcado < 0) marcado = ev.key === 'ArrowDown' ? 0 : itens.length - 1;
          else marcado = (marcado + (ev.key === 'ArrowDown' ? 1 : itens.length - 1)) % itens.length;
          marcar();
        } else if (ev.key === 'Enter' && (marcado >= 0 || enterPrimeiro)) { ev.preventDefault(); escolher(Math.max(0, marcado)); }
        else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); fechar(); }
      });
      caixa.addEventListener('mousedown', (ev) => ev.preventDefault());
      caixa.addEventListener('click', (ev) => { const b = ev.target.closest('.sug'); if (b) escolher(+b.dataset.i); });
      return { fechar, abrir };
    },
    aoVoltar,
    baixarArquivo(nome, conteudo, tipo = 'application/json') {
      const blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo], { type: tipo });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = nome;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    },
    escolherArquivo(accept, cb) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = accept; inp.style.display = 'none';
      inp.addEventListener('change', () => { if (inp.files && inp.files[0]) cb(inp.files[0]); inp.remove(); });
      document.body.appendChild(inp); inp.click();
    },
    abrirMapa(endereco) {
      const q = String(endereco || '').trim();
      if (!q) { ui.toast('Sem endereço para abrir no mapa.'); return; }
      const url = /Android/i.test(navigator.userAgent) ? 'geo:0,0?q=' + encodeURIComponent(q) : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
      if (url.startsWith('geo:')) location.href = url; else window.open(url, '_blank', 'noopener');
    },
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pilha.length) { e.preventDefault(); pilha[pilha.length - 1].cancelar(); } });

  /* Ações por clique para os módulos: <button data-a="nome" ...> */
  const acoes = {};
  acoes['sis-recarregar'] = () => recarregar();
  acoes['sis-diagnostico'] = async () => {
    const t = diagnostico();
    try { await navigator.clipboard.writeText(t); ui.toast('Diagnóstico copiado. Cole na conversa.'); } catch (e) { ui.abrirModal({ titulo: 'Diagnóstico', corpo: `<textarea class="inp" rows="14" readonly>${esc(t)}</textarea>`, botoes: [{ rot: 'Fechar', classe: 'primary' }] }); }
  };
  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('[data-a]');
    if (!el || el.disabled) return;
    const fn = acoes[el.dataset.a];
    if (fn) { e.preventDefault(); fn(el, e); }
  });

  /* ---------------- cadastro único de clientes ---------------- */
  /** Cadastro em ordem alfabética, com os nomes já preparados para a busca (refeito só quando o cadastro muda). */
  const _cad = store.memo(['clientes'], () => {
    const l = store.dados('clientes', 'cliente').sort((a, b) => cmpNome(a.nome, b.nome));
    const nome = new Map(), numero = new Map();
    const busca = l.map((c) => { const n = norm(c.nome); if (!nome.has(n)) nome.set(n, c); if (c.numero && !numero.has(String(c.numero))) numero.set(String(c.numero), c); const f = c.fiscal || {}; return { c, n, e: norm(c.endereco), f: norm([f.nome, (f.rep || {}).nome, f.email, String(f.doc || '').replace(/\D/g, ''), String(f.fone || '').replace(/\D/g, '')].join(' ')) }; });
    return { l, nome, numero, busca };
  });
  const clientes = {
    lista: () => _cad().l.slice(),
    get(id) { const r = id && store.get('clientes', id); return r ? Object.assign({ id: r.id }, r.dados) : null; },
    nome(id) { const c = clientes.get(id); return c ? c.nome : ''; },
    endereco(id) { const c = clientes.get(id); return c ? c.endereco || '' : ''; },
    porNome(nome) { const c = _cad().nome.get(norm(nome)); return c ? Object.assign({}, c) : null; },
    /** Número da pasta no Drive (opcional: só quem vira pasta tem). */
    numero(id) { const c = clientes.get(id); return c && c.numero ? String(c.numero) : ''; },
    porNumero(n) { const c = _cad().numero.get(String(n || '').trim()); return c ? Object.assign({}, c) : null; },
    /** "231. Condomínio X" quando tem número. */
    rotulo(id) { const c = clientes.get(id); return c ? `${c.numero ? c.numero + '. ' : ''}${c.nome}` : ''; },
    criar(nome, endereco = '') {
      const id = idCurto();
      store.salvar('clientes', id, 'cliente', { nome: nome.trim(), endereco: endereco.trim(), criadoEm: new Date().toISOString() });
      return id;
    },
    alterar(id, campos) {
      const r = store.get('clientes', id); if (!r) return;
      store.salvar('clientes', id, 'cliente', Object.assign({}, r.dados, campos));
    },
    buscar(t, limite = 6) {
      // número da pasta igual, nome que começa com o texto, nome que contém, endereço e, por último, síndico, CNPJ, telefone ou e-mail (cada grupo em ordem alfabética)
      const ps = String(t || '').split(' ').filter(Boolean), num = /^[\d.\-/() ]{5,}$/.test(t || '') ? t.replace(/\D/g, '') : '';
      const out = _cad().busca.map((x) => ({ c: x.c, p: !t ? 1 : String(x.c.numero || '') === t ? 0 : x.n.startsWith(t) ? 1 : x.n.includes(t) ? 2 : ps.every((p) => x.n.includes(p)) ? 3 : ps.every((p) => x.n.includes(p) || x.e.includes(p)) ? 4 : (num && x.f.includes(num)) || ps.every((p) => x.n.includes(p) || x.e.includes(p) || x.f.includes(p)) ? 5 : 9 })).filter((x) => x.p < 9);
      return out.sort((a, b) => a.p - b.p).slice(0, limite).map((x) => x.c);
    },
    /** Quem usa o cliente. Cada módulo registra uma função de contagem. */
    usos(id) { const out = []; usosCli.forEach((fn) => { const u = fn(id); if (u && u.n) out.push(u); }); return out; },
  };
  const usosCli = [];

  /* ---------------- dados do cliente: CNPJ, endereço, contato e representante ----------------
     Ficam no cadastro (cliente.fiscal) e servem para tudo: nota fiscal, boleto, contrato, laudo. */
  const cadastro = (() => {
    const dig = (s) => String(s == null ? '' : s).replace(/\D/g, '');
    const docFmt = (d) => { d = dig(d); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
    const cepFmt = (c) => { c = dig(c); return c.length === 8 ? `${c.slice(0, 5)}-${c.slice(5)}` : c; };
    function docValido(d) {
      d = dig(d);
      const calc = (b, pesos) => { const x = pesos.reduce((t, p, i) => t + Number(b[i]) * p, 0) % 11; return x < 2 ? 0 : 11 - x; };
      if (/^(\d)\1+$/.test(d)) return false;
      if (d.length === 11) {
        const c1 = (d.slice(0, 9).split('').reduce((t, n, i) => t + Number(n) * (10 - i), 0) * 10) % 11 % 10;
        const c2 = (d.slice(0, 10).split('').reduce((t, n, i) => t + Number(n) * (11 - i), 0) * 10) % 11 % 10;
        return c1 === Number(d[9]) && c2 === Number(d[10]);
      }
      if (d.length === 14) return calc(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && calc(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
      return false;
    }
    /** Endereço pelo CEP (ViaCEP), com o código IBGE do município (a nota fiscal precisa dele). */
    async function buscarCep(cep) {
      const c = dig(cep); if (c.length !== 8) return null;
      try { const r = await fetch(`https://viacep.com.br/ws/${c}/json/`); const j = await r.json(); return j && !j.erro ? { logradouro: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '', cMun: j.ibge || '' } : null; }
      catch { return null; }
    }
    const END = ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf', 'cMun'];
    function normal(f = {}) {
      const e = f.end || {}, r = f.rep || {};
      return { nome: f.nome || '', doc: dig(f.doc), email: f.email || '', fone: f.fone || '',
        end: Object.fromEntries(END.map((k) => [k, String(e[k] || '')])), rep: { nome: r.nome || '', cpf: dig(r.cpf), cargo: r.cargo || '' } };
    }
    const vazio = (f) => { const n = normal(f); return !n.doc && !n.end.logradouro && !n.end.cep && !n.rep.nome && !n.email && !n.fone; };
    /** "Rua X, 135, Sala 2, Itaigara, Salvador - BA, 41815-135" */
    function enderecoLinha(e = {}) {
      if (!e.logradouro) return '';
      return [`${e.logradouro}${e.numero ? ', ' + e.numero : ''}${e.complemento ? ', ' + e.complemento : ''}`, e.bairro, `${e.cidade || ''}${e.uf ? ' - ' + e.uf : ''}`, cepFmt(e.cep)].filter((x) => String(x || '').trim()).join(', ');
    }
    /** Os campos (data-cd) para modais e telas. */
    function camposHtml(f, { rep = true, contato = true, dis = '' } = {}) {
      const n = normal(f), e = n.end;
      const c = (k, rot, v, { cls = '', ph = '', extra = '' } = {}) => `<label class="f ${cls}"><span>${rot}</span><input class="inp" data-cd="${k}" value="${esc(v)}" placeholder="${esc(ph)}" ${extra} ${dis}></label>`;
      return `<div class="grid2 cd-campos">
        ${c('nome', 'Razão social ou nome completo', n.nome, { cls: 'span2', ph: 'Como sai na nota e no contrato' })}
        ${c('doc', 'CNPJ ou CPF', docFmt(n.doc), { extra: 'inputmode="numeric"' })}
        ${contato ? c('email', 'E-mail', n.email, { extra: 'type="email"' }) + c('fone', 'Telefone', n.fone, { extra: 'inputmode="tel"' }) : ''}
        ${c('cep', 'CEP', cepFmt(e.cep), { ph: 'Preenche o endereço', extra: 'inputmode="numeric"' })}
        ${c('logradouro', 'Logradouro', e.logradouro, { cls: contato ? 'span2' : '' })}
        ${c('numero', 'Número', e.numero)}${c('complemento', 'Complemento', e.complemento)}
        ${c('bairro', 'Bairro', e.bairro)}
        <label class="f"><span>Cidade / UF</span><span class="cd-cid"><input class="inp" data-cd="cidade" value="${esc(e.cidade)}" ${dis}><input class="inp" data-cd="uf" maxlength="2" value="${esc(e.uf)}" ${dis}></span></label>
        <input type="hidden" data-cd="cMun" value="${esc(e.cMun)}">
        ${rep ? `<div class="span2 cd-sub">Representante legal (síndico, administrador)</div>
          ${c('rep.nome', 'Nome', n.rep.nome, { ph: 'Fulano de Tal' })}${c('rep.cargo', 'Cargo', n.rep.cargo, { ph: 'síndico' })}${c('rep.cpf', 'CPF', docFmt(n.rep.cpf), { extra: 'inputmode="numeric"' })}` : ''}
      </div>`;
    }
    function ligar(el, aoMudar) {
      const cep = $('[data-cd=cep]', el); if (!cep) return;
      cep.addEventListener('change', async () => {
        const r = await buscarCep(cep.value); if (!r) return;
        ['logradouro', 'bairro', 'cidade', 'uf', 'cMun'].forEach((k) => { const x = $(`[data-cd=${k}]`, el); if (x && (k === 'cMun' || k === 'cidade' || k === 'uf' || !x.value.trim())) x.value = r[k]; });
        const n = $('[data-cd=numero]', el); if (n && !n.value) n.focus();
        if (aoMudar) aoMudar();
      });
    }
    function ler(el) {
      const v = (k) => { const x = $(`[data-cd="${k}"]`, el); return x ? x.value.trim() : ''; };
      return normal({ nome: v('nome'), doc: v('doc'), email: v('email'), fone: v('fone'),
        end: Object.assign(Object.fromEntries(END.map((k) => [k, v(k)])), { cep: dig(v('cep')), uf: v('uf').toUpperCase(), cMun: dig(v('cMun')) }),
        rep: { nome: v('rep.nome'), cpf: v('rep.cpf'), cargo: v('rep.cargo') } });
    }
    /** Marca o que está errado. Campos em branco passam: o cadastro pode ficar incompleto. */
    function checar(el, f) {
      $$('[data-cd].erro', el).forEach((x) => x.classList.remove('erro'));
      const mal = (k) => { const x = $(`[data-cd="${k}"]`, el); if (x) x.classList.add('erro'); };
      if (f.doc && !docValido(f.doc)) { mal('doc'); return 'CNPJ ou CPF inválido.'; }
      if (f.rep.cpf && !docValido(f.rep.cpf)) { mal('rep.cpf'); return 'CPF do representante inválido.'; }
      if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) { mal('email'); return 'E-mail inválido.'; }
      if (f.end.cep && f.end.cep.length !== 8) { mal('cep'); return 'O CEP tem 8 números.'; }
      return '';
    }
    return { dig, docFmt, cepFmt, docValido, buscarCep, normal, vazio, enderecoLinha, camposHtml, ligar, ler, checar };
  })();
  /** Dados do cliente para documentos (a razão social cai no nome do cadastro quando está em branco). */
  clientes.dados = (id) => { const c = clientes.get(id); if (!c) return cadastro.normal(); const f = cadastro.normal(c.fiscal || {}); if (!f.nome) f.nome = c.nome; return f; };
  /** WhatsApp do cliente (o telefone do cadastro) com a mensagem pronta. */
  /** "Olá, Maria!" com o primeiro nome do síndico ou responsável, ou só "Olá!". */
  clientes.saudacao = (id) => { const c = clientes.get(id), n = String(((c && c.fiscal && c.fiscal.rep) || {}).nome || '').trim().split(/\s+/)[0]; return n && n.length > 2 && !/^(sr|sra|dr|dra)\.?$/i.test(n) ? `Olá, ${n.charAt(0).toUpperCase() + n.slice(1).toLowerCase()}!` : 'Olá!'; };
  clientes.zap = (id, texto) => { const c = clientes.get(id); return zap(c && c.fiscal && c.fiscal.fone, texto); };
  /** Grava os dados do cliente sem perder o que não veio (ex.: o boleto não mexe no representante). */
  clientes.salvarDados = (id, f) => {
    const c = clientes.get(id); if (!c) return;
    const atual = cadastro.normal(c.fiscal || {}), novo = cadastro.normal(f);
    const fiscal = Object.assign({}, c.fiscal || {}, novo, { end: Object.assign({}, atual.end, novo.end), rep: novo.rep.nome || novo.rep.cpf ? novo.rep : atual.rep });
    const campos = { fiscal };
    if (!String(c.endereco || '').trim() && fiscal.end.logradouro) campos.endereco = cadastro.enderecoLinha(fiscal.end);
    clientes.alterar(id, campos);
  };

  /**
   * Seletor de cliente. O compromisso, a obra ou o serviço guardam só o id do cliente;
   * o endereço vem sempre do cadastro. Trocar o cliente troca o endereço junto.
   * Com outroLocal, o compromisso pode ter um local diferente só para ele.
   */
  function seletorCliente(raiz, { clienteId = '', local = '', outroLocal = false, rotulo = 'Cliente', obrigatorio = false, placeholder = 'Digite para buscar no cadastro', aoMudar = null } = {}) {
    let atual = clienteId && clientes.get(clienteId) ? clienteId : '';
    raiz.innerHTML = `<div class="seletor">
      <label class="f ${obrigatorio ? 'req' : ''}"><span>${esc(rotulo)}</span>
        <div class="sugere"><input class="inp" data-s="nome" autocomplete="off" placeholder="${esc(placeholder)}"><div class="lista-sug" hidden></div></div></label>
      <div class="sel-end" data-s="end"></div>
      <div class="sel-novo" data-s="novo" hidden>
        <label class="f"><span>Endereço do novo cliente</span><input class="inp" data-s="novoend" placeholder="Rua, número, bairro, cidade"></label>
        <div class="actions"><button type="button" class="btn sm" data-s="cancelanovo">Cancelar</button><button type="button" class="btn sm primary" data-s="salvanovo">${icone('check')}Cadastrar cliente</button></div>
      </div>
      ${outroLocal ? `<label class="chk" data-s="chkwrap"><input type="checkbox" data-s="chk"> <span>Outro local neste compromisso</span></label>
      <label class="f" data-s="localwrap" hidden><span data-s="localrot">Local</span><input class="inp" data-s="local" placeholder="Endereço ou ponto de encontro"></label>` : ''}
    </div>`;
    const q = (s) => $(`[data-s="${s}"]`, raiz);
    const inp = q('nome'), caixa = $('.lista-sug', raiz);
    const inpLocal = q('local'), chk = q('chk');
    if (atual) inp.value = clientes.nome(atual);
    if (outroLocal && local) { chk.checked = true; inpLocal.value = local; }

    function pintar() {
      const end = q('end');
      const c = atual ? clientes.get(atual) : null;
      if (c) end.innerHTML = c.endereco ? `${icone('mapa')}<span>${esc(c.endereco)}</span>` : `<span class="muted">Sem endereço no cadastro.</span> <button type="button" class="link" data-s="addend">Adicionar endereço</button>`;
      else if (inp.value.trim()) end.innerHTML = '<span class="aviso-campo">Escolha um cliente da lista ou cadastre um novo.</span>';
      else end.innerHTML = '';
      if (outroLocal) {
        q('chkwrap').hidden = !atual;
        const mostrar = !atual || chk.checked;
        q('localwrap').hidden = !mostrar;
        q('localrot').textContent = atual ? 'Local deste compromisso' : 'Local (opcional)';
      }
    }
    function escolher(id) { atual = id; inp.value = clientes.nome(id); q('novo').hidden = true; pintar(); if (aoMudar) aoMudar(id); }
    ui.sugestoes(inp, caixa, (t) => {
      const achados = clientes.buscar(t).map((c) => ({ titulo: c.nome, sub: c.endereco || 'sem endereço no cadastro', id: c.id }));
      const exato = clientes.lista().some((c) => norm(c.nome) === t);
      if (t && !exato) achados.push({ html: `${icone('mais')} Cadastrar “${esc(inp.value.trim())}”`, novo: true, cls: 'novo' });
      return achados;
    }, (it) => {
      if (it.novo) { q('novo').hidden = false; q('novoend').value = ''; q('novoend').focus(); return; }
      escolher(it.id);
    }, { enterPrimeiro: true });
    inp.addEventListener('input', () => { if (atual && inp.value !== clientes.nome(atual)) { atual = ''; if (aoMudar) aoMudar(''); } pintar(); });
    raiz.addEventListener('click', (e) => {
      const s = e.target.closest('[data-s]'); if (!s) return;
      if (s.dataset.s === 'cancelanovo') { q('novo').hidden = true; }
      if (s.dataset.s === 'salvanovo') {
        const nome = inp.value.trim();
        if (!nome) { inp.focus(); return; }
        const existe = clientes.porNome(nome);
        escolher(existe ? existe.id : clientes.criar(nome, q('novoend').value));
        ui.toast(existe ? 'Cliente já estava no cadastro.' : 'Cliente cadastrado.');
      }
      if (s.dataset.s === 'addend') editarCliente(atual, () => pintar());
    });
    if (chk) chk.addEventListener('change', () => { pintar(); if (chk.checked) inpLocal.focus(); });
    pintar();
    return {
      valor() { return { clienteId: atual, local: outroLocal && (!atual || chk.checked) ? inpLocal.value.trim() : '' }; },
      /** Retorna mensagem de erro, ou vazio se estiver tudo certo. */
      validar() {
        if (inp.value.trim() && !atual) return 'Escolha um cliente da lista ou cadastre um novo.';
        if (obrigatorio && !atual) return 'Escolha o cliente.';
        return '';
      },
      enderecoEfetivo() { const v = this.valor(); return v.local || (atual ? clientes.endereco(atual) : ''); },
      focar() { inp.focus(); },
    };
  }

  function editarCliente(id, depois) {
    const c = id ? clientes.get(id) : { nome: '', endereco: '', numero: '' };
    const f = id ? cadastro.normal(c.fiscal || {}) : cadastro.normal();
    ui.abrirModal({
      titulo: id ? 'Editar cliente' : 'Novo cliente', largo: true,
      sub: id ? 'A alteração vale para todos os sistemas que usam este cliente.' : '',
      corpo: `<div class="grid2"><label class="f req span2"><span>Nome</span><input class="inp" name="nome" value="${esc(c.nome)}" autofocus></label>
        <label class="f span2"><span>Endereço</span><input class="inp" name="endereco" value="${esc(c.endereco)}" placeholder="Rua, número, bairro, cidade"></label>
        <label class="f"><span>Nº da pasta (opcional)</span><input class="inp" name="numero" inputmode="numeric" value="${esc(c.numero || '')}" placeholder="Ex.: 231"></label>
        <p class="small muted" style="align-self:end;margin:0 0 10px">Só para quem já tem pasta no Drive. É o mesmo número da Área do cliente.</p></div>
        <details class="cd-box" ${cadastro.vazio(f) ? '' : 'open'}><summary>Dados para nota fiscal, contrato e laudo</summary>
          <p class="small muted">CNPJ, razão social, endereço e representante. Ficam no cadastro e são usados pela nota fiscal, pelo boleto e pelo contrato.</p>
          ${cadastro.camposHtml(f)}</details>`,
      aoAbrir: (el) => cadastro.ligar(el),
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Salvar', classe: 'primary', acao: (m) => {
          const nome = $('[name=nome]', m.el).value.trim();
          const endereco = $('[name=endereco]', m.el).value.trim();
          const numero = $('[name=numero]', m.el).value.replace(/\D/g, '');
          const dados = cadastro.ler(m.el);
          const erro = cadastro.checar(m.el, dados);
          if (erro) { const d = $('.cd-box', m.el); if (d) d.open = true; ui.toast(erro); return; }
          if (!nome) { $('[name=nome]', m.el).classList.add('erro'); return; }
          const outro = clientes.porNome(nome);
          if (outro && outro.id !== id) { $('[name=nome]', m.el).classList.add('erro'); ui.toast('Já existe um cliente com esse nome.'); return; }
          const comNum = clientes.porNumero(numero);
          if (comNum && comNum.id !== id) { $('[name=numero]', m.el).classList.add('erro'); ui.toast(`O número ${numero} já é de ${comNum.nome}.`); return; }
          let nid = id;
          // a razão social que era só uma cópia do nome antigo acompanha o nome novo
          if (id && nome !== c.nome && norm(dados.nome) === norm(c.nome)) dados.nome = nome;
          if (id) clientes.alterar(id, { nome, endereco, numero }); else { nid = clientes.criar(nome, endereco); if (numero) clientes.alterar(nid, { numero }); }
          if (!cadastro.vazio(dados) || (id && !cadastro.vazio(c.fiscal || {}))) {
            if (!dados.nome) dados.nome = nome;
            clientes.alterar(nid, { fiscal: Object.assign({}, clientes.get(nid).fiscal || {}, dados) });
            if (!endereco && dados.end.logradouro) clientes.alterar(nid, { endereco: cadastro.enderecoLinha(dados.end) });
          }
          m.fechar();
          ui.toast(id ? 'Cliente atualizado.' : 'Cliente cadastrado.');
          if (depois) depois(nid);
        },
      }],
    });
  }

  /* ---------------- módulos, navegação e estrutura ---------------- */
  const modulos = [];
  const buscadores = [];
  function modulo(def) { modulos.push(def); if (def.buscar) buscadores.push(def.buscar); }
  const modPor = (id) => modulos.find((m) => m.id === id);
  const PRINCIPAIS = ['agenda', 'clientes', 'obras'];
  const naBarra = () => (kvLocal.get('barra') || PRINCIPAIS).filter((id) => modPor(id) && modPor(id).sistema);

  let rotaAtual = { mod: 'inicio', partes: [], params: {} };
  function lerRota() {
    const h = location.hash.replace(/^#\/?/, '');
    const [caminho, qs] = h.split('?');
    const partes = caminho.split('/').filter(Boolean).map(decodeURIComponent);
    const params = Object.fromEntries(new URLSearchParams(qs || ''));
    const mod = partes.shift() || 'inicio';
    return { mod: modPor(mod) ? mod : 'inicio', partes, params };
  }
  const ir = (rota) => { if (location.hash === rota) desenhar(); else location.hash = rota; };

  function shell() {
    const app = $('#app');
    const sistemas = modulos.filter((m) => m.sistema);
    const barra = naBarra();
    app.innerHTML = `<div class="shell">
      <aside class="lateral">
        <a class="lat-logo" href="#/inicio"><img src="img/logo.png?v=${VERSAO}" alt="Souza Engenharia"></a>
        <button class="lat-busca" data-a="sis-busca" type="button">${icone('busca')}<span>Buscar</span><kbd>Ctrl K</kbd></button>
        <nav class="lat-nav" aria-label="Sistemas">
          <a href="#/inicio" data-nav="inicio">${icone('inicio')}<span>Início</span></a>
          ${sistemas.map((m) => `<a href="#/${m.id}" data-nav="${m.id}">${icone(m.icone)}<span>${esc(m.nome)}</span></a>`).join('')}
          <div class="lat-div"></div>
          <a href="#/sistemas" data-nav="sistemas">${icone('sistemas')}<span>Sistemas</span></a>
        </nav>
        <div class="lat-pe">
          <a href="#/configuracoes" data-nav="configuracoes">${icone('config')}<span>Configurações</span></a>
          <button class="syncstate" data-sync="linha" type="button"></button>
        </div>
      </aside>
      <header class="topo-cel">
        <a href="#/inicio" class="topo-logo"><img src="img/logo.png?v=${VERSAO}" alt="Souza Engenharia"></a>
        <div class="topo-acoes"><button class="btn icon" data-a="sis-busca" aria-label="Buscar">${icone('busca')}</button><button data-sync="ponto" type="button" aria-label="Sincronização"></button></div>
      </header>
      <main id="conteudo" tabindex="-1"></main>
      <nav class="barra" aria-label="Sistemas">
        <a href="#/inicio" data-nav="inicio">${icone('inicio')}<span>Início</span></a>
        ${barra.map((id) => `<a href="#/${id}" data-nav="${id}">${icone(modPor(id).icone)}<span>${esc(modPor(id).nome)}</span></a>`).join('')}
        <a href="#/sistemas" data-nav="sistemas">${icone('sistemas')}<span>Sistemas</span></a>
      </nav>
    </div>`;
    atualizarIndicador();
  }

  let _redesenhar = false;
  function digitando() {
    const a = document.activeElement;
    return a && $('#conteudo') && $('#conteudo').contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  }
  function redesenharSePendente() { if (_redesenhar && !pilha.length && !digitando()) { _redesenhar = false; desenhar(true); } }
  document.addEventListener('focusout', () => setTimeout(redesenharSePendente, 50));

  function desenhar(manterScroll = false) {
    const main = $('#conteudo');
    if (!main) return;
    const nova = lerRota();
    const mudouMod = nova.mod !== rotaAtual.mod;
    rotaAtual = nova;
    $$('[data-nav]').forEach((a) => a.classList.toggle('ativo', a.dataset.nav === nova.mod));
    document.body.dataset.mod = nova.mod;
    const y = window.scrollY;
    const m = modPor(nova.mod);
    try { m.render(main, nova.partes, nova.params); }
    catch (e) { console.error(e); anotarErro('Tela não abriu: ' + e.message, String(e.stack || '').split('\n').slice(1, 3).join(' | ')); main.innerHTML = `<div class="empty"><b>Não foi possível abrir esta tela</b>${esc(e.message)}<p class="actions" style="justify-content:center;margin-top:14px"><button class="btn" data-a="sis-recarregar">${icone('atualizar')}Recarregar</button><button class="btn ghost" data-a="sis-diagnostico">${icone('copiar')}Copiar diagnóstico</button></p></div>`; }
    if (manterScroll && !mudouMod) window.scrollTo(0, y);
    else if (mudouMod) window.scrollTo(0, 0);
    document.title = (m.nome && nova.mod !== 'inicio' ? m.nome + ' · ' : '') + 'Souza Engenharia';
  }
  window.addEventListener('hashchange', () => { _redesenhar = false; desenhar(); });
  store.ouvir(({ origem }) => {
    if (origem !== 'remoto' || !$('#conteudo')) return;
    if (pilha.length || digitando() || document.body.classList.contains('ag-arr')) { _redesenhar = true; return; }
    desenhar(true);
  });

  /* ---------------- login ---------------- */
  function telaLogin(msgErro = '', loginAnterior = '') {
    const precisaProjeto = !S.sb;
    $('#app').innerHTML = `<div class="login"><div class="login-box">
      <img src="img/logo.png?v=${VERSAO}" alt="Souza Engenharia" class="login-logo">
      <form class="card" id="form-login" onsubmit="return false"><div class="bd">
        <h1>Entrar</h1>
        <p class="muted small">${precisaProjeto ? 'Primeiro acesso neste aparelho: informe o projeto do Supabase e o seu login.' : 'Entre com o usuário e o código de acesso que a Souza Engenharia enviou, ou com o seu e-mail e senha.'}</p>
        ${precisaProjeto ? `<label class="f"><span>Endereço do projeto (Project URL)</span><input class="inp" id="lg-url" placeholder="https://xxxxxxxx.supabase.co" autocapitalize="off" spellcheck="false"></label>
        <label class="f"><span>Chave pública (publishable ou anon)</span><input class="inp" id="lg-chave" autocapitalize="off" spellcheck="false"></label>` : ''}
        <label class="f"><span>Usuário ou e-mail</span><input class="inp" id="lg-email" autocomplete="username" autocapitalize="off" autocorrect="off" spellcheck="false" value="${esc(loginAnterior)}"></label>
        <label class="f"><span>Senha ou código de acesso</span><input class="inp" type="password" id="lg-senha" autocomplete="current-password"></label>
        ${msgErro ? `<p class="aviso-campo">${esc(msgErro)}</p>` : ''}
        <button class="btn primary grande" type="submit" id="lg-entrar">Entrar</button>
      </div></form>
      <p class="tiny muted" style="text-align:center">Versão ${VERSAO}</p>
    </div></div>`;
    $('#form-login').addEventListener('submit', async () => {
      const b = $('#lg-entrar'); b.disabled = true; b.textContent = 'Entrando…';
      try {
        if (precisaProjeto) {
          const url = $('#lg-url').value.trim().replace(/\/+$/, ''), chave = $('#lg-chave').value.trim();
          if (!/^https?:\/\//.test(url) || !chave) throw new Error('Informe o endereço do projeto e a chave pública.');
          S.sb = { url, chave };
          await kv.set('supabase', S.sb);
        }
        const login = $('#lg-email').value.trim(), senha = $('#lg-senha').value;
        if (!login || !senha) throw new Error(login ? 'Informe a senha.' : 'Informe o usuário ou o e-mail.');
        if (!login.includes('@') && !window.RDOB) await carregado; // o resto do sistema ainda está baixando
        if (!login.includes('@') && window.RDOB) { await entrarPortal(login, senha); return; }
        await entrar(login, senha);
        await carregado;
        await conectarRdo(login, senha);
        await abrirSistema();
      } catch (e) {
        const l = $('#lg-email') ? $('#lg-email').value.trim() : '';
        if (precisaProjeto && !S.sessao) { S.sb = null; await kv.del('supabase'); }
        telaLogin(e.message, l);
      }
    });
    if (loginAnterior && !precisaProjeto) setTimeout(() => { const s = $('#lg-senha'); if (s) s.focus(); }, 30);
  }

  /* ---------------- início ---------------- */
  async function abrirSistema() {
    await store.carregar();
    shell();
    desenhar();
    sync.agora();
    setTimeout(() => { if (window.SisBackup) window.SisBackup.automatico(); }, 4000);
  }
  /* Primeira visita neste aparelho: o login aparece assim que o núcleo chega,
     e o resto do sistema termina de baixar enquanto a pessoa digita. */
  let tudoPronto, iniciou = false, adiantado = false;
  const carregado = new Promise((ok) => { tudoPronto = ok; });
  async function adiantarLogin() {
    const c = window.SOUZA_CONFIG || {};
    if (!c.supabaseUrl || !c.supabaseChave || !window.indexedDB || !indexedDB.databases) return;
    const bancos = await indexedDB.databases().catch(() => null);
    if (!bancos || iniciou || bancos.some((b) => /^souza-/.test(b.name || ''))) return; // aparelho conhecido: iniciar() decide para onde vai
    S.sb = { url: c.supabaseUrl.replace(/\/+$/, ''), chave: c.supabaseChave };
    adiantado = true;
    telaLogin();
  }
  async function iniciar() {
    iniciou = true; tudoPronto();
    if (adiantado) return; // o login já está na tela
    const c = window.SOUZA_CONFIG || {};
    S.sb = c.supabaseUrl && c.supabaseChave ? { url: c.supabaseUrl.replace(/\/+$/, ''), chave: c.supabaseChave } : (await kv.get('supabase')) || null;
    S.sessao = (await kv.get('sessao')) || null;
    if (!S.sb || !S.sessao) {
      // cliente ou equipe já conectados neste aparelho: vão direto para o portal
      if (window.RDOB) {
        try { await window.RDOB.iniciar(); if (window.RDOB.conectado() && window.RDOB.eu() && window.RDOB.perfil() && window.RDOB.perfil() !== 'master') { location.replace('rdo/'); return; } } catch { /* segue para o login */ }
      }
      telaLogin(); return;
    }
    await abrirSistema();
  }

  /* ---------------- registro de erros (só neste aparelho) ---------------- */
  /** Guarda os últimos erros, sem dados de cliente, para eu conseguir achar o defeito quando você avisar. */
  function anotarErro(msg, onde = '') {
    const m = String(msg || 'erro').replace(/\s+/g, ' ').slice(0, 220); if (/ResizeObserver|Failed to fetch|NetworkError|Load failed|AbortError/i.test(m)) return;
    const l = kvLocal.get('erros', []), ant = l[0];
    if (ant && ant.msg === m) { ant.n = (ant.n || 1) + 1; ant.em = new Date().toISOString(); } else l.unshift({ em: new Date().toISOString(), v: VERSAO, tela: String(location.hash).split('?')[0].slice(0, 80), msg: m, onde: String(onde || '').replace(/https?:\/\/[^/]+\//g, '').slice(0, 160) });
    kvLocal.set('erros', l.slice(0, 30));
  }
  window.addEventListener('error', (e) => { if (e.message) anotarErro(e.message, e.error && e.error.stack ? String(e.error.stack).split('\n').slice(1, 3).join(' | ') : `${e.filename || ''}:${e.lineno || ''}`); });
  window.addEventListener('unhandledrejection', (e) => { const r = e.reason; if (r) anotarErro(r.message || r, r.stack ? String(r.stack).split('\n').slice(1, 3).join(' | ') : ''); });
  /** Texto para colar na conversa quando algo der errado. */
  function diagnostico() {
    const i = sync.info(), B = window.RDOB, k = window.SisBackup ? window.SisBackup.situacao() : null, l = kvLocal.get('erros', []);
    const h = (d) => (d ? new Date(d).toLocaleString('pt-BR') : 'nunca');
    return [`Sistema Souza Engenharia ${VERSAO}`, `Aparelho: ${navigator.userAgent}`, `Tela: ${innerWidth}x${innerHeight}${matchMedia('(display-mode: standalone)').matches ? ', instalado' : ', no navegador'}`,
      `Internet: ${navigator.onLine ? 'sim' : 'não'}. Última sincronização: ${h(i.ultima)}. Na fila: ${i.pendentes}${i.erro ? `. Erro: ${i.erro}` : ''}`,
      B && B.pronto ? `Diário: ${B.pronto() && B.conectado() ? `conectado, última ${h(B.ultima())}, na fila ${B.pendentes()}` : 'não conectado'}` : '',
      k && k.tem ? `Backup: ${k.dias === null ? 'nunca' : `há ${k.dias} dias`} (${k.status || 'sem situação'})` : 'Backup: sem pasta neste aparelho',
      `Registros: ${store.tamanhos().map((t) => `${t.t} ${t.n}`).join(', ')}`,
      l.length ? `\nÚltimos erros:\n${l.map((x) => `${h(x.em)} | ${x.v} | ${x.tela} | ${x.msg}${x.n > 1 ? ` (${x.n}x)` : ''}${x.onde ? ` | ${x.onde}` : ''}`).join('\n')}` : '\nNenhum erro registrado.'].filter(Boolean).join('\n');
  }

  /* ---------------- versão nova ---------------- */
  /** Grava o que ainda está sendo digitado e recarrega. */
  async function recarregar() {
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    ['pagehide', 'beforeunload'].forEach((ev) => window.dispatchEvent(new Event(ev)));
    await new Promise((ok) => setTimeout(ok, 350));
    try { await _filaIdb; } catch (e) { /* segue */ }
    location.reload();
  }
  /** Registra a cópia do sistema no aparelho e avisa quando sai uma versão nova, sem precisar fechar e abrir. */
  function versaoNova(arquivo, mostrar = () => true) {
    const sw = navigator.serviceWorker, tinha = !!sw.controller;
    let avisou = false;
    sw.addEventListener('controllerchange', async () => {
      if (!tinha || avisou || !mostrar()) return; // primeira instalação neste aparelho
      // a página já veio na versão nova (abriu com internet): não há o que atualizar
      const maior = (x, y) => { const p = x.split('.').map(Number), q = y.split('.').map(Number); for (let i = 0; i < 3; i++) if ((p[i] || 0) !== (q[i] || 0)) return (p[i] || 0) > (q[i] || 0); return false; };
      const ks = await caches.keys().catch(() => []);
      if (avisou || !ks.some((k) => /^souza-\d/.test(k) && maior(k.slice(6), VERSAO))) return;
      avisou = true;
      const b = document.createElement('div');
      b.className = 'nova-versao'; b.setAttribute('role', 'status');
      b.innerHTML = '<span>Saiu uma versão nova do sistema.</span><button type="button">Atualizar agora</button>';
      b.querySelector('button').addEventListener('click', (e) => {
        if (pilha.length) { ui.toast('Salve ou feche a janela aberta antes de atualizar.'); return; }
        e.currentTarget.disabled = true; recarregar();
      });
      document.body.appendChild(b);
    });
    sw.register(arquivo).then((r) => {
      if (!r) return; // navegador que não guarda a cópia
      let ultima = Date.now();
      const conferir = () => { if (document.visibilityState === 'visible' && navigator.onLine && Date.now() - ultima > 20 * 60000) { ultima = Date.now(); r.update().catch(() => {}); } };
      document.addEventListener('visibilitychange', conferir);
      setInterval(conferir, 5 * 60000);
    }).catch(() => {});
  }
  /** Página de uma versão com arquivos de outra (publicação pela metade): baixa os arquivos de novo e reabre, uma vez só. */
  async function conferirVersao(pagina) {
    if (pagina === VERSAO) { try { sessionStorage.removeItem('souza-versao'); } catch (e) { /* sem sessão */ } return true; }
    try {
      if (!navigator.onLine || sessionStorage.getItem('souza-versao') === pagina) return true; // já tentou: segue com o que tem
      sessionStorage.setItem('souza-versao', pagina);
      const urls = $$('script[src*="?v="], link[href*="?v="]', document).map((x) => x.src || x.href);
      for (const k of await caches.keys()) { const c = await caches.open(k); await Promise.all(urls.map((u) => c.delete(u))); }
      await Promise.all(urls.map((u) => fetch(u, { cache: 'reload' })));
    } catch (e) { return true; }
    location.reload();
    return false;
  }

  /* ---------------- mudança de endereço ---------------- */
  /** Roda no endereço antigo: envia o que só existe neste aparelho (alterações e fotos do diário)
      e depois leva para o endereço novo, no mesmo caminho. */
  async function mudar(destino) {
    const base = destino.replace(/\/*$/, '/');
    const ir = () => location.replace(base + location.pathname.replace(/^\/+/, '') + location.search + location.hash);
    const B = window.RDOB;
    let principal = false, rdo = false;
    try {
      const c = window.SOUZA_CONFIG || {};
      S.sb = c.supabaseUrl && c.supabaseChave ? { url: c.supabaseUrl.replace(/\/+$/, ''), chave: c.supabaseChave } : (await kv.get('supabase')) || null;
      S.sessao = (await kv.get('sessao')) || null;
      if (S.sb && S.sessao) { await store.carregar(); principal = true; }
      if (B) { await B.iniciar(); rdo = B.conectado(); }
    } catch (e) { console.error(e); }
    const falta = () => {
      const f = rdo ? B.fotos.contagem() : { enviar: 0, erro: null };
      return { reg: (principal ? pend.size : 0) + (rdo ? B.pendentes() : 0), fotos: f.enviar, erro: S.erroSync || f.erro || '' };
    };
    let f = falta();
    if (!f.reg && !f.fotos) { ir(); return; }
    const logo = (window.SOUZA_RAIZ || '') + 'img/logo.png';
    const pintar = (rodadas) => {
      const itens = [f.reg ? `${f.reg} ${f.reg === 1 ? 'alteração' : 'alterações'}` : '', f.fotos ? `${f.fotos} ${f.fotos === 1 ? 'foto' : 'fotos'} do Diário de obra` : ''].filter(Boolean).join(' e ');
      $('#app').innerHTML = `<div class="login"><div class="login-box"><img src="${esc(logo)}" alt="Souza Engenharia" class="login-logo">
        <div class="card"><div class="bd"><h1>O sistema mudou de endereço</h1>
        <p class="muted" style="margin:8px 0 14px">Agora é ${esc(new URL(base).host)}. Antes de ir, este aparelho está enviando o que ainda não tinha subido. Deixe esta tela aberta.</p>
        <p style="margin:0 0 10px"><b>Falta enviar: ${itens}</b></p>
        ${!navigator.onLine ? '<p class="aviso-campo" style="margin:0 0 10px">Sem internet agora. O envio continua sozinho quando a conexão voltar.</p>' : ''}
        ${rodadas >= 3 && f.erro ? `<p class="aviso-campo" style="margin:0 0 10px">${esc(String(f.erro).slice(0, 200))}</p>` : ''}
        ${rodadas >= 3 ? `<button class="btn" type="button" id="mud-ir" style="margin-top:6px">Ir para o endereço novo assim mesmo</button>
          <p class="tiny muted">O que não subiu continua guardado neste aparelho e volta a ser enviado sempre que este endereço antigo for aberto.</p>` : ''}
        </div></div></div></div>`;
      const b = $('#mud-ir'); if (b) b.addEventListener('click', ir);
    };
    for (let rodadas = 0; ; rodadas++) {
      pintar(rodadas);
      try {
        if (principal) await sync.agora();
        if (rdo) { await B.sync.agora(); await B.fotos.processar(); }
      } catch (e) { console.error(e); }
      f = falta();
      if (!f.reg && !f.fotos) { ir(); return; }
      await new Promise((r) => setTimeout(r, 6000));
    }
  }

  /* ---------------- cadastro da empresa ----------------
     Um registro só (comercial, "cfg-empresa"). Orçamentos, contratos, obras, notas e boletos leem daqui;
     o Diário recebe uma cópia, porque a equipe e os clientes não enxergam este banco. */
  const EMPRESA_PADRAO = {
    nome: 'Souza Engenharia', razao: 'BRENO ROCHA SOUZA ENGENHARIA CIVIL', cnpj: '49.885.935/0001-91',
    endereco: 'Avenida Tancredo Neves, 1189, Edf. Guimarães Trade, Sala 1603, Caminho das Árvores, CEP 41.820-020, Salvador/BA', cidade: 'Salvador',
    telefone: '(71) 99723-7168', email: 'obras@souzaengenharia.com', site: 'www.souzaengenharia.com', pix: '49.885.935/0001-91', banco: 'Inter Empresas',
    responsavel: 'Eng. Breno Rocha Souza', cargo: 'Engenheiro Responsável', cargoOrc: 'Diretor da Souza Engenharia', registro: 'CREA-BA 052098151-0',
  };
  const empresa = {
    PADRAO: EMPRESA_PADRAO,
    salva: () => !!store.get('comercial', 'cfg-empresa'),
    dados: () => { const r = store.get('comercial', 'cfg-empresa'); return Object.assign({}, EMPRESA_PADRAO, (r && r.dados) || {}); },
    salvar: (d) => store.salvar('comercial', 'cfg-empresa', 'config-empresa', Object.assign(empresa.dados(), d)),
    contato: () => { const e = empresa.dados(); return [e.telefone, e.email, e.site].filter(Boolean).join(' · '); },
    rodape: () => { const e = empresa.dados(); return [e.nome, e.cnpj ? 'CNPJ ' + e.cnpj : '', empresa.contato()].filter(Boolean).join(' · '); },
  };

  return {
    VERSAO, TABELAS, mudar,
    util: { depoisDaLinha, MOTIVO_PULADO, compararBackup, $, $$, esc, norm, r2, emParcelas, parteDe, brl, brl0, uid, idCurto, p2, isoData, hojeISO, deISO, somaDias, segundaDe, MESES, MESES_LONGOS, DIAS, DIAS_LONGOS, dataBR, dataCurta, dataLonga, diasDesde, minutos, hhmm, duracaoTexto, kvLocal, zap, cmpNome, casa, igual, mesclar, depoisDe, jsonSeguro, emLotes, enviarLote, enviarConferindo },
    icone, ICONES, kv, store, sync, ui, acoes, clientes, empresa, usosCli, seletorCliente, editarCliente, funcao, cadastro,
    /** Senha do login, se o Diário de obra não abriu com ela (para igualar as duas uma vez). Lida uma vez só. */
    senhaDoLogin: () => { const s = senhaLogin; senhaLogin = null; return s; },
    modulo, modulos, modPor, naBarra, PRINCIPAIS, ir, desenhar, shell, sair, buscadores, iniciar, adiantarLogin, versaoNova, conferirVersao, recarregar, anotarErro, diagnostico,
    rota: () => rotaAtual,
    /** Registra o aviso de outro banco no indicador de sincronização (estado() devolve null quando está tudo certo). */
    syncExtra(estado, acao) { syncExtra.estado = estado; syncExtra.acao = acao; atualizarIndicador(); },
    repintarSync: () => atualizarIndicador(),
  };
})();
