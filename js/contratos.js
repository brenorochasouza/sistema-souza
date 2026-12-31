'use strict';
/* =========================================================
   Contratos: o contrato de prestação de serviços no papel
   timbrado, a partir dos modelos da Souza Engenharia.
   Quando um orçamento é aprovado em Clientes, o sistema
   pergunta se gera o contrato: já vem com o cliente, o objeto,
   o valor e as parcelas, e o texto do modelo para revisar.
   No banco: tabela "comercial", tipo "contrato" (o texto vai
   comprimido) e a configuração "cfg-contratos" (dados da
   contratada e só os modelos que você editar).
   ========================================================= */
(function () {
  const { $, $$, esc, r2, brl, uid, hojeISO, dataBR, MESES_LONGOS, norm } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const A = Sis.acoes;
  const M = window.CONTRATOS_MODELOS;
  const T = 'comercial', CFG = 'cfg-contratos';
  const P = () => window.ObraPainel;
  const LOGO = () => `${window.SOUZA_RAIZ || ''}img/logo.png?v=${Sis.VERSAO}`;

  Object.assign(Sis.ICONES, {
    contrato: '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5"/><path d="M8 13h8M8 9h3"/><path d="M8 17.5c1.2-1.6 2.2-1.6 3 0s1.8 1.6 3 0"/>',
  });

  /* ---------------- texto comprimido ---------------- */
  const paraB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const deB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  async function gz(txt) {
    const st = new Blob([new TextEncoder().encode(txt)]).stream().pipeThrough(new CompressionStream('gzip'));
    const s = paraB64(new Uint8Array(await new Response(st).arrayBuffer()));
    CACHE.set(s, txt);
    return s;
  }
  const CACHE = new Map();
  async function ungz(s) {
    if (!s) return '';
    if (CACHE.has(s)) return CACHE.get(s);
    const st = new Blob([deB64(s)]).stream().pipeThrough(new DecompressionStream('gzip'));
    const t = new TextDecoder().decode(await new Response(st).arrayBuffer());
    CACHE.set(s, t);
    return t;
  }

  /* ---------------- configuração e modelos ---------------- */
  /** Dados da contratada: o cadastro único da empresa, com o nome em maiúsculas como no modelo. */
  const contratada = () => { const e = Sis.empresa.dados(); return Object.assign(e, { nome: e.nome.toUpperCase() }); };
  /** Responsável técnico do modelo: quando é o da empresa, vem do cadastro único. */
  const respDe = (r) => {
    if (r.nome !== M.RESP_BRENO.nome) return Object.assign({}, r);
    const e = Sis.empresa.dados();
    return { nome: e.responsavel.replace(/^Eng\.\s*/, 'Engenheiro '), registro: e.registro.replace(/^CREA-[A-Z]{2}\s*/, 'CREA nº ') };
  };
  function cfg() {
    const r = store.get(T, CFG), d = (r && r.dados) || {};
    return { empresa: contratada(), modelos: Object.assign({}, d.modelos || {}) };
  }
  const salvarCfg = (muda) => store.salvar(T, CFG, 'config-contratos', Object.assign({ modelos: cfg().modelos }, muda));
  function modelos() {
    const c = cfg().modelos;
    const lista = M.MODELOS.map((m) => Object.assign({}, m, { embutido: true }, c[m.id] ? { nome: c[m.id].nome || m.nome, sigla: c[m.id].sigla ?? m.sigla, objeto: c[m.id].objeto ?? m.objeto, prazo: c[m.id].prazo ?? m.prazo, tz: c[m.id].tz || null } : {}));
    Object.entries(c).forEach(([id, m]) => {
      if (M.MODELOS.some((x) => x.id === id)) return;
      lista.push(Object.assign({ id, embutido: false, sigla: '', objeto: '', prazo: '30 dias', tipos: [], resp: [M.RESP_BRENO] }, m));
    });
    return lista;
  }
  const modelo = (id) => modelos().find((m) => m.id === id) || modelos().find((m) => m.id === 'geral');
  const textoModelo = (m) => (m.tz ? ungz(m.tz) : Promise.resolve(m.texto || ''));
  function modeloDoTipo(tipo) {
    const k = Sis.renovacoes ? Sis.renovacoes.chaveTipo(tipo) : norm(tipo || '');
    return modelos().find((m) => (m.tipos || []).includes(k)) || modelo('geral');
  }

  /** Sigla usada nos códigos (SE79.IP) para um tipo de serviço. */
  function sigla(tipo) {
    const k = Sis.renovacoes ? Sis.renovacoes.chaveTipo(tipo) : '';
    return modeloDoTipo(tipo).sigla || { spda: 'SPDA', impermeabilizacao: 'IMP', fiscalizacao: 'FIS', atc: 'ATC' }[k] || '';
  }

  /* ---------------- contratos ---------------- */
  const contratos = () => store.dados(T, 'contrato').sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')));
  const contrato = (id) => { const r = id && store.get(T, id); return r && r.tipo === 'contrato' ? Object.assign({ id: r.id }, r.dados) : null; };
  const doServico = (sid) => (Sis.ligacoes ? Sis.ligacoes.doServico(sid).contratos : contratos().filter((c) => c.sid === sid)).slice().sort((a, b) => String(b.criadoEm || '').localeCompare(String(a.criadoEm || '')))[0] || null;
  /** Guarda a versão em que o editor se apoiou, para juntar com o que mudar em outro aparelho. */
  function apoiar(ct) { const r = store.get(T, ct.id); est.ct = ct; est.verCt = r ? r.atualizado_em : null; est.baseCt = r ? JSON.parse(JSON.stringify(r.dados)) : null; }
  async function salvar(ct, texto) {
    let { id, ...d } = ct; // eslint-disable-line prefer-const
    if (texto != null) d.tz = await gz(texto);
    const r = store.get(T, id), aberto = est.ct && est.ct.id === id;
    if (aberto && r && est.baseCt && r.atualizado_em !== est.verCt) d = Sis.util.mesclar(est.baseCt, d, r.dados);
    d.mudouEm = new Date().toISOString();
    store.salvar(T, id, 'contrato', d, d.clienteId || null);
    if (aberto) { const n = store.get(T, id); est.verCt = n.atualizado_em; est.baseCt = JSON.parse(JSON.stringify(n.dados)); }
  }

  const CD = Sis.cadastro;
  const { dig, docFmt } = CD;
  /** "no Condomínio X" / "na Associação Y": o artigo pela primeira palavra do nome. */
  function emNome(nome) {
    const p = norm(String(nome || '').trim().split(/\s+/)[0] || '');
    const fem = /^(associacao|clinica|igreja|empresa|escola|faculdade|fundacao|loja|construtora|incorporadora|residencia|casa|torre|vila|pousada|cooperativa|sociedade|unidade|igreja)$/.test(p) || /(cao|dade|ura)$/.test(p);
    return `${fem ? 'na' : 'no'} ${String(nome || '').trim()}`;
  }
  /** Contratante a partir do cadastro do cliente (o mesmo da nota fiscal). Sem endereço completo, usa o endereço livre do cliente. */
  function contratanteDe(cid) {
    const c = clientes.get(cid) || {}, f = clientes.dados(cid);
    return Object.assign(f, { endereco: f.end.logradouro ? '' : c.endereco || '' });
  }
  const enderecoDe = (k) => CD.enderecoLinha((k && k.end) || {}) || (k && k.endereco) || '';
  /** O que difere entre o contrato e o cadastro do cliente (só os dados que o cadastro guarda). */
  const chaveCad = (f) => JSON.stringify(CD.normal(f));
  const igualCadastro = (ct) => !!ct.clienteId && chaveCad(ct.contratante) === chaveCad(clientes.dados(ct.clienteId));
  /** Cronograma do contrato a partir das parcelas registradas na aprovação. */
  function cronogramaDe(s) {
    const ct = (s && s.contrato) || {}, total = Number(ct.valor) || 0;
    // o que sobrou de um pagamento parcial volta para a parcela dele: no contrato é uma só
    const ps = (ct.parcelas || []).reduce((l, p) => { const a = l[l.length - 1]; if (a && /\(restante\)$/.test(p.desc || '')) a.valor = r2(Number(a.valor) + Number(p.valor)); else l.push(Object.assign({}, p)); return l; }, []);
    if (ct.forma === 'medicao') return [{ quando: 'Conforme medição dos serviços executados', valor: total }];
    if (!ps.length) return [{ quando: 'Assinatura do Contrato', valor: total }];
    if (ct.forma === 'entrada') {
      return ps.map((p, i) => (i === 0 ? { rotulo: 'Entrada', quando: p.venc ? dataBR(p.venc) : 'Assinatura do Contrato', valor: Number(p.valor) || 0 }
        : { quando: p.venc ? dataBR(p.venc) : String(p.desc || ''), valor: Number(p.valor) || 0 }));
    }
    return ps.map((p) => ({ quando: ct.forma === 'parcelado' && p.venc ? dataBR(p.venc) : String(p.desc || '').replace(/\s*\(\s*[\d.,]+\s*%\s*\)\s*$/, ''), valor: Number(p.valor) || 0 }));
  }

  /* ---------- pagamento que acompanha Clientes ----------
     Enquanto o contrato está em elaboração, o valor e o cronograma são os da forma de pagamento
     registrada na aprovação. "Escrever à mão" (pagManual) desliga; assinado, nada muda. */
  const FORMAS = { parcelado: 'Parcelado', entrada: 'Entrada + parcelas', entrega: 'Por entrega', medicao: 'Por medição' };
  const segue = (ct) => !!(ct && ct.sid && ct.situacao !== 'assinado' && !ct.coleta && !ct.pagManual);
  const pagoEm = (ct) => { const s = ct && ct.sid && Sis.comercial ? Sis.comercial.servico(ct.sid) : null; return s && s.etapa === 'aprovado' && s.contrato && !s.contrato.pendente ? s : null; };
  function aplicarPagamento(ct) {
    const s = segue(ct) && pagoEm(ct); if (!s) return false;
    const valor = Sis.comercial.valorContrato(s), cronograma = cronogramaDe(s);
    if (JSON.stringify([Number(ct.valor) || 0, ct.cronograma || []]) === JSON.stringify([valor, cronograma])) return false;
    ct.valor = valor; ct.cronograma = cronograma;
    return true;
  }
  /** O pagamento mudou em Clientes: leva para os contratos em elaboração deste serviço. */
  function seguirServico(sid) {
    contratos().filter((c) => c.sid === sid && segue(c)).forEach((c) => {
      const aberto = est.ct && est.ct.id === c.id, ct = aberto ? est.ct : c;
      if (aplicarPagamento(ct)) salvar(ct, aberto && est.texto != null ? est.texto : null);
    });
  }

  /** Contrato novo, já preenchido com o serviço (sid) ou só com o cliente. */
  async function criar({ sid = '', clienteId = '', modeloId = '' } = {}) {
    const s = sid && Sis.comercial ? Sis.comercial.servico(sid) : null;
    const cid = (s && s.clienteId) || clienteId;
    const c = clientes.get(cid) || { nome: '', endereco: '' };
    const m = modeloId ? modelo(modeloId) : modeloDoTipo(s ? s.tipo : '');
    const num = Sis.clientes.numero(cid), sg = m.sigla || (s ? sigla(s.tipo) : '');
    const valor = s && s.contrato ? Number(s.contrato.valor) || 0 : 0;
    // o orçamento aprovado já tem o código e o nome da obra
    const orc = s && Sis.orcamentos ? Sis.orcamentos.resumo((s.contrato && s.contrato.orcamentoId) || (Sis.orcamentos.doServico(s.id).find((o) => o.status === 'aprovado') || {}).id) : null;
    const nomeOrc = orc && !orc.tecnico ? String(orc.titulo).replace(new RegExp(`\\s*-\\s*${String(c.nome || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '').trim() : '';
    const ct = {
      id: 'ctr' + uid().slice(0, 10), sid: s ? s.id : '', clienteId: cid, modelo: m.id,
      codigo: (orc && orc.codigo) || (num ? `SE${num}${sg ? '.' + sg : ''}` : ''),
      data: hojeISO(), situacao: 'rascunho', criadoEm: new Date().toISOString(),
      contratante: contratanteDe(cid),
      objeto: m.objeto || nomeOrc || (s ? s.tipo : ''), local: c.nome ? emNome(c.nome) : '', entregavel: '', prazo: m.prazo || '30 dias',
      valor, cronograma: s ? cronogramaDe(s) : [{ quando: 'Assinatura do Contrato', valor }],
      pagamento: { pix: true, boleto: true }, responsaveis: (m.resp || [M.RESP_BRENO]).map(respDe), testemunhas: 0,
    };
    await salvar(ct, await textoModelo(m));
    return ct.id;
  }

  /* ---------------- texto: marcação -> HTML ---------------- */
  const ORD = ['Único', 'Primeiro', 'Segundo', 'Terceiro', 'Quarto', 'Quinto', 'Sexto', 'Sétimo', 'Oitavo', 'Nono', 'Décimo', 'Décimo Primeiro', 'Décimo Segundo', 'Décimo Terceiro', 'Décimo Quarto', 'Décimo Quinto'];
  function romano(n) {
    const t = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
    let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s;
  }
  const extenso = (v) => (Sis.orcamentos && Sis.orcamentos.extenso ? Sis.orcamentos.extenso(v) : '');
  function localData(iso, cidade) {
    const [y, m, d] = String(iso || hojeISO()).split('-').map(Number);
    return `${cidade || 'Salvador'}, ${d} de ${MESES_LONGOS[(m || 1) - 1]} de ${y}.`;
  }
  const comPrep = (end) => {
    const e = String(end || '').trim();
    if (/^(r\.|rua|av\.?|avenida|travessa|tv\.|alameda|al\.|estrada|rodovia|praça|praca|ladeira|via)\b/i.test(e)) return `na ${e}`;
    if (/^(largo|loteamento|conjunto|parque|condomínio|condominio|caminho|beco)\b/i.test(e)) return `no ${e}`;
    return `em ${e}`;
  };

  /** Variáveis do texto (já em HTML). */
  function variaveis(ct, emp) {
    const k = CD.normal(ct.contratante || {}), d = k.doc, pf = d.length === 11, r = k.rep;
    const nome = esc(String(k.nome || '').trim().toUpperCase() || 'CONTRATANTE');
    const repr = r.nome ? `, neste ato representada por ${esc(r.nome)}${r.cargo ? `, ${esc(r.cargo)}` : ''}${r.cpf ? `, CPF nº ${esc(docFmt(r.cpf))}` : ''}` : '';
    const qual = `<b>${nome},</b> ${pf ? 'pessoa física, inscrita no CPF' : 'pessoa jurídica de direito privado, inscrita no CNPJ'} sob nº ${esc(docFmt(d) || '_______________')}, ${pf ? 'residente' : 'com sede'} ${esc(comPrep(enderecoDe(ct.contratante) || '_______________'))}${repr}, doravante denominada <b>CONTRATANTE</b>.`;
    const contratada = `<b>${esc(emp.nome)},</b> pessoa jurídica de direito privado, inscrita sob a razão social <b>${esc(emp.razao)}</b> e CNPJ ${esc(emp.cnpj)}, com sede ${esc(comPrep(emp.endereco))}, neste ato representada por seu representante legal, doravante denominada <b>CONTRATADA</b>.`;
    const ext = extenso(ct.valor);
    const resp = (ct.responsaveis || []).filter((r) => r.nome).map((r) => `do ${esc(r.nome)}${r.registro ? `, ${esc(r.registro)}` : ''}`);
    const formas = [];
    if (ct.pagamento && ct.pagamento.pix) formas.push(['PAGAMENTO VIA PIX:', [`CNPJ: ${esc(emp.pix || emp.cnpj)}`, `BANCO: ${esc(emp.banco)}`]]);
    if (ct.pagamento && ct.pagamento.boleto) formas.push(['PAGAMENTO VIA BOLETO:', ['Boleto com vencimento em 03 dias úteis das datas cumpridas em tabela abaixo.']]);
    const linhas = (ct.cronograma || []).filter((l) => l.quando || Number(l.valor));
    const soma = linhas.reduce((t, l) => t + (Number(l.valor) || 0), 0);
    return {
      QUALIFICACAO_CONTRATANTE: qual,
      QUALIFICACAO_CONTRATADA: contratada,
      CONTRATANTE: nome,
      OBJETO: esc(ct.objeto || ''),
      LOCAL: esc(ct.local || ''),
      ENTREGAVEL: esc(ct.entregavel || ct.objeto || ''),
      PRAZO: esc(ct.prazo || ''),
      VALOR: `${brl(Number(ct.valor) || 0)}${ext ? ` (<i>${esc(ext)}</i>)` : ''}`,
      RESPONSAVEIS: resp.length > 1 ? `${resp.slice(0, -1).join(', ')} e ${resp[resp.length - 1]}` : resp[0] || '',
      LOCAL_DATA: esc(localData(ct.data, emp.cidade)),
      FORMAS_PAGAMENTO: formas.map(([t, subs], i) => `<div class="ct-li"><span class="ct-lb">${i + 1}.</span><span>${t}</span></div>${subs.map((x, j) => `<div class="ct-li ct-li2"><span class="ct-lb">${String.fromCharCode(97 + j)}.</span><span>${x}</span></div>`).join('')}`).join(''),
      CRONOGRAMA: `<table class="ct-tab"><thead><tr><th>Parcelas</th><th>Datas</th><th class="num">Valores</th></tr></thead><tbody>${linhas.map((l, i) => `<tr><td>${l.rotulo ? esc(l.rotulo) : linhas.length === 1 ? 'Parcela única' : `${linhas.slice(0, i + 1).filter((x) => !x.rotulo).length}ª parcela`}</td><td>${esc(l.quando || '')}</td><td class="num">${brl(Number(l.valor) || 0)}</td></tr>`).join('')}</tbody>${linhas.length > 1 ? `<tfoot><tr><td colspan="2">Total</td><td class="num">${brl(soma)}</td></tr></tfoot>` : ''}</table>`,
    };
  }
  /** Negrito, itálico e variáveis numa linha. */
  function linhaHtml(s, vars) {
    let h = esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, '$1<i>$2</i>');
    h = h.replace(/\{([A-Z_]+)\}/g, (x, k) => (k in vars ? vars[k] : `<mark class="ct-var-x">${x}</mark>`));
    return h;
  }
  /** Marcação do modelo -> lista de blocos HTML (cada bloco vira uma linha na impressão). */
  function blocos(texto, vars) {
    const ls = String(texto || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    // quantos parágrafos tem cada grupo (o grupo recomeça em cada seção e em cada cláusula)
    const contagem = []; let g = 0;
    ls.forEach((l) => { if (/^#\s/.test(l) || /^cl[áa]usula:/i.test(l)) g++; if (/^par[áa]grafo:/i.test(l)) contagem[g] = (contagem[g] || 0) + 1; });
    const out = []; let cl = 0, par = 0; g = 0;
    for (const l of ls) {
      let m;
      if ((m = l.match(/^#\s+(.*)$/))) { g++; par = 0; out.push(`<h2 class="ct-sec">${linhaHtml(m[1], vars)}</h2>`); continue; }
      if ((m = l.match(/^cl[áa]usula:\s*(.*)$/i))) { g++; par = 0; cl++; out.push(`<p class="ct-p"><b class="ct-n">Cláusula ${romano(cl)}.</b> ${linhaHtml(m[1], vars)}</p>`); continue; }
      if ((m = l.match(/^par[áa]grafo:\s*(.*)$/i))) { par++; const rot = contagem[g] === 1 ? 'Parágrafo Único' : `Parágrafo ${ORD[par] || par + 'º'}`; out.push(`<p class="ct-p"><b class="ct-n">${rot}.</b> ${linhaHtml(m[1], vars)}</p>`); continue; }
      if ((m = l.match(/^\{(CRONOGRAMA|FORMAS_PAGAMENTO)\}$/))) { out.push(`<div class="ct-bloco">${vars[m[1]]}</div>`); continue; }
      if ((m = l.match(/^(-|•|[a-z]\)|\d{1,2}[).]|[IVX]{1,5}\.)\s+(.*)$/))) { out.push(`<div class="ct-li"><span class="ct-lb">${m[1] === '-' || m[1] === '•' ? '•' : esc(m[1])}</span><span>${linhaHtml(m[2], vars)}</span></div>`); continue; }
      out.push(`<p class="ct-p">${linhaHtml(l, vars)}</p>`);
    }
    return out;
  }

  /** Quantas testemunhas o contrato tem. Os contratos antigos guardavam só sim ou não (sim eram duas). */
  const MAX_TEST = 20;
  const nTest = (ct) => (ct.testemunhas === true ? 2 : Math.min(MAX_TEST, Math.max(0, Math.floor(Number(ct.testemunhas) || 0))));
  /** O fecho dos modelos fala em testemunhas: sem nenhuma, a frase sai; com uma, vai para o singular. */
  const FRASE_TEST = /,?\s*na presença das testemunhas abaixo[ -]assinadas/gi;
  const fecho = (texto, n) => (n > 1 ? texto : String(texto || '').replace(FRASE_TEST, n ? ', na presença da testemunha abaixo assinada' : ''));

  /** Documento no papel timbrado (tela e impressão). */
  function documento(ct, texto, { emp = cfg().empresa } = {}) {
    const nT = nTest(ct); texto = fecho(texto, nT);
    const vars = variaveis(ct, emp), k = ct.contratante || {}, nomeK = String(k.nome || '').trim().toUpperCase();
    const logo = LOGO();
    const ass = (rot, linhas) => `<div class="ct-as"><i></i><b>${rot}</b>${linhas.map((x, i) => (i === 0 ? `<b>${esc(x)}</b>` : `<span>${esc(x)}</span>`)).join('')}</div>`;
    const doc = dig(k.doc);
    const assinaturas = `<div class="ct-assin"><div class="ct-ass2">
        ${ass('CONTRATANTE', [nomeK, doc ? `${doc.length === 11 ? 'CPF' : 'CNPJ'}: ${docFmt(doc)}` : ''].filter(Boolean))}
        ${ass(`CONTRATADA, ${emp.nome}`, [emp.razao, `CNPJ: ${emp.cnpj}`])}</div>
      ${nT ? `<div class="ct-test"><b>${nT > 1 ? 'Testemunhas' : 'Testemunha'}</b><div class="ct-ass2">${Array.from({ length: nT }, () => `<div class="ct-as"><i></i><span>Nome:</span><span>CPF:</span></div>`).join('')}</div></div>` : ''}</div>`;
    const linhas = [
      `<h1 class="ct-tit">Contrato de prestação de serviços</h1>
       <div class="oc-ref ct-ref"><div><span>Contratante</span><b>${esc(nomeK || '-')}</b></div><div><span>Objeto</span><b>${esc([ct.objeto, ct.local].filter(Boolean).join(' '))}</b></div>${ct.codigo ? `<div><span>Contrato</span><b>${esc(ct.codigo)}</b></div>` : ''}</div>`,
      ...blocos(texto, vars),
      assinaturas,
    ];
    return `<article class="ct-folha">
      <img class="oc-marca" src="${esc(logo)}" alt="" aria-hidden="true">
      <table class="ct-pag"><thead><tr><td><header class="ct-cab"><img class="ct-logo" src="${esc(logo)}" alt="Souza Engenharia">
        <div class="ct-cab-t"><b>Contrato de prestação de serviços de engenharia</b><span>${esc(ct.codigo || '')}</span></div></header></td></tr></thead>
        <tbody>${linhas.map((h) => `<tr><td>${h}</td></tr>`).join('')}</tbody></table>
      <footer class="oc-rod">${esc(P().RODAPE)}</footer>
    </article>`;
  }

  function imprimir(ct, texto) {
    const nome = String((ct.contratante || {}).nome || '').trim();
    P().imprimir(`<div class="ct-imp">${documento(ct, texto)}</div>`, {
      titulo: [ct.codigo, 'Contrato', nome].filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]/g, '-'),
      rodape: P().RODAPE, margem: '10mm 16mm 16mm 18mm',
    });
  }

  /* ---------------- oferecer o contrato na aprovação ---------------- */
  /** Pergunta se gera o contrato do serviço aprovado. Resolve quando o modal fecha. */
  function oferecer(sid, { direto = false } = {}) {
    return new Promise((ok) => {
      const s = Sis.comercial && Sis.comercial.servico(sid);
      if (!s) { ok(false); return; }
      const ja = doServico(sid);
      if (ja) { if (direto) location.hash = `#/contratos/${ja.id}`; ok(false); return; }
      const sug = modeloDoTipo(s.tipo);
      ui.abrirModal({
        titulo: direto ? 'Gerar o contrato' : 'Gerar o contrato deste serviço?', sub: esc(`${Sis.clientes.nome(s.clienteId) || 'Cliente'} · ${s.tipo || ''}`),
        corpo: `<p class="msg" style="margin-top:0">O contrato sai no papel timbrado, já com o cliente, o valor e as parcelas. Você revisa o texto antes de imprimir.</p>
          <label class="f"><span>Modelo</span><select class="inp" name="modelo">${modelos().map((m) => `<option value="${esc(m.id)}" ${m.id === sug.id ? 'selected' : ''}>${esc(m.nome)}</option>`).join('')}</select></label>`,
        botoes: [{ rot: 'Agora não' }, { rot: 'Gerar contrato', classe: 'primary', icone: 'contrato', acao: async (m) => {
          const mid = $('[name=modelo]', m.el).value;
          m.fechar();
          const id = await criar({ sid, modeloId: mid });
          location.hash = `#/contratos/${id}`;
          ok(true);
        } }],
        aoCancelar: () => ok(false),
      });
    });
  }

  /* ---------------- telas ---------------- */
  const est = { aba: 'contratos', filtro: 'abertos', id: null, ct: null, texto: null, carregando: false, salvo: true, tPrev: null, tSalvar: null, mid: null, mod: null };
  const SIT = { rascunho: { cls: 'atencao', rot: 'Em elaboração' }, assinado: { cls: 'ok', rot: 'Assinado' } };
  const sit = (ct) => (ct.coleta && ct.situacao !== 'assinado' ? { cls: 'info', rot: 'Colhendo assinaturas' } : SIT[ct.situacao] || SIT.rascunho);
  const chip = (ct) => { const s = sit(ct); return `<span class="chip ${s.cls}">${esc(s.rot)}</span>`; };

  function telaLista() {
    const cs = contratos();
    const lista = est.filtro === 'abertos' ? cs.filter((c) => c.situacao !== 'assinado') : est.filtro === 'assinados' ? cs.filter((c) => c.situacao === 'assinado') : cs;
    const sem = Sis.comercial ? Sis.comercial.servicos().filter((s) => s.etapa === 'aprovado' && !cs.some((c) => c.sid === s.id))
      .sort((a, b) => String(b.aprovadoEm || '').localeCompare(String(a.aprovadoEm || ''))).slice(0, 8) : [];
    return `${sem.length ? `<section class="card"><div class="hd"><div><h3>Aprovados sem contrato</h3><p>Serviços aprovados em Clientes que ainda não têm contrato.</p></div></div>
        <ul class="ct-lista">${sem.map((s) => `<li class="ct-li-s"><div class="ct-li-t"><b>${esc(Sis.clientes.nome(s.clienteId) || '?')}</b><small>${esc(s.tipo || '')}${s.contrato && s.contrato.valor ? ` · ${brl(s.contrato.valor)}` : ''}${s.aprovadoEm ? ` · aprovado em ${dataBR(s.aprovadoEm.slice(0, 10))}` : ''}</small></div>
          <button class="btn sm" data-a="ct-gerar" data-sid="${esc(s.id)}">${icone('contrato')}Gerar contrato</button></li>`).join('')}</ul></section>` : ''}
      <section class="card"><div class="hd"><div class="seg">${[['abertos', 'Em elaboração'], ['assinados', 'Assinados'], ['todos', 'Todos']].map(([k, r]) => `<button class="${est.filtro === k ? 'on' : ''}" data-a="ct-filtro" data-v="${k}">${r}</button>`).join('')}</div></div>
        ${lista.length ? `<ul class="ct-lista">${lista.map((c) => `<li><a class="ct-li-s" href="#/contratos/${esc(c.id)}"><span class="ct-cod">${esc(c.codigo || '-')}</span>
            <div class="ct-li-t"><b>${esc(String((c.contratante || {}).nome || '').trim() || Sis.clientes.nome(c.clienteId) || '?')}</b><small>${esc([c.objeto, dataBR(c.data)].filter(Boolean).join(' · '))}</small></div>
            <span class="ct-v">${brl(Number(c.valor) || 0)}</span>${chip(c)}${icone('dir')}</a></li>`).join('')}</ul>`
          : `<div class="empty">${est.filtro === 'abertos' ? 'Nenhum contrato em elaboração.' : 'Nenhum contrato aqui.'} Quando você aprova um orçamento em Clientes, o sistema pergunta se gera o contrato.</div>`}</section>`;
  }

  function telaModelos() {
    const e = cfg().empresa;
    return `<section class="card"><div class="hd"><div><h3>Modelos</h3><p>O texto padrão de cada tipo de serviço. O que você muda num contrato fica só nele; aqui muda o ponto de partida dos próximos.</p></div>
        <div class="actions"><button class="btn sm" data-a="ct-mod-novo">${icone('mais')}Modelo</button></div></div>
        <ul class="ct-lista">${modelos().map((m) => `<li class="ct-li-s"><div class="ct-li-t"><b>${esc(m.nome)}${m.sigla ? ` <span class="muted">(${esc(m.sigla)})</span>` : ''}</b><small>${esc([m.objeto, m.prazo].filter(Boolean).join(' · ') || 'Objeto escrito em cada contrato')}${m.embutido && m.tz ? ' · texto editado' : ''}</small></div>
          <a class="btn sm" href="#/contratos/modelo/${esc(m.id)}">${icone('editar')}Editar</a></li>`).join('')}</ul></section>
      <section class="card"><div class="hd"><div><h3>Dados da contratada</h3><p>Saem na qualificação, nas formas de pagamento e na assinatura.</p></div></div>
        <div class="bd"><dl class="kv"><dt>Empresa</dt><dd>${esc(e.nome)}</dd><dt>Razão social</dt><dd>${esc(e.razao)}</dd><dt>CNPJ</dt><dd>${esc(e.cnpj)}</dd><dt>Sede</dt><dd>${esc(e.endereco)}</dd><dt>Pix e banco</dt><dd>${esc([e.pix, e.banco].filter(Boolean).join(', '))}</dd></dl>
          <div class="actions" style="margin-top:10px"><a class="btn sm" href="#/configuracoes/empresa">${icone('editar')}Mudar em Configurações</a></div></div></section>`;
  }

  /* ---------- editor do contrato ---------- */
  const travado = () => est.ct && (est.ct.situacao === 'assinado' || !!est.ct.coleta);
  const avisoTest = (n) => (n === 1 ? 'Com uma só, o contrato vale, mas a cobrança direta na Justiça pede duas (CPC, art. 784, III).' : n ? '' : 'Sem testemunhas, assinam só você e o contratante, e a frase sobre elas sai do contrato.');
  function telaEditor() {
    const ct = est.ct, k = ct.contratante || {};
    const dis = travado() ? 'disabled' : '';
    const inp = (path, rot, v, { span = false, ph = '', tipo = 'text', extra = '' } = {}) => `<label class="f ${span ? 'span2' : ''}"><span>${rot}</span><input class="inp" type="${tipo}" data-ct="${path}" value="${esc(v ?? '')}" placeholder="${esc(ph)}" ${extra} ${dis}></label>`;
    let nP = 0;
    const crono = (ct.cronograma || []).map((l, i) => `<div class="ct-cr" data-i="${i}"><span class="ct-cr-n">${l.rotulo ? esc(l.rotulo) : `${++nP}ª`}</span><input class="inp" data-cr="quando" value="${esc(l.quando || '')}" placeholder="Ex.: Assinatura do Contrato" ${dis}>
        <input class="inp money" data-cr="valor" inputmode="decimal" value="${Number(l.valor) ? esc(r2(l.valor).toFixed(2).replace('.', ',')) : ''}" placeholder="0,00" ${dis}>
        <button class="btn icon sm" data-a="ct-cr-tirar" data-i="${i}" aria-label="Tirar a parcela" ${dis}>${icone('lixo')}</button></div>`).join('');
    const resp = (ct.responsaveis || []).map((r, i) => `<div class="ct-cr" data-i="${i}"><input class="inp" data-rp="nome" value="${esc(r.nome || '')}" placeholder="Engenheiro Fulano de Tal" ${dis}>
        <input class="inp" data-rp="registro" value="${esc(r.registro || '')}" placeholder="CREA nº" ${dis}>
        <button class="btn icon sm" data-a="ct-rp-tirar" data-i="${i}" aria-label="Tirar o responsável" ${dis}>${icone('lixo')}</button></div>`).join('');
    return `<div class="ob-topo"><a class="btn icon" href="#/contratos" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>${esc(ct.codigo || 'Contrato')}${k.nome ? ` · ${esc(String(k.nome).trim())}` : ''}</b><span>${esc(modelo(ct.modelo).nome)} · ${esc(sit(ct).rot)} · <span data-q="salvo">${est.salvo ? 'Salvo' : 'Salvando…'}</span></span></div>
        <div class="actions"><button class="btn icon" data-a="ct-excluir" aria-label="Excluir o contrato" title="Excluir o contrato">${icone('lixo')}</button>
          ${ct.situacao === 'assinado' ? `<button class="btn" data-a="ct-reabrir">${icone('editar')}<span>Reabrir para editar</span></button>` : ct.coleta ? '' : `<button class="btn" data-a="ct-assinado">${icone('check')}<span>Marcar como assinado</span></button>`}
          <button class="btn ${travado() ? 'primary' : ''}" data-a="ct-imprimir">${icone('imprimir')}<span>Imprimir / PDF</span></button>
          ${travado() ? '' : `<button class="btn primary" data-a="ct-assinar">${icone('assinar')}<span>Assinar</span></button>`}</div></div>
      <div data-q="coleta">${Sis.contratoAssinar ? Sis.contratoAssinar.html(ct) : ''}</div>
      ${avisoParcelas(ct)}${ct.situacao === 'assinado' ? `<div class="card ct-aviso"><div class="bd">${icone('info')}<span>Contrato assinado em ${esc(dataBR(ct.assinadoEm || ''))}. Para mudar alguma coisa, reabra para editar.</span></div></div>` : ''}
      <div class="ct-ed">
        <div class="ct-form">
          <section class="card" data-q="contratante"><div class="hd"><div><h3>Contratante</h3><p data-q="cadst">${statusCad(ct)}</p></div>
            <div class="actions"><button class="btn sm ghost" data-a="ct-cad-puxar" ${dis} title="Trazer para o contrato os dados do cadastro do cliente">Usar o cadastro</button>
              <button class="btn sm" data-a="ct-cad-guardar" ${dis} title="Gravar estes dados no cadastro do cliente">${icone('check')}Guardar no cadastro</button></div></div>
            <div class="bd">${k.endereco && !(k.end && k.end.logradouro) ? `<p class="small muted" data-q="endlivre">Endereço do cadastro: ${esc(k.endereco)}. Preencha o CEP para completar.</p>` : ''}
              ${CD.camposHtml(k, { contato: false, dis })}</div></section>
          <section class="card"><div class="hd"><div><h3>Serviço</h3></div></div><div class="bd"><div class="grid2">
            ${inp('objeto', 'Objeto', ct.objeto, { span: true, ph: 'Ex.: Laudo Técnico de Inspeção Predial' })}
            ${inp('local', 'Onde (completa o objeto)', ct.local, { ph: 'Ex.: no Condomínio Paseo Itaigara' })}
            ${inp('entregavel', 'Entrega no prazo', ct.entregavel, { ph: ct.objeto || 'Igual ao objeto' })}
            ${inp('prazo', 'Prazo', ct.prazo, { ph: 'Ex.: 45 dias úteis' })}
            ${inp('codigo', 'Código do contrato', ct.codigo, { ph: 'Ex.: SE79.IP' })}
            ${inp('data', 'Data do contrato', ct.data, { tipo: 'date' })}</div></div></section>
          <section class="card"><div class="hd"><div><h3>Pagamento</h3></div></div><div class="bd">
            ${htmlPagamento(ct, inp, crono, dis)}</div></section>
          <section class="card"><div class="hd"><div><h3>Responsáveis e assinaturas</h3></div></div><div class="bd">
            <div class="ct-sub">Responsáveis técnicos</div><div data-q="resp">${resp}</div>
            <button class="btn sm ghost" data-a="ct-rp-mais" ${dis}>${icone('mais')}Responsável</button>
            <label class="f" style="margin-top:12px;max-width:220px"><span>Quantas testemunhas</span><input class="inp" type="number" min="0" max="${MAX_TEST}" step="1" inputmode="numeric" data-ct="testemunhas" value="${nTest(ct)}" ${dis}></label>
            <p class="small muted" data-q="avtest" style="margin:6px 0 0">${avisoTest(nTest(ct))}</p></div></section>
          <section class="card"><div class="hd"><div><h3>Texto do contrato</h3><p>As cláusulas e os parágrafos são numerados sozinhos.</p></div>
            <div class="actions"><button class="btn sm ghost" data-a="ct-texto-modelo" ${dis}>Voltar ao texto do modelo</button></div></div>
            <div class="bd"><textarea class="inp ct-txt" data-q="texto" spellcheck="true" ${dis}>${esc(est.texto || '')}</textarea>${ajudaMarcacao()}</div></section>
        </div>
        <div class="ct-prev"><div class="ct-prev-in" data-q="prev">${documento(ct, est.texto)}</div></div>
      </div>`;
  }
  /** Pagamento: o de Clientes, só para conferir; ou os campos, quando é escrito à mão. */
  function htmlPagamento(ct, inp, crono, dis) {
    const formas = `<div class="f"><span>Como o cliente paga</span><div class="ct-chks"><label class="chk"><input type="checkbox" data-ct="pagamento.pix" ${ct.pagamento && ct.pagamento.pix ? 'checked' : ''} ${dis}><span>Pix</span></label>
                <label class="chk"><input type="checkbox" data-ct="pagamento.boleto" ${ct.pagamento && ct.pagamento.boleto ? 'checked' : ''} ${dis}><span>Boleto</span></label></div></div>`;
    if (segue(ct)) {
      const s = pagoEm(ct); let n = 0;
      return `<div class="lg-faixa ${s ? '' : 'solto'}">${icone('vinculo')}<span>${s ? `Vem de Clientes: <b>${esc(FORMAS[s.contrato.forma] || 'Por entrega')}</b>` : 'O serviço ainda não está aprovado em Clientes. Ao aprovar, a forma de pagamento escolhida entra aqui.'}</span><button class="btn sm" data-a="ct-pag-clientes">${s ? 'Mudar em Clientes' : 'Aprovar em Clientes'}</button></div>
        <table class="ct-pagtab"><tbody>${(ct.cronograma || []).map((l) => `<tr><td>${l.rotulo ? esc(l.rotulo) : ct.cronograma.length === 1 ? 'Parcela única' : `${++n}ª parcela`}</td><td>${esc(l.quando || '')}</td><td class="num">${brl(l.valor)}</td></tr>`).join('')}</tbody><tfoot><tr><td colspan="2">Valor total</td><td class="num">${brl(Number(ct.valor) || 0)}</td></tr></tfoot></table>
        ${formas}<button class="btn sm ghost" data-a="ct-pag-mao">${icone('editar')}Escrever à mão só neste contrato</button>`;
    }
    return `${ct.sid && !dis ? `<div class="lg-faixa solto">${icone('info')}<span>Pagamento escrito à mão: não acompanha Clientes.</span><button class="btn sm" data-a="ct-crono-puxar">Voltar a usar o de Clientes</button></div>` : ''}
      <div class="grid2">${inp('valor', 'Valor total (R$)', Number(ct.valor) ? r2(ct.valor).toFixed(2).replace('.', ',') : '', { extra: 'inputmode="decimal"' })}${formas}</div>
            <div class="ct-sub">Cronograma <small data-q="soma"></small></div><div data-q="crono">${crono}</div>
            <button class="btn sm ghost" data-a="ct-cr-mais" ${dis}>${icone('mais')}Parcela</button>`;
  }
  A['ct-pag-clientes'] = async () => { if (!est.ct) return; const sid = est.ct.sid; await salvarAgora(); Sis.comercial.registrarContrato(sid); };
  A['ct-pag-mao'] = async () => { if (!est.ct || travado()) return; est.ct.pagManual = true; est.salvo = false; await salvarAgora(); Sis.desenhar(true); };
  /** Pagamento refeito em Clientes depois do contrato: oferece trazer o valor e o cronograma novos. */
  function avisoParcelas(ct) {
    const s = ct.sid && Sis.comercial ? Sis.comercial.servico(ct.sid) : null;
    if (!s || !s.contrato || s.contrato.pendente) return '';
    const v = Sis.comercial.valorContrato(s);
    if (Math.abs(v - (Number(ct.valor) || 0)) < 0.01) return '';
    return `<div class="lg-faixa solto">${icone('info')}<span>Em Clientes, o contrato está em <b>${brl(v)}</b>, e aqui em ${brl(Number(ct.valor) || 0)}.</span><button class="btn sm ghost" data-a="lg-servico" data-id="${esc(s.id)}">Ver o serviço</button></div>`;
  }
  A['ct-crono-puxar'] = async () => {
    const s = est.ct && Sis.comercial.servico(est.ct.sid); if (!s || travado()) return;
    est.ct.pagManual = false; aplicarPagamento(est.ct); est.salvo = false; await salvarAgora();
    ui.toast('O pagamento voltou a acompanhar Clientes.'); Sis.desenhar(true);
  };
  function statusCad(ct) {
    if (!ct.clienteId) return 'Contrato sem cliente do cadastro.';
    return igualCadastro(ct) ? 'Igual ao cadastro do cliente.' : 'Diferente do cadastro do cliente: guarde para usar na nota fiscal e nos próximos documentos.';
  }
  function ajudaMarcacao() {
    return `<details class="ct-ajuda"><summary>Como escrever</summary><ul>
      <li><code># TÍTULO</code> abre uma seção (ex.: <code># DO PRAZO</code>).</li>
      <li><code>Cláusula:</code> no começo da linha vira Cláusula I, II, III...</li>
      <li><code>Parágrafo:</code> vira Parágrafo Primeiro, Segundo... (ou Parágrafo Único quando é só um).</li>
      <li>Linhas que começam com <code>a)</code>, <code>1)</code>, <code>I.</code> ou <code>-</code> viram itens de lista.</li>
      <li><code>**texto**</code> sai em negrito e <code>*texto*</code> em itálico.</li>
      <li>Dados do contrato: ${M.VARIAVEIS.map(([k, d]) => `<code title="${esc(d)}">{${k}}</code>`).join(' ')}</li></ul></details>`;
  }

  /* ---------- editor do modelo ---------- */
  function exemplo(m) {
    return { codigo: `SE000${m.sigla ? '.' + m.sigla : ''}`, data: hojeISO(), contratante: { nome: 'Condomínio Edifício Exemplo', doc: '11222333000181', end: { logradouro: 'Rua Exemplo', numero: '100', bairro: 'Pituba', cidade: 'Salvador', uf: 'BA', cep: '41810000' }, rep: { nome: 'Fulano de Tal', cargo: 'síndico', cpf: '' } },
      objeto: m.objeto || 'Objeto do contrato', local: 'no Condomínio Edifício Exemplo', entregavel: '', prazo: m.prazo || '30 dias', valor: 9000,
      cronograma: [{ quando: 'Assinatura do Contrato', valor: 3000 }, { quando: '30 dias', valor: 3000 }, { quando: 'Na entrega', valor: 3000 }], pagamento: { pix: true, boleto: true }, responsaveis: (m.resp || [M.RESP_BRENO]).map(respDe), testemunhas: true };
  }
  function telaModelo() {
    const m = est.mod;
    return `<div class="ob-topo"><a class="btn icon" href="#/contratos?aba=modelos" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>Modelo: ${esc(m.nome)}</b><span>A prévia usa um cliente de exemplo. Os contratos já criados não mudam.</span></div>
        <div class="actions">${m.embutido ? (m.tz ? '<button class="btn" data-a="ct-mod-original">Voltar ao texto original</button>' : '') : '<button class="btn" data-a="ct-mod-excluir">Excluir</button>'}
          <button class="btn" data-a="ct-mod-duplicar">${icone('mais')}<span>Duplicar</span></button><button class="btn primary" data-a="ct-mod-salvar">${icone('check')}<span>Salvar modelo</span></button></div></div>
      <div class="ct-ed"><div class="ct-form">
        <section class="card"><div class="bd"><div class="grid2">
          <label class="f"><span>Nome</span><input class="inp" data-md="nome" value="${esc(m.nome)}"></label>
          <label class="f"><span>Sigla no código (ex.: IP)</span><input class="inp" data-md="sigla" value="${esc(m.sigla || '')}" maxlength="6"></label>
          <label class="f"><span>Objeto padrão</span><input class="inp" data-md="objeto" value="${esc(m.objeto || '')}"></label>
          <label class="f"><span>Prazo padrão</span><input class="inp" data-md="prazo" value="${esc(m.prazo || '')}"></label></div></div></section>
        <section class="card"><div class="hd"><div><h3>Texto</h3></div></div><div class="bd"><textarea class="inp ct-txt" data-q="texto" spellcheck="true">${esc(est.texto || '')}</textarea>${ajudaMarcacao()}</div></section>
      </div><div class="ct-prev"><div class="ct-prev-in" data-q="prev">${documento(exemplo(m), est.texto)}</div></div></div>`;
  }

  function render(el, partes, params = {}) {
    if (params.aba && ['contratos', 'modelos'].includes(params.aba)) est.aba = params.aba;
    if (est.ct && est.id !== partes[0]) salvarAgora(); // saiu do contrato com uma edição ainda por gravar
    // modelo
    if (partes[0] === 'modelo' && partes[1]) {
      if (est.mid !== partes[1] || !est.mod) {
        const m = modelos().find((x) => x.id === partes[1]);
        if (!m) { el.innerHTML = '<div class="empty">Modelo não encontrado.</div>'; return; }
        est.mid = m.id; est.mod = Object.assign({}, m); est.texto = null; est.id = null; est.ct = null;
        textoModelo(m).then((t) => { if (est.mid === m.id) { est.texto = t; Sis.desenhar(true); } });
      }
      if (est.texto == null) { el.innerHTML = '<div class="empty">Abrindo o modelo…</div>'; return; }
      el.innerHTML = telaModelo();
      ligarEditor(el, true);
      return;
    }
    est.mid = null; est.mod = null;
    // contrato
    if (partes[0]) {
      const r0 = contrato(partes[0]); if (r0 && r0.sid && est.salvo) seguirServico(r0.sid);
      const r = contrato(partes[0]);
      if (!r) { el.innerHTML = `<div class="empty">Contrato não encontrado. <a href="#/contratos">Voltar</a></div>`; return; }
      if (est.id !== r.id) { est.id = r.id; apoiar(r); est.texto = null; est.salvo = true; est.falhou = false; ungz(r.tz).then((t) => { if (est.id === r.id) { est.texto = t; Sis.desenhar(true); } }).catch((e) => { Sis.anotarErro('Texto do contrato não abriu: ' + e.message); if (est.id === r.id) { est.falhou = true; Sis.desenhar(true); } }); }
      else if (est.salvo) receberNova(r); // sem edição pendente: pega a versão do banco
      if (est.texto == null) { el.innerHTML = est.falhou ? `<div class="card"><div class="empty"><b>O texto deste contrato não abriu</b>Os dados (cliente, valor e parcelas) estão guardados. O texto pode ser montado de novo a partir do modelo.<p class="actions" style="justify-content:center;margin-top:14px"><a class="btn" href="#/contratos">Voltar</a><button class="btn primary" data-a="ct-remontar">Montar do modelo</button></p></div></div>` : '<div class="empty">Abrindo o contrato…</div>'; return; }
      el.innerHTML = telaEditor();
      ligarEditor(el, false);
      if (Sis.contratoAssinar) Sis.contratoAssinar.atualizar(r.id);
      return;
    }
    est.id = null; est.ct = null;
    if (Sis.contratoAssinar) Sis.contratoAssinar.conferir();
    el.innerHTML = `<div class="pagehead"><div><h1>Contratos</h1><p>Contratos de prestação de serviços no papel timbrado</p></div>
        <div class="actions"><button class="btn primary" data-a="ct-novo">${icone('mais')}Novo contrato</button></div></div>
      <nav class="ob-abas">${[['contratos', 'Contratos'], ['modelos', 'Modelos']].map(([k, r]) => `<a href="#/contratos?aba=${k}" class="${est.aba === k ? 'ativo' : ''}">${r}</a>`).join('')}</nav>
      ${est.aba === 'modelos' ? telaModelos() : telaLista()}`;
  }

  /* ---------- edição ao vivo ---------- */
  const valorDe = (s) => { const t = String(s || '').trim(); if (!t) return 0; const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t); return Number.isFinite(n) ? r2(n) : 0; };
  function setPath(o, path, v) { const ks = path.split('.'); let x = o; ks.slice(0, -1).forEach((k) => { x[k] = x[k] || {}; x = x[k]; }); x[ks[ks.length - 1]] = v; }
  function atualizarSoma(el) {
    const q = $('[data-q=soma]', el); if (!q || !est.ct) return;
    const soma = (est.ct.cronograma || []).reduce((t, l) => t + (Number(l.valor) || 0), 0), v = Number(est.ct.valor) || 0;
    const dif = r2(v - soma);
    q.textContent = Math.abs(dif) < 0.01 ? `soma ${brl(soma)}` : `soma ${brl(soma)}, ${dif > 0 ? 'faltam' : 'passam'} ${brl(Math.abs(dif))}`;
    q.className = Math.abs(dif) < 0.01 ? '' : 'ct-dif';
  }
  function previa(el, modeloTela) {
    clearTimeout(est.tPrev);
    est.tPrev = setTimeout(() => {
      const p = $('[data-q=prev]', el); if (!p) return;
      const sc = p.scrollTop;
      p.innerHTML = modeloTela ? documento(exemplo(est.mod), est.texto) : documento(est.ct, est.texto);
      p.scrollTop = sc;
    }, 220);
  }
  function agendarSalvar(el) {
    est.salvo = false; est.rev = (est.rev || 0) + 1;
    const q = $('[data-q=salvo]', el); if (q) q.textContent = 'Salvando…';
    clearTimeout(est.tSalvar);
    est.tSalvar = setTimeout(async () => {
      const ct = est.ct, rev = est.rev; if (!ct) return;
      await salvar(ct, est.texto);
      if (est.ct === ct && est.rev === rev) { est.salvo = true; const s = $('[data-q=salvo]'); if (s) s.textContent = 'Salvo'; }
    }, 700);
  }
  function ligarEditor(el, modeloTela) {
    const ta = $('[data-q=texto]', el);
    if (ta) {
      ta.addEventListener('input', () => { est.texto = ta.value; previa(el, modeloTela); if (!modeloTela) agendarSalvar(el); });
      const ajustar = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 4, 900) + 'px'; };
      ta.addEventListener('input', ajustar); requestAnimationFrame(ajustar);
    }
    if (modeloTela) {
      $$('[data-md]', el).forEach((i) => i.addEventListener('input', () => { est.mod[i.dataset.md] = i.value; previa(el, true); }));
      return;
    }
    atualizarSoma(el);
    const boxK = $('[data-q=contratante]', el);
    const lerK = () => {
      est.ct.contratante = Object.assign(CD.ler(boxK), { endereco: (est.ct.contratante || {}).endereco || '' });
      const st = $('[data-q=cadst]', el); if (st) st.textContent = statusCad(est.ct);
      previa(el, false); agendarSalvar(el);
    };
    if (boxK) CD.ligar(boxK, lerK);
    el.addEventListener('input', (e) => {
      const t = e.target; if (!est.ct || travado()) return;
      if (t.dataset.cd) { lerK(); return; }
      if (t.dataset.ct) {
        const p = t.dataset.ct;
        let v = t.type === 'checkbox' ? t.checked : t.value;
        if (p === 'valor') v = valorDe(v);
        if (p === 'testemunhas') { v = nTest({ testemunhas: v }); const q = $('[data-q=avtest]', el); if (q) q.textContent = avisoTest(v); }
        setPath(est.ct, p, v);
      } else if (t.dataset.cr) {
        const i = +t.closest('[data-i]').dataset.i, l = est.ct.cronograma[i]; if (!l) return;
        l[t.dataset.cr] = t.dataset.cr === 'valor' ? valorDe(t.value) : t.value;
      } else if (t.dataset.rp) {
        const i = +t.closest('[data-i]').dataset.i, r = est.ct.responsaveis[i]; if (!r) return;
        r[t.dataset.rp] = t.value;
      } else return;
      atualizarSoma(el); previa(el, false); agendarSalvar(el);
    });
    el.addEventListener('change', (e) => { if (e.target.type === 'checkbox' && e.target.dataset.ct) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  /** Salva o que está pendente (antes de imprimir, mudar a lista ou sair). */
  async function salvarAgora() {
    if (!est.ct || est.salvo) return;
    clearTimeout(est.tSalvar);
    const ct = est.ct, texto = est.texto;
    est.salvo = true;
    await salvar(ct, texto);
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvarAgora(); });
  window.addEventListener('pagehide', () => salvarAgora());
  /** O contrato aberto mudou em outro aparelho: a próxima tecla já parte da versão nova. */
  function receberNova(r) {
    const g = store.get(T, r.id); if (!g || g.atualizado_em === est.verCt) { est.ct = r; return; }
    const tz = est.ct && est.ct.tz; apoiar(r);
    if (r.tz !== tz) ungz(r.tz).then((t) => { if (est.id === r.id && est.salvo && t !== est.texto) { est.texto = t; Sis.desenhar(true); } }).catch(() => {});
  }
  store.ouvir(({ origem }) => { if (origem === 'remoto' && est.ct && est.id && est.salvo) { const r = contrato(est.id); if (r) receberNova(r); } });
  function mudarLista(lista, fn) { if (!est.ct || travado()) return; fn(est.ct[lista] = est.ct[lista] || []); est.salvo = false; salvarAgora().then(() => Sis.desenhar(true)); }

  /* ---------------- ações ---------------- */
  A['ct-filtro'] = (b) => { est.filtro = b.dataset.v; Sis.desenhar(true); };
  A['ct-gerar'] = (b) => oferecer(b.dataset.sid, { direto: true });
  A['ct-do-servico'] = (b) => oferecer(b.dataset.id, { direto: true });
  A['ct-novo'] = () => {
    const sem = Sis.comercial ? Sis.comercial.servicos().filter((s) => s.etapa === 'aprovado').sort((a, b) => String(b.aprovadoEm || '').localeCompare(String(a.aprovadoEm || ''))) : [];
    let cli = '';
    ui.abrirModal({
      titulo: 'Novo contrato',
      corpo: `<label class="f"><span>Serviço aprovado</span><select class="inp" name="sid"><option value="">Sem serviço da carteira (avulso)</option>${sem.map((s) => `<option value="${esc(s.id)}">${esc(`${Sis.clientes.nome(s.clienteId) || '?'} · ${s.tipo || ''}${doServico(s.id) ? ' (já tem contrato)' : ''}`)}</option>`).join('')}</select></label>
        <div data-q="avulso"><div data-q="cli"></div><label class="f"><span>Modelo</span><select class="inp" name="modelo">${modelos().map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('')}</select></label></div>`,
      aoAbrir: (el) => {
        const sel = $('[name=sid]', el), av = $('[data-q=avulso]', el);
        Sis.seletorCliente($('[data-q=cli]', el), { rotulo: 'Cliente', obrigatorio: true, aoMudar: (id) => { cli = id; } });
        const mudar = () => { av.hidden = !!sel.value; };
        sel.addEventListener('change', mudar); mudar();
        if (sem.length) sel.value = (sem.find((s) => !doServico(s.id)) || {}).id || '', mudar();
      },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Continuar', classe: 'primary', acao: async (m) => {
        const sid = $('[name=sid]', m.el).value;
        if (sid) { m.fechar(); oferecer(sid, { direto: true }); return; }
        if (!cli) { ui.toast('Escolha o cliente.'); return; }
        m.fechar();
        const id = await criar({ clienteId: cli, modeloId: $('[name=modelo]', m.el).value });
        location.hash = `#/contratos/${id}`;
      } }],
    });
  };
  A['ct-cad-puxar'] = async () => {
    if (!est.ct || travado() || !est.ct.clienteId) return;
    est.ct.contratante = contratanteDe(est.ct.clienteId); est.salvo = false; await salvarAgora();
    ui.toast('Dados do cadastro do cliente trazidos para o contrato.'); Sis.desenhar(true);
  };
  A['ct-cad-guardar'] = async () => {
    if (!est.ct || !est.ct.clienteId) return;
    const box = $('[data-q=contratante]'), f = box ? CD.ler(box) : CD.normal(est.ct.contratante);
    const erro = box ? CD.checar(box, f) : '';
    if (erro) { ui.toast(erro); return; }
    clientes.salvarDados(est.ct.clienteId, f);
    const st = $('[data-q=cadst]'); if (st) st.textContent = statusCad(est.ct);
    ui.toast('Guardado no cadastro do cliente: a nota fiscal e os próximos contratos já usam.');
  };
  A['ct-imprimir'] = async () => { if (!est.ct) return; await salvarAgora(); imprimir(est.ct, est.texto); };
  A['ct-cr-mais'] = () => mudarLista('cronograma', (l) => l.push({ quando: '', valor: 0 }));
  A['ct-cr-tirar'] = (b) => mudarLista('cronograma', (l) => l.splice(+b.dataset.i, 1));
  A['ct-rp-mais'] = () => mudarLista('responsaveis', (l) => l.push({ nome: '', registro: '' }));
  A['ct-rp-tirar'] = (b) => mudarLista('responsaveis', (l) => l.splice(+b.dataset.i, 1));
  A['ct-remontar'] = async () => {
    const ct = est.ct; if (!ct) return;
    const m = modelos().find((x) => x.id === ct.modelo) || modelos()[0];
    est.texto = await textoModelo(m); est.falhou = false; est.salvo = false; await salvarAgora(); Sis.desenhar(true); ui.toast('Texto montado pelo modelo. Confira antes de enviar.');
  };
  A['ct-texto-modelo'] = async () => {
    if (!est.ct) return;
    const m = modelo(est.ct.modelo);
    if (!(await ui.confirmar({ titulo: 'Voltar ao texto do modelo?', msg: `O texto deste contrato volta a ser o do modelo "${m.nome}". As mudanças feitas só neste contrato se perdem. Os dados (cliente, valor, parcelas) continuam.`, ok: 'Voltar ao modelo', perigo: true }))) return;
    est.texto = await textoModelo(m); est.salvo = false; await salvarAgora(); Sis.desenhar(true);
  };
  A['ct-assinado'] = async () => {
    if (!est.ct || est.ct.coleta) return;
    await salvarAgora();
    const daArea = est.ct.sid && Sis.ligacoes ? Sis.ligacoes.doServico(est.ct.sid).areaServicos : [];
    ui.abrirModal({
      titulo: 'Contrato assinado', sub: esc(est.ct.codigo || ''),
      corpo: `<label class="f"><span>Data da assinatura</span><input class="inp" type="date" name="data" value="${hojeISO()}" max="${hojeISO()}"></label>
        <label class="f" style="margin-top:10px"><span>Link do PDF assinado no Drive (opcional)</span><input class="inp" name="link" value="${esc(est.ct.linkAssinado || '')}" placeholder="Cole aqui o link copiado no Drive" autocapitalize="off" spellcheck="false"></label>
        <p class="small muted">${daArea.length ? 'O link também entra no contrato deste serviço na Área do cliente. ' : ''}O contrato fica travado para edição. Dá para reabrir depois.</p>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Marcar como assinado', classe: 'primary', acao: async (m) => {
        const d = $('[name=data]', m.el).value, link = $('[name=link]', m.el).value.trim(); if (!d) return;
        if (link && !/^https?:\/\/\S+$/.test(link)) { $('[name=link]', m.el).classList.add('erro'); ui.toast('Isso não parece um link.'); return; }
        Object.assign(est.ct, { situacao: 'assinado', assinadoEm: d }, link ? { linkAssinado: link } : {}); await salvar(est.ct, null);
        linkNaArea(est.ct.sid, link);
        m.fechar(); const sid = est.ct && est.ct.sid; ui.toast('Contrato marcado como assinado.', '', sid && Sis.ligacoes && Sis.comercial.servico(sid) ? { rot: 'Próximos passos', fn: () => Sis.ligacoes.abrir(sid) } : null); Sis.desenhar(true);
      } }],
    });
  };
  A['ct-reabrir'] = async () => {
    if (!est.ct) return;
    if (!(await ui.confirmar({ titulo: 'Reabrir o contrato?', msg: 'O contrato volta para "em elaboração" e pode ser editado. Se ele já foi assinado, uma mudança pede um termo aditivo.', ok: 'Reabrir' }))) return;
    Object.assign(est.ct, { situacao: 'rascunho', assinadoEm: '' }); await salvar(est.ct, null); Sis.desenhar(true);
  };
  A['ct-excluir'] = async () => {
    if (!est.ct) return;
    if (est.ct.coleta) { ui.toast('As assinaturas deste contrato estão abertas. Cancele o envio antes de excluir.'); return; }
    if (!(await ui.confirmar({ titulo: 'Excluir o contrato?', msg: `${est.ct.codigo || 'Contrato'} de ${String((est.ct.contratante || {}).nome || '').trim()}. O serviço em Clientes continua.`, ok: 'Excluir', perigo: true }))) return;
    const id = est.ct.id; est.id = null; est.ct = null;
    store.excluirComDesfazer(T, id, 'Contrato excluído.', () => { location.hash = `#/contratos/${id}`; }); location.hash = '#/contratos';
  };
  /* modelos */
  A['ct-mod-salvar'] = async () => {
    const m = est.mod; if (!m) return;
    if (!m.nome.trim()) { ui.toast('Dê um nome ao modelo.'); return; }
    const c = cfg().modelos, base = M.MODELOS.find((x) => x.id === m.id);
    const igual = base && est.texto === base.texto;
    c[m.id] = { nome: m.nome.trim(), sigla: (m.sigla || '').trim().toUpperCase(), objeto: (m.objeto || '').trim(), prazo: (m.prazo || '').trim(), tz: igual ? null : await gz(est.texto || '') };
    if (!base) Object.assign(c[m.id], { tipos: m.tipos || [], resp: m.resp || [M.RESP_BRENO] });
    salvarCfg({ modelos: c }); est.mod = null; ui.toast('Modelo salvo.'); Sis.desenhar(true);
  };
  A['ct-mod-duplicar'] = async () => {
    const m = est.mod; if (!m) return;
    const id = 'm' + uid().slice(0, 8), c = cfg().modelos;
    c[id] = { nome: `${m.nome} (cópia)`, sigla: m.sigla || '', objeto: m.objeto || '', prazo: m.prazo || '', tz: await gz(est.texto || ''), tipos: [], resp: m.resp || [M.RESP_BRENO] };
    salvarCfg({ modelos: c }); est.mod = null; location.hash = `#/contratos/modelo/${id}`;
  };
  A['ct-mod-novo'] = async () => {
    const base = modelo('geral'), id = 'm' + uid().slice(0, 8), c = cfg().modelos;
    c[id] = { nome: 'Modelo novo', sigla: '', objeto: '', prazo: base.prazo, tz: await gz(await textoModelo(base)), tipos: [], resp: [M.RESP_BRENO] };
    salvarCfg({ modelos: c }); location.hash = `#/contratos/modelo/${id}`;
  };
  A['ct-mod-original'] = async () => {
    const m = est.mod; if (!m) return;
    if (!(await ui.confirmar({ titulo: 'Voltar ao texto original?', msg: `O modelo "${m.nome}" volta ao texto que veio do seu contrato em Word. Os contratos já criados não mudam.`, ok: 'Voltar ao original', perigo: true }))) return;
    const c = cfg().modelos; delete c[m.id]; salvarCfg({ modelos: c }); est.mod = null; Sis.desenhar(true);
  };
  A['ct-mod-excluir'] = async () => {
    const m = est.mod; if (!m) return;
    if (!(await ui.confirmar({ titulo: 'Excluir o modelo?', msg: `"${m.nome}". Os contratos já criados com ele não mudam.`, ok: 'Excluir', perigo: true }))) return;
    const c = cfg().modelos; delete c[m.id]; salvarCfg({ modelos: c }); est.mod = null; location.hash = '#/contratos?aba=modelos';
  };

  /** O contrato aberto e o que contrato-assinar.js precisa para gerar o PDF e travar a edição. */
  const aberto = () => (est.ct && est.texto != null ? { ct: est.ct, texto: est.texto, html: documento(est.ct, est.texto) } : null);
  /** Muda campos de um contrato, aberto ou não, e grava. */
  async function mudarContrato(id, campos) {
    const meu = est.ct && est.ct.id === id; if (meu) await salvarAgora();
    const ct = meu ? est.ct : contrato(id); if (!ct) return;
    await salvar(Object.assign(ct, campos), null);
  }
  /** O link do PDF assinado também entra no contrato deste serviço, na Área do cliente. */
  function linkNaArea(sid, link) {
    if (!sid || !link || !Sis.areaCliente || !Sis.ligacoes) return;
    Sis.ligacoes.doServico(sid).areaServicos.forEach((x) => { const sv = Sis.areaCliente.servico(x.id); if (sv && sv.contratoUrl !== link) { sv.contratoUrl = link; Sis.areaCliente.salvarServico(sv); } });
  }

  Sis.contratos = { aberto, salvarAgora, mudarContrato, linkNaArea, nTest, LOGO, seguirServico, oferecer, criar, contratos, contrato, doServico, documento, blocos, variaveis, modelos, ungz, sigla };
  Sis.modulo({
    id: 'contratos', nome: 'Contratos', desc: 'Contratos no papel timbrado', icone: 'contrato', sistema: true, render,
    buscar(t) {
      return contratos().filter((c) => Sis.util.casa(`${c.codigo} ${(c.contratante || {}).nome} ${c.objeto}`, t)).slice(0, 4)
        .map((c) => ({ tipo: 'Contrato', titulo: `${c.codigo || 'Contrato'} · ${String((c.contratante || {}).nome || '').trim()}`, sub: c.objeto || '', rota: `#/contratos/${c.id}` }));
    },
  });
})();
