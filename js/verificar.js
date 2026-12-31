'use strict';
/* =========================================================
   Verificação de documento assinado (página pública, sem login).
   Com o código da folha de assinatura (ou o QR code), mostra quem
   assinou, quando, as impressões digitais e o próprio documento no
   Drive, para ninguém usar o código em outro arquivo. Também confere
   um arquivo recebido: calcula o SHA-256 aqui no aparelho e compara.
   ========================================================= */
(function () {
  const cfg = window.SOUZA_CONFIG || {};
  const BASE = String(cfg.rdoUrl || '').replace(/\/+$/, '');
  const CHAVE = cfg.rdoChave || '';
  const LOGO = '../img/logo.png?v=1.4.66';
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (p) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    ok: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.8 2.8L16.5 9"/>',
    x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    externo: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    arquivo: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>',
  };
  const limpo = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const fmt = (c) => (c.length === 10 ? `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}` : c);
  const p2 = (n) => String(n).padStart(2, '0');
  const dataHora = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} às ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const driveId = (r) => (r.drive && r.drive.id) || '';

  async function consultar(codigo) {
    const r = await fetch(`${BASE}/rest/v1/rpc/assin_verificar`, { method: 'POST', headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_codigo: codigo }) });
    if (r.status === 404 || r.status === 401 || r.status === 403) throw new Error('A verificação de documentos está em manutenção. Tente de novo mais tarde ou fale com a Souza Engenharia pelo (71) 99723-7168.');
    if (!r.ok) throw new Error('Não foi possível consultar agora. Tente de novo em instantes.');
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  }
  async function sha256(buf) { return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf))).map((b) => b.toString(16).padStart(2, '0')).join(''); }

  function tela(codigo, conteudo) {
    $('#app').innerHTML = `<div class="pt vf">
      <header class="pt-topo"><img class="pt-logo" src="${LOGO}" alt="Souza Engenharia"></header>
      <div class="pagehead"><div><h1>Verificar documento</h1><p>Confira se um documento foi assinado pela Souza Engenharia.</p></div></div>
      <form class="card vf-busca" id="vf-form" onsubmit="return false"><div class="bd">
        <label class="f"><span>Código de verificação</span><input class="inp" id="vf-cod" value="${esc(fmt(codigo))}" placeholder="Ex.: K7D9-2QF4-XM" autocapitalize="characters" autocomplete="off" spellcheck="false"></label>
        <button class="btn primary" type="submit">Verificar</button></div></form>
      <div id="vf-res">${conteudo || ''}</div></div>`;
    $('#vf-form').addEventListener('submit', () => { const c = limpo($('#vf-cod').value); if (!c) return; history.replaceState(null, '', `?c=${c}`); verificar(c); });
  }
  async function verificar(codigo) {
    tela(codigo, '<p class="small muted">Consultando…</p>');
    let r;
    try { r = await consultar(codigo); }
    catch (e) { $('#vf-res').innerHTML = `<div class="card"><div class="empty"><b>Sem resposta</b>${esc(e.message)}</div></div>`; return; }
    if (!r) {
      $('#vf-res').innerHTML = `<div class="vf-st vf-nao">${ic(IC.x)}<div><b>Código não encontrado</b><span>Confira se digitou o código como está na folha de assinatura do documento. Se o documento foi assinado há pouco, o registro pode ainda estar a caminho: tente de novo em alguns minutos. Se continuar, fale com a Souza Engenharia pelo (71) 99723-7168.</span></div></div>`;
      return;
    }
    if (r.doc === 'ocorrencia' && r.rel && window.Fiscal) { relatorio(r); return; }
    const id = driveId(r), cancel = r.cancelado;
    $('#vf-res').innerHTML = `${cancel ? `<div class="vf-st vf-nao">${ic(IC.x)}<div><b>Documento cancelado</b><span>Este documento foi assinado, mas não vale mais${cancel.em ? ` desde ${esc(dataHora(cancel.em))}` : ''}.${cancel.motivo ? ` Motivo: ${esc(cancel.motivo)}` : ''}</span></div></div>` : `<div class="vf-st vf-ok">${ic(IC.ok)}<div><b>Documento registrado</b><span>Assinado por ${esc(r.signatario || '')}${r.registro ? `, ${esc(r.registro)}` : ''}, em ${esc(dataHora(r.em))}.</span></div></div>`}
      <section class="card"><div class="bd"><dl class="kv vf-kv">
        <dt>Documento</dt><dd>${esc(r.nome)}</dd>
        <dt>Páginas</dt><dd>${esc(r.paginas)} mais a folha de assinatura</dd>
        ${r.pagAssin && r.paginas > 1 ? `<dt>Assinatura</dt><dd>Na página ${esc(r.pagAssin)}</dd>` : ''}
        <dt>Signatário</dt><dd>${esc([r.signatario, r.cargo].filter(Boolean).join(', '))}</dd>
        <dt>Registro</dt><dd>${esc(r.registro || '')}</dd>
        <dt>Data e hora</dt><dd>${esc(dataHora(r.em))}</dd>
        <dt>Código</dt><dd><b>${esc(fmt(r.codigo))}</b></dd>
        <dt>SHA-256 do original</dt><dd class="vf-hash">${esc(r.hashOriginal)}</dd>
        <dt>SHA-256 do assinado</dt><dd class="vf-hash">${esc(r.hashAssinado)}</dd></dl></div></section>
      ${id ? `<section class="card"><div class="hd"><div><h3>${cancel ? 'O documento cancelado' : 'O documento assinado'}</h3><p>É este o documento que corresponde ao código. ${cancel ? 'Ele não vale mais.' : 'Compare com o que você recebeu.'}</p></div>
          <div class="actions"><a class="btn" href="https://drive.google.com/file/d/${encodeURIComponent(id)}/view" target="_blank" rel="noopener">${ic(IC.externo)}Abrir</a></div></div>
        <div class="bd"><iframe class="vf-doc" src="https://drive.google.com/file/d/${encodeURIComponent(id)}/preview" title="Documento assinado" allow="autoplay"></iframe></div></section>` : ''}
      <section class="card"><div class="hd"><div><h3>Conferir o arquivo que você recebeu</h3><p>O arquivo não sai do seu aparelho: a conferência é feita aqui mesmo.</p></div></div><div class="bd">
        <label class="btn">${ic(IC.arquivo)}Escolher o PDF<input type="file" accept="application/pdf,.pdf" id="vf-arq" hidden></label>
        <div id="vf-conf"></div></div></section>`;
    $('#vf-arq').addEventListener('change', async (ev) => {
      const f = ev.target.files[0]; if (!f) return;
      const h = await sha256(await f.arrayBuffer());
      const ok = h === r.hashAssinado, orig = h === r.hashOriginal;
      $('#vf-conf').innerHTML = ok ? `<div class="vf-st ${cancel ? 'vf-aviso' : 'vf-ok'}">${ic(cancel ? IC.arquivo : IC.ok)}<div><b>É o mesmo arquivo</b><span>${esc(f.name)} é idêntico ao documento assinado registrado${cancel ? ', que foi cancelado e não vale mais' : ''}.</span></div></div>`
        : orig ? `<div class="vf-st vf-aviso">${ic(IC.arquivo)}<div><b>É o documento original, sem a assinatura</b><span>${esc(f.name)} é o arquivo antes de ser assinado.</span></div></div>`
          : `<div class="vf-st vf-nao">${ic(IC.x)}<div><b>Arquivo diferente</b><span>${esc(f.name)} não é igual ao documento registrado com este código. Use o documento mostrado acima.</span></div></div>`;
    });
  }
  /** Relatório de ocorrência da fiscalização: o próprio relatório, com as fotos, para salvar em PDF. */
  function relatorio(r) {
    const F = window.Fiscal, cancel = r.cancelado;
    $('#vf-res').innerHTML = `${cancel
      ? `<div class="vf-st vf-nao">${ic(IC.x)}<div><b>Relatório substituído</b><span>${esc(cancel.motivo || 'Este relatório não vale mais.')}</span></div></div>`
      : `<div class="vf-st vf-ok">${ic(IC.ok)}<div><b>Relatório registrado</b><span>Emitido pela Souza Engenharia e assinado por ${esc(r.signatario || '')}${r.registro ? `, ${esc(r.registro)}` : ''}, em ${esc(dataHora(r.em))}.</span></div></div>
        <div class="vf-acoes"><button class="btn primary" type="button" id="vf-pdf">${ic(IC.arquivo)}Salvar em PDF ou imprimir</button></div>`}
      <div class="r-papel fr-papel ${cancel ? 'fr-cancelado' : ''}">${F.relatorioHTML(r.rel, { codigo: r.codigo, em: r.em, logo: LOGO })}</div>`;
    F.qrSvg(F.urlRelatorio(r.codigo)).then((svg) => { const q = $('.fr-papel .fr-qr'); if (q) q.innerHTML = svg; }).catch(() => {});
    const bt = $('#vf-pdf');
    if (bt) bt.addEventListener('click', () => {
      let st = $('#vf-pagina');
      if (!st) { st = document.createElement('style'); st.id = 'vf-pagina'; document.head.appendChild(st); }
      st.textContent = '@page{size:A4 portrait;margin:12mm 12mm 14mm 12mm;@bottom-right{content:counter(page) "/" counter(pages);font-family:Arial,sans-serif;font-size:7.5pt;color:#999}}';
      const ant = document.title, c = r.rel.oc || {};
      document.title = `Relatório ocorrência ${F.p3(c.numero)} - ${c.unidade || ''} - ${(r.rel.obra || {}).nome || ''}`.replace(/[\\/:*?"<>|]/g, '-');
      window.addEventListener('afterprint', () => { document.title = ant; }, { once: true });
      window.print();
    });
  }
  const inicial = limpo(new URLSearchParams(location.search).get('c'));
  if (inicial) verificar(inicial); else tela('', '');
})();
