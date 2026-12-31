'use strict';
/* =========================================================
   Ligações: o que existe de cada serviço e de cada cliente em
   todos os módulos (orçamento, contrato, boletos, notas, obra,
   diário, Área do cliente, fiscalização, renovação e agenda).
   Nada é gravado aqui: o índice é montado a partir dos próprios
   registros e refeito só quando algum deles muda.
   ========================================================= */
(function () {
  const { $, $$, esc, brl, dataBR, norm } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const A = Sis.acoes;
  /** Projeto do Diário (Diário, Área do cliente e Fiscalização), quando está conectado neste aparelho. */
  const rdo = () => { const B = window.RDOB; return B && B.store && B.pronto && B.pronto() && B.conectado() && B.perfil() === 'master' ? B.store : null; };

  let chave = '', ix = null;
  function por(m, id, grupo, x) {
    if (!id) return;
    let o = m.get(id); if (!o) m.set(id, o = {});
    (o[grupo] = o[grupo] || []).push(x);
  }
  /** Índice por serviço da carteira (sv) e por cliente do cadastro (cl). */
  function indice() {
    const R = rdo();
    const k = `${store.versao()}/${R ? R.versao() : '-'}`;
    if (ix && k === chave) return ix;
    const sv = new Map(), cl = new Map();
    const reg = (r) => Object.assign({ id: r.id }, r.dados);
    for (const r of store.lista('comercial')) {
      const d = r.dados;
      if (r.tipo === 'servico') por(cl, d.clienteId, 'servicos', reg(r));
      else if (r.tipo === 'laudo') { const x = reg(r); por(cl, d.clienteId, 'laudos', x); if (d.contrato && d.contrato.origem === 'comercial') por(sv, d.contrato.id, 'laudos', x); }
      else if (r.tipo === 'contrato') { const x = reg(r); por(cl, d.clienteId, 'contratos', x); por(sv, d.sid, 'contratos', x); }
      else if (r.tipo === 'boleto') { const x = reg(r); por(cl, d.clienteId, 'boletos', x); por(sv, d.ref && d.ref.sid, 'boletos', x); }
      else if (r.tipo === 'nfse') { const x = reg(r); por(cl, d.clienteId, 'notas', x); por(sv, d.ref && d.ref.sid, 'notas', x); }
    }
    for (const r of store.lista('orcamentos', 'orcamento')) { const x = { id: r.id, dados: r.dados }; por(cl, r.dados.clienteId, 'orcamentos', x); por(sv, r.dados.servicoId, 'orcamentos', x); }
    for (const r of store.lista('obras', 'obra')) { const o = r.dados.obra || {}, x = Object.assign({ id: r.id }, o); por(cl, o.clienteId, 'obras', x); por(sv, o.servicoId, 'obras', x); }
    for (const r of store.lista('agenda', 'evento')) por(cl, r.dados.clienteId, 'eventos', reg(r));
    if (R) {
      const area = new Map(); // cliente da Área do cliente -> cliente do cadastro
      for (const r of R.lista('portal', 'cliente')) { area.set(r.id, r.dados.carteiraId || ''); por(cl, r.dados.carteiraId, 'area', reg(r)); }
      for (const r of R.lista('portal', 'servico')) { const x = Object.assign({ id: r.id, areaCliente: r.grupo }, r.dados); por(cl, area.get(r.grupo), 'areaServicos', x); por(sv, r.dados.contratoId, 'areaServicos', x); }
      for (const r of R.lista('obras', 'obra')) { const x = reg(r); por(cl, r.dados.clienteId, 'diarios', x); por(sv, r.dados.servicoId, 'diarios', x); }
      for (const r of R.lista('ocorrencias', 'obra')) { const x = reg(r); por(cl, r.dados.clienteId, 'fiscal', x); por(sv, r.dados.servicoId, 'fiscal', x); }
    }
    ix = { sv, cl }; chave = k;
    return ix;
  }
  const VAZIO = Object.freeze([]);
  const comPadrao = (o) => new Proxy(o || {}, { get: (x, k) => x[k] || VAZIO });
  /** Tudo o que está ligado a um serviço da carteira. */
  const doServico = (sid) => comPadrao(indice().sv.get(sid));
  /** Tudo o que existe de um cliente do cadastro. */
  const doCliente = (cid) => comPadrao(indice().cl.get(cid));

  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const ABERTO = (b) => !['RECEBIDO', 'MARCADO_RECEBIDO', 'CANCELADO', 'EXPIRADO', 'FALHA_EMISSAO'].includes(b.situacao);
  /** O que se perde de vista ao excluir um serviço: lista de frases, as mais sérias primeiro. */
  function avisosServico(sid) {
    const l = doServico(sid), out = [];
    const s = Sis.comercial && Sis.comercial.servico(sid);
    const pagas = ((s && s.contrato && s.contrato.parcelas) || []).filter((p) => p.pago).length;
    const abertos = l.boletos.filter(ABERTO);
    if (abertos.length) out.push(`${pl(abertos.length, 'boleto em aberto no banco, que continua valendo', 'boletos em aberto no banco, que continuam valendo')} até você cancelar em Notas e boletos`);
    if (pagas) out.push(`${pl(pagas, 'recebimento registrado', 'recebimentos registrados')}`);
    const nf = l.notas.filter((n) => n.situacao !== 'cancelada');
    if (nf.length) out.push(pl(nf.length, 'nota fiscal emitida', 'notas fiscais emitidas'));
    if (l.contratos.length) out.push(`${l.contratos.some((c) => c.situacao === 'assinado') ? 'contrato assinado' : 'contrato'} no módulo Contratos`);
    if (l.areaServicos.length) out.push('serviço na Área do cliente, que deixa de atualizar os pagamentos');
    if (l.obras.length) out.push(pl(l.obras.length, 'obra', 'obras') + ' em Obras');
    if (l.diarios.length) out.push(pl(l.diarios.length, 'obra', 'obras') + ' no Diário de obra');
    if (l.orcamentos.length) out.push(pl(l.orcamentos.length, 'orçamento ligado', 'orçamentos ligados'));
    return out;
  }

  /* ---------------- etiquetas e a janela "Tudo deste serviço" ---------------- */
  const nomeObra = (o) => o.nome || 'Obra';
  /** Etiquetas curtas para o cartão do serviço: abrem direto o que já existe. */
  function etiquetas(sid) {
    const l = doServico(sid), out = [];
    if (Sis.orcamentos) Sis.orcamentos.doServico(sid).slice(0, 2).forEach((o) => out.push({ ic: 'orcamento', txt: `${o.codigo || 'Orçamento'}${o.total > 0 ? ' · ' + brl(o.total) : ''}`, dica: `Orçamento ${o.rot.toLowerCase()}: ${o.titulo}`, cls: o.cls, rota: `#/orcamentos/${o.id}` }));
    l.obras.forEach((o) => out.push({ ic: 'obras', txt: 'Obra', dica: `Custos e receitas: ${nomeObra(o)}`, rota: `#/obras/${o.id}/painel` }));
    l.diarios.forEach((o) => out.push({ ic: 'rdo', txt: 'Diário', dica: `Diário de obra: ${nomeObra(o)}`, rota: `#/rdo/${o.id}` }));
    l.fiscal.forEach((o) => out.push({ ic: 'prancheta', txt: 'Fiscalização', dica: nomeObra(o), rota: `#/fiscalizacao/${o.id}` }));
    l.areaServicos.forEach((o) => out.push({ ic: 'pasta', txt: 'Área do cliente', dica: o.titulo || '', rota: `#/area/${o.areaCliente}` }));
    return out;
  }
  const diarioFora = () => { const D = window.RDOB; return !!(D && D.projetoFixo && D.projetoFixo() && !rdo()); };
  const temNota = (p, nfs) => !!p.nfseId && nfs.some((n) => n.id === p.nfseId);
  /** Uma linha por módulo: o que existe (abre) ou o que falta (cria ou liga, já preenchido). */
  function linhasServico(s) {
    const l = doServico(s.id), c = doCliente(s.clienteId), out = [], aprov = s.etapa === 'aprovado';
    const abrir = (rota, rot, sub, extra = {}) => Object.assign({ rota, rot, sub }, extra);
    const lin = (ic, nome, feitos, acoes, dica = '') => out.push({ ic, nome, feitos, acoes, dica });
    // orçamento
    const O = Sis.orcamentos, os = O ? O.doServico(s.id) : [], soltos = O ? O.soltosDe(s.clienteId) : [];
    lin('orcamento', 'Orçamento', os.map((o) => abrir(`#/orcamentos/${o.id}`, `${o.codigo ? o.codigo + ' · ' : ''}${brl(o.total)}`, `${o.titulo} · ${o.rot}`, { tirar: ['orcamento', o.id] })),
      [...(os.length ? [] : [['Montar orçamento', 'orc-criar']]), ...(soltos.length ? [[os.length ? 'Ligar outro' : 'Ligar um que já existe', 'orc-ligar']] : [])], os.length ? '' : 'A planilha ou o serviço técnico, já com o cliente e o número.');
    // contrato
    const pago = Sis.comercial ? (s.contrato && s.contrato.parcelas || []).reduce((t, p) => t + Sis.comercial.recebidoDe(p), 0) : 0;
    lin('contrato', 'Contrato', l.contratos.map((k) => abrir(`#/contratos/${k.id}`, `${k.codigo || 'Contrato'} · ${brl(Number(k.valor) || 0)}`, k.situacao === 'assinado' ? `Assinado em ${dataBR(k.assinadoEm)}` : 'Em elaboração')),
      l.contratos.length || !aprov ? [] : [['Gerar contrato', 'contrato']], aprov ? 'No papel timbrado, com o cliente, o valor e as parcelas.' : 'Disponível quando o serviço for contratado.');
    // pagamentos: as parcelas do contrato, os boletos e as notas, cada um no seu módulo
    if (aprov) {
      const CB = Sis.cobranca, ps = (s.contrato && s.contrato.parcelas) || [], hoje = Sis.util.hojeISO();
      const boletos = l.boletos.filter((b) => b.situacao !== 'CANCELADO'), nfs = l.notas.filter((n) => n.situacao !== 'cancelada');
      const todas = ps.map((p, i) => ({ p, i })), vis = ps.length > 6 ? todas.filter((o) => o.p.pago).slice(-2).concat(todas.filter((o) => !o.p.pago).slice(0, 3)) : todas;
      const prox = todas.find((o) => !o.p.pago);
      const sit = (p) => (p.pago ? `Recebida em ${dataBR(p.dataPago)}` : p.venc ? `${p.venc < hoje ? 'Venceu' : 'Vence'} em ${dataBR(p.venc)}` : 'Sem data de vencimento');
      lin('check', 'Parcelas', [abrir(`#/clientes?s=${s.id}`, `${brl(pago)} recebidos de ${brl(Sis.comercial.valorContrato(s))}`, `${ps.filter((p) => p.pago).length} de ${pl(ps.length, 'parcela paga', 'parcelas pagas')}${vis.length < ps.length ? ', veja todas em Clientes' : ''}`),
        ...vis.map(({ p, i }) => ({ parc: i, rot: `${p.desc} · ${brl(p.pago ? Sis.comercial.recebidoDe(p) : p.valor)}`, sub: sit(p), pago: p.pago }))], []);
      if (CB) {
        lin('boleto', 'Boletos', boletos.map((b) => abrir('#/cobranca?aba=boletos&f=todos', `${brl(b.valor)} · vence ${dataBR(b.vencimento)}`, CB.sitBoleto(b).rot, { boleto: b.id })), prox ? [['Emitir boleto', 'boleto-emitir']] : [], prox ? `Para a próxima parcela em aberto: ${prox.p.desc}.` : 'Todas as parcelas já foram recebidas.');
        lin('nota', 'Notas fiscais', nfs.map((n) => abrir('#/cobranca?aba=notas', `NF ${n.numero || ''} · ${brl(n.valor)}`, n.emitidaEm ? `Emitida em ${dataBR(String(n.emitidaEm).slice(0, 10))}` : '', { nota: n.id })), todas.some((o) => !temNota(o.p, nfs)) ? [['Emitir nota', 'nota-emitir']] : [], 'Já vai com o cliente, o serviço e o valor da parcela.');
      }
    }
    // custos, receitas e diário são só de obra (ou do que já foi ligado antes)
    const obra = Sis.comercial.ehObra(s);
    const obrasLivres = c.obras.filter((o) => !o.servicoId);
    if (obra || l.obras.length) lin('obras', 'Obra: custos e receitas', l.obras.map((o) => abrir(`#/obras/${o.id}/painel`, nomeObra(o), { em_andamento: 'Em andamento', a_iniciar: 'A iniciar', concluida: 'Concluída' }[o.status] || '', { tirar: ['obra', o.id] })),
      l.obras.length ? [] : [['Criar a obra', 'obra-criar'], ...(obrasLivres.length ? [['Ligar uma que já existe', 'obra-ligar']] : [])], 'As etapas vêm do orçamento e as receitas, das parcelas do contrato.');
    // diário, fiscalização e Área do cliente (projeto do Diário)
    if (diarioFora()) lin(obra ? 'rdo' : 'pasta', obra ? 'Diário, Área do cliente e Fiscalização' : 'Área do cliente', [], [['Conectar', 'conectar']], 'A conta do Diário não está conectada neste aparelho.');
    else if (rdo()) {
      const dl = c.diarios.filter((o) => !o.servicoId);
      if (obra || l.diarios.length) lin('rdo', 'Diário de obra', l.diarios.map((o) => abrir(`#/rdo/${o.id}`, nomeObra(o), o.situacao === 'concluida' ? 'Concluída' : 'Em andamento', { tirar: ['diario', o.id] })),
        l.diarios.length ? [] : [['Criar no Diário', 'diario-criar'], ...(dl.length ? [['Ligar uma que já existe', 'diario-ligar']] : [])], 'Com o contratante, o endereço e os serviços do orçamento.');
      if (l.fiscal.length || /fiscaliza/i.test(s.tipo || '')) {
        const fl = c.fiscal.filter((o) => !o.servicoId);
        lin('prancheta', 'Fiscalização', l.fiscal.map((o) => abrir(`#/fiscalizacao/${o.id}`, nomeObra(o), o.construtora || '', { tirar: ['fiscal', o.id] })), l.fiscal.length ? [] : [['Criar a obra fiscalizada', 'fiscal-criar'], ...(fl.length ? [['Ligar uma que já existe', 'fiscal-ligar']] : [])], 'Torres, apartamentos e ocorrências.');
      }
      lin('pasta', 'Área do cliente', l.areaServicos.map((o) => abrir(`#/area/${o.areaCliente}`, o.titulo || 'Serviço', o.situacao === 'entregue' ? 'Entregue' : 'Em andamento')),
        l.areaServicos.length || !aprov ? [] : [['Criar na Área do cliente', 'area-criar']], aprov ? 'Documentos e pagamentos que o cliente vê.' : 'Disponível quando o serviço for contratado.');
    }
    // renovação
    if (l.laudos.length) lin('repetir', 'Renovação', l.laudos.map((r) => abrir('#/renovacoes', r.tipo, r.situacao === 'contratado' ? 'Este serviço é a renovação contratada' : `Renovação em ${dataBR(r.renovacao)}`)), []);
    return out;
  }
  function modalServico(sid) {
    const s = Sis.comercial && Sis.comercial.servico(sid); if (!s) return;
    const ls = linhasServico(s);
    ui.abrirModal({
      titulo: s.tipo || 'Serviço', sub: esc(clientes.rotulo(s.clienteId) || 'Cliente'), largo: true,
      corpo: `<ul class="lg-lista">${ls.map((x) => `<li class="${x.feitos.length ? '' : 'falta'}"><span class="lg-ic">${icone(x.ic)}</span><div class="lg-t"><b>${esc(x.nome)}</b>
          ${x.feitos.map((f) => (f.parc != null ? `<div class="lg-f lg-p ${f.pago ? 'pago' : ''}"><button type="button" data-lgp="${f.parc}">${esc(f.rot)}<small>${esc(f.sub)}</small></button></div>` : `<div class="lg-f"><a href="${esc(f.rota)}" data-lgf ${f.boleto ? `data-lgb="${esc(f.boleto)}"` : ''} ${f.nota ? `data-lgn="${esc(f.nota)}"` : ''}>${esc(f.rot)}${f.sub ? `<small>${esc(f.sub)}</small>` : ''}</a>${f.tirar ? `<button class="btn icon sm" data-lgx="${esc(f.tirar.join('|'))}" title="Desligar deste serviço" aria-label="Desligar">${icone('fechar')}</button>` : ''}</div>`)).join('') || `<small>${esc(x.dica || 'Ainda não existe.')}</small>`}</div>
          ${x.acoes.length ? `<div class="lg-ac">${x.acoes.map(([r, a]) => `<button class="btn sm" data-lga="${a}">${esc(r)}</button>`).join('')}</div>` : ''}</li>`).join('')}</ul>
        ${doServico(sid).obras.length || doServico(sid).diarios.length ? '' : `<p class="lg-nat">${Sis.comercial.ehObra(s) ? 'Este serviço não é uma obra?' : 'Este serviço é uma obra?'} <button type="button" class="btn sm ghost" data-lgnat>${Sis.comercial.ehObra(s) ? 'Esconder custos e diário' : 'Mostrar custos e diário'}</button></p>`}`,
      aoAbrir: (el, m) => el.addEventListener('click', async (e) => {
        const lb = e.target.closest('[data-lgb]'), ln = e.target.closest('[data-lgn]'), lp = e.target.closest('[data-lgp]');
        if (lb || ln) { e.preventDefault(); m.fechar(); A[lb ? 'cb-p-verb' : 'cb-p-vern']({ dataset: { id: lb ? lb.dataset.lgb : ln.dataset.lgn } }); return; }
        if (lp) { m.fechar(); Sis.comercial.abrirParcela(sid, +lp.dataset.lgp); return; }
        if (e.target.closest('[data-lgnat]')) { m.fechar(); Sis.comercial.alterar(sid, { natureza: Sis.comercial.ehObra(s) ? 'servico' : 'obra' }); modalServico(sid); return; }
        if (e.target.closest('[data-lgf]')) { m.fechar(); return; }
        const x = e.target.closest('[data-lgx]'), a = e.target.closest('[data-lga]');
        if (x) { const [tipo, id] = x.dataset.lgx.split('|'); desligar(tipo, id); m.fechar(); modalServico(sid); return; }
        if (a) { m.fechar(); fazer(a.dataset.lga, sid); }
      }),
      botoes: [{ rot: 'Ver no quadro', esq: true, acao: (m) => { m.fechar(); Sis.ir(`#/clientes?s=${sid}`); } }, ...(s.clienteId ? [{ rot: 'Ficha do cliente', acao: (m) => { m.fechar(); Sis.ir(`#/clientes/ficha/${s.clienteId}`); } }] : []), { rot: 'Fechar', classe: 'primary' }],
    });
  }
  A['lg-servico'] = (b) => modalServico(b.dataset.id);

  /** Grava (ou tira) a ligação de uma obra com o serviço. */
  function gravarObra(id, campos) { const r = store.get('obras', id); if (r) store.salvar('obras', id, 'obra', Object.assign({}, r.dados, { obra: Object.assign({}, r.dados.obra, campos) }), r.grupo); }
  function gravarRdo(tab, id, campos) { const R = rdo(), r = R && R.get(tab, id); if (r) R.salvar(tab, id, r.tipo, Object.assign({}, r.dados, campos), r.grupo); }
  function desligar(tipo, id) {
    if (tipo === 'orcamento') Sis.orcamentos.ligar(id, '');
    if (tipo === 'obra') gravarObra(id, { servicoId: '', receitasContrato: false });
    if (tipo === 'diario') gravarRdo('obras', id, { servicoId: '' });
    if (tipo === 'fiscal') gravarRdo('ocorrencias', id, { servicoId: '' });
    ui.toast('Desligado deste serviço. O registro continua no módulo dele.');
  }
  /** Escolhe um registro do mesmo cliente, ainda sem serviço, para ligar. */
  function escolherParaLigar(sid, titulo, lista, aoEscolher) {
    ui.abrirModal({
      titulo, sub: esc(clientes.rotulo(Sis.comercial.servico(sid).clienteId)),
      corpo: `<div class="lg-ops">${lista.map((o, i) => `<label class="r-perfil"><input type="radio" name="lg" value="${esc(o.id)}" ${i === 0 ? 'checked' : ''}><span><b>${esc(o.rot)}</b><small>${esc(o.sub || '')}</small></span></label>`).join('')}</div>`,
      botoes: [{ rot: 'Cancelar', acao: (m) => { m.fechar(); modalServico(sid); } }, { rot: 'Ligar', classe: 'primary', acao: (m) => { const r = $('[name=lg]:checked', m.el); if (!r) return; m.fechar(); aoEscolher(r.value); ui.toast('Ligado a este serviço.'); Sis.desenhar(true); modalServico(sid); } }],
    });
  }
  function fazer(acao, sid) {
    const s = Sis.comercial.servico(sid); if (!s) return;
    const c = doCliente(s.clienteId);
    if (acao === 'orc-criar') Sis.orcamentos.criarPara(sid);
    if (acao === 'orc-ligar') escolherParaLigar(sid, 'Ligar um orçamento', Sis.orcamentos.soltosDe(s.clienteId).map((o) => ({ id: o.id, rot: `${o.codigo ? o.codigo + ' · ' : ''}${brl(o.total)}`, sub: `${o.titulo} · ${o.rot}` })), (id) => Sis.orcamentos.ligar(id, sid));
    if (acao === 'contrato') Sis.contratos.oferecer(sid, { direto: true });
    if (acao === 'boleto-emitir' || acao === 'nota-emitir') {
      const ps = (s.contrato && s.contrato.parcelas) || [], nfs = doServico(sid).notas.filter((n) => n.situacao !== 'cancelada'), i = acao === 'boleto-emitir' ? ps.findIndex((p) => !p.pago) : ps.findIndex((p) => !temNota(p, nfs));
      if (i >= 0) A[acao === 'boleto-emitir' ? 'cb-p-boleto' : 'cb-p-nota']({ dataset: { sid, i: String(i) } });
    }
    if (acao === 'obra-criar') Sis.obras.novaDoServico(sid);
    if (acao === 'obra-ligar') escolherParaLigar(sid, 'Ligar uma obra', c.obras.filter((o) => !o.servicoId).map((o) => ({ id: o.id, rot: nomeObra(o), sub: 'Custos e receitas' })), (id) => gravarObra(id, { servicoId: sid }));
    if (acao === 'diario-criar') Sis.rdoObra.novaDoServico(sid);
    if (acao === 'diario-ligar') escolherParaLigar(sid, 'Ligar uma obra do Diário', c.diarios.filter((o) => !o.servicoId).map((o) => ({ id: o.id, rot: nomeObra(o), sub: o.contrato || '' })), (id) => gravarRdo('obras', id, { servicoId: sid }));
    if (acao === 'fiscal-criar') Sis.fiscalizacao.novaDoServico(sid);
    if (acao === 'fiscal-ligar') escolherParaLigar(sid, 'Ligar uma obra fiscalizada', c.fiscal.filter((o) => !o.servicoId).map((o) => ({ id: o.id, rot: nomeObra(o), sub: o.construtora || '' })), (id) => gravarRdo('ocorrencias', id, { servicoId: sid }));
    if (acao === 'area-criar') Sis.areaCliente.oferecerDoContrato(sid);
    if (acao === 'conectar') Sis.ir('#/rdo');
  }

  Sis.ligacoes = { doServico, doCliente, avisosServico, boletoAberto: ABERTO, etiquetas, abrir: modalServico };

  // onde o cliente aparece (um cliente em uso não sai do cadastro)
  [['servicos', 'serviço', 'serviços'], ['orcamentos', 'orçamento', 'orçamentos'], ['contratos', 'contrato', 'contratos'], ['boletos', 'boleto', 'boletos'], ['notas', 'nota fiscal', 'notas fiscais'],
    ['obras', 'obra', 'obras'], ['diarios', 'obra no Diário', 'obras no Diário'], ['fiscal', 'obra fiscalizada', 'obras fiscalizadas'], ['area', 'cadastro na Área do cliente', 'cadastros na Área do cliente'],
    ['laudos', 'laudo recorrente', 'laudos recorrentes'], ['eventos', 'compromisso', 'compromissos'],
  ].forEach(([grupo, rot, plural]) => Sis.usosCli.push((id) => ({ n: doCliente(id)[grupo].length, rot, plural })));
})();
