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

  return { IC, ICO, SIT, PERFIL, p3, dataHora, movsDe, situacao, chipSit, unidades, nomeUnidade, torresDe, andaresDe, aptosNoAndar, letra, fotoSrc, fotoAbrir, htmlFotos, htmlHistorico, htmlEtapas, htmlMapa, assinado, contagem, ultimaAtividade, autor };
})();
