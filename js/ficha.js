'use strict';
/* =========================================================
   Ficha do cliente: tudo o que existe de um cliente em todos os
   módulos, numa tela só, com as ações do dia a dia.
   Endereço: #/clientes/ficha/<id do cliente>
   ========================================================= */
(function () {
  const { $, esc, brl, dataBR, dataCurta, hojeISO, norm } = Sis.util;
  const { ui, icone, clientes } = Sis;
  const A = Sis.acoes;
  const est = { id: null, tudo: false };
  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const ETAPA = { agendar: ['Visita a marcar', 'neutro'], agendada: ['Visita marcada', 'info'], enviar: ['Orçamento a enviar', 'atencao'], aberto: ['Em aberto', 'info'], aprovado: ['Contratado', 'ok'], recusado: ['Recusado', 'neutro'] };
  const PESO = { aprovado: 0, aberto: 1, enviar: 2, agendada: 3, agendar: 4, recusado: 9 };

  function cartao(titulo, corpo, { rota = '', rotaTxt = 'Abrir', acao = '', cls = '' } = {}) {
    return `<section class="card fc-c ${cls}"><div class="hd"><div><h3>${esc(titulo)}</h3></div>${rota || acao ? `<div class="actions">${acao}${rota ? `<a class="fc-abrir" href="${esc(rota)}">${esc(rotaTxt)}</a>` : ''}</div>` : ''}</div><div class="bd">${corpo}</div></section>`;
  }
  const linha = ({ rota = '', tit, sub = '', dir = '', chip = null, extra = '' }) => `<div class="lin fc-l">${rota ? `<a class="ini-tx" href="${esc(rota)}">` : '<div class="ini-tx">'}<div class="tit">${esc(tit)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}${rota ? '</a>' : '</div>'}${chip ? `<span class="chip ${chip[1]}">${esc(chip[0])}</span>` : ''}${dir ? `<div class="dir n">${dir}</div>` : ''}${extra}</div>`;

  /** Acontecimentos do cliente em ordem, do mais novo para o mais antigo. */
  function historico(l) {
    const out = [], hoje = hojeISO();
    const por = (data, ic, txt, rota) => { const d = String(data || '').slice(0, 10); if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d <= hoje) out.push({ data: d, ic, txt, rota }); };
    l.servicos.forEach((s) => {
      const r = `#/clientes?s=${s.id}`;
      por(s.criadoEm, 'mais', `${s.tipo}: entrou na carteira`, r);
      if (s.dataVisita && s.etapa !== 'agendar') por(s.dataVisita, 'agenda', `Visita para ${s.tipo}`, r);
      if (s.etapa === 'aprovado') por(s.aprovadoEm, 'contrato', `${s.tipo}: contratado${s.contrato && !s.contrato.pendente ? `, ${brl(Sis.comercial.valorContrato(s))}` : ''}`, r);
      if (s.etapa === 'recusado') por(s.mudouEm, 'fechar', `${s.tipo}: recusado`, r);
      ((s.contrato && s.contrato.parcelas) || []).forEach((p) => { if (p.pago) por(p.dataPago, 'check', `Recebido ${brl(Sis.comercial.recebidoDe(p))}, ${p.desc} (${s.tipo})`, r); });
    });
    l.orcamentos.forEach((x) => { if (x.dados.status === 'enviado' || x.dados.status === 'aprovado') por(x.dados.statusEm || x.dados.data, 'orcamento', `Orçamento ${x.dados.codigo || x.dados.titulo || ''} ${x.dados.status === 'aprovado' ? 'aprovado' : 'enviado'}`, `#/orcamentos/${x.id}`); });
    l.contratos.forEach((c) => { if (c.situacao === 'assinado') por(c.assinadoEm, 'contrato', `Contrato ${c.codigo || ''} assinado`, `#/contratos/${c.id}`); });
    l.notas.forEach((n) => { if (n.situacao !== 'cancelada') por(n.emitidaEm, 'nota', `Nota fiscal ${n.numero || ''}, ${brl(n.valor)}`, '#/cobranca?aba=notas'); });
    l.laudos.forEach((x) => { por(x.entrega, 'repetir', `${x.tipo} entregue`, '#/renovacoes'); por(x.contatoEm, 'repetir', `Contato da renovação: ${x.tipo}`, '#/renovacoes'); });
    l.eventos.forEach((e) => por(e.data, 'agenda', e.titulo, `#/agenda?d=${e.data}`));
    return out.sort((a, b) => b.data.localeCompare(a.data));
  }

  function tela(el, cid) {
    const c = clientes.get(cid);
    if (!c) { el.innerHTML = '<div class="card"><div class="empty"><b>Cliente não encontrado</b><a href="#/clientes/cadastro">Ver o cadastro</a></div></div>'; return; }
    if (est.id !== cid) { est.id = cid; est.tudo = false; }
    const l = Sis.ligacoes.doCliente(cid), C = Sis.comercial, hoje = hojeISO(), f = clientes.dados(cid);
    // dinheiro
    let contratado = 0, recebido = 0, aReceber = 0, vencido = 0;
    const abertas = [];
    l.servicos.filter((s) => s.etapa === 'aprovado' && s.contrato).forEach((s) => {
      const v = s.contrato.pendente ? Number(s.contrato.valor) || 0 : C.valorContrato(s), ps = s.contrato.parcelas || [];
      contratado += v;
      ps.forEach((p, i) => { if (p.pago) recebido += C.recebidoDe(p); else { aReceber += p.valor; if (p.venc && p.venc < hoje) vencido += p.valor; abertas.push({ s, p, i }); } });
      if (s.contrato.forma === 'medicao') aReceber += Math.max(0, v - ps.reduce((t, p) => t + p.valor, 0));
    });
    abertas.sort((a, b) => (a.p.venc || '9999').localeCompare(b.p.venc || '9999'));
    // agenda: visitas da carteira e compromissos
    const ag = l.eventos.map((e) => ({ data: e.data, hora: e.inicio, tit: e.titulo })).concat(l.servicos.filter((s) => s.etapa === 'agendada' && s.dataVisita).map((s) => ({ data: s.dataVisita, hora: s.horaVisita, tit: `Visita: ${s.tipo}` })))
      .filter((e) => e.data >= hoje).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
    const fone = String(f.fone || '').trim(), tel = fone.replace(/\D/g, '');
    const falta = [!f.doc && 'CNPJ', !(f.end.logradouro && f.end.cep) && 'endereço com CEP', !f.rep.nome && 'síndico', !f.email && 'e-mail', !fone && 'telefone'].filter(Boolean);

    const svs = l.servicos.slice().sort((a, b) => (PESO[a.etapa] ?? 5) - (PESO[b.etapa] ?? 5) || (C.quitado(a) ? 1 : 0) - (C.quitado(b) ? 1 : 0) || String(b.mudouEm || '').localeCompare(String(a.mudouEm || '')));
    const servicos = svs.map((s) => {
      const quit = s.etapa === 'aprovado' && C.quitado(s), et = quit ? ['Quitado', 'ok'] : ETAPA[s.etapa] || [s.etapa, 'neutro'];
      const v = s.contrato ? (s.contrato.pendente ? Number(s.contrato.valor) || 0 : C.valorContrato(s)) : 0, rec = ((s.contrato && s.contrato.parcelas) || []).reduce((t, p) => t + (p.pago ? p.valor : 0), 0);
      const et2 = Sis.ligacoes.etiquetas(s.id), ct = Sis.ligacoes.doServico(s.id).contratos[0];
      return `<div class="fc-sv"><button type="button" class="fc-sv-t" data-a="lg-servico" data-id="${esc(s.id)}"><b>${esc(s.tipo || 'Serviço')}</b><span class="chip ${et[1]}">${esc(et[0])}</span>${v ? `<span class="fc-sv-v">${brl(v)}</span>` : ''}</button>
        ${s.etapa === 'aprovado' && v ? `<div class="prog"><i style="width:${Math.min(100, (rec / v) * 100)}%"></i></div>` : ''}
        ${et2.length || ct ? `<div class="cl-ligas">${(ct ? [{ ic: 'contrato', txt: ct.situacao === 'assinado' ? 'Contrato assinado' : 'Contrato em elaboração', cls: ct.situacao === 'assinado' ? 'ok' : '', rota: `#/contratos/${ct.id}` }] : []).concat(et2).map((x) => `<a class="cl-liga ${x.cls || ''}" href="${esc(x.rota)}" title="${esc(x.dica || x.txt)}">${icone(x.ic)}${esc(x.txt)}</a>`).join('')}</div>` : ''}
        ${s.obs ? `<div class="sub">${esc(s.obs)}</div>` : ''}</div>`;
    }).join('') || '<div class="ini-vazio">Nenhum serviço ainda.</div>';

    const receber = abertas.slice(0, 6).map(({ s, p, i }) => linha({ tit: `${p.desc} · ${s.tipo}`, sub: p.venc ? `${p.venc < hoje ? 'Venceu' : 'Vence'} em ${dataBR(p.venc)}` : 'Sem vencimento', dir: `<span class="${p.venc && p.venc < hoje ? 'fc-venc' : ''}">${brl(p.valor)}</span>`, extra: `<button class="btn sm" data-a="ini-parcela" data-id="${esc(s.id)}" data-i="${i}">Receber</button>` })).join('');
    const soltos = Sis.orcamentos ? Sis.orcamentos.soltosDe(cid) : [];
    const obras = l.obras.map((o) => linha({ rota: `#/obras/${o.id}/painel`, tit: o.nome || 'Obra', sub: 'Custos e receitas', chip: { em_andamento: ['Em andamento', 'info'], a_iniciar: ['A iniciar', 'neutro'], concluida: ['Concluída', 'ok'] }[o.status] || null }))
      .concat(l.diarios.map((o) => linha({ rota: `#/rdo/${o.id}`, tit: o.nome || 'Obra', sub: 'Diário de obra', chip: o.situacao === 'concluida' ? ['Concluída', 'ok'] : ['Em andamento', 'info'] })))
      .concat(l.fiscal.map((o) => linha({ rota: `#/fiscalizacao/${o.id}`, tit: o.nome || 'Obra', sub: 'Fiscalização', chip: o.situacao === 'concluida' ? ['Concluída', 'ok'] : ['Em andamento', 'info'] }))).join('');
    const area = l.areaServicos.map((s) => linha({ rota: `#/area/${s.areaCliente}`, tit: s.titulo || 'Serviço', sub: s.codigo || '', chip: s.situacao === 'entregue' ? ['Entregue', 'ok'] : ['Em andamento', 'atencao'] })).join('');
    const ren = Sis.renovacoes ? l.laudos.filter((x) => Sis.renovacoes.aberto(x)).sort((a, b) => String(a.renovacao).localeCompare(String(b.renovacao))).map((x) => linha({ rota: '#/renovacoes', tit: x.tipo, sub: `Entregue em ${dataBR(x.entrega)}`, chip: x.situacao === 'contratado' ? ['Contratada', 'info'] : [`${x.renovacao < hoje ? 'Venceu' : 'Vence'} em ${dataBR(x.renovacao)}`, x.renovacao < hoje ? 'estourado' : 'neutro'] })).join('') : '';
    const docs = l.notas.filter((n) => n.situacao !== 'cancelada').sort((a, b) => String(b.emitidaEm).localeCompare(String(a.emitidaEm))).slice(0, 5).map((n) => linha({ rota: `#/cobranca?aba=notas&mes=${String(n.competencia || n.emitidaEm || '').slice(0, 7)}`, tit: `Nota fiscal ${n.numero || ''}`, sub: dataBR(String(n.emitidaEm).slice(0, 10)), dir: brl(n.valor) }))
      .concat(l.boletos.filter(Sis.ligacoes.boletoAberto).slice(0, 5).map((x) => linha({ rota: '#/cobranca?aba=boletos', tit: 'Boleto em aberto', sub: `Vence em ${dataBR(x.vencimento)}`, dir: brl(x.valor) }))).join('');
    const hs = historico(l), hv = est.tudo ? hs : hs.slice(0, 10);
    const dado = (rot, v) => (v ? `<dt>${rot}</dt><dd>${v}</dd>` : '');

    el.innerHTML = `<div class="ob-topo fc-topo"><a class="btn icon" href="#/clientes" aria-label="Voltar para a carteira">${icone('esq')}</a>
        <div class="tit"><b>${esc(clientes.rotulo(cid))}</b><span>${esc(c.endereco || 'Sem endereço no cadastro')}</span></div>
        <div class="actions">${tel ? `<a class="btn icon" href="${esc(clientes.zap(cid))}" target="_blank" rel="noopener" title="WhatsApp: ${esc(fone)}" aria-label="WhatsApp">${icone('compartilhar')}</a>` : ''}${c.endereco ? `<button class="btn icon" data-a="fc-mapa" title="Abrir no mapa" aria-label="Abrir no mapa">${icone('mapa')}</button>` : ''}<button class="btn" data-a="fc-editar">${icone('editar')}<span>Editar</span></button><button class="btn primary" data-a="fc-criar">${icone('mais')}<span>Criar</span></button></div></div>
      <div class="cl-painel fc-kpi">
        <div><b class="din">${brl(contratado)}</b><span>Contratado</span></div><div><b class="din">${brl(recebido)}</b><span>Recebido</span></div>
        <div><b class="din">${brl(aReceber)}</b><span>A receber${vencido > 0.004 ? `, <span class="fc-venc">${brl(vencido)} vencido</span>` : ''}</span></div>
        <div><b>${ag.length ? `${dataCurta(ag[0].data)}${ag[0].hora ? ` às ${esc(ag[0].hora)}` : ''}` : '-'}</b><span>${ag.length ? esc(ag[0].tit) : 'Nada na agenda'}</span></div></div>
      <div class="fc-g"><div class="fc-col">
        ${cartao('Serviços', servicos, { acao: `<button class="btn sm" data-a="fc-servico">${icone('mais')}Serviço</button>` })}
        ${soltos.length ? cartao('Orçamentos sem serviço ligado', soltos.map((o) => linha({ rota: `#/orcamentos/${o.id}`, tit: `${o.codigo ? o.codigo + ' · ' : ''}${o.titulo}`, sub: o.rot, dir: brl(o.total) })).join('')) : ''}
        ${receber ? cartao('A receber', receber + (abertas.length > 6 ? `<div class="ini-prox"><a href="#/clientes?c=${esc(cid)}&aba=c">Mais ${abertas.length - 6}</a></div>` : '')) : ''}
        ${hs.length ? cartao('Linha do tempo', `<ol class="fc-tl">${hv.map((h) => `<li><time>${dataBR(h.data)}</time>${icone(h.ic)}<a href="${esc(h.rota)}">${esc(h.txt)}</a></li>`).join('')}</ol>${hs.length > hv.length ? `<button class="btn sm ghost" data-a="fc-tudo">Ver os ${hs.length}</button>` : ''}`) : ''}
      </div><div class="fc-col">
        ${cartao('Cadastro', `<dl class="kv">${dado('Razão social', norm(f.nome) !== norm(c.nome) ? esc(f.nome) : '')}${dado('CNPJ ou CPF', esc(Sis.cadastro.docFmt(f.doc)))}${dado(esc(f.rep.cargo ? f.rep.cargo.charAt(0).toUpperCase() + f.rep.cargo.slice(1) : 'Representante'), esc(f.rep.nome))}${dado('Telefone', tel ? `<a href="tel:+55${esc(tel)}">${esc(fone)}</a>` : '')}${dado('E-mail', f.email ? `<a href="mailto:${esc(f.email)}">${esc(f.email)}</a>` : '')}${dado('Endereço', esc(Sis.cadastro.enderecoLinha(f.end)))}</dl>
          ${falta.length ? `<p class="small muted fc-falta">Falta no cadastro: ${esc(falta.join(', '))}. Usado na nota fiscal, no boleto, no contrato e no WhatsApp. <button class="link" data-a="fc-editar">Completar</button></p>` : ''}
          <label class="f" style="margin-top:10px"><span>Anotações (só você vê)</span><textarea class="inp" data-q="fc-obs" rows="2" placeholder="Ex.: falar com o zelador para liberar a cobertura">${esc(c.obs || '')}</textarea></label>`)}
        ${obras ? cartao('Obras', obras) : ''}
        ${area ? cartao('Área do cliente', area, { rota: `#/area/${l.area[0] ? l.area[0].id : ''}` }) : ''}
        ${ren ? cartao('Renovações', ren, { rota: '#/renovacoes' }) : ''}
        ${docs ? cartao('Notas e boletos', docs, { rota: '#/cobranca?aba=boletos' }) : ''}
        ${ag.length ? cartao('Agenda', ag.slice(0, 5).map((e) => linha({ rota: `#/agenda?d=${e.data}`, tit: e.tit, sub: `${dataBR(e.data)}${e.hora ? ` às ${e.hora}` : ''}` })).join(''), { rota: '#/agenda' }) : ''}
      </div></div>`;
    const ob = $('[data-q=fc-obs]', el);
    ob.addEventListener('change', () => { clientes.alterar(cid, { obs: ob.value.trim() }); ui.toast('Anotação salva.'); });
  }

  A['fc-editar'] = () => Sis.editarCliente(est.id, () => Sis.desenhar(true));
  A['fc-mapa'] = () => ui.abrirMapa(clientes.endereco(est.id));
  A['fc-tudo'] = () => { est.tudo = true; Sis.desenhar(true); };
  A['fc-servico'] = () => Sis.comercial.novo(est.id);
  A['fc-criar'] = (b) => {
    const cid = est.id, num = clientes.numero(cid);
    Sis.menu(b, [
      { rot: 'Serviço', ic: 'maleta', acao: () => Sis.comercial.novo(cid) },
      { rot: 'Orçamento', ic: 'orcamento', acao: () => Sis.orcamentos.novo({ clienteId: cid, codigo: num ? `SE${num}` : '' }) },
      { rot: 'Compromisso', ic: 'agenda', acao: () => Sis.agenda.novoCompromisso({ data: hojeISO(), clienteId: cid }) },
      '-',
      { rot: 'Boleto com Pix', ic: 'boleto', acao: () => Sis.cobranca.modalBoleto({ clienteId: cid }) },
      { rot: 'Nota fiscal', ic: 'nota', acao: () => Sis.cobranca.modalNota({ clienteId: cid }) },
      { rot: 'Contrato avulso', ic: 'contrato', acao: async () => { const id = await Sis.contratos.criar({ clienteId: cid }); location.hash = `#/contratos/${id}`; } },
    ]);
  };
  Sis.ficha = tela;
})();
