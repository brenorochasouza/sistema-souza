'use strict';
/* =========================================================
   Lugar das assinaturas e das rubricas no contrato, antes de
   enviar: você arrasta e muda o tamanho da sua assinatura, do lugar
   de cada pessoa e da faixa de rubricas (a sua imagem e as iniciais
   dos outros), e marca as páginas rubricadas.
   Medidas em pontos do PDF, a partir do canto de cima à esquerda.
   ========================================================= */
(function () {
  const { $, $$, esc, kvLocal } = Sis.util;
  const { ui, icone } = Sis;
  const MM = 72 / 25.4, W = 595.28, H = 841.89, L = 18 * MM, R = 16 * MM;
  const TXT = 34, COL = 236; // altura das três linhas de quem assinou e a largura delas no tamanho normal
  const VAO = 2 * MM, PE = 36; // espaço entre as rubricas e distância do rodapé
  const lim = (v, a, b) => Math.max(a, Math.min(Math.max(a, b), v));
  /** Iniciais do nome, sem "de", "da", "dos"... Igual à função "assinar". */
  const iniciais = (n) => String(n || '').trim().split(/\s+/).filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p)).map((p) => p[0].toUpperCase()).slice(0, 5).join('');
  const proporcao = (url) => new Promise((ok) => { if (!url) { ok(0); return; } const i = new Image(); i.onload = () => ok(i.naturalHeight / i.naturalWidth); i.onerror = () => ok(0); i.src = url; });

  /** o: { bytes, lugares, pessoas: [{ papel, nome, rotulo }], assinatura, rubrica (endereços das imagens), botao, aoConfirmar(m, resultado) } */
  async function abrir(o) {
    await Sis.pdfLibs();
    const [rAss, rRub, pdf] = await Promise.all([proporcao(o.assinatura), proporcao(o.rubrica), window.pdfjsLib.getDocument({ data: o.bytes.slice() }).promise]);
    const pref = kvLocal.get('assin.lugar', {}) || {}, nPag = pdf.numPages;
    const its = o.pessoas.map((p, i) => {
      const l = o.lugares[i], it = { i, pag: l.pag, x: l.x, k: 1, eu: p.papel === 'contratada', w: COL };
      if (it.eu) it.w = lim(pref.ass || 60, 30, 110) * MM;
      it.t = H - l.y - altura(it); return it;
    });
    const rub = { pags: new Set(), w: lim(pref.rub || 16, 10, 30) * MM, k: true, t: true, x: 0, y: 0, canto: 'id' };
    const assinadas = new Set(its.map((x) => x.pag));
    for (let i = 0; i < nPag; i++) if (!assinadas.has(i)) rub.pags.add(i);
    const st = { pag: its[0].pag, sel: 0, larg: 520, vez: 0, tarefa: null };

    function altura(it) { return it.eu ? it.w * rAss + TXT : TXT * it.k; }
    const largura = (it) => (it.eu ? Math.max(it.w, 170) : COL * it.k);
    /** Quem rubrica e onde fica cada um dentro da faixa. */
    function faixa() {
      const esc1 = rub.w / (16 * MM), cw = 14 * MM * esc1, h = Math.max(8 * MM * esc1, rRub ? rub.w * rRub : 0);
      const quem = o.pessoas.map((p, i) => ({ i, p })).filter(({ p }) => (p.papel === 'contratada' ? rRub : p.papel === 'contratante' ? rub.k : rub.t));
      let x = 0, y = 0, larg = 0; const cel = [];
      quem.forEach(({ i, p }) => {
        const w = p.papel === 'contratada' ? rub.w : cw;
        if (x && x + w > W - L - R) { x = 0; y += h + VAO; }
        cel.push({ i, x, y, w, h }); larg = Math.max(larg, x + w); x += w + VAO;
      });
      return { cel, w: larg, h: cel.length ? y + h : 0 };
    }
    function encostar() { const f = faixa(); if (rub.canto) { rub.x = rub.canto === 'ie' ? L : W - R - f.w; rub.y = H - PE - f.h; } rub.x = lim(rub.x, 0, W - f.w); rub.y = lim(rub.y, 0, H - f.h); return f; }
    const temRub = () => !!faixa().cel.length;

    const nomeDe = (i) => (i === 'rub' ? 'Rubricas' : o.pessoas[i].papel === 'contratada' ? 'Sua assinatura' : o.pessoas[i].nome || o.pessoas[i].rotulo);
    let el = null;
    const q = (n) => $(`[data-q="${n}"]`, el), px = (pt) => (pt / W) * st.larg;
    const girou = () => { clearTimeout(st.g); st.g = setTimeout(() => { if (!document.body.contains(el)) { window.removeEventListener('resize', girou); return; } folha(); }, 200); };
    const caixa = (x, t, w, h) => `left:${px(x)}px;top:${px(t)}px;width:${px(w)}px;height:${px(h)}px`;
    ui.abrirModal({
      titulo: 'Assinaturas e rubricas', sub: 'Arraste cada uma para o lugar. Toque numa delas para mudar o tamanho.', largo: true,
      corpo: `<div class="as-ed ca-ed"><div>
          <div class="as-pag"><button class="btn icon" type="button" data-q="ant" aria-label="Página anterior">${icone('esq')}</button><label>Página <input class="inp" data-q="pag" inputmode="numeric" autocomplete="off" aria-label="Página"> de ${nPag}</label><button class="btn icon" type="button" data-q="prox" aria-label="Próxima página">${icone('dir')}</button></div>
          <div class="as-folha" data-q="folha"><canvas data-q="cv"></canvas><div data-q="itens"></div></div></div>
        <div class="ca-lado"><h4 class="as-sub">Assinaturas</h4><div class="ca-lst" data-q="lst"></div>
          <div data-q="tam"></div>
          <h4 class="as-sub">Rubricas</h4>
          <label class="chk"><input type="checkbox" data-q="nesta"><span>Rubricar esta página</span></label>
          <div class="ca-bts"><button class="btn sm" type="button" data-q="todas">Todas as páginas</button><button class="btn sm ghost" type="button" data-q="nenhuma">Nenhuma</button></div>
          <p class="small muted" data-q="quais" style="margin:4px 0"></p>
          ${o.rubrica ? '' : '<p class="small muted">Falta a imagem da sua rubrica: envie em Configurações, na aba Empresa.</p>'}
          <label class="chk"><input type="checkbox" data-q="rk" checked><span>Iniciais do contratante</span></label>
          ${o.pessoas.length > 2 ? '<label class="chk"><input type="checkbox" data-q="rt" checked><span>Iniciais das testemunhas</span></label>' : ''}
          <label class="f"><span>Lugar das rubricas</span><select class="inp" data-q="canto"><option value="id">Inferior direito</option><option value="ie">Inferior esquerdo</option><option value="">Onde eu arrastar</option></select></label>
          <label class="f"><span>Tamanho das rubricas: <b data-q="rwv"></b></span><input type="range" min="10" max="30" step="1" data-q="rw"></label></div></div>`,
      botoes: [{ rot: 'Voltar' }, { rot: o.botao, classe: 'primary', icone: 'assinar', acao: (m) => { m.lugar = resultado(); return o.aoConfirmar(m); } }],
      aoCancelar: () => { window.removeEventListener('resize', girou); if (o.aoVoltar) o.aoVoltar(); },
      aoAbrir: (el, m) => { el.classList.add('ca-modal'); montar(el); m.limpar = () => window.removeEventListener('resize', girou); },
    });
    function montar(e) {
      el = e;
      const ir = (n) => { st.pag = lim(n, 0, nPag - 1); folha(); painel(); };
      st.ir = ir;
      q('ant').addEventListener('click', () => ir(st.pag - 1)); q('prox').addEventListener('click', () => ir(st.pag + 1));
      q('pag').addEventListener('change', () => ir((parseInt(q('pag').value, 10) || st.pag + 1) - 1));
      q('nesta').addEventListener('change', (ev) => { if (ev.target.checked) rub.pags.add(st.pag); else rub.pags.delete(st.pag); pintar(); painel(); });
      q('todas').addEventListener('click', () => { for (let i = 0; i < nPag; i++) rub.pags.add(i); pintar(); painel(); });
      q('nenhuma').addEventListener('click', () => { rub.pags.clear(); pintar(); painel(); });
      [['rk', 'k'], ['rt', 't']].forEach(([n, c]) => { if (q(n)) q(n).addEventListener('change', (ev) => { rub[c] = ev.target.checked; pintar(); painel(); }); });
      q('canto').addEventListener('change', (ev) => { rub.canto = ev.target.value; pintar(); });
      q('rw').value = Math.round(rub.w / MM); q('rwv').textContent = `${q('rw').value} mm`;
      q('rw').addEventListener('input', (ev) => { rub.w = ev.target.value * MM; q('rwv').textContent = `${ev.target.value} mm`; pintar(); });
      q('lst').addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-i]'); if (!b) return;
        const it = its[+b.dataset.i]; st.sel = it.i;
        if (b.dataset.v === 'trazer') { it.pag = st.pag; if (it.t < 60) it.t = 60; pintar(); painel(); } else ir(it.pag);
      });
      window.addEventListener('resize', girou);
      folha(); painel();
    }
    function painel() {
      q('pag').value = st.pag + 1; q('ant').disabled = !st.pag; q('prox').disabled = st.pag >= nPag - 1;
      q('lst').innerHTML = its.map((it) => `<div class="ca-l ${st.sel === it.i ? 'on' : ''}"><button type="button" data-i="${it.i}"><b>${esc(nomeDe(it.i))}</b><small>${esc([it.eu || !o.pessoas[it.i].nome ? '' : o.pessoas[it.i].rotulo, `página ${it.pag + 1}`].filter(Boolean).join(' · '))}</small></button>${it.pag !== st.pag ? `<button type="button" class="btn sm ghost" data-i="${it.i}" data-v="trazer">Trazer para esta</button>` : ''}</div>`).join('');
      const it = its[st.sel], v = it.eu ? Math.round(it.w / MM) : Math.round(it.k * 100);
      q('tam').innerHTML = it.eu && !rAss ? '<p class="small muted">Sem imagem de assinatura: sai só o seu nome. Envie em Configurações, na aba Empresa.</p>'
        : `<label class="f"><span>Tamanho: ${esc(nomeDe(it.i))}, <b data-q="tv">${v}${it.eu ? ' mm' : '%'}</b></span><input type="range" min="${it.eu ? 30 : 80}" max="${it.eu ? 110 : 160}" step="1" value="${v}" data-q="tr"></label>`;
      const r = q('tr');
      if (r) r.addEventListener('input', () => { const pe = it.t + altura(it); if (it.eu) it.w = r.value * MM; else it.k = r.value / 100; it.t = pe - altura(it); q('tv').textContent = r.value + (it.eu ? ' mm' : '%'); pintar(); }); // cresce para cima: a base fica na linha
      const ps = [...rub.pags].sort((a, b) => a - b).map((n) => n + 1);
      q('nesta').checked = rub.pags.has(st.pag);
      q('quais').textContent = !ps.length || !temRub() ? 'Nenhuma página com rubrica.' : ps.length === nPag ? 'Todas as páginas com rubrica.' : `Com rubrica: ${ps.length === 1 ? 'página' : 'páginas'} ${ps.join(', ')}.`;
      q('canto').value = rub.canto;
    }
    async function folha() {
      const vez = ++st.vez, f = q('folha'), cv = q('cv'); if (!f) return;
      f.style.width = ''; st.larg = Math.min(f.parentElement.clientWidth || 520, 620);
      f.style.width = st.larg + 'px'; cv.style.width = st.larg + 'px'; cv.style.height = px(H) + 'px'; pintar();
      f.classList.add('trocando'); if (st.tarefa) st.tarefa.cancel();
      try {
        const pg = await pdf.getPage(st.pag + 1); if (vez !== st.vez) return;
        const vp = pg.getViewport({ scale: (st.larg / W) * Math.min(2, window.devicePixelRatio || 1) }), c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        st.tarefa = pg.render({ canvasContext: c.getContext('2d'), viewport: vp }); await st.tarefa.promise; if (vez !== st.vez) return;
        cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); f.classList.remove('trocando');
      } catch { /* trocou de página no meio */ }
    }
    function pintar() {
      const box = q('itens'), foco = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.it : null;
      its.forEach((it) => { it.x = lim(it.x, 0, W - largura(it)); it.t = lim(it.t, 0, H - altura(it)); });
      const f = encostar();
      box.innerHTML = its.filter((it) => it.pag === st.pag).map((it) => {
        const p = o.pessoas[it.i], fs = (n) => `font-size:${px(n * it.k)}px;line-height:${px(10 * it.k)}px`;
        return `<div class="as-box ca-it ${st.sel === it.i ? 'on' : ''}" data-it="${it.i}" tabindex="0" role="group" aria-label="${esc(nomeDe(it.i))}" style="${caixa(it.x, it.t, largura(it), altura(it))}">${it.eu && rAss ? `<img src="${esc(o.assinatura)}" alt="" draggable="false" style="width:${px(it.w)}px;height:${px(it.w * rAss)}px">` : ''}
          <span style="${fs(6.5)}">Assinado eletronicamente por</span><b style="${fs(8.5)}">${esc(p.nome || p.rotulo)}</b><span style="${fs(7)}">CPF, data e hora</span></div>`;
      }).join('') + (rub.pags.has(st.pag) && f.cel.length ? `<div class="as-box ca-rubs" data-it="rub" tabindex="0" role="group" aria-label="Rubricas" style="${caixa(rub.x, rub.y, f.w, f.h)}">${f.cel.map((c) => { const p = o.pessoas[c.i]; return `<span style="${caixa(c.x, c.y, c.w, c.h)};font-size:${px(Math.min(c.h * 0.5, 13 * (rub.w / (16 * MM))))}px">${p.papel === 'contratada' ? `<img src="${esc(o.rubrica)}" alt="" draggable="false">` : esc(iniciais(p.nome) || 'iniciais')}</span>`; }).join('')}</div>` : '');
      $$('[data-it]', box).forEach(mover);
      if (foco != null) { const n = $(`[data-it="${foco}"]`, box); if (n) n.focus({ preventScroll: true }); }
    }
    function mover(d) {
      const id = d.dataset.it, alvo = id === 'rub' ? rub : its[+id], cy = id === 'rub' ? 'y' : 't';
      const por = (x, y) => { const f = id === 'rub' ? faixa() : null; alvo.x = lim(x, 0, W - (f ? f.w : largura(alvo))); alvo[cy] = lim(y, 0, H - (f ? f.h : altura(alvo))); if (f && rub.canto) { rub.canto = ''; q('canto').value = ''; } d.style.left = px(alvo.x) + 'px'; d.style.top = px(alvo[cy]) + 'px'; };
      let ini = null;
      d.addEventListener('pointerdown', (e) => {
        e.preventDefault(); d.setPointerCapture(e.pointerId); d.focus({ preventScroll: true }); d.classList.add('movendo');
        ini = { x: e.clientX, y: e.clientY, ax: alvo.x, ay: alvo[cy] };
        if (id !== 'rub' && st.sel !== +id) { st.sel = +id; $$('.ca-it', el).forEach((z) => z.classList.toggle('on', z === d)); painel(); }
      });
      d.addEventListener('pointermove', (e) => { if (!ini || (!ini.foi && Math.hypot(e.clientX - ini.x, e.clientY - ini.y) < 3)) return; ini.foi = true; por(ini.ax + (e.clientX - ini.x) * W / st.larg, ini.ay + (e.clientY - ini.y) * W / st.larg); });
      const fim = () => { ini = null; d.classList.remove('movendo'); }; d.addEventListener('pointerup', fim); d.addEventListener('pointercancel', fim);
      d.addEventListener('keydown', (e) => { const n = e.shiftKey ? 20 : 3, v = { ArrowLeft: [-n, 0], ArrowRight: [n, 0], ArrowUp: [0, -n], ArrowDown: [0, n] }[e.key]; if (!v) return; e.preventDefault(); por(alvo.x + v[0], alvo[cy] + v[1]); });
    }
    /** Lugar de cada pessoa (y a partir de baixo, como no PDF) e o que é meu para carimbar agora. */
    function resultado() {
      kvLocal.set('assin.lugar', { ass: Math.round(its[0].w / MM), rub: Math.round(rub.w / MM) });
      const f = encostar(), pags = [...rub.pags].sort((a, b) => a - b), meu = {};
      const lugares = its.map((it) => {
        const l = Object.assign({}, o.lugares[it.i], { pag: it.pag, x: it.x, y: H - it.t - altura(it), w: largura(it), k: it.k });
        if (it.eu && rAss) meu.ass = { pag: it.pag, x: it.x, y: l.y + TXT, w: it.w, h: it.w * rAss };
        const c = pags.length && f.cel.find((z) => z.i === it.i);
        if (c) { const r = { pags, x: rub.x + c.x, y: H - rub.y - c.y - c.h, w: c.w, h: c.h }; if (it.eu) { const h = Math.min(c.h, c.w * rRub); meu.rub = Object.assign(r, { h }); } else l.rub = r; }
        return l;
      });
      return { lugares, meu };
    }
  }
  window.ContratoPosicionar = { abrir, iniciais, proporcao };
})();
