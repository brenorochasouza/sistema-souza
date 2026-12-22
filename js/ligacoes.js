'use strict';
/* =========================================================
   Ligações: o que existe de cada serviço e de cada cliente em
   todos os módulos (orçamento, contrato, boletos, notas, obra,
   diário, Área do cliente, fiscalização, renovação e agenda).
   Nada é gravado aqui: o índice é montado a partir dos próprios
   registros e refeito só quando algum deles muda.
   ========================================================= */
(function () {
  const { store } = Sis;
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

  Sis.ligacoes = { doServico, doCliente, avisosServico, boletoAberto: ABERTO };

  // onde o cliente aparece (um cliente em uso não sai do cadastro)
  [['servicos', 'serviço', 'serviços'], ['orcamentos', 'orçamento', 'orçamentos'], ['contratos', 'contrato', 'contratos'], ['boletos', 'boleto', 'boletos'], ['notas', 'nota fiscal', 'notas fiscais'],
    ['obras', 'obra', 'obras'], ['diarios', 'obra no Diário', 'obras no Diário'], ['fiscal', 'obra fiscalizada', 'obras fiscalizadas'], ['area', 'cadastro na Área do cliente', 'cadastros na Área do cliente'],
    ['laudos', 'laudo recorrente', 'laudos recorrentes'], ['eventos', 'compromisso', 'compromissos'],
  ].forEach(([grupo, rot, plural]) => Sis.usosCli.push((id) => ({ n: doCliente(id)[grupo].length, rot, plural })));
})();
