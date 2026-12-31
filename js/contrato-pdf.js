'use strict';
/* =========================================================
   O contrato em PDF, para assinar pelo portal: o mesmo papel
   timbrado da tela (Sis.contratos.documento), desenhado com texto
   de verdade, e o lugar de cada assinatura para a função
   "assinar" preencher quando todos tiverem assinado.
   ========================================================= */
(function () {
  const MM = 72 / 25.4, W = 595.28, H = 841.89;
  const L = 18 * MM, R = 16 * MM, TOPO = 12 * MM, BASE = 23 * MM, LARG = W - L - R;
  const ESPECIAIS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const cabe = (c) => (c >= ' ' && c <= '~') || (c >= '\u00a0' && c <= '\u00ff') || ESPECIAIS.includes(c);
  const imp = (s) => Array.from(String(s == null ? '' : s).normalize('NFC')).map((c) => (cabe(c) ? c : /\s/.test(c) ? ' ' : Array.from(c.normalize('NFKD')).filter(cabe).join(''))).join('');
  let _lib = null;
  function lib() {
    if (window.PDFLib) return Promise.resolve();
    if (!_lib) _lib = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = (window.SOUZA_RAIZ || '') + 'js/lib/pdf-lib-1.17.1.min.js'; s.onload = ok; s.onerror = () => { _lib = null; erro(new Error('Não consegui carregar a ferramenta de PDF. Confira a internet.')); }; document.head.appendChild(s); });
    return _lib;
  }
  const bytes = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('Não consegui baixar uma imagem do contrato.'); return new Uint8Array(await r.arrayBuffer()); };

  /** html: o documento da tela; dados: { codigo, rodape, logo, altoAss (altura da sua assinatura, para reservar o espaço), teste, contratante: { nome, doc, pj }, contratada: { nome, razao, cnpj }, testemunhas: n }. */
  async function gerar(html, dados) {
    await lib();
    const { PDFDocument, StandardFonts, rgb, degrees } = window.PDFLib;
    const doc = await PDFDocument.create();
    const F = { n: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.HelveticaOblique), bi: await doc.embedFont(StandardFonts.HelveticaBoldOblique) };
    const tinta = rgb(0.165, 0.141, 0.094), cinza = rgb(0.42, 0.39, 0.35), marca = rgb(0.769, 0.243, 0.314), clara = rgb(0.9, 0.88, 0.85);
    const logo = await doc.embedPng(await bytes(dados.logo));
    let pg, y;
    // letra por letra: a conta da biblioteca desconta o ajuste entre pares (AT, TA), que o desenho não aplica
    const LS = new Map();
    const larguraDe = (t, f, tam) => { let m = LS.get(f); if (!m) LS.set(f, m = new Map()); let w = 0; for (const c of t) { let k = m.get(c); if (k === undefined) m.set(c, k = f.widthOfTextAtSize(c, 1000)); w += k; } return w * tam / 1000; };
    function pagina() {
      pg = doc.addPage([W, H]);
      const lh = 34, lw = lh * logo.width / logo.height;
      pg.drawImage(logo, { x: L, y: H - TOPO - lh, width: lw, height: lh });
      const t1 = 'CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE ENGENHARIA', cod = imp(dados.codigo);
      pg.drawText(t1, { x: W - R - larguraDe(t1, F.b, 9), y: H - TOPO - lh + 15, size: 9, font: F.b, color: tinta });
      pg.drawText(cod, { x: W - R - larguraDe(cod, F.n, 9), y: H - TOPO - lh + 3, size: 9, font: F.n, color: cinza });
      pg.drawLine({ start: { x: L, y: H - TOPO - lh - 8 }, end: { x: W - R, y: H - TOPO - lh - 8 }, thickness: 1.4, color: marca });
      if (dados.teste) pg.drawText('TESTE - SEM VALOR', { x: 95, y: 220, size: 54, font: F.b, color: marca, opacity: 0.13, rotate: degrees(50) });
      y = H - TOPO - lh - 28;
    }
    const caber = (h) => { if (y - h < BASE + 14) pagina(); };

    /** Texto com negrito e itálico em pedaços: [{ t, b, i }]. */
    function pedacos(no, e = { b: false, i: false }, out = []) {
      no.childNodes.forEach((x) => {
        if (x.nodeType === 3) { if (x.data) out.push(Object.assign({ t: imp(x.data.replace(/\s+/g, ' ')) }, e)); return; }
        if (x.nodeType !== 1) return;
        const k = x.tagName;
        pedacos(x, { b: e.b || k === 'B', i: e.i || k === 'I' || x.classList.contains('ct-n') }, out);
      });
      return out;
    }
    const fonte = (p) => (p.b ? (p.i ? F.bi : F.b) : p.i ? F.i : F.n);
    /** Quebra em linhas; cada palavra pode ter partes com fontes diferentes. */
    function quebrar(ps, tam, larg) {
      const palavras = []; let atual = null;
      ps.forEach((p) => p.t.split(/( )/).forEach((s) => {
        if (s === '') return;
        if (s === ' ') { atual = null; return; }
        const f = fonte(p);
        // palavra maior que a linha (endereço, código): parte onde couber
        let resto = s;
        while (resto) {
          let k = resto.length; while (k > 1 && larguraDe(resto.slice(0, k), f, tam) > larg) k--;
          const parte = resto.slice(0, k); resto = resto.slice(k);
          if (!atual) { atual = { partes: [], w: 0 }; palavras.push(atual); }
          const w = larguraDe(parte, f, tam); atual.partes.push({ t: parte, f, w }); atual.w += w;
          if (resto) atual = null;
        }
      }));
      const esp = larguraDe(' ', F.n, tam), linhas = []; let l = [], w = 0;
      palavras.forEach((p) => { if (l.length && w + esp + p.w > larg) { linhas.push({ l, w }); l = []; w = 0; } w += (l.length ? esp : 0) + p.w; l.push(p); });
      if (l.length) linhas.push({ l, w });
      return { linhas, esp };
    }
    function paragrafo(ps, { tam = 10.5, x = L, larg = LARG, alt = 1.42, depois = 7, justo = true, centro = false, cor = tinta, sublinha = false } = {}) {
      const { linhas, esp } = quebrar(ps, tam, larg), passo = tam * alt;
      linhas.forEach((ln, i) => {
        // não deixa a primeira linha sozinha no pé da página
        caber(i === 0 && linhas.length > 1 ? passo * 2 : passo);
        const folga = larg - ln.w, vao = justo && i < linhas.length - 1 && ln.l.length > 1 ? esp + folga / (ln.l.length - 1) : esp;
        let cx = x + (centro ? folga / 2 : 0); const x0 = cx;
        y -= passo;
        ln.l.forEach((p, j) => { if (j) cx += vao; p.partes.forEach((q) => { pg.drawText(q.t, { x: cx, y: y + tam * 0.25, size: tam, font: q.f, color: cor }); cx += q.w; }); });
        if (sublinha) pg.drawLine({ start: { x: x0, y: y + tam * 0.25 - 2.2 }, end: { x: cx, y: y + tam * 0.25 - 2.2 }, thickness: 0.7, color: cor });
      });
      y -= depois;
    }
    function item(el) {
      const rot = imp(el.querySelector('.ct-lb').textContent), rec = el.classList.contains('ct-li2') ? 34 : 14;
      caber(15); const pgAntes = pg, y0 = y, w = Math.max(16, larguraDe(rot, F.n, 10.5) + 5);
      const alvo = { x: L + rec + w, larg: LARG - rec - w };
      paragrafo(pedacos(el.children[1]), Object.assign({ depois: 4 }, alvo));
      const alt = 10.5 * 1.42;
      // o marcador fica na primeira linha, que pode ter ido para a página seguinte
      const naMesma = pgAntes === pg || y0 - alt * 2 >= BASE + 14;
      (naMesma ? pgAntes : pg).drawText(rot, { x: L + rec, y: (naMesma ? y0 : H - TOPO - 62) - alt + 10.5 * 0.25, size: 10.5, font: F.n, color: tinta });
    }
    function tabela(el) {
      const ls = Array.from(el.querySelectorAll('tr')), col = [LARG * 0.24, LARG * 0.52, LARG * 0.24], alt = 19;
      const desenha = (tr) => {
        const cab = !!tr.closest('thead'), tot = !!tr.closest('tfoot'), cels = Array.from(tr.children);
        let x = L, c = 0; const f = cab || tot ? F.b : F.n, tam = cab ? 9 : 10;
        const textos = cels.map((td) => { const n = Number(td.getAttribute('colspan')) || 1; let w = 0; for (let k = 0; k < n; k++) w += col[c++]; const q = quebrar([{ t: imp(cab ? td.textContent.toUpperCase() : td.textContent), b: cab || tot }], tam, w - 14); return { w, q, num: td.classList.contains('num') }; });
        const h = Math.max(...textos.map((t) => Math.max(1, t.q.linhas.length))) * 13 + (alt - 13);
        caber(h);
        textos.forEach((t) => { t.q.linhas.forEach((ln, i) => { const s = ln.l.map((p) => p.partes.map((q) => q.t).join('')).join(' '); const lw = larguraDe(s, f, tam); pg.drawText(s, { x: t.num ? x + t.w - 7 - lw : x + 7, y: y - 13 - i * 13, size: tam, font: f, color: tinta }); }); x += t.w; });
        y -= h;
        pg.drawLine({ start: { x: L, y }, end: { x: W - R, y }, thickness: cab ? 1.1 : 0.5, color: cab ? tinta : clara });
      };
      y -= 4; if (ls.length < 14) caber(ls.length * alt + 6); ls.forEach(desenha); y -= 10;
    }

    pagina();
    const raiz = new DOMParser().parseFromString(html, 'text/html');
    raiz.querySelectorAll('.ct-pag>tbody>tr>td').forEach((td) => {
      if (td.querySelector('.ct-assin')) return;
      Array.from(td.children).forEach((el) => {
        const c = el.classList;
        if (c.contains('ct-tit')) paragrafo([{ t: imp(el.textContent).toUpperCase(), b: true }], { tam: 14, centro: true, justo: false, depois: 10 });
        else if (c.contains('ct-ref')) { Array.from(el.children).forEach((d) => { const [a, v] = d.children, y0 = y, p0 = pg; paragrafo([{ t: imp(v.textContent), b: true }], { tam: 10, x: L + 72, larg: LARG - 72, justo: false, depois: 2 }); if (p0 === pg) pg.drawText(imp(a.textContent), { x: L, y: y0 - 10 * 1.42 + 2.5, size: 10, font: F.n, color: cinza }); }); y -= 10; }
        else if (c.contains('ct-sec')) { caber(62); y -= 9; paragrafo([{ t: imp(el.textContent).toUpperCase(), b: true }], { tam: 10.5, justo: false, sublinha: true, depois: 6 }); }
        else if (c.contains('ct-li')) item(el);
        else if (c.contains('ct-bloco')) Array.from(el.children).forEach((x) => (x.tagName === 'TABLE' ? tabela(x) : item(x)));
        else paragrafo(pedacos(el), {});
      });
    });

    /* assinaturas: as linhas ficam em branco; quem assina entra depois, no lugar guardado */
    const lugares = [], meio = 26, col = (LARG - meio) / 2, nT = dados.testemunhas || 0;
    const alto = Math.max(62, Math.min(130, (dados.altoAss || 0) + 40)); // a linha desce para a sua assinatura caber
    caber(alto + 48 + (nT ? 118 : 0));
    const quadro = (i, linhas, sobe = 62) => {
      const x = L + (i % 2) * (col + meio), yl = y - sobe;
      pg.drawLine({ start: { x, y: yl }, end: { x: x + col, y: yl }, thickness: 0.8, color: tinta });
      let k = yl - 12;
      linhas.forEach(([t, b]) => { quebrar([{ t: imp(t), b }], 8.5, col).linhas.forEach((ln) => { pg.drawText(ln.l.map((p) => p.partes.map((q) => q.t).join('')).join(' '), { x, y: k, size: 8.5, font: b ? F.b : F.n, color: tinta }); k -= 11; }); });
      return { pag: doc.getPageCount() - 1, x, y: yl + 2, w: col };
    };
    y -= 14;
    const kt = dados.contratante, kd = dados.contratada;
    const lk = quadro(0, [['CONTRATANTE', true], [kt.nome, true], [kt.doc, false]].filter((x) => x[0]), alto);
    const ld = quadro(1, [[`CONTRATADA, ${kd.nome}`, true], [kd.razao, false], [`CNPJ: ${kd.cnpj}`, false]], alto);
    lugares.push(ld, Object.assign(lk, { pj: !!kt.pj }));
    y -= alto + 50;
    if (nT) {
      pg.drawText(nT > 1 ? 'Testemunhas' : 'Testemunha', { x: L, y, size: 9.5, font: F.b, color: tinta });
      for (let i = 0; i < nT; i++) {
        if (i && i % 2 === 0) { y -= 88; caber(88); }
        lugares.push(quadro(i, [[nT > 1 ? `${i + 1}ª testemunha` : 'Testemunha', false]]));
      }
    }
    const ps = doc.getPages();
    ps.forEach((p, i) => {
      const r = imp(dados.rodape), n = `${i + 1}/${ps.length}`; let tam = 7.5; while (tam > 5 && larguraDe(r, F.n, tam) > LARG - 30) tam -= 0.25;
      p.drawText(r, { x: L, y: 26, size: tam, font: F.n, color: cinza }); p.drawText(n, { x: W - R - larguraDe(n, F.n, 7.5), y: 26, size: 7.5, font: F.n, color: cinza });
    });
    doc.setTitle(imp(`${dados.codigo} - Contrato`)); doc.setProducer('Souza Engenharia');
    return { bytes: await doc.save(), paginas: ps.length, lugares };
  }
  /** Carimba a imagem da assinatura e da rubrica de quem envia, nos lugares escolhidos. m: { ass: { pag, x, y, w, h }, rub: { pags, x, y, w, h } }. */
  async function marcar(pdf, m, urls) {
    const doc = await window.PDFLib.PDFDocument.load(pdf, { updateMetadata: false }), ps = doc.getPages();
    const por = (pg, img, l) => pg.drawImage(img, { x: l.x, y: l.y, width: l.w, height: l.h });
    if (m.ass) por(ps[m.ass.pag], await doc.embedPng(await bytes(urls.assinatura)), m.ass);
    if (m.rub) { const r = await doc.embedPng(await bytes(urls.rubrica)); m.rub.pags.forEach((i) => por(ps[i], r, m.rub)); }
    return doc.save();
  }
  window.ContratoPDF = { gerar, marcar };
})();
