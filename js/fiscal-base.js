'use strict';
/* =========================================================
   Fiscalização de obras: o que o sistema (master) e o portal
   (construtora e condomínio) usam igual. As unidades saem do
   cadastro da obra (torres, andares, apartamentos por andar e
   as exceções); a situação de cada ocorrência sai do histórico
   (ninguém altera o que o outro escreveu, só acrescenta).
   ========================================================= */
window.Fiscal = (function () {
  const R = window.RDO;
  const { esc, dataBR } = R;
  const p2 = (n) => String(n).padStart(2, '0');
  const p3 = (n) => String(n || 0).padStart(3, '0');
  /** "10/12/2026 às 10:32" (hora do aparelho de quem vê). */
  const dataHora = (iso) => { if (!iso) return ''; const d = new Date(iso); return isNaN(d) ? '' : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} às ${p2(d.getHours())}:${p2(d.getMinutes())}`; };

  const ICO = (path) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
  const IC = {
    prancheta: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
    obs: '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/>',
    check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
    selo: '<circle cx="12" cy="10" r="6"/><path d="m9 15.5-1.5 5.5 4.5-2.5 4.5 2.5-1.5-5.5"/>',
    reabrir: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
    abrir: '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    foto: '<path d="M4 8a2 2 0 0 1 2-2h1.5l1.5-2h6l1.5 2H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z"/><circle cx="12" cy="13" r="3.5"/>',
    visita: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5.5h4V20"/>',
    predio: '<path d="M3 21h18M9 8h1M9 12h1M9 16h1M14 8h1M14 12h1M14 16h1"/><path d="M5 21V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16"/>',
  };

  /* ---------------- situação ---------------- */
  // etapas: aberta → visita feita → concluída (construtora ou fiscalização) → baixa (só a fiscalização).
  // Os nomes internos continuam: "corrigida" é a conclusão e "encerrada" é a baixa.
  const SIT = {
    aberta: { rot: 'Aberta', cls: 'fs-aberta' },
    visita: { rot: 'Visita feita', cls: 'fs-visita' },
    corrigida: { rot: 'Concluída, aguardando a baixa', curto: 'Aguardando baixa', cls: 'fs-corrigida' },
    encerrada: { rot: 'Baixa dada', curto: 'Baixada', cls: 'fs-encerrada' },
  };
  const ETAPAS = [['aberta', 'Aberta'], ['visita', 'Visita feita'], ['corrigida', 'Concluída'], ['encerrada', 'Baixa da fiscalização']];
  const PERFIL = { construtora: 'Construtora', condominio: 'Condomínio', master: 'Fiscalização' };
  const ehSituacao = (a) => a === 'visita' || a === 'corrigida' || a === 'encerrada' || a === 'reaberta';
  const ordemEm = (a, b) => String(a.em || '').localeCompare(String(b.em || ''));
  /** Histórico de uma ocorrência, do mais antigo para o mais novo. */
  const movsDe = (movs, ocId) => (movs || []).filter((m) => m.ocorrencia === ocId).sort(ordemEm);
  /** Situação atual pelo histórico. Reaberta volta para "visita feita" (se já houve visita) ou para "aberta". */
  function situacao(ms) {
    let s = 'aberta', ult = null, reaberta = false, visitou = false;
    const marca = {};
    (ms || []).forEach((m) => {
      if (!ehSituacao(m.acao)) return;
      if (m.acao === 'visita') visitou = true;
      if (m.acao === 'reaberta') { s = visitou ? 'visita' : 'aberta'; reaberta = true; delete marca.corrigida; delete marca.encerrada; }
      else { s = m.acao; reaberta = false; marca[m.acao] = m; }
      ult = m;
    });
    return { sit: s, mov: ult, reaberta, marca };
  }
  const chipSit = (s, curto) => `<span class="fs-chip ${SIT[s].cls}">${esc(curto && SIT[s].curto ? SIT[s].curto : SIT[s].rot)}</span>`;

  /* ---------------- unidades ---------------- */
  const letra = (i) => String.fromCharCode(65 + (i % 26));
  const torresDe = (o) => ((o.torres && o.torres.length) ? o.torres : [{ id: 't1', nome: '' }]);
  /** Número do apartamento: andar e posição (301, 302…); no térreo (andar 0), 01, 02… */
  const numApto = (andar, i) => (andar === 0 ? p2(i) : String(andar * 100 + i));
  /** Quantos apartamentos tem um andar: a exceção da torre, a exceção de todas ou o padrão. */
  function aptosNoAndar(o, torreId, andar) {
    const exc = o.excecoes || [];
    const e = exc.find((x) => +x.andar === andar && x.torre === torreId) || exc.find((x) => +x.andar === andar && !x.torre);
    return Math.max(0, e ? +e.aptos || 0 : +o.aptos || 0);
  }
  const andaresDe = (o) => { const ini = Number.isFinite(+o.primeiroAndar) && o.primeiroAndar !== '' ? +o.primeiroAndar : 1; const n = Math.max(0, +o.andares || 0); return Array.from({ length: n }, (_, k) => ini + k); };
  /** Todas as unidades da obra, na ordem: torre, andar, apartamento; depois as extras. */
  function unidades(o) {
    const ts = torresDe(o), varias = ts.length > 1, out = [];
    ts.forEach((t) => {
      andaresDe(o).forEach((a) => {
        for (let i = 1; i <= aptosNoAndar(o, t.id, a); i++) {
          const num = numApto(a, i);
          out.push({ id: `${t.id}|${num}`, torre: t.id, torreNome: varias ? t.nome : '', andar: a, num, rot: `Apto ${num}${varias ? ` · ${t.nome}` : ''}` });
        }
      });
    });
    (o.extras || []).forEach((nome) => out.push({ id: 'x|' + nome, torre: '', torreNome: '', andar: null, num: nome, rot: nome, extra: true }));
    return out;
  }
  /** Nome da unidade pelo id (mesmo que ela tenha saído do cadastro depois). */
  function nomeUnidade(o, id) {
    const u = unidades(o).find((x) => x.id === id);
    if (u) return u.rot;
    const [t, n] = String(id || '').split('|');
    if (t === 'x') return n;
    const tr = torresDe(o).find((x) => x.id === t);
    return `Apto ${n}${tr && torresDe(o).length > 1 ? ` · ${tr.nome}` : ''}`;
  }

  /* ---------------- fotos ---------------- */
  // no Drive: miniatura pelo id (a pasta da obra fica "qualquer pessoa com o link"); ainda no Storage: o endereço público
  const fotoSrc = (f) => (f.drive ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.drive)}&sz=w1200` : f.path && window.RDOB ? window.RDOB.urlPublica(f.path) : f.url || '');
  const fotoAbrir = (f) => (f.drive ? `https://drive.google.com/file/d/${encodeURIComponent(f.drive)}/view` : fotoSrc(f));
  const htmlFotos = (fotos, { remover = false } = {}) => (fotos && fotos.length ? `<div class="fs-fotos">${fotos.map((f) => `<a class="fs-foto" href="${esc(fotoAbrir(f))}" target="_blank" rel="noopener"><img src="${esc(fotoSrc(f))}" alt="Foto" loading="lazy" referrerpolicy="no-referrer">${remover ? `<button type="button" class="fs-foto-x" data-foto="${esc(f.id)}" aria-label="Tirar a foto">×</button>` : ''}</a>`).join('')}</div>` : '');

  /* ---------------- histórico ---------------- */
  const autor = (m) => (m.perfil === 'master' ? `${m.nome || 'Fiscalização'}` : `${m.nome || PERFIL[m.perfil] || ''}${m.empresa ? ` · ${m.empresa}` : ''}`);
  const ACOES = {
    obs: { ic: 'obs', tit: 'Observação' },
    visita: { ic: 'visita', tit: 'Visita feita' },
    corrigida: { ic: 'check', tit: 'Concluída' },
    encerrada: { ic: 'selo', tit: 'Baixa da fiscalização' },
    reaberta: { ic: 'reabrir', tit: 'Conclusão não aprovada, ocorrência reaberta' },
  };
  const assinado = (m) => `Assinado por <b>${esc(m.assinatura)}</b>${m.perfil !== 'master' ? ` (${esc(m.empresa || PERFIL[m.perfil] || '')})` : ''} em ${esc(dataHora(m.em))}`;
  /** Faixa com as 4 etapas: quem marcou e quando. */
  function htmlEtapas(oc, ms) {
    const s = situacao(ms), ordem = ETAPAS.map((e) => e[0]), atual = ordem.indexOf(s.sit);
    return `<ol class="fs-etapas">${ETAPAS.map(([k, rot], i) => {
      const feita = i <= atual, m = k === 'aberta' ? null : s.marca[k];
      const quem = k === 'aberta' ? `${esc(dataBR(oc.data))}${oc.abertaPor ? ` · ${esc(oc.abertaPor)}` : ''}`
        : feita && m ? `${esc(dataHora(m.em))}<br>${esc(m.assinatura || m.nome || '')}${m.perfil && m.perfil !== 'master' ? ` · ${esc(m.empresa || PERFIL[m.perfil])}` : ''}` : '';
      return `<li class="fs-et ${feita ? 'feita' : ''} ${i === atual ? 'atual' : ''}"><span class="fs-et-b">${feita ? ICO(IC.check) : i + 1}</span><span class="fs-et-t"><b>${rot}</b>${quem ? `<small>${quem}</small>` : ''}</span></li>`;
    }).join('')}</ol>${s.reaberta ? `<p class="fs-et-re">${ICO(IC.reabrir)}Reaberta em ${esc(dataHora(s.mov.em))}: a conclusão não foi aprovada.</p>` : ''}`;
  }
  /** Linha do tempo: a abertura e cada registro, com a assinatura de quem marcou a situação. */
  function htmlHistorico(oc, ms) {
    const ab = `<li class="fs-ev fs-ev-abre"><span class="fs-ev-ic">${ICO(IC.abrir)}</span><div class="fs-ev-c">
        <div class="fs-ev-h"><b>Ocorrência aberta</b><span>${esc(oc.abertaPor || 'Fiscalização')} · ${esc(dataBR(oc.data) || dataHora(oc.criadoEm))}</span></div></div></li>`;
    return `<ol class="fs-hist">${ab}${(ms || []).map((m) => {
      const a = ACOES[m.acao] || ACOES.obs;
      const ass = (m.acao === 'visita' || m.acao === 'corrigida' || m.acao === 'encerrada') && m.assinatura
        ? `<div class="fs-ass">${ICO(IC.selo)}<span>${assinado(m)}</span></div>` : '';
      const dv = m.acao === 'visita' && m.dataVisita ? `<p class="fs-ev-t">Visita em ${esc(dataBR(m.dataVisita))}.</p>` : '';
      return `<li class="fs-ev fs-ev-${esc(m.acao)} fs-p-${esc(m.perfil || '')}"><span class="fs-ev-ic">${ICO(IC[a.ic])}</span><div class="fs-ev-c">
        <div class="fs-ev-h"><b>${a.tit}</b><span>${esc(autor(m))} · ${esc(dataHora(m.em))}</span></div>
        ${dv}${m.texto ? `<p class="fs-ev-t">${esc(m.texto)}</p>` : ''}${htmlFotos(m.fotos)}${ass}</div></li>`;
    }).join('')}</ol>`;
  }

  /* ---------------- mapa das unidades ---------------- */
  /** Situação que pinta a unidade: aberta pesa mais que aguardando vistoria, que pesa mais que encerrada. */
  function resumoUnidades(ocs, movs) {
    const PESO = { aberta: 4, visita: 3, corrigida: 2, encerrada: 1 };
    const m = new Map();
    (ocs || []).forEach((c) => {
      const s = situacao(movsDe(movs, c.id)).sit;
      const r = m.get(c.unidade) || { n: 0, abertas: 0, sit: null };
      r.n++; if (s !== 'encerrada') r.abertas++;
      if (!r.sit || PESO[s] > PESO[r.sit]) r.sit = s;
      m.set(c.unidade, r);
    });
    return m;
  }
  /** Torres em blocos, andares de cima para baixo, uma célula por apartamento. */
  function htmlMapa(o, ocs, movs, { attr = () => '' } = {}) {
    const res = resumoUnidades(ocs, movs);
    const us = unidades(o), ts = torresDe(o);
    const cel = (u) => { const r = res.get(u.id); return `<button type="button" class="fs-u ${r ? 'fs-u-' + r.sit : ''}" ${attr(u)} title="${esc(u.rot)}${r ? `: ${r.n} ${r.n === 1 ? 'ocorrência' : 'ocorrências'}` : ''}"><span>${esc(u.num)}</span>${r && r.abertas ? `<i>${r.abertas}</i>` : ''}</button>`; };
    const blocos = ts.map((t) => {
      const andares = andaresDe(o).slice().reverse().map((a) => {
        const daqui = us.filter((u) => u.torre === t.id && u.andar === a);
        return daqui.length ? `<div class="fs-andar"><span class="fs-and-n">${a === 0 ? 'Térreo' : a + 'º'}</span><div class="fs-and-u">${daqui.map(cel).join('')}</div></div>` : '';
      }).join('');
      return `<div class="fs-torre">${ts.length > 1 ? `<h4>${esc(t.nome)}</h4>` : ''}${andares || '<p class="small muted">Sem apartamentos.</p>'}</div>`;
    }).join('');
    const ex = us.filter((u) => u.extra);
    return `<div class="fs-mapa">${blocos}${ex.length ? `<div class="fs-torre fs-extras"><h4>Outras unidades</h4><div class="fs-and-u">${ex.map(cel).join('')}</div></div>` : ''}</div>
      <div class="fs-leg"><span><i class="fs-u-aberta"></i>Aberta</span><span><i class="fs-u-visita"></i>Visita feita</span><span><i class="fs-u-corrigida"></i>Aguardando baixa</span><span><i class="fs-u-encerrada"></i>Baixada</span><span><i></i>Sem ocorrência</span></div>`;
  }

  /** Contagem por situação. */
  function contagem(ocs, movs) {
    const c = { aberta: 0, visita: 0, corrigida: 0, encerrada: 0, total: (ocs || []).length };
    (ocs || []).forEach((o) => { c[situacao(movsDe(movs, o.id)).sit]++; });
    return c;
  }
  const ultimaAtividade = (oc, ms) => (ms && ms.length ? ms[ms.length - 1].em : oc.criadoEm || oc.data);

  /* ---------------- relatório da ocorrência (para o condomínio e o morador) ----------------
     Gerado depois da baixa. Fica registrado com um código de verificação: o QR code e o link abrem o mesmo
     relatório na página pública /verificar, sem login. O registro guarda só texto (as fotos ficam no Drive). */
  const URL_PORTAL = ((window.SOUZA_CONFIG && window.SOUZA_CONFIG.portal) || 'https://portal.souzaengenharia.com/').replace(/\/?$/, '/');
  const urlRelatorio = (codigo) => `${URL_PORTAL}verificar/?c=${codigo}`;
  const ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  const gerarCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => ALFA[b % ALFA.length]).join('');
  const codigoFmt = (c) => (c && c.length === 10 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : c || '');
  /** Dias corridos entre a abertura (data) e a baixa (data e hora). */
  function diasAtendimento(dataIni, isoFim) {
    const a = new Date(String(dataIni || '').slice(0, 10) + 'T12:00:00'), f = new Date(isoFim);
    if (isNaN(a) || isNaN(f)) return null;
    const b = new Date(f.getFullYear(), f.getMonth(), f.getDate(), 12);
    return Math.max(0, Math.round((b - a) / 86400000));
  }
  /** Retrato da ocorrência no momento do relatório: só o que ele mostra. */
  function retrato(o, c, ms, { emissor = {}, comObs = true } = {}) {
    const foto = (f) => (f.drive ? { drive: f.drive } : { url: fotoSrc(f) });
    return {
      obra: { nome: o.nome || '', codigo: o.codigo || '', condominio: o.condominio || '', construtora: o.construtora || '', endereco: o.endereco || '' },
      oc: { id: c.id, numero: c.numero, unidade: nomeUnidade(o, c.unidade), local: c.local || '', descricao: c.descricao || '', data: c.data || '', abertaPor: c.abertaPor || '', fotos: (c.fotos || []).map(foto) },
      movs: (ms || []).filter((m) => comObs || m.acao !== 'obs').map((m) => {
        const r = { acao: m.acao, em: m.em || '', perfil: m.perfil || '', nome: m.nome || '', empresa: m.empresa || '', assinatura: m.assinatura || '' };
        if (m.texto) r.texto = m.texto;
        if (m.dataVisita) r.dataVisita = m.dataVisita;
        if (m.fotos && m.fotos.length) r.fotos = m.fotos.map(foto);
        return r;
      }),
      emissor,
    };
  }
  /** QR code em SVG (a biblioteca só carrega quando precisa). */
  let _qrLib = null;
  function qrLib() {
    if (window.qrcode) return Promise.resolve();
    if (!_qrLib) {
      _qrLib = new Promise((ok, erro) => { const sc = document.createElement('script'); sc.src = (window.SOUZA_RAIZ || '') + 'js/lib/qrcode-1.4.4.js'; sc.onload = ok; sc.onerror = () => { _qrLib = null; erro(new Error('Sem o QR code (confira a internet).')); }; document.head.appendChild(sc); });
    }
    return _qrLib;
  }
  async function qrSvg(url) {
    await qrLib();
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount();
    let d = '';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) d += `M${k} ${r}h1v1h-1z`;
    return `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" role="img" aria-label="QR code do relatório"><rect x="-2" y="-2" width="${n + 4}" height="${n + 4}" fill="#fff"/><path d="${d}" fill="#1F1A12"/></svg>`;
  }
  /** O relatório em HTML (A4 na impressão, fluido na tela). */
  function relatorioHTML(rel, { codigo = '', em = '', logo = '', qr = '' } = {}) {
    const o = rel.obra || {}, c = rel.oc || {}, e = rel.emissor || {}, emp = e.empresa || {};
    const ms = rel.movs || [];
    const s = situacao(ms), bx = s.marca.encerrada || null, conc = s.marca.corrigida || null;
    const visitas = ms.filter((m) => m.acao === 'visita');
    const reab = ms.filter((m) => m.acao === 'reaberta').length;
    const src = (f) => (f.drive ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(f.drive)}&sz=w1200` : f.url || '');
    const abrir = (f) => (f.drive ? `https://drive.google.com/file/d/${encodeURIComponent(f.drive)}/view` : f.url || '');
    const fotos = (fs) => (fs && fs.length ? `<div class="fr-fotos">${fs.map((f) => `<figure><a href="${esc(abrir(f))}" target="_blank" rel="noopener"><img src="${esc(src(f))}" alt="Foto" referrerpolicy="no-referrer"></a></figure>`).join('')}</div>` : '');
    const org = (m) => (m.perfil === 'master' ? 'Fiscalização · Souza Engenharia' : m.empresa || PERFIL[m.perfil] || '');
    const quem = (m) => `${esc(m.assinatura || m.nome || '')}${org(m) ? `<small>${esc(org(m))}</small>` : ''}`;
    const dias = bx ? diasAtendimento(c.data, bx.em) : null;
    const tempo = dias === null ? '' : dias === 0 ? 'no mesmo dia' : `${dias} ${dias === 1 ? 'dia' : 'dias'}`;
    const linha = (rot, v) => (v ? `<div><span>${rot}</span><b>${v}</b></div>` : '');

    const cab = `<div class="rp-head"><div class="rp-logo">${logo ? `<img src="${esc(logo)}" alt="${esc(emp.nome || 'Souza Engenharia')}">` : `<b>${esc(emp.nome || 'Souza Engenharia')}</b>`}</div>
      <div class="rp-tit"><h1>Relatório de ocorrência</h1><div>Ocorrência nº ${p3(c.numero)} · ${esc(c.unidade)}</div>${codigo ? `<div>Código ${esc(codigoFmt(codigo))}</div>` : ''}</div></div>
      <div class="fr-dados">
        ${linha('Condomínio', esc(o.condominio))}${linha('Obra', esc(o.nome) + (o.codigo ? ` · ${esc(o.codigo)}` : ''))}
        ${linha('Construtora', esc(o.construtora))}${linha('Endereço', esc(o.endereco))}
        ${linha('Unidade', esc(c.unidade) + (c.local ? ` · ${esc(c.local)}` : ''))}${linha('Aberta em', esc(dataBR(c.data)))}
        ${linha('Baixa em', bx ? esc(dataHora(bx.em)) : '')}${linha('Tempo de atendimento', esc(tempo))}</div>`;

    const reportada = `<h2>1. Ocorrência reportada</h2><p class="fr-txt">${esc(c.descricao)}</p>${fotos(c.fotos)}`;

    const et = [`<tr><td>Abertura</td><td>${esc(dataBR(c.data))}</td><td>${esc(c.abertaPor || 'Fiscalização')}<small>Fiscalização · Souza Engenharia</small></td></tr>`]
      .concat(visitas.map((m) => `<tr><td>Visita</td><td>${esc(m.dataVisita ? dataBR(m.dataVisita) : dataHora(m.em))}</td><td>${quem(m)}</td></tr>`))
      .concat(conc ? [`<tr><td>Conclusão do serviço</td><td>${esc(dataHora(conc.em))}</td><td>${quem(conc)}</td></tr>`] : [])
      .concat(bx ? [`<tr class="fr-bx"><td>Baixa da fiscalização</td><td>${esc(dataHora(bx.em))}</td><td>${quem(bx)}</td></tr>`] : []);
    const etapas = `<h2>2. Etapas do atendimento</h2><table class="fr-et"><colgroup><col style="width:30%"><col style="width:26%"><col></colgroup>
      <thead><tr><th>Etapa</th><th>Data</th><th>Responsável</th></tr></thead><tbody>${et.join('')}</tbody></table>
      ${reab ? `<p class="fr-nota">A conclusão foi recusada pela fiscalização ${reab === 1 ? 'uma vez' : `${reab} vezes`} e a ocorrência voltou a ser tratada até a solução final.</p>` : ''}`;

    const hist = ms.length ? `<h2>3. Histórico do atendimento</h2><ol class="fr-hist">${ms.map((m) => {
      const a = ACOES[m.acao] || ACOES.obs;
      return `<li><div class="fr-h-c"><b>${a.tit}</b><span>${esc(dataHora(m.em))} · ${esc(m.assinatura || m.nome || '')}${org(m) ? ` · ${esc(org(m))}` : ''}</span></div>
        ${m.acao === 'visita' && m.dataVisita ? `<p class="fr-txt">Visita em ${esc(dataBR(m.dataVisita))}.</p>` : ''}${m.texto ? `<p class="fr-txt">${esc(m.texto)}</p>` : ''}${fotos(m.fotos)}</li>`;
    }).join('')}</ol>` : '';

    const n = ms.length ? 4 : 3;
    const concl = `<h2>${n}. Conclusão</h2><p class="fr-txt">${conc
      ? `${conc.perfil === 'master' ? 'A fiscalização registrou a conclusão do serviço' : `${esc(conc.empresa || o.construtora || 'A construtora')} registrou a conclusão do serviço`} em ${esc(dataHora(conc.em))}. A fiscalização conferiu a solução e deu baixa na ocorrência em ${esc(bx ? dataHora(bx.em) : '')}.`
      : `A fiscalização deu baixa na ocorrência em ${esc(bx ? dataHora(bx.em) : '')}.`}${dias === null ? '' : dias === 0 ? ' A ocorrência foi resolvida no mesmo dia da abertura.' : ` Tempo total de atendimento: ${esc(tempo)}, contados da abertura.`}</p>
      ${bx && bx.texto ? `<p class="fr-parecer"><b>Parecer da fiscalização</b>${esc(bx.texto)}</p>` : ''}`;

    const assin = `<div class="fr-assin"><div>${e.assinatura ? `<img src="${esc(e.assinatura)}" alt="Assinatura">` : '<i></i>'}<b>${esc(e.nome || '')}</b>${e.cargo ? `<span>${esc(e.cargo)}</span>` : ''}${e.registro ? `<span>${esc(e.registro)}</span>` : ''}</div></div>`;
    const autent = codigo ? `<div class="fr-autent"><div class="fr-qr">${qr || ''}</div><div><b>Código de verificação ${esc(codigoFmt(codigo))}</b>
      <span>Emitido em ${esc(dataHora(em))}. Para conferir a autenticidade e ver este relatório com as fotos, aponte a câmera para o QR code ou acesse ${esc(URL_PORTAL.replace(/^https?:\/\//, ''))}verificar e informe o código.</span></div></div>` : '';
    const rod = [emp.nome, emp.telefone, emp.email, emp.site].filter(Boolean).join(' · ');
    return `<article class="rp fr-doc">${cab}${reportada}${etapas}${hist}${concl}${assin}${autent}${rod ? `<div class="fr-rod">${esc(rod)}</div>` : ''}</article>`;
  }
  /** Mensagem para mandar o link pelo WhatsApp. */
  function mensagemRelatorio(rel, codigo) {
    const o = rel.obra || {}, c = rel.oc || {}, bx = situacao(rel.movs || []).marca.encerrada;
    const onde = o.condominio || o.nome;
    return `Olá! Segue o relatório da ocorrência nº ${p3(c.numero)} (${c.unidade}${onde ? `, ${onde}` : ''}), atendida e com baixa da fiscalização${bx ? ` em ${dataHora(bx.em).split(' às')[0]}` : ''}. Nele estão o histórico do atendimento e as fotos:\n${urlRelatorio(codigo)}`;
  }

  return { IC, ICO, SIT, PERFIL, p3, dataHora, movsDe, situacao, chipSit, unidades, nomeUnidade, torresDe, andaresDe, aptosNoAndar, letra, fotoSrc, fotoAbrir, htmlFotos, htmlHistorico, htmlEtapas, htmlMapa, assinado, contagem, ultimaAtividade, autor,
    urlRelatorio, gerarCodigo, codigoFmt, retrato, qrSvg, relatorioHTML, mensagemRelatorio, diasAtendimento };
})();
