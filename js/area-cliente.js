'use strict';
/* =========================================================
   Área do cliente (só você, no seu sistema)
   Clientes com o mesmo número da pasta do Drive, os serviços
   contratados organizados em pastas e documentos (modelos de
   AVCB, inspeção predial, inspeção de fachadas ou do seu jeito),
   contrato e pagamentos (copiados da carteira de clientes).
   No banco ficam só textos e links: os arquivos ficam no Drive.
   Tabela "portal" do projeto do Diário de obra:
     cliente: { nome, numero, carteiraId, obs }
     servico: grupo = cliente; { tipo, codigo, titulo, data, situacao, renovaAnos,
              estrutura: [nós], contratoUrl, contratoId, financeiro }
     modelo:  { nome, tipoPadrao, estrutura }   (id "modelo-<tipo>" muda um modelo pronto)
   ========================================================= */
(function () {
  const B = window.RDOB, R = window.RDO;
  const { $, $$, esc, norm, hojeISO, dataBR, uid, brl } = Sis.util;
  const { ui, icone } = Sis;
  const A = Sis.acoes;
  const T = 'portal';
  const URL_CLIENTES = (window.SOUZA_CONFIG && window.SOUZA_CONFIG.portal) || 'https://portal.souzaengenharia.com/';
  const SITUACOES = [['andamento', 'Em andamento', 'atencao'], ['entregue', 'Entregue', 'ok']];
  const TIPOS_OBRA = ['impermeabilizacao', 'fiscalizacao']; // painel da obra já marcado ao criar
  const NOME_LINK = { arquivo: 'Arquivo do Drive', doc: 'Documento Google', pasta: 'Pasta do Drive', link: 'Link' };

  /* ---------- dados ---------- */
  const clientes = () => B.store.dados(T, 'cliente').sort((a, b) => (Number(b.numero) || 0) - (Number(a.numero) || 0) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const cliente = (id) => { const r = id && B.store.get(T, id); return r && r.tipo === 'cliente' ? Object.assign({ id: r.id }, r.dados) : null; };
  const servico = (id) => { const r = id && B.store.get(T, id); return r && r.tipo === 'servico' ? Object.assign({ id: r.id, clienteId: r.grupo }, JSON.parse(JSON.stringify(r.dados)), { estrutura: JSON.parse(JSON.stringify(R.estruturaDe(r.dados))) }) : null; };
  const servicosDe = (cid) => B.store.lista(T, 'servico').filter((r) => r.grupo === cid).map((r) => servico(r.id)).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
  function salvarServico(s) {
    const d = Object.assign({}, s); delete d.id; delete d.clienteId; delete d.itens;
    if (Array.isArray(d.estrutura)) R.aplicarPagamento(d.estrutura, R.quitado(d.financeiro));
    B.store.salvar(T, s.id, 'servico', d, s.clienteId);
  }
  const obrasRdo = () => B.store.dados('obras', 'obra').sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
  const rotulo = (c) => `${c.numero ? c.numero + '. ' : ''}${c.nome}`;

  /* ---------- tipos de serviço (lista editável) ----------
     Registro "tipos-servico" (tipo config): [{ k, nome, anos, oculto }] na ordem que você deixou.
     Os prontos mantêm a chave (modelos, renovações e ofertas usam); os seus ganham uma chave nova.
     O nome vai junto em cada serviço (tipoNome), para o cliente ver o mesmo nome. */
  const ID_TIPOS = 'tipos-servico';
  function tipos() {
    const r = B.store.get(T, ID_TIPOS);
    const base = R.TIPOS_SERVICO.map(([k, nome, anos]) => ({ k, nome, anos: anos ? String(anos) : '', pronto: true }));
    const meus = r && Array.isArray(r.dados.tipos) ? r.dados.tipos : [];
    const lista = meus.length ? meus.map((t) => Object.assign({}, t, { pronto: base.some((b) => b.k === t.k) })) : base;
    base.forEach((b) => { if (!lista.some((t) => t.k === b.k)) lista.push(b); });
    return lista;
  }
  const tipoPor = (k) => tipos().find((t) => t.k === k) || null;
  const nomeTipo = (k) => { const t = tipoPor(k); return t ? t.nome : R.nomeTipo(k); };
  const opcoesTipo = (atual) => tipos().filter((t) => !t.oculto || t.k === atual).map((t) => `<option value="${esc(t.k)}" ${t.k === atual ? 'selected' : ''}>${esc(t.nome)}</option>`).join('');
  function modalTipos(aoSalvar) {
    const linha = (t) => `<div class="ac-tp ${t.oculto ? 'off' : ''}" data-k="${esc(t.k)}" data-pronto="${t.pronto ? '1' : ''}">
      <input class="inp" name="tnome" value="${esc(t.nome)}" placeholder="Ex.: Laudo de estanqueidade" aria-label="Nome do tipo">
      <input class="inp" name="tanos" inputmode="numeric" value="${esc(t.anos || '')}" placeholder="Não vence" aria-label="Renova a cada (anos)">
      <span class="ac-tp-a"><button type="button" class="btn icon sm" data-tp="sobe" aria-label="Subir">${icone('cima')}</button><button type="button" class="btn icon sm" data-tp="desce" aria-label="Descer">${icone('baixo')}</button>
      <button type="button" class="btn sm ghost" data-tp="${t.pronto ? 'ocultar' : 'excluir'}">${t.pronto ? (t.oculto ? 'Mostrar' : 'Ocultar') : 'Excluir'}</button></span></div>`;
    ui.abrirModal({
      titulo: 'Tipos de serviço', sub: 'O nome é o que o cliente vê. Renova a cada: o padrão quando você escolhe o tipo. Tipo oculto sai da lista; os serviços que já usam continuam iguais.',
      corpo: `<div class="ac-tp ac-tp-cab"><span>Nome</span><span>Renova a cada (anos)</span><span></span></div><div class="ac-tps" data-q="tps">${tipos().map(linha).join('')}</div>
        <button type="button" class="btn sm" data-tp="novo" style="margin-top:10px">${icone('mais')}Novo tipo</button>`,
      aoAbrir: (el) => {
        const box = $('[data-q=tps]', el);
        el.addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-tp]'); if (!b) return;
          ev.preventDefault();
          const row = b.closest('.ac-tp'), acao = b.dataset.tp;
          if (acao === 'novo') { box.insertAdjacentHTML('beforeend', linha({ k: 'tp-' + uid(), nome: '', anos: '' })); box.lastElementChild.querySelector('[name=tnome]').focus(); return; }
          if (acao === 'sobe' && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
          if (acao === 'desce' && row.nextElementSibling) row.parentNode.insertBefore(row.nextElementSibling, row);
          if (acao === 'ocultar') { row.classList.toggle('off'); b.textContent = row.classList.contains('off') ? 'Mostrar' : 'Ocultar'; }
          if (acao === 'excluir') row.remove();
        });
      },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar lista', classe: 'primary', acao: (m) => {
        const out = [];
        for (const row of $$('.ac-tps .ac-tp', m.el)) {
          const nome = $('[name=tnome]', row).value.trim();
          if (!nome) { if (!row.dataset.pronto) continue; $('[name=tnome]', row).classList.add('erro'); $('[name=tnome]', row).focus(); return; }
          const t = { k: row.dataset.k, nome, anos: $('[name=tanos]', row).value.replace(/\D/g, '') };
          if (row.classList.contains('off')) t.oculto = true;
          out.push(t);
        }
        // tipo seu excluído mas usado em algum serviço: fica oculto
        const usados = new Set(B.store.lista(T, 'servico').map((r) => r.dados.tipo));
        tipos().filter((t) => !t.pronto && !out.some((o) => o.k === t.k) && usados.has(t.k)).forEach((t) => out.push({ k: t.k, nome: t.nome, anos: t.anos || '', oculto: true }));
        B.store.salvar(T, ID_TIPOS, 'config', { tipos: out }, null);
        // o nome novo vai para os serviços (o cliente vê o mesmo nome)
        for (const r of B.store.lista(T, 'servico')) {
          const t = out.find((x) => x.k === r.dados.tipo);
          if (t && r.dados.tipoNome !== t.nome) B.store.salvar(T, r.id, 'servico', Object.assign({}, r.dados, { tipoNome: t.nome }), r.grupo);
        }
        m.fechar();
        ui.toast('Lista de tipos salva.');
        if (aoSalvar) aoSalvar();
      } }],
    });
  }

  /* ---------- modelos ---------- */
  const modelosSalvos = () => B.store.dados(T, 'modelo');
  /** Modelos disponíveis: os prontos (com a sua versão, se você mudou) e os que você salvou. */
  function modelos() {
    const salvos = modelosSalvos();
    const prontos = Object.keys(R.MODELOS).map((k) => {
      const meu = salvos.find((m) => m.id === 'modelo-' + k);
      return meu ? Object.assign({ pronto: k, mudado: true }, meu) : { id: 'modelo-' + k, pronto: k, nome: R.MODELOS[k].nome, tipoPadrao: k, estrutura: R.MODELOS[k].estrutura };
    });
    return prontos.concat(salvos.filter((m) => !/^modelo-/.test(m.id)).sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')));
  }
  const modelo = (id) => modelos().find((m) => m.id === id) || null;
  /** Modelo usado quando se cria um serviço deste tipo. */
  const modeloDoTipo = (tipo) => { const l = modelos().filter((m) => m.tipoPadrao === tipo); return l.find((m) => !m.pronto) || l[0] || null; };

  /* ---------- financeiro (carteira de clientes, outro projeto) ---------- */
  /** Resumo do contrato da carteira que vai para a área do cliente (só o necessário). */
  function finDe(cs) {
    if (!cs || !cs.contrato) return null;
    const ps = (cs.contrato.parcelas || []).map((p) => {
      const x = { desc: p.desc || '', valor: Number(p.valor) || 0, venc: p.venc || '', pago: !!p.pago, dataPago: p.pago ? p.dataPago || '' : '' };
      // boleto em aberto (linha e Pix) e nota fiscal (link oficial), quando houver
      const cb = Sis.cobranca ? Sis.cobranca.publico(p) : null;
      if (cb) x.cobranca = cb;
      return x;
    });
    return { valor: Number(cs.contrato.valor) || ps.reduce((t, p) => t + p.valor, 0), parcelas: ps };
  }
  const contratosCarteira = () => (Sis.comercial ? Sis.comercial.servicos().filter((s) => s.contrato && (s.etapa === 'aprovado' || (s.contrato.parcelas || []).length)) : []);
  /** Marca dos dados dos dois projetos: igual à da última conferência, não há o que conferir. */
  const marcaDados = () => `${Sis.store.versao()}/${B.store.versao()}`;
  /** Copia para a área do cliente o que mudou nos contratos ligados (roda no seu aparelho). */
  function sincronizarFinanceiro() {
    if (!Sis.comercial || !B.conectado || !B.conectado() || B.perfil() !== 'master') return 0;
    // só com os dois lados já baixados nesta sessão: num aparelho novo, a carteira ainda vazia apagaria os pagamentos do cliente
    if (!B.ultima() || !Sis.sync.info().ultima) return 0;
    if (sincronizarFinanceiro.feito === marcaDados()) return 0;
    let n = 0;
    for (const r of B.store.lista(T, 'servico')) {
      const cs = r.dados.contratoId ? Sis.comercial.servico(r.dados.contratoId) : null;
      // contrato que saiu da carteira: o cliente continua vendo o último retrato dos pagamentos
      const f = cs ? finDe(cs) : r.dados.financeiro || null;
      const mudouFin = !Sis.util.igual(f, r.dados.financeiro || null); // o banco devolve os campos em outra ordem
      // o que só sai depois do pagamento total: libera ao quitar, trava de novo se uma parcela voltar a ficar em aberto
      const est = Array.isArray(r.dados.estrutura) ? JSON.parse(JSON.stringify(r.dados.estrutura)) : null;
      const mudouTrava = !!est && R.aplicarPagamento(est, R.quitado(f));
      if (mudouFin || mudouTrava) {
        B.store.salvar(T, r.id, 'servico', Object.assign({}, r.dados, { financeiro: f }, est ? { estrutura: est } : {}), r.grupo);
        n++;
      }
    }
    sincronizarFinanceiro.feito = marcaDados();
    return n;
  }
  /* ---------- renovações (módulo do projeto principal) ----------
     Serviço entregue, com data e "renova a cada" vira um laudo nas Renovações (areaId = serviço).
     Mudou o serviço: o laudo acompanha. Voltou para "em andamento", perdeu a validade ou foi
     excluído: o laudo sai (se foi criado daqui) ou volta a ser avulso (se já existia).
     Cada cliente é um prédio: um ciclo novo do mesmo laudo para o mesmo cliente fecha o anterior
     como renovado. Serviço novo ainda em andamento deixa o anterior em "Renovação contratada". */
  const TIPO_RENOV = { spda: 'Laudo de SPDA', inspecao_predial: 'Inspeção Predial', fachada: 'Inspeção de Fachada', avcb: 'AVCB' };
  const tipoRenov = (k) => TIPO_RENOV[k] || nomeTipo(k);
  const PERTO = 180; // dias: avulso registrado perto da mesma entrega é o mesmo laudo
  const diasEntre = (a, b) => Math.round((Sis.util.deISO(b) - Sis.util.deISO(a)) / 86400000);
  const renova = (d) => !!(d && d.situacao === 'entregue' && /^\d{4}-\d{2}-\d{2}$/.test(d.data || '') && Number(d.renovaAnos) >= 1);
  /** Chave do tipo para comparar com Clientes e Renovações. */
  const chaveDe = (k) => (R.TIPOS_SERVICO.some((t) => t[0] === k) ? k : Sis.renovacoes ? Sis.renovacoes.chaveTipo(nomeTipo(k)) : k);
  /** Serviços da área para as Renovações conferirem contratos (null enquanto a área não carregou). */
  /** Serviços com a ART ainda sem link, para o aviso no Início. null quando a Área do cliente não está neste aparelho. */
  function artPendentes() {
    if (!B || !B.store || !B.perfil || B.perfil() !== 'master') return null;
    const svs = B.store.lista(T, 'servico');
    if (!svs.length) return null;
    return svs.map((r) => {
      const a = R.acharArt(R.estruturaDe(r.dados));
      if (!a || a.url) return null;
      const c = cliente(r.grupo);
      return { id: r.id, clienteId: r.grupo, cliente: c ? c.nome : '', servico: r.dados.titulo || nomeTipo(r.dados.tipo), desde: String(r.dados.criadoEm || r.dados.data || '').slice(0, 10) };
    }).filter(Boolean).sort((x, y) => x.desde.localeCompare(y.desde));
  }
  function servicosArea() {
    if (!B.pronto || !B.pronto() || !B.conectado() || B.perfil() !== 'master' || !B.ultima()) return null;
    return B.store.lista(T, 'servico').map((r) => {
      const c = B.store.get(T, r.grupo), d = r.dados;
      const cart = c ? c.dados.carteiraId || ((Sis.clientes.porNome(c.dados.nome) || {}).id || '') : '';
      return { id: r.id, carteiraId: cart, chave: chaveDe(d.tipo), situacao: d.situacao, desde: String(d.data || d.criadoEm || '').slice(0, 10), contratoId: d.contratoId || '' };
    });
  }
  const laudoDo = (sid) => (Sis.renovacoes && Sis.renovacoes.laudos ? Sis.renovacoes.laudos().find((l) => l.areaId === sid) : null);
  /** Cliente do cadastro único ligado ao cliente da área: liga pelo nome ou cadastra, se ainda não tiver. */
  function carteiraDe(cid) {
    const r = B.store.get(T, cid); if (!r) return '';
    if (r.dados.carteiraId && Sis.clientes.get(r.dados.carteiraId)) return r.dados.carteiraId;
    const c = Sis.clientes.porNome(r.dados.nome);
    const id = c ? c.id : Sis.clientes.criar(r.dados.nome);
    B.store.salvar(T, r.id, 'cliente', Object.assign({}, r.dados, { carteiraId: id }), r.grupo);
    return id;
  }
  function sincronizarRenovacoes() {
    const RN = Sis.renovacoes;
    // só com os dois lados já sincronizados nesta sessão, para não duplicar nada
    if (!RN || !RN.salvar || !B.conectado || !B.conectado() || B.perfil() !== 'master' || !B.ultima() || !Sis.sync.info().ultima) return null;
    const out = { criados: [], atualizados: 0, removidos: 0 };
    if (sincronizarRenovacoes.feito === marcaDados()) return out;
    const ls = RN.laudos(), porArea = new Map(ls.filter((l) => l.areaId).map((l) => [l.areaId, l]));
    const CAMPOS = ['clienteId', 'tipo', 'entrega', 'anos', 'renovacao', 'areaCliente'];
    for (const r of B.store.lista(T, 'servico')) {
      const d = r.dados;
      if (!renova(d)) continue;
      const clienteId = carteiraDe(r.grupo); if (!clienteId) continue;
      const anos = Number(d.renovaAnos);
      const quer = { clienteId, tipo: tipoRenov(d.tipo), entrega: d.data, anos, renovacao: RN.somaAnos(d.data, anos), areaId: r.id, areaCliente: r.grupo };
      const meu = porArea.get(r.id);
      if (meu) {
        if (RN.aberto(meu) && CAMPOS.some((k) => meu[k] !== quer[k])) { RN.salvar(Object.assign(meu, quer)); out.atualizados++; }
        continue;
      }
      const chave = RN.chaveTipo(quer.tipo);
      const mesmo = (l) => RN.aberto(l) && l.clienteId === clienteId && RN.chaveTipo(l.tipo) === chave;
      // o mesmo laudo já registrado à mão (avulso ou "Registrar renovação"): passa a seguir o serviço
      const avulso = ls.find((l) => !l.areaId && mesmo(l) && Math.abs(diasEntre(l.entrega, quer.entrega)) <= PERTO);
      if (avulso) { RN.salvar(Object.assign(avulso, quer)); porArea.set(r.id, avulso); out.atualizados++; continue; }
      // já existe um ciclo mais novo: este serviço é de um ciclo passado e não entra
      if (ls.some((l) => mesmo(l) && l.entrega > quer.entrega)) continue;
      const anterior = ls.filter((l) => mesmo(l) && l.entrega < quer.entrega).sort((a, b) => String(b.entrega).localeCompare(String(a.entrega)))[0];
      const id = Sis.util.idCurto();
      const novo = Object.assign({ id, situacao: 'ativo', origem: 'area', criadoEm: new Date().toISOString() }, quer, d.codigo ? { obs: d.codigo } : {}, anterior ? { anteriorId: anterior.id } : {});
      RN.salvar(novo); ls.push(novo); porArea.set(r.id, novo);
      if (anterior) RN.salvar(Object.assign(anterior, { situacao: 'renovado', renovadoEm: quer.entrega, proximoId: id }));
      out.criados.push(novo);
    }
    // serviços que deixaram de valer: excluídos, de volta a "em andamento" ou sem validade
    for (const l of RN.laudos()) {
      if (!l.areaId || !RN.aberto(l)) continue;
      const r = B.store.bruto(T, l.areaId);
      if (!r || (!r.excluido && renova(r.dados))) continue; // ainda não chegou a este aparelho, ou continua valendo
      if (l.origem === 'area') {
        RN.excluir(l.id);
        const ant = l.anteriorId && RN.laudo(l.anteriorId);
        if (ant && ant.situacao === 'renovado' && ant.proximoId === l.id) { Object.assign(ant, { situacao: 'ativo' }); delete ant.renovadoEm; delete ant.proximoId; RN.salvar(ant); }
      } else { delete l.areaId; delete l.areaCliente; RN.salvar(l); }
      out.removidos++;
    }
    // renovação já contratada (Clientes ou serviço novo em andamento) sai dos avisos
    if (RN.sincronizarContratos) RN.sincronizarContratos();
    // o cliente vê "Renovação em andamento" no serviço antigo
    const dep = new Map(RN.laudos().filter((x) => x.areaId).map((x) => [x.areaId, x]));
    for (const r of B.store.lista(T, 'servico')) {
      const l = dep.get(r.id);
      const quer = !!(l && RN.contratado(l));
      if (!!r.dados.renovando !== quer) {
        const d = Object.assign({}, r.dados); if (quer) d.renovando = true; else delete d.renovando;
        B.store.salvar(T, r.id, 'servico', d, r.grupo);
      }
    }
    sincronizarRenovacoes.feito = marcaDados();
    return out;
  }

  /* ---------- contrato aprovado em Clientes: criar o serviço aqui? ---------- */
  function oferecerDoContrato(sid) {
    if (!Sis.comercial || !B.conectado || !B.conectado() || B.perfil() !== 'master') return;
    const cs = Sis.comercial.servico(sid); if (!cs) return;
    if (B.store.lista(T, 'servico').some((r) => r.dados.contratoId === sid)) return; // já está na área
    const nomeCad = Sis.clientes.nome(cs.clienteId) || '';
    const c = clientes().find((x) => x.carteiraId === cs.clienteId) || clientes().find((x) => !x.carteiraId && norm(x.nome) === norm(nomeCad)) || null;
    const ch = RN0().chaveTipo(cs.tipo);
    const tp = tipos().find((t) => t.k === ch) || tipos().find((t) => norm(t.nome) === norm(cs.tipo)) || tipoPor('outro');
    const ano = hojeISO().slice(0, 4);
    // o mesmo código do contrato ou do orçamento aprovado
    const ctr = Sis.contratos ? Sis.contratos.doServico(sid) : null, orc = Sis.orcamentos ? Sis.orcamentos.doServico(sid).find((o) => o.status === 'aprovado') : null;
    const cod0 = (ctr && ctr.codigo) || (orc && orc.codigo) || `SE${c ? c.numero || '' : Sis.clientes.numero(cs.clienteId)}`;
    ui.abrirModal({
      titulo: 'Criar na Área do cliente?', sub: esc(`${nomeCad || 'Cliente'} · ${cs.tipo}`),
      corpo: `<p class="msg" style="margin-top:0">${c ? `O serviço entra <b>em andamento</b> em <b>${esc(rotulo(c))}</b>` : 'Este cliente ainda não está na Área do cliente. Ele é criado junto, com o serviço <b>em andamento</b>'}, com as pastas do modelo e ligado a este contrato: as parcelas aparecem para o cliente.</p>
        <div class="grid2">${c ? '' : `<label class="f"><span>Nº da pasta</span><input class="inp" name="numero" inputmode="numeric" placeholder="Ex.: 231" value="${esc(Sis.clientes.numero(cs.clienteId))}"></label>
          <label class="f"><span>Nome (como o cliente vê)</span><input class="inp" name="nome" value="${esc(nomeCad)}"></label>`}
          <label class="f"><span>Tipo</span><select class="inp" name="tipo">${opcoesTipo(tp ? tp.k : 'outro')}</select></label>
          <label class="f"><span>Código</span><input class="inp" name="codigo" value="${esc(cod0)}" autocapitalize="characters" spellcheck="false"></label>
          <label class="f span2"><span>Título (como o cliente vê)</span><input class="inp" name="titulo" value="${esc(tp && tp.k !== 'outro' ? `${tp.nome} ${ano}` : `${cs.tipo} ${ano}`)}"></label>
          <label class="chk span2"><input type="checkbox" name="painel" ${tp && TIPOS_OBRA.includes(tp.k) ? 'checked' : ''}> <span>É uma obra: painel com avanço, aditivos, comunicados e diário de obra</span></label></div>`,
      aoAbrir: (el) => {
        const num = $('[name=numero]', el), cod = $('[name=codigo]', el);
        if (num) num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, ''); if (/^SE\d*$/i.test(cod.value)) cod.value = 'SE' + num.value; });
      },
      botoes: [{ rot: 'Agora não' }, { rot: 'Criar na Área do cliente', classe: 'primary', acao: (m) => {
        const v = (n) => ($(`[name=${n}]`, m.el) ? $(`[name=${n}]`, m.el).value.trim() : '');
        let cid = c && c.id;
        if (!cid) {
          if (!v('nome')) { $('[name=nome]', m.el).classList.add('erro'); return; }
          const dup = v('numero') && clientes().find((x) => String(x.numero) === v('numero'));
          if (dup) { ui.toast(`O número ${v('numero')} já é de ${dup.nome}.`); return; }
          const dupCad = v('numero') && Sis.clientes.porNumero(v('numero'));
          if (dupCad && dupCad.id !== cs.clienteId) { ui.toast(`O número ${v('numero')} já é de ${dupCad.nome} no cadastro de Clientes.`); return; }
          cid = uid();
          B.store.salvar(T, cid, 'cliente', { nome: v('nome'), numero: v('numero'), obs: '', carteiraId: cs.clienteId }, null);
          if (v('numero') && Sis.clientes.numero(cs.clienteId) !== v('numero')) Sis.clientes.alterar(cs.clienteId, { numero: v('numero') });
        }
        const k = v('tipo'), md = modeloDoTipo(k), t = tipoPor(k);
        const nv = { id: uid(), clienteId: cid, tipo: k, tipoNome: nomeTipo(k), codigo: v('codigo'), titulo: v('titulo') || nomeTipo(k), data: hojeISO(), situacao: 'andamento',
          renovaAnos: t && t.anos ? String(t.anos) : '', estrutura: R.comArt(md ? R.copiarEstrutura(md.estrutura, { semLinks: true }) : []), contratoId: cs.id, financeiro: finDe(cs), criadoEm: new Date().toISOString() };
        if ($('[name=painel]', m.el).checked && Sis.areaObra) nv.painel = Sis.areaObra.painelDe(nv);
        if (ctr && ctr.linkAssinado) nv.contratoUrl = ctr.linkAssinado;
        salvarServico(nv);
        m.fechar();
        sincronizarRenovacoes();
        ui.toast('Serviço criado na Área do cliente, em andamento.');
        Sis.desenhar(true);
      } }],
    });
  }
  const RN0 = () => Sis.renovacoes || { chaveTipo: (x) => norm(x || '') };
  /* ---------- número da pasta: o mesmo no cadastro de Clientes e na Área do cliente ---------- */
  function sincronizarNumeros() {
    if (!B.conectado || !B.conectado() || B.perfil() !== 'master' || !B.ultima() || !Sis.sync.info().ultima) return;
    for (const r of B.store.lista(T, 'cliente')) {
      const cart = r.dados.carteiraId; if (!cart || !Sis.clientes.get(cart)) continue;
      const nCad = Sis.clientes.numero(cart), nArea = String(r.dados.numero || '');
      if (nCad && nCad !== nArea) B.store.salvar(T, r.id, 'cliente', Object.assign({}, r.dados, { numero: nCad }), r.grupo); // vale o do cadastro
      else if (!nCad && nArea && !Sis.clientes.porNumero(nArea)) Sis.clientes.alterar(cart, { numero: nArea }); // cadastro ainda sem número
    }
  }
  let _tFin = null;
  const agendarFin = () => { clearTimeout(_tFin); _tFin = setTimeout(() => { sincronizarFinanceiro(); sincronizarRenovacoes(); sincronizarNumeros(); }, 1500); };

  /* ---------- árvore (serviço ou modelo) ---------- */
  const descreverNo = (n, modelo) => {
    const pag = !!(n.bloqueio && n.bloqueio.pagamento);
    if (pag && modelo) return { txt: 'Só sai depois do pagamento total', cls: 'bloq' };
    if (pag && n.bloqueio.ativo) return { txt: `Travado até o pagamento total${n.url || R.temConteudo(n) ? '' : ' · ainda sem link'}`, cls: 'bloq' };
    if (n.bloqueio && (modelo || n.bloqueio.ativo)) return { txt: modelo ? 'Começa bloqueado em cada serviço' : 'Bloqueado para o cliente', cls: 'bloq' };
    const k = (n.filhos || []).length, itens = `${k} ${k === 1 ? 'item' : 'itens'}`;
    if (R.ehArt(n) && !n.url) return modelo ? { txt: 'Documento · entra em todo serviço', cls: 'vazio' } : { txt: 'Falta a ART · cole o link quando ela sair', cls: 'falta' };
    if (n.url) { const d = R.drive(n.url); return { txt: (d ? NOME_LINK[d.tipo] : 'Link') + (n.tipo === 'pasta' && k ? ` · mais ${itens}` : '') + (pag ? ' · liberado com o pagamento' : ''), cls: 'ok' }; }
    if (n.tipo === 'pasta' && R.temConteudo(n)) return { txt: itens, cls: 'ok' };
    const vazio = n.vazio === 'oculta' ? 'oculta enquanto vazia' : 'aparece "Em elaboração"';
    return { txt: modelo ? (n.tipo === 'pasta' ? `Pasta · ${vazio}` : `Documento · ${vazio}`) : `${n.tipo === 'pasta' ? 'Vazia' : 'Sem link'} · ${vazio}`, cls: 'vazio' };
  };
  function htmlArvore(lista, dono, modelo, nivel = 0) {
    return (lista || []).map((n, i) => {
      const dsc = descreverNo(n, modelo), k = (n.filhos || []).length;
      const base = `data-dono="${esc(dono)}" data-no="${esc(n.id)}"`;
      return `<li class="ac-no ${n.tipo} ${dsc.cls}" style="--n:${nivel}">
        <span class="ac-no-ic">${icone(n.bloqueio && n.bloqueio.ativo ? 'cadeado' : n.tipo === 'pasta' ? 'pasta' : 'nota')}</span>
        <span class="ac-no-t">${n.url ? `<a href="${esc((R.drive(n.url) || {}).abrir || n.url)}" target="_blank" rel="noopener"><b>${esc(n.nome)}</b></a>` : `<b>${esc(n.nome)}</b>`}<small>${esc(dsc.txt)}</small></span>
        <span class="ac-no-a">
          ${n.bloqueio && !modelo && !(n.bloqueio.pagamento && !n.bloqueio.ativo) ? `<button class="btn sm ${n.bloqueio.ativo ? '' : 'ghost'}" data-a="ac-no-bloq" ${base}>${n.bloqueio.pagamento ? 'Liberar agora' : n.bloqueio.ativo ? 'Liberar para o cliente' : 'Bloquear de novo'}</button>` : ''}
          ${!modelo ? `<button class="btn sm ${n.url || (n.tipo === 'pasta' && k) ? 'ghost' : ''}" data-a="ac-no-link" ${base} title="${n.tipo === 'pasta' ? 'Link da pasta no Drive: o cliente abre a pasta direto' : 'Link do arquivo ou da pasta no Drive'}">${n.url ? 'Trocar link' : 'Colar link'}</button>` : ''}
          ${n.tipo === 'pasta' ? `<button class="btn sm ghost" data-a="ac-no-novo" data-t="doc" ${base} title="Documento dentro desta pasta">${icone('mais')}Documento</button><button class="btn sm ghost" data-a="ac-no-novo" data-t="pasta" ${base} title="Pasta dentro desta pasta">${icone('mais')}Pasta</button>` : ''}
          <button class="btn icon sm" data-a="ac-no-mover" data-d="-1" ${base} ${i === 0 ? 'disabled' : ''} aria-label="Subir">${icone('esq')}</button><button class="btn icon sm" data-a="ac-no-mover" data-d="1" ${base} ${i === lista.length - 1 ? 'disabled' : ''} aria-label="Descer">${icone('dir')}</button>
          <button class="btn icon sm" data-a="ac-no-editar" ${base} aria-label="Editar">${icone('editar')}</button></span></li>
        ${n.tipo === 'pasta' && (n.filhos || []).length ? htmlArvore(n.filhos, dono, modelo, nivel + 1) : ''}`;
    }).join('');
  }
  /** Dono da árvore: um serviço ("s:<id>") ou um modelo ("m:<id>"). */
  function dono(ref) {
    const [k, id] = String(ref).split(':');
    if (k === 's') {
      const s = servico(id); if (!s) return null;
      return { modelo: false, estrutura: s.estrutura, fin: s.financeiro || null, salvar: (e) => { s.estrutura = e; salvarServico(s); } };
    }
    const m = modelo(id); if (!m) return null;
    return { modelo: true, estrutura: JSON.parse(JSON.stringify(m.estrutura || [])), salvar: (e) => salvarModelo(Object.assign({}, m, { estrutura: e })) };
  }
  function salvarModelo(m) {
    const d = { nome: m.nome, tipoPadrao: m.tipoPadrao || '', estrutura: m.estrutura || [] };
    B.store.salvar(T, m.id, 'modelo', d, null);
  }
  /** Janela de uma posição: nova (documento, link ou pasta) ou editar. */
  function modalNo(ref, { noId = null, paiId = null, tipo = null } = {}) {
    const d = dono(ref); if (!d) return;
    const est = d.estrutura;
    const achado = noId ? R.acharNo(est, noId) : null;
    const n = achado ? achado.no : { id: R.idNo(), tipo: tipo === 'pasta' ? 'pasta' : 'doc', nome: '', url: '', vazio: 'elaboracao', filhos: tipo === 'pasta' ? [] : undefined };
    const novo = !noId;
    const titulo = novo ? (n.tipo === 'pasta' ? 'Nova pasta' : 'Novo documento') : `Editar "${n.nome}"`;
    const pagAntes = !!(n.bloqueio && n.bloqueio.pagamento);
    const msgAntes = n.bloqueio ? n.bloqueio.msg : '';
    ui.abrirModal({
      titulo,
      sub: d.modelo ? (n.tipo === 'pasta' ? 'Pasta: agrupa documentos e outras pastas. Os links são colados em cada serviço.' : 'Posição de documento: o link é colado em cada serviço.')
        : n.tipo === 'pasta' ? 'Cole o link da pasta do Drive e o cliente abre direto nela. Também dá para pôr documentos e pastas dentro.' : 'Cole o link do arquivo ou da pasta no Drive.',
      corpo: `<label class="f req"><span>Nome (como o cliente vê)</span><input class="inp" name="nome" value="${esc(n.nome)}" placeholder="${n.tipo === 'pasta' ? 'Ex.: Projeto aprovado' : 'Ex.: Laudo, ART, Fotos da inspeção'}" ${novo ? 'autofocus' : ''}></label>
        ${!d.modelo ? `<label class="f" style="margin-top:10px"><span>${n.tipo === 'pasta' ? 'Link da pasta no Drive' : 'Link do Drive (arquivo ou pasta)'}: pode ficar em branco por enquanto</span><input class="inp" name="url" value="${esc(n.url || '')}" placeholder="Cole aqui o link copiado no Drive" autocapitalize="off" spellcheck="false"></label><p class="small ac-detec" data-q="detec"></p>` : ''}
        ${`<div class="f" style="margin-top:12px"><span class="small" style="font-weight:500;color:var(--ink-2)">Enquanto estiver vazio</span><div class="ac-vazio">
          <label><input type="radio" name="vazio" value="elaboracao" ${n.vazio !== 'oculta' ? 'checked' : ''}> Aparece "Em elaboração"</label><label><input type="radio" name="vazio" value="oculta" ${n.vazio === 'oculta' ? 'checked' : ''}> Fica oculto</label></div></div>`}
        <label class="chk ac-pag" style="margin-top:12px"><input type="checkbox" name="pag" ${pagAntes ? 'checked' : ''}> <span>Só liberar para o cliente depois do pagamento total do serviço${d.modelo ? '' : ` <small class="muted">(${esc(estadoPag(d.fin))})</small>`}</span></label>
        <div data-q="manual" ${pagAntes ? 'hidden' : ''}>${n.bloqueio && d.modelo ? '<p class="small muted" style="margin:12px 0 0">Em cada serviço novo esta pasta começa bloqueada. Você libera no próprio serviço, quando quiser.</p>' : ''}
        ${n.bloqueio && !d.modelo ? `<label class="chk" style="margin-top:12px"><input type="checkbox" name="bloq" ${n.bloqueio.ativo ? 'checked' : ''}> <span>Bloqueado para o cliente (os links não saem do sistema)</span></label>` : ''}</div>
        <label class="f" style="margin-top:8px" data-q="msgbox" ${n.bloqueio || pagAntes ? '' : 'hidden'}><span>Mensagem que o cliente vê</span><textarea class="inp" name="msg" rows="2">${esc((n.bloqueio && n.bloqueio.msg) || (pagAntes ? R.MSG_PAGAMENTO : R.MSG_PRELIMINAR))}</textarea></label>
        ${!d.modelo ? '<p class="small muted" style="margin:12px 0 0">No Drive: botão direito > Compartilhar > Acesso geral: <b>Qualquer pessoa com o link</b>, como <b>Leitor</b> > Copiar link.</p>' : ''}`,
      aoAbrir: (el) => {
        const u = $('[name=url]', el), det = $('[data-q=detec]', el), nome = $('[name=nome]', el);
        const pg = $('[name=pag]', el), msg = $('[name=msg]', el);
        pg.addEventListener('change', () => {
          $('[data-q=manual]', el).hidden = pg.checked;
          $('[data-q=msgbox]', el).hidden = !pg.checked && !n.bloqueio;
          // troca a mensagem padrão junto com o tipo de trava (a que você escreveu fica)
          if (!msg.value.trim() || msg.value === R.MSG_PAGAMENTO || msg.value === R.MSG_PRELIMINAR) msg.value = pg.checked ? R.MSG_PAGAMENTO : msgAntes && !pagAntes ? msgAntes : R.MSG_PRELIMINAR;
        });
        if (u && !novo) setTimeout(() => u.focus(), 30);
        if (!u) return;
        const ver = () => {
          const x = R.drive(u.value);
          det.className = 'small ac-detec ' + (x ? (x.tipo === 'link' ? 'aviso' : 'ok') : '');
          det.innerHTML = !u.value.trim() ? '' : !x ? 'Isso não parece um link.' : x.tipo === 'pasta' ? `${icone('pasta')}Pasta do Drive: o cliente vê a lista de arquivos dentro do portal.` : x.tipo === 'link' ? `${icone('info')}Não é do Google Drive: o cliente abre em outra aba.` : `${icone('nota')}${x.tipo === 'doc' ? 'Documento Google' : 'Arquivo do Drive'}: o cliente abre dentro do portal e pode baixar.`;
          if (!nome.value.trim() && x && x.tipo === 'pasta' && /fotos?/i.test(u.value)) nome.value = 'Fotos';
        };
        u.addEventListener('input', ver); ver();
      },
      botoes: [
        ...(novo ? [] : [{ rot: n.tipo === 'pasta' ? 'Excluir pasta' : 'Excluir', classe: 'danger', esq: true, acao: async (m) => {
          if (n.tipo === 'pasta' && R.temConteudo(n) && !(await ui.confirmar({ titulo: `Excluir a pasta "${n.nome}"?`, msg: 'Os links dentro dela também saem da área do cliente. Os arquivos no Drive não são tocados.', ok: 'Excluir', perigo: true }))) return;
          if (!d.modelo && R.ehArt(n) && !(await ui.confirmar({ titulo: 'Excluir a ART deste serviço?', msg: 'Todo serviço tem ART. Sem ela o serviço fica marcado com "Incluir ART" até você colocar de novo.', ok: 'Excluir', perigo: true }))) return;
          achado.lista.splice(achado.lista.indexOf(n), 1); d.salvar(est); m.fechar(); Sis.desenhar(true);
        } }]),
        { rot: 'Cancelar' },
        { rot: novo ? 'Adicionar' : 'Salvar', classe: 'primary', acao: (m) => {
          const v = (k) => ($(`[name=${k}]`, m.el) ? $(`[name=${k}]`, m.el).value.trim() : '');
          if (!v('nome')) { $('[name=nome]', m.el).classList.add('erro'); return; }
          const url = v('url');
          if (!d.modelo && url && !R.drive(url)) { $('[name=url]', m.el).classList.add('erro'); return; }
          n.nome = v('nome');
          if (!d.modelo) n.url = url;
          const vz = $('[name=vazio]:checked', m.el); if (vz) n.vazio = vz.value;
          const pag = $('[name=pag]', m.el).checked;
          if (pag) n.bloqueio = { pagamento: true, ativo: d.modelo ? true : !R.quitado(d.fin), msg: v('msg') || R.MSG_PAGAMENTO };
          else if (pagAntes) delete n.bloqueio;
          else if (n.bloqueio) n.bloqueio = { ativo: d.modelo ? true : !!($('[name=bloq]', m.el) || {}).checked, msg: v('msg') || R.MSG_PRELIMINAR };
          if (novo) {
            if (paiId) { const p = R.acharNo(est, paiId); if (!p) return; (p.no.filhos = p.no.filhos || []).push(n); } else est.push(n);
          }
          d.salvar(est); m.fechar(); Sis.desenhar(true);
        } },
      ],
    });
  }
  /** "Pago R$ x de R$ y (z%)", "Contrato quitado" ou "Sem contrato ligado". */
  function estadoPag(f) {
    if (!f) return 'Sem contrato da carteira ligado: fica travado até você liberar';
    const r = R.resumoFinanceiro(f);
    if (R.quitado(f)) return 'Contrato quitado';
    return `Pago ${brl(r.pago)} de ${brl(r.total)} (${Math.round(r.pct)}%)`;
  }
  /** Marca, de uma vez, as posições que só saem para o cliente depois do pagamento total. */
  function modalPagamento(sid) {
    const s = servico(sid); if (!s) return;
    const est = JSON.parse(JSON.stringify(s.estrutura || []));
    const linhas = (l, nivel, travadoPai) => (l || []).map((n) => {
      const pag = !!(n.bloqueio && n.bloqueio.pagamento), manual = !!(n.bloqueio && !n.bloqueio.pagamento && n.bloqueio.ativo);
      return `<label class="ac-pg-l" style="--n:${nivel}"><input type="checkbox" data-no="${esc(n.id)}" ${pag || travadoPai ? 'checked' : ''} ${travadoPai ? 'disabled' : ''}>
        ${icone(n.tipo === 'pasta' ? 'pasta' : 'nota')}<span><b>${esc(n.nome)}</b>${travadoPai ? '<small>Vai junto com a pasta</small>' : manual ? '<small>Já bloqueado à mão</small>' : !n.url && !R.temConteudo(n) ? '<small>Ainda sem link</small>' : ''}</span></label>
        ${n.tipo === 'pasta' ? linhas(n.filhos, nivel + 1, travadoPai || pag) : ''}`;
    }).join('');
    const f = s.financeiro || null;
    ui.abrirModal({
      titulo: 'Liberar com o pagamento', sub: 'Marque o que o cliente só recebe depois do pagamento total. Até lá ele vê o item com um cadeado e a mensagem; o link nem sai do sistema. Ao quitar, tudo é liberado sozinho.',
      corpo: `<p class="ac-pg-est ${R.quitado(f) ? 'ok' : f ? '' : 'aviso'}">${icone(R.quitado(f) ? 'check' : f ? 'info' : 'alerta')}<span>${esc(estadoPag(f))}${f && !R.quitado(f) ? '. Libera quando a última parcela for marcada como paga em Clientes.' : ''}</span></p>
        <div class="ac-pg">${linhas(est, 0, false)}</div>`,
      aoAbrir: (el) => el.addEventListener('change', (ev) => {
        const cb = ev.target.closest('input[data-no]'); if (!cb) return;
        // pasta marcada leva tudo o que está dentro
        const a = R.acharNo(est, cb.dataset.no); if (!a || a.no.tipo !== 'pasta') return;
        const ids = []; const junta = (l) => (l || []).forEach((x) => { ids.push(x.id); junta(x.filhos); }); junta(a.no.filhos);
        ids.forEach((id) => { const c = $(`input[data-no="${CSS.escape(id)}"]`, el); if (!c) return; c.disabled = cb.checked; if (cb.checked) c.checked = true; const sm = c.parentElement.querySelector('small'); if (cb.checked) { if (sm) sm.textContent = 'Vai junto com a pasta'; else c.parentElement.querySelector('span').insertAdjacentHTML('beforeend', '<small>Vai junto com a pasta</small>'); } else if (sm && sm.textContent === 'Vai junto com a pasta') { sm.remove(); c.checked = false; } });
      }),
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => {
        const pago = R.quitado(f);
        let k = 0;
        const aplicar = (l) => (l || []).forEach((n) => {
          const c = $(`input[data-no="${CSS.escape(n.id)}"]`, m.el);
          const marcado = c && c.checked && !c.disabled;
          if (marcado) { if (!(n.bloqueio && n.bloqueio.pagamento)) n.bloqueio = { pagamento: true, ativo: !pago, msg: R.MSG_PAGAMENTO }; k++; }
          else if (n.bloqueio && n.bloqueio.pagamento) delete n.bloqueio;
          aplicar(n.filhos);
        });
        aplicar(est);
        s.estrutura = est; salvarServico(s); m.fechar(); Sis.desenhar(true);
        ui.toast(!k ? 'Nada travado pelo pagamento.' : pago ? `${k} ${k === 1 ? 'item marcado' : 'itens marcados'}. O contrato já está quitado: continuam liberados.` : `${k} ${k === 1 ? 'item só sai' : 'itens só saem'} depois do pagamento total.`);
      } }],
    });
  }
  A['ac-sv-pag'] = (b) => modalPagamento(b.dataset.id);
  A['ac-no-novo'] = (b) => modalNo(b.dataset.dono, { paiId: b.dataset.no || null, tipo: b.dataset.t });
  A['ac-no-editar'] = (b) => modalNo(b.dataset.dono, { noId: b.dataset.no });
  A['ac-no-link'] = (b) => modalNo(b.dataset.dono, { noId: b.dataset.no });
  A['ac-no-mover'] = (b) => {
    const d = dono(b.dataset.dono); if (!d) return;
    const a = R.acharNo(d.estrutura, b.dataset.no); if (!a) return;
    const i = a.lista.indexOf(a.no), j = i + Number(b.dataset.d);
    if (j < 0 || j >= a.lista.length) return;
    [a.lista[i], a.lista[j]] = [a.lista[j], a.lista[i]];
    d.salvar(d.estrutura); Sis.desenhar(true);
  };
  A['ac-no-bloq'] = async (b) => {
    const d = dono(b.dataset.dono); if (!d) return;
    const a = R.acharNo(d.estrutura, b.dataset.no); if (!a || !a.no.bloqueio) return;
    if (a.no.bloqueio.pagamento) {
      if (!(await ui.confirmar({ titulo: `Liberar "${a.no.nome}" antes do pagamento total?`, msg: `${estadoPag(d.fin)}. O cliente passa a ver e abrir o que estiver nesta posição agora; ela deixa de esperar o pagamento.`, ok: 'Liberar agora' }))) return;
      a.no.bloqueio = { ativo: false, msg: a.no.bloqueio.msg };
      d.salvar(d.estrutura); Sis.desenhar(true); ui.toast('Liberado para o cliente.');
      return;
    }
    if (a.no.bloqueio.ativo && !d.modelo && !(await ui.confirmar({ titulo: `Liberar "${a.no.nome}" para o cliente?`, msg: 'O cliente passa a ver e abrir o que estiver nesta posição.', ok: 'Liberar' }))) return;
    a.no.bloqueio.ativo = !a.no.bloqueio.ativo;
    d.salvar(d.estrutura); Sis.desenhar(true);
    ui.toast(a.no.bloqueio.ativo ? 'Bloqueado de novo para o cliente.' : 'Liberado para o cliente.');
  };

  /* ---------- telas ---------- */
  function telaLista(el) {
    const q = norm((Sis.rota().params || {}).q || '');
    const todos = clientes();
    const lista = q ? todos.filter((c) => norm(rotulo(c)).includes(q)) : todos;
    const ss = B.store.lista(T, 'servico');
    el.innerHTML = `<div class="pagehead"><div><h1>Área do cliente</h1><p>${todos.length} ${todos.length === 1 ? 'cliente' : 'clientes'} · os clientes entram em <a href="${esc(URL_CLIENTES)}" target="_blank" rel="noopener">${esc(URL_CLIENTES.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</a></p></div>
      <div class="actions"><a class="btn" href="#/area/modelos">${icone('lista')}Modelos</a><a class="btn" href="#/acessos">${icone('chave')}Acessos</a><button class="btn primary" data-a="ac-cli-novo">${icone('mais')}Novo cliente</button></div></div>
      <div class="ac-busca"><input class="inp" type="search" placeholder="Buscar pelo número ou nome" value="${esc((Sis.rota().params || {}).q || '')}" data-ac-busca></div>
      ${lista.length ? `<div class="ac-clis">${lista.map((c) => {
        const sv = ss.filter((r) => r.grupo === c.id);
        const obs = obrasRdo().filter((o) => o.areaCliente === c.id).length;
        return `<a class="card ac-cli" href="#/area/${esc(c.id)}"><span class="ac-num">${esc(c.numero || '·')}</span><span class="ac-cli-t"><b>${esc(c.nome)}</b>
          <small>${sv.length} ${sv.length === 1 ? 'serviço' : 'serviços'}${obs ? ` · ${obs} ${obs === 1 ? 'obra' : 'obras'}` : ''}${c.carteiraId ? ' · ligado à carteira' : ''}</small></span>${icone('dir')}</a>`;
      }).join('')}</div>` : `<div class="card"><div class="empty"><b>${q ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'}</b>${q ? '' : 'Cadastre o cliente com o mesmo número da pasta dele no Drive e crie os serviços.'}</div></div>`}`;
    const bx = $('[data-ac-busca]', el);
    bx.addEventListener('input', () => { clearTimeout(bx._t); bx._t = setTimeout(() => { location.hash = '#/area' + (bx.value.trim() ? '?q=' + encodeURIComponent(bx.value.trim()) : ''); }, 250); });
    if (q) { bx.focus(); bx.setSelectionRange(bx.value.length, bx.value.length); }
  }

  function htmlFinanceiro(s) {
    const f = s.financeiro;
    const cs = s.contratoId && Sis.comercial ? Sis.comercial.servico(s.contratoId) : null;
    const contrato = s.contratoUrl ? `<a href="${esc((R.drive(s.contratoUrl) || {}).abrir || s.contratoUrl)}" target="_blank" rel="noopener">Contrato</a>` : '<span class="muted">Contrato sem link</span>';
    let fin = '<span class="muted">Pagamentos: não ligado à carteira</span>';
    if (s.contratoId && f) {
      const r = R.resumoFinanceiro(f);
      fin = `<span>Pago ${brl(r.pago)} de ${brl(r.total)} (${r.pct.toFixed(0)}%) · ${r.parcelas.filter((p) => p.pago).length} de ${r.parcelas.length} parcelas${cs ? '' : ' · contrato não encontrado na carteira'}</span>`;
    } else if (s.contratoId) fin = '<span class="muted">Ligado à carteira, aguardando os dados</span>';
    return `<div class="ac-fin">${icone('nota')}<span class="ac-fin-t">${contrato}<small>${fin}</small></span>
      <span class="ac-no-a"><button class="btn sm ghost" data-a="ac-contrato-link" data-sv="${esc(s.id)}">${s.contratoUrl ? 'Trocar link' : 'Colar link'}</button><button class="btn sm ghost" data-a="ac-contrato-carteira" data-sv="${esc(s.id)}">${s.contratoId ? 'Trocar contrato' : 'Ligar à carteira'}</button></span></div>`;
  }
  function htmlServico(s) {
    const venc = R.vencimento(s), sv = R.situacaoVenc(venc, hojeISO());
    const sit = SITUACOES.find((x) => x[0] === s.situacao) || SITUACOES[0];
    return `<section class="card ac-sv" data-sv="${esc(s.id)}"><div class="hd"><div>
        <h3>${esc(s.titulo || nomeTipo(s.tipo))}</h3>
        <p>${esc([nomeTipo(s.tipo), s.codigo, s.data && dataBR(s.data)].filter(Boolean).join(' · '))}</p></div>
        <div class="actions">${(() => {
          const art = R.acharArt(s.estrutura);
          if (!art) return `<button class="chip atencao ac-art" data-a="ac-sv-art" data-id="${esc(s.id)}" title="Todo serviço tem ART">${icone('mais')}Incluir ART</button>`;
          return art.url ? '' : `<button class="chip atencao ac-art" data-a="ac-no-link" data-dono="s:${esc(s.id)}" data-no="${esc(art.id)}" title="Colar o link da ART">${icone('alerta')}Falta a ART</button>`; })()}
          <span class="chip ${sit[2]}">${sit[1]}</span>${venc ? (() => {
          const lr = laudoDo(s.id);
          if (lr && Sis.renovacoes.contratado(lr)) return `<a class="chip info ac-renov" href="#/renovacoes" title="O cliente já contratou a renovação">${icone('repetir')}Renovação contratada</a>`;
          if (lr && lr.situacao === 'renovado') return `<a class="chip ok ac-renov" href="#/renovacoes" title="Já renovado">${icone('repetir')}Renovado</a>`;
          const cls = `chip ${sv.estado === 'vencido' ? 'estourado' : sv.estado === 'perto' ? 'atencao' : 'neutro'}`, txt = `${sv.estado === 'vencido' ? 'Venceu em' : 'Vence em'} ${dataBR(venc)}`;
          return lr ? `<a class="${cls} ac-renov" href="#/renovacoes" title="Está nas Renovações">${icone('repetir')}${txt}</a>` : `<span class="${cls}">${txt}</span>`; })() : ''}
          ${s.painel ? `<button class="btn sm primary" data-a="op-abrir" data-sv="${esc(s.id)}">${icone('obras')}Painel da obra</button>` : ''}
          ${s.contratoId && Sis.ligacoes && Sis.comercial && Sis.comercial.servico(s.contratoId) ? `<button class="btn icon sm" data-a="lg-servico" data-id="${esc(s.contratoId)}" aria-label="Tudo deste serviço" title="Tudo deste serviço: orçamento, contrato, obra, diário">${icone('vinculo')}</button>` : ''}<button class="btn icon sm" data-a="ac-sv-editar" data-id="${esc(s.id)}" aria-label="Editar serviço" title="Editar serviço">${icone('editar')}</button></div></div>
      <div class="bd">${htmlFinanceiro(s)}
        ${s.estrutura.length ? `<ul class="ac-arvore">${htmlArvore(s.estrutura, 's:' + s.id, false)}</ul>` : '<p class="small muted">Nenhuma pasta ou documento ainda.</p>'}
        <div class="actions"><button class="btn sm" data-a="ac-no-novo" data-t="doc" data-dono="s:${esc(s.id)}">${icone('mais')}Documento</button><button class="btn sm" data-a="ac-no-novo" data-t="pasta" data-dono="s:${esc(s.id)}">${icone('mais')}Pasta</button>
          ${s.estrutura.length ? `<button class="btn sm ghost" data-a="ac-sv-pag" data-id="${esc(s.id)}">${icone('cadeado')}Liberar com o pagamento${R.travadosPorPagamento(s.estrutura) ? ` (${R.travadosPorPagamento(s.estrutura)})` : ''}</button>` : ''}
          <button class="btn sm ghost" data-a="ac-sv-modelo" data-id="${esc(s.id)}">${icone('copiar')}Salvar como modelo</button></div></div></section>`;
  }

  function telaCliente(el, id) {
    const c = cliente(id);
    if (!c) { el.innerHTML = '<div class="card"><div class="empty"><b>Cliente não encontrado</b><a href="#/area">Voltar</a></div></div>'; return; }
    const sv = servicosDe(c.id);
    const peso = (o) => (o.areaCliente === c.id ? 0 : o.areaCliente ? 3 : o.situacao === 'concluida' ? 2 : 1);
    const obs = obrasRdo().sort((x, y) => peso(x) - peso(y));
    const noPainel = new Map(sv.filter((x) => x.painel && x.painel.rdoObraId).map((x) => [x.painel.rdoObraId, x]));
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/area" aria-label="Voltar">${icone('esq')}</a>
        <div class="tit"><b>${esc(rotulo(c))}</b><span>${sv.length} ${sv.length === 1 ? 'serviço' : 'serviços'}${c.carteiraId ? ' · ' + esc(Sis.clientes.nome(c.carteiraId) || 'cliente da carteira') : ''}${c.obs ? ' · ' + esc(c.obs) : ''}</span></div>
        <div class="actions"><button class="btn" data-a="ac-cli-editar" data-id="${esc(c.id)}">${icone('editar')}<span>Editar</span></button><button class="btn primary" data-a="ac-sv-novo" data-c="${esc(c.id)}">${icone('mais')}<span>Novo serviço</span></button></div></div>
      <p class="small muted ac-dica">${icone('info')}<span>Cada link precisa estar compartilhado no Drive como <b>Qualquer pessoa com o link: Leitor</b>. Compartilhe só o arquivo ou a pasta que vai para o cliente, nunca a pasta numerada inteira.</span></p>
      ${sv.length ? sv.map(htmlServico).join('') : '<div class="card"><div class="empty"><b>Nenhum serviço ainda</b>Crie o serviço (AVCB, inspeção, laudo...): a organização do modelo já vem pronta.</div></div>'}
      <section class="card"><div class="hd"><div><h3>Obras (Diário de obra)</h3><p>As obras marcadas aparecem para o cliente com os diários aprovados.</p></div></div>
        <div class="bd">${obs.length ? `<div class="ac-obras">${obs.map((o) => `<label class="chk"><input type="checkbox" data-ac-obra="${esc(o.id)}" ${o.areaCliente === c.id ? 'checked' : ''} ${(o.areaCliente && o.areaCliente !== c.id) || noPainel.has(o.id) ? 'disabled' : ''}>
          <span>${esc(o.nome)}${o.contrato ? ` <small class="muted">${esc(o.contrato)}</small>` : ''}${o.areaCliente && o.areaCliente !== c.id ? ` <small class="muted">(ligada a ${esc((cliente(o.areaCliente) || { nome: 'outro cliente' }).nome)})</small>` : ''}${noPainel.has(o.id) ? ` <small class="muted">(no painel de ${esc(noPainel.get(o.id).titulo || 'uma obra')})</small>` : ''}</span></label>`).join('')}</div>` : '<p class="small muted">Nenhuma obra no Diário de obra.</p>'}</div></section>
      <section class="card"><div class="hd"><div><h3>Acesso do cliente</h3><p>Um acesso do condomínio, não de uma pessoa: qualquer um da gestão entra com ele em ${esc(URL_CLIENTES.replace(/^https?:\/\//, '').replace(/\/$/, ''))}.</p></div></div>
        <div class="bd" data-q="quem"><p class="small muted">Carregando…</p></div></section>
      <div class="ac-pe"><button class="btn danger" data-a="ac-cli-x" data-id="${esc(c.id)}">${icone('lixo')}Excluir cliente</button></div>`;
    $$('[data-ac-obra]', el).forEach((cb) => cb.addEventListener('change', () => {
      const r = B.store.get('obras', cb.dataset.acObra); if (!r) return;
      const d = Object.assign({}, r.dados);
      if (cb.checked) d.areaCliente = c.id; else delete d.areaCliente;
      B.store.salvar('obras', r.id, 'obra', d, r.grupo);
      ui.toast(cb.checked ? 'Obra liberada para este cliente.' : 'Obra retirada deste cliente.');
    }));
    pintarQuem(c);
  }
  async function pintarQuem(c) {
    const alvo = () => $('[data-q="quem"]');
    if (!navigator.onLine) { if (alvo()) alvo().innerHTML = '<p class="small muted">Sem internet para mostrar os acessos agora.</p>'; return; }
    try {
      const todos = window.RdoAcessos ? await window.RdoAcessos.carregar() : (await B.rpc('rdo_acessos_lista')) || [];
      const l = todos.filter((a) => (a.clientes || []).includes(c.id));
      if (!alvo()) return;
      const sit = (a) => (!a.ativo ? 'Desativado' : !a.ativado ? 'Login não criado' : a.ultimo_acesso ? `Último acesso ${R.dataHora(a.ultimo_acesso)}` : 'Ainda não entrou');
      alvo().innerHTML = l.length ? l.map((a) => `<div class="ac-acs ${a.ativo ? '' : 'off'}">${icone('chave')}<span class="ac-acs-t"><b>Usuário <code>${esc(a.usuario)}</code></b>
          <small>${esc(sit(a))}${(a.clientes || []).length > 1 ? ` · vale também para ${a.clientes.length - 1} ${a.clientes.length === 2 ? 'outro cliente' : 'outros clientes'}` : ''}${a.funcao ? ` · ${esc(a.nome)}` : ''}</small></span>
          <span class="ac-no-a"><button class="btn sm" data-a="rdo-ac-codigo" data-id="${esc(a.id)}">${icone('chave')}${a.ativado ? 'Novo código' : 'Criar login'}</button><button class="btn sm ghost" data-a="rdo-ac-ativo" data-id="${esc(a.id)}">${a.ativo ? 'Desativar' : 'Reativar'}</button></span></div>`).join('')
        : `<p class="small muted" style="margin-top:0">Este cliente ainda não tem acesso.</p><div class="actions"><button class="btn sm primary" data-a="ac-acesso-novo" data-c="${esc(c.id)}">${icone('mais')}Criar acesso</button></div>`;
    } catch (e) { if (alvo()) alvo().innerHTML = `<p class="small muted">Não foi possível carregar os acessos: ${esc(e.message)}</p>`; }
  }

  function telaModelos(el) {
    const ms = modelos();
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/area" aria-label="Voltar">${icone('esq')}</a><div class="tit"><b>Modelos de organização</b><span>A estrutura que já vem pronta quando você cria um serviço. A ART entra sozinha em todos.</span></div>
        <div class="actions"><button class="btn primary" data-a="ac-mod-novo">${icone('mais')}<span>Novo modelo</span></button></div></div>
      <div class="ac-clis">${ms.map((m) => `<a class="card ac-cli" href="#/area/modelos/${esc(m.id)}"><span class="ac-num">${icone(m.pronto ? 'check' : 'lista')}</span><span class="ac-cli-t"><b>${esc(m.nome)}</b>
        <small>${m.tipoPadrao ? `Padrão para ${esc(nomeTipo(m.tipoPadrao))}` : 'Escolhido na hora de criar o serviço'} · ${contar(m.estrutura)} posições${m.pronto ? (m.mudado ? ' · modelo pronto, alterado por você' : ' · modelo pronto') : ''}</small></span>${icone('dir')}</a>`).join('')}</div>
      <p class="small muted" style="margin-top:12px">Mudanças num modelo valem para os próximos serviços. Os serviços já criados não mudam.</p>`;
  }
  const contar = (l) => (l || []).reduce((t, n) => t + 1 + (n.tipo === 'pasta' ? contar(n.filhos) : 0), 0);
  function telaModelo(el, id) {
    const m = modelo(id);
    if (!m) { el.innerHTML = '<div class="card"><div class="empty"><b>Modelo não encontrado</b><a href="#/area/modelos">Voltar</a></div></div>'; return; }
    el.innerHTML = `<div class="ob-topo"><a class="btn icon" href="#/area/modelos" aria-label="Voltar">${icone('esq')}</a><div class="tit"><b>${esc(m.nome)}</b><span>${m.tipoPadrao ? `Padrão para ${esc(nomeTipo(m.tipoPadrao))}` : 'Modelo seu'}</span></div>
        <div class="actions"><button class="btn" data-a="ac-mod-editar" data-id="${esc(m.id)}">${icone('editar')}<span>Nome e tipo</span></button></div></div>
      <section class="card"><div class="hd"><div><h3>Estrutura</h3><p>O que o cliente vai encontrar. Os links são colados em cada serviço.</p></div></div><div class="bd">
        ${(m.estrutura || []).length ? `<ul class="ac-arvore">${htmlArvore(m.estrutura, 'm:' + m.id, true)}</ul>` : '<p class="small muted">Vazio.</p>'}
        <div class="actions"><button class="btn sm" data-a="ac-no-novo" data-t="doc" data-dono="m:${esc(m.id)}">${icone('mais')}Documento</button><button class="btn sm" data-a="ac-no-novo" data-t="pasta" data-dono="m:${esc(m.id)}">${icone('mais')}Pasta</button></div></div></section>
      <div class="ac-pe">${m.pronto ? (m.mudado ? `<button class="btn" data-a="ac-mod-x" data-id="${esc(m.id)}">${icone('repetir')}Voltar ao modelo original</button>` : '') : `<button class="btn danger" data-a="ac-mod-x" data-id="${esc(m.id)}">${icone('lixo')}Excluir modelo</button>`}</div>`;
  }
  function modalModelo(m, aoSalvar) {
    const novo = !m || !m.id;
    m = m || { nome: '', tipoPadrao: '', estrutura: [] };
    ui.abrirModal({
      titulo: novo ? 'Novo modelo' : 'Nome e tipo do modelo',
      corpo: `<label class="f req"><span>Nome do modelo</span><input class="inp" name="nome" value="${esc(m.nome || '')}" placeholder="Ex.: Laudo de SPDA" autofocus></label>
        <label class="f" style="margin-top:10px"><span>Usar como padrão para</span><select class="inp" name="tipo"><option value="">Nenhum tipo (escolho na hora)</option>${tipos().filter((t) => !t.oculto || t.k === m.tipoPadrao).map((t) => `<option value="${esc(t.k)}" ${m.tipoPadrao === t.k ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>`,
      botoes: [{ rot: 'Cancelar' }, { rot: novo ? 'Criar modelo' : 'Salvar', classe: 'primary', acao: (x) => {
        const nome = $('[name=nome]', x.el).value.trim(); if (!nome) { $('[name=nome]', x.el).classList.add('erro'); return; }
        const tipo = $('[name=tipo]', x.el).value;
        const id = m.id || uid();
        salvarModelo({ id, nome, tipoPadrao: tipo, estrutura: m.estrutura || [] });
        x.fechar();
        if (aoSalvar) aoSalvar(id); else Sis.desenhar(true);
      } }],
    });
  }
  A['ac-mod-novo'] = () => modalModelo(null, (id) => { location.hash = '#/area/modelos/' + id; });
  A['ac-mod-editar'] = (b) => { const m = modelo(b.dataset.id); if (m) modalModelo(m); };
  A['ac-mod-x'] = async (b) => {
    const m = modelo(b.dataset.id); if (!m) return;
    const ok = await ui.confirmar(m.pronto ? { titulo: 'Voltar ao modelo original?', msg: 'As suas mudanças neste modelo são desfeitas. Os serviços já criados não mudam.', ok: 'Voltar ao original' } : { titulo: `Excluir o modelo "${m.nome}"?`, msg: 'Os serviços já criados não mudam.', ok: 'Excluir', perigo: true });
    if (!ok) return;
    B.store.excluir(T, m.id);
    location.hash = '#/area/modelos';
  };
  A['ac-sv-modelo'] = (b) => {
    const s = servico(b.dataset.id); if (!s) return;
    modalModelo({ nome: s.titulo || nomeTipo(s.tipo), tipoPadrao: R.MODELOS[s.tipo] ? '' : s.tipo, estrutura: R.copiarEstrutura(s.estrutura, { semLinks: true }) }, () => { ui.toast('Modelo salvo. Ele aparece na hora de criar um serviço.'); Sis.desenhar(true); });
  };

  /* ---------- cliente ---------- */
  function modalCliente(c) {
    const novo = !c;
    c = c || { nome: '', numero: '', obs: '', carteiraId: '' };
    if (c.carteiraId && Sis.clientes.numero(c.carteiraId)) c = Object.assign({}, c, { numero: Sis.clientes.numero(c.carteiraId) });
    let sel = null;
    ui.abrirModal({
      titulo: novo ? 'Novo cliente' : 'Editar cliente',
      sub: 'Use o mesmo número da pasta do cliente no seu Drive. Ligado à carteira, o número fica igual nos dois cadastros.',
      corpo: `<div class="grid2"><label class="f"><span>Nº da pasta</span><input class="inp" name="numero" inputmode="numeric" value="${esc(c.numero || '')}" placeholder="Ex.: 231"></label>
        <label class="f req"><span>Nome (como o cliente vê)</span><input class="inp" name="nome" value="${esc(c.nome || '')}" placeholder="Ex.: Condomínio Bosque Atlântico" autofocus></label>
        <div class="span2" data-q="cart"></div>
        <label class="f span2"><span>Observação interna (o cliente não vê)</span><input class="inp" name="obs" value="${esc(c.obs || '')}"></label></div>`,
      aoAbrir: (el) => {
        const r = $('[data-q=cart]', el);
        if (r && Sis.seletorCliente) sel = Sis.seletorCliente(r, { clienteId: c.carteiraId || '', rotulo: 'Cliente na carteira (para ligar os contratos)', aoMudar: (id) => { const nm = $('[name=nome]', el), nu = $('[name=numero]', el); if (id && !nm.value.trim()) nm.value = Sis.clientes.nome(id); if (id && !nu.value.trim()) nu.value = Sis.clientes.numero(id); } });
      },
      botoes: [{ rot: 'Cancelar' }, { rot: novo ? 'Criar cliente' : 'Salvar', classe: 'primary', acao: (m) => {
        const v = (n) => $(`[name=${n}]`, m.el).value.trim();
        if (!v('nome')) { $('[name=nome]', m.el).classList.add('erro'); return; }
        const num = v('numero').replace(/\D/g, '');
        const dup = num && clientes().find((x) => String(x.numero) === num && x.id !== c.id);
        if (dup) { ui.toast(`O número ${num} já é de ${dup.nome}.`); return; }
        const cart = sel ? sel.valor().clienteId || '' : c.carteiraId || '';
        const dupCad = num && cart && Sis.clientes.porNumero(num);
        if (dupCad && dupCad.id !== cart) { ui.toast(`O número ${num} já é de ${dupCad.nome} no cadastro de Clientes.`); return; }
        const id = c.id || uid();
        B.store.salvar(T, id, 'cliente', { nome: v('nome'), numero: num, obs: v('obs'), carteiraId: cart }, null);
        if (cart && Sis.clientes.numero(cart) !== num) Sis.clientes.alterar(cart, { numero: num }); // o mesmo número no cadastro
        m.fechar();
        if (novo) location.hash = '#/area/' + id; else Sis.desenhar(true);
      } }],
    });
  }
  A['ac-cli-novo'] = () => { if (!B.conectado()) return; modalCliente(null); };
  A['ac-cli-editar'] = (b) => { const c = cliente(b.dataset.id); if (c) modalCliente(c); };
  A['ac-cli-x'] = async (b) => {
    const c = cliente(b.dataset.id); if (!c) return;
    const sv = servicosDe(c.id);
    const ok = await ui.confirmar({ titulo: `Excluir ${c.nome}?`, msg: `${sv.length ? `Os ${sv.length} serviços somem da área do cliente. ` : ''}Os arquivos no Drive não são tocados. Quem tinha acesso a este cliente deixa de ver.`, ok: 'Excluir', perigo: true });
    if (!ok) return;
    const ligadas = obrasRdo().filter((o) => o.areaCliente === c.id).map((o) => o.id);
    obrasRdo().filter((o) => o.areaCliente === c.id).forEach((o) => { const r = B.store.get('obras', o.id); const d = Object.assign({}, r.dados); delete d.areaCliente; B.store.salvar('obras', r.id, 'obra', d, r.grupo); });
    B.store.excluirComDesfazer(T, [c.id].concat(sv.map((s) => s.id)), 'Cliente excluído da Área do cliente.', () => {
      ligadas.forEach((id) => { const r = B.store.get('obras', id); if (r) B.store.salvar('obras', id, 'obra', Object.assign({}, r.dados, { areaCliente: c.id }), r.grupo); });
    });
    location.hash = '#/area';
  };

  /* ---------- serviço ---------- */
  function modalServico(cid, s) {
    const novo = !s;
    // código já começa com o do cliente: SE + número da pasta (ex.: SE130)
    const cli = cliente(cid) || {};
    s = s || { tipo: 'inspecao_predial', codigo: `SE${cli.numero || ''}`, titulo: '', data: hojeISO(), situacao: 'andamento', renovaAnos: '', estrutura: [] };
    const ms = modelos();
    ui.abrirModal({
      titulo: novo ? 'Novo serviço' : 'Editar serviço',
      sub: 'A validade alimenta os vencimentos e o pedido de renovação que o cliente vê.',
      corpo: `<div class="grid2">
        <div class="f"><span class="ac-tp-rot"><label for="ac-sv-tipo">Tipo</label><button type="button" class="ac-lnk" data-q="tipos">Editar lista</button></span><select class="inp" name="tipo" id="ac-sv-tipo">${opcoesTipo(s.tipo)}</select></div>
        <label class="f"><span>Código</span><input class="inp" name="codigo" value="${esc(s.codigo || '')}" placeholder="Ex.: SE231.AVCB" autocapitalize="characters" spellcheck="false"></label>
        <label class="f span2"><span>Título (como o cliente vê)</span><input class="inp" name="titulo" value="${esc(s.titulo || '')}" placeholder="Ex.: AVCB 2026"></label>
        <label class="f"><span>Data (entrega ou início)</span><input class="inp" type="date" name="data" value="${esc(s.data || '')}"></label>
        <label class="f"><span>Situação</span><select class="inp" name="situacao">${SITUACOES.map(([k, n]) => `<option value="${k}" ${s.situacao === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f"><span>Renova a cada (anos)</span><input class="inp" name="renovaAnos" inputmode="numeric" value="${esc(s.renovaAnos || '')}" placeholder="Em branco: não vence"></label>
        <p class="small muted" data-q="venc" style="align-self:end;margin:0 0 10px"></p>
        ${novo ? `<label class="f span2"><span>Organização</span><select class="inp" name="modelo"><option value="">Vazia (organizo do meu jeito)</option>${ms.map((m) => `<option value="${esc(m.id)}">${esc(m.nome)}</option>`).join('')}</select></label>` : ''}
        <label class="chk span2"><input type="checkbox" name="painel" ${s.painel ? 'checked disabled' : ''}> <span>É uma obra: painel com avanço físico e financeiro, aditivos, comunicados e diário de obra para o cliente${s.painel ? ' (já tem)' : ''}</span></label></div>`,
      aoAbrir: (el) => {
        const tipo = $('[name=tipo]', el), tit = $('[name=titulo]', el), anos = $('[name=renovaAnos]', el), data = $('[name=data]', el), venc = $('[data-q=venc]', el), mod = $('[name=modelo]', el), sit = $('[name=situacao]', el);
        let mexeuTit = !novo, mexeuAnos = !novo, mexeuMod = false, mexeuPainel = !novo;
        const pn = $('[name=painel]', el);
        pn.addEventListener('change', () => { mexeuPainel = true; });
        if (mod) mod.addEventListener('change', () => { mexeuMod = true; });
        const sugerir = () => {
          if (!mexeuTit) tit.value = `${nomeTipo(tipo.value)}${data.value ? ' ' + data.value.slice(0, 4) : ''}`;
          if (!mexeuAnos) { const t = tipoPor(tipo.value); anos.value = t && t.anos ? t.anos : ''; }
          if (mod && !mexeuMod) { const m = modeloDoTipo(tipo.value); mod.value = m ? m.id : ''; }
          if (!mexeuPainel && !pn.disabled) pn.checked = TIPOS_OBRA.includes(tipo.value);
          const v = R.vencimento({ data: data.value, renovaAnos: anos.value });
          venc.textContent = v ? `Vence em ${dataBR(v)}. ${sit.value === 'entregue' ? 'Entra nas Renovações.' : 'Entra nas Renovações quando estiver Entregue.'}` : '';
        };
        sit.addEventListener('change', sugerir);
        // editar a lista de tipos sem sair do serviço
        $('[data-q=tipos]', el).addEventListener('click', (ev) => { ev.preventDefault(); modalTipos(() => { const v = tipo.value; tipo.innerHTML = opcoesTipo(v); if (tipo.value !== v) tipo.value = tipo.options[0] ? tipo.options[0].value : ''; sugerir(); }); });
        // código: com o SE130 todo selecionado (entrou com Tab), digitar continua depois dele em vez de apagar
        const cod = $('[name=codigo]', el), pre = cod.value;
        cod.addEventListener('keydown', (ev) => {
          if (!novo || !pre || cod.value !== pre || ev.key.length !== 1 || ev.ctrlKey || ev.metaKey) return;
          if (cod.selectionStart === 0 && cod.selectionEnd === pre.length) cod.setSelectionRange(pre.length, pre.length);
        });
        tit.addEventListener('input', () => { mexeuTit = true; });
        anos.addEventListener('input', () => { mexeuAnos = true; sugerir(); });
        tipo.addEventListener('change', sugerir); data.addEventListener('change', sugerir); data.addEventListener('input', sugerir);
        sugerir();
      },
      botoes: [
        ...(novo ? [] : [{ rot: 'Excluir serviço', classe: 'danger', esq: true, acao: async (m) => {
          if (!(await ui.confirmar({ titulo: 'Excluir este serviço?', msg: 'Ele e os links somem da área do cliente. Os arquivos no Drive não são tocados.', ok: 'Excluir', perigo: true }))) return;
          m.fechar(); B.store.excluirComDesfazer(T, s.id, 'Serviço excluído da Área do cliente.', () => sincronizarRenovacoes()); sincronizarRenovacoes(); Sis.desenhar(true);
        } }]),
        { rot: 'Cancelar' },
        { rot: novo ? 'Criar serviço' : 'Salvar', classe: 'primary', acao: (m) => {
          const v = (n) => ($(`[name=${n}]`, m.el) ? $(`[name=${n}]`, m.el).value.trim() : '');
          const d = Object.assign({}, s, { id: s.id || uid(), clienteId: cid, tipo: v('tipo'), tipoNome: nomeTipo(v('tipo')), codigo: v('codigo'), titulo: v('titulo') || nomeTipo(v('tipo')), data: v('data'), situacao: v('situacao'), renovaAnos: v('renovaAnos').replace(/[^\d]/g, '') });
          if (novo) { const md = modelo(v('modelo')); d.estrutura = R.comArt(md ? R.copiarEstrutura(md.estrutura, { semLinks: true }) : []); d.criadoEm = new Date().toISOString(); }
          const comPainel = !d.painel && $('[name=painel]', m.el).checked;
          if (comPainel) d.painel = Sis.areaObra.painelDe(d);
          salvarServico(d);
          m.fechar();
          if (comPainel) { location.hash = `#/area/${cid}/obra/${d.id}`; return; }
          const rs = sincronizarRenovacoes();
          Sis.desenhar(true);
          if (rs && rs.criados.length) ui.toast(`Entrou nas Renovações: renovação em ${dataBR(rs.criados[0].renovacao)}.`);
          if (d.situacao === 'entregue' && s.situacao !== 'entregue') cobrarEntrega(d);
        } },
      ],
    });
  }
  /** Serviço entregue: lembra da parcela "na entrega" do contrato ligado, que ainda está sem data. */
  async function cobrarEntrega(d) {
    const s = d.contratoId && Sis.comercial ? Sis.comercial.servico(d.contratoId) : null;
    const ps = (s && s.contrato && s.contrato.forma !== 'medicao' && s.contrato.parcelas) || [], i = ps.findIndex((p) => !p.pago && !p.venc);
    if (i < 0) return;
    if (await ui.confirmar({ titulo: 'Cobrar a entrega?', msg: `O contrato deste serviço tem ${brl(ps[i].valor)} em aberto sem data de vencimento: ${ps[i].desc}. Quer pôr o vencimento agora?`, ok: 'Pôr vencimento' })) Sis.comercial.abrirParcela(s.id, i);
  }
  A['ac-sv-novo'] = (b) => modalServico(b.dataset.c, null);
  A['ac-sv-art'] = (b) => {
    const s = servico(b.dataset.id); if (!s) return;
    R.comArt(s.estrutura); salvarServico(s); Sis.desenhar(true);
    ui.toast('ART incluída. Cole o link quando ela sair.');
  };
  A['ac-sv-editar'] = (b) => { const s = servico(b.dataset.id); if (s) modalServico(s.clienteId, s); };

  /* ---------- contrato e pagamentos ---------- */
  A['ac-contrato-link'] = (b) => {
    const s = servico(b.dataset.sv); if (!s) return;
    ui.abrirModal({
      titulo: 'Link do contrato', sub: esc(s.titulo || nomeTipo(s.tipo)),
      corpo: `<label class="f"><span>Link do contrato no Drive (PDF assinado)</span><input class="inp" name="url" value="${esc(s.contratoUrl || '')}" placeholder="Cole aqui o link copiado no Drive" autocapitalize="off" spellcheck="false" autofocus></label>`,
      botoes: [...(s.contratoUrl ? [{ rot: 'Tirar o link', classe: 'danger', esq: true, acao: (m) => { s.contratoUrl = ''; salvarServico(s); m.fechar(); Sis.desenhar(true); } }] : []), { rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => {
        const url = $('[name=url]', m.el).value.trim();
        if (url && !R.drive(url)) { $('[name=url]', m.el).classList.add('erro'); return; }
        s.contratoUrl = url; salvarServico(s); m.fechar(); Sis.desenhar(true);
      } }],
    });
  };
  A['ac-contrato-carteira'] = (b) => {
    const s = servico(b.dataset.sv); if (!s) return;
    if (!Sis.comercial) { ui.toast('A carteira de clientes não está disponível neste aparelho.'); return; }
    const c = cliente(s.clienteId) || {};
    const todos = contratosCarteira();
    const doCliente = c.carteiraId ? todos.filter((x) => x.clienteId === c.carteiraId) : [];
    const lista = doCliente.length ? doCliente : todos;
    const linha = (x) => { const f = finDe(x), r = R.resumoFinanceiro(f); return `<label class="r-perfil"><input type="radio" name="ct" value="${esc(x.id)}" ${s.contratoId === x.id ? 'checked' : ''}><span><b>${esc(x.tipo || 'Serviço')} · ${esc(Sis.clientes.nome(x.clienteId) || 'Cliente')}</b><small>${brl(r.total)} · ${r.parcelas.filter((p) => p.pago).length} de ${r.parcelas.length} parcelas pagas${x.obs ? ' · ' + esc(String(x.obs).slice(0, 60)) : ''}</small></span></label>`; };
    ui.abrirModal({
      titulo: 'Ligar ao contrato da carteira', sub: 'As parcelas pagas e pendentes passam a aparecer para o cliente e se atualizam sozinhas quando você marca um pagamento na carteira.',
      corpo: lista.length ? `${!doCliente.length && c.carteiraId ? '<p class="small muted">Nenhum contrato deste cliente na carteira. Mostrando todos.</p>' : !c.carteiraId ? '<p class="small muted">Dica: ligue este cliente ao cadastro da carteira (Editar) para ver só os contratos dele.</p>' : ''}<div class="r-perfis ac-cts">${lista.map(linha).join('')}</div>`
        : '<p class="small muted">Nenhum contrato fechado na carteira de clientes.</p>',
      botoes: [...(s.contratoId ? [{ rot: 'Desligar', classe: 'danger', esq: true, acao: (m) => { s.contratoId = ''; s.financeiro = null; salvarServico(s); m.fechar(); Sis.desenhar(true); } }] : []), { rot: 'Cancelar' }, ...(lista.length ? [{ rot: 'Ligar', classe: 'primary', acao: (m) => {
        const r = $('[name=ct]:checked', m.el); if (!r) { ui.toast('Escolha o contrato.'); return; }
        s.contratoId = r.value; s.financeiro = finDe(Sis.comercial.servico(r.value));
        salvarServico(s); m.fechar(); Sis.desenhar(true); ui.toast('Contrato ligado.');
      } }] : [])],
    });
  };
  A['ac-acesso-novo'] = (b) => { if (window.RdoAcessos) window.RdoAcessos.novo({ perfil: 'cliente', clientes: [b.dataset.c] }); };

  /* ---------- registro ---------- */
  function render(el, partes) {
    if (!B.pronto || !B.pronto()) { el.innerHTML = '<div class="empty">Carregando…</div>'; B.iniciar().then(() => Sis.desenhar(true)).catch(() => {}); return; }
    if (!B.conectado()) { el.innerHTML = `<div class="pagehead"><div><h1>Área do cliente</h1></div></div><div class="card"><div class="empty"><b>Conecte o Diário de obra primeiro</b>A área do cliente usa o mesmo projeto do Diário de obra. <a href="#/rdo">Conectar</a></div></div>`; return; }
    if (B.perfil() !== 'master') { el.innerHTML = '<div class="card"><div class="empty"><b>Só o acesso master gerencia a área do cliente.</b></div></div>'; return; }
    sincronizarFinanceiro(); sincronizarRenovacoes(); sincronizarNumeros();
    if (partes[0] === 'modelos') { if (partes[1]) telaModelo(el, partes[1]); else telaModelos(el); return; }
    if (partes[0] && partes[1] === 'obra' && Sis.areaObra) { Sis.areaObra.tela(el, partes[0], partes[2]); return; }
    if (partes[0]) telaCliente(el, partes[0]); else telaLista(el);
  }
  B.store.ouvir((origem) => {
    agendarFin();
    if (origem !== 'remoto') return;
    if (Sis.rota().mod === 'area' && !document.querySelector('.modal')) Sis.desenhar(true);
  });
  if (Sis.store && Sis.store.ouvir) Sis.store.ouvir(() => agendarFin());
  // na primeira sincronização completa da sessão, confere os pagamentos e as renovações uma vez
  let _primeira = false;
  B.ouvirEstado(() => { if (!_primeira && B.ultima() && Sis.sync.info().ultima) { _primeira = true; agendarFin(); } });
  /** Liga um serviço da Área do cliente ao contrato da carteira e já copia os pagamentos. */
  function ligarContrato(id, sid) { const s = servico(id), cs = Sis.comercial.servico(sid); if (!s || !cs) return; s.contratoId = sid; s.financeiro = finDe(cs); salvarServico(s); }
  Sis.areaCliente = { ligarContrato, sincronizarFinanceiro, sincronizarRenovacoes, servicosArea, artPendentes, oferecerDoContrato, servico, salvarServico, cliente, obrasRdo, htmlFinanceiro, htmlArvore, nomeTipo };
  Sis.modulo({
    id: 'area', nome: 'Área do cliente', desc: 'Documentos e serviços dos clientes', icone: 'pasta', sistema: true,
    render,
    buscar(t) {
      if (!B.conectado() || B.perfil() !== 'master') return [];
      return clientes().filter((c) => Sis.util.casa(rotulo(c), t)).slice(0, 4).map((c) => ({ tipo: 'Área do cliente', titulo: rotulo(c), sub: `${servicosDe(c.id).length} serviços`, rota: `#/area/${c.id}` }));
    },
  });
})();
