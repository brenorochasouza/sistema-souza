'use strict';
/* =========================================================
   Assinar PDF (só o master). Tudo acontece no aparelho:
   rubrica em cada página, a assinatura na página escolhida (a
   última já vem marcada; quando ela é anexo, você troca) e uma
   folha de assinatura no final com o código de verificação, o QR
   code e o SHA-256 do original. O PDF assinado vai para o seu
   Drive pela ponte; no banco fica só o registro (tabela
   "portal", tipo "assinatura"), que a página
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
  const est = { arq: null, bytes: null, nPag: 0, pag: 0, pos: null, moveu: false, larg: 50, rub: { todas: true, naAssinada: false, canto: 'id', larg: 16 }, ultimo: null, processando: false, dims: null };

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
  const dentro = (v, max) => Math.max(0, Math.min(max, v));
  /** Onde a assinatura aparece antes de você arrastar: no meio, a dois terços da página. */
  const posPadrao = (wPt) => ({ fx: (1 - est.larg * MM / wPt) / 2, fy: 0.68 });
  const imagem = (pg, emb, dx, dy, w, h) => pg.drawImage(emb, Object.assign(ponto(pg, dx, dy), { width: w, height: h }));
  const texto = (pg, t, dx, dy, o) => pg.drawText(t, Object.assign(ponto(pg, dx, dy), o));

  // as letras do PDF só têm os caracteres do português e afins: acento gravado em duas partes (Mac) vira uma letra só; emoji sai
  const EXTRAS = '\u20AC\u201A\u0192\u201E\u2026\u2020\u2021\u02C6\u2030\u0160\u2039\u0152\u017D\u2018\u2019\u201C\u201D\u2022\u2013\u2014\u02DC\u2122\u0161\u203A\u0153\u017E\u0178';
  const cabeNoPdf = (ch) => (ch >= ' ' && ch <= '~') || (ch >= '\u00A0' && ch <= '\u00FF') || EXTRAS.includes(ch);
  function imprimivel(t) {
    return Array.from(String(t == null ? '' : t).normalize('NFC')).map((ch) => (cabeNoPdf(ch) ? ch : /\s/.test(ch) ? ' ' : Array.from(ch.normalize('NFKD')).filter(cabeNoPdf).join(''))).join('').replace(/ {2,}/g, ' ').trim();
  }
  /** O PDF já traz assinatura digital (certificado)? Mexer no arquivo a invalida. */
  const temAssinaturaDigital = (bytes) => /\/ByteRange\s*\[/.test(new TextDecoder('latin1').decode(bytes));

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

  /** Assina: rubricas, assinatura na página escolhida e a folha de assinatura no final. */
  async function assinar() {
    const { PDFDocument, rgb, StandardFonts } = window.PDFLib;
    const c = cfg(), rs = c.responsavel;
    const r = { nome: imprimivel(rs.nome), registro: imprimivel(rs.registro), cargo: imprimivel(rs.cargo) };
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
    const pagAssin = Math.min(Math.max(1, est.pag || n), n);
    const rotCod = `Cód. ${cod}`;
    pags.forEach((pg, i) => {
      const v = vista(pg), assinada = i === pagAssin - 1, mg = 10 * MM;
      const comRub = rub && est.rub.todas && (!assinada || est.rub.naAssinada);
      const w = est.rub.larg * MM, h = rub ? w * rub.height / rub.width : 0;
      const dir = est.rub.canto !== 'ie', topo = est.rub.canto === 'sd';
      const x = dir ? v.Wd - mg - w : mg, y = topo ? v.Hd - mg - h : mg + 6;
      if (comRub) imagem(pg, rub, x, y, w, h);
      // o código em toda página, junto da rubrica: liga cada folha ao registro
      const tw = f.widthOfTextAtSize(rotCod, 6);
      texto(pg, rotCod, dir ? (comRub ? x + w : v.Wd - mg) - tw : x, comRub ? (topo ? y - 9 : y - 8) : (topo ? v.Hd - mg : mg), { size: 6, font: f, color: cinza });
    });
    // assinatura na página escolhida, onde você posicionou
    const pa = pags[pagAssin - 1], va = vista(pa);
    const aw = est.larg * MM, ah = aw * ass.height / ass.width, pos = est.pos || posPadrao(va.Wd);
    const ax = dentro(pos.fx * va.Wd, va.Wd - aw), ay = dentro(pos.fy * va.Hd, va.Hd - ah);
    imagem(pa, ass, ax, va.Hd - ay - ah, aw, ah);

    // folha de assinatura
    const fl = doc.addPage([595.28, 841.89]);
    const L = 56, Rx = 595.28 - 56, larg = Rx - L;
    let y = 841.89 - 56;
    try { const lg = await doc.embedPng(await baixarBytes(`${RAIZ}img/logo.png?v=${Sis.VERSAO}`)); const lw = 118, lh = lw * lg.height / lg.width; fl.drawImage(lg, { x: L, y: y - lh, width: lw, height: lh }); y -= lh + 26; }
    catch { y -= 10; }
    fl.drawText('Folha de assinatura', { x: L, y: y - 20, size: 20, font: fb, color: marca }); y -= 36;
    linhas(`Este documento foi assinado pelo responsável técnico indicado abaixo. ${n === 1 ? 'A página traz a assinatura e o código de verificação.' : `Todas as páginas do documento trazem o código de verificação. A assinatura está na página ${pagAssin}.`}`, f, 10, larg)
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
    y = Math.min(campo('Documento', imprimivel(est.arq.name) || 'documento.pdf', L, y, meia), campo('Páginas', `${n} ${n === 1 ? 'página' : 'páginas'}, mais esta folha`, x2, y, meia)) - 10;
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
    const rod = [emp.nome || 'Souza Engenharia', emp.site, emp.email].map(imprimivel).filter(Boolean).join(' · ');
    fl.drawText(rod, { x: L, y: 40, size: 8, font: f, color: cinza });
    doc.setProducer('Souza Engenharia · Assinatura de PDF');
    const saida = await doc.save();
    const hashAss = await sha256(saida);
    return { saida, codigo, cod, hashOrig, hashAss, agora, n, pagAssin };
  }

  /* ---------- registro: cópia no Drive, envio e cancelamento ---------- */
  const LIMITE_DRIVE = 35 * 1024 * 1024;
  const naMemoria = new Map(); // código -> PDF assinado que ainda não chegou ao Drive (até fechar o sistema)
  const registro = (codigo) => { const x = B.store.get(T, codigo); return x && x.tipo === 'assinatura' && !x.excluido ? x.dados : null; };
  /** Guarda o PDF assinado no Drive e anota o endereço no registro. */
  async function enviarDrive(codigo, blob) {
    const d = registro(codigo); if (!d) throw new Error('Não encontrei o registro deste documento.');
    if (!cfg().ponte.url) throw new Error('A ponte do Google Drive não está configurada.');
    if (!navigator.onLine) throw new Error('Sem internet.');
    if (blob.size > LIMITE_DRIVE) throw new Error('O PDF é grande demais para a ponte do Drive (mais de 35 MB).');
    const em = new Date(d.em), base = String(d.nome || 'documento').replace(/\.pdf$/i, '');
    const r = await B.ponte({ acao: 'foto', obra: 'Documentos assinados', dia: `${em.getFullYear()}-${p2(em.getMonth() + 1)}`, nome: B.nomePasta(`${base}_assinado - ${codigoFmt(codigo)}.pdf`), base64: await B.blobBase64(blob), tipo: 'application/pdf' });
    B.store.salvar(T, codigo, 'assinatura', Object.assign({}, registro(codigo) || d, { drive: { id: r.id, url: r.url } }), null);
    naMemoria.delete(codigo);
  }
  async function reenviar(codigo, blob) {
    ui.toast('Guardando no Drive…');
    try { await enviarDrive(codigo, blob); ui.toast('Cópia guardada no Drive.'); Sis.desenhar(true); }
    catch (e) { ui.toast('A cópia no Drive não foi enviada: ' + e.message, 'erro'); }
  }
  /** Situação do código na página pública: só abre para os outros depois que o registro sobe. */
  function pintarEnvio(box, codigo, vez = 0) {
    if (!document.body.contains(box)) return;
    const falta = B.pendente(T, codigo);
    box.className = `fs-rel-st ${falta ? 'aviso' : 'ok'}`;
    box.innerHTML = falta ? `${icone('alerta')}<span>O código ainda não funciona para quem recebe: o registro está só neste aparelho e sobe na próxima sincronização. Espere esta linha ficar verde para mandar o documento.</span>`
      : `${icone('check')}<span>Registro enviado: o código já funciona para quem recebe.</span>`;
    if (!falta) return;
    if (navigator.onLine && vez % 5 === 0) B.sync.agora();
    setTimeout(() => pintarEnvio(box, codigo, vez + 1), 2000);
  }

  /* ---------- telas ---------- */
  const assinaturas = () => B.store.lista(T, 'assinatura').filter((x) => !x.dados.doc).map((x) => Object.assign({ codigo: x.id }, x.dados)).sort((a, b) => String(b.em).localeCompare(String(a.em)));
  const linkVerif = (codigo) => `${URL_VERIF}?c=${codigo}`;
  function telaInicial(el) {
    const c = cfg(), falta = [!c.assinatura && 'a imagem da sua assinatura', !c.rubrica && 'a imagem da rubrica'].filter(Boolean);
    const l = assinaturas();
    el.innerHTML = `<div class="pagehead"><div><h1>Assinar PDF</h1><p>Rubrica em cada página, assinatura na página que você escolher e a folha de assinatura com o código de verificação</p></div></div>
      ${falta.length ? `<a class="r-aviso" href="#/configuracoes/assinatura">${icone('info')}<span>Falta ${falta.join(' e ')}. Envie em Configurações, na aba Assinatura.</span></a>` : ''}
      <label class="card as-drop ${c.assinatura ? '' : 'off'}" data-q="as-drop">${icone('caneta')}<b>Escolher o PDF</b><span>ou arraste o arquivo para cá</span><input type="file" accept="application/pdf,.pdf" data-q="as-arq" hidden ${c.assinatura ? '' : 'disabled'}></label>
      <section class="card"><div class="hd"><div><h3>Documentos assinados</h3><p>O código de cada um abre a página de verificação, com o documento.</p></div></div><div class="bd">
        ${l.length ? `<div class="as-lista">${l.map((d) => `<div class="as-it"><span class="as-it-ic">${icone('nota')}</span><span class="as-it-t"><b>${esc(d.nome)}</b><small>${esc(dataHora(new Date(d.em)))} · ${d.paginas} ${d.paginas === 1 ? 'página' : 'páginas'}${d.pagAssin && d.pagAssin !== d.paginas ? `, assinatura na página ${d.pagAssin}` : ''} · código ${esc(codigoFmt(d.codigo))}${d.drive ? '' : ' · sem cópia no Drive'}${B.pendente(T, d.codigo) ? ' · código ainda não enviado' : ''}</small>${d.cancelado ? `<small class="as-canc">Cancelado em ${esc(dataHora(new Date(d.cancelado.em)))}${d.cancelado.motivo ? `: ${esc(d.cancelado.motivo)}` : ''}</small>` : ''}</span>
            <span class="as-it-a">${d.drive ? `<a class="btn sm ghost" href="${esc(d.drive.url)}" target="_blank" rel="noopener">${icone('externo')}Abrir</a>` : `<button class="btn sm ghost" data-a="as-drive" data-c="${esc(d.codigo)}">${icone('enviar')}Enviar ao Drive</button>`}<button class="btn sm ghost" data-a="as-copiar" data-c="${esc(d.codigo)}">${icone('copiar2')}Link de verificação</button>${d.cancelado ? '' : `<button class="btn sm ghost" data-a="as-cancelar-doc" data-c="${esc(d.codigo)}">${icone('fechar')}Cancelar</button>`}</span></div>`).join('')}</div>`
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
      if (temAssinaturaDigital(bytes) && !(await ui.confirmar({ titulo: 'Este PDF já tem assinatura digital', msg: 'Se você assinar aqui, a assinatura digital que já está no arquivo deixa de valer.\nPara manter as duas, assine com o certificado digital no programa dele, sem passar por aqui.', ok: 'Assinar mesmo assim', perigo: true }))) return;
      const pdf = await window.pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
      est.arq = file; est.bytes = bytes; est.nPag = pdf.numPages; est.pag = pdf.numPages; est.pdf = pdf; est.ultimo = null;
      est.pos = null; est.moveu = false;
      location.hash = '#/assinar/documento';
    } catch (e) { ui.alerta({ titulo: 'Não consegui abrir este PDF', msg: /password/i.test(e.message || '') ? 'O PDF é protegido por senha. Tire a proteção e tente de novo.' : e.message }); }
  }

  function telaDocumento(el) {
    if (!est.arq) { location.replace('#/assinar'); return; }
    const c = cfg();
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/assinar" data-a="as-cancelar" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>${esc(est.arq.name)}</b><span>${est.nPag} ${est.nPag === 1 ? 'página' : 'páginas'} · ${est.nPag > 1 ? 'escolha a página e ' : ''}arraste a assinatura para o lugar dela</span></div></div>
      <div class="as-ed">
        <section class="card as-folha-c"><div class="bd">
          ${est.nPag > 1 ? `<div class="as-pag"><button class="btn icon" data-a="as-pag" data-p="-1" aria-label="Página anterior">${icone('esq')}</button>
            <label>Página <input class="inp" data-q="pag" inputmode="numeric" autocomplete="off" aria-label="Página da assinatura"> de ${est.nPag}</label>
            <button class="btn icon" data-a="as-pag" data-p="1" aria-label="Próxima página">${icone('dir')}</button></div>
          <div class="as-nomes" data-q="nomes" hidden></div>` : ''}
          <div class="as-folha" data-q="folha"><canvas data-q="cv"></canvas>
          <div class="as-box" data-q="box" role="slider" tabindex="0" aria-label="Posição da assinatura"><img src="${esc(c.assinatura)}" alt="Assinatura" draggable="false"></div>
          ${c.rubrica ? `<img class="as-rub-prev" data-q="rub" src="${esc(c.rubrica)}" alt="" hidden>` : ''}</div>
          <p class="small muted" style="margin-top:8px">Arraste a assinatura com o mouse ou com o dedo; no teclado, use as setas.</p></div></section>
        <section class="card as-op"><div class="hd"><h3>Assinatura</h3></div><div class="bd">
          <label class="f"><span>Largura da assinatura: <b data-q="larg-v">${est.larg} mm</b></span><input type="range" min="30" max="90" step="1" value="${est.larg}" data-q="larg"></label>
          <h4 class="as-sub">Rubrica</h4>
          ${c.rubrica ? `<label class="chk"><input type="checkbox" data-q="rub-todas" ${est.rub.todas ? 'checked' : ''}> <span>Rubricar todas as páginas</span></label>
          <label class="chk"><input type="checkbox" data-q="rub-assinada" ${est.rub.naAssinada ? 'checked' : ''}> <span>Rubricar também a página da assinatura</span></label>
          <label class="f" style="margin-top:8px"><span>Posição</span><select class="inp" data-q="rub-canto">${CANTOS.map(([k, n]) => `<option value="${k}" ${est.rub.canto === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="f"><span>Largura da rubrica: <b data-q="rlarg-v">${est.rub.larg} mm</b></span><input type="range" min="10" max="30" step="1" value="${est.rub.larg}" data-q="rlarg"></label>`
          : '<p class="small muted">Sem imagem de rubrica. Envie em <a href="#/configuracoes/assinatura">Configurações</a>.</p>'}
          <p class="as-nota">${icone('info')}<span>No final entra a folha de assinatura com o código de verificação, o QR code e a impressão digital do original. O código também vai em todas as páginas.</span></p>
          ${est.nPag > 1 ? '<p class="as-onde" data-q="onde"></p>' : ''}
          <button class="btn primary grande" data-a="as-assinar" style="width:100%">${icone('caneta')}Assinar e baixar</button></div></section>
      </div>`;
    mostrarPagina(el);
    procurarNome(el);
    const pag = $('[data-q=pag]', el);
    if (pag) {
      let espera = null;
      pag.addEventListener('focus', () => pag.select());
      pag.addEventListener('input', () => { clearTimeout(espera); const v = parseInt(pag.value, 10); if (v >= 1 && v <= est.nPag) espera = setTimeout(() => irPara(v), 450); });
      pag.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pag.blur(); } });
      pag.addEventListener('change', () => { clearTimeout(espera); irPara(parseInt(pag.value.replace(/\D/g, ''), 10) || est.pag); });
    }
    const ligar = (q, fn, ev = 'input') => { const i = $(`[data-q=${q}]`, el); if (i) i.addEventListener(ev, () => { fn(i); posicionar(el); }); };
    ligar('larg', (i) => { est.larg = +i.value; $('[data-q=larg-v]', el).textContent = est.larg + ' mm'; });
    ligar('rlarg', (i) => { est.rub.larg = +i.value; $('[data-q=rlarg-v]', el).textContent = est.rub.larg + ' mm'; });
    ligar('rub-todas', (i) => { est.rub.todas = i.checked; }, 'change');
    ligar('rub-assinada', (i) => { est.rub.naAssinada = i.checked; }, 'change');
    ligar('rub-canto', (i) => { est.rub.canto = i.value; }, 'change');
    arrastar(el);
  }
  /** Troca a página que recebe a assinatura. */
  function irPara(n) {
    const el = document.querySelector('.as-ed'); if (!el || !est.pdf) return;
    n = Math.min(Math.max(1, n), est.nPag);
    const mudou = n !== est.pag;
    est.pag = n;
    mostrarPagina(el, mudou);
  }
  function mostrarPagina(el, desenhar = true) {
    const pag = $('[data-q=pag]', el);
    if (pag) {
      pag.value = est.pag;
      $$('[data-a=as-pag][data-p]', el).forEach((b) => { b.disabled = +b.dataset.p < 0 ? est.pag <= 1 : est.pag >= est.nPag; });
      $$('[data-a=as-pag][data-n]', el).forEach((b) => b.classList.toggle('on', +b.dataset.n === est.pag));
      $('[data-q=onde]', el).innerHTML = `A assinatura vai na página <b>${est.pag}</b> de ${est.nPag}.`;
    }
    if (desenhar) desenharFolha(el);
  }
  /** Páginas em que o seu nome aparece: atalho para achar a da assinatura quando há anexos no final. */
  async function procurarNome(el) {
    const so = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    const pdf = est.pdf, nome = so(String(cfg().responsavel.nome || '').replace(/^\s*(eng|arq|dr)\S*\s+/i, '')), achou = [];
    if (nome.length < 6 || est.nPag < 2) return;
    try {
      for (let i = 1; i <= pdf.numPages; i++) {
        const t = await (await pdf.getPage(i)).getTextContent();
        if (est.pdf !== pdf) return;
        if (so(t.items.map((x) => x.str).join('')).includes(nome)) achou.push(i);
        if (achou.length > 5) return; // está no cabeçalho ou no rodapé de todas: não ajuda
      }
    } catch { return; }
    const q = $('[data-q=nomes]', el);
    if (!q || !achou.length || (achou.length === 1 && achou[0] === est.nPag)) return;
    q.innerHTML = `<span>Seu nome está ${achou.length === 1 ? 'na página' : 'nas páginas'}</span>${achou.map((n) => `<button class="btn sm" data-a="as-pag" data-n="${n}">${n}</button>`).join('')}`;
    q.hidden = false;
    mostrarPagina(el, false);
  }
  /** Desenha a página escolhida (pdf.js) do tamanho do quadro. A página de antes fica, apagada, até a nova estar pronta. */
  let _vez = 0, _tarefa = null;
  const cabe = (folha) => { const w = folha.style.width; folha.style.width = ''; const c = folha.clientWidth || 520; folha.style.width = w; return Math.min(c, 620); };
  async function desenharFolha(el) {
    const vez = ++_vez, folha = $('[data-q=folha]', el), cv = $('[data-q=cv]', el);
    if (!folha || !cv) return;
    folha.classList.add('trocando');
    if (_tarefa) { _tarefa.cancel(); _tarefa = null; }
    const pg = await est.pdf.getPage(est.pag);
    if (vez !== _vez) return;
    const v1 = pg.getViewport({ scale: 1 });
    const larg = cabe(folha), esc1 = larg / v1.width, dpr = Math.min(2, window.devicePixelRatio || 1);
    const vp = pg.getViewport({ scale: esc1 * dpr });
    const ajustar = () => {
      cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
      cv.style.width = larg + 'px'; cv.style.height = Math.round(v1.height * esc1) + 'px';
      folha.style.width = larg + 'px';
      est.dims = { wPt: v1.width, hPt: v1.height, wPx: larg, hPx: v1.height * esc1 };
      if (!est.pos || !est.moveu) est.pos = posPadrao(v1.width); // depois de arrastar, o lugar vale também na outra página
      posicionar(el);
    };
    if (!folha.dataset.pag) ajustar();
    const tela = document.createElement('canvas'); tela.width = Math.round(vp.width); tela.height = Math.round(vp.height);
    try { _tarefa = pg.render({ canvasContext: tela.getContext('2d'), viewport: vp }); await _tarefa.promise; } catch { /* trocou de página no meio, ou parte dela não desenha: fica o que deu */ }
    if (vez !== _vez) return;
    _tarefa = null;
    ajustar();
    cv.getContext('2d').drawImage(tela, 0, 0);
    folha.dataset.pag = est.pag;
    folha.classList.remove('trocando');
  }
  // girou o celular ou mudou a janela: a prévia acompanha, para a assinatura cair onde você está vendo
  let _girou = null;
  window.addEventListener('resize', () => {
    clearTimeout(_girou);
    _girou = setTimeout(() => {
      const el = document.querySelector('.as-ed'), folha = el && $('[data-q=folha]', el);
      if (folha && est.pdf && est.dims && Math.abs(cabe(folha) - est.dims.wPx) > 4) desenharFolha(el);
    }, 200);
  });
  const alturaAss = () => { const img = $('[data-q=box] img'); const k = img && img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0.4; return est.larg * MM * k; };
  function posicionar(el) {
    const d = est.dims; if (!d || !est.pos) return;
    const box = $('[data-q=box]', el), w = est.larg * MM, h = alturaAss();
    est.pos.fx = dentro(est.pos.fx, 1 - w / d.wPt);
    est.pos.fy = dentro(est.pos.fy, 1 - h / d.hPt);
    Object.assign(box.style, { left: est.pos.fx * d.wPx + 'px', top: est.pos.fy * d.hPx + 'px', width: (w / d.wPt) * d.wPx + 'px', height: (h / d.hPt) * d.hPx + 'px' });
    const rub = $('[data-q=rub]', el);
    if (rub) {
      rub.hidden = !(est.rub.todas && est.rub.naAssinada);
      const rw = est.rub.larg * MM, rh = rub.naturalWidth ? rw * rub.naturalHeight / rub.naturalWidth : rw * 0.6, mg = 10 * MM;
      const dir = est.rub.canto !== 'ie', topo = est.rub.canto === 'sd';
      const x = dir ? d.wPt - mg - rw : mg, yTop = topo ? mg : d.hPt - mg - 6 - rh;
      Object.assign(rub.style, { left: (x / d.wPt) * d.wPx + 'px', top: (yTop / d.hPt) * d.hPx + 'px', width: (rw / d.wPt) * d.wPx + 'px' });
    }
  }
  function arrastar(el) {
    const box = $('[data-q=box]', el), folha = $('[data-q=folha]', el);
    let ini = null;
    box.addEventListener('pointerdown', (e) => { e.preventDefault(); if (!est.pos) return; box.setPointerCapture(e.pointerId); ini = { x: e.clientX, y: e.clientY, fx: est.pos.fx, fy: est.pos.fy }; box.classList.add('movendo'); });
    box.addEventListener('pointermove', (e) => {
      if (!ini || !est.dims) return;
      est.moveu = true;
      est.pos.fx = ini.fx + (e.clientX - ini.x) / est.dims.wPx; est.pos.fy = ini.fy + (e.clientY - ini.y) / est.dims.hPx;
      posicionar(el);
    });
    const fim = () => { ini = null; box.classList.remove('movendo'); };
    box.addEventListener('pointerup', fim); box.addEventListener('pointercancel', fim);
    box.addEventListener('keydown', (e) => {
      const p = e.shiftKey ? 0.05 : 0.01, mv = { ArrowLeft: [-p, 0], ArrowRight: [p, 0], ArrowUp: [0, -p], ArrowDown: [0, p] }[e.key];
      if (!mv || !est.pos) return; e.preventDefault(); est.moveu = true; est.pos.fx += mv[0]; est.pos.fy += mv[1]; posicionar(el);
    });
    const img = $('img', box); if (img && !img.complete) img.addEventListener('load', () => posicionar(el));
    const rub = $('[data-q=rub]', el); if (rub && !rub.complete) rub.addEventListener('load', () => posicionar(el));
    void folha;
  }

  A['as-pag'] = (b) => irPara(b.dataset.n ? +b.dataset.n : est.pag + +b.dataset.p);
  A['as-cancelar'] = () => { est.arq = null; est.bytes = null; est.pdf = null; };
  A['as-copiar'] = async (b) => {
    const url = linkVerif(b.dataset.c);
    try { await navigator.clipboard.writeText(url); ui.toast('Link de verificação copiado.'); } catch { ui.alerta({ titulo: 'Link de verificação', msg: url }); }
  };
  A['as-drive'] = (b) => {
    const codigo = b.dataset.c, blob = naMemoria.get(codigo);
    if (blob) { reenviar(codigo, blob); return; }
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'application/pdf,.pdf';
    inp.addEventListener('change', async () => {
      const f = inp.files[0], d = registro(codigo); if (!f || !d) return;
      const h = await sha256(await f.arrayBuffer());
      if (h !== d.hashAssinado) { ui.alerta({ titulo: 'Não é o arquivo assinado', msg: h === d.hashOriginal ? 'Este é o PDF original, antes da assinatura. Escolha o que foi baixado depois de assinar (termina em "_assinado").' : `Escolha o PDF assinado com o código ${codigoFmt(codigo)}, sem nenhuma alteração. Ele foi baixado com o nome "${d.arquivo || ''}".` }); return; }
      reenviar(codigo, f);
    });
    inp.click();
  };
  A['as-cancelar-doc'] = (b) => {
    const codigo = b.dataset.c, d = registro(codigo); if (!d || d.cancelado) return;
    ui.abrirModal({
      titulo: 'Cancelar documento assinado', sub: esc(d.nome),
      corpo: `<p class="small">A página de verificação passa a dizer que este documento não vale mais. O arquivo continua no Drive e com quem já recebeu.</p>
        <label class="f req"><span>Motivo (aparece para quem verificar)</span><input class="inp" name="motivo" maxlength="200" placeholder="Ex.: Substituído pela revisão 2"></label>`,
      botoes: [{ rot: 'Voltar' }, { rot: 'Cancelar documento', classe: 'primary perigo', acao: (m) => {
        const cx = $('[name=motivo]', m.el), motivo = cx.value.trim();
        if (!motivo) { cx.classList.add('erro'); cx.focus(); return; }
        const atual = registro(codigo); if (!atual) { m.fechar(); return; }
        B.store.salvar(T, codigo, 'assinatura', Object.assign({}, atual, { cancelado: { em: new Date().toISOString(), motivo } }), null);
        m.fechar(); Sis.desenhar(true);
        ui.toast('Documento cancelado.', '', { rot: 'Desfazer', fn: () => { const x = Object.assign({}, registro(codigo)); if (!x.cancelado) return; delete x.cancelado; B.store.salvar(T, codigo, 'assinatura', x, null); Sis.desenhar(true); } });
      } }],
    });
  };
  A['as-assinar'] = async (b) => {
    if (est.processando) return;
    const c = cfg();
    if (!c.assinatura) { ui.toast('Envie a imagem da sua assinatura em Configurações.'); return; }
    est.processando = true; b.disabled = true; const rot = b.innerHTML; b.textContent = 'Assinando…';
    let res;
    try { res = await assinar(); }
    catch (e) { est.processando = false; b.disabled = false; b.innerHTML = rot; ui.alerta({ titulo: 'Não foi possível assinar', msg: e.message }); return; }
    const original = est.arq.name.normalize('NFC'), base = original.replace(/\.pdf$/i, '');
    const nome = `${base}_assinado.pdf`;
    const blob = new Blob([res.saida], { type: 'application/pdf' });
    ui.baixarArquivo(nome, blob);
    // registro (só texto) e a cópia no Drive, para a verificação mostrar o documento
    const reg = { nome: original, arquivo: nome, paginas: res.n, pagAssin: res.pagAssin, signatario: c.responsavel.nome, registro: c.responsavel.registro, cargo: c.responsavel.cargo, em: res.agora.toISOString(), hashOriginal: res.hashOrig, hashAssinado: res.hashAss, tamanho: res.saida.length };
    // o registro entra antes do Drive: se o envio falhar ou a janela fechar, o código continua valendo
    B.store.salvar(T, res.codigo, 'assinatura', reg, null);
    naMemoria.set(res.codigo, blob);
    let aviso = '';
    b.textContent = 'Guardando no Drive…';
    try { await enviarDrive(res.codigo, blob); }
    catch (e) { aviso = `A cópia no Drive não foi enviada: ${e.message} Até lá, a página de verificação mostra os dados, mas não o documento. Na lista de documentos assinados, use "Enviar ao Drive".`; }
    est.processando = false;
    est.arq = null; est.bytes = null; est.pdf = null;
    location.hash = '#/assinar';
    ui.abrirModal({
      titulo: 'Documento assinado', sub: esc(nome),
      corpo: `<div class="r-codbox"><div><span>Código de verificação</span><b class="r-cod-v">${esc(res.cod)}</b></div><div><span>Páginas</span><b>${res.n} + folha de assinatura</b></div>${res.n > 1 ? `<div><span>Assinatura</span><b>Página ${res.pagAssin}</b></div>` : ''}</div>
        <p class="small muted" style="margin-top:10px">O arquivo foi baixado. Quem receber pode conferir em ${esc(URL_VERIF.replace(/^https?:\/\//, ''))} com o código ou pelo QR code da última folha.</p>
        <p class="fs-rel-st" data-q="as-envio"></p>
        ${aviso ? `<p class="fs-quando">${icone('alerta')}${esc(aviso)}</p>` : ''}`,
      aoAbrir: (el) => pintarEnvio($('[data-q=as-envio]', el), res.codigo),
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
