'use strict';
/* =========================================================
   Assinar PDF (só o master). Tudo acontece no aparelho:
   rubrica em cada página, a assinatura na última (você arrasta
   para o lugar), uma folha de assinatura no final com o código
   de verificação, o QR code e o SHA-256 do original. O PDF
   assinado vai para o seu Drive pela ponte; no banco fica só o
   registro (tabela "portal", tipo "assinatura"), que a página
   pública /verificar mostra a partir do código.
   As imagens da assinatura e da rubrica ficam nas Configurações
   (as mesmas do Diário de obra).
   ========================================================= */
(function () {
  const B = window.RDOB;
  const { $, $$, esc } = Sis.util;
  const { ui, icone } = Sis;
  const A = Sis.acoes;
  const T = 'portal';
  const RAIZ = window.SOUZA_RAIZ || '';
  const URL_PORTAL = ((window.SOUZA_CONFIG && window.SOUZA_CONFIG.portal) || 'https://portal.souzaengenharia.com/').replace(/\/?$/, '/');
  const URL_VERIF = URL_PORTAL + 'verificar/';
  const MM = 72 / 25.4;
  const LIBS = ['js/lib/pdf-lib-1.17.1.min.js', 'js/lib/pdfjs-3.11.174.min.js', 'js/lib/qrcode-1.4.4.js'];
  Object.assign(Sis.ICONES, {
    caneta: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    copiar2: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>',
    externo: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  });
  const CANTOS = [['id', 'Inferior direito'], ['ie', 'Inferior esquerdo'], ['sd', 'Superior direito']];
  const est = { arq: null, bytes: null, nPag: 0, pos: null, larg: 50, rub: { todas: true, ultima: false, canto: 'id', larg: 16 }, ultimo: null, processando: false, dims: null };

  /* ---------- bibliotecas (só quando o módulo abre) ---------- */
  let _libs = null;
  function libs() {
    if (_libs) return _libs;
    const um = (src) => new Promise((res, rej) => { const s = document.createElement('script'); s.src = RAIZ + src; s.onload = res; s.onerror = () => rej(new Error('Não consegui carregar a ferramenta de PDF. Confira a internet.')); document.head.appendChild(s); });
    _libs = Promise.all(LIBS.map(um)).then(() => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = RAIZ + 'js/lib/pdfjs-3.11.174.worker.min.js'; })
      .catch((e) => { _libs = null; throw e; });
    return _libs;
  }

  /* ---------- configuração: assinatura, rubrica e dados ---------- */
  const pronto = () => B && B.pronto && B.pronto() && B.conectado() && B.perfil() === 'master';
  const cfg = () => B.config();
  const salvarCfg = (mudar) => { const c = JSON.parse(JSON.stringify(cfg())); mudar(c); B.salvarConfig(c); };
  const caminhoDe = (url) => { const m = String(url || '').match(/\/rdo-fotos\/(.+)$/); return m ? decodeURIComponent(m[1]) : ''; };
  /** Tira o fundo branco (ou o papel da foto), corta as sobras e devolve PNG transparente. */
  async function limparImagem(file) {
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Não consegui abrir esta imagem.')); i.src = URL.createObjectURL(file); }); }
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
    const k = Math.min(1, 1400 / Math.max(w0, h0));
    const w = Math.max(1, Math.round(w0 * k)), h = Math.max(1, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h), px = d.data;
    // cor do papel: o tom claro mais comum (percentil 85 da luminância)
    const amostra = [];
    for (let i = 0; i < px.length; i += 4 * 7) if (px[i + 3] > 0) amostra.push(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    amostra.sort((a, b) => a - b);
    const papel = amostra.length ? amostra[Math.floor(amostra.length * 0.85)] : 255;
    const claro = papel - 18, tinta = Math.max(40, papel - 90);
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const l = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
        let a = l >= claro ? 0 : l <= tinta ? 255 : Math.round(255 * (claro - l) / (claro - tinta));
        a = Math.min(a, px[i + 3]);
        px[i + 3] = a;
        if (a > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 < 0) throw new Error('Não encontrei a assinatura na imagem. Use uma foto com fundo claro.');
    ctx.putImageData(d, 0, 0);
    const m = 6; x0 = Math.max(0, x0 - m); y0 = Math.max(0, y0 - m); x1 = Math.min(w - 1, x1 + m); y1 = Math.min(h - 1, y1 + m);
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, k2 = Math.min(1, 900 / cw);
    const o = document.createElement('canvas'); o.width = Math.round(cw * k2); o.height = Math.round(ch * k2);
    o.getContext('2d').drawImage(c, x0, y0, cw, ch, 0, 0, o.width, o.height);
    const blob = await new Promise((res) => o.toBlob(res, 'image/png'));
    if (!blob) throw new Error('Não consegui preparar a imagem.');
    return blob;
  }
  async function enviarImagem(tipo, file) {
    if (!navigator.onLine) { ui.toast('Para enviar a imagem é preciso internet.'); return; }
    try {
      const blob = await limparImagem(file);
      const url = await B.enviarArquivo(`config/${tipo}-${Date.now()}.png`, blob, 'image/png');
      const antes = cfg()[tipo];
      salvarCfg((c) => { c[tipo] = url; });
      if (antes && caminhoDe(antes)) B.apagarArquivos([caminhoDe(antes)]).catch(() => {});
      ui.toast(tipo === 'rubrica' ? 'Rubrica salva.' : 'Assinatura salva.');
      Sis.desenhar(true);
    } catch (e) { ui.toast('Não foi possível salvar a imagem: ' + e.message, 'erro'); }
  }
  /** Cartão das Configurações: assinatura, rubrica e os dados do signatário. */
  function cardConfig() {
    if (!pronto()) return '';
    const c = cfg(), r = c.responsavel;
    const slot = (tipo, rot, dica) => `<div class="as-slot"><span class="as-slot-r">${rot}</span>
      <div class="as-prev">${c[tipo] ? `<img src="${esc(c[tipo])}" alt="${rot}">` : `<span class="muted small">${dica}</span>`}</div>
      <label class="btn sm">${icone('enviar')}${c[tipo] ? 'Trocar' : 'Enviar'} imagem<input type="file" accept="image/*" data-assin-img="${tipo}" hidden></label></div>`;
    const campo = (k, rot, v) => `<label class="f"><span>${rot}</span><input class="inp" data-assin-cf="${k}" value="${esc(v || '')}"></label>`;
    return `<div class="card"><div class="hd"><div><h3>Assinatura e rubrica</h3><p>Usadas na assinatura de PDFs e nos diários de obra que você aprova. Assine num papel branco e tire uma foto de perto: o fundo sai sozinho.</p></div></div><div class="bd">
      <div class="as-slots">${slot('assinatura', 'Assinatura', 'Sem assinatura')}${slot('rubrica', 'Rubrica', 'Sem rubrica')}</div>
      <div class="grid2" style="margin-top:12px">${campo('nome', 'Nome', r.nome)}${campo('registro', 'Registro', r.registro)}${campo('cargo', 'Cargo', r.cargo)}${campo('email', 'E-mail', r.email)}</div>
      <p class="small muted">O nome e o registro saem na folha de assinatura dos PDFs e como responsável nas obras novas do Diário.</p></div></div>`;
  }
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t.matches && t.matches('[data-assin-img]') && t.files && t.files[0]) { const f = t.files[0]; t.value = ''; enviarImagem(t.dataset.assinImg, f); }
    if (t.matches && t.matches('[data-assin-cf]')) { salvarCfg((c) => { c.responsavel = Object.assign({}, c.responsavel, { [t.dataset.assinCf]: t.value.trim() }); }); ui.toast('Salvo.'); }
  });
  Sis.assinaturaConfig = { card: cardConfig };

  /* ---------- PDF ---------- */
  const hex = (buf) => Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const sha256 = async (bytes) => hex(await crypto.subtle.digest('SHA-256', bytes));
  // código de verificação: 10 letras e números sem os parecidos (0/O, 1/I/L)
  const ALFA = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  function gerarCodigo() { const r = crypto.getRandomValues(new Uint8Array(10)); return Array.from(r, (b) => ALFA[b % ALFA.length]).join(''); }
  const codigoFmt = (c) => `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
  const baixarBytes = async (url) => { const r = await fetch(url, { cache: 'force-cache' }); if (!r.ok) throw new Error('Não consegui baixar a imagem da assinatura.'); return new Uint8Array(await r.arrayBuffer()); };
  const p2 = (n) => String(n).padStart(2, '0');
  const dataHora = (d) => `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} às ${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const fuso = (d) => { const m = -d.getTimezoneOffset(); return `UTC${m >= 0 ? '+' : '-'}${p2(Math.floor(Math.abs(m) / 60))}:${p2(Math.abs(m) % 60)}`; };

  /** Tamanho da página como aparece na tela (com a rotação) e o caminho de volta para o PDF. */
  function vista(pg) {
    const cb = pg.getCropBox(), r = ((pg.getRotation().angle % 360) + 360) % 360;
    return { cb, r, W: cb.width, H: cb.height, Wd: r % 180 ? cb.height : cb.width, Hd: r % 180 ? cb.width : cb.height };
  }
  function ponto(pg, dx, dy) {
    const { cb, r, W, H } = vista(pg);
    const [x, y] = r === 90 ? [W - dy, dx] : r === 180 ? [W - dx, H - dy] : r === 270 ? [dy, H - dx] : [dx, dy];
    return { x: cb.x + x, y: cb.y + y, rotate: PDFLib.degrees(r) };
  }
  const imagem = (pg, emb, dx, dy, w, h) => pg.drawImage(emb, Object.assign(ponto(pg, dx, dy), { width: w, height: h }));
  const texto = (pg, t, dx, dy, o) => pg.drawText(t, Object.assign(ponto(pg, dx, dy), o));

  /** Quebra um texto em linhas que cabem na largura. */
  function linhas(t, font, tam, larg) {
    const out = []; let cur = '';
    String(t).split(/\s+/).forEach((p) => {
      const tent = cur ? cur + ' ' + p : p;
      if (font.widthOfTextAtSize(tent, tam) <= larg) cur = tent;
      else { if (cur) out.push(cur); cur = p; while (font.widthOfTextAtSize(cur, tam) > larg && cur.length > 1) { let k = cur.length; while (k > 1 && font.widthOfTextAtSize(cur.slice(0, k), tam) > larg) k--; out.push(cur.slice(0, k)); cur = cur.slice(k); } }
    });
    if (cur) out.push(cur);
    return out;
  }
  /** QR code desenhado em vetor (fica nítido em qualquer impressão). */
  function qr(pg, url, x, y, lado) {
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), s = lado / n, preto = PDFLib.rgb(0.12, 0.1, 0.07);
    for (let r = 0; r < n; r++) {
      let c = 0;
      while (c < n) {
        if (!q.isDark(r, c)) { c++; continue; }
        let f = c; while (f + 1 < n && q.isDark(r, f + 1)) f++;
        pg.drawRectangle({ x: x + c * s, y: y + lado - (r + 1) * s, width: (f - c + 1) * s + 0.2, height: s + 0.2, color: preto });
        c = f + 1;
      }
    }
  }

  /** Assina: rubricas, assinatura na última página e a folha de assinatura no final. */
  async function assinar() {
    const { PDFDocument, rgb, StandardFonts } = window.PDFLib;
    const c = cfg(), r = c.responsavel;
    const orig = new Uint8Array(est.bytes);
    const hashOrig = await sha256(orig);
    const codigo = gerarCodigo(), cod = codigoFmt(codigo);
    const agora = new Date();
    let doc;
    try { doc = await PDFDocument.load(orig, { updateMetadata: false }); }
    catch (e) { throw new Error(/encrypt/i.test(e.message) ? 'Este PDF é protegido por senha. Tire a proteção e tente de novo.' : 'Não consegui abrir este PDF.'); }
    const ass = await doc.embedPng(await baixarBytes(c.assinatura));
    const rub = c.rubrica ? await doc.embedPng(await baixarBytes(c.rubrica)) : null;
    const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold), fm = await doc.embedFont(StandardFonts.Courier);
    const cinza = rgb(0.43, 0.41, 0.37), tinta = rgb(0.16, 0.14, 0.09), marca = rgb(0.77, 0.24, 0.31);
    const pags = doc.getPages(), n = pags.length;
    const rotCod = `Cód. ${cod}`;
    pags.forEach((pg, i) => {
      const v = vista(pg), ultima = i === n - 1, mg = 10 * MM;
      const comRub = rub && est.rub.todas && (!ultima || est.rub.ultima);
      const w = est.rub.larg * MM, h = rub ? w * rub.height / rub.width : 0;
      const dir = est.rub.canto !== 'ie', topo = est.rub.canto === 'sd';
      const x = dir ? v.Wd - mg - w : mg, y = topo ? v.Hd - mg - h : mg + 6;
      if (comRub) imagem(pg, rub, x, y, w, h);
      // o código em toda página, junto da rubrica: liga cada folha ao registro
      const tw = f.widthOfTextAtSize(rotCod, 6);
      texto(pg, rotCod, dir ? (comRub ? x + w : v.Wd - mg) - tw : x, comRub ? (topo ? y - 9 : y - 8) : (topo ? v.Hd - mg : mg), { size: 6, font: f, color: cinza });
    });
    // assinatura na última página, onde você posicionou
    const ul = pags[n - 1], vu = vista(ul);
    const aw = est.larg * MM, ah = aw * ass.height / ass.width;
    imagem(ul, ass, est.pos.fx * vu.Wd, vu.Hd - est.pos.fy * vu.Hd - ah, aw, ah);

    // folha de assinatura
    const fl = doc.addPage([595.28, 841.89]);
    const L = 56, Rx = 595.28 - 56, larg = Rx - L;
    let y = 841.89 - 56;
    try { const lg = await doc.embedPng(await baixarBytes(`${RAIZ}img/logo.png?v=${Sis.VERSAO}`)); const lw = 118, lh = lw * lg.height / lg.width; fl.drawImage(lg, { x: L, y: y - lh, width: lw, height: lh }); y -= lh + 26; }
    catch { y -= 10; }
    fl.drawText('Folha de assinatura', { x: L, y: y - 20, size: 20, font: fb, color: marca }); y -= 36;
    linhas('Este documento foi assinado pelo responsável técnico indicado abaixo. Todas as páginas do documento trazem o código de verificação, e a última página traz a assinatura.', f, 10, larg)
      .forEach((t) => { fl.drawText(t, { x: L, y: y - 10, size: 10, font: f, color: cinza }); y -= 14; });
    y -= 14;
    fl.drawLine({ start: { x: L, y }, end: { x: Rx, y }, thickness: 0.6, color: rgb(0.85, 0.84, 0.81) }); y -= 18;
    const campo = (rot, val, x, yy, w, fonte = fb, tam = 11) => {
      fl.drawText(rot, { x, y: yy - 9, size: 8.5, font: f, color: cinza });
      let k = yy - 24;
      linhas(val, fonte, tam, w).forEach((t) => { fl.drawText(t, { x, y: k, size: tam, font: fonte, color: tinta }); k -= tam + 3; });
      return k;
    };
    const meia = (larg - 20) / 2, x2 = L + meia + 20;
    y = Math.min(campo('Documento', est.arq.name, L, y, meia), campo('Páginas', `${n} ${n === 1 ? 'página' : 'páginas'}, mais esta folha`, x2, y, meia)) - 10;
    y = Math.min(campo('Signatário', r.nome || '', L, y, meia), campo('Registro', r.registro || '', x2, y, meia)) - 10;
    y = Math.min(campo('Data e hora', `${dataHora(agora)} (${fuso(agora)})`, L, y, meia), campo('Código de verificação', cod, x2, y, meia, fb, 13)) - 10;
    fl.drawText('Impressão digital do documento original (SHA-256)', { x: L, y: y - 9, size: 8.5, font: f, color: cinza });
    fl.drawText(hashOrig.slice(0, 32), { x: L, y: y - 24, size: 9.5, font: fm, color: tinta });
    fl.drawText(hashOrig.slice(32), { x: L, y: y - 37, size: 9.5, font: fm, color: tinta });
    y -= 70;
    // bloco da assinatura
    const bw = Math.min(190, ass.width), bh = bw * ass.height / ass.width, bx = L + (meia - bw) / 2;
    fl.drawImage(ass, { x: bx, y: y - bh, width: bw, height: bh });
    y -= bh + 4;
    fl.drawLine({ start: { x: L, y }, end: { x: L + meia, y }, thickness: 0.7, color: tinta });
    const centro = (t, fonte, tam, yy) => fl.drawText(t, { x: L + (meia - fonte.widthOfTextAtSize(t, tam)) / 2, y: yy, size: tam, font: fonte, color: tinta });
    centro(r.nome || '', fb, 10.5, y - 14);
    centro([r.cargo, r.registro].filter(Boolean).join(' · '), f, 9, y - 27);
    // QR para a verificação
    const url = `${URL_VERIF}?c=${codigo}`, lado = 96, qx = Rx - lado, qy = y - 30;
    qr(fl, url, qx, qy, lado);
    const legenda = ['Confira a autenticidade', 'apontando a câmera para o', 'QR code ou em', URL_VERIF.replace(/^https?:\/\//, '').replace(/\/$/, ''), `com o código ${cod}.`];
    legenda.forEach((t, i) => { const tf = i === 0 ? fb : f; fl.drawText(t, { x: qx - 14 - tf.widthOfTextAtSize(t, 8.5), y: qy + lado - 10 - i * 12, size: 8.5, font: tf, color: i === 0 ? tinta : cinza }); });
    const emp = c.empresa || {};
    const rod = [emp.nome || 'Souza Engenharia', emp.site, emp.email].filter(Boolean).join(' · ');
    fl.drawText(rod, { x: L, y: 40, size: 8, font: f, color: cinza });
    doc.setProducer('Souza Engenharia · Assinatura de PDF');
    const saida = await doc.save();
    const hashAss = await sha256(saida);
    return { saida, codigo, cod, hashOrig, hashAss, agora, n };
  }

  /* ---------- telas ---------- */
  const assinaturas = () => B.store.lista(T, 'assinatura').filter((x) => !x.dados.doc).map((x) => Object.assign({ codigo: x.id }, x.dados)).sort((a, b) => String(b.em).localeCompare(String(a.em)));
  const linkVerif = (codigo) => `${URL_VERIF}?c=${codigo}`;
  function telaInicial(el) {
    const c = cfg(), falta = [!c.assinatura && 'a imagem da sua assinatura', !c.rubrica && 'a imagem da rubrica'].filter(Boolean);
    const l = assinaturas();
    el.innerHTML = `<div class="pagehead"><div><h1>Assinar PDF</h1><p>Rubrica em cada página, assinatura na última e a folha de assinatura com o código de verificação</p></div></div>
      ${falta.length ? `<a class="r-aviso" href="#/configuracoes">${icone('info')}<span>Falta ${falta.join(' e ')}. Envie em Configurações, no quadro "Assinatura e rubrica".</span></a>` : ''}
      <label class="card as-drop ${c.assinatura ? '' : 'off'}" data-q="as-drop">${icone('caneta')}<b>Escolher o PDF</b><span>ou arraste o arquivo para cá</span><input type="file" accept="application/pdf,.pdf" data-q="as-arq" hidden ${c.assinatura ? '' : 'disabled'}></label>
      <section class="card"><div class="hd"><div><h3>Documentos assinados</h3><p>O código de cada um abre a página de verificação, com o documento.</p></div></div><div class="bd">
        ${l.length ? `<div class="as-lista">${l.map((d) => `<div class="as-it"><span class="as-it-ic">${icone('nota')}</span><span class="as-it-t"><b>${esc(d.nome)}</b><small>${esc(dataHora(new Date(d.em)))} · ${d.paginas} ${d.paginas === 1 ? 'página' : 'páginas'} · código ${esc(codigoFmt(d.codigo))}${d.drive ? '' : ' · sem cópia no Drive'}</small></span>
            <span class="as-it-a">${d.drive ? `<a class="btn sm ghost" href="${esc(d.drive.url)}" target="_blank" rel="noopener">${icone('externo')}Abrir</a>` : ''}<button class="btn sm ghost" data-a="as-copiar" data-c="${esc(d.codigo)}">${icone('copiar2')}Link de verificação</button></span></div>`).join('')}</div>`
          : '<p class="small muted">Nenhum documento assinado ainda.</p>'}</div></section>`;
    const drop = $('[data-q=as-drop]', el), inp = $('[data-q=as-arq]', el);
    inp.addEventListener('change', () => { if (inp.files[0]) abrirPdf(inp.files[0]); });
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('sobre'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('sobre'));
    drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('sobre'); const f2 = e.dataTransfer.files[0]; if (f2 && c.assinatura) abrirPdf(f2); });
  }
  async function abrirPdf(file) {
    if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { ui.toast('Escolha um arquivo PDF.'); return; }
    try {
      ui.toast('Abrindo o PDF…');
      await libs();
      const bytes = await file.arrayBuffer();
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
      est.arq = file; est.bytes = bytes; est.nPag = pdf.numPages; est.pdf = pdf; est.ultimo = null;
      est.pos = null;
      location.hash = '#/assinar/documento';
    } catch (e) { ui.alerta({ titulo: 'Não consegui abrir este PDF', msg: /password/i.test(e.message || '') ? 'O PDF é protegido por senha. Tire a proteção e tente de novo.' : e.message }); }
  }

  function telaDocumento(el) {
    if (!est.arq) { location.replace('#/assinar'); return; }
    const c = cfg();
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/assinar" data-a="as-cancelar" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>${esc(est.arq.name)}</b><span>${est.nPag} ${est.nPag === 1 ? 'página' : 'páginas'} · arraste a assinatura para o lugar dela na última página</span></div></div>
      <div class="as-ed">
        <section class="card as-folha-c"><div class="bd"><div class="as-folha" data-q="folha"><canvas data-q="cv"></canvas>
          <div class="as-box" data-q="box" role="slider" tabindex="0" aria-label="Posição da assinatura"><img src="${esc(c.assinatura)}" alt="Assinatura" draggable="false"></div>
          ${c.rubrica ? `<img class="as-rub-prev" data-q="rub" src="${esc(c.rubrica)}" alt="" hidden>` : ''}</div>
          <p class="small muted" style="margin-top:8px">Última página (${est.nPag}). Arraste com o mouse ou com o dedo; no teclado, use as setas.</p></div></section>
        <section class="card as-op"><div class="hd"><h3>Assinatura</h3></div><div class="bd">
          <label class="f"><span>Largura da assinatura: <b data-q="larg-v">${est.larg} mm</b></span><input type="range" min="30" max="90" step="1" value="${est.larg}" data-q="larg"></label>
          <h4 class="as-sub">Rubrica</h4>
          ${c.rubrica ? `<label class="chk"><input type="checkbox" data-q="rub-todas" ${est.rub.todas ? 'checked' : ''}> <span>Rubricar todas as páginas</span></label>
          <label class="chk"><input type="checkbox" data-q="rub-ultima" ${est.rub.ultima ? 'checked' : ''}> <span>Rubricar também a última (onde vai a assinatura)</span></label>
          <label class="f" style="margin-top:8px"><span>Posição</span><select class="inp" data-q="rub-canto">${CANTOS.map(([k, n]) => `<option value="${k}" ${est.rub.canto === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="f"><span>Largura da rubrica: <b data-q="rlarg-v">${est.rub.larg} mm</b></span><input type="range" min="10" max="30" step="1" value="${est.rub.larg}" data-q="rlarg"></label>`
          : '<p class="small muted">Sem imagem de rubrica. Envie em <a href="#/configuracoes">Configurações</a>.</p>'}
          <p class="as-nota">${icone('info')}<span>No final entra a folha de assinatura com o código de verificação, o QR code e a impressão digital do original. O código também vai em todas as páginas.</span></p>
          <button class="btn primary grande" data-a="as-assinar" style="width:100%">${icone('caneta')}Assinar e baixar</button></div></section>
      </div>`;
    desenharFolha(el);
    const ligar = (q, fn, ev = 'input') => { const i = $(`[data-q=${q}]`, el); if (i) i.addEventListener(ev, () => { fn(i); posicionar(el); }); };
    ligar('larg', (i) => { est.larg = +i.value; $('[data-q=larg-v]', el).textContent = est.larg + ' mm'; });
    ligar('rlarg', (i) => { est.rub.larg = +i.value; $('[data-q=rlarg-v]', el).textContent = est.rub.larg + ' mm'; });
    ligar('rub-todas', (i) => { est.rub.todas = i.checked; }, 'change');
    ligar('rub-ultima', (i) => { est.rub.ultima = i.checked; }, 'change');
    ligar('rub-canto', (i) => { est.rub.canto = i.value; }, 'change');
    arrastar(el);
  }
  /** Desenha a última página (pdf.js) do tamanho do quadro. */
  async function desenharFolha(el) {
    const pg = await est.pdf.getPage(est.nPag);
    const folha = $('[data-q=folha]', el), cv = $('[data-q=cv]', el);
    if (!folha || !cv) return;
    const v1 = pg.getViewport({ scale: 1 });
    const larg = Math.min(folha.clientWidth || 520, 620), esc1 = larg / v1.width, dpr = Math.min(2, window.devicePixelRatio || 1);
    const vp = pg.getViewport({ scale: esc1 * dpr });
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    cv.style.width = larg + 'px'; cv.style.height = Math.round(v1.height * esc1) + 'px';
    folha.style.width = larg + 'px';
    est.dims = { wPt: v1.width, hPt: v1.height, wPx: larg, hPx: v1.height * esc1 };
    if (!est.pos) { const w = est.larg * MM / v1.width; est.pos = { fx: (1 - w) / 2, fy: 0.68 }; }
    posicionar(el);
    await pg.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  }
  const alturaAss = () => { const img = $('[data-q=box] img'); const k = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.4; return est.larg * MM * k; };
  function posicionar(el) {
    const d = est.dims; if (!d) return;
    const box = $('[data-q=box]', el), w = est.larg * MM, h = alturaAss();
    est.pos.fx = Math.max(0, Math.min(1 - w / d.wPt, est.pos.fx));
    est.pos.fy = Math.max(0, Math.min(1 - h / d.hPt, est.pos.fy));
    Object.assign(box.style, { left: est.pos.fx * d.wPx + 'px', top: est.pos.fy * d.hPx + 'px', width: (w / d.wPt) * d.wPx + 'px', height: (h / d.hPt) * d.hPx + 'px' });
    const rub = $('[data-q=rub]', el);
    if (rub) {
      rub.hidden = !(est.rub.todas && est.rub.ultima);
      const rw = est.rub.larg * MM, rh = rub.naturalWidth ? rw * rub.naturalHeight / rub.naturalWidth : rw * 0.6, mg = 10 * MM;
      const dir = est.rub.canto !== 'ie', topo = est.rub.canto === 'sd';
      const x = dir ? d.wPt - mg - rw : mg, yTop = topo ? mg : d.hPt - mg - 6 - rh;
      Object.assign(rub.style, { left: (x / d.wPt) * d.wPx + 'px', top: (yTop / d.hPt) * d.hPx + 'px', width: (rw / d.wPt) * d.wPx + 'px' });
    }
  }
  function arrastar(el) {
    const box = $('[data-q=box]', el), folha = $('[data-q=folha]', el);
    let ini = null;
    box.addEventListener('pointerdown', (e) => { e.preventDefault(); box.setPointerCapture(e.pointerId); ini = { x: e.clientX, y: e.clientY, fx: est.pos.fx, fy: est.pos.fy }; box.classList.add('movendo'); });
    box.addEventListener('pointermove', (e) => {
      if (!ini || !est.dims) return;
      est.pos.fx = ini.fx + (e.clientX - ini.x) / est.dims.wPx; est.pos.fy = ini.fy + (e.clientY - ini.y) / est.dims.hPx;
      posicionar(el);
    });
    const fim = () => { ini = null; box.classList.remove('movendo'); };
    box.addEventListener('pointerup', fim); box.addEventListener('pointercancel', fim);
    box.addEventListener('keydown', (e) => {
      const p = e.shiftKey ? 0.05 : 0.01, mv = { ArrowLeft: [-p, 0], ArrowRight: [p, 0], ArrowUp: [0, -p], ArrowDown: [0, p] }[e.key];
      if (!mv) return; e.preventDefault(); est.pos.fx += mv[0]; est.pos.fy += mv[1]; posicionar(el);
    });
    const img = $('img', box); if (img && !img.complete) img.addEventListener('load', () => posicionar(el));
    const rub = $('[data-q=rub]', el); if (rub && !rub.complete) rub.addEventListener('load', () => posicionar(el));
    void folha;
  }

  A['as-cancelar'] = () => { est.arq = null; est.bytes = null; est.pdf = null; };
  A['as-copiar'] = async (b) => {
    const url = linkVerif(b.dataset.c);
    try { await navigator.clipboard.writeText(url); ui.toast('Link de verificação copiado.'); } catch { ui.alerta({ titulo: 'Link de verificação', msg: url }); }
  };
  A['as-assinar'] = async (b) => {
    if (est.processando) return;
    const c = cfg();
    if (!c.assinatura) { ui.toast('Envie a imagem da sua assinatura em Configurações.'); return; }
    est.processando = true; b.disabled = true; const rot = b.innerHTML; b.textContent = 'Assinando…';
    let res;
    try { res = await assinar(); }
    catch (e) { est.processando = false; b.disabled = false; b.innerHTML = rot; ui.alerta({ titulo: 'Não foi possível assinar', msg: e.message }); return; }
    const base = est.arq.name.replace(/\.pdf$/i, '');
    const nome = `${base}_assinado.pdf`;
    const blob = new Blob([res.saida], { type: 'application/pdf' });
    ui.baixarArquivo(nome, blob);
    // registro (só texto) e a cópia no Drive, para a verificação mostrar o documento
    const reg = { nome: est.arq.name, arquivo: nome, paginas: res.n, signatario: c.responsavel.nome, registro: c.responsavel.registro, cargo: c.responsavel.cargo, em: res.agora.toISOString(), hashOriginal: res.hashOrig, hashAssinado: res.hashAss, tamanho: res.saida.length };
    let aviso = '';
    if (!c.ponte.url) aviso = 'A ponte do Google Drive não está configurada: a página de verificação vai mostrar os dados, mas não o documento.';
    else if (!navigator.onLine) aviso = 'Sem internet: a cópia no Drive não foi enviada. A página de verificação vai mostrar os dados, mas não o documento.';
    else if (res.saida.length > 35 * 1024 * 1024) aviso = 'O PDF é grande demais para a ponte do Drive (mais de 35 MB).';
    else {
      b.textContent = 'Guardando no Drive…';
      try {
        const d = new Date();
        const r = await B.ponte({ acao: 'foto', obra: 'Documentos assinados', dia: `${d.getFullYear()}-${p2(d.getMonth() + 1)}`, nome: B.nomePasta(`${base}_assinado - ${res.cod}.pdf`), base64: await B.blobBase64(blob), tipo: 'application/pdf' });
        reg.drive = { id: r.id, url: r.url };
      } catch (e) { aviso = 'A cópia no Drive não foi enviada: ' + e.message; }
    }
    B.store.salvar(T, res.codigo, 'assinatura', reg, null);
    est.processando = false;
    est.arq = null; est.bytes = null; est.pdf = null;
    location.hash = '#/assinar';
    ui.abrirModal({
      titulo: 'Documento assinado', sub: esc(nome),
      corpo: `<div class="r-codbox"><div><span>Código de verificação</span><b class="r-cod-v">${esc(res.cod)}</b></div><div><span>Páginas</span><b>${res.n} + folha de assinatura</b></div></div>
        <p class="small muted" style="margin-top:10px">O arquivo foi baixado. Quem receber pode conferir em ${esc(URL_VERIF.replace(/^https?:\/\//, ''))} com o código ou pelo QR code da última folha.</p>
        ${aviso ? `<p class="fs-quando">${icone('alerta')}${esc(aviso)}</p>` : ''}`,
      botoes: [{ rot: 'Fechar' }, { rot: 'Copiar link de verificação', classe: 'primary', acao: async () => { try { await navigator.clipboard.writeText(linkVerif(res.codigo)); ui.toast('Link copiado.'); } catch { ui.alerta({ titulo: 'Link de verificação', msg: linkVerif(res.codigo) }); } } }],
    });
  };

  function render(el, partes) {
    if (!B.pronto || !B.pronto()) { el.innerHTML = '<div class="empty">Carregando…</div>'; B.iniciar().then(() => Sis.desenhar(true)).catch(() => {}); return; }
    if (!B.conectado() || B.perfil() !== 'master') { el.innerHTML = '<div class="pagehead"><div><h1>Assinar PDF</h1></div></div><div class="card"><div class="empty"><b>Conecte o Diário de obra primeiro</b>A assinatura usa as imagens e a ponte do Drive do Diário de obra. <a href="#/rdo">Conectar</a></div></div>'; return; }
    if (partes[0] === 'documento') { if (!est.arq) { location.replace('#/assinar'); return; } if ($('.as-ed', el) && document.querySelector('[data-q=cv]')) return; telaDocumento(el); return; }
    telaInicial(el);
  }
  Sis.modulo({ id: 'assinar', nome: 'Assinar PDF', desc: 'Rubrica, assinatura e verificação', icone: 'caneta', sistema: true, render });
})();
