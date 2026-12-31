'use strict';
/* =========================================================
   Clientes: carteira comercial (visitas, orçamentos, contratos
   e recebimentos) e o cadastro único de clientes.
   ========================================================= */
(function () {
  const { $, $$, esc, norm, r2, brl, hojeISO, deISO, isoData, MESES_LONGOS, dataCurta, dataBR, diasDesde, idCurto, kvLocal, casa } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const T = 'comercial';
  const A = Sis.acoes;
  const TIPOS = ['Inspeção Predial', 'Inspeção de Fachada', 'AVCB', 'Impermeabilização'];
  const OBRAS_PADRAO = new Set(['Impermeabilização']); // dos serviços de um toque, os que já entram como obra

  const est = { sub: 'carteira', aba: null, filtro: null, rascunho: null, aExcluir: null, contrato: null, obs: {}, ultimoC: null, busca: '', abertos: new Set(), fechadosFiltro: new Set() };

  /* ---------- dados ---------- */
  const servicos = () => store.dados(T, 'servico');
  /** Cópia do serviço para editar: o contrato vem copiado também, para nada mudar antes de salvar. */
  const servico = (id) => {
    const r = id && store.get(T, id); if (!r || r.tipo !== 'servico') return null;
    const s = Object.assign({ id: r.id }, r.dados);
    if (s.contrato) s.contrato = JSON.parse(JSON.stringify(s.contrato));
    return s;
  };
  function salvarServico(s, mudouEtapa = false) {
    const d = Object.assign({}, s); delete d.id;
    // toda parcela tem um id: é por ele que o boleto, a nota e a receita da obra a encontram
    if (d.contrato && d.contrato.parcelas) d.contrato.parcelas.forEach((p) => { if (!p.id) p.id = 'p' + Sis.util.uid().slice(0, 8); });
    if (mudouEtapa) d.mudouEm = new Date().toISOString();
    store.salvar(T, s.id, 'servico', d);
    if (Sis.contratos && Sis.contratos.seguirServico) Sis.contratos.seguirServico(s.id); // o contrato em elaboração acompanha o pagamento
  }
  const parcelasDe = (s) => (s.contrato && s.contrato.parcelas) || [];
  const somaParc = (ps, so) => ps.filter((p) => !so || so(p)).reduce((t, p) => t + (Number(p.valor) || 0), 0);
  /** O que entrou de fato por uma parcela. Juros, desconto e retenção ficam em valorPago: o valor do contrato não muda. */
  const recebidoDe = (p) => (!p.pago ? 0 : Number(p.valorPago) > 0 ? Number(p.valorPago) : Number(p.valor) || 0);
  function anotarPago(p, valor) {
    delete p.valorPago;
    if (!(valor > 0)) return;
    if (!(Number(p.valor) > 0)) p.valor = r2(valor);
    else if (Math.abs(valor - p.valor) >= 0.005) p.valorPago = r2(valor);
  }
  /** Valor do contrato: no "por medição" é o valor combinado (as parcelas entram aos poucos); nos outros, a soma das parcelas. */
  const valorContrato = (s) => { const ps = parcelasDe(s); return s.contrato && s.contrato.forma === 'medicao' ? Math.max(Number(s.contrato.valor) || 0, somaParc(ps)) : somaParc(ps); };
  const quitado = (s) => s.contrato && !s.contrato.pendente && parcelasDe(s).length && parcelasDe(s).every((p) => p.pago)
    && (s.contrato.forma !== 'medicao' || somaParc(parcelasDe(s)) >= valorContrato(s) - 0.005);
  /** Valor da proposta: o do orçamento ligado (aprovado, enviado, depois o mais recente); sem ele, o digitado no serviço; por fim, o do contrato que já existiu. */
  function proposta(s) {
    const l = (Sis.orcamentos ? Sis.orcamentos.doServico(s.id) : []).filter((o) => o.status !== 'recusado' && o.total > 0);
    const o = l.find((x) => x.status === 'aprovado') || l.find((x) => x.status === 'enviado') || l[0];
    if (o) return { valor: o.total, mensal: Number(o.mensal) || 0, orc: o };
    if (Number(s.valorProposta) > 0) return { valor: Number(s.valorProposta), mensal: 0, orc: null };
    return { valor: s.contrato ? (s.contrato.pendente ? Number(s.contrato.valor) || 0 : valorContrato(s)) : 0, mensal: 0, orc: null };
  }
  const NAO_OBRA = /inspe|laudo|spda|avcb|projeto|consultoria|per[ií]cia|vistoria|parecer|assessoria|fiscaliza|\batc\b|treinamento/;
  const OBRA = /obra|reforma|revitaliza|impermeabiliza|recupera|constru|pintura|retrofit|instala|execu|demoli|amplia|restaura|manuten/;
  /** É obra (tem custos, receitas e diário)? Vale o que foi escolhido. Só quem foi cadastrado antes dessa escolha existir cai no nome do serviço. */
  function ehObra(s) {
    if (s.natureza) return s.natureza === 'obra';
    if (s.contrato && s.contrato.forma === 'medicao') return true;
    const t = norm(s.tipo || '');
    if (NAO_OBRA.test(t)) return false;
    return OBRA.test(t) || (Sis.orcamentos ? Sis.orcamentos.doServico(s.id) : []).some((o) => !o.tecnico);
  }
  /** Escolha entre serviço e obra, à vista na linha aberta e em Tudo deste serviço. */
  const naturezaHtml = (s) => `<div class="cl-nat"><span>Tipo</span><div class="seg" role="group" aria-label="Serviço ou obra">${[['servico', 'Serviço'], ['obra', 'Obra']].map(([k, n]) => `<button type="button" data-a="cl-natureza" data-id="${s.id}" data-n="${k}" class="${(k === 'obra') === ehObra(s) ? 'on' : ''}" aria-pressed="${(k === 'obra') === ehObra(s)}">${n}</button>`).join('')}</div><small>${ehObra(s) ? 'Com custos, receitas e diário de obra.' : 'Sem custos nem diário de obra.'}</small></div>`;
  function mudarEtapa(id, etapa) {
    const s = servico(id); if (!s) return;
    const antes = s.etapa;
    s.etapa = etapa;
    if (etapa === 'agendar') s.dataVisita = '';
    salvarServico(s, true);
    acompanharOrcamento(id, etapa, antes);
  }
  /** O orçamento ligado (módulo Orçamentos) segue a etapa do serviço. */
  function acompanharOrcamento(sid, etapa, antes) {
    const O = Sis.orcamentos; if (!O || !O.doServico) return;
    const l = O.doServico(sid); if (!l.length) return;
    if (etapa === 'aberto') {
      // enviou: o que estava em elaboração vira enviado. Reabriu: o último volta a valer
      const alvo = l.find((o) => o.status === 'elaboracao') || (['recusado', 'aprovado'].includes(antes) ? l[0] : null);
      if (alvo && alvo.status !== 'enviado') O.porStatus(alvo.id, 'enviado');
    } else if (etapa === 'recusado') l.filter((o) => o.status !== 'aprovado' && o.status !== 'recusado').forEach((o) => O.porStatus(o.id, 'recusado'));
  }
  /** O caminho contrário: a situação do orçamento mudou no módulo Orçamentos. */
  async function doOrcamento(sid, status, orcId) {
    const s = servico(sid); if (!s) return;
    if (status === 'enviado' && s.etapa !== 'aberto' && s.etapa !== 'aprovado') {
      s.etapa = 'aberto'; salvarServico(s, true); ui.toast('Em Clientes, o serviço passou para "Em aberto".'); Sis.desenhar(true);
    } else if (status === 'recusado' && s.etapa !== 'recusado' && s.etapa !== 'aprovado') {
      if (Sis.orcamentos.doServico(sid).some((o) => o.id !== orcId && o.status !== 'recusado')) return; // outro orçamento do serviço ainda vale
      s.etapa = 'recusado'; salvarServico(s, true); ui.toast('Em Clientes, o serviço passou para "Recusado".'); Sis.desenhar(true);
    } else if (status === 'aprovado' && s.etapa !== 'aprovado') {
      const o = Sis.orcamentos.resumo(orcId);
      if (await ui.confirmar({ titulo: 'Registrar o contrato?', msg: `${clientes.nome(s.clienteId)}, ${s.tipo}: o valor do orçamento (${brl(o ? o.total : 0)}) já vai preenchido. Você só escolhe a forma de pagamento.`, ok: 'Registrar o contrato' })) registrarContrato(sid, orcId);
    }
  }
  /** Abre o registro do contrato do serviço, de qualquer tela, com o valor do orçamento. */
  function registrarContrato(sid, orcId = '') {
    const s = servico(sid); if (!s) return;
    est.filtro = null; est.aba = { enviar: 'e', aberto: 'a', aprovado: 'c' }[s.etapa] || 'v';
    if (['agendar', 'agendada', 'enviar', 'recusado'].includes(s.etapa)) { s.etapa = 'aberto'; salvarServico(s, true); est.aba = 'a'; }
    abrirContrato(servico(sid), orcId);
    if (Sis.rota().mod !== 'clientes' || location.hash.includes('/cadastro') || location.hash.includes('/ficha')) location.hash = '#/clientes';
    setTimeout(() => { const e = $('#cf-valor'); if (e) { e.closest('.cc').scrollIntoView({ block: 'center' }); e.focus(); } }, 120);
  }
  function remarcar(id, data, hora) {
    const s = servico(id); if (!s) return;
    s.etapa = 'agendada'; s.dataVisita = data; s.horaVisita = hora || '09:00';
    salvarServico(s, true);
  }
  function visitasAgendadas() {
    return servicos().filter((s) => s.etapa === 'agendada' && s.dataVisita)
      .map((s) => ({ servicoId: s.id, data: s.dataVisita, hora: /^\d{2}:\d{2}$/.test(s.horaVisita || '') ? s.horaVisita : '09:00', tipo: s.tipo, clienteId: s.clienteId }));
  }
  /** Visitas marcadas cujo dia já passou e que ninguém disse se foi feita. */
  const visitasPassadas = () => servicos().filter((s) => s.etapa === 'agendada' && s.dataVisita && s.dataVisita < hojeISO()).sort((a, b) => a.dataVisita.localeCompare(b.dataVisita));
  /** WhatsApp de cobrança de uma parcela: com o boleto, se ainda estiver aberto no banco. */
  function linkCobrar(sid, i) {
    const s = servico(sid), p = s && parcelasDe(s)[i]; if (!p) return '';
    const bol = Sis.cobranca && Sis.ligacoes ? Sis.ligacoes.doServico(sid).boletos.find((b) => ((b.ref && b.ref.pid === p.id) || b.id === p.boletoId) && Sis.cobranca.aberto(b)) : null;
    if (bol) return Sis.cobranca.linkZap(bol);
    const venceu = p.venc && p.venc < hojeISO();
    return clientes.zap(s.clienteId, `${clientes.saudacao(s.clienteId)} Tudo bem? Passando para lembrar do pagamento de ${brl(p.valor)} (${p.desc}), referente a ${s.tipo}${p.venc ? `, com vencimento em ${dataBR(p.venc)}` : ''}.${venceu ? ' Se já foi feito, pode desconsiderar.' : ''}\n\nSouza Engenharia`);
  }
  function parcelasVencidas() {
    const hoje = hojeISO(), out = [];
    servicos().filter((s) => s.etapa === 'aprovado').forEach((s) => parcelasDe(s).forEach((p, i) => {
      if (!p.pago && p.venc && p.venc < hoje) out.push({ servicoId: s.id, i, pid: p.id || '', clienteId: s.clienteId, tipo: s.tipo, desc: p.desc, valor: p.valor, venc: p.venc });
    }));
    return out.sort((a, b) => a.venc.localeCompare(b.venc));
  }
  /** Parcelas em aberto que vencem de hoje até daqui a `dias` dias. */
  function parcelasAVencer(dias = 7) {
    const hoje = hojeISO(), ate = Sis.util.isoData(Sis.util.somaDias(new Date(), dias)), out = [];
    servicos().filter((s) => s.etapa === 'aprovado').forEach((s) => parcelasDe(s).forEach((p, i) => {
      if (!p.pago && p.venc && p.venc >= hoje && p.venc <= ate) out.push({ servicoId: s.id, i, pid: p.id || '', clienteId: s.clienteId, tipo: s.tipo, desc: p.desc, valor: p.valor, venc: p.venc });
    }));
    return out.sort((a, b) => a.venc.localeCompare(b.venc));
  }
  /** Marca ou desmarca o recebimento. `data` é o dia do pagamento (padrão: hoje); `valor`, o que entrou de fato. */
  function marcarParcela(sid, i, pago, { data, valor } = {}) {
    const s = servico(sid); if (!s || !s.contrato) return;
    const p = s.contrato.parcelas[i]; if (!p) return;
    p.pago = pago; p.dataPago = pago ? data || hojeISO() : '';
    anotarPago(p, pago ? valor : 0);
    salvarServico(s);
  }
  function grupos(lista) {
    const g = {
      v: lista.filter((s) => s.etapa === 'agendar' || s.etapa === 'agendada'),
      e: lista.filter((s) => s.etapa === 'enviar'),
      a: lista.filter((s) => s.etapa === 'aberto'),
      c: lista.filter((s) => s.etapa === 'aprovado'),
      f: lista.filter((s) => s.etapa === 'recusado'),
    };
    g.v.sort((a, b) => ((a.dataVisita || '9999') < (b.dataVisita || '9999') ? -1 : 1));
    return g;
  }
  function resumo() {
    const g = grupos(servicos());
    const parados = g.a.filter((s) => diasDesde(s.mudouEm) >= 7).sort((a, b) => String(a.mudouEm).localeCompare(String(b.mudouEm)));
    return { aMarcar: g.v.filter((s) => s.etapa === 'agendar').length, visitas: g.v.length, enviar: g.e.length, aberto: g.a.length, parados };
  }

  Sis.comercial = { servicos, servico, visitasAgendadas, mudarEtapa, remarcar, parcelasVencidas, parcelasAVencer, marcarParcela, receberParcela: (sid, i) => modalParcela(sid, i, { receber: true }), abrirParcela: (sid, i) => modalParcela(sid, i), resumo, linkCobrar, visitasPassadas, visitaFeita: (sid) => etapaComDesfazer(sid, 'enviar'),
    criar: (clienteId, tipo, extra) => criarServico(clienteId, tipo, extra), alterar: (id, campos, etapa) => { const s = servico(id); if (s) salvarServico(Object.assign(s, campos), !!etapa); }, doOrcamento, registrarContrato, recebidoDe, valorContrato, quitado, novo: novoServico, proposta, ehObra, naturezaHtml };

  /* ---------- utilidades de contrato ---------- */
  function valorDe(txt) {
    let t = String(txt || '').replace(/[^\d,.]/g, '');
    if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, ''); // 15.000 é quinze mil
    const n = parseFloat(t);
    return isNaN(n) ? 0 : n;
  }
  /** Percentual: aqui o ponto é sempre decimal (33.333 é trinta e três). */
  const pctDe = (txt) => { const n = parseFloat(String(txt || '').replace(/[^\d,.]/g, '').replace(',', '.')); return isNaN(n) ? 0 : n; };
  const FOLGA_PCT = 0.05; // três marcos de 33,33% fecham o contrato
  function maisMeses(iso, n) {
    const [a, m, d] = iso.split('-').map(Number);
    const alvo = new Date(a, m - 1 + n, 1);
    const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
    alvo.setDate(Math.min(d, ultimo));
    return isoData(alvo);
  }
  function montarParcelas(f) {
    const total = valorDe(f.valor);
    if (!total) return { erro: 'Informe o valor do contrato.' };
    if (f.forma === 'parcelado') {
      const n = Math.min(60, Math.max(1, parseInt(f.n, 10) || 0));
      if (!f.primeira) return { erro: 'Informe a data do primeiro pagamento.' };
      const base = Math.floor((total * 100) / n) / 100;
      const ps = [];
      for (let i = 0; i < n; i++) ps.push({ desc: `Parcela ${i + 1} de ${n}`, valor: i === n - 1 ? r2(total - base * (n - 1)) : base, venc: maisMeses(f.primeira, i), pago: false, dataPago: '' });
      return { parcelas: ps };
    }
    if (f.forma === 'entrada') {
      // entrada (em R$ ou %) e o saldo dividido em n parcelas mensais
      const t = String(f.entrada || '').trim();
      const ent = /%$/.test(t) ? Math.round(total * pctDe(t.replace('%', ''))) / 100 : valorDe(t);
      if (!(ent > 0)) return { erro: 'Informe o valor da entrada (em R$ ou em %).' };
      if (ent >= total) return { erro: 'A entrada precisa ser menor que o valor do contrato.' };
      const n = Math.min(60, Math.max(1, parseInt(f.n, 10) || 0));
      if (!f.primeira) return { erro: 'Informe a data da primeira parcela do saldo.' };
      const saldo = r2(total - ent), base = Math.floor((saldo * 100) / n) / 100;
      const ps = [{ desc: 'Entrada', valor: r2(ent), venc: f.entradaData || '', pago: false, dataPago: '' }];
      for (let i = 0; i < n; i++) ps.push({ desc: `Parcela ${i + 1} de ${n}`, valor: i === n - 1 ? r2(saldo - base * (n - 1)) : base, venc: maisMeses(f.primeira, i), pago: false, dataPago: '' });
      return { parcelas: ps };
    }
    if (f.forma === 'medicao') return { parcelas: [] };
    if (f.forma === 'entrega') {
      const ms = f.marcos.filter((m) => m.desc.trim() || pctDe(m.pct));
      if (!ms.length) return { erro: 'Descreva ao menos um marco de entrega.' };
      const ps = ms.map((m, i) => { const pct = pctDe(m.pct); return { desc: (m.desc.trim() || `Marco ${i + 1}`) + ` (${String(pct).replace('.', ',')}%)`, valor: Math.round(total * pct) / 100, venc: '', pago: false, dataPago: '' }; });
      const falta = r2(100 - ms.reduce((a, m) => a + pctDe(m.pct), 0));
      if (Math.abs(falta) > FOLGA_PCT) return { parcelas: ps, falta };
      // o arredondamento fica no último marco: a soma é sempre o valor do contrato
      const ult = ps[ps.length - 1]; ult.valor = r2(total - somaParc(ps.slice(0, -1)));
      return { parcelas: ps };
    }
    return { erro: 'Escolha a forma de pagamento.' };
  }

  /* ---------- agenda do cliente: convite ---------- */
  function linkConvite(titulo, iso, hhmmV, endereco) {
    const [y, mo, d] = iso.split('-').map(Number), [h, mi] = hhmmV.split(':').map(Number);
    const ini = new Date(y, mo - 1, d, h, mi), fim = new Date(ini.getTime() + 3600000);
    const f = (x) => `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}T${String(x.getHours()).padStart(2, '0')}${String(x.getMinutes()).padStart(2, '0')}00`;
    let u = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(titulo) + '&dates=' + f(ini) + '/' + f(fim) + '&ctz=America/Bahia';
    if (endereco) u += '&location=' + encodeURIComponent(endereco);
    return u;
  }
  function compartilhar(titulo, url) {
    if (navigator.share) { navigator.share({ title: titulo, text: titulo, url }).catch(() => {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(() => ui.toast('Link do convite copiado.')).catch(() => ui.toast('Não foi possível copiar o link.'));
  }

  /* ---------- grupos que recolhem ---------- */
  const GRUPOS_PADRAO = { v: true, e: true, a: true, c: true, q: false, f: false };
  const grupoDe = (s) => ({ agendar: 'v', agendada: 'v', enviar: 'e', aberto: 'a', recusado: 'f' }[s.etapa] || (quitado(s) ? 'q' : 'c'));
  const gruposSalvos = () => Object.assign({}, GRUPOS_PADRAO, kvLocal.get('cl-grupos', {}));
  /** Com um cliente filtrado tudo aparece aberto, sem mexer na preferência deste aparelho. */
  const grupoAberto = (k) => (est.filtro ? !est.fechadosFiltro.has(k) : !!gruposSalvos()[k]);
  function abrirGrupo(k, on = true) {
    if (est.filtro) { if (on) est.fechadosFiltro.delete(k); else est.fechadosFiltro.add(k); return; }
    const m = gruposSalvos(); if (!(k in m) || m[k] === on) return;
    m[k] = on; kvLocal.set('cl-grupos', m);
  }
  const valorDoCartao = (s) => (!s.contrato ? 0 : s.contrato.pendente ? Number(s.contrato.valor) || 0 : valorContrato(s));

  /* ---------- render ---------- */
  function render(el, partes, params) {
    if (partes[0] === 'ficha' && Sis.ficha) { Sis.ficha(el, partes[1]); return; }
    if (params.c && params.c !== est.ultimoC) { est.ultimoC = params.c; est.filtro = params.c; est.sub = 'carteira'; }
    if (!params.c) est.ultimoC = null;
    if (params.s && params.s !== est.ultimoS) {
      const s0 = servico(params.s); est.ultimoS = params.s;
      if (s0) { est.filtro = s0.clienteId; est.aba = grupoDe(s0); est.foco = s0.id; est.abertos.add(s0.id); }
    }
    if (!params.s) est.ultimoS = null;
    if (params.aba && params.aba !== est.ultimoAba) { est.ultimoAba = params.aba; est.aba = params.aba; est.filtro = null; const k = params.aba; setTimeout(() => { const x = $(`.cl-g[data-g="${CSS.escape(k)}"]`); if (x) x.scrollIntoView({ block: 'start' }); }, 60); }
    if (!params.aba) est.ultimoAba = null;
    est.sub = partes[0] === 'cadastro' ? 'cadastro' : 'carteira';
    const cab = `<div class="pagehead"><div><h1>Clientes</h1><p>${est.sub === 'cadastro' ? 'Cadastro único usado por todos os sistemas' : 'Visitas, orçamentos e contratos'}</p></div>
      <div class="actions"><div class="seg"><a href="#/clientes" class="${est.sub === 'carteira' ? 'on' : ''}">Carteira</a><a href="#/clientes/cadastro" class="${est.sub === 'cadastro' ? 'on' : ''}">Cadastro</a></div>
      ${est.sub === 'cadastro' ? `<button class="btn primary" data-a="cl-cad-novo">${icone('mais')}Novo cliente</button>` : ''}</div></div>`;
    if (est.sub === 'cadastro') { el.innerHTML = cab + htmlCadastro(); ligarCadastro(el); return; }

    let lista = servicos();
    if (est.filtro && !clientes.get(est.filtro)) est.filtro = null;
    if (est.filtro) lista = lista.filter((s) => s.clienteId === est.filtro);
    lista.sort((a, b) => new Date(a.mudouEm) - new Date(b.mudouEm));
    const g = grupos(lista);
    const todos = grupos(servicos());

    let contratado = 0, aReceber = 0, recebidoMes = 0, vencido = 0;
    const mes = hojeISO().slice(0, 7), hoje = hojeISO();
    todos.c.forEach((s) => {
      parcelasDe(s).forEach((p) => { contratado += p.valor; if (p.pago) { if ((p.dataPago || '').slice(0, 7) === mes) recebidoMes += recebidoDe(p); } else { aReceber += p.valor; if (p.venc && p.venc < hoje) vencido += p.valor; } });
      if (s.contrato && s.contrato.pendente) contratado += Number(s.contrato.valor) || 0;
      // por medição: o que ainda não foi medido também é contratado e a receber
      if (s.contrato && !s.contrato.pendente && s.contrato.forma === 'medicao') { const falta = valorContrato(s) - somaParc(parcelasDe(s)); contratado += falta; aReceber += falta; }
    });

    const proxVenc = (s) => parcelasDe(s).filter((p) => !p.pago && p.venc).map((p) => p.venc).sort()[0] || '9999';
    const ativos = g.c.filter((s) => !quitado(s)).sort((a, b) => (proxVenc(a) < proxVenc(b) ? -1 : 1));
    const quites = g.c.filter(quitado);
    // o que está sendo mexido fica à vista
    [est.contrato && est.contrato.sid, est.aExcluir].forEach((id) => { const s = id && servico(id); if (s) est.aba = grupoDe(s); });
    if (est.aba) { abrirGrupo(est.aba); est.aba = null; }
    const soma = (l) => l.reduce((t, s) => t + proposta(s).valor, 0);
    const semValor = (l) => l.filter((s) => !(proposta(s).valor > 0)).length;
    const nota = {
      v: g.v.filter((s) => s.etapa === 'agendar').length ? `${g.v.filter((s) => s.etapa === 'agendar').length} a marcar` : '',
      a: [semValor(g.a) && `${semValor(g.a)} sem valor`].filter(Boolean).join(''),
      c: vencido > 0.004 && !est.filtro ? `<span class="tarde">${brl(vencido)} vencido</span>` : '',
    };
    const grupo = (k, titulo, itens, linha, total = 0) => {
      if (est.filtro && !itens.length) return '';
      const on = itens.length && grupoAberto(k);
      return `<section class="cl-g g-${k} ${on ? 'on' : ''}" data-g="${k}"><button type="button" class="cl-gt" data-a="cl-grupo" data-k="${k}" aria-expanded="${!!on}" ${itens.length ? '' : 'disabled'}>
          ${icone('dir', 'seta')}<h2>${titulo}</h2><span class="cl-gn">${itens.length}</span><span class="cl-gi">${itens.length ? nota[k] || '' : ''}</span>${total > 0.004 ? `<b class="cl-gv">${brl(total)}</b>` : ''}</button>
        ${on ? `<div class="cl-gc">${itens.map(linha).join('')}</div>` : ''}</section>`;
    };
    const totalAberto = soma(todos.a), nSem = semValor(todos.a), pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    const fc = est.filtro ? clientes.get(est.filtro) : null;
    el.innerHTML = cab + `
      <div class="cl-painel cl-kpi">
        <div><span>Orçamentos em aberto</span><b>${brl(totalAberto)}</b><small>${pl(todos.a.length, 'proposta', 'propostas')}${nSem ? `, ${nSem} sem valor` : ''}</small></div>
        <div><span>Contratado</span><b>${brl(contratado)}</b><small>${[[todos.c.filter((s) => !quitado(s)).length, 'ativo', 'ativos'], [todos.c.filter((s) => quitado(s)).length, 'quitado', 'quitados']].filter((x) => x[0]).map((x) => pl(...x)).join(', ') || 'nenhum contrato'}</small></div>
        <div><span>A receber</span><b>${brl(aReceber)}</b><small>${vencido > 0.004 ? `<span class="tarde">${brl(vencido)} vencido</span>` : 'nada vencido'}</small></div>
        <div><span>Recebido no mês</span><b class="ok">${brl(recebidoMes)}</b><small>${MESES_LONGOS[Number(mes.slice(5)) - 1]}</small></div>
      </div>
      <div class="cl-cmd">
        <div class="cl-campo">${icone('busca')}<input id="cl-busca" placeholder="Buscar cliente ou criar um serviço" autocomplete="off" spellcheck="false" value="${esc(est.busca)}">
          <button class="btn icon" data-a="cl-mic" id="cl-mic" title="Ditar" aria-label="Ditar" hidden>${icone('mic')}</button>
          <button class="btn icon" data-a="cl-ia" id="cl-ia" title="Ditar um novo serviço com IA" aria-label="Ditar com IA" hidden>${icone('ia')}</button></div>
        <div class="cl-achados" id="cl-achados" hidden></div>
      </div>
      ${est.rascunho ? htmlNovo() : ''}
      ${fc ? `<div class="filtro">Mostrando só ${esc(fc.nome)}<button data-a="cl-semfiltro" aria-label="Remover filtro">${icone('fechar')}</button></div>` : ''}
      <div class="cl-lista">
        ${grupo('v', 'Visitas', g.v, card)}
        ${grupo('e', 'Orçamentos a enviar', g.e, card, soma(g.e))}
        ${grupo('a', 'Orçamentos em aberto', g.a, card, soma(g.a))}
        ${grupo('c', 'Contratos ativos', ativos, contratoHtml, ativos.reduce((t, s) => t + valorDoCartao(s), 0))}
        ${quites.length ? grupo('q', 'Contratos quitados', quites, contratoHtml, quites.reduce((t, s) => t + valorContrato(s), 0)) : ''}
        ${g.f.length ? grupo('f', 'Orçamentos recusados', g.f, card) : ''}
      </div>`;
    ligarComando(el);
    if (est.rascunho) ligarNovo(el);
    if (est.contrato) { ligarContrato(el); atualizarPrevia(el); }
    if (est.foco) {
      const c = $(`[data-sv="${CSS.escape(est.foco)}"]`, el); est.foco = null;
      if (c) { c.classList.add('foco'); setTimeout(() => c.scrollIntoView({ block: 'center' }), 60); }
    }
  }

  /* ---------- cartões ---------- */
  /** Linha do serviço: o essencial à vista; o resto abre na setinha. */
  function linhaHtml(s, c, { info = '', valor = '', acoes = '', dentro = '', cls = '' } = {}) {
    const on = est.abertos.has(s.id) || est.obs[s.id];
    return `<article class="cr ${cls} ${on ? 'on' : ''}" data-sv="${esc(s.id)}"><div class="cr-l">
        <button type="button" class="cr-t" data-a="cl-abrir" data-id="${s.id}" aria-expanded="${!!on}">${icone('dir', 'seta')}<span><b>${esc(c.nome)}</b><small>${ehObra(s) ? '<i class="cr-ob">Obra</i>' : ''}${esc(s.tipo)}</small></span></button>
        <div class="cr-i">${info}</div><div class="cr-v">${valor}</div>
        <div class="cr-a">${acoes}<button class="btn icon" data-a="cl-mais" data-id="${s.id}" title="Mudar de etapa ou excluir" aria-label="Mais opções">${icone('pontos')}</button></div></div>
      ${on ? `<div class="cr-d">${naturezaHtml(s)}${dentro}${obsHtml(s)}
        <div class="cr-pe">${s.clienteId ? `<a class="btn sm" href="#/clientes/ficha/${esc(s.clienteId)}">${icone('clientes')}Ficha do cliente</a>` : ''}${Sis.ligacoes ? `<button class="btn sm" data-a="lg-servico" data-id="${s.id}">${icone('vinculo')}Tudo deste serviço</button>` : ''}${est.obs[s.id] ? '' : `<button class="btn sm ghost" data-a="cl-obs" data-id="${s.id}">${icone('editar')}${s.obs ? 'Editar observação' : 'Observação'}</button>`}${c.endereco ? `<button class="btn sm ghost" data-a="cl-mapa" data-id="${s.id}">${icone('mapa')}Mapa</button>` : ''}</div></div>` : ''}</article>`;
  }
  const enderecoHtml = (c) => (c.endereco ? `<p class="cr-end">${esc(c.endereco)}</p>` : '');
  function card(s) {
    const c = clientes.get(s.clienteId) || { nome: '?', endereco: '' };
    if (est.aExcluir === s.id) return confirmaHtml(s, c);
    if (est.contrato && est.contrato.sid === s.id) return formContratoHtml(s, c);
    const d = diasDesde(s.mudouEm), ha = d === 0 ? 'hoje' : `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
    const x = { dentro: enderecoHtml(c) + ligasHtml(s) }, p = proposta(s);
    if (s.etapa === 'agendar') {
      x.info = `Visita a marcar, ${ha}`;
      x.acoes = `<button class="btn sm suave" data-a="cl-abrir" data-id="${s.id}">Marcar visita</button>`;
      x.dentro += `<div class="agendar"><input class="inp" type="date" data-vdata="${s.id}" value="${hojeISO()}" aria-label="Dia da visita"><input class="inp" type="time" data-vhora="${s.id}" value="${esc(s.horaVisita || '09:00')}" aria-label="Hora da visita"><button class="btn sm primary" data-a="cl-marcar" data-id="${s.id}">Marcar</button><button class="btn sm ghost" data-a="cl-etapa" data-e="enviar" data-id="${s.id}" title="Vai direto para os orçamentos a enviar">Sem visita</button></div>`;
    } else if (s.etapa === 'agendada') {
      const passou = s.dataVisita && s.dataVisita < hojeISO();
      x.info = `<span class="${passou ? 'tarde' : ''}">${dataCurta(s.dataVisita)}${s.horaVisita ? ' às ' + s.horaVisita : ''}${passou ? ', já passou' : ''}</span>`;
      x.acoes = `<button class="btn sm suave" data-a="cl-etapa" data-e="enviar" data-id="${s.id}">Visita feita</button>`;
      x.dentro += `<div class="linkrow"><button class="btn sm" data-a="cl-etapa" data-e="agendar" data-id="${s.id}">Remarcar</button><button class="btn sm" data-a="cl-convite" data-id="${s.id}">${icone('compartilhar')}Enviar convite</button></div>`;
    } else if (s.etapa === 'enviar') {
      const tem = !Sis.orcamentos || Sis.orcamentos.doServico(s.id).length;
      x.info = `<span class="${d >= 7 ? 'tarde' : ''}">Esperando ${ha}</span>`; x.valor = p.valor > 0 ? valorHtml(s, p) : '';
      x.acoes = `${tem ? '' : `<button class="btn sm" data-a="cl-orc-novo" data-id="${s.id}">Montar</button>`}<button class="btn sm suave" data-a="cl-etapa" data-e="aberto" data-id="${s.id}">Já enviei</button>`;
    } else if (s.etapa === 'aberto') {
      x.info = `<span class="${d >= 30 ? 'tarde' : d >= 7 ? 'morno' : ''}">Sem resposta ${ha}</span>`; x.valor = valorHtml(s, p);
      x.acoes = `<button class="btn sm ghost" data-a="cl-etapa" data-e="recusado" data-id="${s.id}">Recusado</button><button class="btn sm suave" data-a="cl-aprovar" data-id="${s.id}">Aprovado</button>`;
    } else {
      x.info = `Recusado ${ha}`; x.valor = p.valor > 0 ? brl(p.valor) : ''; x.cls = 'fim';
      x.acoes = `<button class="btn sm" data-a="cl-etapa" data-e="aberto" data-id="${s.id}">Reabrir</button>`;
    }
    return linhaHtml(s, c, x);
  }
  /** Valor na linha: do orçamento do sistema abre o orçamento; o digitado abre a edição. */
  function valorHtml(s, p) {
    if (p.orc) return `<a href="#/orcamentos/${esc(p.orc.id)}" title="Abrir o orçamento ${esc(p.orc.codigo)}">${brl(p.valor)}</a>${p.mensal ? `<small>+ ${brl(p.mensal)} por mês</small>` : ''}`;
    return p.valor > 0 ? `<button type="button" data-a="cl-valor" data-id="${s.id}" title="Mudar o valor">${brl(p.valor)}</button>` : `<button type="button" class="falta" data-a="cl-valor" data-id="${s.id}">Pôr valor</button>`;
  }
  /** Valor da proposta: liga um orçamento que já existe no sistema ou guarda o valor digitado. */
  function pedirValor(id) {
    const s = servico(id); if (!s) return;
    const soltos = (Sis.orcamentos ? Sis.orcamentos.soltosDe(s.clienteId) : []).filter((o) => o.total > 0 && o.status !== 'recusado').slice(0, 5);
    ui.abrirModal({
      titulo: 'Valor do orçamento', sub: esc(`${clientes.nome(s.clienteId)} · ${s.tipo}`),
      corpo: `${soltos.length ? `<p class="small muted" style="margin-top:0">Orçamentos deste cliente que já estão no sistema:</p><div class="lg-ops">${soltos.map((o) => `<button type="button" class="btn cl-usarorc" data-orc="${esc(o.id)}"><span>${esc([o.codigo, o.titulo].filter(Boolean).join(' · '))}</span><b>${brl(o.total)}</b></button>`).join('')}</div><p class="small muted">Ou digite o valor:</p>` : ''}
        <label class="f"><span>Valor enviado (R$)</span><input class="inp money" name="valor" inputmode="decimal" value="${esc(valorTxt(s.valorProposta))}" placeholder="Ex.: 9.800,00" autofocus></label>`,
      aoAbrir: (el, m) => $$('[data-orc]', el).forEach((b) => b.addEventListener('click', () => { m.fechar(); Sis.orcamentos.ligar(b.dataset.orc, id); ui.toast('Orçamento ligado: o valor vem dele.'); Sis.desenhar(true); })),
      botoes: [{ rot: 'Agora não' }, { rot: 'Salvar', classe: 'primary', acao: (m) => {
        const v = r2(valorDe($('[name=valor]', m.el).value)), s2 = servico(id); if (!s2) return;
        if (v > 0) s2.valorProposta = v; else delete s2.valorProposta;
        salvarServico(s2); m.fechar(); Sis.desenhar(true);
      } }],
    });
  }
  A['cl-valor'] = (b) => pedirValor(b.dataset.id);
  A['cl-grupo'] = (b) => { const k = b.dataset.k; abrirGrupo(k, !grupoAberto(k)); Sis.desenhar(true); };
  A['cl-abrir'] = (b) => { const id = b.dataset.id; if (est.abertos.has(id)) { est.abertos.delete(id); est.obs[id] = false; } else est.abertos.add(id); Sis.desenhar(true); };
  /** O que já existe deste serviço nos outros módulos, em etiquetas que abrem direto. */
  function ligasHtml(s) {
    if (!Sis.ligacoes) return '';
    const l = Sis.ligacoes.etiquetas(s.id);
    return l.length ? `<div class="cl-ligas">${l.map((x) => `<a class="cl-liga ${x.cls || ''}" href="${esc(x.rota)}" title="${esc(x.dica || x.txt)}">${icone(x.ic)}${esc(x.txt)}</a>`).join('')}</div>` : '';
  }
  A['cl-mais'] = (b) => {
    const s = servico(b.dataset.id); if (!s) return;
    const ir = (e) => ({ dataset: { id: s.id, e } });
    const item = (rot, ic, acao, on) => ({ rot, ic: on ? 'check' : ic, on, acao });
    const recebeu = parcelasDe(s).some((p) => p.pago);
    /** Tirar dos contratos um serviço com parcelas recebidas pede confirmação, para qualquer etapa. */
    const mover = async (e, nome, aba) => {
      if (s.etapa === 'aprovado' && recebeu && !(await ui.confirmar({ titulo: 'Tirar dos contratos?', msg: `Este serviço já tem parcelas recebidas. Ele vai para "${nome}" e sai das somas de contratos; as parcelas ficam guardadas.`, ok: `Mudar para ${nome.toLowerCase()}`, perigo: true }))) return;
      A['cl-etapa'](ir(e));
      if (aba) { est.aba = aba; Sis.desenhar(true); }
    };
    Sis.menu(b, [
      item('Visita a marcar', 'agenda', () => mover('agendar', 'Visita a marcar'), s.etapa === 'agendar' || s.etapa === 'agendada'),
      item('Orçamento a enviar', 'orcamento', () => mover('enviar', 'Orçamento a enviar'), s.etapa === 'enviar'),
      item('Em aberto, aguardando resposta', 'enviar', () => mover('aberto', 'Em aberto', 'a'), s.etapa === 'aberto'),
      item('Contratado', 'contrato', () => (s.etapa === 'aprovado' ? null : registrarContrato(s.id)), s.etapa === 'aprovado'),
      item('Recusado', 'fechar', () => mover('recusado', 'Recusado'), s.etapa === 'recusado'),
      '-',
      { rot: 'Excluir serviço', ic: 'lixo', perigo: true, acao: () => A['cl-excluir'](ir()) },
    ]);
  };
  function obsHtml(s) {
    if (est.obs[s.id]) return `<div><textarea class="inp" data-obs="${s.id}" rows="3" placeholder="Anotações da visita, contato, detalhes">${esc(s.obs || '')}</textarea><div class="actions" style="margin-top:6px"><button class="btn sm primary" data-a="cl-obs-salvar" data-id="${s.id}">Salvar observação</button><button class="btn sm" data-a="cl-obs" data-id="${s.id}">Cancelar</button></div></div>`;
    return s.obs ? `<div class="obs">${esc(s.obs)}</div>` : '';
  }
  function confirmaHtml(s, c) {
    return `<article class="cc cl-form"><h4>${esc(c.nome)}</h4><div class="srv">${esc(s.tipo)}</div>
      <div class="meta"><span class="tarde">Excluir este serviço da carteira?</span></div>
      <div class="acs"><button class="btn sm primary perigo" data-a="cl-excluir-ok" data-id="${s.id}">Excluir</button><button class="btn sm" data-a="cl-excluir-nao">Manter</button></div></article>`;
  }
  function contratoHtml(s) {
    const c = clientes.get(s.clienteId) || { nome: '?' };
    if (est.aExcluir === s.id) return confirmaHtml(s, c);
    if (est.contrato && est.contrato.sid === s.id) return formContratoHtml(s, c);
    const ct = s.contrato;
    if (!ct || ct.pendente) {
      return linhaHtml(s, c, { info: '<span class="tarde">Falta a forma de pagamento</span>', valor: ct && Number(ct.valor) > 0 ? brl(ct.valor) : '', dentro: enderecoHtml(c) + ligasHtml(s), acoes: `<button class="btn sm suave" data-a="cl-contrato" data-id="${s.id}">Preencher</button>` });
    }
    const total = valorContrato(s);
    const rec = somaParc(ct.parcelas, (p) => p.pago);
    const med = ct.forma === 'medicao', saldo = med ? total - somaParc(ct.parcelas) : 0;
    const hoje = hojeISO();
    const linhas = ct.parcelas.map((p, i) => {
      const atras = !p.pago && p.venc && p.venc < hoje;
      const q = p.pago ? 'Recebido em ' + dataBR(p.dataPago) + (p.valorPago ? `, ${brl(p.valorPago)}` : '') : p.venc ? 'Vence ' + dataBR(p.venc) + (atras ? ', vencida' : '') : med ? 'A receber' : 'Sem data de vencimento';
      return `<li class="parc ${p.pago ? 'pago' : ''} ${atras ? 'venc' : ''}"><button class="ck ${p.pago ? 'on' : ''}" data-a="cl-parcela" data-id="${s.id}" data-i="${i}" aria-label="${p.pago ? `Desfazer o recebimento de ${esc(p.desc)}` : `Registrar o recebimento de ${esc(p.desc)}`}">${icone('check')}</button>
        <button type="button" class="pd" data-a="cl-parc-editar" data-id="${s.id}" data-i="${i}" title="Editar a parcela">${esc(p.desc)}<span class="pq">${q}</span>${Sis.cobranca ? `<span class="cb-pchips">${Sis.cobranca.chipsParcela(p)}</span>` : ''}</button><span class="pv">${brl(p.valor)}</span></li>`;
    }).join('');
    const FORMA = { parcelado: 'parcelado', entrada: 'entrada + parcelas', entrega: 'por entrega', medicao: 'por medição' };
    const recebido = ct.parcelas.reduce((t, p) => t + recebidoDe(p), 0), pc = total ? Math.min(100, (rec / total) * 100) : 0;
    const abertas = ct.parcelas.map((p, i) => ({ p, i })).filter((o) => !o.p.pago).sort((a, b) => ((a.p.venc || '9999') < (b.p.venc || '9999') ? -1 : 1));
    const prox = abertas[0], tarde = prox && prox.p.venc && prox.p.venc < hoje;
    const situ = !prox ? (saldo > 0.005 ? `${brl(saldo)} a medir` : `Recebido ${brl(recebido)}`) : `<span class="${tarde ? 'tarde' : ''}">${brl(prox.p.valor)} ${prox.p.venc ? `${tarde ? 'venceu' : 'vence'} ${dataBR(prox.p.venc)}` : 'sem data'}</span>`;
    return linhaHtml(s, c, {
      info: `<div class="cr-pr"><div class="prog" title="Recebido ${brl(recebido)} de ${brl(total)}"><i style="width:${pc}%"></i></div><small>${Math.round(pc)}%</small></div>${situ}`,
      valor: brl(total),
      acoes: prox ? `<button class="btn sm" data-a="cl-parcela" data-id="${s.id}" data-i="${prox.i}" title="Registrar o recebimento de ${esc(prox.p.desc)}">Receber</button>` : '',
      dentro: `<p class="cr-end">${FORMA[ct.forma] ? FORMA[ct.forma].charAt(0).toUpperCase() + FORMA[ct.forma].slice(1) : 'Por entrega'}. Recebido ${brl(recebido)} de ${brl(total)}.${c.endereco ? ` ${esc(c.endereco)}` : ''}</p>${ligasHtml(s)}
        ${linhas ? `<ul class="parcs">${linhas}</ul>` : '<p class="cl-vazio">Nenhuma medição lançada ainda.</p>'}
        ${med && saldo > 0.005 ? `<p class="parc-saldo">Saldo a medir: <b>${brl(saldo)}</b></p>` : ''}
        <div class="linkrow"><button type="button" class="btn sm" data-a="cl-parc-nova" data-id="${s.id}">${icone('mais')}${med ? 'Lançar medição' : 'Adicionar parcela'}</button><button class="btn sm" data-a="cl-contrato" data-id="${s.id}" title="Valor e parcelas">Refazer pagamento</button>${Sis.contratos ? `<button class="btn sm" data-a="ct-do-servico" data-id="${s.id}">${icone('contrato')}${Sis.contratos.doServico(s.id) ? 'Contrato' : 'Gerar contrato'}</button>` : ''}<button class="btn sm ghost" data-a="cl-renovar" data-id="${s.id}" title="Criar este serviço de novo para o próximo ciclo">${icone('repetir')}Renovar</button></div>`,
    });
  }

  /* ---------- contrato ---------- */
  function abrirContrato(s, orcId = '') {
    const ct = s.contrato || {}, ps = ct.parcelas || [];
    // orçamentos deste serviço (e os soltos do mesmo cliente): o valor vem deles
    const O = Sis.orcamentos, ligados = O ? O.doServico(s.id) : [], ops = ligados.concat(O && !ligados.length ? O.soltosDe(s.clienteId).filter((o) => o.status !== 'recusado') : []);
    const escolhido = ops.find((o) => o.id === (orcId || ct.orcamentoId)) || (ligados.length ? ligados.find((o) => o.status === 'aprovado') || ligados.find((o) => o.status === 'enviado') || ligados[0] : null);
    // o valor vem do contrato, e não do que ficou digitado antes: a soma das parcelas é o valor de hoje
    const val = (ct.pendente || !ps.length ? Number(ct.valor) || 0 : r2(valorContrato(s))) || (escolhido ? 0 : Number(s.valorProposta) || 0);
    est.contrato = { sid: s.id, orcs: ops, orcId: escolhido ? escolhido.id : '', valor: !val && escolhido ? String(escolhido.total).replace('.', ',') : val ? String(val).replace('.', ',') : '', forma: ct.pendente ? '' : ct.forma || '', n: '2', primeira: hojeISO(), marcos: [{ desc: '', pct: '' }], entrada: '', entradaData: hojeISO(), manter: true };
    // refazendo: volta com o que estava (com parcelas recebidas, a divisão é só do saldo)
    const abertas = ps.filter((p) => !p.pago), base = abertas.length && abertas.length < ps.length ? abertas : ps;
    if (ct.forma === 'entrada' && base === ps && ps.length > 1) Object.assign(est.contrato, { entrada: String(ps[0].valor).replace('.', ','), entradaData: ps[0].venc || '', n: String(ps.length - 1), primeira: ps[1].venc || hojeISO() });
    else if (ct.forma === 'entrada' && base !== ps) Object.assign(est.contrato, { forma: 'parcelado', n: String(base.length), primeira: base[0].venc || hojeISO() });
    else if (ct.forma === 'parcelado' && base.length) Object.assign(est.contrato, { n: String(base.length), primeira: base[0].venc || hojeISO() });
    else if (ct.forma === 'entrega' && base.length) {
      const tot = somaParc(base) || 1;
      est.contrato.marcos = base.map((p) => { const m = String(p.desc || '').match(/^(.*?)\s*\(\s*([\d.,]+)\s*%\s*\)\s*$/); return { desc: m ? m[1] : p.desc || '', pct: m && base === ps ? m[2] : String(r2((p.valor / tot) * 100)).replace('.', ',') }; });
    }
    Sis.desenhar(true);
    setTimeout(() => { const e = $('#cf-valor'); if (e) e.focus(); }, 30);
  }
  /** Parcelas já recebidas que continuam quando o pagamento é refeito. */
  function recebidasDe(s, f) {
    const ct = s && s.contrato;
    if (!ct || ct.pendente || (ct.forma === 'medicao' && f.forma === 'medicao')) return [];
    return parcelasDe(s).filter((p) => p.pago);
  }
  /** Parcelas do formulário: com "manter as recebidas", elas ficam como estão e só o saldo é dividido. */
  function planoDe(f) {
    const s = servico(f.sid), pagas = f.manter ? recebidasDe(s, f) : [];
    if (!pagas.length) return montarParcelas(f);
    const total = valorDe(f.valor), resto = r2(total - somaParc(pagas));
    if (!total) return { erro: 'Informe o valor do contrato.' };
    if (!(resto > 0)) return { erro: `O que já foi recebido (${brl(somaParc(pagas))}) cobre o valor do contrato: não sobra saldo para dividir.` };
    const r = montarParcelas(Object.assign({}, f, { valor: String(resto).replace('.', ',') }));
    if (r.erro) return r;
    // a numeração segue a das que já entraram
    // por entrega: os marcos dividem o saldo, mas o texto diz quanto cada um é do contrato inteiro
    if (f.forma === 'entrega') r.parcelas.forEach((p) => { p.desc = `${p.desc.replace(/\s*\([\d.,]+%\)$/, '')} (${String(r2((p.valor / total) * 100)).replace('.', ',')}%)`; });
    const k = pagas.length, n = r.parcelas.length, num = /^Parcela \d+ de \d+$/;
    const ant = pagas.map((p, i) => (num.test(p.desc) ? Object.assign({}, p, { desc: `Parcela ${i + 1} de ${k + n}` }) : Object.assign({}, p)));
    return { parcelas: ant.concat(r.parcelas.map((p, i) => (num.test(p.desc) ? Object.assign(p, { desc: `Parcela ${k + i + 1} de ${k + n}` }) : p))), mantidas: k, falta: r.falta };
  }
  /** Parcela refeita que é a mesma cobrança (mesmo valor e vencimento, ou mesmo valor e nome) leva o boleto e a nota da antiga.
      Devolve as antigas que tinham boleto ou nota e ficaram sem par. */
  function casarParcelas(antigas, novas) {
    const livres = antigas.filter((p) => p.id || p.boletoId || p.nfseId);
    const igual = (a, b) => Math.abs((Number(a.valor) || 0) - (Number(b.valor) || 0)) < 0.005;
    const pegar = (n, cond) => {
      const i = livres.findIndex(cond); if (i < 0) return false;
      const a = livres.splice(i, 1)[0];
      ['id', 'boletoId', 'nfseId'].forEach((k) => { if (a[k]) n[k] = a[k]; });
      return true;
    };
    const feitas = new Set(novas.filter((n) => pegar(n, (a) => igual(a, n) && (a.venc || '') === (n.venc || ''))));
    novas.forEach((n) => { if (!feitas.has(n)) pegar(n, (a) => igual(a, n) && a.desc === n.desc); });
    return livres.filter((p) => p.boletoId || p.nfseId);
  }
  function formContratoHtml(s, c) {
    const f = est.contrato;
    const pagas = recebidasDe(s, f), sugere = ((f.orcs || []).find((o) => o.id === f.orcId) || {}).pagamentos || [];
    let corpo = '';
    if (f.forma === 'entrada') {
      corpo = `<div class="grid2"><label class="f"><span>Entrada (R$ ou %)</span><input class="inp" id="cf-ent" inputmode="decimal" value="${esc(f.entrada || '')}" placeholder="Ex.: 3.000,00 ou 30%"></label>
        <label class="f"><span>Data da entrada</span><input class="inp" type="date" id="cf-entdata" value="${esc(f.entradaData || '')}"></label>
        <label class="f"><span>Saldo em quantas parcelas</span><input class="inp" id="cf-n" inputmode="numeric" value="${esc(f.n)}"></label>
        <label class="f"><span>Primeira parcela do saldo</span><input class="inp" type="date" id="cf-data" value="${esc(f.primeira)}"></label></div>`;
    } else if (f.forma === 'parcelado') {
      corpo = `<div class="grid2"><label class="f"><span>Quantas parcelas</span><input class="inp" id="cf-n" inputmode="numeric" value="${esc(f.n)}"></label>
        <label class="f"><span>Primeiro pagamento</span><input class="inp" type="date" id="cf-data" value="${esc(f.primeira)}"></label></div>`;
    } else if (f.forma === 'entrega') {
      corpo = `<div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">${pagas.length && f.manter ? `Marcos de entrega: divisão do saldo de ${brl(Math.max(0, valorDe(f.valor) - somaParc(pagas)))}` : 'Marcos de entrega'}</span><div class="marcos" id="cf-marcos">${f.marcos.map((m, i) => `<div class="mrc"><input class="inp md" data-i="${i}" value="${esc(m.desc)}" placeholder="Assinatura do contrato"><input class="inp mp" data-i="${i}" value="${esc(m.pct)}" inputmode="decimal" placeholder="%"><button type="button" class="btn icon" data-a="cl-cf-tiramarco" data-i="${i}" aria-label="Remover marco">${icone('fechar')}</button></div>`).join('')}</div>
        <button type="button" class="btn sm" data-a="cl-cf-maismarco">${icone('mais')}Adicionar marco</button></div>`;
    }
    return `<article class="cc cl-form"><h4>${esc(c.nome)}</h4><div class="srv">${esc(s.tipo)}</div>
      <div class="meta"><span>${s.contrato && !s.contrato.pendente ? 'Refazer o pagamento do contrato.' : 'Orçamento aprovado. Registre o contrato.'}</span></div>
 ${(f.orcs || []).length ? `<label class="f"><span>Orçamento aprovado</span><select class="inp" id="cf-orc"><option value="">Nenhum destes</option>${f.orcs.map((o) => `<option value="${esc(o.id)}" ${o.id === f.orcId ? 'selected' : ''}>${esc([o.codigo, brl(o.total)].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>` : ''}
      <label class="f"><span>Valor do contrato</span><input class="inp" id="cf-valor" inputmode="decimal" value="${esc(f.valor)}" placeholder="0,00"></label>
      <div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">Forma de pagamento</span><div class="tipos"><button type="button" class="tipo ${f.forma === 'parcelado' ? 'on' : ''}" data-a="cl-cf-forma" data-f="parcelado">Parcelado</button><button type="button" class="tipo ${f.forma === 'entrada' ? 'on' : ''}" data-a="cl-cf-forma" data-f="entrada">Entrada + parcelas</button><button type="button" class="tipo ${f.forma === 'entrega' ? 'on' : ''}" data-a="cl-cf-forma" data-f="entrega">Por entrega</button><button type="button" class="tipo ${f.forma === 'medicao' ? 'on' : ''}" data-a="cl-cf-forma" data-f="medicao">Por medição</button></div></div>
      ${sugere.length ? `<div class="cl-sug"><span>Na proposta</span>${sugere.map((x) => `<p><b>${esc(x.titulo || '')}</b>${x.texto ? ` ${esc(x.texto)}` : ''}${x.valor ? ` <button type="button" class="btn sm" data-a="cl-cf-usar" data-v="${esc(x.valor)}">Usar ${brl(x.valor)}</button>` : ''}</p>`).join('')}</div>` : ''}
      ${corpo}
      ${pagas.length ? `<label class="chk"><input type="checkbox" id="cf-manter" ${f.manter ? 'checked' : ''}><span>Manter ${pagas.length === 1 ? 'a parcela já recebida' : `as ${pagas.length} parcelas já recebidas`} (${brl(somaParc(pagas))}) e dividir só o saldo</span></label>` : ''}
      <p class="previa" id="cf-previa"></p>
      <div class="acs"><button class="btn sm primary" data-a="cl-cf-salvar">Salvar contrato</button><button class="btn sm" data-a="cl-cf-depois">Preencher depois</button><button class="btn sm ghost" data-a="cl-cf-cancelar">Cancelar</button></div></article>`;
  }
  function capturar() {
    const f = est.contrato; if (!f) return;
    if ($('#cf-valor')) f.valor = $('#cf-valor').value;
    if ($('#cf-n')) f.n = $('#cf-n').value;
    if ($('#cf-data')) f.primeira = $('#cf-data').value;
    if ($('#cf-ent')) f.entrada = $('#cf-ent').value;
    if ($('#cf-entdata')) f.entradaData = $('#cf-entdata').value;
    if ($('#cf-manter')) f.manter = $('#cf-manter').checked;
    $$('#cf-marcos .md').forEach((e) => { f.marcos[e.dataset.i].desc = e.value; });
    $$('#cf-marcos .mp').forEach((e) => { f.marcos[e.dataset.i].pct = e.value; });
  }
  function atualizarPrevia() {
    const el = $('#cf-previa'); if (!el || !est.contrato) return;
    capturar();
    const r = planoDe(est.contrato);
    el.classList.remove('erro');
    if (r.erro) { el.textContent = est.contrato.forma ? r.erro : ''; el.classList.toggle('erro', !!est.contrato.forma); return; }
    if (est.contrato.forma === 'medicao') {
      const s0 = servico(est.contrato.sid), n = s0 && s0.contrato && s0.contrato.forma === 'medicao' ? parcelasDe(s0).length : 0;
      el.textContent = `Cada medição entra como uma parcela, com o valor e a data em que foi paga (botão "Lançar medição" no contrato).${n ? ` As ${n} ${n === 1 ? 'medição já lançada continua' : 'medições já lançadas continuam'}.` : ''}`;
      return;
    }
    let txt = r.parcelas.map((p) => `${p.desc}: ${brl(p.valor)}${p.pago ? `, recebida em ${dataBR(p.dataPago)}` : p.venc ? ' em ' + dataBR(p.venc) : ''}`).join('\n');
    if (est.contrato.forma === 'entrega') {
      const soma = Math.round(est.contrato.marcos.reduce((a, m) => a + pctDe(m.pct), 0) * 100) / 100;
      const falta = Math.round((100 - soma) * 100) / 100;
      txt += `\nSoma dos marcos: ${String(soma).replace('.', ',')}%${r.mantidas ? ' do saldo' : ''}`;
      if (r.falta) { txt += falta > 0 ? `, faltam ${String(falta).replace('.', ',')}%` : `, passou ${String(-falta).replace('.', ',')}%`; el.classList.add('erro'); }
    }
    el.textContent = txt;
  }
  function ligarContrato(el) {
    $$('.cc input', el).forEach((i) => i.addEventListener('input', atualizarPrevia));
    const so = $('#cf-orc', el);
    if (so) so.addEventListener('change', () => {
      capturar(); est.contrato.orcId = so.value;
      const o = est.contrato.orcs.find((x) => x.id === so.value);
      if (o && o.total > 0) est.contrato.valor = String(o.total).replace('.', ',');
      Sis.desenhar(true);
    });
  }

  /* ---------- barra de comando e novo serviço ---------- */
  function ligarComando(el) {
    const inp = $('#cl-busca', el), box = $('#cl-achados', el);
    function achar() {
      est.busca = inp.value;
      const t = norm(inp.value);
      if (!t) { box.hidden = true; box.innerHTML = ''; return; }
      const iguais = clientes.buscar(t, 6);
      const exato = clientes.lista().some((c) => norm(c.nome) === t);
      let h = iguais.map((c) => `<div class="cl-achado"><div style="min-width:0"><b>${ui.realce(c.nome, t)}</b><small>${esc(c.endereco || 'sem endereço')}, ${servicos().filter((s) => s.clienteId === c.id).length} serviço(s)</small></div>
        <div class="actions" style="flex-wrap:nowrap"><a class="btn sm" href="#/clientes/ficha/${c.id}">Ficha</a><button class="btn sm primary" data-a="cl-novo" data-id="${c.id}">Novo serviço</button></div></div>`).join('');
      if (!exato) h += `<div class="cl-achado"><span class="muted">Não está no cadastro</span><button class="btn sm primary" data-a="cl-novo" data-nome="1">Cadastrar “${esc(inp.value.trim())}”</button></div>`;
      box.innerHTML = h; box.hidden = false;
    }
    inp.addEventListener('input', achar);
    inp.addEventListener('focus', achar);
    inp.addEventListener('blur', () => setTimeout(() => { box.hidden = true; }, 200));
    box.addEventListener('mousedown', (e) => e.preventDefault());
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (Rec) { $('#cl-mic', el).hidden = false; $('#cl-ia', el).hidden = false; }
  }
  function htmlNovo() {
    const r = est.rascunho;
    const novo = !r.clienteId;
    return `<div class="novo-srv"><h3>${novo ? 'Novo cliente e serviço' : 'Novo serviço'}</h3>
      ${novo ? `<div class="grid2"><label class="f req"><span>Cliente</span><input class="inp" id="nv-nome" value="${esc(r.nome)}"></label><label class="f"><span>Endereço</span><input class="inp" id="nv-end" value="${esc(r.endereco || '')}" placeholder="Rua, número, bairro, cidade"></label></div>`
        : `<div><b>${esc(clientes.nome(r.clienteId))}</b><div class="small muted">${esc(clientes.endereco(r.clienteId) || 'Sem endereço no cadastro')}</div></div>`}
      <div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">Serviço</span><div class="tipos">${TIPOS.map((t) => `<button type="button" class="tipo ${r.tipo === t ? 'on' : ''}" data-a="cl-tipo" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <input class="inp" id="nv-tipo" value="${esc(r.tipo)}" placeholder="Ou escreva outro serviço"></div>
      <div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">É serviço ou obra?</span><div class="tipos">${[['servico', 'Serviço'], ['obra', 'Obra']].map(([k, n]) => `<button type="button" class="tipo ${r.natureza === k ? 'on' : ''}" data-a="cl-nv-nat" data-n="${k}">${n}</button>`).join('')}</div><small class="muted">Obra tem custos, receitas e diário.</small></div>
      <div class="f"><span class="small" style="font-weight:500;color:var(--ink-2)">Começa em</span><div class="tipos">${[['agendar', 'Visita a marcar'], ['agendada', 'Visita já marcada'], ['enviar', 'Orçamento a enviar'], ['aprovado', 'Já aprovado']].map(([k, n]) => `<button type="button" class="tipo ${(r.etapa || 'agendar') === k ? 'on' : ''}" data-a="cl-nv-etapa" data-e="${k}">${n}</button>`).join('')}</div>
        <div class="nv-quando" ${r.etapa === 'agendada' ? '' : 'hidden'}><input class="inp" type="date" id="nv-data" value="${esc(r.data || hojeISO())}" aria-label="Dia da visita"><input class="inp" type="time" id="nv-hora" value="${esc(r.hora || '09:00')}" aria-label="Hora da visita"></div></div>
      <div class="actions"><button class="btn primary" data-a="cl-novo-salvar">Adicionar à carteira</button><button class="btn" data-a="cl-novo-cancelar">Cancelar</button></div></div>`;
  }
  function ligarNovo(el) {
    const inpT = $('#nv-tipo', el);
    inpT.addEventListener('input', () => { est.rascunho.tipo = inpT.value; $$('.tipo[data-t]', el).forEach((b) => b.classList.toggle('on', b.dataset.t === inpT.value)); });
    const n = $('#nv-nome', el); if (n) n.addEventListener('input', () => { est.rascunho.nome = n.value; });
    const e = $('#nv-end', el); if (e) e.addEventListener('input', () => { est.rascunho.endereco = e.value; });
  }
  function criarServico(clienteId, tipo, extra = {}) {
    const agora = new Date().toISOString(), id = idCurto();
    store.salvar(T, id, 'servico', Object.assign({ clienteId, tipo, etapa: 'agendar', dataVisita: '', horaVisita: '', obs: '', criadoEm: agora, mudouEm: agora }, extra));
    return id;
  }
  /** Abre o formulário de serviço novo de qualquer tela, com o cliente já escolhido. */
  function novoServico(clienteId = '', tipo = '', nome = '') {
    est.rascunho = { clienteId, nome, endereco: '', tipo, etapa: kvLocal.get('nv-etapa', 'agendar') };
    est.busca = ''; est.filtro = null;
    if (Sis.rota().mod === 'clientes' && location.hash === '#/clientes') Sis.desenhar(true); else location.hash = '#/clientes';
    setTimeout(() => { const e = $('#nv-tipo'); if (e) { e.closest('.novo-srv').scrollIntoView({ block: 'center' }); e.focus(); } }, 80);
  }

  /* ---------- ditado ---------- */
  function ditar(botao, aoTexto) {
    const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Rec) return;
    const rec = new Rec(); rec.lang = 'pt-BR'; rec.interimResults = false;
    rec.onstart = () => botao.classList.add('on');
    rec.onend = () => botao.classList.remove('on');
    rec.onerror = () => { botao.classList.remove('on'); ui.toast('Não consegui ouvir. Tente de novo ou use o microfone do teclado.'); };
    rec.onresult = (ev) => { const t = ev.results[0][0].transcript || ''; if (t) aoTexto(t); };
    try { rec.start(); } catch { ui.toast('O ditado não está disponível neste navegador.'); }
  }
  async function perguntarIA(fala, chave) {
    const agora = new Date();
    const dias = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    const p2 = (n) => String(n).padStart(2, '0');
    const rotulo = `${dias[agora.getDay()]}, ${p2(agora.getDate())}/${p2(agora.getMonth() + 1)}/${agora.getFullYear()} ${p2(agora.getHours())}:${p2(agora.getMinutes())}`;
    const prompt = 'Você organiza a carteira de clientes de uma empresa de engenharia predial que atende condomínios.\n'
      + `Agora é ${rotulo}.\n`
      + 'O usuário ditou por voz um novo serviço. Extraia os dados e responda APENAS com JSON válido, sem markdown:\n'
      + '{"nome": "nome do condomínio", "endereco": "rua ou bairro" ou null, "tipo": "tipo do serviço", "dataVisita": "AAAA-MM-DD" ou null, "horaVisita": "HH:MM" ou null}\n'
      + `Regras:\n- "tipo": se for próximo de um destes, use exatamente o texto da lista: ${TIPOS.join('; ')}. Senão, use o que foi ditado, curto e com inicial maiúscula.\n`
      + '- "nome": só o nome do condomínio ou cliente.\n- "dataVisita": resolva datas relativas a partir de agora. Sem menção de visita ou data: null.\n- Sem endereço ou horário ditado: null.\n'
      + 'Clientes já cadastrados (use exatamente o nome se o ditado se referir a um deles): ' + clientes.lista().map((c) => c.nome).join('; ') + '\n'
      + 'Ditado: ' + fala;
    let ultimoErro;
    for (const modelo of ['claude-haiku-5-5', 'claude-haiku-4-5-20251001']) {
      const resp = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': chave, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
        body: JSON.stringify({ model: modelo, max_tokens: 300, messages: [{ role: 'user', content: prompt }] }),
      });
      if (resp.status === 404) { ultimoErro = new Error('modelo indisponível'); continue; }
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      const texto = (data.content || []).map((b) => b.text || '').join('').replace(/```json|```/g, '').trim();
      const i = texto.indexOf('{'), f = texto.lastIndexOf('}');
      if (i < 0 || f < 0) throw new Error('sem JSON');
      return JSON.parse(texto.slice(i, f + 1));
    }
    throw ultimoErro;
  }
  function aplicarIA(r, fala) {
    const nome = (r.nome || '').trim();
    if (!nome) { colocarNaBusca(fala); return; }
    let cli = clientes.porNome(nome) || clientes.lista().find((c) => norm(c.nome).includes(norm(nome)) || norm(nome).includes(norm(c.nome)));
    let cid = cli ? cli.id : clientes.criar(nome, r.endereco || '');
    if (cli && r.endereco && !cli.endereco) clientes.alterar(cli.id, { endereco: r.endereco.trim() });
    const temData = r.dataVisita && /^\d{4}-\d{2}-\d{2}$/.test(r.dataVisita);
    criarServico(cid, (r.tipo || 'Serviço').trim(), temData ? { etapa: 'agendada', dataVisita: r.dataVisita, horaVisita: /^\d{2}:\d{2}$/.test(r.horaVisita || '') ? r.horaVisita : '09:00' } : {});
    est.aba = 'v'; est.filtro = null;
    ui.toast(`Criado por voz: ${clientes.nome(cid)}, ${r.tipo || 'Serviço'}${temData ? ', visita ' + dataBR(r.dataVisita) : ''}`);
    Sis.desenhar(true);
  }
  function colocarNaBusca(fala) { est.busca = fala; Sis.desenhar(true); const i = $('#cl-busca'); if (i) { i.focus(); i.dispatchEvent(new Event('input')); } }

  /* ---------- cadastro ---------- */
  function htmlCadastro() {
    const t = norm(est.buscaCad || '');
    const lista = clientes.lista().filter((c) => !t || norm(c.nome).includes(t) || norm(c.endereco).includes(t) || String(c.numero || '') === t);
    const uso = (id) => clientes.usos(id).map((u) => `${u.n} ${u.n === 1 ? u.rot : u.plural}`).join(', ') || 'Sem uso';
    return `<div class="cl-campo" style="margin-bottom:12px">${icone('busca')}<input id="cad-busca" placeholder="Buscar por nome, endereço ou nº da pasta" value="${esc(est.buscaCad || '')}" autocomplete="off"></div>
      <p class="small muted" style="margin:0 0 10px">${lista.length} ${lista.length === 1 ? 'cliente' : 'clientes'}. Ao corrigir um nome ou endereço aqui, a mudança vale para a agenda, a carteira e as obras.</p>
      ${lista.length ? `<div class="cad-lista">${lista.map((c) => `<div class="cad-it">${c.numero ? `<span class="cad-num" title="Nº da pasta">${esc(c.numero)}</span>` : ''}<a class="tx" href="#/clientes/ficha/${c.id}" title="Abrir a ficha"><b>${ui.realce(c.nome, t)}</b><small>${c.endereco ? ui.realce(c.endereco, t) : 'Sem endereço'}</small></a>
        <span class="uso">${uso(c.id)}</span><button class="btn icon" data-a="cl-cad-editar" data-id="${c.id}" aria-label="Editar">${icone('editar')}</button><button class="btn icon" data-a="cl-cad-excluir" data-id="${c.id}" aria-label="Excluir">${icone('lixo')}</button></div>`).join('')}</div>`
        : '<div class="card"><div class="empty"><b>Nenhum cliente encontrado</b>Use Novo cliente para cadastrar.</div></div>'}`;
  }
  function ligarCadastro(el) {
    const i = $('#cad-busca', el);
    i.addEventListener('input', () => { est.buscaCad = i.value; const pos = i.selectionStart; Sis.desenhar(true); const n = $('#cad-busca'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } });
  }

  /* ---------- ações ---------- */
  A['cl-ver'] = (b) => { est.filtro = b.dataset.id; est.busca = ''; Sis.desenhar(true); };
  A['cl-semfiltro'] = () => { est.filtro = null; if (location.hash.includes('?c=')) location.hash = '#/clientes'; else Sis.desenhar(true); };
  A['cl-novo'] = (b) => {
    const nome = b.dataset.nome ? $('#cl-busca').value.trim() : '';
    est.rascunho = { clienteId: b.dataset.id || '', nome, endereco: '', tipo: '', etapa: kvLocal.get('nv-etapa', 'agendar') };
    est.busca = '';
    Sis.desenhar(true);
    setTimeout(() => { const e = $('#nv-tipo'); if (e) e.focus(); }, 30);
  };
  const marcarNat = (n) => { est.rascunho.natureza = n; $$('[data-a="cl-nv-nat"]').forEach((x) => x.classList.toggle('on', x.dataset.n === n)); };
  A['cl-nv-nat'] = (b) => marcarNat(b.dataset.n);
  A['cl-natureza'] = (b) => { const s = servico(b.dataset.id); if (!s) return; s.natureza = b.dataset.n; salvarServico(s); Sis.desenhar(true); };
  A['cl-tipo'] = (b) => { marcarNat(OBRAS_PADRAO.has(b.dataset.t) ? 'obra' : 'servico'); est.rascunho.tipo = b.dataset.t; $('#nv-tipo').value = b.dataset.t; $$('.tipo[data-t]').forEach((x) => x.classList.toggle('on', x === b)); };
  A['cl-novo-cancelar'] = () => { est.rascunho = null; Sis.desenhar(true); };
  A['cl-novo-salvar'] = () => {
    const r = est.rascunho;
    const tipo = $('#nv-tipo').value.trim();
    if (!tipo) { $('#nv-tipo').focus(); ui.toast('Informe o serviço.'); return; }
    if (!r.natureza) { ui.toast('Escolha se é serviço ou obra.'); $('[data-a="cl-nv-nat"]').focus(); return; }
    let cid = r.clienteId;
    if (!cid) {
      const nome = $('#nv-nome').value.trim();
      if (!nome) { $('#nv-nome').focus(); return; }
      const existe = clientes.porNome(nome);
      cid = existe ? existe.id : clientes.criar(nome, $('#nv-end').value);
    }
    const e = r.etapa || 'agendar';
    if (e !== 'aprovado') kvLocal.set('nv-etapa', e === 'agendada' ? 'agendar' : e); // da próxima vez, começa igual
    const id = criarServico(cid, tipo, Object.assign({ natureza: r.natureza }, e === 'agendada' ? { etapa: 'agendada', dataVisita: $('#nv-data').value || hojeISO(), horaVisita: $('#nv-hora').value || '09:00' } : e === 'agendar' ? {} : { etapa: e === 'aprovado' ? 'aberto' : e }));
    est.rascunho = null; est.aba = { agendar: 'v', agendada: 'v', enviar: 'e', aprovado: 'a' }[e];
    if (e === 'aprovado') { registrarContrato(id); return; }
    ui.toast(e === 'agendada' ? 'Serviço adicionado, com a visita na agenda.' : 'Serviço adicionado à carteira.');
    Sis.desenhar(true);
  };
  A['cl-nv-etapa'] = (b) => {
    const r = est.rascunho; r.etapa = b.dataset.e;
    $$('[data-a="cl-nv-etapa"]').forEach((x) => x.classList.toggle('on', x === b));
    const q = $('.nv-quando'); if (q) q.hidden = r.etapa !== 'agendada';
  };
  A['cl-orc-novo'] = (b) => Sis.orcamentos.criarPara(b.dataset.id);
  A['cl-marcar'] = (b) => {
    const id = b.dataset.id;
    const data = $(`[data-vdata="${id}"]`).value || hojeISO();
    const hora = $(`[data-vhora="${id}"]`).value || '09:00';
    remarcar(id, data, hora);
    ui.toast('Visita marcada. Ela já aparece na agenda.');
    Sis.desenhar(true);
  };
  const DITO = { agendar: 'Voltou para as visitas a marcar.', enviar: 'Foi para os orçamentos a enviar.', aberto: 'Orçamento em aberto, aguardando a resposta.', recusado: 'Marcado como recusado. Fica em "Orçamentos recusados", no fim da tela.' };
  /** Muda a etapa e deixa desfazer (o orçamento ligado volta junto). */
  function etapaComDesfazer(id, etapa) {
    const r = store.get(T, id); if (!r) return;
    const de = r.dados.etapa, orcs = Sis.orcamentos ? Sis.orcamentos.doServico(id).map((o) => [o.id, o.status]) : [];
    mudarEtapa(id, etapa); Sis.desenhar(true);
    if (etapa === 'enviar' && de === 'agendada' && !orcs.length && Sis.orcamentos) { ui.toast('Visita feita. Falta o orçamento.', '', { rot: 'Montar orçamento', fn: () => Sis.orcamentos.criarPara(id) }); return; }
    if (DITO[etapa]) ui.toast(DITO[etapa], '', { rot: 'Desfazer', fn: () => { store.salvar(T, id, 'servico', r.dados, r.grupo); orcs.forEach(([o, st]) => Sis.orcamentos.porStatus(o, st)); Sis.desenhar(true); } });
  }
  A['cl-etapa'] = (b) => {
    const s = servico(b.dataset.id), de = s && s.etapa;
    etapaComDesfazer(b.dataset.id, b.dataset.e);
    if (de === 'enviar' && b.dataset.e === 'aberto' && !(proposta(servico(b.dataset.id)).valor > 0)) pedirValor(b.dataset.id);
  };
  A['cl-aprovar'] = (b) => abrirContrato(servico(b.dataset.id));
  A['cl-contrato'] = (b) => abrirContrato(servico(b.dataset.id));
  A['cl-cf-forma'] = (b) => {
    capturar(); const f = est.contrato;
    // entrada + parcelas: o saldo começa no mês seguinte
    if (b.dataset.f === 'entrada' && f.forma !== 'entrada' && f.primeira === hojeISO()) f.primeira = maisMeses(hojeISO(), 1);
    f.forma = b.dataset.f; Sis.desenhar(true);
  };
  A['cl-cf-usar'] = (b) => { capturar(); est.contrato.valor = String(b.dataset.v).replace('.', ','); Sis.desenhar(true); };
  A['cl-cf-maismarco'] = () => { capturar(); est.contrato.marcos.push({ desc: '', pct: '' }); Sis.desenhar(true); };
  A['cl-cf-tiramarco'] = (b) => { capturar(); est.contrato.marcos.splice(+b.dataset.i, 1); if (!est.contrato.marcos.length) est.contrato.marcos.push({ desc: '', pct: '' }); Sis.desenhar(true); };
  A['cl-cf-cancelar'] = () => { est.contrato = null; Sis.desenhar(true); };
  A['cl-cf-depois'] = () => {
    const s = servico(est.contrato.sid);
    if (!s.contrato) s.contrato = { pendente: true, valor: valorDe($('#cf-valor') ? $('#cf-valor').value : 0), forma: '', parcelas: [] };
    const novo = aprovar(s);
    salvarServico(s, true);
    capturar(); marcarAprovado(est.contrato);
    est.contrato = null; est.aba = 'c'; Sis.desenhar(true);
    if (novo) depoisDeAprovar(s.id);
  };
  A['cl-cf-salvar'] = async () => {
    capturar();
    const f = est.contrato, r = planoDe(f);
    if (r.erro) { atualizarPrevia(); ui.toast(r.erro); return; }
    if (r.falta) { atualizarPrevia(); ui.toast(`Os marcos precisam somar 100%: ${r.falta > 0 ? 'faltam' : 'passaram'} ${String(Math.abs(r.falta)).replace('.', ',')}%.`); return; }
    const s = servico(f.sid);
    const ant = s.contrato && !s.contrato.pendente ? s.contrato : null;
    const medicao = ant && ant.forma === 'medicao' && f.forma === 'medicao';
    const pagas = ant && !medicao ? (ant.parcelas || []).filter((p) => p.pago) : [];
    if (pagas.length && !r.mantidas && !(await ui.confirmar({ titulo: 'Apagar os recebimentos?', msg: `${pagas.length === 1 ? 'A parcela recebida' : `As ${pagas.length} parcelas recebidas`} (${brl(somaParc(pagas))}) ${pagas.length === 1 ? 'será apagada' : 'serão apagadas'} e tudo volta a ficar em aberto. Para manter o que já entrou, marque "Manter as parcelas já recebidas".`, ok: 'Apagar e refazer', perigo: true }))) return;
    let sobra = [];
    if (ant && !medicao) sobra = casarParcelas((ant.parcelas || []).filter((p) => !(r.mantidas && p.pago)), r.parcelas.slice(r.mantidas || 0));
    s.contrato = Object.assign({ valor: valorDe(f.valor), forma: f.forma, parcelas: medicao ? ant.parcelas : r.parcelas }, f.orcId ? { orcamentoId: f.orcId } : {});
    const novo = aprovar(s);
    salvarServico(s, true);
    marcarAprovado(f);
    est.contrato = null; est.aba = 'c';
    ui.toast('Contrato registrado.');
    Sis.desenhar(true);
    const abertos = Sis.cobranca ? sobra.map((p) => p.boletoId && Sis.cobranca.boleto(p.boletoId)).filter((b) => b && Sis.cobranca.aberto(b)) : [];
    if (abertos.length) {
      await ui.alerta({ titulo: abertos.length === 1 ? 'Um boleto antigo continua valendo' : `${abertos.length} boletos antigos continuam valendo`,
        msg: `${abertos.map((b) => `${brl(b.valor)}, vence ${dataBR(b.vencimento)}`).join('\n')}\nEles são das parcelas que mudaram. Cancele em Notas e boletos para o cliente não pagar a cobrança antiga.` });
    }
    if (novo) depoisDeAprovar(s.id);
  };
  /** O orçamento escolhido no contrato fica ligado ao serviço e aprovado. */
  function marcarAprovado(f) {
    const O = Sis.orcamentos; if (!O || !f || !f.orcId) return;
    const o = O.resumo(f.orcId); if (!o) return;
    if (o.servicoId !== f.sid) O.ligar(f.orcId, f.sid);
    O.porStatus(f.orcId, 'aprovado');
  }
  /** Marca como contratado; devolve true se acabou de ser aprovado (não é um "Refazer contrato"). */
  function aprovar(s) {
    const novo = s.etapa !== 'aprovado';
    s.etapa = 'aprovado';
    // contrato antigo sem a data: vale a última mudança de etapa, e não o dia em que o pagamento foi refeito
    if (!s.aprovadoEm) s.aprovadoEm = (!novo && (s.mudouEm || s.criadoEm)) || new Date().toISOString();
    return novo;
  }
  /** Contrato novo: renovação contratada sai dos avisos, o sistema oferece gerar o contrato e o serviço pode ir para a Área do cliente. */
  async function depoisDeAprovar(sid) {
    if (Sis.renovacoes && Sis.renovacoes.sincronizarContratos) Sis.renovacoes.sincronizarContratos();
    if (Sis.contratos && Sis.contratos.oferecer) await Sis.contratos.oferecer(sid);
    if (Sis.areaCliente && Sis.areaCliente.oferecerDoContrato) Sis.areaCliente.oferecerDoContrato(sid);
  }
  A['cl-parcela'] = async (b) => {
    const s = servico(b.dataset.id), i = +b.dataset.i, p = s && s.contrato && s.contrato.parcelas[i]; if (!p) return;
    if (!p.pago) { modalParcela(s.id, i, { receber: true }); return; }
    if (!(await ui.confirmar({ titulo: 'Desfazer o recebimento?', msg: `${p.desc}: ${brl(recebidoDe(p))}, recebida em ${dataBR(p.dataPago)}. A data e o valor pagos são apagados, e a parcela volta a ficar em aberto.`, ok: 'Desfazer o recebimento', perigo: true }))) return;
    marcarParcela(s.id, i, false); ui.toast('Recebimento desfeito.'); Sis.desenhar(true);
  };
  A['cl-parc-editar'] = (b) => modalParcela(b.dataset.id, +b.dataset.i);
  A['cl-parc-nova'] = (b) => modalParcela(b.dataset.id, -1);
  const valorTxt = (v) => (Number(v) > 0 ? r2(Number(v)).toFixed(2).replace('.', ',') : '');
  /** Parcela do contrato: lançar (i = -1), editar ou registrar o recebimento com a data e o valor pagos. */
  function modalParcela(sid, i, { receber = false } = {}) {
    const s = servico(sid); if (!s || !s.contrato) return;
    est.parcSid = sid; // contrato quitado continua aberto depois de salvar
    const ps = s.contrato.parcelas || [], nova = i < 0, med = s.contrato.forma === 'medicao';
    const p = nova ? { desc: med ? `Medição ${String(ps.length + 1).padStart(2, '0')}` : `Parcela ${ps.length + 1}`, valor: 0, venc: '', pago: med, dataPago: '' } : ps[i];
    if (!p) return;
    const pago = receber || p.pago;
    const saldo = med ? valorContrato(s) - somaParc(ps) + (nova ? 0 : Number(p.valor) || 0) : 0;
    const c = clientes.get(s.clienteId) || {};
    // recebimento de uma parcela com valor: o contrato não muda, a diferença é juros, desconto ou pagamento parcial
    const fixo = !med && !nova && Number(p.valor) > 0;
    const bol = !nova && p.boletoId && Sis.cobranca ? Sis.cobranca.boleto(p.boletoId) : null, bolAberto = !!(bol && Sis.cobranca.aberto(bol));
    ui.abrirModal({
      titulo: receber ? 'Registrar recebimento' : nova ? (med ? 'Lançar medição' : 'Adicionar parcela') : 'Editar parcela',
      sub: `${esc(c.nome || '')} · ${esc(s.tipo || '')}`,
      corpo: `${receber ? `<p class="parc-rec"><b>${esc(p.desc)}</b><span>${brl(p.valor)}${p.venc ? `, vence ${dataBR(p.venc)}` : ''}</span></p>` : ''}
        <div class="grid2">
          <label class="f span2" ${receber ? 'hidden' : ''}><span>Descrição</span><input class="inp" name="desc" value="${esc(p.desc)}"></label>
          <label class="f"><span>${receber ? 'Valor recebido (R$)' : 'Valor (R$)'}</span><input class="inp money" name="valor" inputmode="decimal" value="${esc(valorTxt(p.valor))}" placeholder="0,00"></label>
          <label class="f" ${receber ? 'hidden' : ''}><span>Vencimento</span><input class="inp" type="date" name="venc" value="${esc(p.venc || '')}"></label>
          <label class="chk span2" ${receber ? 'hidden' : ''}><input type="checkbox" name="pago" ${pago ? 'checked' : ''}><span>Recebida</span></label>
          <label class="f" data-pg ${pago ? '' : 'hidden'}><span>Data do pagamento</span><input class="inp" type="date" name="dataPago" value="${esc(p.dataPago || hojeISO())}" max="${hojeISO()}"></label>
          ${!receber && fixo ? `<label class="f" data-pg ${pago ? '' : 'hidden'}><span>Valor recebido (R$)</span><input class="inp money" name="recebido" inputmode="decimal" value="${esc(valorTxt(p.valorPago || p.valor))}"></label>` : ''}
        </div>${receber && fixo ? '<p class="small muted" data-q="dif" hidden></p>' : ''}${med && saldo > 0.005 ? `<p class="small muted">Saldo a medir do contrato: ${brl(saldo)}.</p>` : ''}
        ${!nova && !receber && Sis.cobranca ? Sis.cobranca.acoesParcela(sid, i) : ''}
        ${receber && bolAberto ? `<p class="small aviso-campo">Esta parcela tem um boleto em aberto no banco. Ao registrar, o sistema oferece cancelar o boleto, para ninguém pagar duas vezes.</p>` : ''}
        <p class="small muted">A data do pagamento vai para o avanço financeiro do painel da obra.</p>`,
      aoAbrir: (el) => {
        const ck = $('[name=pago]', el), v = $('[name=valor]', el), dif = $('[data-q=dif]', el);
        ck.addEventListener('change', () => $$('[data-pg]', el).forEach((x) => { x.hidden = !ck.checked; }));
        if (dif) v.addEventListener('input', () => {
          const d = r2(valorDe(v.value) - p.valor); dif.hidden = !(valorDe(v.value) > 0) || Math.abs(d) < 0.005;
          dif.textContent = d > 0 ? `${brl(d)} a mais (juros ou multa). O valor do contrato continua o mesmo.` : `${brl(-d)} a menos que a parcela. Ao registrar, você escolhe se é desconto ou pagamento parcial.`;
        });
        // editar o valor da parcela recebida leva o recebido junto, enquanto ele for igual
        const rc = $('[name=recebido]', el);
        if (rc && !p.valorPago) { let mexeu = false; rc.addEventListener('input', () => { mexeu = true; }); v.addEventListener('input', () => { if (!mexeu) rc.value = v.value; }); }
      },
      botoes: [...(nova || receber ? [] : [{ rot: 'Excluir', classe: 'danger', esq: true, acao: async (m) => {
        if (bolAberto) {
          const e = await ui.escolher({ titulo: 'Esta parcela tem um boleto em aberto', msg: `${brl(bol.valor)}, vence ${dataBR(bol.vencimento)}. Sem cancelar, o cliente ainda consegue pagar o boleto no banco.`, opcoes: [{ v: 'cancelar', rot: 'Cancelar o boleto e excluir', primario: true }, { v: 'so', rot: 'Excluir só a parcela' }] });
          if (!e) return;
          if (e === 'cancelar' && !(await Sis.cobranca.cancelar(bol.id, { perguntar: false }))) return;
        } else if (!(await ui.confirmar({ titulo: 'Excluir a parcela?', msg: `${p.desc}, ${brl(p.valor)}.${p.pago ? ` Ela foi recebida em ${dataBR(p.dataPago)}.` : ''}`, ok: 'Excluir', perigo: true }))) return;
        const s2 = servico(sid), antes = JSON.parse(JSON.stringify(s2.contrato));
        s2.contrato = Object.assign({}, s2.contrato, { parcelas: s2.contrato.parcelas.filter((_, k) => k !== i) }); salvarServico(s2); m.fechar();
        ui.toast('Parcela excluída.', '', { rot: 'Desfazer', fn: () => { const s3 = servico(sid); if (!s3) return; s3.contrato = antes; salvarServico(s3); Sis.desenhar(true); ui.toast('Parcela de volta.'); } });
        Sis.desenhar(true);
      } }]), { rot: 'Cancelar' }, { rot: receber ? 'Registrar' : 'Salvar', classe: 'primary', acao: async (m) => {
        const desc = $('[name=desc]', m.el).value.trim(), valor = valorDe($('[name=valor]', m.el).value);
        const venc = $('[name=venc]', m.el).value, pg = $('[name=pago]', m.el).checked, dataPago = $('[name=dataPago]', m.el).value;
        if (!desc) { $('[name=desc]', m.el).classList.add('erro'); return; }
        if (!(valor > 0)) { $('[name=valor]', m.el).classList.add('erro'); ui.toast('Informe o valor.'); return; }
        if (pg && !/^\d{4}-\d{2}-\d{2}$/.test(dataPago)) { $('[name=dataPago]', m.el).classList.add('erro'); ui.toast('Informe a data do pagamento.'); return; }
        if (pg && dataPago > hojeISO()) { $('[name=dataPago]', m.el).classList.add('erro'); ui.toast('A data do pagamento não pode ser futura.'); return; }
        const recebeu = pg && !p.pago && !nova;
        let parcial = false;
        if (receber && fixo && valor < p.valor - 0.005) {
          const dif = r2(p.valor - valor);
          const e = await ui.escolher({ titulo: `Entrou ${brl(dif)} a menos`, msg: `A parcela é de ${brl(p.valor)} e entrou ${brl(valor)}. O que é a diferença?`, opcoes: [{ v: 'parcial', rot: `Pagamento parcial: ${brl(dif)} continua a receber`, primario: true }, { v: 'quitada', rot: 'Desconto ou retenção: parcela quitada' }] });
          if (!e) return;
          parcial = e === 'parcial';
        }
        const s2 = servico(sid); s2.contrato.parcelas = s2.contrato.parcelas || [];
        const base = { desc, venc: venc || '', pago: pg, dataPago: pg ? dataPago : '' };
        if (nova) s2.contrato.parcelas.push(Object.assign(base, { valor: r2(valor) }));
        else {
          const x = s2.contrato.parcelas[i];
          if (receber && fixo) {
            Object.assign(x, base);
            if (parcial) { s2.contrato.parcelas.splice(i + 1, 0, { desc: `${p.desc} (restante)`, valor: r2(p.valor - valor), venc: p.venc || '', pago: false, dataPago: '' }); x.valor = r2(valor); delete x.valorPago; } else anotarPago(x, valor);
          } else {
            Object.assign(x, base, { valor: r2(valor) });
            const rc = $('[name=recebido]', m.el);
            anotarPago(x, pg && rc ? valorDe(rc.value) : 0);
          }
        }
        salvarServico(s2); m.fechar();
        ui.toast(receber || recebeu ? `Recebimento registrado em ${dataBR(dataPago)}.${parcial ? ' O restante ficou em aberto.' : ''}` : nova ? (med ? 'Medição lançada.' : 'Parcela adicionada.') : 'Parcela salva.');
        Sis.desenhar(true);
        if (recebeu && bolAberto) Sis.cobranca.oferecerCancelar(bol.id);
      } }],
    });
  }
  A['cl-renovar'] = (b) => {
    const s = servico(b.dataset.id);
    criarServico(s.clienteId, s.tipo, { obs: `Renovação ${new Date().getFullYear() + 1} do serviço anterior`, renovaServico: s.id, natureza: ehObra(s) ? 'obra' : 'servico' });
    est.aba = 'v'; ui.toast('Renovação criada na fila de visitas.'); Sis.desenhar(true);
  };
  A['cl-obs'] = (b) => { est.obs[b.dataset.id] = !est.obs[b.dataset.id]; Sis.desenhar(true); };
  A['cl-obs-salvar'] = (b) => {
    const s = servico(b.dataset.id); const ta = $(`[data-obs="${b.dataset.id}"]`);
    s.obs = (ta ? ta.value : '').trim(); salvarServico(s);
    est.obs[b.dataset.id] = false; Sis.desenhar(true);
  };
  A['cl-excluir'] = async (b) => {
    const id = b.dataset.id, s = servico(id); if (!s) return;
    const av = Sis.ligacoes ? Sis.ligacoes.avisosServico(id) : [];
    if (!av.length) { est.aExcluir = id; Sis.desenhar(true); return; }
    const ok = await ui.confirmar({ titulo: `Excluir ${s.tipo} de ${clientes.nome(s.clienteId) || 'cliente'}?`, msg: `Este serviço tem:\n${av.map((x) => `• ${x}`).join('\n')}\n\nEsses registros continuam nos módulos deles, sem o serviço.`, ok: 'Excluir mesmo assim', perigo: true });
    if (ok) store.excluirComDesfazer(T, id, 'Serviço excluído.'), Sis.desenhar(true);
  };
  A['cl-excluir-nao'] = () => { est.aExcluir = null; Sis.desenhar(true); };
  A['cl-excluir-ok'] = (b) => { est.aExcluir = null; store.excluirComDesfazer(T, b.dataset.id, 'Serviço excluído.'); Sis.desenhar(true); };
  A['cl-convite'] = (b) => {
    const s = servico(b.dataset.id); const c = clientes.get(s.clienteId) || {};
    const titulo = 'Visita Souza Engenharia - ' + s.tipo;
    compartilhar(titulo, linkConvite(titulo, s.dataVisita, s.horaVisita || '09:00', c.endereco || ''));
  };
  A['cl-mapa'] = (b) => { const s = servico(b.dataset.id); ui.abrirMapa(clientes.endereco(s.clienteId)); };
  A['cl-mic'] = (b) => ditar(b, (t) => colocarNaBusca(t));
  A['cl-ia'] = (b) => ditar(b, (fala) => {
    const chave = kvLocal.get('ia-chave', '');
    if (!chave) { colocarNaBusca(fala); ui.toast('Sem chave da IA (em Configurações). Coloquei o ditado na busca.'); return; }
    ui.toast('Entendendo e cadastrando…');
    perguntarIA(fala, chave).then((r) => aplicarIA(r, fala)).catch(() => { colocarNaBusca(fala); ui.toast('A IA não respondeu. Coloquei o ditado na busca.'); });
  });
  A['cl-cad-novo'] = () => Sis.editarCliente(null, () => Sis.desenhar(true));
  A['cl-cad-editar'] = (b) => Sis.editarCliente(b.dataset.id, () => Sis.desenhar(true));
  A['cl-cad-excluir'] = async (b) => {
    const c = clientes.get(b.dataset.id);
    const usos = clientes.usos(c.id);
    if (usos.length) { await ui.alerta({ titulo: 'Cliente em uso', msg: `${c.nome} está em ${usos.map((u) => `${u.n} ${u.n === 1 ? u.rot : u.plural}`).join(', ')}. Para excluir, primeiro remova ou troque o cliente nesses registros.` }); return; }
    const B = window.RDOB, semRdo = B && B.projetoFixo && B.projetoFixo() && !(B.pronto() && B.conectado());
    if (await ui.confirmar({ titulo: 'Excluir cliente?', msg: `${c.nome} será removido do cadastro.${semRdo ? ' O Diário de obra não está conectado neste aparelho: não deu para conferir se ele está na Área do cliente ou numa obra do Diário.' : ''}`, ok: 'Excluir', perigo: true })) { store.excluirComDesfazer('clientes', c.id, 'Cliente excluído do cadastro.'); Sis.desenhar(true); }
  };
  document.addEventListener('input', (e) => { if (e.target.closest && e.target.closest('#cf-marcos')) atualizarPrevia(); });

  Sis.modulo({
    id: 'clientes', nome: 'Clientes', desc: 'Cadastro e orçamentos', icone: 'clientes', sistema: true, render,
    buscar(t) {
      const ETAPA = { agendar: 'visita a marcar', agendada: 'visita marcada', enviar: 'orçamento a enviar', aberto: 'em aberto', aprovado: 'contratado', recusado: 'recusado' };
      const out = clientes.buscar(t, 5).map((c) => { const rep = ((c.fiscal || {}).rep || {}).nome; return { tipo: 'Cliente', titulo: clientes.rotulo(c.id), sub: [c.endereco, rep].filter(Boolean).join(' · '), rota: '#/clientes/ficha/' + c.id }; });
      servicos().filter((s) => casa(`${s.tipo} ${clientes.nome(s.clienteId)}`, t)).sort((a, b) => String(b.mudouEm || '').localeCompare(String(a.mudouEm || ''))).slice(0, 5)
        .forEach((s) => out.push({ tipo: 'Serviço', titulo: s.tipo, sub: `${clientes.nome(s.clienteId)} · ${ETAPA[s.etapa] || ''}`, rota: '#/clientes?s=' + s.id }));
      return out;
    },
  });
  void deISO;
})();
