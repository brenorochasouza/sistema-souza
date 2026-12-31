'use strict';
/* =========================================================
   Fiscalização de obras (só o master). Por enquanto, a seção
   de Ocorrências: no cadastro da obra entram as torres, os
   andares e os apartamentos por andar (com as exceções) e o
   sistema gera as unidades. Só você abre, encerra e reabre
   ocorrências; a construtora e o condomínio entram pelo portal
   para escrever observações com fotos, e a construtora marca
   como concluída. Etapas: aberta, visita feita, concluída e a
   baixa (só você), cada uma com assinatura, data e hora.
   Dados: tabela "ocorrencias" do projeto do Diário de obra (só
   texto). Fotos: no seu Google Drive, pela ponte do Diário.
   ========================================================= */
(function () {
  const B = window.RDOB, R = window.RDO, F = window.Fiscal;
  const { $, $$, esc, norm, hojeISO, dataBR, uid } = Sis.util;
  const { ui, icone } = Sis;
  const A = Sis.acoes;
  const T = 'ocorrencias';
  Object.assign(Sis.ICONES, { prancheta: F.IC.prancheta, selo: F.IC.selo, reabrir: F.IC.reabrir, foto: F.IC.foto, visita: F.IC.visita });
  const est = { filtro: 'todas', busca: '', acessos: null, carregandoAc: false };

  /* ---------- dados ---------- */
  const comId = (r) => Object.assign({ id: r.id }, r.dados);
  const obras = () => B.store.lista(T, 'obra').map(comId).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const obra = (id) => { const r = id && B.store.get(T, id); return r && r.tipo === 'obra' ? comId(r) : null; };
  const ocsDe = (oid) => B.store.lista(T, 'ocorrencia').filter((r) => r.grupo === oid).map(comId).sort((a, b) => (a.numero || 0) - (b.numero || 0));
  const ocorrencia = (id) => { const r = id && B.store.get(T, id); return r && r.tipo === 'ocorrencia' ? Object.assign({ obraId: r.grupo }, comId(r)) : null; };
  const movsDe = (oid) => B.store.lista(T, 'mov').filter((r) => r.grupo === oid).map(comId);
  const salvarObra = (o) => { const d = Object.assign({}, o); delete d.id; B.store.salvar(T, o.id, 'obra', d, null); };
  const salvarOc = (c) => { const d = Object.assign({}, c); delete d.id; delete d.obraId; B.store.salvar(T, c.id, 'ocorrencia', d, c.obraId); };
  /** Cliente da Área do cliente ligado a este cliente do cadastro (para sincronizar no futuro). */
  const areaDoCliente = (cid) => { if (!cid) return ''; const r = B.store.lista('portal', 'cliente').find((x) => x.dados.carteiraId === cid); return r ? r.id : ''; };
  const nomeCli = (o) => (o.clienteId && Sis.clientes.rotulo(o.clienteId)) || o.condominio || '';
  const eu = () => { const c = B.config ? B.config() : {}; return (c.responsavel && c.responsavel.nome) || 'Fiscalização'; };
  const temPonte = () => !!(B.config && B.config().ponte && B.config().ponte.url);
  const situacaoDe = (c, movs) => F.situacao(F.movsDe(movs, c.id));

  /* ---------- fotos: direto para o Drive (as suas) ---------- */
  const pastaObra = (o) => `Fiscalização - ${o.codigo ? o.codigo + ' - ' : ''}${o.nome}`;
  const pastaOc = (o, c) => `Ocorrência ${F.p3(c.numero)} - ${F.nomeUnidade(o, c.unidade)}`;
  const extDe = (b) => (/png/i.test(b.type) ? 'png' : /heic|heif/i.test(b.type) ? 'heic' : 'jpg');
  async function paraDrive(blob, o, c, nome) {
    const r = await B.ponte({ acao: 'foto', obra: B.nomePasta(pastaObra(o)), dia: B.nomePasta(pastaOc(o, c)), nome: B.nomePasta(nome), base64: await B.blobBase64(blob), tipo: blob.type || 'image/jpeg' });
    return { drive: r.id, url: r.url };
  }
  /** Manda as fotos originais para o Drive (as telas usam a miniatura de lá); devolve os registros das fotos. */
  async function subirFotos(arquivos, o, c, rotulo, aviso) {
    if (!arquivos.length) return [];
    if (!temPonte()) throw new Error('Para guardar fotos no Drive, configure a ponte do Google Drive nas Configurações do Diário de obra.');
    if (!navigator.onLine) throw new Error('Sem internet. As fotos vão direto para o seu Drive: conecte-se para enviar.');
    const out = [];
    for (let i = 0; i < arquivos.length; i++) {
      if (aviso) aviso(`Enviando foto ${i + 1} de ${arquivos.length}…`);
      const blob = await window.RdoImagem.original(arquivos[i]);
      const id = 'f' + uid().slice(0, 10);
      out.push(Object.assign({ id }, await paraDrive(blob, o, c, `Ocorrência ${F.p3(c.numero)} - ${rotulo} - ${id}.${extDe(blob)}`)));
    }
    return out;
  }
  /** Fotos da construtora e do condomínio: chegam pelo Storage; o seu sistema leva para o Drive e apaga de lá. */
  let movendo = false;
  /** Só a pasta de fotos externas desta obra: outro endereço no registro nunca é lido nem apagado. */
  const pathExterno = (p, obraId) => { const m = /^fiscal\/([\w-]+)\/[\w-]+\/[\w-]+\.jpg$/.exec(p || ''); return !!m && m[1] === obraId; };
  async function moverFotos() {
    if (movendo || !B.conectado() || B.perfil() !== 'master' || !temPonte() || !navigator.onLine) return;
    const fila = B.store.lista(T, 'mov').filter((r) => (r.dados.fotos || []).some((f) => !f.drive && pathExterno(f.path, r.grupo)));
    if (!fila.length) return;
    movendo = true;
    try {
      for (const r of fila) {
        const o = obra(r.grupo), c = ocorrencia(r.dados.ocorrencia);
        if (!o || !c) continue;
        const fotos = [], apagar = [];
        for (const f of r.dados.fotos || []) {
          if (f.drive || !pathExterno(f.path, r.grupo)) { fotos.push(f); continue; }
          try {
            const resp = await fetch(B.urlPublica(f.path));
            if (!resp.ok) { fotos.push(f); continue; }
            const quem = (F.PERFIL[r.dados.perfil] || 'externo').toLowerCase();
            const d = await paraDrive(await resp.blob(), o, c, `Ocorrência ${F.p3(c.numero)} - ${quem} - ${f.id}.jpg`);
            fotos.push({ id: f.id, drive: d.drive, url: d.url });
            apagar.push(f.path);
          } catch (e) { console.warn('foto da fiscalização', e); fotos.push(f); }
        }
        if (!apagar.length) continue;
        B.store.gravar(T, [{ id: r.id, tipo: r.tipo, grupo: r.grupo, dados: Object.assign({}, r.dados, { fotos }) }], { silencioso: true });
        // só apaga do Storage depois que o endereço do Drive chegou ao banco
        await B.sync.agora();
        for (let k = 0; k < 40 && B.pendentes(); k++) await new Promise((res) => setTimeout(res, 500));
        if (!B.pendentes()) { try { await B.apagarArquivos(apagar); } catch (e) { console.warn(e); } }
      }
    } finally { movendo = false; }
  }
  /** Campo de fotos dos formulários: escolhe, mostra e deixa tirar antes de enviar. */
  function campoFotos(el, existentes = []) {
    const novos = [];
    let ficam = existentes.slice();
    const lista = $('[data-q=fotos-lista]', el), inp = $('[data-q=fotos]', el);
    const pintar = () => {
      lista.innerHTML = ficam.map((f) => `<span class="fs-mini"><img src="${esc(F.fotoSrc(f))}" alt="" referrerpolicy="no-referrer"><button type="button" data-tira="e:${esc(f.id)}" aria-label="Tirar">×</button></span>`).join('')
        + novos.map((f, i) => `<span class="fs-mini"><img src="${esc(f.url)}" alt=""><button type="button" data-tira="n:${i}" aria-label="Tirar">×</button></span>`).join('');
    };
    inp.addEventListener('change', () => { [...inp.files].forEach((f) => novos.push({ f, url: URL.createObjectURL(f) })); inp.value = ''; pintar(); });
    lista.addEventListener('click', (e) => {
      const b = e.target.closest('[data-tira]'); if (!b) return;
      const [k, v] = b.dataset.tira.split(':');
      if (k === 'e') ficam = ficam.filter((f) => f.id !== v); else novos.splice(+v, 1);
      pintar();
    });
    pintar();
    return { novos: () => novos.map((x) => x.f), ficam: () => ficam };
  }
  const htmlCampoFotos = (rot = 'Fotos') => `<div class="f"><span>${rot}</span><div class="fs-fotos-in"><div class="fs-minis" data-q="fotos-lista"></div>
      <label class="btn sm fs-add-foto">${icone('foto')}Adicionar fotos<input type="file" accept="image/*" multiple data-q="fotos" hidden></label></div>
      <small class="muted">Vão para a pasta da obra no seu Google Drive. No banco fica só o link.</small></div>`;

  /* ---------- cadastro da obra ---------- */
  function modalObra(o, pre = {}) {
    const novo = !o;
    o = o || { nome: '', codigo: '', condominio: '', construtora: '', endereco: '', ...pre, torres: [{ id: 't1', nome: 'Torre A' }], andares: '', primeiroAndar: 1, aptos: '', excecoes: [], extras: [], situacao: 'andamento' };
    let torres = F.torresDe(o).map((t) => Object.assign({}, t));
    let excecoes = (o.excecoes || []).map((x) => Object.assign({}, x));
    const linhaTorre = (t, i) => `<label class="f"><span>Nome da torre ${i + 1}</span><input class="inp" data-torre="${esc(t.id)}" value="${esc(t.nome)}"></label>`;
    const linhaExc = (x, i) => `<div class="fs-exc" data-i="${i}">
        <label class="f"><span>Torre</span><select class="inp" data-e="torre"><option value="">Todas</option>${torres.map((t) => `<option value="${esc(t.id)}" ${x.torre === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
        <label class="f"><span>Andar</span><input class="inp" data-e="andar" inputmode="numeric" value="${esc(x.andar ?? '')}"></label>
        <label class="f"><span>Apartamentos</span><input class="inp" data-e="aptos" inputmode="numeric" value="${esc(x.aptos ?? '')}"></label>
        <button type="button" class="btn icon sm" data-exc-x="${i}" aria-label="Tirar a exceção">${icone('lixo')}</button></div>`;
    const ocs = novo ? [] : ocsDe(o.id);
    let sel;
    ui.abrirModal({
      titulo: novo ? 'Nova obra fiscalizada' : 'Cadastro da obra', largo: true,
      sub: 'As unidades saem das torres, dos andares e dos apartamentos por andar.',
      corpo: `<div class="grid2">
        <label class="f req span2"><span>Obra</span><input class="inp" name="nome" value="${esc(o.nome)}" placeholder="Ex.: Residencial Jardim Atlântico, entrega das unidades" autofocus></label>
        <div class="span2" data-q="cli"></div>
        <label class="f"><span>Construtora</span><input class="inp" name="construtora" value="${esc(o.construtora)}"></label>
        <label class="f"><span>Código (opcional)</span><input class="inp" name="codigo" value="${esc(o.codigo || '')}" placeholder="Ex.: SE260.FIS"></label>
        <label class="f span2"><span>Endereço (opcional)</span><input class="inp" name="endereco" value="${esc(o.endereco || '')}"></label>
      </div>
      <h4 class="fs-sec">Torres e apartamentos</h4>
      <div class="grid2 fs-g4">
        <label class="f req"><span>Torres</span><input class="inp" name="nTorres" inputmode="numeric" value="${torres.length}"></label>
        <label class="f req"><span>Andares com apartamentos</span><input class="inp" name="andares" inputmode="numeric" value="${esc(o.andares)}"></label>
        <label class="f"><span>Primeiro andar</span><input class="inp" name="primeiroAndar" inputmode="numeric" value="${esc(o.primeiroAndar ?? 1)}"><small class="muted">1 para começar no 101; 0 se o térreo tem apartamentos.</small></label>
        <label class="f req"><span>Apartamentos por andar</span><input class="inp" name="aptos" inputmode="numeric" value="${esc(o.aptos)}"></label>
      </div>
      <div class="grid2" data-q="torres"></div>
      <div class="f"><span>Andares com outro número de apartamentos</span><div data-q="excs"></div>
        <button type="button" class="btn sm" data-q="exc-add">${icone('mais')}Andar diferente</button><small class="muted">Ex.: cobertura com 2 apartamentos, ou um andar sem apartamentos (0).</small></div>
      <label class="f"><span>Outras unidades (uma por linha)</span><textarea class="inp" name="extras" rows="2" placeholder="Área comum&#10;Loja 01">${esc((o.extras || []).join('\n'))}</textarea></label>
      <p class="fs-prev" data-q="prev"></p>
      ${novo ? '' : `<label class="f"><span>Situação</span><select class="inp" name="situacao"><option value="andamento" ${o.situacao !== 'concluida' ? 'selected' : ''}>Em andamento</option><option value="concluida" ${o.situacao === 'concluida' ? 'selected' : ''}>Concluída</option></select></label>`}`,
      aoAbrir: (el) => {
        const v = (n) => ($(`[name=${n}]`, el) ? $(`[name=${n}]`, el).value.trim() : '');
        // o condomínio é um cliente do cadastro (o mesmo dos orçamentos, contratos e da Área do cliente)
        sel = Sis.seletorCliente($('[data-q=cli]', el), { clienteId: o.clienteId || '', rotulo: 'Condomínio (do seu cadastro de clientes)', obrigatorio: true,
          aoMudar: (id) => { const e = $('[name=endereco]', el); if (id && e && !e.value.trim()) e.value = Sis.clientes.endereco(id); } });
        if (!o.clienteId && o.condominio) { const i = $('[data-q=cli] [data-s=nome]', el); if (i) { i.value = o.condominio; i.dispatchEvent(new Event('input')); } }
        const pintarTorres = () => { $('[data-q=torres]', el).innerHTML = torres.length > 1 ? torres.map(linhaTorre).join('') : ''; };
        const pintarExc = () => { $('[data-q=excs]', el).innerHTML = excecoes.map(linhaExc).join(''); };
        const lerTela = () => {
          $$('[data-torre]', el).forEach((i) => { const t = torres.find((x) => x.id === i.dataset.torre); if (t) t.nome = i.value.trim() || t.nome; });
          $$('.fs-exc', el).forEach((r) => { const x = excecoes[+r.dataset.i]; if (!x) return; x.torre = $('[data-e=torre]', r).value; x.andar = $('[data-e=andar]', r).value.trim(); x.aptos = $('[data-e=aptos]', r).value.trim(); });
        };
        const previa = () => {
          lerTela();
          const tmp = { torres, andares: v('andares'), primeiroAndar: v('primeiroAndar') === '' ? 1 : v('primeiroAndar'), aptos: v('aptos'), excecoes: excecoes.filter((x) => x.andar !== ''), extras: v('extras').split('\n').map((x) => x.trim()).filter(Boolean) };
          const n = F.unidades(tmp).length;
          $('[data-q=prev]', el).innerHTML = n ? `${icone('prancheta')}<span>Vai gerar <b>${n} ${n === 1 ? 'unidade' : 'unidades'}</b>${torres.length > 1 ? ` em ${torres.length} torres` : ''}.</span>` : '';
        };
        $('[name=nTorres]', el).addEventListener('input', () => {
          lerTela();
          const n = Math.max(1, Math.min(26, parseInt(v('nTorres'), 10) || 1));
          while (torres.length < n) { let k = torres.length; while (torres.some((t) => t.id === 't' + (k + 1))) k++; torres.push({ id: 't' + (k + 1), nome: 'Torre ' + F.letra(torres.length) }); }
          if (torres.length > n) torres = torres.slice(0, n);
          pintarTorres(); pintarExc(); previa();
        });
        $('[data-q=exc-add]', el).addEventListener('click', () => { lerTela(); excecoes.push({ torre: '', andar: '', aptos: '' }); pintarExc(); const u = $$('.fs-exc [data-e=andar]', el).pop(); if (u) u.focus(); });
        el.addEventListener('click', (e) => { const b = e.target.closest('[data-exc-x]'); if (!b) return; lerTela(); excecoes.splice(+b.dataset.excX, 1); pintarExc(); previa(); });
        el.addEventListener('input', previa); el.addEventListener('change', previa);
        pintarTorres(); pintarExc(); previa();
      },
      botoes: [
        ...(novo ? [] : [{ rot: 'Excluir obra', classe: 'danger', esq: true, acao: async (m) => {
          if (!(await ui.confirmar({ titulo: `Excluir "${o.nome}"?`, msg: `${ocs.length ? `As ${ocs.length} ocorrências e o histórico saem do sistema e do portal. ` : ''}As fotos continuam no seu Drive.`, ok: 'Excluir', perigo: true }))) return;
          m.fechar(); location.hash = '#/fiscalizacao';
          B.store.excluirComDesfazer(T, B.store.lista(T).filter((r) => r.grupo === o.id || r.id === o.id).map((r) => r.id), 'Obra excluída.');
        } }]),
        { rot: 'Cancelar' },
        { rot: novo ? 'Criar obra' : 'Salvar', classe: 'primary', acao: (m) => {
          const el = m.el, v = (n) => ($(`[name=${n}]`, el) ? $(`[name=${n}]`, el).value.trim() : '');
          $$('[data-torre]', el).forEach((i) => { const t = torres.find((x) => x.id === i.dataset.torre); if (t) t.nome = i.value.trim() || t.nome; });
          $$('.fs-exc', el).forEach((r) => { const x = excecoes[+r.dataset.i]; if (!x) return; x.torre = $('[data-e=torre]', r).value; x.andar = $('[data-e=andar]', r).value.trim(); x.aptos = $('[data-e=aptos]', r).value.trim(); });
          const int = (n) => (v(n) === '' ? NaN : parseInt(v(n), 10));
          let erro = '';
          if (!v('nome')) { $('[name=nome]', el).classList.add('erro'); return; }
          const erroCli = sel.validar(); if (erroCli) { ui.toast(erroCli); sel.focar(); return; }
          const cid = sel.valor().clienteId;
          if (!(int('andares') >= 1)) { $('[name=andares]', el).classList.add('erro'); erro = 'Informe quantos andares têm apartamentos.'; }
          else if (!(int('aptos') >= 0)) { $('[name=aptos]', el).classList.add('erro'); erro = 'Informe quantos apartamentos há por andar.'; }
          if (erro) { ui.toast(erro); return; }
          if (new Set(torres.map((t) => norm(t.nome))).size !== torres.length) { ui.toast('Dê um nome diferente para cada torre.'); return; }
          const exc = excecoes.filter((x) => x.andar !== '' || x.aptos !== '').map((x) => ({ torre: x.torre || '', andar: parseInt(x.andar, 10), aptos: Math.max(0, parseInt(x.aptos, 10) || 0) }));
          if (exc.some((x) => !Number.isFinite(x.andar))) { ui.toast('Informe o andar de cada exceção.'); return; }
          const d = Object.assign({}, o, {
            id: o.id || 'fo' + uid(), nome: v('nome'), codigo: v('codigo'), construtora: v('construtora'), endereco: v('endereco'),
            // o nome vai junto para o portal (a construtora e o condomínio não veem o seu cadastro)
            clienteId: cid, condominio: Sis.clientes.nome(cid), areaCliente: areaDoCliente(cid),
            torres: torres.map((t) => ({ id: t.id, nome: torres.length > 1 ? t.nome : t.nome || 'Torre A' })), andares: int('andares'), primeiroAndar: Number.isFinite(int('primeiroAndar')) ? int('primeiroAndar') : 1, aptos: int('aptos'),
            excecoes: exc, extras: [...new Set(v('extras').split('\n').map((x) => x.trim()).filter(Boolean))], situacao: v('situacao') || o.situacao || 'andamento',
          });
          if (novo) d.criadoEm = new Date().toISOString();
          // ocorrência não fica sem unidade: a que tem ocorrência não pode sair do cadastro
          const ids = new Set(F.unidades(d).map((u) => u.id));
          const orfas = [...new Set(ocs.filter((c) => !ids.has(c.unidade)).map((c) => F.nomeUnidade(o, c.unidade)))];
          if (orfas.length) { ui.alerta({ titulo: 'Unidade com ocorrência', msg: `Com este cadastro saem unidades que têm ocorrências: ${orfas.slice(0, 6).join(', ')}${orfas.length > 6 ? '…' : ''}. Ajuste o cadastro para manter essas unidades.` }); return; }
          salvarObra(d);
          m.fechar();
          if (novo) { location.hash = '#/fiscalizacao/' + d.id; ui.toast(`Obra criada com ${ids.size} unidades.`); } else { ui.toast('Cadastro salvo.'); Sis.desenhar(true); }
        } },
      ],
    });
  }
  A['fs-obra-nova'] = () => modalObra(null);
  A['fs-obra-editar'] = (b) => { const o = obra(b.dataset.id); if (o) modalObra(o); };

  /* ---------- ocorrência: abrir e editar (só você) ---------- */
  const LOCAIS = ['Sala', 'Cozinha', 'Área de serviço', 'Banheiro social', 'Suíte', 'Banheiro da suíte', 'Quarto', 'Varanda', 'Lavabo', 'Hall', 'Fachada', 'Esquadria', 'Teto', 'Piso'];
  function modalOc(obraId, c, unidadePre) {
    const o = obra(obraId); if (!o) return;
    const novo = !c;
    const us = F.unidades(o);
    const prox = Math.max(0, ...B.store.lista(T, 'ocorrencia').filter((r) => r.grupo === obraId).map((r) => r.dados.numero || 0)) + 1;
    c = c || { obraId, numero: prox, unidade: unidadePre || '', local: '', descricao: '', data: hojeISO(), fotos: [] };
    const grupos = [...new Set(us.map((u) => u.torreNome || (u.extra ? 'Outras unidades' : '')))];
    let fotos;
    ui.abrirModal({
      titulo: novo ? `Nova ocorrência nº ${F.p3(c.numero)}` : `Editar a ocorrência nº ${F.p3(c.numero)}`, sub: esc(o.nome),
      corpo: `<div class="grid2">
        <label class="f req"><span>Unidade</span><select class="inp" name="unidade"><option value="">Escolha a unidade</option>${grupos.map((g) => {
          const ops = us.filter((u) => (u.torreNome || (u.extra ? 'Outras unidades' : '')) === g).map((u) => `<option value="${esc(u.id)}" ${c.unidade === u.id ? 'selected' : ''}>${esc(u.extra ? u.num : 'Apto ' + u.num)}</option>`).join('');
          return g ? `<optgroup label="${esc(g)}">${ops}</optgroup>` : ops;
        }).join('')}</select></label>
        <label class="f"><span>Data</span><input class="inp" type="date" name="data" value="${esc(c.data || hojeISO())}"></label>
        <label class="f span2"><span>Local</span><input class="inp" name="local" value="${esc(c.local)}" list="fs-locais" placeholder="Ex.: Banheiro social"><datalist id="fs-locais">${LOCAIS.map((x) => `<option value="${esc(x)}">`).join('')}</datalist></label>
        <label class="f req span2"><span>O que foi reportado</span><textarea class="inp" name="descricao" rows="4" placeholder="Ex.: Infiltração no teto do banheiro, próximo ao box.">${esc(c.descricao)}</textarea></label>
      </div>${htmlCampoFotos()}`,
      aoAbrir: (el) => { fotos = campoFotos(el, c.fotos || []); },
      botoes: [
        ...(novo ? [] : [{ rot: 'Excluir', classe: 'danger', esq: true, acao: async (m) => {
          if (!(await ui.confirmar({ titulo: `Excluir a ocorrência nº ${F.p3(c.numero)}?`, msg: 'Ela e o histórico saem do sistema e do portal. As fotos continuam no seu Drive.', ok: 'Excluir', perigo: true }))) return;
          cancelarRel(c, 'A ocorrência foi excluída pela fiscalização. Este relatório não vale mais.');
          B.store.lista(T, 'mov').filter((r) => r.dados.ocorrencia === c.id).forEach((r) => B.store.excluir(T, r.id));
          B.store.excluir(T, c.id);
          m.fechar(); location.hash = '#/fiscalizacao/' + obraId; ui.toast('Ocorrência excluída.');
        } }]),
        { rot: 'Cancelar' },
        { rot: novo ? 'Abrir ocorrência' : 'Salvar', classe: 'primary', acao: async (m) => {
          const v = (n) => $(`[name=${n}]`, m.el).value.trim();
          if (!v('unidade')) { $('[name=unidade]', m.el).classList.add('erro'); ui.toast('Escolha a unidade.'); return; }
          if (!v('descricao')) { $('[name=descricao]', m.el).classList.add('erro'); return; }
          const d = Object.assign({}, c, { id: c.id || 'oc' + uid(), obraId, unidade: v('unidade'), local: v('local'), descricao: v('descricao'), data: v('data') || hojeISO() });
          if (novo) { d.criadoEm = new Date().toISOString(); d.abertaPor = eu(); }
          const bt = $('.mf .primary', m.el); bt.disabled = true;
          try { d.fotos = fotos.ficam().concat(await subirFotos(fotos.novos(), o, d, 'abertura', (t) => { bt.textContent = t; })); }
          catch (e) { bt.disabled = false; bt.textContent = novo ? 'Abrir ocorrência' : 'Salvar'; ui.alerta({ titulo: 'As fotos não foram enviadas', msg: e.message }); return; }
          salvarOc(d);
          m.fechar();
          if (novo) { location.hash = `#/fiscalizacao/${obraId}/o/${d.id}`; ui.toast(`Ocorrência nº ${F.p3(d.numero)} aberta.`); } else { ui.toast('Ocorrência salva.'); Sis.desenhar(true); }
        } },
      ],
    });
  }
  A['fs-oc-nova'] = (b) => modalOc(b.dataset.obra, null, b.dataset.u || '');
  A['fs-oc-editar'] = (b) => { const c = ocorrencia(b.dataset.id); if (c) modalOc(c.obraId, c); };

  /* ---------- histórico: observação, visita, conclusão, baixa e reabrir (você) ---------- */
  function modalMov(c, acao) {
    const o = obra(c.obraId); if (!o) return;
    const sit = situacaoDe(c, movsDe(c.obraId)).sit;
    const CFG = {
      obs: { tit: 'Observação', ok: 'Registrar', txt: 'Observação', req: false },
      visita: { tit: 'Visita feita', ok: 'Registrar a visita', txt: 'O que foi verificado (opcional)', req: false, assina: true },
      corrigida: { tit: 'Concluir a ocorrência', ok: 'Marcar como concluída', txt: 'O que foi feito (opcional)', req: false, assina: true },
      encerrada: { tit: 'Dar baixa', ok: 'Dar baixa', txt: 'Parecer da fiscalização (opcional)', req: false, assina: true },
      reaberta: { tit: 'Reabrir a ocorrência', ok: 'Reabrir', txt: 'O que ainda não está bom', req: true },
    }[acao];
    const aviso = acao === 'encerrada' && sit !== 'corrigida' ? `<p class="fs-quando">${icone('alerta')}A ocorrência ainda não foi concluída. A baixa encerra mesmo assim (por exemplo, quando não procede).</p>` : '';
    let fotos;
    ui.abrirModal({
      titulo: `${CFG.tit} nº ${F.p3(c.numero)}`, sub: esc(`${F.nomeUnidade(o, c.unidade)}${c.local ? ' · ' + c.local : ''}`),
      corpo: `${aviso}${acao === 'visita' ? `<label class="f req"><span>Data da visita</span><input class="inp" type="date" name="dataVisita" value="${esc(hojeISO())}" max="${esc(hojeISO())}"></label>` : ''}
        <label class="f ${CFG.req ? 'req' : ''}"><span>${CFG.txt}</span><textarea class="inp" name="texto" rows="4"></textarea></label>${htmlCampoFotos()}
        ${CFG.assina ? `<label class="f req"><span>Assinatura</span><input class="inp" name="assinatura" value="${esc(eu())}"></label><p class="fs-quando">${icone('relogio')}A data e a hora são registradas no momento do registro.</p>` : ''}`,
      aoAbrir: (el) => { fotos = campoFotos(el, []); },
      botoes: [{ rot: 'Cancelar' }, { rot: CFG.ok, classe: 'primary', acao: async (m) => {
        const texto = $('[name=texto]', m.el).value.trim();
        const ass = CFG.assina ? $('[name=assinatura]', m.el).value.trim() : '';
        const dataVisita = acao === 'visita' ? $('[name=dataVisita]', m.el).value : '';
        if (CFG.req && !texto) { $('[name=texto]', m.el).classList.add('erro'); return; }
        if (acao === 'obs' && !texto && !fotos.novos().length) { $('[name=texto]', m.el).classList.add('erro'); return; }
        if (CFG.assina && !ass) { $('[name=assinatura]', m.el).classList.add('erro'); return; }
        if (acao === 'visita' && !dataVisita) { $('[name=dataVisita]', m.el).classList.add('erro'); return; }
        const bt = $('.mf .primary', m.el); bt.disabled = true;
        let fs;
        try { fs = await subirFotos(fotos.novos(), o, c, acao === 'obs' ? 'fiscalização' : acao, (t) => { bt.textContent = t; }); }
        catch (e) { bt.disabled = false; bt.textContent = CFG.ok; ui.alerta({ titulo: 'As fotos não foram enviadas', msg: e.message }); return; }
        const mv = { ocorrencia: c.id, acao, texto, fotos: fs, perfil: 'master', nome: eu(), empresa: 'Souza Engenharia', usuario: '', assinatura: ass, em: new Date().toISOString() };
        if (dataVisita) mv.dataVisita = dataVisita;
        B.store.salvar(T, 'mv' + uid(), 'mov', mv, c.obraId);
        if (acao === 'reaberta') cancelarRel(c, `A ocorrência foi reaberta em ${F.dataHora(mv.em)}. Este relatório não vale mais.`);
        m.fechar();
        ui.toast({ encerrada: 'Baixa dada.', reaberta: 'Ocorrência reaberta. A construtora vê o motivo no portal.', visita: 'Visita registrada.', corrigida: 'Ocorrência concluída. Falta a sua baixa.' }[acao] || 'Observação registrada.');
        Sis.desenhar(true);
      } }],
    });
  }
  A['fs-mov'] = (b) => { const c = ocorrencia(b.dataset.id); if (c) modalMov(c, b.dataset.acao); };

  /* ---------- relatório da ocorrência (condomínio e morador) ---------- */
  // Fica registrado na tabela do portal (tipo "assinatura", id = código), como os PDFs assinados:
  // a página pública /verificar mostra o relatório pelo código, sem login. Só texto; as fotos são do Drive.
  const LOGO = () => `${window.SOUZA_RAIZ || ''}img/logo.png?v=${Sis.VERSAO}`;
  /** O relatório desta baixa (se a ocorrência foi reaberta e baixada de novo, o anterior não vale). */
  const relAtual = (c, ms) => { const bx = F.situacao(ms).marca.encerrada; return c.relatorio && bx && c.relatorio.baixaEm === bx.em ? c.relatorio : null; };
  const registroRel = (codigo) => { const r = codigo && B.store.get('portal', codigo); return r && r.tipo === 'assinatura' && r.dados.doc === 'ocorrencia' ? r.dados : null; };
  function gerarRelatorio(c, { comObs }) {
    const o = obra(c.obraId), ms = F.movsDe(movsDe(c.obraId), c.id);
    const bx = F.situacao(ms).marca.encerrada;
    if (!o || !bx) return null;
    const atual = relAtual(c, ms);
    const codigo = atual ? atual.codigo : F.gerarCodigo();
    const em = new Date().toISOString();
    const cf = B.config(), r = cf.responsavel || {};
    const emissor = { nome: r.nome || eu(), cargo: r.cargo || '', registro: r.registro || '', assinatura: cf.assinatura || '', empresa: cf.empresa || {} };
    const rel = F.retrato(o, c, ms, { emissor, comObs });
    B.store.salvar('portal', codigo, 'assinatura', { doc: 'ocorrencia', nome: `Relatório da ocorrência nº ${F.p3(c.numero)} - ${rel.oc.unidade}`, signatario: emissor.nome, registro: emissor.registro, cargo: emissor.cargo, em, obraId: c.obraId, ocId: c.id, rel }, null);
    salvarOc(Object.assign({}, c, { relatorio: { codigo, em, baixaEm: bx.em, comObs } }));
    return codigo;
  }
  /** Reaberta ou excluída: o link do relatório passa a avisar que ele não vale mais. */
  function cancelarRel(c, motivo) {
    const d = c.relatorio && registroRel(c.relatorio.codigo);
    if (d && !d.cancelado) B.store.salvar('portal', c.relatorio.codigo, 'assinatura', Object.assign({}, d, { cancelado: { em: new Date().toISOString(), motivo } }), null);
  }
  A['fs-rel-gerar'] = (b) => {
    const c = ocorrencia(b.dataset.id); if (!c) return;
    const cf = B.config(), ant = c.relatorio || {};
    const falta = !cf.assinatura ? `<p class="fs-quando">${icone('info')}Sua assinatura não está cadastrada: o relatório sai só com o nome. Envie a imagem em Configurações, no quadro "Assinatura e rubrica".</p>` : '';
    ui.abrirModal({
      titulo: `Relatório da ocorrência nº ${F.p3(c.numero)}`, sub: 'Para o condomínio e o morador',
      corpo: `<p class="small">Sai com a ocorrência reportada, as etapas com data e responsável, o histórico com as fotos, a conclusão e a sua assinatura. Fica registrado com um código de verificação: o QR code e o link abrem o relatório com as fotos, sem login.</p>
        <label class="chk"><input type="checkbox" name="comObs" ${ant.comObs === false ? '' : 'checked'}><span>Incluir as observações do histórico (suas, da construtora e do condomínio)</span></label>${falta}`,
      botoes: [{ rot: 'Cancelar' }, { rot: relAtual(c, F.movsDe(movsDe(c.obraId), c.id)) ? 'Refazer o relatório' : 'Gerar relatório', classe: 'primary', acao: (m) => {
        const cod = gerarRelatorio(c, { comObs: $('[name=comObs]', m.el).checked });
        m.fechar();
        if (!cod) { ui.toast('O relatório sai depois da baixa.'); return; }
        location.hash = `#/fiscalizacao/${c.obraId}/o/${c.id}/relatorio`;
        if (Sis.rota().mod === 'fiscalizacao') Sis.desenhar(true);
      } }],
    });
  };
  const textoWhats = (d, codigo) => F.mensagemRelatorio(d.rel, codigo);
  /** Confere o link como quem recebe: a mesma consulta, sem login, da página pública. */
  async function conferirLink(codigo) {
    if (B.pendente && B.pendente('portal', codigo)) return { st: B.estado().acao === 'relogin' ? 'sessao' : 'pendente' };
    const p = B.projeto();
    if (!navigator.onLine || !p) return { st: 'offline' };
    let res;
    try { res = await fetch(`${p.url}/rest/v1/rpc/assin_verificar`, { method: 'POST', headers: { apikey: p.chave, Authorization: 'Bearer ' + p.chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ p_codigo: codigo }) }); }
    catch { return { st: 'offline' }; }
    if (!res.ok) {
      let m = ''; try { const j = await res.json(); m = j.message || j.msg || ''; } catch { /* sem corpo */ }
      return [401, 403, 404].includes(res.status) || /does not exist|Could not find|permission denied/i.test(m) ? { st: 'sql' } : { st: 'erro', msg: m || 'Erro ' + res.status };
    }
    let j = null; try { const t = await res.text(); j = t ? JSON.parse(t) : null; } catch { /* resposta vazia */ }
    return j && j.doc === 'ocorrencia' ? { st: 'ok' } : { st: 'nao' };
  }
  const ST_LINK = {
    conferindo: ['', 'relogio', 'Conferindo se o link já abre o relatório…'],
    ok: ['ok', 'check', 'Link conferido: o relatório abre para quem receber, sem login.'],
    pendente: ['aviso', 'relogio', 'O relatório ainda está só neste aparelho e sobe na próxima sincronização. Espere esta linha ficar verde para mandar o link.'],
    sessao: ['erro', 'alerta', 'A sessão do Diário de obra expirou, então o relatório não subiu. Clique no aviso vermelho da barra lateral, entre de novo e volte aqui.'],
    sql: ['erro', 'alerta', 'O link ainda não abre: falta ativar a verificação pública no Supabase do Diário de obra. Rode uma vez no SQL Editor desse projeto o arquivo verificacao_publica.sql (a função assin_verificar) e volte aqui.'],
    nao: ['erro', 'alerta', 'O servidor não encontrou este relatório. Toque em Refazer para registrar de novo.'],
    offline: ['', 'alerta', 'Sem internet para conferir o link agora.'],
    erro: ['erro', 'alerta', 'Não deu para conferir o link: '],
  };
  /** Mostra a situação do link e, enquanto o relatório não sobe, tenta de novo. */
  async function pintarLink(el, codigo, tentativa = 0) {
    const box = $('[data-q=rel-st]', el); if (!box) return;
    if (!tentativa) { est.relSt = { codigo, st: 'conferindo' }; }
    const r = await conferirLink(codigo);
    if (!document.body.contains(box)) return;
    est.relSt = { codigo, st: r.st };
    const [cls, ic, txt] = ST_LINK[r.st] || ST_LINK.erro;
    box.className = `fs-rel-st ${cls}`;
    box.innerHTML = `${icone(ic)}<span>${esc(txt + (r.st === 'erro' ? r.msg || '' : ''))}</span>`;
    if ((r.st === 'pendente' || r.st === 'sessao' || r.st === 'offline') && tentativa < 40) {
      if (r.st === 'pendente') B.sync.agora();
      setTimeout(() => pintarLink(el, codigo, tentativa + 1), 3000);
    }
  }
  /** Antes de mandar um link que ainda não abre, avisa. */
  async function linkPronto(codigo) {
    const s = est.relSt && est.relSt.codigo === codigo ? est.relSt.st : 'conferindo';
    if (s === 'ok') return true;
    const txt = (ST_LINK[s] || ST_LINK.erro)[2];
    return ui.confirmar({ titulo: 'O link ainda não abre o relatório', msg: txt, ok: 'Mandar mesmo assim' });
  }
  A['fs-rel-copiar'] = async (b) => {
    if (!(await linkPronto(b.dataset.c))) return;
    const url = F.urlRelatorio(b.dataset.c);
    try { await navigator.clipboard.writeText(url); ui.toast('Link do relatório copiado.'); } catch { ui.alerta({ titulo: 'Link do relatório', msg: url }); }
  };
  A['fs-rel-pdf'] = async (b) => {
    const codigo = b.dataset.c, d = registroRel(codigo); if (!d) return;
    let qr = '';
    try { qr = await F.qrSvg(F.urlRelatorio(codigo)); } catch (e) { ui.toast(e.message); }
    const html = F.relatorioHTML(d.rel, { codigo, em: d.em, logo: LOGO(), qr });
    const o = d.rel.obra, c = d.rel.oc;
    window.ObraPainel.imprimir(html, {
      titulo: `Relatório ocorrência ${F.p3(c.numero)} - ${c.unidade} - ${o.nome}`.replace(/[\\/:*?"<>|]/g, '-'),
      rodape: `Relatório da ocorrência nº ${F.p3(c.numero)} · ${o.nome} · código ${F.codigoFmt(codigo)}`,
    });
  };
  function telaRel(el, oid, cid) {
    const o = obra(oid), c = ocorrencia(cid);
    const voltar = `#/fiscalizacao/${esc(oid)}/o/${esc(cid)}`;
    const ms = c ? F.movsDe(movsDe(oid), c.id) : [];
    const rel = c && relAtual(c, ms), d = rel && registroRel(rel.codigo);
    if (!o || !c || !d) { el.innerHTML = `<div class="card"><div class="empty"><b>Relatório não encontrado</b>Gere o relatório na página da ocorrência, depois da baixa. <a href="${voltar}">Voltar</a></div></div>`; return; }
    const url = F.urlRelatorio(rel.codigo);
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="${voltar}" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>Relatório da ocorrência nº ${F.p3(c.numero)}</b><span>${esc(d.rel.oc.unidade)} · código ${esc(F.codigoFmt(rel.codigo))}</span></div></div>
      <section class="card fs-rel-env"><div class="bd">
        <div class="actions"><button class="btn primary" data-a="fs-rel-pdf" data-c="${esc(rel.codigo)}">${icone('imprimir')}Imprimir ou salvar PDF</button>
          <a class="btn" data-q="rel-whats" href="https://wa.me/?text=${encodeURIComponent(textoWhats(d, rel.codigo))}" target="_blank" rel="noopener">${icone('compartilhar')}Enviar pelo WhatsApp</a>
          <button class="btn" data-a="fs-rel-copiar" data-c="${esc(rel.codigo)}">${icone('copiar')}Copiar link</button>
          <a class="btn ghost" href="${esc(url)}" target="_blank" rel="noopener">${icone('link')}Ver como o morador vê</a>
          <button class="btn ghost" data-a="fs-rel-gerar" data-id="${esc(c.id)}">${icone('editar')}Refazer</button></div>
        <p class="fs-rel-st" data-q="rel-st"></p>
        <p class="small muted">O link abre este relatório com as fotos, sem login. Mande para o síndico e para o morador da unidade.</p></div></section>
      <div class="r-papel fr-papel">${F.relatorioHTML(d.rel, { codigo: rel.codigo, em: d.em, logo: LOGO(), qr: '' })}</div>`;
    F.qrSvg(url).then((svg) => { const q = $('.fr-papel .fr-qr', el); if (q) q.innerHTML = svg; }).catch(() => {});
    const wa = $('[data-q=rel-whats]', el);
    wa.addEventListener('click', async (e) => {
      if (est.relSt && est.relSt.codigo === rel.codigo && est.relSt.st === 'ok') return;
      e.preventDefault();
      if (await linkPronto(rel.codigo)) window.open(wa.href, '_blank', 'noopener');
    });
    pintarLink(el, rel.codigo);
  }

  /* ---------- telas ---------- */
  const kpis = (n) => `<div class="fs-kpis">
      <div class="fs-k fs-k-aberta"><span>Abertas</span><b>${n.aberta}</b></div>
      <div class="fs-k fs-k-visita"><span>Visita feita</span><b>${n.visita}</b></div>
      <div class="fs-k fs-k-corrigida"><span>Aguardando sua baixa</span><b>${n.corrigida}</b></div>
      <div class="fs-k fs-k-encerrada"><span>Baixadas</span><b>${n.encerrada}</b></div></div>`;
  const avisoSql = () => (B.falta && B.falta(T) ? `<div class="r-aviso">${icone('alerta')}<span><b>Falta rodar o rdo_estrutura.sql novo no Supabase do Diário de obra.</b> Até lá a fiscalização fica só neste aparelho e a construtora e o condomínio não conseguem entrar.</span></div>` : '');

  function telaLista(el) {
    const os = obras();
    const cartao = (o) => {
      const ocs = ocsDe(o.id), movs = movsDe(o.id), n = F.contagem(ocs, movs), us = F.unidades(o).length;
      const comOc = new Set(ocs.map((c) => c.unidade)).size;
      return `<a class="card fs-obra" href="#/fiscalizacao/${esc(o.id)}"><div class="fs-obra-t"><b>${esc(o.nome)}</b>${o.codigo ? `<span class="chip neutro">${esc(o.codigo)}</span>` : ''}${o.situacao === 'concluida' ? '<span class="chip ok">Concluída</span>' : ''}</div>
        <small>${esc([nomeCli(o), o.construtora].filter(Boolean).join(' · ') || ' ')}</small>
        <div class="fs-obra-n">${n.corrigida ? `<span class="fs-chip fs-corrigida">${n.corrigida} aguardando baixa</span>` : ''}${n.aberta ? `<span class="fs-chip fs-aberta">${n.aberta} ${n.aberta === 1 ? 'aberta' : 'abertas'}</span>` : ''}${n.visita ? `<span class="fs-chip fs-visita">${n.visita} com visita feita</span>` : ''}${n.encerrada ? `<span class="fs-chip fs-encerrada">${n.encerrada} ${n.encerrada === 1 ? 'baixada' : 'baixadas'}</span>` : ''}${!n.total ? '<span class="small muted">Nenhuma ocorrência ainda</span>' : ''}</div>
        <small class="muted">${us} unidades${comOc ? `, ${comOc} com ocorrência` : ''}</small></a>`;
    };
    el.innerHTML = `<div class="pagehead"><div><h1>Fiscalização</h1><p>Ocorrências das obras fiscalizadas, por unidade</p></div>
        <div class="actions"><button class="btn primary" data-a="fs-obra-nova">${icone('mais')}Nova obra</button></div></div>${avisoSql()}
      ${os.length ? `<div class="fs-obras">${os.map(cartao).join('')}</div>` : `<div class="card"><div class="empty"><b>Nenhuma obra fiscalizada ainda</b>Cadastre a obra com as torres, os andares e os apartamentos por andar: as unidades são geradas sozinhas.<div class="actions" style="justify-content:center;margin-top:12px"><button class="btn primary" data-a="fs-obra-nova">${icone('mais')}Nova obra</button></div></div></div>`}`;
  }

  const linhaOc = (o, c, movs) => {
    const ms = F.movsDe(movs, c.id), s = F.situacao(ms);
    return `<a class="fs-oc" href="#/fiscalizacao/${esc(o.id)}/o/${esc(c.id)}"><span class="fs-oc-n">nº ${F.p3(c.numero)}</span>
      <span class="fs-oc-t"><b>${esc(F.nomeUnidade(o, c.unidade))}${c.local ? ` · ${esc(c.local)}` : ''}</b><small>${esc(c.descricao)}</small></span>
      <span class="fs-oc-s">${F.chipSit(s.sit, true)}<small>${esc(F.dataHora(F.ultimaAtividade(c, ms)).split(' às ')[0])}</small></span>${icone('dir')}</a>`;
  };
  function telaObra(el, id) {
    const o = obra(id);
    if (!o) { el.innerHTML = '<div class="card"><div class="empty"><b>Obra não encontrada</b><a href="#/fiscalizacao">Voltar</a></div></div>'; return; }
    const ocs = ocsDe(id), movs = movsDe(id), n = F.contagem(ocs, movs);
    const comSit = ocs.map((c) => ({ c, s: situacaoDe(c, movs) }));
    const vistoria = comSit.filter((x) => x.s.sit === 'corrigida');
    const b = norm(est.busca);
    const lista = comSit.filter((x) => (est.filtro === 'todas' || x.s.sit === est.filtro) && (!b || norm(`${F.nomeUnidade(o, x.c.unidade)} ${x.c.local} ${x.c.descricao} ${x.c.numero}`).includes(b)));
    const chipF = (k, rot, q) => `<button class="fs-f ${est.filtro === k ? 'on' : ''}" data-a="fs-filtro" data-v="${k}">${rot} <span>${q}</span></button>`;
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/fiscalizacao" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>${esc(o.nome)}</b><span>${esc([o.codigo, nomeCli(o), o.construtora].filter(Boolean).join(' · ') || 'Fiscalização de obra')}</span></div>
        <div class="actions"><button class="btn icon" data-a="fs-obra-editar" data-id="${esc(o.id)}" aria-label="Cadastro da obra" title="Cadastro da obra">${icone('editar')}</button><button class="btn primary" data-a="fs-oc-nova" data-obra="${esc(o.id)}">${icone('mais')}<span>Nova ocorrência</span></button></div></div>
      ${avisoSql()}${kpis(n)}
      ${vistoria.length ? `<section class="card fs-vist"><div class="hd"><div><h3>Aguardando a sua baixa</h3><p>Ocorrências concluídas. Confira e dê a baixa ou reabra.</p></div></div><div class="bd fs-ocs">${vistoria.map((x) => linhaOc(o, x.c, movs)).join('')}</div></section>` : ''}
      <section class="card"><div class="hd"><div><h3>Unidades</h3><p>Toque numa unidade para ver ou abrir ocorrências.</p></div></div><div class="bd">${F.htmlMapa(o, ocs, movs, { attr: (u) => `data-a="fs-unidade" data-obra="${esc(o.id)}" data-u="${esc(u.id)}"` })}</div></section>
      <section class="card"><div class="hd"><div><h3>Ocorrências</h3></div></div><div class="bd">
        <div class="fs-filtros">${chipF('todas', 'Todas', n.total)}${chipF('aberta', 'Abertas', n.aberta)}${chipF('visita', 'Visita feita', n.visita)}${chipF('corrigida', 'Aguardando baixa', n.corrigida)}${chipF('encerrada', 'Baixadas', n.encerrada)}
          <input class="inp fs-busca" type="search" placeholder="Buscar unidade ou texto" value="${esc(est.busca)}" data-q="fs-busca"></div>
        <div class="fs-ocs" data-q="fs-lista">${lista.length ? lista.map((x) => linhaOc(o, x.c, movs)).join('') : `<p class="small muted">${ocs.length ? 'Nenhuma ocorrência neste filtro.' : 'Nenhuma ocorrência ainda. Toque numa unidade ou em "Nova ocorrência".'}</p>`}</div></div></section>
      <section class="card"><div class="hd"><div><h3>Acessos desta obra</h3><p>A construtora e o condomínio entram pelo portal com usuário e senha.</p></div>
        <div class="actions"><button class="btn sm" data-a="fs-acesso" data-perfil="construtora" data-obra="${esc(o.id)}">${icone('mais')}Construtora</button><button class="btn sm" data-a="fs-acesso" data-perfil="condominio" data-obra="${esc(o.id)}">${icone('mais')}Condomínio</button></div></div>
        <div class="bd" data-q="fs-acessos">${htmlAcessos(o.id)}</div></section>`;
    const bx = $('[data-q=fs-busca]', el);
    if (bx) bx.addEventListener('input', () => { est.busca = bx.value; const p = bx.selectionStart; Sis.desenhar(true); const n2 = $('[data-q=fs-busca]'); if (n2) { n2.focus(); n2.setSelectionRange(p, p); } });
    if (est.acessos === null && !est.carregandoAc && window.RdoAcessos) carregarAcessos();
    setTimeout(moverFotos, 300);
  }
  function htmlAcessos(oid) {
    if (est.acessos === null) return '<p class="small muted">Carregando…</p>';
    const l = est.acessos.filter((a) => (a.fiscal || []).includes(oid));
    if (!l.length) return '<p class="small muted">Nenhum acesso ainda. Crie um para a construtora e outro para o condomínio.</p>';
    return `<div class="fs-acs">${l.map((a) => `<div class="fs-ac ${a.ativo ? '' : 'off'}"><span class="fs-ac-p">${F.PERFIL[a.perfil] || a.perfil}</span><b>${esc(a.nome)}</b><small>${esc([a.funcao, 'usuário ' + a.usuario].filter(Boolean).join(' · '))}${a.ativo ? '' : ' · desativado'}${a.ativado ? '' : ' · login não criado'}</small></div>`).join('')}</div>
      <p class="small muted" style="margin-top:8px">Para editar, gerar código novo ou desativar, use a tela <a href="#/acessos">Acessos</a>.</p>`;
  }
  async function carregarAcessos() {
    est.carregandoAc = true;
    try { est.acessos = await window.RdoAcessos.carregar(); } catch { est.acessos = []; }
    est.carregandoAc = false;
    const alvo = $('[data-q=fs-acessos]'); const r = Sis.rota();
    if (alvo && r.mod === 'fiscalizacao' && r.partes[0]) alvo.innerHTML = htmlAcessos(r.partes[0]);
  }
  A['fs-acesso'] = (b) => {
    if (!window.RdoAcessos) return;
    est.acessos = null;
    window.RdoAcessos.novo({ perfil: b.dataset.perfil, fiscal: [b.dataset.obra], aoSalvar: () => { est.acessos = null; Sis.desenhar(true); } });
  };
  A['fs-filtro'] = (b) => { est.filtro = b.dataset.v; Sis.desenhar(true); };
  A['fs-unidade'] = (b) => {
    const o = obra(b.dataset.obra); if (!o) return;
    const u = b.dataset.u, movs = movsDe(o.id), ocs = ocsDe(o.id).filter((c) => c.unidade === u);
    ui.abrirModal({
      titulo: F.nomeUnidade(o, u), sub: ocs.length ? `${ocs.length} ${ocs.length === 1 ? 'ocorrência' : 'ocorrências'}` : 'Nenhuma ocorrência nesta unidade',
      corpo: ocs.length ? `<div class="fs-ocs">${ocs.map((c) => linhaOc(o, c, movs)).join('')}</div>` : '<p class="small muted">Abra uma ocorrência se o morador reportou algum problema.</p>',
      botoes: [{ rot: 'Fechar' }, { rot: 'Nova ocorrência', classe: 'primary', acao: (m) => { m.fechar(); modalOc(o.id, null, u); } }],
      aoAbrir: (el, m) => el.addEventListener('click', (e) => { if (e.target.closest('a.fs-oc')) m.fechar(); }),
    });
  };

  function cardRel(c, ms) {
    const rel = relAtual(c, ms), d = rel && registroRel(rel.codigo);
    return `<section class="card fs-rel-card"><div class="bd fs-rel">
      <span class="fs-rel-ic">${icone('nota')}</span>
      <div class="fs-rel-t"><b>Relatório para o condomínio e o morador</b><span>${d ? `Gerado em ${esc(F.dataHora(d.em))} · código ${esc(F.codigoFmt(rel.codigo))}` : 'Etapas, histórico com fotos e a baixa, com a sua assinatura e código de verificação. Salve em PDF ou mande o link pelo WhatsApp.'}</span></div>
      <div class="actions">${d ? `<a class="btn primary" href="#/fiscalizacao/${esc(c.obraId)}/o/${esc(c.id)}/relatorio">${icone('nota')}Ver relatório</a>` : `<button class="btn primary" data-a="fs-rel-gerar" data-id="${esc(c.id)}">${icone('nota')}Gerar relatório</button>`}</div></div></section>`;
  }
  function telaOc(el, oid, cid) {
    const o = obra(oid), c = ocorrencia(cid);
    if (!o || !c || c.obraId !== oid) { el.innerHTML = `<div class="card"><div class="empty"><b>Ocorrência não encontrada</b><a href="#/fiscalizacao/${esc(oid)}">Voltar</a></div></div>`; return; }
    const ms = F.movsDe(movsDe(oid), c.id), s = F.situacao(ms);
    const ult = s.mov;
    const bt = (acao, rot, cls, ic) => `<button class="btn ${cls}" data-a="fs-mov" data-acao="${acao}" data-id="${esc(c.id)}">${icone(ic)}${rot}</button>`;
    const acoes = {
      aberta: bt('visita', 'Registrar visita', 'primary', 'visita') + bt('encerrada', 'Dar baixa', '', 'selo'),
      visita: bt('corrigida', 'Marcar como concluída', 'primary', 'check') + bt('encerrada', 'Dar baixa', '', 'selo'),
      corrigida: bt('reaberta', 'Reabrir (não aprovado)', '', 'reabrir') + bt('encerrada', 'Dar baixa (aprovado)', 'primary', 'selo'),
      encerrada: bt('reaberta', 'Reabrir', '', 'reabrir'),
    }[s.sit];
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/fiscalizacao/${esc(oid)}" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>Ocorrência nº ${F.p3(c.numero)}</b><span>${esc(o.nome)}</span></div>
        <div class="actions"><button class="btn icon" data-a="fs-oc-editar" data-id="${esc(c.id)}" aria-label="Editar a ocorrência" title="Editar a ocorrência">${icone('editar')}</button></div></div>
      ${s.sit === 'corrigida' ? `<div class="fs-banner fs-corrigida">${icone('selo')}<span><b>${ult.perfil === 'master' ? 'Você marcou como concluída.' : 'A construtora marcou como concluída.'}</b> ${F.assinado(ult)}. Confira e dê a baixa ou reabra.</span></div>` : ''}
      <section class="card fs-oc-card"><div class="bd">
        <div class="fs-oc-cab"><div><span class="fs-oc-u">${esc(F.nomeUnidade(o, c.unidade))}</span>${c.local ? `<span class="fs-oc-l">${esc(c.local)}</span>` : ''}</div>${F.chipSit(s.sit)}</div>
        ${F.htmlEtapas(c, ms)}
        <p class="fs-desc">${esc(c.descricao)}</p>${F.htmlFotos(c.fotos)}
        <div class="actions fs-acoes">${acoes}${bt('obs', 'Observação', '', 'mais')}</div></div></section>
      ${s.sit === 'encerrada' ? cardRel(c, ms) : ''}
      <section class="card"><div class="hd"><div><h3>Histórico</h3><p>O que a fiscalização, a construtora e o condomínio registraram.</p></div></div><div class="bd">${F.htmlHistorico(c, ms)}</div></section>`;
    setTimeout(moverFotos, 300);
  }

  /** Mantém o nome do condomínio (que o portal mostra) e a ligação com a Área do cliente iguais ao cadastro de clientes. */
  function sincronizarClientes() {
    obras().forEach((o) => {
      if (!o.clienteId || !Sis.clientes.get(o.clienteId)) return;
      const nome = Sis.clientes.nome(o.clienteId), area = areaDoCliente(o.clienteId) || o.areaCliente || '';
      if (nome !== o.condominio || area !== (o.areaCliente || '')) salvarObra(Object.assign({}, o, { condominio: nome, areaCliente: area }));
    });
  }
  function render(el, partes) {
    if (!B.pronto || !B.pronto()) { el.innerHTML = '<div class="empty">Carregando…</div>'; B.iniciar().then(() => Sis.desenhar(true)).catch(() => {}); return; }
    if (!B.conectado()) { el.innerHTML = '<div class="pagehead"><div><h1>Fiscalização</h1></div></div><div class="card"><div class="empty"><b>Conecte o Diário de obra primeiro</b>A fiscalização usa o mesmo projeto do Diário de obra. <a href="#/rdo">Conectar</a></div></div>'; return; }
    if (B.perfil() !== 'master') { el.innerHTML = '<div class="card"><div class="empty"><b>Só o acesso master gerencia a fiscalização.</b></div></div>'; return; }
    sincronizarClientes();
    if (partes[0] && partes[1] === 'o' && partes[2]) { if (partes[3] === 'relatorio') telaRel(el, partes[0], partes[2]); else telaOc(el, partes[0], partes[2]); return; }
    if (partes[0]) { if (est.obraVista !== partes[0]) { est.obraVista = partes[0]; est.filtro = 'todas'; est.busca = ''; } telaObra(el, partes[0]); return; }
    telaLista(el);
  }
  B.store.ouvir((origem) => {
    if (origem !== 'remoto') return;
    if (Sis.rota().mod === 'fiscalizacao' && !document.querySelector('.modal')) Sis.desenhar(true);
    setTimeout(moverFotos, 500);
  });

  /** Para o Início: ocorrências concluídas que esperam a sua baixa. */
  Sis.fiscalVistorias = () => {
    if (!B.pronto() || !B.conectado() || B.perfil() !== 'master') return null;
    const os = obras(); if (!os.length) return null;
    const out = [];
    os.forEach((o) => { const movs = movsDe(o.id); ocsDe(o.id).forEach((c) => { const s = situacaoDe(c, movs); if (s.sit === 'corrigida') out.push({ obraId: o.id, obra: o.nome, id: c.id, numero: c.numero, unidade: F.nomeUnidade(o, c.unidade), em: s.mov.em, por: s.mov.assinatura }); }); });
    return out.sort((a, b) => String(a.em).localeCompare(String(b.em)));
  };
  Sis.fiscal = { obras, obra };
  Sis.fiscalizacao = { novaDoServico(sid) {
    const s = Sis.comercial && Sis.comercial.servico(sid); if (!s) return;
    const ct = Sis.contratos ? Sis.contratos.doServico(sid) : null, orc = Sis.orcamentos ? Sis.orcamentos.doServico(sid)[0] : null;
    const abrir = () => modalObra(null, { nome: Sis.clientes.nome(s.clienteId), codigo: (ct && ct.codigo) || (orc && orc.codigo) || '', endereco: Sis.clientes.endereco(s.clienteId), clienteId: s.clienteId, servicoId: sid });
    if (B.pronto()) abrir(); else B.iniciar().then(abrir);
  } };
  Sis.modulo({
    id: 'fiscalizacao', nome: 'Fiscalização', desc: 'Ocorrências das obras fiscalizadas', icone: 'prancheta', sistema: true,
    render,
    buscar(t) {
      if (!B.conectado() || B.perfil() !== 'master') return [];
      return obras().filter((o) => Sis.util.casa(`${o.nome} ${nomeCli(o)} ${o.construtora} ${o.codigo}`, t)).slice(0, 4).map((o) => ({ tipo: 'Fiscalização', titulo: o.nome, sub: [nomeCli(o), o.construtora].filter(Boolean).join(' · '), rota: `#/fiscalizacao/${o.id}` }));
    },
  });
})();
