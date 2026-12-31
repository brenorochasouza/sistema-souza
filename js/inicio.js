'use strict';
/* =========================================================
   Início: o dia e os avisos de todos os módulos, por área.
   Em cima, o que pede atenção (do mais urgente para o menos);
   embaixo, cada área com os detalhes e as ações rápidas.
   ========================================================= */
(function () {
  const { $, esc, brl, brl0, hojeISO, deISO, DIAS, dataCurta, dataBR, minutos, hhmm, duracaoTexto, diasDesde, dataLonga } = Sis.util;
  const { icone, clientes, ui } = Sis;

  Object.assign(Sis.ICONES, {
    dinheiro: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.6"/><path d="M6 12h.01M18 12h.01"/>',
    maleta: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8.5 7V5.5A1.5 1.5 0 0 1 10 4h4a1.5 1.5 0 0 1 1.5 1.5V7M3 12.5h18"/>',
  });

  const NIVEL = { alta: 0, media: 1, info: 2 };
  const ROT_NIVEL = { alta: 'Urgente', media: 'Atenção', info: 'Para saber' };
  const ORDEM_BASE = ['fin', 'cob', 'ctr', 'ren', 'rdo', 'fis', 'art', 'com', 'obr', 'sis'];
  const pl = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const soma = (l, k) => l.reduce((a, x) => a + (+x[k] || 0), 0);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  /** "hoje", "amanhã", "na quinta" ou "em 24/11". */
  function quando(iso) {
    const d = deISO(iso), diff = Math.round((d - deISO(hojeISO())) / 86400000);
    if (diff === 0) return 'hoje';
    if (diff === 1) return 'amanhã';
    if (diff > 1 && diff < 7) return (d.getDay() === 0 || d.getDay() === 6 ? 'no ' : 'na ') + DIAS[d.getDay()];
    return 'em ' + dataCurta(iso);
  }
  const nomes = (l, max = 2) => { const u = [...new Set(l)]; return u.slice(0, max).join(', ') + (u.length > max ? ` e mais ${u.length - max}` : ''); };
  const mais = (n, rota, txt) => (n > 0 ? `<div class="ini-prox"><a href="${rota}">${txt}</a></div>` : '');

  /* ---------------- áreas ---------------- */
  function areaFin() {
    const v = Sis.comercial.parcelasVencidas(), p = Sis.comercial.parcelasAVencer(7);
    const tv = soma(v, 'valor'), tp = soma(p, 'valor');
    const comBoleto = (x) => Sis.ligacoes && Sis.cobranca && Sis.ligacoes.doServico(x.servicoId).boletos.some((b) => b.ref && b.ref.pid === x.pid && Sis.cobranca.aberto(b));
    const linha = (x, vencida) => `<div class="lin"><button class="ck" data-a="ini-parcela" data-id="${esc(x.servicoId)}" data-i="${x.i}" aria-label="Marcar como recebida" title="Marcar como recebida">${icone('check')}</button>
      <a class="ini-tx ini-abre" href="#/clientes?s=${esc(x.servicoId)}"><div class="tit">${esc(clientes.nome(x.clienteId))}</div><div class="sub">${esc(x.desc)}, ${vencida ? `venceu em ${dataCurta(x.venc)}` : `vence ${quando(x.venc)}`}${comBoleto(x) ? ', com boleto' : ''}</div></a><div class="dir n">${brl(x.valor)}</div>
      ${vencida ? `<button class="btn sm ini-cobrar" data-a="ini-cobrar" data-id="${esc(x.servicoId)}" data-i="${x.i}" title="WhatsApp com a cobrança pronta" aria-label="Cobrar pelo WhatsApp">${icone('balao')}<span class="so-pc">Cobrar</span></button>` : ''}</div>`;
    const entregues = parcelasDeEntrega();
    const a = { id: 'fin', nome: 'Financeiro', ic: 'dinheiro', rota: '#/cobranca?aba=receber', rotaTxt: 'A receber', nivel: null, corpo: '' };
    if (v.length) {
      a.nivel = 'alta';
      a.titulo = pl(v.length, 'parcela vencida', 'parcelas vencidas');
      a.detalhe = `${brl(tv)} a receber${p.length ? `. Mais ${pl(p.length, 'vence', 'vencem')} nos próximos 7 dias` : ''}`;
      a.valor = brl0(tv);
    } else if (p.length) {
      a.nivel = 'info';
      a.titulo = `${pl(p.length, 'parcela vence', 'parcelas vencem')} nos próximos 7 dias`;
      a.detalhe = `${brl(tp)}, a primeira ${quando(p[0].venc)}`;
      a.valor = brl0(tp);
    }
    if (v.length) {
      a.corpo += `<div class="ini-total"><b>${brl(tv)}</b><span>vencido em ${pl(v.length, 'parcela', 'parcelas')}</span></div>
        ${v.slice(0, 6).map((x) => linha(x, true)).join('')}${mais(v.length - 6, '#/cobranca?aba=receber', `Mais ${pl(v.length - 6, 'parcela vencida', 'parcelas vencidas')}`)}`;
    }
    if (entregues.length) {
      if (!v.length) { a.nivel = 'media'; a.titulo = pl(entregues.length, 'serviço entregue com pagamento em aberto', 'serviços entregues com pagamento em aberto'); a.detalhe = nomes(entregues.map((x) => clientes.nome(x.clienteId))); a.valor = brl0(soma(entregues, 'valor')); }
      a.corpo += `<div class="subt"><span>Entregue, falta cobrar</span></div>${entregues.slice(0, 5).map((x) => `<div class="lin"><a class="ini-tx ini-abre" href="#/clientes?s=${esc(x.servicoId)}"><div class="tit">${esc(clientes.nome(x.clienteId))}</div><div class="sub">${esc(x.desc)}, ${esc(x.tipo)}</div></a><div class="dir n">${brl(x.valor)}</div><button class="btn sm" data-a="ini-venc" data-id="${esc(x.servicoId)}" data-i="${x.i}">Pôr vencimento</button></div>`).join('')}`;
    }
    if (p.length) a.corpo += `<div class="subt"><span>Vencem nos próximos 7 dias</span><span class="n">${brl(tp)}</span></div>${p.slice(0, 5).map((x) => linha(x, false)).join('')}${mais(p.length - 5, '#/cobranca?aba=receber', `Mais ${p.length - 5}`)}`;
    return a;
  }

  /** Parcela sem data (na entrega) de serviço que já está "Entregue" na Área do cliente. */
  function parcelasDeEntrega() {
    if (!Sis.ligacoes) return [];
    return Sis.comercial.servicos().filter((s) => s.etapa === 'aprovado' && s.contrato && s.contrato.forma !== 'medicao' && Sis.ligacoes.doServico(s.id).areaServicos.some((x) => x.situacao === 'entregue'))
      .flatMap((s) => (s.contrato.parcelas || []).map((p, i) => ({ servicoId: s.id, clienteId: s.clienteId, tipo: s.tipo, i, desc: p.desc, valor: p.valor, falta: !p.pago && !p.venc }))).filter((x) => x.falta);
  }

  /** Contratos esperando assinatura e serviços aprovados há pouco que ainda não têm contrato. */
  const INICIO_CONTRATOS = '2026-12-17'; // quando o módulo começou: os aprovados antes não entram
  function areaCtr() {
    if (!Sis.contratos || !Sis.ligacoes) return null;
    const lim = Sis.util.isoData(new Date(Date.now() - 45 * 86400000));
    const rasc = Sis.store.dados('comercial', 'contrato').filter((c) => c.situacao !== 'assinado').sort((x, y) => String(x.criadoEm || '').localeCompare(String(y.criadoEm || '')));
    const sem = Sis.comercial.servicos().filter((s) => { const em = String(s.aprovadoEm || '').slice(0, 10); return s.etapa === 'aprovado' && !s.semContrato && em >= INICIO_CONTRATOS && em >= lim && !Sis.comercial.quitado(s) && !Sis.ligacoes.doServico(s.id).contratos.length; });
    if (!rasc.length && !sem.length && !Sis.store.lista('comercial', 'contrato').length) return null;
    const a = { id: 'ctr', nome: 'Contratos', ic: 'contrato', rota: '#/contratos', rotaTxt: 'Abrir', nivel: null, corpo: '' };
    if (!rasc.length && !sem.length) return a;
    const dias = (c) => (c.criadoEm ? diasDesde(c.criadoEm) : 0);
    a.nivel = rasc.some((c) => dias(c) >= 7) ? 'media' : 'info';
    const partes = [];
    if (rasc.length) partes.push(pl(rasc.length, 'contrato esperando assinatura', 'contratos esperando assinatura'));
    if (sem.length) partes.push(pl(sem.length, 'serviço aprovado sem contrato', 'serviços aprovados sem contrato'));
    a.titulo = partes.join(' e ');
    a.detalhe = nomes(rasc.map((c) => clientes.nome(c.clienteId) || (c.contratante || {}).nome).concat(sem.map((s) => clientes.nome(s.clienteId))));
    a.corpo = `${rasc.length ? `<div class="subt"><span>Esperando assinatura</span></div>${rasc.slice(0, 5).map((c) => `<a class="lin ini-link" href="#/contratos/${esc(c.id)}"><div class="ini-tx"><div class="tit">${esc(clientes.nome(c.clienteId) || (c.contratante || {}).nome || 'Contrato')}</div><div class="sub">${esc([c.codigo, c.objeto].filter(Boolean).join(' · '))}</div></div><div class="dir sub n">${dias(c) ? `há ${pl(dias(c), 'dia', 'dias')}` : 'hoje'}</div>${icone('dir', 'ini-seta')}</a>`).join('')}${mais(rasc.length - 5, '#/contratos', `Mais ${rasc.length - 5}`)}` : ''}
      ${sem.length ? `<div class="subt"><span>Aprovados sem contrato</span></div>${sem.slice(0, 5).map((s) => `<div class="lin"><a class="ini-tx ini-abre" href="#/clientes?s=${esc(s.id)}"><div class="tit">${esc(clientes.nome(s.clienteId))}</div><div class="sub">${esc(s.tipo)}, aprovado em ${dataBR(String(s.aprovadoEm).slice(0, 10))}</div></a><button class="btn sm" data-a="ct-gerar" data-sid="${esc(s.id)}">Gerar</button><button class="btn sm ghost" data-a="ini-semct" data-id="${esc(s.id)}" title="Tirar este aviso">Não precisa</button></div>`).join('')}` : ''}`;
    return a;
  }

  function areaRen() {
    if (!Sis.renovacoes) return null;
    const p = Sis.renovacoes.pendentes();
    if (!Sis.renovacoes.laudos().length) return null;
    const venc = p.filter((x) => x.vencido), prox = p.filter((x) => !x.vencido), sem = p.filter((x) => !x.contatoEm);
    const a = { id: 'ren', nome: 'Renovações', ic: 'repetir', rota: '#/renovacoes', rotaTxt: 'Laudos', nivel: null, corpo: '' };
    if (!p.length) return a;
    a.nivel = venc.some((x) => !x.contatoEm) ? 'alta' : sem.length ? 'media' : 'info';
    const partes = [];
    if (venc.length) partes.push(pl(venc.length, 'laudo vencido', 'laudos vencidos'));
    if (prox.length) partes.push(venc.length ? `${prox.length} vencendo` : pl(prox.length, 'laudo vencendo', 'laudos vencendo'));
    a.titulo = partes.join(' e ');
    a.detalhe = !sem.length ? 'Todos contatados, aguardando o retorno' : sem.length === p.length ? (p.length === 1 ? 'Ainda sem contato' : 'Nenhum contatado ainda') : `${sem.length} ainda sem contato`;
    a.corpo = p.slice(0, 6).map((x) => `<div class="lin ini-ren">
        <div class="ini-tx"><div class="tit">${esc(x.cliente)}</div><div class="ini-meta"><span class="chip ${x.cls}">${esc(x.vencido ? x.txt : 'Vence em ' + dataBR(x.renovacao))}</span><span class="sub">${esc(x.tipo)}${x.contatoEm ? `, contatado em ${dataBR(x.contatoEm)}` : ''}</span></div></div>
        ${x.contatoEm ? '' : `<button class="btn sm" data-a="rn-contato" data-id="${esc(x.id)}">Registrar contato</button>`}</div>`).join('')
      + mais(p.length - 6, '#/renovacoes', `Ver todos os ${p.length}`);
    return a;
  }

  function areaRdo() {
    const B = window.RDOB;
    if (!B || !B.projetoFixo || !B.projetoFixo() || !Sis.rdoPendencias || !B.pronto()) return null;
    const r = Sis.rdoPendencias();
    const a = { id: 'rdo', nome: 'Diário de obra', ic: 'rdo', rota: '#/rdo', rotaTxt: 'Obras', nivel: null, corpo: '' };
    if (!r) {
      a.nivel = 'info'; a.titulo = 'Diário de obra desconectado'; a.detalhe = 'Abra uma vez para ver os diários que esperam a sua aprovação';
      a.corpo = `<div class="ini-vazio">Sem conexão com o Diário de obra neste aparelho. <a href="#/rdo">Abrir o Diário de obra</a></div>`;
      return a;
    }
    if (r.erro) { a.nivel = 'alta'; a.titulo = 'O envio de fotos deu erro'; a.detalhe = r.erro.slice(0, 90); }
    else if (r.aprovar.length) { a.nivel = 'media'; a.titulo = pl(r.aprovar.length, 'diário para aprovar', 'diários para aprovar'); a.detalhe = nomes(r.aprovar.map((d) => d.obra)); }
    else if (r.fotos) { a.nivel = 'info'; a.titulo = pl(r.fotos, 'foto esperando envio', 'fotos esperando envio'); a.detalhe = 'Deste aparelho. Sobem sozinhas quando houver internet'; }
    if (r.aprovar.length && (r.erro || r.fotos) && a.nivel !== 'media') a.detalhe = `${pl(r.aprovar.length, 'diário para aprovar', 'diários para aprovar')}. ${a.detalhe}`;
    if (r.aprovar.length) {
      a.corpo += `<div class="subt"><span>Aguardando a sua aprovação</span></div>${r.aprovar.slice(0, 6).map((d) => `<a class="lin ini-link" href="#/rdo/${esc(d.obraId)}/d/${esc(d.id)}">
        <span class="ini-rdo-n n">nº ${esc(String(d.numero || ''))}</span>
        <div class="ini-tx"><div class="tit">${esc(d.obra)}</div><div class="sub">Diário de ${dataBR(d.data)}${d.por ? `, enviado por ${esc(d.por)}` : ''}</div></div>${icone('dir', 'ini-seta')}</a>`).join('')}
        ${mais(r.aprovar.length - 6, '#/rdo', `Mais ${r.aprovar.length - 6}`)}`;
    }
    if (r.fotos || r.erro) {
      a.corpo += `<div class="ini-fotos ${r.erro ? 'erro' : ''}">${icone(r.erro ? 'alerta' : 'nuvem')}<div class="ini-tx"><b>${r.fotos ? pl(r.fotos, 'foto deste aparelho ainda não subiu', 'fotos deste aparelho ainda não subiram') : 'O último envio de fotos deu erro'}</b>
        ${r.erro ? `<small>${esc(r.erro)}</small>` : '<small>Deixe o sistema aberto com internet ou envie agora.</small>'}</div>
        ${r.fotos ? `<button class="btn sm" data-a="rdo-fotos-enviar">${icone('nuvem')}Enviar agora</button>` : ''}</div>`;
    }
    return a;
  }

  /** Fiscalização: ocorrências concluídas que esperam a sua baixa. */
  function areaFis() {
    const l = Sis.fiscalVistorias ? Sis.fiscalVistorias() : null;
    if (!l) return null;
    const a = { id: 'fis', nome: 'Fiscalização', ic: 'prancheta', rota: '#/fiscalizacao', rotaTxt: 'Abrir', nivel: null, corpo: '' };
    if (!l.length) return a;
    a.nivel = 'media';
    a.titulo = pl(l.length, 'ocorrência aguardando a sua baixa', 'ocorrências aguardando a sua baixa');
    a.detalhe = `Concluídas. ${nomes(l.map((x) => x.obra))}`;
    a.corpo = `<div class="subt"><span>Concluídas, aguardando a baixa</span></div>${l.slice(0, 6).map((x) => `<a class="lin ini-link" href="#/fiscalizacao/${esc(x.obraId)}/o/${esc(x.id)}">
        <span class="ini-rdo-n n">nº ${esc(String(x.numero).padStart(3, '0'))}</span>
        <div class="ini-tx"><div class="tit">${esc(x.unidade)}</div><div class="sub">${esc(x.obra)}${x.por ? `, ${esc(x.por)}` : ''}</div></div>
        <div class="dir sub n">${esc(dataBR(String(x.em).slice(0, 10)))}</div>${icone('dir', 'ini-seta')}</a>`).join('')}
      ${mais(l.length - 6, '#/fiscalizacao', `Mais ${l.length - 6}`)}`;
    return a;
  }

  /** Notas e boletos: boleto vencido sem pagamento e boleto pago ainda sem nota. */
  function areaCob() {
    if (!Sis.cobranca) return null;
    const al = Sis.cobranca.alertas(), semNota = al.semNota;
    // boleto vencido de uma parcela que já aparece no Financeiro não conta duas vezes
    const noFin = new Set(Sis.comercial.parcelasVencidas().map((x) => x.servicoId + '|' + x.pid));
    const vencidos = al.vencidos.filter((b) => !(b.ref && noFin.has(b.ref.sid + '|' + b.ref.pid)));
    if (!vencidos.length && !semNota.length && !Sis.cobranca.boletos().length) return null;
    const a = { id: 'cob', nome: 'Notas e boletos', ic: 'nota', rota: '#/cobranca?aba=boletos', rotaTxt: 'Abrir', nivel: null, corpo: '' };
    if (!vencidos.length && !semNota.length) return a;
    a.nivel = vencidos.length ? 'alta' : 'media';
    const partes = [];
    if (vencidos.length) partes.push(pl(vencidos.length, 'boleto vencido', 'boletos vencidos'));
    if (semNota.length) partes.push(pl(semNota.length, 'boleto pago sem nota', 'boletos pagos sem nota'));
    a.titulo = cap(partes.join(' e '));
    a.detalhe = vencidos.length ? `${brl(soma(vencidos, 'valor'))} sem pagamento` : 'Emita a nota fiscal do que já entrou';
    const nome = (b) => Sis.clientes.nome(b.clienteId) || (b.pagador && b.pagador.nome) || '';
    a.corpo = `${vencidos.length ? `<div class="subt"><span>Vencidos</span></div>${vencidos.slice(0, 5).map((b) => `<a class="lin ini-link" href="#/cobranca?aba=boletos">
        <div class="ini-tx"><div class="tit">${esc(nome(b))}</div><div class="sub">${esc(b.descricao || 'Boleto')}, venceu em ${esc(dataBR(b.vencimento))}</div></div>
        <div class="dir n">${brl(b.valor)}</div>${icone('dir', 'ini-seta')}</a>`).join('')}` : ''}
      ${semNota.length ? `<div class="subt"><span>Pagos sem nota fiscal</span></div>${semNota.slice(0, 5).map((b) => `<div class="lin">
        <div class="ini-tx"><div class="tit">${esc(nome(b))}</div><div class="sub">${esc(b.descricao || 'Boleto')}, pago em ${esc(dataBR(b.dataSituacao))}</div></div>
        <button class="btn sm" data-a="cb-b-nota" data-id="${esc(b.id)}">${icone('nota')}Emitir nota</button></div>`).join('')}` : ''}`;
    return a;
  }

  /** Todo serviço da Área do cliente tem ART: lembra das que ainda estão sem o link. */
  function areaArt() {
    const l = Sis.areaCliente && Sis.areaCliente.artPendentes ? Sis.areaCliente.artPendentes() : null;
    if (!l) return null;
    const a = { id: 'art', nome: 'Área do cliente', ic: 'pasta', rota: '#/area', rotaTxt: 'Abrir', nivel: null, corpo: '' };
    if (!l.length) return a;
    const dias = (x) => (x.desde ? diasDesde(x.desde) : 0);
    // recém-criado é lembrete; com mais de 7 dias sem ART pede atenção
    a.nivel = l.some((x) => dias(x) >= 7) ? 'media' : 'info';
    a.titulo = pl(l.length, 'serviço sem a ART', 'serviços sem a ART');
    a.detalhe = nomes(l.map((x) => x.cliente || x.servico));
    a.corpo = `<div class="subt"><span>ART ainda sem link</span></div>${l.slice(0, 6).map((x) => `<a class="lin ini-link" href="#/area/${esc(x.clienteId)}">
        <div class="ini-tx"><div class="tit">${esc(x.cliente || x.servico)}</div><div class="sub">${esc(x.servico)}</div></div>
        <div class="dir sub n">${!x.desde ? '' : dias(x) ? `há ${pl(dias(x), 'dia', 'dias')}` : 'criado hoje'}</div>${icone('dir', 'ini-seta')}</a>`).join('')}
      ${mais(l.length - 6, '#/area', `Mais ${l.length - 6}`)}`;
    return a;
  }

  function areaCom() {
    const sv = Sis.comercial.servicos();
    if (!sv.length) return null;
    const r = Sis.comercial.resumo();
    const enviar = sv.filter((s) => s.etapa === 'enviar').sort((a, b) => String(a.mudouEm).localeCompare(String(b.mudouEm)));
    const marcar = sv.filter((s) => s.etapa === 'agendar'), passou = Sis.comercial.visitasPassadas();
    const a = { id: 'com', nome: 'Comercial', ic: 'maleta', rota: '#/clientes', rotaTxt: 'Clientes', nivel: null, corpo: '' };
    a.nivel = enviar.length || passou.length ? 'media' : r.parados.length || marcar.length ? 'info' : null;
    const partes = [];
    if (passou.length) partes.push(pl(passou.length, 'visita já passou', 'visitas já passaram'));
    if (enviar.length) partes.push(pl(enviar.length, 'orçamento a enviar', 'orçamentos a enviar'));
    if (marcar.length) partes.push(pl(marcar.length, 'visita a marcar', 'visitas a marcar'));
    a.titulo = partes.join(', ').replace(/, ([^,]*)$/, ' e $1') || (r.parados.length ? `${pl(r.parados.length, 'orçamento parado', 'orçamentos parados')} há mais de 7 dias` : '');
    a.detalhe = partes.length && r.parados.length ? `${r.parados.length} em aberto há mais de 7 dias sem resposta` : partes.length ? (r.aberto ? `${r.aberto} em aberto` : nomes((passou.length ? passou : enviar.length ? enviar : marcar).map((s) => clientes.nome(s.clienteId)))) : 'Vale um contato para saber a decisão';
    const linhaSv = (s, dir) => `<a class="lin ini-link" href="#/clientes?c=${esc(s.clienteId)}"><div class="ini-tx"><div class="tit">${esc(clientes.rotulo ? clientes.rotulo(s.clienteId) : clientes.nome(s.clienteId))}</div><div class="sub">${esc(s.tipo)}</div></div><div class="dir sub n">${dir}</div></a>`;
    a.corpo = `<div class="nums3"><a href="#/clientes?aba=v"><b>${r.aMarcar}</b><span>visitas a marcar</span></a><a href="#/clientes?aba=e"><b>${r.enviar}</b><span>orçamentos a enviar</span></a><a href="#/clientes?aba=a"><b>${r.aberto}</b><span>em aberto</span></a></div>
      ${passou.length ? `<div class="subt"><span>A visita aconteceu?</span></div>${passou.slice(0, 4).map((s) => `<div class="lin"><a class="ini-tx ini-abre" href="#/clientes?s=${esc(s.id)}"><div class="tit">${esc(clientes.nome(s.clienteId))}</div><div class="sub">${esc(s.tipo)}, ${dataCurta(s.dataVisita)}</div></a><button class="btn sm" data-a="ini-vis-ok" data-id="${esc(s.id)}">Feita</button><button class="btn sm ghost" data-a="ini-ev" data-id="vis:${esc(s.id)}">Remarcar</button></div>`).join('')}${mais(passou.length - 4, '#/clientes?aba=v', `Mais ${passou.length - 4}`)}` : ''}
      ${enviar.length ? `<div class="subt"><span>A enviar</span></div>${enviar.slice(0, 4).map((s) => linhaSv(s, s.mudouEm ? `há ${pl(diasDesde(s.mudouEm), 'dia', 'dias')}` : '')).join('')}${mais(enviar.length - 4, '#/clientes?aba=e', `Mais ${enviar.length - 4} a enviar`)}` : ''}
      ${r.parados.length ? `<div class="subt"><span>Em aberto há mais de 7 dias</span></div>${r.parados.slice(0, 4).map((s) => linhaSv(s, `${diasDesde(s.mudouEm)} dias`)).join('')}${mais(r.parados.length - 4, '#/clientes?aba=a', `Mais ${r.parados.length - 4} em aberto há mais de 7 dias`)}` : ''}`;
    return a;
  }

  function areaObr() {
    const l = Sis.obrasResumo ? Sis.obrasResumo() : [];
    if (!l.length) return null;
    const pagar = l.filter((o) => o.aPagar7 > 0.004), acima = l.filter((o) => o.orcado > 0 && o.lancado > o.orcado + 0.004);
    const a = { id: 'obr', nome: 'Obras', ic: 'obras', rota: '#/obras', rotaTxt: `${l.length} em andamento`, nivel: null };
    if (acima.length) { a.nivel = 'media'; a.titulo = `${pl(acima.length, 'obra passou', 'obras passaram')} do orçado`; a.detalhe = nomes(acima.map((o) => o.nome)); }
    else if (pagar.length) { a.nivel = 'info'; a.titulo = `${brl(soma(pagar, 'aPagar7'))} a pagar nos próximos 7 dias`; a.detalhe = nomes(pagar.map((o) => o.nome)); }
    a.corpo = l.map((o) => `<a class="ini-obra" href="#/obras/${esc(o.id)}/painel">
        <div class="ini-obra-l"><div class="ini-tx"><div class="tit">${esc(o.nome)}</div><div class="sub">${esc(o.cliente)}</div></div><b class="n ${o.orcado > 0 && o.lancado > o.orcado + 0.004 ? 'neg' : ''}">${Math.round(o.pct * 100)}%</b></div>
        <div class="barra-prog ${o.pct > 1 ? 'acima' : ''}"><i style="width:${Math.min(100, o.pct * 100)}%"></i></div>
        <div class="sub n">${brl0(o.lancado)} lançados de ${brl0(o.orcado)}</div>
        ${o.aPagar7 > 0.004 ? `<div class="sub n ini-pagar">${brl(o.aPagar7)} a pagar nos próximos 7 dias</div>` : ''}</a>`).join('');
    return a;
  }

  function areaSis() {
    const i = Sis.sync.info();
    const a = { id: 'sis', nome: 'Sistema', ic: 'nuvem', rota: '#/configuracoes', rotaTxt: 'Configurações', nivel: null, corpo: '' };
    if (i.erro) {
      a.nivel = 'alta'; a.titulo = 'A sincronização falhou'; a.detalhe = 'Os dados estão guardados no aparelho. Tente de novo';
      a.corpo = `<div class="ini-fotos erro">${icone('alerta')}<div class="ini-tx"><b>Não foi possível sincronizar com o Supabase</b><small>${esc(String(i.erro).slice(0, 160))}</small></div><button class="btn sm" data-a="ini-sync">${icone('repetir')}Tentar de novo</button></div>`;
    } else if (i.ausentes && i.ausentes.length) {
      a.nivel = 'media'; a.titulo = 'Falta criar tabela no Supabase'; a.detalhe = i.ausentes.join(', ');
      a.corpo = `<div class="ini-fotos">${icone('info')}<div class="ini-tx"><b>Falta criar no Supabase: ${esc(i.ausentes.join(', '))}</b><small>Rode o script da tabela no SQL Editor. Enquanto isso, os dados ficam guardados no aparelho.</small></div></div>`;
    } else if (!navigator.onLine && i.pendentes) {
      a.nivel = 'info'; a.titulo = 'Sem internet'; a.detalhe = `${pl(i.pendentes, 'alteração guardada', 'alterações guardadas')} no aparelho. Sobem quando a conexão voltar`;
      a.corpo = `<div class="ini-fotos">${icone('nuvem')}<div class="ini-tx"><b>${pl(i.pendentes, 'alteração guardada', 'alterações guardadas')} neste aparelho</b><small>Sobem sozinhas quando a internet voltar.</small></div></div>`;
    } else {
      const k = window.SisBackup ? SisBackup.situacao() : null, dif = Sis.verificador ? Sis.verificador.dinheiro() : 0;
      if (dif) {
        a.nivel = 'media'; a.titulo = pl(dif, 'diferença entre boletos e parcelas', 'diferenças entre boletos e parcelas'); a.detalhe = 'Boleto pago sem baixa, parcela recebida com boleto aberto e parecidos';
        a.corpo = `<div class="ini-fotos">${icone('info')}<div class="ini-tx"><b>${esc(a.titulo)}</b><small>A verificação mostra cada uma, com o botão para acertar.</small></div><a class="btn sm" href="#/configuracoes/verificar">Ver</a></div>`;
      } else if (k && k.tem && k.status !== 'ok' && (k.dias === null || k.dias >= 3)) {
        a.nivel = 'media'; a.titulo = k.dias === null ? 'O backup deste computador ainda não rodou' : `Backup parado há ${k.dias} dias`; a.detalhe = 'O navegador pede a sua permissão para gravar na pasta';
        a.corpo = `<div class="ini-fotos">${icone('pasta')}<div class="ini-tx"><b>${esc(a.titulo)}</b><small>Um clique libera a pasta e grava a cópia de hoje.</small></div><button class="btn sm" data-a="cfg-bkp">Fazer backup agora</button></div>`;
      } else if (k && SisBackup.avisoPasta()) {
        a.nivel = 'media'; a.titulo = 'Este computador não faz backup'; a.detalhe = 'Falta escolher a pasta onde a cópia é gravada';
        a.corpo = `<div class="ini-fotos">${icone('pasta')}<div class="ini-tx"><b>Nenhuma pasta de backup escolhida</b><small>O Supabase gratuito não guarda cópia. Escolha uma pasta do Google Drive uma vez e a cópia passa a ser automática.</small></div><button class="btn sm" data-a="cfg-pasta">Escolher pasta</button><button class="btn sm" data-a="cfg-sem-backup">Não avisar aqui</button></div>`;
      }
    }
    return a;
  }

  function areas() {
    return [areaFin, areaRen, areaRdo, areaFis, areaCob, areaCtr, areaArt, areaCom, areaObr, areaSis].map((f) => { try { return f(); } catch (e) { console.error(e); return null; } }).filter(Boolean)
      .sort((a, b) => ((a.nivel ? NIVEL[a.nivel] : 9) - (b.nivel ? NIVEL[b.nivel] : 9)) || ORDEM_BASE.indexOf(a.id) - ORDEM_BASE.indexOf(b.id));
  }

  /* ---------------- quadros ---------------- */
  function quadroAtencao(lista) {
    const alerta = lista.filter((a) => a.nivel), emDia = lista.filter((a) => !a.nivel);
    const linhas = alerta.map((a) => `<button class="ia ${a.nivel}" data-a="ini-ir" data-c="${a.id}" type="button">
        <span class="ia-ic">${icone(a.ic)}</span>
        <span class="ia-tx"><span class="ia-cat">${esc(a.nome)}<span class="sr">, ${ROT_NIVEL[a.nivel]}</span></span><b>${esc(a.titulo)}</b>${a.detalhe ? `<span class="ia-d">${esc(a.detalhe)}</span>` : ''}</span>
        ${icone('dir', 'ia-seta')}</button>`).join('');
    return `<section class="card ini-atencao o-1" aria-labelledby="ini-at-t"><div class="ini-h"><h2 id="ini-at-t">${alerta.length ? 'Pede atenção' : 'Tudo em dia'}</h2></div>
      ${alerta.length ? `<div class="ia-lista">${linhas}</div>` : `<div class="ia-ok-tudo">${icone('check')}<span>Nenhum aviso agora. Parcelas, renovações, diários, ARTs e orçamentos estão em dia.</span></div>`}
      ${alerta.length && emDia.length ? `<div class="ia-emdia">${icone('check')}<span>Em dia: ${emDia.map((a) => esc(a.nome)).join(', ')}</span></div>` : ''}</section>`;
  }

  function quadroArea(a, i) {
    return `<section class="card ini-area" id="ini-s-${a.id}" style="order:${10 + i}"><div class="ini-h"><h2><span class="ini-hic ${a.nivel || 'ok'}">${icone(a.ic)}</span>${esc(a.nome)}</h2><a href="${a.rota}">${esc(a.rotaTxt)}</a></div>
      <div class="bd">${a.corpo}</div></section>`;
  }

  /** Mapa e WhatsApp do compromisso, sem precisar abrir. */
  function ondeDe(e) {
    const end = Sis.agenda.localDe(e), fone = e.clienteId ? clientes.dados(e.clienteId).fone : '';
    if (!end && !fone) return '';
    return `<span class="ini-onde">${fone ? `<a class="btn icon" href="${esc(clientes.zap(e.clienteId))}" target="_blank" rel="noopener" data-a="ini-nada" title="WhatsApp do cliente" aria-label="WhatsApp do cliente">${icone('balao')}</a>` : ''}${end ? `<button class="btn icon" data-a="ini-mapa" data-end="${esc(end)}" title="${esc(end)}" aria-label="Abrir no mapa">${icone('mapa')}</button>` : ''}</span>`;
  }
  function quadroHoje() {
    const hoje = hojeISO();
    const lista = Sis.agenda.doDia(hoje);
    const agora = new Date().getHours() * 60 + new Date().getMinutes();
    const linhas = lista.map((e) => {
      const c = Sis.agenda.cat(e.categoria);
      const fim = minutos(e.inicio) + e.duracao;
      const sub = e.clienteId ? clientes.nome(e.clienteId) : e.local;
      const agoraSim = minutos(e.inicio) <= agora && fim >= agora;
      return `<div class="lin ini-ev ${fim < agora ? 'passou' : ''} ${agoraSim ? 'agora' : ''}" role="button" tabindex="0" data-a="ini-ev" data-id="${esc(e.id)}">
        <div class="hora"><b>${esc(e.inicio)}</b><small>${duracaoTexto(e.duracao)}</small></div><span class="ini-cor" style="background:${c.cor}"></span>
        <div class="ini-tx"><div class="tit">${esc(e.titulo)}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}<span class="cat-et">${esc(c.nome)}${agoraSim ? '<span class="chip info">Agora</span>' : ''}</span></div>
        ${ondeDe(e)}</div>`;
    }).join('');
    const prox = Sis.agenda.proximo(hoje);
    const txtProx = prox ? `Próximo: ${quando(prox.data)} às ${esc(prox.inicio)}, ${esc(prox.titulo)}` : '';
    return `<section class="card ini-hoje o-2"><div class="ini-h"><h2><span class="ini-hic neutro">${icone('agenda')}</span>Hoje</h2><a href="#/agenda">${lista.length ? pl(lista.length, 'compromisso', 'compromissos') : 'Agenda'}</a></div>
      <div class="bd">${linhas || `<div class="ini-vazio">Nenhum compromisso hoje. <button class="link" data-a="ini-novo">Marcar um compromisso</button></div>`}
      ${txtProx ? `<div class="ini-prox">${txtProx}</div>` : ''}</div></section>`;
  }

  function quadroTarefas() {
    const { pendentes } = Sis.agenda.tarefas();
    const mostrar = pendentes.slice(0, 6);
    return `<section class="card ini-fazer o-3" id="ini-s-fazer"><div class="ini-h"><h2><span class="ini-hic neutro">${icone('check')}</span>A fazer</h2><a href="#/agenda/tarefas">${pendentes.length ? pl(pendentes.length, 'tarefa', 'tarefas') : 'Abrir'}</a></div>
      <div class="bd"><form class="ini-add" data-ini-tf onsubmit="return false"><input class="inp" id="ini-tf" placeholder="Anotar uma tarefa" autocomplete="off" enterkeyhint="done" aria-label="Nova tarefa"><button class="btn sm" type="submit" aria-label="Adicionar tarefa">${icone('mais')}</button></form>
      ${mostrar.map((t) => `<div class="lin"><button class="ck" data-a="ini-tarefa" data-id="${esc(t.id)}" aria-label="Concluir">${icone('check')}</button><div class="ini-tx">${esc(t.texto)}</div></div>`).join('')}
      ${mais(pendentes.length - 6, '#/agenda/tarefas', `Mais ${pl(pendentes.length - 6, 'tarefa', 'tarefas')}`)}
      ${!pendentes.length ? '<div class="ini-vazio">Nada pendente.</div>' : ''}</div></section>`;
  }

  /* ---------------- tela ---------------- */
  let assinatura = '';
  function assinar() {
    const r = Sis.rdoPendencias ? Sis.rdoPendencias() : null;
    const B = window.RDOB;
    return JSON.stringify([B && B.pronto && B.pronto(), r && r.aprovar.map((d) => d.id), r && r.fotos, r && r.erro]);
  }

  /** Atalhos do ícone do app no celular (segurar o dedo no ícone): abrem direto o que você quer fazer. */
  const ATALHOS = { buscar: () => Sis.abrirBusca(), compromisso: () => A['ini-novo'](), tarefa: () => A['ini-tf-foco'](), servico: () => Sis.comercial.novo() };
  function render(el, partes, params = {}) {
    if (params.acao && ATALHOS[params.acao]) { const fn = ATALHOS[params.acao]; history.replaceState(null, '', '#/inicio'); setTimeout(fn, 150); }
    const B = window.RDOB;
    if (B && B.projetoFixo && B.projetoFixo() && !B.pronto()) B.iniciar().then(redesenharSeMudou).catch(() => {});
    const lista = areas();
    const alerta = lista.filter((a) => a.nivel).length;
    const nHoje = Sis.agenda.doDia(hojeISO()).length;
    const h = new Date().getHours();
    const nome = (window.SOUZA_CONFIG && SOUZA_CONFIG.nome) || 'Breno';
    // as áreas vão para a coluna mais curta, na ordem de urgência (no celular, uma embaixo da outra nessa ordem)
    const linhas = (html) => (html.match(/class="(lin|ini-obra|ini-fotos|nums3|ini-total|subt)\b/g) || []).length;
    const col = { esq: [], dir: [] };
    let hE = alerta * 1.4 + 2, hD = Math.max(1, nHoje) + Math.min(6, Sis.agenda.tarefas().pendentes.length) + 5;
    lista.filter((a) => a.corpo).forEach((a, i) => {
      const alt = linhas(a.corpo) + 1.5, html = quadroArea(a, i);
      if (hE <= hD) { col.esq.push(html); hE += alt; } else { col.dir.push(html); hD += alt; }
    });
    const frase = cap([nHoje ? pl(nHoje, 'compromisso hoje', 'compromissos hoje') : 'agenda livre hoje', alerta ? pl(alerta, 'área pede atenção', 'áreas pedem atenção') : 'tudo em dia'].join(', '));
    el.innerHTML = `<div class="ini-topo"><div class="ini-ola"><h1>${h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'}, ${esc(nome)}</h1><p>${dataLonga(new Date())}. ${frase}.</p></div>
        <div class="busca"><button type="button" data-a="sis-busca">${icone('busca')}<span>Buscar cliente, obra ou nota</span><kbd>Ctrl K</kbd></button></div></div>
      <div class="ini-acoes" role="group" aria-label="Criar">
        <button class="btn" data-a="ini-novo" type="button">${icone('agenda')}Compromisso</button>
        <button class="btn" data-a="ini-tf-foco" type="button">${icone('check')}Tarefa</button>
        <button class="btn" data-a="ini-servico" type="button">${icone('maleta')}Serviço</button>
        <button class="btn" data-a="orc-novo" type="button">${icone('orcamento')}Orçamento</button>
        <button class="btn" data-a="cl-cad-novo" type="button">${icone('clientes')}Cliente</button>
        <button class="btn" data-a="sis-busca" type="button" title="Boleto, nota fiscal, contrato, obra e o resto">${icone('mais')}Mais</button>
      </div>
      <div class="ini">
        <div class="ini-col">${quadroAtencao(lista)}${col.esq.join('')}</div>
        <div class="ini-col">${quadroHoje()}${quadroTarefas()}${col.dir.join('')}</div>
      </div>`;
    $('[data-ini-tf]', el).addEventListener('submit', () => {
      const inp = $('#ini-tf', el), texto = inp.value.trim();
      if (!texto) { inp.focus(); return; }
      Sis.agenda.novaTarefa(texto);
      Sis.desenhar(true);
      const novo = $('#ini-tf'); if (novo) novo.focus();
    });
    assinatura = assinar();
  }

  const digitando = () => { const a = document.activeElement; return a && a.id === 'ini-tf' && a.value; };
  const podeRedesenhar = () => Sis.rota().mod === 'inicio' && !ui.modalAberto() && !digitando();
  let tRed = null;
  function redesenharSeMudou() {
    clearTimeout(tRed);
    tRed = setTimeout(() => { if (podeRedesenhar() && assinar() !== assinatura) Sis.desenhar(true); }, 1200);
  }
  if (window.RDOB && window.RDOB.ouvirEstado) window.RDOB.ouvirEstado(redesenharSeMudou);

  const A = Sis.acoes;
  A['ini-tarefa'] = (b) => { Sis.agenda.alternarTarefa(b.dataset.id); ui.toast('Tarefa concluída.'); Sis.desenhar(true); };
  A['ini-cobrar'] = (b) => {
    const u = Sis.comercial.linkCobrar(b.dataset.id, +b.dataset.i); if (u) window.open(u, '_blank', 'noopener');
  };
  A['ini-venc'] = (b) => Sis.comercial.abrirParcela(b.dataset.id, +b.dataset.i);
  A['ini-servico'] = () => Sis.comercial.novo();
  A['ini-vis-ok'] = (b) => Sis.comercial.visitaFeita(b.dataset.id);
  A['ini-semct'] = (b) => { Sis.comercial.alterar(b.dataset.id, { semContrato: true }); ui.toast('Certo, não aviso mais deste.', '', { rot: 'Desfazer', fn: () => { Sis.comercial.alterar(b.dataset.id, { semContrato: false }); Sis.desenhar(true); } }); Sis.desenhar(true); };
  A['ini-mapa'] = (b) => ui.abrirMapa(b.dataset.end);
  A['ini-parcela'] = (b) => Sis.comercial.receberParcela(b.dataset.id, +b.dataset.i);
  A['ini-ev'] = (b) => Sis.agenda.abrir(b.dataset.id);
  A['ini-novo'] = () => Sis.agenda.novoCompromisso({ data: hojeISO(), hora: hhmm(Math.min(20 * 60, Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 60) * 60)) });
  A['ini-tf-foco'] = () => { const i = $('#ini-tf'); if (!i) return; i.scrollIntoView({ block: 'center', behavior: rapido() ? 'auto' : 'smooth' }); i.focus({ preventScroll: true }); };
  A['ini-sync'] = () => { Sis.sync.agora(); ui.toast('Sincronizando…'); };
  const rapido = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  A['ini-ir'] = (b) => {
    const s = $('#ini-s-' + b.dataset.c);
    if (!s) { const a = areas().find((x) => x.id === b.dataset.c); if (a) location.hash = a.rota; return; }
    s.scrollIntoView({ block: 'start', behavior: rapido() ? 'auto' : 'smooth' });
    s.classList.remove('ini-foco'); void s.offsetWidth; s.classList.add('ini-foco');
    setTimeout(() => s.classList.remove('ini-foco'), 1600);
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.dataset && e.target.dataset.a === 'ini-ev') A['ini-ev'](e.target); });

  Sis.modulo({ id: 'inicio', nome: 'Início', icone: 'inicio', sistema: false, render });
  setInterval(() => { if (podeRedesenhar()) Sis.desenhar(true); }, 60000);
})();
