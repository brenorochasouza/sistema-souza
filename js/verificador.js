'use strict';
/* =========================================================
   Verificar o sistema: confere os módulos uns com os outros e
   mostra o que está solto, repetido ou diferente. Nada muda
   sozinho: cada acerto é um botão.
   Endereço: #/configuracoes/verificar
   ========================================================= */
(function () {
  const { $$, esc, norm, brl, dataBR, hojeISO } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const rdo = () => { const B = window.RDOB; return B && B.store && B.pronto && B.pronto() && B.conectado() && B.perfil() === 'master' ? B.store : null; };
  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const C = () => Sis.comercial, L = () => Sis.ligacoes;
  const nomeCli = (id) => clientes.rotulo(id) || 'Sem cliente';
  const regs = (R, t, tipo) => R.lista(t, tipo).map((r) => Object.assign({ id: r.id }, r.dados));

  /* ---------------- apoio ---------------- */
  const COMUNS = new Set(['condominio', 'edificio', 'residencial', 'edf', 'cond', 'ed', 'dos', 'das', 'para', 'com', 'obra', 'servico', 'laudo', '2024', '2025', '2026', '2027']);
  const palavras = (s) => norm(s).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((p) => p.length > 2 && !COMUNS.has(p));
  /** Entre os serviços do cliente, o que mais combina com o texto (ou o único). */
  function melhor(svs, texto) {
    const ps = new Set(palavras(texto));
    const n = svs.map((s) => ({ s, n: palavras(s.tipo).filter((p) => ps.has(p)).length })).sort((a, b) => b.n - a.n);
    if (!n.length) return null;
    if (n.length === 1) return { s: n[0].s, certo: n[0].n > 0 };
    return n[0].n && n[0].n > n[1].n ? { s: n[0].s, certo: true } : null;
  }
  function escolherServico(svs, titulo, aoEscolher) {
    ui.abrirModal({
      titulo: 'Ligar a qual serviço?', sub: esc(titulo),
      corpo: `<div class="lg-ops">${svs.map((s, i) => `<label class="r-perfil"><input type="radio" name="sv" value="${esc(s.id)}" ${i ? '' : 'checked'}><span><b>${esc(s.tipo || 'Serviço')}</b><small>${esc(nomeCli(s.clienteId))}${s.aprovadoEm ? `, aprovado em ${dataBR(String(s.aprovadoEm).slice(0, 10))}` : ''}</small></span></label>`).join('')}</div>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Ligar', classe: 'primary', acao: (m) => { const v = (m.el.querySelector('[name=sv]:checked') || {}).value; if (!v) return; m.fechar(); aoEscolher(v); } }],
    });
  }
  /** Botões de ligar: um clique quando há um serviço que combina, e a lista quando há mais de um. */
  function ligarA(svs, texto, titulo, gravar) {
    const m = melhor(svs, texto), out = [], feito = (sid) => { gravar(sid); ui.toast('Ligado.'); Sis.desenhar(true); };
    if (m) out.push([`Ligar a "${m.s.tipo}"`, () => feito(m.s.id)]);
    if (svs.length > 1 || !m) out.push([m ? 'Outro' : 'Escolher', () => escolherServico(svs, titulo, feito)]);
    return { acoes: out, par: m ? { sid: m.s.id, tipo: m.s.tipo, certo: m.certo, gravar } : null };
  }
  /** Liga de uma vez os que têm um serviço que combina. Você confere a lista antes, e dá para desfazer. */
  function ligarVarios(itens) {
    const vistos = new Set(), l = itens.filter((x) => x.par).sort((p, q) => q.par.certo - p.par.certo).map((x) => { const on = x.par.certo && !vistos.has(x.par.sid); if (on) vistos.add(x.par.sid); return { x, on }; }).sort((p, q) => q.on - p.on);
    ui.abrirModal({
      titulo: 'Ligar de uma vez', largo: true, sub: 'Já vêm marcados os que combinam pelo nome do serviço. Confira e desmarque o que não for.',
      corpo: `<div class="vs-varios">${l.map(({ x, on }, i) => `<label class="chk"><input type="checkbox" value="${i}" ${on ? 'checked' : ''}> <span><b>${esc(x.nomeReg || x.tit)}</b><small>${esc(x.tit === (x.nomeReg || x.tit) ? x.sub : x.tit)}</small></span><em>${esc(x.par.tipo)}</em></label>`).join('')}</div>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Ligar os marcados', classe: 'primary', acao: (m) => {
        const sel = $$('input:checked', m.el).map((c) => l[+c.value].x);
        if (!sel.length) { ui.toast('Marque ao menos um.'); return; }
        m.fechar(); sel.forEach((x) => x.par.gravar(x.par.sid));
        ui.toast(`${pl(sel.length, 'registro ligado', 'registros ligados')}.`, '', { rot: 'Desfazer', fn: () => { sel.forEach((x) => x.par.gravar('')); ui.toast('Pronto, voltou como estava.'); Sis.desenhar(true); } });
        Sis.desenhar(true);
      } }],
    });
  }
  const gravarCampos = (t, id, campos) => { const r = store.get(t, id); if (r) store.salvar(t, id, r.tipo, Object.assign({}, r.dados, campos), r.grupo); };
  const gravarObra = (id, campos) => { const r = store.get('obras', id); if (r) store.salvar('obras', id, 'obra', Object.assign({}, r.dados, { obra: Object.assign({}, r.dados.obra, campos) }), r.grupo); };
  const gravarRdo = (t, id, campos) => { const R = rdo(), r = R && R.get(t, id); if (r) R.salvar(t, id, r.tipo, Object.assign({}, r.dados, campos), r.grupo); };
  const parcela = (ref) => { const s = ref && C().servico(ref.sid), ps = (s && s.contrato && s.contrato.parcelas) || [], i = ps.findIndex((p) => p.id === ref.pid); return i < 0 ? null : { s, p: ps[i], i }; };
  const parcelas = () => C().servicos().filter((s) => s.etapa === 'aprovado' && s.contrato).flatMap((s) => (s.contrato.parcelas || []).map((p, i) => ({ s, p, i })));

  /* ---------------- dinheiro ---------------- */
  const PAGO = (b) => ['RECEBIDO', 'MARCADO_RECEBIDO'].includes(b.situacao);
  const boletos = () => store.dados('comercial', 'boleto');
  const baixa = (b, x) => C().marcarParcela(x.s.id, x.i, true, { data: String(b.dataSituacao || hojeISO()).slice(0, 10), valor: b.valorRecebido || b.valor });
  const DINHEIRO = [
    { id: 'pago', nome: 'Boleto pago com a parcela ainda em aberto', dica: 'O dinheiro entrou, mas a parcela continua como a receber.', todos: ['Dar baixa em todas', (l) => l.forEach((x) => x.fazer())],
      fn: () => boletos().filter((b) => PAGO(b) && b.ref).map((b) => ({ b, x: parcela(b.ref) })).filter((o) => o.x && !o.x.p.pago).map(({ b, x }) => ({ tit: nomeCli(x.s.clienteId), sub: `${x.p.desc}, ${brl(b.valor)}, pago em ${dataBR(String(b.dataSituacao || '').slice(0, 10))}`, rota: `#/clientes?s=${x.s.id}`, fazer: () => baixa(b, x), acoes: [['Dar baixa', () => { baixa(b, x); ui.toast('Parcela recebida.'); Sis.desenhar(true); }]] })) },
    { id: 'aberto', nome: 'Parcela recebida com boleto aberto no banco', dica: 'O cliente ainda consegue pagar de novo. Cancele o boleto.',
      fn: () => boletos().filter((b) => b.ref && L().boletoAberto(b)).map((b) => ({ b, x: parcela(b.ref) })).filter((o) => o.x && o.x.p.pago).map(({ b, x }) => ({ tit: nomeCli(x.s.clienteId), sub: `${x.p.desc}, ${brl(b.valor)}, vence em ${dataBR(b.vencimento)}`, rota: '#/cobranca?aba=boletos', acoes: [['Cancelar o boleto', async () => { if (await Sis.cobranca.cancelar(b.id, { perguntar: true })) Sis.desenhar(true); }]] })) },
    { id: 'duplo', nome: 'Dois boletos abertos para a mesma parcela', dica: 'Só um deveria valer.',
      fn: () => { const m = new Map(); boletos().filter((b) => b.ref && L().boletoAberto(b)).forEach((b) => { const k = b.ref.sid + '|' + b.ref.pid; if (!m.has(k)) m.set(k, []); m.get(k).push(b); }); return [...m.values()].filter((l) => l.length > 1).flatMap((l) => l.sort((a, b) => String(b.emitidoEm).localeCompare(String(a.emitidoEm))).slice(1).map((b) => ({ tit: nomeCli(b.clienteId), sub: `O mais antigo: ${brl(b.valor)}, vence em ${dataBR(b.vencimento)}`, rota: '#/cobranca?aba=boletos', acoes: [['Cancelar este', async () => { if (await Sis.cobranca.cancelar(b.id, { perguntar: true })) Sis.desenhar(true); }]] }))); } },
    { id: 'solto', nome: 'Boleto de uma parcela que não existe mais', dica: 'A parcela foi refeita ou o serviço, excluído. Quando for pago, não dá baixa em nada.',
      fn: () => boletos().filter((b) => b.ref && (PAGO(b) || L().boletoAberto(b)) && !parcela(b.ref)).map((b) => {
        const ps = parcelas().filter((x) => x.s.clienteId === b.clienteId && !x.p.pago), igual = ps.filter((x) => Math.abs(x.p.valor - b.valor) < 0.01);
        const lig = (x) => { gravarCampos('comercial', b.id, { ref: { sid: x.s.id, pid: x.p.id } }); if (PAGO(b)) baixa(b, x); ui.toast(PAGO(b) ? 'Ligado, e a parcela está como recebida.' : 'Ligado à parcela.'); Sis.desenhar(true); };
        return { tit: nomeCli(b.clienteId), sub: `${brl(b.valor)}, ${PAGO(b) ? 'pago' : `vence em ${dataBR(b.vencimento)}`}${b.descricao ? `, ${b.descricao}` : ''}`, rota: `#/cobranca?aba=boletos&f=${PAGO(b) ? 'pagos' : 'abertos'}`, acoes: [...(igual.length === 1 ? [[`Ligar a ${igual[0].p.desc}`, () => lig(igual[0])]] : []), ['Deixar avulso', () => { gravarCampos('comercial', b.id, { ref: null }); ui.toast('O boleto ficou avulso.'); Sis.desenhar(true); }]] };
      }) },
    { id: 'soma', nome: 'Parcelas que não somam o valor do contrato', dica: 'O contrato foi registrado com um valor e as parcelas somam outro.',
      fn: () => C().servicos().filter((s) => s.etapa === 'aprovado' && s.contrato && !s.contrato.pendente && s.contrato.forma !== 'medicao' && (s.contrato.parcelas || []).length && Number(s.contrato.valor) > 0).map((s) => ({ s, soma: s.contrato.parcelas.reduce((t, p) => t + (Number(p.valor) || 0), 0) })).filter((o) => Math.abs(o.soma - Number(o.s.contrato.valor)) > 0.05)
        .map(({ s, soma }) => ({ tit: nomeCli(s.clienteId), sub: `${s.tipo}: contrato de ${brl(Number(s.contrato.valor))}, parcelas somam ${brl(soma)}`, rota: `#/clientes?s=${s.id}`, acoes: [['Ver as parcelas', () => { location.hash = `#/clientes?s=${s.id}`; }], [`Usar ${brl(soma)}`, () => { C().alterar(s.id, { contrato: Object.assign({}, C().servico(s.id).contrato, { valor: Math.round(soma * 100) / 100 }) }); ui.toast('Valor do contrato acertado.'); Sis.desenhar(true); }]] })) },
    { id: 'semforma', nome: 'Contratado sem forma de pagamento', dica: 'Sem as parcelas, não entra nos recebimentos nem nos avisos.',
      fn: () => C().servicos().filter((s) => s.etapa === 'aprovado' && (!s.contrato || s.contrato.pendente)).map((s) => ({ tit: nomeCli(s.clienteId), sub: `${s.tipo}${s.contrato && Number(s.contrato.valor) ? `, ${brl(Number(s.contrato.valor))}` : ''}`, rota: `#/clientes?s=${s.id}`, acoes: [['Definir o pagamento', () => C().registrarContrato(s.id)]] })) },
  ];

  /* ---------------- ligações ---------------- */
  /** Registros que apontam para algo que não existe mais. */
  function quebradas() {
    const out = [], R = rdo(), serv = (id) => !!(id && C().servico(id)), cli = (id) => !!(id && clientes.get(id));
    const por = (tit, sub, rota, fn) => out.push({ tit, sub, rota, fazer: fn, acoes: [['Desligar', () => { fn(); ui.toast('Pronto. O registro continua no módulo dele.'); Sis.desenhar(true); }]] });
    store.lista('orcamentos', 'orcamento').forEach((r) => { const d = r.dados, t = `Orçamento ${d.codigo || d.titulo || ''}`; if (d.servicoId && !serv(d.servicoId)) por(t, 'Ligado a um serviço excluído', `#/orcamentos/${r.id}`, () => Sis.orcamentos.ligar(r.id, '')); if (d.clienteId && !cli(d.clienteId)) por(t, 'O cliente não existe mais no cadastro', `#/orcamentos/${r.id}`, () => gravarCampos('orcamentos', r.id, { clienteId: '' })); });
    store.lista('obras', 'obra').forEach((r) => { const o = r.dados.obra || {}, t = `Obra ${o.nome || ''}`; if (o.servicoId && !serv(o.servicoId)) por(t, 'Ligada a um serviço excluído', `#/obras/${r.id}/painel`, () => gravarObra(r.id, { servicoId: '', receitasContrato: false })); if (o.clienteId && !cli(o.clienteId)) por(t, 'O cliente não existe mais no cadastro', `#/obras/${r.id}/obra`, () => gravarObra(r.id, { clienteId: '' })); });
    regs(store, 'comercial', 'contrato').forEach((c) => { if (c.sid && !serv(c.sid)) por(`Contrato ${c.codigo || ''}`, 'O serviço foi excluído de Clientes', `#/contratos/${c.id}`, () => gravarCampos('comercial', c.id, { sid: '' })); });
    regs(store, 'comercial', 'laudo').forEach((l) => { if (l.contrato && l.contrato.origem === 'comercial' && !serv(l.contrato.id)) por(`Renovação: ${l.tipo}`, 'O serviço da renovação foi excluído', '#/renovacoes', () => gravarCampos('comercial', l.id, { contrato: null, situacao: l.situacao === 'contratado' ? 'ativo' : l.situacao })); });
    regs(store, 'agenda', 'evento').forEach((e) => { if (e.clienteId && !cli(e.clienteId)) por(e.titulo || 'Compromisso', `Compromisso de ${dataBR(e.data)}: o cliente não existe mais`, `#/agenda?d=${e.data}`, () => gravarCampos('agenda', e.id, { clienteId: '' })); });
    if (R) {
      regs(R, 'obras', 'obra').forEach((o) => { if (o.servicoId && !serv(o.servicoId)) por(`Diário: ${o.nome || ''}`, 'Ligado a um serviço excluído', `#/rdo/${o.id}`, () => gravarRdo('obras', o.id, { servicoId: '' })); if (o.clienteId && !cli(o.clienteId)) por(`Diário: ${o.nome || ''}`, 'O cliente não existe mais no cadastro', `#/rdo/${o.id}`, () => gravarRdo('obras', o.id, { clienteId: '' })); });
      regs(R, 'ocorrencias', 'obra').forEach((o) => { if (o.servicoId && !serv(o.servicoId)) por(`Fiscalização: ${o.nome || ''}`, 'Ligada a um serviço excluído', `#/fiscalizacao/${o.id}`, () => gravarRdo('ocorrencias', o.id, { servicoId: '' })); });
      R.lista('portal', 'servico').forEach((r) => { if (r.dados.contratoId && !serv(r.dados.contratoId)) por(`Área do cliente: ${r.dados.titulo || ''}`, 'O contrato ligado foi excluído de Clientes. Os pagamentos pararam de atualizar', `#/area/${r.grupo}`, () => gravarRdo('portal', r.id, { contratoId: '', financeiro: null })); });
      regs(R, 'portal', 'cliente').forEach((c) => { if (c.carteiraId && !cli(c.carteiraId)) por(`Área do cliente: ${c.nome}`, 'O cliente não existe mais no cadastro', `#/area/${c.id}`, () => gravarRdo('portal', c.id, { carteiraId: '' })); });
    }
    return out;
  }
  /** Orçamento e carteira contando histórias diferentes. */
  function situacoes() {
    const out = [];
    if (!Sis.orcamentos) return out;
    C().servicos().forEach((s) => {
      const os = Sis.orcamentos.doServico(s.id); if (!os.length) return;
      const ap = os.find((o) => o.status === 'aprovado'), rot = (o) => `${o.codigo ? o.codigo + ' · ' : ''}${brl(o.total)}`;
      if (s.etapa === 'aprovado' && !ap) { const o = os.find((x) => x.status !== 'recusado') || os[0]; out.push({ tit: nomeCli(s.clienteId), sub: `${s.tipo}: contratado em Clientes, orçamento ${rot(o)} ainda "${o.rot}"`, rota: `#/orcamentos/${o.id}`, fazer: () => Sis.orcamentos.porStatus(o.id, 'aprovado'), acoes: [['Marcar como aprovado', () => { Sis.orcamentos.porStatus(o.id, 'aprovado'); Sis.desenhar(true); }]] }); } else if (ap && s.etapa !== 'aprovado') out.push({ tit: nomeCli(s.clienteId), sub: `${s.tipo}: orçamento ${rot(ap)} aprovado, mas o serviço não está contratado em Clientes`, rota: `#/clientes?s=${s.id}`, acoes: [['Registrar o contrato', () => C().registrarContrato(s.id, ap.id)]] });
    });
    return out;
  }
  const LIGACOES = [
    { id: 'quebradas', nome: 'Ligações com algo que foi excluído', dica: 'O registro aponta para um serviço ou cliente que não existe mais.', todos: ['Desligar todas', (l) => l.forEach((x) => x.fazer())], fn: quebradas },
    { id: 'situacoes', nome: 'Orçamento e Clientes com situações diferentes', dica: 'Um diz aprovado e o outro não.', todos: ['Marcar os contratados como aprovados', (l) => l.forEach((x) => { if (x.fazer) x.fazer(); })], fn: situacoes },
    { id: 'orcs', nome: 'Orçamentos sem serviço ligado', dica: 'Ligado, o valor vai para o contrato e a situação anda junto nos dois lugares.', leve: true,
      fn: () => (Sis.orcamentos ? store.lista('orcamentos', 'orcamento').filter((r) => !r.dados.servicoId && r.dados.clienteId && r.dados.status !== 'recusado').map((r) => ({ r, svs: C().servicos().filter((s) => s.clienteId === r.dados.clienteId && s.etapa !== 'recusado' && !L().doServico(s.id).orcamentos.length) })).filter((o) => o.svs.length)
        .map(({ r, svs }) => ({ tit: nomeCli(r.dados.clienteId), sub: `${r.dados.codigo ? r.dados.codigo + ' · ' : ''}${r.dados.titulo || ''}`, nomeReg: `${r.dados.codigo ? r.dados.codigo + ' · ' : ''}${r.dados.titulo || ''}`, rota: `#/orcamentos/${r.id}`, ...ligarA(svs, `${r.dados.titulo} ${r.dados.codigo}`, r.dados.titulo || '', (sid) => Sis.orcamentos.ligar(r.id, sid)) })) : []) },
    { id: 'obras', nome: 'Obras sem serviço ligado', dica: 'Ligada, a obra pode receber as parcelas do contrato como receitas.', leve: true,
      fn: () => store.lista('obras', 'obra').filter((r) => { const o = r.dados.obra || {}; return !o.servicoId && o.clienteId; }).map((r) => ({ r, o: r.dados.obra, svs: C().servicos().filter((s) => s.clienteId === r.dados.obra.clienteId && s.etapa === 'aprovado' && !L().doServico(s.id).obras.length) })).filter((x) => x.svs.length)
        .map(({ r, o, svs }) => ({ tit: o.nome || 'Obra', sub: nomeCli(o.clienteId), rota: `#/obras/${r.id}/painel`, ...ligarA(svs, o.nome, o.nome, (sid) => gravarObra(r.id, { servicoId: sid })) })) },
    { id: 'diarios', nome: 'Obras do Diário sem serviço ligado', dica: 'Ligada, aparece junto do contrato e da ficha do cliente.', leve: true,
      fn: () => { const R = rdo(); return R ? regs(R, 'obras', 'obra').filter((o) => !o.servicoId && o.clienteId).map((o) => ({ o, svs: C().servicos().filter((s) => s.clienteId === o.clienteId && s.etapa === 'aprovado' && !L().doServico(s.id).diarios.length) })).filter((x) => x.svs.length).map(({ o, svs }) => ({ tit: o.nome || 'Obra', sub: nomeCli(o.clienteId), rota: `#/rdo/${o.id}`, ...ligarA(svs, `${o.nome} ${o.objeto || ''}`, o.nome, (sid) => gravarRdo('obras', o.id, { servicoId: sid })) })) : []; } },
    { id: 'areacli', nome: 'Clientes da Área do cliente fora do cadastro', dica: 'Sem essa ligação, os pagamentos e a ficha não enxergam a Área do cliente.',
      fn: () => { const R = rdo(); return R ? regs(R, 'portal', 'cliente').filter((c) => !c.carteiraId).map((c) => { const x = clientes.porNumero(c.numero) || clientes.porNome(c.nome); return { tit: `${c.numero ? c.numero + '. ' : ''}${c.nome}`, sub: 'Área do cliente', rota: `#/area/${c.id}`, acoes: x ? [[`Ligar a "${x.nome}"`, () => { gravarRdo('portal', c.id, { carteiraId: x.id }); ui.toast('Ligado.'); Sis.desenhar(true); }]] : [['Escolher', () => Sis.acoes['ac-cli-editar']({ dataset: { id: c.id } })]] }; }) : []; } },
    { id: 'areasv', nome: 'Serviços da Área do cliente sem o contrato ligado', dica: 'Com o contrato ligado, o cliente vê os pagamentos, que atualizam sozinhos.', leve: true,
      fn: () => { const R = rdo(); if (!R) return []; const area = new Map(regs(R, 'portal', 'cliente').map((c) => [c.id, c.carteiraId])); return R.lista('portal', 'servico').filter((r) => !r.dados.contratoId && area.get(r.grupo)).map((r) => ({ r, svs: C().servicos().filter((s) => s.clienteId === area.get(r.grupo) && s.etapa === 'aprovado' && !L().doServico(s.id).areaServicos.length) })).filter((x) => x.svs.length)
        .map(({ r, svs }) => ({ tit: r.dados.titulo || 'Serviço', sub: nomeCli(area.get(r.grupo)), rota: `#/area/${r.grupo}`, ...ligarA(svs, `${r.dados.titulo} ${r.dados.tipoNome || ''}`, r.dados.titulo || '', (sid) => (sid ? Sis.areaCliente.ligarContrato(r.id, sid) : gravarRdo('portal', r.id, { contratoId: '', financeiro: null }))) })); } },
    { id: 'pdf', nome: 'Contratos assinados sem o link do PDF', dica: 'Com o link do Drive, o contrato aparece para o cliente na Área do cliente.', leve: true,
      fn: () => regs(store, 'comercial', 'contrato').filter((c) => c.situacao === 'assinado' && !c.linkAssinado).map((c) => ({ tit: `${c.codigo || 'Contrato'} · ${clientes.nome(c.clienteId) || (c.contratante || {}).nome || ''}`, sub: `Assinado em ${dataBR(c.assinadoEm)}`, rota: `#/contratos/${c.id}`, acoes: [['Colar o link', () => { location.hash = `#/contratos/${c.id}`; }]] })) },
  ];

  /* ---------------- cadastro ---------------- */
  const simples = (n) => norm(n).replace(/[^a-z0-9 ]/g, ' ').split(' ').filter((p) => p && !['condominio', 'cond', 'edificio', 'edf', 'edif', 'ed', 'residencial', 'res', 'de', 'do', 'da', 'dos', 'das', 'o', 'a'].includes(p)).join(' ');
  /** Grupos de clientes que parecem ser o mesmo: mesmo CNPJ, mesmo nº da pasta ou mesmo nome sem "Condomínio", "Edf." etc. */
  function repetidos() {
    const l = clientes.lista(), pai = new Map(l.map((c) => [c.id, c.id])), raiz = (x) => { while (pai.get(x) !== x) x = pai.get(x); return x; };
    const por = new Map(), junta = (k, c, motivo) => { if (!k) return; if (por.has(k)) { const a = por.get(k); pai.set(raiz(c.id), raiz(a.id)); motivos.set(c.id, motivo); } else por.set(k, c); }, motivos = new Map();
    l.forEach((c) => { const doc = String((c.fiscal || {}).doc || '').replace(/\D/g, ''); junta(doc.length > 10 ? 'd' + doc : '', c, 'mesmo CNPJ'); junta(c.numero ? 'n' + c.numero : '', c, 'mesmo número da pasta'); const s = simples(c.nome); junta(s.length > 3 ? 's' + s : '', c, 'nome igual'); });
    const g = new Map(); l.forEach((c) => { const r = raiz(c.id); if (!g.has(r)) g.set(r, []); g.get(r).push(c); });
    return [...g.values()].filter((x) => x.length > 1).map((x) => ({ l: x, motivo: x.map((c) => motivos.get(c.id)).find(Boolean) }));
  }
  const usosDe = (id) => clientes.usos(id).reduce((t, u) => t + u.n, 0);
  /** Passa tudo de um cliente para outro e tira o repetido do cadastro. Dá para desfazer. */
  function juntar(fica, sai) {
    const R = rdo(), a = clientes.get(fica), b = clientes.get(sai), antes = [], S2 = [[store, 'S'], ...(R ? [[R, 'R']] : [])];
    if (!a || !b || fica === sai) return;
    const troca = (st, t, r, dados) => { antes.push([st, t, Object.assign({}, r)]); st.gravar(t, [{ id: r.id, tipo: r.tipo, grupo: r.grupo === sai ? fica : r.grupo, dados, excluido: false }]); };
    ['comercial', 'agenda', 'orcamentos'].forEach((t) => store.lista(t).forEach((r) => { if (r.dados.clienteId === sai) troca(store, t, r, Object.assign({}, r.dados, { clienteId: fica })); }));
    store.lista('obras', 'obra').forEach((r) => { if ((r.dados.obra || {}).clienteId === sai) troca(store, 'obras', r, Object.assign({}, r.dados, { obra: Object.assign({}, r.dados.obra, { clienteId: fica }) })); });
    if (R) {
      ['obras', 'ocorrencias'].forEach((t) => R.lista(t, 'obra').forEach((r) => { if (r.dados.clienteId === sai) troca(R, t, r, Object.assign({}, r.dados, { clienteId: fica })); }));
      R.lista('portal', 'cliente').forEach((r) => { if (r.dados.carteiraId === sai) troca(R, 'portal', r, Object.assign({}, r.dados, { carteiraId: fica })); });
    }
    // o cadastro que fica completa só o que está vazio nele
    const n = Sis.cadastro.normal, fa = n(a.fiscal || {}), fb = n(b.fiscal || {}), cheio = (x, y) => { const o = Object.assign({}, x); Object.keys(y || {}).forEach((k) => { if (y[k] && typeof y[k] === 'object') o[k] = cheio(o[k] || {}, y[k]); else if (!o[k] && y[k]) o[k] = y[k]; }); return o; };
    const ra = store.get('clientes', fica), rb = store.get('clientes', sai);
    antes.push([store, 'clientes', Object.assign({}, ra)], [store, 'clientes', Object.assign({}, rb)]);
    const campos = { endereco: a.endereco || b.endereco || '', numero: a.numero || b.numero || '', obs: [a.obs, b.obs].filter(Boolean).join('\n') };
    if (!Sis.cadastro.vazio(fa) || !Sis.cadastro.vazio(fb)) campos.fiscal = cheio(fa, fb);
    store.salvar('clientes', fica, 'cliente', Object.assign({}, ra.dados, campos), ra.grupo);
    store.excluir('clientes', sai);
    void S2;
    ui.toast(`${b.nome} foi juntado a ${a.nome}.`, '', { rot: 'Desfazer', fn: () => { antes.forEach(([st, t, r]) => st.gravar(t, [Object.assign({}, r, { atualizado_em: null, excluido: false })])); ui.toast('Pronto, voltou como estava.'); Sis.desenhar(true); } });
    Sis.desenhar(true);
  }
  async function perguntarJuntar(l) {
    // fica o mais completo: com número da pasta, CNPJ e mais registros
    const peso = (c) => usosDe(c.id) + (c.numero ? 50 : 0) + ((c.fiscal || {}).doc ? 30 : 0);
    const o = l.slice().sort((x, y) => peso(y) - peso(x)), fica = o[0], sai = o[1], n = usosDe(sai.id);
    const v = await ui.escolher({ titulo: 'Juntar os dois cadastros?', msg: `Os registros de um passam para o outro e o repetido sai do cadastro.\n\n1. ${clientes.rotulo(fica.id)}: ${pl(usosDe(fica.id), 'registro', 'registros')}${fica.endereco ? `, ${fica.endereco}` : ''}\n2. ${clientes.rotulo(sai.id)}: ${pl(n, 'registro', 'registros')}${sai.endereco ? `, ${sai.endereco}` : ''}`, opcoes: [{ rot: 'Fica o 1', v: 1, primario: true }, { rot: 'Fica o 2', v: 2 }] });
    if (v === 1) juntar(fica.id, sai.id); if (v === 2) juntar(sai.id, fica.id);
  }
  const ignorados = () => Sis.util.kvLocal.get('vs-diferentes', []);
  const CADASTRO = [
    { id: 'repetidos', nome: 'Clientes que parecem repetidos', dica: 'Cliente em dobro divide o histórico. Juntar passa tudo para um só.',
      fn: () => repetidos().filter((g) => !ignorados().includes(g.l.map((c) => c.id).sort().join())).map((g) => ({ tit: g.l.map((c) => clientes.rotulo(c.id)).join('  e  '), sub: `${g.motivo ? g.motivo.charAt(0).toUpperCase() + g.motivo.slice(1) : 'Parecidos'}. ${g.l.map((c) => pl(usosDe(c.id), 'registro', 'registros')).join(' e ')}`, rota: `#/clientes/ficha/${g.l[0].id}`, acoes: [['Juntar', () => perguntarJuntar(g.l)], ['São diferentes', () => { Sis.util.kvLocal.set('vs-diferentes', ignorados().concat(g.l.map((c) => c.id).sort().join())); Sis.desenhar(true); }]] })) },
    { id: 'doc', nome: 'CNPJ ou CPF que não confere', dica: 'A nota fiscal e o boleto recusam.',
      fn: () => clientes.lista().filter((c) => (c.fiscal || {}).doc && Sis.cobranca && !Sis.cobranca.docValido(c.fiscal.doc)).map((c) => ({ tit: clientes.rotulo(c.id), sub: Sis.cadastro.docFmt(c.fiscal.doc), rota: `#/clientes/ficha/${c.id}`, acoes: [['Corrigir', () => Sis.editarCliente(c.id, () => Sis.desenhar(true))]] })) },
    { id: 'falta', nome: 'Clientes com contrato e cadastro incompleto', dica: 'Faltam dados usados na nota fiscal, no boleto, no contrato e no WhatsApp.', leve: true,
      fn: () => { const ids = new Set(C().servicos().filter((s) => s.etapa === 'aprovado' && !C().quitado(s)).map((s) => s.clienteId)); return clientes.lista().filter((c) => ids.has(c.id)).map((c) => { const f = clientes.dados(c.id); return { c, falta: [!f.doc && 'CNPJ', !(f.end.logradouro && f.end.cep) && 'endereço com CEP', !f.rep.nome && 'síndico', !f.fone && 'telefone'].filter(Boolean) }; }).filter((x) => x.falta.length).map(({ c, falta }) => ({ tit: clientes.rotulo(c.id), sub: `Falta ${falta.join(', ')}`, rota: `#/clientes/ficha/${c.id}`, acoes: [['Completar', () => Sis.editarCliente(c.id, () => Sis.desenhar(true))]] })); } },
  ];

  /* ---------------- sistema ---------------- */
  const SISTEMA = [
    { id: 'sync', nome: 'Sincronização', dica: '',
      fn: () => { const i = Sis.sync.info(), out = []; if (i.erro) out.push({ tit: 'A última sincronização falhou', sub: String(i.erro).slice(0, 160), rota: '#/configuracoes', acoes: [['Tentar de novo', async () => { await Sis.sync.agora(); Sis.desenhar(true); }]] }); if (i.ausentes && i.ausentes.length) out.push({ tit: `Falta criar no Supabase: ${i.ausentes.join(', ')}`, sub: 'Enquanto isso, os dados ficam só neste aparelho', rota: '#/configuracoes', acoes: [] }); return out; } },
    { id: 'diario', nome: 'Diário, Área do cliente e Fiscalização', dica: '',
      fn: () => { const B = window.RDOB; return B && B.projetoFixo && B.projetoFixo() && !rdo() ? [{ tit: 'Não conectado neste aparelho', sub: 'As conferências desses módulos ficaram de fora', rota: '#/rdo', acoes: [['Conectar', () => { location.hash = '#/rdo'; }]] }] : []; } },
    { id: 'backup', nome: 'Backup automático', dica: '',
      fn: () => { const k = window.SisBackup ? SisBackup.situacao() : null; if (!k || !k.disponivel) return []; if (!k.tem) return [{ tit: 'Este computador não tem a pasta de backup escolhida', sub: 'Escolha a pasta do Google Drive uma vez e a cópia passa a ser automática', rota: '#/configuracoes', acoes: [['Escolher a pasta', () => Sis.acoes['cfg-pasta']()]] }]; return k.status !== 'ok' && (k.dias === null || k.dias >= 3) ? [{ tit: k.dias === null ? 'O backup ainda não rodou neste computador' : `Último backup há ${k.dias} dias`, sub: 'O navegador pede a permissão da pasta de novo', rota: '#/configuracoes', acoes: [['Fazer backup agora', () => Sis.acoes['cfg-bkp']()]] }] : []; } },
  ];
  SISTEMA.push({ id: 'erros', nome: 'Erros neste aparelho', dica: 'Copie o diagnóstico e cole na conversa: ele mostra onde foi, sem dados de clientes.',
    fn: () => { const lim = Date.now() - 7 * 86400000, l = Sis.util.kvLocal.get('erros', []).filter((x) => Date.parse(x.em) > lim), n = l.reduce((t, x) => t + (x.n || 1), 0); return l.length ? [{ tit: `${pl(n, 'erro', 'erros')} nos últimos 7 dias`, sub: l[0].msg, acoes: [['Copiar diagnóstico', () => Sis.acoes['sis-diagnostico']()], ['Limpar', () => { Sis.util.kvLocal.set('erros', []); Sis.desenhar(true); }]] }] : []; } });
  const GRUPOS = [['Dinheiro', 'dinheiro', DINHEIRO], ['Ligações entre os módulos', 'vinculo', LIGACOES], ['Cadastro de clientes', 'clientes', CADASTRO], ['Sistema', 'nuvem', SISTEMA]];
  const rodar = (c) => { try { return c.fn(); } catch (e) { console.error(e); return [{ tit: 'Não consegui fazer esta conferência', sub: e.message, acoes: [] }]; } };

  /* ---------------- espaço ---------------- */
  const NOMES = { clientes: 'Clientes', comercial: 'Serviços, contratos, boletos e notas', agenda: 'Agenda e tarefas', obras: 'Obras: custos e receitas', orcamentos: 'Orçamentos', diarios: 'Diários', aprovacoes: 'Aprovações dos diários', portal: 'Área do cliente', ocorrencias: 'Fiscalização' };
  const tam = (b) => (!b ? '0 KB' : b >= 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024)).toLocaleString('pt-BR')} KB`);
  function espaco() {
    const R = rdo(), bloco = (nome, st) => { const l = st.tamanhos(), t = l.reduce((s, x) => s + x.bytes, 0); return `<div class="vs-esp"><h4>${esc(nome)}<span class="n">${tam(t)}</span></h4>${l.sort((a, b) => b.bytes - a.bytes).map((x) => `<div class="vs-e"><span>${esc(st !== store && x.t === 'obras' ? 'Obras do Diário e modelos' : NOMES[x.t] || x.t)}</span><small class="n">${pl(x.n, 'registro', 'registros')}</small><b class="n">${tam(x.bytes)}</b><i style="width:${t ? Math.max(1, (x.bytes / t) * 100) : 0}%"></i></div>`).join('')}</div>`; };
    const velhos = store.excluidosAntigos(30);
    return `<section class="card vs-g"><div class="hd"><div><h3>${icone('nuvem')}Espaço no Supabase</h3><p>Tamanho aproximado dos registros. As fotos ficam no seu Google Drive e não entram aqui.</p></div></div><div class="bd">
      ${bloco('Sistema', store)}${R ? bloco('Diário de obra, Área do cliente e Fiscalização', R) : ''}
      ${velhos.bytes > 20480 ? `<div class="vs-limpa"><p class="small">${pl(velhos.n, 'registro excluído', 'registros excluídos')} há mais de 30 dias ainda ${velhos.n === 1 ? 'guarda' : 'guardam'} o conteúdo (${tam(velhos.bytes)}).</p><button class="btn sm" data-a="vs-limpar">Liberar esse espaço</button></div>` : ''}</div></section>`;
  }
  Sis.acoes['vs-limpar'] = async () => {
    const v = store.excluidosAntigos(30);
    if (!(await ui.confirmar({ titulo: 'Liberar espaço?', msg: `Apaga de vez o conteúdo de ${pl(v.n, 'registro', 'registros')} que você já tinha excluído há mais de 30 dias (${tam(v.bytes)}). Não dá para desfazer.`, ok: 'Liberar espaço', perigo: true }))) return;
    store.esvaziar(v.ids); ui.toast('Pronto. O espaço é liberado no Supabase na próxima sincronização.'); Sis.desenhar(true);
  };

  /* ---------------- tela ---------------- */
  const MAX = 12, aberto = new Set();
  let atos = [];
  function render(el) {
    atos = [];
    const ato = (fn) => atos.push(fn) - 1;
    let ver = 0, sug = 0, nOk = 0;
    const blocos = GRUPOS.map(([nome, ic, l]) => {
      const rs = l.map((c) => ({ c, it: rodar(c) })), com = rs.filter((x) => x.it.length), ok = rs.filter((x) => !x.it.length);
      nOk += ok.length; com.forEach((x) => { if (x.c.leve) sug += x.it.length; else ver += x.it.length; });
      return `<section class="card vs-g"><div class="hd"><h3>${icone(ic)}${esc(nome)}</h3>${com.length ? '' : `<span class="chip ok">Em dia</span>`}</div><div class="bd">
        ${com.map(({ c, it }) => `<div class="vs-c ${c.leve ? 'leve' : ''}"><div class="vs-ch"><b>${esc(c.nome)}</b><span class="chip ${c.leve ? 'neutro' : 'atencao'}">${it.length}</span>${c.todos && it.length > 1 ? `<button class="btn sm" data-vs="${ato(async () => { if (await ui.confirmar({ titulo: c.todos[0] + '?', msg: `São ${it.length} registros.`, ok: c.todos[0] })) { c.todos[1](it); ui.toast('Pronto.'); Sis.desenhar(true); } })}">${esc(c.todos[0])}</button>` : ''}${it.filter((x) => x.par).length > 1 ? `<button class="btn sm" data-vs="${ato(() => ligarVarios(it))}">Ligar de uma vez</button>` : ''}</div>${c.dica ? `<p class="small muted">${esc(c.dica)}</p>` : ''}
          ${(aberto.has(c.id) ? it : it.slice(0, MAX)).map((x) => `<div class="lin vs-l">${x.rota ? `<a class="ini-tx ini-abre" href="${esc(x.rota)}">` : '<div class="ini-tx">'}<div class="tit">${esc(x.tit)}</div>${x.sub ? `<div class="sub">${esc(x.sub)}</div>` : ''}${x.rota ? '</a>' : '</div>'}<span class="vs-ac">${x.acoes.map(([rot, fn], i) => `<button class="btn sm ${i ? 'ghost' : ''}" data-vs="${ato(fn)}">${esc(rot)}</button>`).join('')}</span></div>`).join('')}
          ${it.length > MAX && !aberto.has(c.id) ? `<button class="btn sm ghost" data-vs="${ato(() => { aberto.add(c.id); Sis.desenhar(true); })}">Mostrar os ${it.length}</button>` : ''}</div>`).join('')}
        ${ok.length ? `<p class="vs-ok">${icone('check')}<span>${ok.map((x) => esc(x.c.nome)).join('; ')}</span></p>` : ''}</div></section>`;
    });
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/configuracoes" aria-label="Voltar para Configurações">${icone('esq')}</a><div class="tit"><b>Verificar o sistema</b><span>${ver || sug ? [ver && `${pl(ver, 'ponto', 'pontos')} para acertar`, sug && pl(sug, 'sugestão', 'sugestões'), `${pl(nOk, 'conferência', 'conferências')} em dia`].filter(Boolean).join(', ') : 'Tudo em dia'}</span></div><div class="actions"><button class="btn" data-vs="${ato(() => { Sis.desenhar(true); ui.toast('Conferido de novo.'); })}">${icone('repetir')}<span>Conferir de novo</span></button></div></div>
      <p class="small muted vs-intro">O sistema compara os módulos uns com os outros. Nada muda sozinho: cada acerto é um botão seu.</p>
      <div class="vs">${blocos.join('')}${espaco()}</div>`;
    $$('[data-vs]', el).forEach((b) => b.addEventListener('click', () => { const f = atos[+b.dataset.vs]; if (f) f(); }));
  }

  /** Problemas de dinheiro, para o Início avisar. */
  const dinheiro = store.memo(['comercial', 'clientes'], () => DINHEIRO.filter((c) => c.id !== 'semforma' && c.id !== 'soma').reduce((t, c) => t + rodar(c).length, 0));
  Sis.verificador = { render, dinheiro, juntar, repetidos };
})();
