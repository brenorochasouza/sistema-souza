'use strict';
/* =========================================================
   Renovações: laudos recorrentes entregues (SPDA, inspeção
   predial, fachada, AVCB...) e quando renovar. O lembrete vai
   para a Google Agenda 90 dias antes da renovação.
   Fica na tabela "comercial", tipo "laudo", grupo = cliente.
   Os serviços entregues da Área do cliente com validade entram
   aqui sozinhos (areaId = o serviço); os outros são avulsos.
   Continuidade: o mesmo laudo (cliente + tipo) contratado de novo
   (contrato aprovado em Clientes ou serviço novo em andamento na
   Área do cliente) deixa o laudo em "Renovação contratada", fora
   dos avisos, até o novo ser entregue (aí fica "Renovado").
   ========================================================= */
(function () {
  const { $, $$, esc, norm, hojeISO, deISO, isoData, somaDias, dataBR } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const T = 'comercial';
  const TIPO = 'laudo';
  const ANTECEDENCIA = 90;
  const TIPOS = ['Laudo de SPDA', 'Inspeção Predial', 'Inspeção de Fachada', 'AVCB'];
  const A = Sis.acoes;
  const est = { filtro: 'atencao', busca: '' };

  /* ---------------- dados ---------------- */
  const laudos = () => store.dados(T, TIPO);
  const laudo = (id) => { const r = store.get(T, id); return r && r.tipo === TIPO ? Object.assign({ id: r.id }, r.dados) : null; };
  function salvar(l) {
    const d = Object.assign({}, l); delete d.id;
    store.salvar(T, l.id, TIPO, d, l.clienteId || null);
  }
  /** No aviso: em dia, a contatar ou vencido. */
  const ativo = (l) => !l.situacao || l.situacao === 'ativo';
  const contratado = (l) => l.situacao === 'contratado';
  /** Ciclo ainda aberto: no aviso ou com a renovação já contratada. */
  const aberto = (l) => ativo(l) || contratado(l);
  /** Data de entrega + anos (29/02 vira 28/02 quando o ano não é bissexto). */
  function somaAnos(iso, anos) {
    const [a, m, d] = iso.split('-').map(Number);
    const fim = new Date(a + anos, m, 0).getDate();
    return isoData(new Date(a + anos, m - 1, Math.min(d, fim)));
  }
  /** Anos entre entrega e renovação, para laudos gravados antes do campo existir. */
  const anosDe = (l) => (l.anos ? l.anos : l.entrega && l.renovacao ? Math.max(1, Math.round((deISO(l.renovacao) - deISO(l.entrega)) / 31557600000)) : '');
  /** Depois de salvar, mostra a lista em que o laudo aparece. */
  const filtroDe = (l) => { const k = situacao(l).k; est.filtro = k === 'contatar' || k === 'vencido' ? 'atencao' : 'todos'; };
  const diasAte = (iso, hoje = hojeISO()) => Math.round((deISO(iso) - deISO(hoje)) / 86400000);
  /** Dia do contato: 90 dias antes da renovação. */
  const dataContato = (l) => isoData(somaDias(deISO(l.renovacao), -ANTECEDENCIA));
  /** Dia do lembrete na agenda: o do contato, ou amanhã se esse dia já passou. */
  function dataLembrete(l) {
    const c = dataContato(l), amanha = isoData(somaDias(new Date(), 1));
    return c > hojeISO() ? c : amanha;
  }
  function situacao(l) {
    if (contratado(l)) return { k: 'contratado', txt: `Renovação contratada${l.contratadoEm ? ' em ' + dataBR(l.contratadoEm) : ''}`, cls: 'info' };
    if (l.situacao === 'renovado') return { k: 'renovado', txt: `Renovado${l.renovadoEm ? ' em ' + dataBR(l.renovadoEm) : ''}`, cls: 'ok' };
    if (l.situacao === 'encerrado') return { k: 'encerrado', txt: 'Não renovou', cls: 'neutro' };
    const d = diasAte(l.renovacao);
    const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
    if (d < 0) return { k: 'vencido', d, txt: `Vencido há ${dias(-d)}`, cls: 'estourado' };
    if (d <= ANTECEDENCIA) return { k: 'contatar', d, txt: d === 0 ? 'Vence hoje' : `Vence em ${dias(d)}`, cls: 'atencao' };
    return { k: 'emdia', d, txt: `Contato em ${dataBR(dataContato(l))}`, cls: 'previsto' };
  }
  const nomeCli = (l) => clientes.nome(l.clienteId) || 'Cliente removido do cadastro';
  function contagem() {
    const ativos = laudos().filter(ativo).map((l) => situacao(l).k);
    return { contatar: ativos.filter((k) => k === 'contatar').length, vencido: ativos.filter((k) => k === 'vencido').length, emdia: ativos.filter((k) => k === 'emdia').length, contratado: laudos().filter(contratado).length };
  }

  /* ---------------- continuidade: renovação contratada ---------------- */
  /** Tipo de laudo em uma chave só, para os nomes de Clientes, Renovações e Área do cliente baterem. */
  const _chaves = new Map();
  function chaveTipo(t) {
    const k = String(t || ''); if (!_chaves.has(k)) _chaves.set(k, calcChave(k));
    return _chaves.get(k);
  }
  function calcChave(t) {
    const n = norm(t || '');
    if (/predial/.test(n)) return 'inspecao_predial';
    if (/fachada/.test(n)) return 'fachada';
    if (/spda|para.?raio|descargas? atmosf/.test(n)) return 'spda';
    if (/avcb|bombeiro|incendio/.test(n)) return 'avcb';
    if (/carregador|carro eletrico|veiculo eletrico/.test(n)) return 'carro_eletrico';
    if (/imperme/.test(n)) return 'impermeabilizacao';
    if (/fiscaliza/.test(n)) return 'fiscalizacao';
    if (/assessoria tecnica|\batc\b/.test(n)) return 'atc';
    return n;
  }
  const ORIGEM = { comercial: 'pelo contrato em Clientes', area: 'pelo serviço na Área do cliente', manual: 'marcada por você' };
  /** Contratos do mesmo laudo depois desta entrega (cada cliente é um prédio): aprovados em Clientes
      ou serviços em andamento na Área do cliente. O contrato que gerou este laudo não conta. */
  function contratosDe(l, ix) {
    const k = `${l.clienteId}|${chaveTipo(l.tipo)}`, limite = l.entrega;
    const proprio = l.areaId ? (ix.areaPor.get(l.areaId) || {}).contratoId || null : null;
    const out = [];
    (ix.sv.get(k) || []).forEach((c) => { if (c.id !== proprio && c.data > limite) out.push({ origem: 'comercial', id: c.id, data: c.data }); });
    (ix.ar.get(k) || []).forEach((a) => { if (a.id !== l.areaId && a.desde > limite) out.push({ origem: 'area', id: a.id, data: a.desde }); });
    return out.sort((a, b) => a.data.localeCompare(b.data));
  }
  /** Contratos aprovados e serviços da área em andamento, agrupados por cliente e tipo de laudo. */
  function indiceContratos(area) {
    const sv = new Map(), ar = new Map(), areaPor = new Map(), por = (m, k, x) => { if (m.has(k)) m.get(k).push(x); else m.set(k, [x]); };
    if (Sis.comercial) Sis.comercial.servicos().forEach((c) => { if (c.etapa === 'aprovado') por(sv, `${c.clienteId}|${chaveTipo(c.tipo)}`, { id: c.id, data: String(c.aprovadoEm || c.mudouEm || c.criadoEm || '').slice(0, 10) }); });
    (area || []).forEach((a) => { areaPor.set(a.id, a); if (a.situacao === 'andamento') por(ar, `${a.carteiraId}|${a.chave}`, a); });
    return { sv, ar, areaPor };
  }
  /** Põe ou tira os laudos de "Renovação contratada". Devolve quantos mudaram. */
  function sincronizarContratos() {
    if (!Sis.sync.info().ultima) return 0; // só com o sistema já sincronizado nesta sessão
    const marca = () => `${store.versao()}/${window.RDOB && window.RDOB.store.versao ? window.RDOB.store.versao() : 0}/${window.RDOB && window.RDOB.ultima && window.RDOB.ultima() ? 1 : 0}/${hojeISO()}`;
    if (sincronizarContratos.feito === marca()) return 0; // nada mudou desde a última conferência
    const area = Sis.areaCliente && Sis.areaCliente.servicosArea ? Sis.areaCliente.servicosArea() : null; // null: Área do cliente ainda não carregou
    let n = 0;
    const ix = indiceContratos(area);
    for (const l of laudos()) {
      if (!aberto(l) || !l.entrega) continue;
      if (contratado(l) && (l.contrato || {}).origem === 'manual') continue;
      const cs = contratosDe(l, ix);
      if (ativo(l) && cs.length) {
        Object.assign(l, { situacao: 'contratado', contratadoEm: cs[0].data, contrato: { origem: cs[0].origem, id: cs[0].id } });
        salvar(l); n++;
      } else if (contratado(l) && !cs.length) {
        if ((l.contrato || {}).origem === 'area' && !area) continue; // não dá para conferir agora
        l.situacao = 'ativo'; delete l.contratadoEm; delete l.contrato;
        salvar(l); n++;
      } else if (contratado(l) && cs.length && (!l.contrato || l.contrato.id !== cs[0].id)) {
        Object.assign(l, { contratadoEm: cs[0].data, contrato: { origem: cs[0].origem, id: cs[0].id } });
        salvar(l); n++;
      }
    }
    sincronizarContratos.feito = marca();
    return n;
  }
  let _tCt = null;
  store.ouvir(() => { clearTimeout(_tCt); _tCt = setTimeout(sincronizarContratos, 1600); });

  /* ---------------- Google Agenda ---------------- */
  function linkAgenda(l) {
    const c = clientes.get(l.clienteId);
    const dia = dataLembrete(l).replace(/-/g, '');
    const titulo = `Renovar ${l.tipo}: ${c ? c.nome : 'cliente'}`;
    const det = [
      `Renovação do laudo em ${dataBR(l.renovacao)}.`,
      `Laudo entregue em ${dataBR(l.entrega)}.`,
      l.obs ? `Observação: ${l.obs}` : '',
      'Sistema Souza: https://portal.souzaengenharia.com/#/renovacoes',
    ].filter(Boolean).join('\n');
    let u = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(titulo)
      + '&dates=' + dia + 'T090000/' + dia + 'T093000&ctz=America/Bahia&details=' + encodeURIComponent(det);
    if (c && c.endereco) u += '&location=' + encodeURIComponent(c.endereco);
    return u;
  }
  function abrirAgenda(id) {
    const l = laudo(id); if (!l) return;
    window.open(linkAgenda(l), '_blank', 'noopener');
    l.agendaEm = hojeISO(); l.agendaPara = dataLembrete(l);
    salvar(l);
    if (Sis.rota().mod === 'renovacoes') Sis.desenhar(true);
  }
  function oferecerAgenda(id, titulo) {
    const l = laudo(id); if (!l) return;
    const passou = dataContato(l) <= hojeISO();
    ui.abrirModal({
      titulo, sub: esc(`${nomeCli(l)} · ${l.tipo}`),
      corpo: `<p class="msg">${passou
        ? `A renovação (${dataBR(l.renovacao)}) está a menos de ${ANTECEDENCIA} dias. O lembrete fica para amanhã, <b>${dataBR(dataLembrete(l))}</b>, às 9h.`
        : `O lembrete entra na sua Google Agenda em <b>${dataBR(dataLembrete(l))}</b>, às 9h, ${ANTECEDENCIA} dias antes da renovação (${dataBR(l.renovacao)}).`}</p>
        <p class="small muted" style="margin:0">A Google Agenda abre com o evento preenchido. É só salvar.</p>`,
      botoes: [{ rot: 'Agora não' }, { rot: 'Adicionar na Google Agenda', classe: 'primary', icone: 'agenda', acao: (m) => { m.fechar(); abrirAgenda(id); } }],
    });
  }

  /* ---------------- proposta da renovação: serviço em Clientes e WhatsApp ---------------- */
  const ETAPA = { agendar: 'visita a marcar', agendada: 'visita marcada', enviar: 'orçamento a enviar', aberto: 'aguardando resposta', aprovado: 'contratado', recusado: 'recusado' };
  /** Serviço da carteira aberto para renovar este laudo (o mais recente). */
  const _props = store.memo(['comercial'], () => {
    const m = new Map();
    store.lista(T, 'servico').forEach((r) => { const k = r.dados.renovaLaudo; if (!k) return; const a = m.get(k); if (!a || String(r.dados.criadoEm || '') > String(a.criadoEm || '')) m.set(k, Object.assign({ id: r.id }, r.dados)); });
    return m;
  });
  const propostaDe = (l) => _props().get(l.id) || null;
  function msgZap(l) {
    const f = clientes.dados(l.clienteId), quem = String((f.rep && f.rep.nome) || '').trim().split(/\s+/)[0] || '';
    const d = diasAte(l.renovacao), art = /^(inspe)/i.test(l.tipo) ? 'A' : 'O';
    return `Olá${quem ? ', ' + quem : ''}! Aqui é da Souza Engenharia.\n\n${art} ${l.tipo} (${clientes.nome(l.clienteId)}), entregue em ${dataBR(l.entrega)}, ${d < 0 ? `venceu em ${dataBR(l.renovacao)}` : `vence em ${dataBR(l.renovacao)}`}. Posso enviar a proposta da renovação?`;
  }
  A['rn-orcar'] = (b) => {
    const l = laudo(b.dataset.id); if (!l || !Sis.comercial) return;
    const sid = Sis.comercial.criar(l.clienteId, l.tipo, { etapa: 'enviar', obs: `Renovação do laudo entregue em ${dataBR(l.entrega)}`, renovaLaudo: l.id });
    if (!l.contatoEm) { l.contatoEm = hojeISO(); salvar(l); }
    ui.toast('Serviço criado em Clientes, em "Orçamentos a enviar".');
    Sis.ir(`#/clientes?s=${sid}`);
  };
  A['rn-zap'] = (b) => {
    const l = laudo(b.dataset.id); if (!l) return;
    window.open(clientes.zap(l.clienteId, msgZap(l)), '_blank', 'noopener');
    if (l.contatoEm) return;
    l.contatoEm = hojeISO(); salvar(l); Sis.desenhar(true);
    ui.toast('Contato registrado hoje.', '', { rot: 'Desfazer', fn: () => { const x = laudo(l.id); if (x) { delete x.contatoEm; salvar(x); Sis.desenhar(true); } } });
  };

  /* ---------------- tela ---------------- */
  function itemHTML(l) {
    const s = situacao(l), at = ativo(l), prop = at || contratado(l) ? propostaDe(l) : null, viva = prop && prop.etapa !== 'recusado';
    const agendado = at && l.agendaEm && l.agendaPara === dataLembrete(l);
    return `<div class="rn-it ${s.k}">
      <div class="rn-cli"><b>${esc(nomeCli(l))}</b><span>${esc(l.tipo)}${l.obs ? ` · ${esc(l.obs)}` : ''}</span>${l.areaId ? `<a class="rn-orig" href="#/area/${esc(l.areaCliente || '')}" title="Vem do serviço na Área do cliente">${icone('pasta')}Área do cliente</a>` : ''}</div>
      <div class="rn-dt"><span><small>Entregue</small>${dataBR(l.entrega) || '-'}</span><span><small>Renovação${anosDe(l) ? ` (${anosDe(l)} ${anosDe(l) === 1 ? 'ano' : 'anos'})` : ''}</small><b>${dataBR(l.renovacao) || '-'}</b></span></div>
      <div class="rn-st"><span class="chip ${s.cls}">${esc(s.txt)}</span>${at && l.contatoEm ? `<small>${icone('check')}Contatado em ${dataBR(l.contatoEm)}</small>` : ''}${contratado(l) && l.contrato ? `<small>${esc(ORIGEM[l.contrato.origem] || '')}</small>` : ''}${prop ? `<a class="rn-prop" href="#/clientes?s=${esc(prop.id)}">${icone('vinculo')}Em Clientes: ${esc(ETAPA[prop.etapa] || prop.etapa)}</a>` : ''}</div>
      <div class="rn-ac">${at ? `
        ${viva ? '' : `<button class="btn sm suave" data-a="rn-orcar" data-id="${esc(l.id)}" title="Cria o serviço em Clientes, ligado a este laudo">${icone('orcamento')}Fazer orçamento</button>`}
        <button class="btn icon" data-a="rn-zap" data-id="${esc(l.id)}" title="WhatsApp com a mensagem pronta" aria-label="WhatsApp">${icone('compartilhar')}</button>
        <button class="btn icon ${agendado ? 'rn-ok' : ''}" data-a="rn-agenda" data-id="${esc(l.id)}" title="${agendado ? `Lembrete enviado para a agenda (${dataBR(l.agendaPara)})` : 'Adicionar lembrete na Google Agenda'}" aria-label="Google Agenda">${icone('agenda')}</button>
        <button class="btn icon ${l.contatoEm ? 'rn-ok' : ''}" data-a="rn-contato" data-id="${esc(l.id)}" title="${l.contatoEm ? 'Desmarcar contato' : 'Marcar como contatado hoje'}" aria-label="Contatado">${icone('check')}</button>
        <button class="btn sm" data-a="rn-renovar" data-id="${esc(l.id)}">${icone('repetir')}Registrar renovação</button>` : contratado(l) && !l.areaId ? `
        <button class="btn sm" data-a="rn-renovar" data-id="${esc(l.id)}">${icone('repetir')}Registrar renovação</button>` : ''}
        <button class="btn icon" data-a="rn-editar" data-id="${esc(l.id)}" aria-label="Editar" title="Editar">${icone('editar')}</button></div>
    </div>`;
  }
  function render(el) {
    if (Sis.areaCliente) Sis.areaCliente.sincronizarRenovacoes(); // serviços entregues da Área do cliente
    sincronizarContratos(); // renovações já contratadas saem dos avisos
    const todos = laudos();
    const hoje = hojeISO(), ano = hoje.slice(0, 4);
    const c = contagem();
    const renovAno = todos.filter((l) => l.situacao === 'renovado' && String(l.renovadoEm || '').startsWith(ano)).length;
    const t = norm(est.busca);
    const F = {
      atencao: (l) => ativo(l) && ['contatar', 'vencido'].includes(situacao(l).k),
      emdia: (l) => ativo(l) && situacao(l).k === 'emdia',
      contratado: (l) => contratado(l),
      todos: (l) => aberto(l),
      historico: (l) => !aberto(l),
    };
    const vis = todos.filter(F[est.filtro] || F.atencao)
      .filter((l) => !t || norm(nomeCli(l) + ' ' + l.tipo + ' ' + (l.obs || '')).includes(t))
      .sort((a, b) => (est.filtro === 'historico' ? String(b.renovacao).localeCompare(String(a.renovacao)) : String(a.renovacao).localeCompare(String(b.renovacao))));
    const segs = [['atencao', 'Contatar', c.contatar + c.vencido], ['contratado', 'Contratadas', c.contratado], ['emdia', 'Em dia', c.emdia], ['todos', 'Todos ativos', c.contatar + c.vencido + c.emdia + c.contratado], ['historico', 'Histórico', todos.filter((l) => !aberto(l)).length]];
    const vazio = {
      atencao: todos.length ? `Nenhum laudo vence nos próximos ${ANTECEDENCIA} dias.` : 'Os serviços entregues na Área do cliente com validade aparecem aqui sozinhos. Laudos de fora dela entram como renovação avulsa.',
      contratado: 'Quando o cliente contrata a renovação (contrato aprovado em Clientes ou serviço novo na Área do cliente), o laudo sai dos avisos e espera aqui até o novo ser entregue.',
      emdia: 'Nenhum laudo em dia.', todos: 'Nenhum laudo ativo.', historico: 'Laudos renovados ou não renovados aparecem aqui.',
    };
    el.innerHTML = `<div class="pagehead"><div><h1>Renovações</h1><p>Laudos recorrentes entregues e quando renovar</p></div>
        <div class="actions"><button class="btn primary" data-a="rn-novo">${icone('mais')}Renovação avulsa</button></div></div>
      <div class="o-painel rn-painel">
        <div class="${c.contatar ? 'al' : ''}"><span>A contatar (próx. ${ANTECEDENCIA} dias)</span><b>${c.contatar}</b></div>
        <div class="${c.vencido ? 'vc' : ''}"><span>Vencidos</span><b>${c.vencido}</b></div>
        <div><span>Em dia</span><b>${c.emdia}</b>${c.contratado ? `<small>e ${c.contratado} ${c.contratado === 1 ? 'renovação contratada' : 'renovações contratadas'}</small>` : ''}</div>
        <div><span>Renovados em ${ano}</span><b>${renovAno}</b></div>
      </div>
      <div class="o-filtros"><div class="seg">${segs.map(([k, n, q]) => `<button data-a="rn-filtro" data-f="${k}" class="${est.filtro === k ? 'on' : ''}">${n}${q ? ` <span class="o-q">${q}</span>` : ''}</button>`).join('')}</div>
        <div class="o-busca">${icone('busca')}<input class="inp" id="rn-busca" placeholder="Buscar cliente ou laudo" value="${esc(est.busca)}" autocomplete="off"></div></div>
      ${vis.length ? `<div class="rn-lista">${vis.map(itemHTML).join('')}</div>`
        : `<div class="card"><div class="empty"><b>${t ? 'Nada encontrado' : 'Tudo em ordem'}</b>${t ? 'Tente outro nome.' : vazio[est.filtro]}
          ${!todos.length ? `<div class="actions" style="justify-content:center;margin-top:14px"><button class="btn primary" data-a="rn-novo">${icone('mais')}Renovação avulsa</button></div>` : ''}</div></div>`}`;
    const inp = $('#rn-busca', el);
    inp.addEventListener('input', () => {
      est.busca = inp.value;
      const pos = inp.selectionStart;
      render(el);
      const n = $('#rn-busca', el); n.focus(); n.setSelectionRange(pos, pos);
    });
  }
  A['rn-filtro'] = (b) => { est.filtro = b.dataset.f; Sis.desenhar(true); };

  /* ---------------- novo e editar ---------------- */
  function camposLaudo(l, { renovacaoSo = false } = {}) {
    const usados = [...new Set(TIPOS.concat(laudos().map((x) => x.tipo).filter(Boolean)))];
    return `${renovacaoSo ? '' : `<div id="rn-cli"></div>
      <div class="f"><span class="rn-rot">Laudo</span><div class="tipos">${TIPOS.map((t) => `<button type="button" class="tipo ${l.tipo === t ? 'on' : ''}" data-tipo="${esc(t)}">${esc(t)}</button>`).join('')}</div>
        <input class="inp" name="tipo" list="rn-tipos" value="${esc(l.tipo || '')}" placeholder="Ou digite outro laudo"><datalist id="rn-tipos">${usados.map((t) => `<option value="${esc(t)}">`).join('')}</datalist></div>`}
      <div class="grid2">
        <label class="f req"><span>Data de entrega</span><input class="inp" type="date" name="entrega" value="${esc(l.entrega || '')}"></label>
        <label class="f req"><span>Renovar a cada (anos)</span><input class="inp" name="anos" inputmode="numeric" value="${esc(l.anos || '')}" placeholder="Ex.: 1" autocomplete="off"></label>
      </div>
      <div class="rn-anos">${[1, 2, 3, 5].map((n) => `<button type="button" class="tipo ${String(l.anos) === String(n) ? 'on' : ''}" data-anos="${n}">${n} ${n === 1 ? 'ano' : 'anos'}</button>`).join('')}</div>
      <p class="small muted rn-aviso" data-aviso></p>
      <label class="f"><span>Observação</span><input class="inp" name="obs" value="${esc(l.obs || '')}" placeholder="Opcional. Ex.: torres A e B"></label>`;
  }
  function ligarCampos(el, l, renovacaoSo) {
    const q = (n) => $(`[name=${n}]`, el);
    let sel = null;
    if (!renovacaoSo) {
      sel = Sis.seletorCliente($('#rn-cli', el), { clienteId: l.clienteId || '', rotulo: 'Cliente', obrigatorio: true });
      $$('[data-tipo]', el).forEach((b) => b.addEventListener('click', () => { q('tipo').value = b.dataset.tipo; $$('[data-tipo]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
      q('tipo').addEventListener('input', () => $$('[data-tipo]', el).forEach((x) => x.classList.toggle('on', x.dataset.tipo === q('tipo').value)));
    }
    const aviso = $('[data-aviso]', el);
    const lerAnos = () => { const t = q('anos').value.trim(); return /^\d{1,2}$/.test(t) && +t >= 1 ? +t : null; };
    const atualizar = () => {
      const n = lerAnos(), e = q('entrega').value;
      $$('[data-anos]', el).forEach((x) => x.classList.toggle('on', +x.dataset.anos === n));
      if (!n || !e) { aviso.innerHTML = q('anos').value.trim() && !n ? '<span class="aviso-campo">Informe os anos em número inteiro, como 1 ou 5.</span>' : ''; return; }
      const x = { renovacao: somaAnos(e, n) };
      aviso.innerHTML = `Renovação em <b>${dataBR(x.renovacao)}</b>. ` + (dataContato(x) > hojeISO() ? `Lembrete de contato em ${dataBR(dataContato(x))}, ${ANTECEDENCIA} dias antes.` : `Já está dentro dos ${ANTECEDENCIA} dias: o laudo entra direto em "Contatar".`);
    };
    $$('[data-anos]', el).forEach((b) => b.addEventListener('click', () => { q('anos').value = b.dataset.anos; atualizar(); }));
    q('anos').addEventListener('input', atualizar); q('entrega').addEventListener('input', atualizar); atualizar();
    return {
      ler() {
        const v = { entrega: q('entrega').value, anos: lerAnos(), obs: q('obs').value.trim() };
        if (!renovacaoSo) {
          const erro = sel.validar(); if (erro) { ui.toast(erro); return null; }
          v.clienteId = sel.valor().clienteId;
          v.tipo = q('tipo').value.trim();
          if (!v.tipo) { q('tipo').classList.add('erro'); ui.toast('Escolha ou digite o laudo.'); return null; }
        }
        if (!v.entrega) { q('entrega').classList.add('erro'); ui.toast('Informe a data de entrega.'); return null; }
        if (!v.anos) { q('anos').classList.add('erro'); ui.toast('Informe em quantos anos o laudo precisa ser renovado.'); return null; }
        v.renovacao = somaAnos(v.entrega, v.anos);
        return v;
      },
    };
  }
  A['rn-novo'] = () => {
    let f;
    ui.abrirModal({
      titulo: 'Renovação avulsa', sub: 'Para laudos que não estão na Área do cliente. O sistema calcula a renovação e manda o lembrete para a Google Agenda 90 dias antes.',
      corpo: camposLaudo({ entrega: hojeISO() }),
      aoAbrir: (el) => { f = ligarCampos(el, {}, false); },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Salvar', classe: 'primary', acao: (m) => {
          const v = f.ler(); if (!v) return;
          const id = Sis.util.idCurto();
          const novo = Object.assign({ id, situacao: 'ativo', criadoEm: new Date().toISOString() }, v);
          if (!novo.obs) delete novo.obs;
          salvar(novo); filtroDe(novo);
          m.fechar(); Sis.desenhar(true);
          oferecerAgenda(id, 'Laudo registrado');
        },
      }],
    });
  };
  /** Botão e aviso da renovação contratada nos modais de editar. */
  function contratacaoUI(l) {
    if (ativo(l)) return { aviso: '', botao: { rot: 'Renovação contratada', acao: (m) => {
      Object.assign(l, { situacao: 'contratado', contratadoEm: hojeISO(), contrato: { origem: 'manual' } }); salvar(l); m.fechar(); est.filtro = 'contratado'; Sis.desenhar(true);
      ui.toast('Renovação contratada: o laudo saiu dos avisos.');
    } } };
    if (!contratado(l)) return { aviso: '', botao: null };
    const manual = (l.contrato || {}).origem === 'manual';
    return {
      aviso: `<div class="rn-lig">${icone('repetir')}<span><b>Renovação contratada</b>${l.contratadoEm ? ` em ${dataBR(l.contratadoEm)}` : ''}, ${esc(ORIGEM[(l.contrato || {}).origem] || '')}. O laudo fica fora dos avisos até o novo ser entregue.${manual ? '' : ' Se o contrato for recusado ou excluído, ele volta para os avisos sozinho.'}</span></div>`,
      botao: manual ? { rot: 'Não foi contratada', acao: (m) => {
        l.situacao = 'ativo'; delete l.contratadoEm; delete l.contrato; salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('O laudo voltou para os avisos.');
      } } : null,
    };
  }
  /** Laudo que vem da Área do cliente: cliente, laudo e datas seguem o serviço; aqui muda só a observação. */
  function editarLigado(l) {
    const at = aberto(l), ct = contratacaoUI(l);
    const botoes = [at
      ? { rot: 'Não vai renovar', esq: true, acao: async (m) => {
        if (!(await ui.confirmar({ titulo: 'Marcar como não renovado?', msg: 'O laudo sai da lista de contatos e vai para o Histórico.', ok: 'Marcar' }))) return;
        Object.assign(l, { situacao: 'encerrado', encerradoEm: hojeISO() }); salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('Movido para o Histórico.');
      } }
      : { rot: 'Reativar', esq: true, acao: (m) => { Object.assign(l, { situacao: 'ativo' }); delete l.encerradoEm; salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('Laudo reativado.'); } },
    ...(ct.botao ? [ct.botao] : []),
    { rot: 'Abrir o serviço', acao: (m) => { m.fechar(); location.hash = '#/area/' + (l.areaCliente || ''); } },
    { rot: 'Salvar', classe: 'primary', acao: (m) => {
      const o = $('[name=obs]', m.el).value.trim();
      if (o) l.obs = o; else delete l.obs;
      salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('Laudo atualizado.');
    } }];
    ui.abrirModal({
      titulo: 'Editar laudo', sub: esc(`${nomeCli(l)} · ${l.tipo}`) + (ativo(l) ? '' : ' · ' + esc(situacao(l).txt)),
      corpo: `${ct.aviso ? ct.aviso + '<div style="height:10px"></div>' : ''}<div class="rn-lig">${icone('pasta')}<span>Este laudo vem do serviço entregue na <b>Área do cliente</b>. Entregue em <b>${dataBR(l.entrega)}</b>, renova a cada ${anosDe(l)} ${anosDe(l) === 1 ? 'ano' : 'anos'}: <b>${dataBR(l.renovacao)}</b>. Para mudar cliente, laudo ou datas, edite o serviço lá.</span></div>
        <label class="f" style="margin-top:12px"><span>Observação</span><input class="inp" name="obs" value="${esc(l.obs || '')}" placeholder="Opcional. Ex.: torres A e B"></label>`,
      botoes,
    });
  }
  A['rn-editar'] = (b) => {
    const l = laudo(b.dataset.id); if (!l) return;
    if (l.areaId) { editarLigado(l); return; }
    const at = aberto(l), ct = contratacaoUI(l);
    const ant = [];
    for (let x = l.anteriorId && laudo(l.anteriorId); x && ant.length < 20; x = x.anteriorId && laudo(x.anteriorId)) ant.push(x);
    let f;
    const botoes = [{ rot: 'Excluir', classe: 'danger', esq: true, icone: 'lixo', acao: async (m) => {
      if (!(await ui.confirmar({ titulo: 'Excluir este registro?', msg: `${nomeCli(l)} · ${l.tipo}, renovação em ${dataBR(l.renovacao)}.`, ok: 'Excluir', perigo: true }))) return;
      store.excluir(T, l.id); m.fechar(); Sis.desenhar(true); ui.toast('Registro excluído.');
    } }];
    if (at) botoes.push({ rot: 'Não vai renovar', acao: async (m) => {
      if (!(await ui.confirmar({ titulo: 'Marcar como não renovado?', msg: 'O laudo sai da lista de contatos e vai para o Histórico.', ok: 'Marcar' }))) return;
      Object.assign(l, { situacao: 'encerrado', encerradoEm: hojeISO() }); salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('Movido para o Histórico.');
    } });
    else botoes.push({ rot: 'Reativar', acao: (m) => { Object.assign(l, { situacao: 'ativo' }); delete l.encerradoEm; salvar(l); m.fechar(); Sis.desenhar(true); ui.toast('Laudo reativado.'); } });
    if (ct.botao) botoes.push(ct.botao);
    botoes.push({ rot: 'Cancelar' }, {
      rot: 'Salvar', classe: 'primary', acao: (m) => {
        const v = f.ler(); if (!v) return;
        const mudouData = v.renovacao !== l.renovacao;
        Object.assign(l, v); if (!v.obs) delete l.obs;
        salvar(l); if (ativo(l)) filtroDe(l); m.fechar(); Sis.desenhar(true);
        if (mudouData && ativo(l)) oferecerAgenda(l.id, 'Data de renovação alterada');
        else ui.toast('Laudo atualizado.');
      },
    });
    ui.abrirModal({
      titulo: 'Editar laudo', sub: ativo(l) ? '' : esc(situacao(l).txt),
      corpo: ct.aviso + camposLaudo(Object.assign({}, l, { anos: anosDe(l) })) + (ant.length ? `<div class="rn-hist"><span class="secao-form">Ciclos anteriores</span>${ant.map((x) => `<div><span>${esc(x.tipo)}</span><span>entregue em ${dataBR(x.entrega)}</span></div>`).join('')}</div>` : ''),
      aoAbrir: (el) => { f = ligarCampos(el, l, false); },
      botoes,
    });
  };
  A['rn-renovar'] = (b) => {
    const l = laudo(b.dataset.id); if (!l) return;
    let f;
    ui.abrirModal({
      titulo: 'Registrar renovação', sub: esc(`${nomeCli(l)} · ${l.tipo}`),
      corpo: `<p class="small muted" style="margin:0">Laudo atual entregue em ${dataBR(l.entrega)}, renovação prevista para ${dataBR(l.renovacao)}. Informe a entrega do novo laudo.</p>`
        + camposLaudo({ entrega: hojeISO(), anos: anosDe(l), obs: l.obs }, { renovacaoSo: true }),
      aoAbrir: (el) => { f = ligarCampos(el, l, true); },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Registrar', classe: 'primary', acao: (m) => {
          const v = f.ler(); if (!v) return;
          const id = Sis.util.idCurto();
          const novo = Object.assign({ id, clienteId: l.clienteId, tipo: l.tipo, situacao: 'ativo', anteriorId: l.id, criadoEm: new Date().toISOString() }, v);
          if (!novo.obs) delete novo.obs;
          salvar(novo);
          Object.assign(l, { situacao: 'renovado', renovadoEm: v.entrega, proximoId: id });
          salvar(l); filtroDe(novo);
          m.fechar(); Sis.desenhar(true);
          oferecerAgenda(id, 'Renovação registrada');
        },
      }],
    });
  };
  A['rn-agenda'] = (b) => abrirAgenda(b.dataset.id);
  A['rn-contato'] = (b) => {
    const l = laudo(b.dataset.id); if (!l) return;
    if (l.contatoEm) delete l.contatoEm; else l.contatoEm = hojeISO();
    salvar(l); Sis.desenhar(true);
    ui.toast(l.contatoEm ? 'Contato registrado hoje.' : 'Contato desmarcado.');
  };

  /* ---------------- card do Início ---------------- */
  function cardInicio() {
    sincronizarContratos();
    const lista = laudos().filter(ativo).map((l) => ({ l, s: situacao(l) })).filter((x) => x.s.k === 'contatar' || x.s.k === 'vencido')
      .sort((a, b) => String(a.l.renovacao).localeCompare(String(b.l.renovacao)));
    if (!laudos().length) return '';
    const sem = lista.filter((x) => !x.l.contatoEm).length;
    return `<section class="card ord-3"><div class="ini-h"><h2>Renovações</h2><a href="#/renovacoes">${lista.length ? `${lista.length} para contatar` : 'Laudos'}</a></div><div class="bd">
      ${lista.length ? lista.slice(0, 5).map(({ l, s }) => `<a class="lin" href="#/renovacoes" style="text-decoration:none;color:inherit">
        <div style="min-width:0;flex:1"><div class="tit">${esc(nomeCli(l))}</div><div class="sub">${esc(l.tipo)}${l.contatoEm ? ` · contatado em ${dataBR(l.contatoEm)}` : ''}</div></div>
        <div class="dir"><span class="chip ${s.cls}">${esc(s.k === 'vencido' ? s.txt : dataBR(l.renovacao))}</span></div></a>`).join('')
        + (lista.length > 5 ? `<div class="ini-prox"><a href="#/renovacoes">Mais ${lista.length - 5}</a></div>` : '')
        + (sem && sem < lista.length ? `<div class="ini-prox">${sem} ainda sem contato</div>` : '')
        : `<div class="ini-vazio">Nenhum laudo vence nos próximos ${ANTECEDENCIA} dias.</div>`}
    </div></section>`;
  }

  /** Para o Início: laudos a contatar e vencidos, do mais urgente para o menos. */
  function pendentes() {
    sincronizarContratos();
    return laudos().filter(ativo).map((l) => ({ l, s: situacao(l) })).filter((x) => x.s.k === 'contatar' || x.s.k === 'vencido')
      .sort((a, b) => String(a.l.renovacao).localeCompare(String(b.l.renovacao)))
      .map(({ l, s }) => ({ id: l.id, cliente: nomeCli(l), tipo: l.tipo, renovacao: l.renovacao, contatoEm: l.contatoEm || '', vencido: s.k === 'vencido', txt: s.txt, cls: s.cls }));
  }

  /* ---------------- registro ---------------- */
  Sis.renovacoes = { cardInicio, pendentes, laudos, laudo, contagem, salvar, ativo, aberto, contratado, chaveTipo, sincronizarContratos, somaAnos, excluir: (id) => store.excluir(T, id) };
  Sis.modulo({
    id: 'renovacoes', nome: 'Renovações', desc: 'Laudos recorrentes', icone: 'repetir', sistema: true, render,
    buscar(t) {
      return laudos().filter((l) => norm(nomeCli(l) + ' ' + l.tipo).includes(t)).slice(0, 3)
        .map((l) => ({ tipo: 'Renovação', titulo: `${l.tipo}: ${nomeCli(l)}`, sub: `${situacao(l).txt} · renovação em ${dataBR(l.renovacao)}`, rota: '#/renovacoes' }));
    },
  });
})();
