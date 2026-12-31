'use strict';
/* =========================================================
   Sistemas (todos os módulos e a barra do celular),
   Configurações e backup de tudo.
   ========================================================= */
(function () {
  const { $, $$, esc, hojeISO, kvLocal } = Sis.util;
  const { store, ui, icone, kv, sync } = Sis;
  const FS_OK = typeof window.showDirectoryPicker === 'function';
  const MAX_HIST = 30;

  /* ---------------- backup ---------------- */
  const B = { pasta: null, ultimo: null, versao: -1, status: '' };
  async function carregarBackup() {
    if (!FS_OK) return;
    B.pasta = (await kv.get('pastaBackup')) || null;
    const u = await kv.get('ultimoBackup');
    if (u) B.ultimo = new Date(u);
  }
  async function gravarArq(dir, nome, conteudo) {
    const fh = await dir.getFileHandle(nome, { create: true });
    const w = await fh.createWritable();
    await w.write(conteudo); await w.close();
  }
  /** O projeto do Diário (Diário de obra, Área do cliente e Fiscalização), quando está conectado neste aparelho. */
  const diario = () => { const D = window.RDOB; return D && D.pronto && D.pronto() && D.conectado() && D.perfil() === 'master' && D.ultima() ? D.store : null; };
  const versaoTudo = () => `${store.versao()}/${diario() ? diario().versao() : '-'}`;
  async function limparHistorico(hist, padrao) {
    const nomes = [];
    for await (const [nome, h] of hist.entries()) if (h.kind === 'file' && padrao.test(nome)) nomes.push(nome);
    nomes.sort().reverse();
    for (const n of nomes.slice(MAX_HIST)) { try { await hist.removeEntry(n); } catch { /* ignora */ } }
  }
  /** Grava uma cópia de tudo na pasta escolhida e um histórico diário dos últimos 30 dias. */
  async function backupPasta(manual) {
    if (!FS_OK || !B.pasta) return false;
    try {
      let perm = await B.pasta.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted') {
        if (!manual) { B.status = 'permissao'; return false; }
        perm = await B.pasta.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') { B.status = 'permissao'; ui.toast('O navegador não liberou a pasta de backup.'); return false; }
      }
      const v = versaoTudo();
      if (!manual && B.versao === v) return false;
      const txt = JSON.stringify(store.exportar()), D = diario();
      await gravarArq(B.pasta, 'souza-sistema.json', txt);
      const hist = await B.pasta.getDirectoryHandle('historico', { create: true });
      await gravarArq(hist, `souza-sistema_${hojeISO()}.json`, txt);
      await limparHistorico(hist, /^souza-sistema_\d{4}-\d{2}-\d{2}\.json$/);
      if (D) {
        const td = JSON.stringify(D.exportar());
        await gravarArq(B.pasta, 'souza-diario.json', td);
        await gravarArq(hist, `souza-diario_${hojeISO()}.json`, td);
        await limparHistorico(hist, /^souza-diario_\d{4}-\d{2}-\d{2}\.json$/);
      }
      B.versao = v; B.ultimo = new Date(); B.status = 'ok';
      await kv.set('ultimoBackup', B.ultimo.toISOString());
      if (manual) ui.toast(D ? 'Backup gravado na pasta, com o Diário de obra.' : 'Backup gravado na pasta. O Diário de obra não está conectado neste aparelho e ficou de fora.');
      return true;
    } catch (e) {
      B.status = 'erro';
      if (manual) ui.toast('Falha no backup: ' + e.message, 'erro');
      return false;
    }
  }
  async function escolherPasta() {
    let h;
    try { h = await window.showDirectoryPicker({ id: 'souza-backup', mode: 'readwrite' }); }
    catch (e) { if (e && e.name !== 'AbortError') ui.toast('Não foi possível usar a pasta: ' + e.message, 'erro'); return; }
    B.pasta = h;
    await kv.set('pastaBackup', h);
    await backupPasta(true);
    Sis.desenhar(true);
  }
  function exportarTudo() {
    const D = diario();
    ui.baixarArquivo(`souza-sistema_${hojeISO()}.json`, JSON.stringify(store.exportar(), null, 1));
    if (D) setTimeout(() => ui.baixarArquivo(`souza-diario_${hojeISO()}.json`, JSON.stringify(D.exportar(), null, 1)), 600);
    ui.toast(D ? 'Dois arquivos de backup: o sistema e o Diário de obra.' : 'Arquivo de backup gerado. O Diário de obra não está conectado neste aparelho e ficou de fora.');
  }
  /* ---------------- restaurar ----------------
     Três casos: o que falta aqui entra; o que foi excluído depois do backup volta se for marcado; o que mudou
     depois do backup só troca de versão se for marcado. Nada some: o que foi criado depois do backup fica. */
  const NOME_TIPO = { 'agenda|evento': 'Compromisso', 'agenda|tarefa': 'Tarefa', 'agenda|categoria': 'Categoria da agenda', 'clientes|cliente': 'Cliente',
    'comercial|servico': 'Serviço', 'comercial|contrato': 'Contrato', 'comercial|laudo': 'Laudo ou renovação', 'comercial|boleto': 'Boleto', 'comercial|nfse': 'Nota fiscal', 'comercial|config-empresa': 'Cadastro da empresa',
    'obras|obra': 'Obra', 'obras|etapa': 'Etapa da obra', 'obras|nota': 'Despesa da obra', 'obras|receita': 'Receita da obra', 'obras|historico': 'Histórico da obra',
    'orcamentos|orcamento': 'Orçamento', 'diarios|diario': 'Diário de obra', 'portal|cliente': 'Área do cliente', 'portal|servico': 'Serviço da Área do cliente',
    'portal|modelo': 'Modelo de pastas', 'portal|assinatura': 'Assinatura', 'ocorrencias|obra': 'Obra da Fiscalização', 'ocorrencias|ocorrencia': 'Ocorrência', 'ocorrencias|mov': 'Andamento de ocorrência' };
  /** Registros que são prova ou que espelham o banco e a prefeitura: trazer de volta, sim; trocar por versão antiga, não. */
  const SEM_VOLTAR = /^(comercial\|(boleto|nfse|config-cobranca|baixa-auto)|obras\|historico|portal\|assinatura|ocorrencias\|mov)$/;
  const chaveTipo = (x) => `${x.t}|${x.r.tipo}`;
  /** Parcelas recebidas depois do backup: a versão antiga do serviço apagaria a baixa. */
  const perderiaBaixa = (x) => { const ps = (d) => (d && d.contrato && d.contrato.parcelas) || [], pagas = new Set(ps(x.r.dados).filter((p) => p.pago).map((p) => p.id)); return x.atual ? ps(x.atual.dados).some((p) => p.pago && !pagas.has(p.id)) : false; };
  const semVersaoAntiga = (x) => SEM_VOLTAR.test(chaveTipo(x)) || perderiaBaixa(x) || (x.t === 'diarios' && x.atual && x.atual.dados.status === 'aprovado');
  function rotulo(x, obj) {
    const d = x.r.dados || {}, reg = (t, id) => { const r = id && (obj.tabelas[t] || []).find((y) => y.id === id); return r ? r.dados || {} : null; };
    const cli = d.clienteId ? (reg('clientes', d.clienteId) || {}).nome || Sis.clientes.nome(d.clienteId) : '';
    const og = x.t === 'diarios' || x.t === 'obras' ? reg('obras', x.r.grupo) : null, obra = og ? og.nome || (og.obra && og.obra.nome) || '' : '';
    const nome = d.nome || d.titulo || (d.obra && d.obra.nome) || d.descricao || d.texto || d.objeto || d.codigo || d.tipoNome || d.tipo || (d.numero ? `nº ${d.numero}` : '') || 'Sem nome';
    return { nome: String(nome).slice(0, 90), sub: [NOME_TIPO[chaveTipo(x)] || x.r.tipo || x.t, cli, obra].filter((v) => v && v !== nome).join(', ') };
  }
  const quando = (iso) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  function restaurar() {
    ui.escolherArquivo('.json,application/json', async (f) => {
      let obj;
      try { obj = JSON.parse(await f.text()); } catch { ui.alerta({ titulo: 'Arquivo inválido', msg: 'Não consegui ler esse arquivo.' }); return; }
      const doDiario = !!obj && obj.app === 'sistema-souza-diario', D = diario();
      if (doDiario && !D) { ui.alerta({ titulo: 'Conecte o Diário de obra', msg: 'Este backup é do Diário de obra. Entre no Diário neste aparelho e restaure de novo.' }); return; }
      const st = doDiario ? D : store;
      let c;
      try {
        // compara com o que está no servidor agora, não com uma cópia velha deste aparelho
        if (navigator.onLine) await (doDiario ? window.RDOB.sync : sync).agora();
        c = st.comparar(obj);
      } catch (e) { ui.alerta({ titulo: 'Arquivo inválido', msg: e.message }); return; }
      janelaRestaurar(f.name, obj, st, c);
    });
  }
  function janelaRestaurar(arquivo, obj, st, c) {
    const recentes = (l) => l.slice().sort((a, b) => Date.parse(b.atual.atualizado_em) - Date.parse(a.atual.atualizado_em));
    const exc = recentes(c.excluidos), alt = recentes(c.alterados.filter((x) => !semVersaoAntiga(x))), fixos = c.alterados.length - alt.length;
    if (!c.novos.length && !exc.length && !alt.length) { ui.alerta({ titulo: 'Nada a restaurar', msg: 'O sistema já tem tudo o que está neste backup.' }); return; }
    const linha = (x, g, i, verbo) => { const r = rotulo(x, obj); return `<label class="chk" data-busca="${esc(Sis.util.norm(r.nome + ' ' + r.sub))}"><input type="checkbox" data-g="${g}" value="${i}"><span><b>${esc(r.nome)}</b><small>${esc(r.sub)}. ${verbo} em ${quando(x.atual.atualizado_em)}</small></span></label>`; };
    const grupo = (l, g, tit, txt, verbo) => (l.length ? `<div class="subt" style="margin-top:16px"><span>${tit} (${l.length})</span><button class="link" type="button" data-todos="${g}">Marcar todos</button></div><p class="small muted">${txt}</p><div class="vs-varios">${l.map((x, i) => linha(x, g, i, verbo)).join('')}</div>` : '');
    ui.abrirModal({
      titulo: 'Restaurar backup', largo: true,
      sub: `${esc(arquivo)}${obj.geradoEm ? `, feito em ${quando(obj.geradoEm)}` : ''}`,
      corpo: `${c.novos.length ? `<label class="chk"><input type="checkbox" data-novos checked><span>Trazer ${c.novos.length === 1 ? 'um registro que falta aqui ou está mais novo no arquivo' : c.novos.length + ' registros que faltam aqui ou estão mais novos no arquivo'}</span></label>` : ''}
        ${exc.length + alt.length > 8 ? '<input class="inp" type="search" data-filtro placeholder="Buscar por nome ou cliente" aria-label="Buscar por nome ou cliente" style="margin-top:12px">' : ''}
        ${grupo(exc, 'exc', 'Excluídos depois do backup', 'Marque o que deve voltar. O que estiver ligado ao registro, como os serviços de um cliente, precisa ser marcado também. Fotos e arquivos já apagados não voltam.', 'Excluído')}
        ${grupo(alt, 'alt', 'Alterados depois do backup', 'Marque só o que deve voltar a ser como era. O registro inteiro é trocado pela versão do backup.', 'Alterado')}
        ${fixos ? `<p class="small muted" style="margin-top:14px">${fixos === 1 ? 'Um registro mudou e não pode voltar no tempo' : fixos + ' registros mudaram e não podem voltar no tempo'}: boletos, notas fiscais, assinaturas, históricos, configuração de cobrança, diários aprovados e serviços com pagamento recebido depois do backup.</p>` : ''}`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Restaurar marcados', classe: 'primary', acao: (m) => {
        const marc = (g, l) => $$(`[data-g="${g}"]:checked`, m.el).map((i) => l[+i.value]);
        const novos = $('[data-novos]:checked', m.el) ? c.novos : [], itens = novos.concat(marc('exc', exc), marc('alt', alt));
        if (!itens.length) { ui.toast('Marque o que você quer restaurar.'); return; }
        m.fechar();
        aplicar(st, itens);
      } }],
      aoAbrir: (el) => {
        $$('[data-todos]', el).forEach((b) => b.addEventListener('click', () => { const l = $$(`[data-g="${b.dataset.todos}"]`, el).filter((i) => !i.closest('label').hidden), liga = l.some((i) => !i.checked); l.forEach((i) => { i.checked = liga; }); }));
        const q = $('[data-filtro]', el);
        if (q) q.addEventListener('input', () => { const t = Sis.util.norm(q.value.trim()); $$('[data-busca]', el).forEach((l) => { l.hidden = !!t && !l.dataset.busca.includes(t); }); });
      },
    });
  }
  /** Grava os escolhidos como edição de agora (senão o banco recusa por serem antigos) e deixa desfazer. */
  function aplicar(st, itens) {
    const por = (l) => l.reduce((o, [t, r]) => { (o[t] = o[t] || []).push(r); return o; }, {});
    const gravar = (l) => { const o = por(l); Object.keys(o).forEach((t) => st.gravar(t, o[t])); Sis.desenhar(true); };
    const volta = itens.map((x) => [x.t, x.atual ? Object.assign({}, x.atual, { atualizado_em: null }) : Object.assign({}, x.r, { excluido: true, atualizado_em: null })]);
    gravar(itens.map((x) => [x.t, Object.assign({}, x.r, { excluido: false, atualizado_em: null })]));
    ui.toast(itens.length === 1 ? 'Um registro restaurado.' : `${itens.length} registros restaurados.`, '', { rot: 'Desfazer', fn: () => { gravar(volta); ui.toast('Pronto, voltou como estava.'); } });
  }
  window.SisBackup = {
    async automatico() {
      await carregarBackup(); B.lido = true; await backupPasta(false);
      // o Início abre antes de o sistema saber da pasta: mostra o aviso agora, se houver
      const a = document.activeElement;
      if (Sis.rota().mod === 'inicio' && !ui.modalAberto() && !(a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) && window.SisBackup.avisoPasta()) Sis.desenhar(true);
    },
    /** Computador sem pasta de backup escolhida, a não ser que ele tenha sido dispensado do aviso. */
    avisoPasta: () => FS_OK && !!B.lido && !B.pasta && !matchMedia('(max-width: 899px)').matches && !kvLocal.get('sem-backup', false),
    /** Backup automático deste computador: dias sem gravar e se o navegador está pedindo a permissão da pasta de novo. */
    situacao: () => ({ tem: !!B.pasta, disponivel: FS_OK && !matchMedia('(max-width: 899px)').matches, dias: B.ultimo ? Math.floor((Date.now() - B.ultimo) / 86400000) : null, status: B.status }),
  };
  setInterval(() => backupPasta(false), 30 * 60 * 1000);

  /* ---------------- sistemas ---------------- */
  function renderSistemas(el) {
    const mods = Sis.modulos.filter((m) => m.sistema);
    const fixos = Sis.naBarra();
    el.innerHTML = `<div class="pagehead"><div><h1>Sistemas</h1><p>Todos os sistemas integrados da Souza Engenharia</p></div></div>
      <div class="tiles">
        ${mods.map((m) => `<a class="tile" href="#/${m.id}"><span class="moldura">${icone(m.icone)}</span><span><b>${esc(m.nome)}</b><small>${esc(m.desc || '')}</small></span></a>`).join('')}
        <a class="tile" href="#/configuracoes/verificar"><span class="moldura">${icone('check')}</span><span><b>Verificar o sistema</b><small>Confere os módulos entre si</small></span></a>
        <a class="tile" href="#/configuracoes"><span class="moldura">${icone('config')}</span><span><b>Configurações</b><small>Conta, backup e dados</small></span></a>
        <div class="tile vago"><span class="moldura">${icone('mais')}</span><span><b class="muted">Próximo sistema</b><small>Entra aqui quando for criado</small></span></div>
      </div>
      <div class="card" style="margin-top:16px"><div class="bd" style="padding-top:14px;display:flex;justify-content:space-between;align-items:center;gap:12px">
        <div><b style="font-weight:500">Fixos na barra do celular</b><div class="small muted">${fixos.map((id) => esc(Sis.modPor(id).nome)).join(', ')}</div></div>
        <button class="btn sm" data-a="sis-barra">Alterar</button></div></div>`;
  }
  Sis.acoes['sis-barra'] = () => {
    const mods = Sis.modulos.filter((m) => m.sistema);
    const fixos = Sis.naBarra();
    ui.abrirModal({
      titulo: 'Fixos na barra', sub: 'Escolha até 3 sistemas para a barra inferior do celular. Os outros ficam em Sistemas.', folha: true,
      corpo: mods.map((m) => `<label class="chk"><input type="checkbox" value="${m.id}" ${fixos.includes(m.id) ? 'checked' : ''}> <span>${esc(m.nome)}</span></label>`).join(''),
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Salvar', classe: 'primary', acao: (m) => {
          const sel = $$('input:checked', m.el).map((i) => i.value);
          if (sel.length > 3) { ui.toast('Escolha no máximo 3.'); return; }
          kvLocal.set('barra', sel);
          m.fechar(); Sis.shell(); Sis.desenhar(true);
        },
      }],
    });
  };

  /* ---------------- configurações ---------------- */
  const ABAS = [['geral', 'Geral'], ['empresa', 'Empresa'], ['orcamentos', 'Orçamentos'], ['obras', 'Obras'], ['sistema', 'Sistema']];
  const cartao = (tit, txt, corpo) => `<div class="card"><div class="hd"><div><h3>${tit}</h3>${txt ? `<p>${txt}</p>` : ''}</div></div><div class="bd">${corpo}</div></div>`;
  const duas = (esq, dir) => `<div class="cfg"><div class="cfg-col">${esq}</div><div class="cfg-col">${dir}</div></div>`;
  const semDiario = () => cartao('Assinatura e rubrica', '', '<p class="small muted">Ficam guardadas com o Diário de obra. Entre nele neste aparelho e volte aqui.</p><div class="actions"><a class="btn" href="#/rdo">Abrir o Diário de obra</a></div>');

  /* ---------------- cadastro da empresa ---------------- */
  function abaEmpresa() {
    const e = Sis.empresa.dados(), antiga = Sis.obrasConfig ? Sis.obrasConfig.empresaAntiga() : [];
    const f = (k, rot, extra = '', tipo = 'text') => `<label class="f ${extra}"><span>${rot}</span><input class="inp" type="${tipo}" data-ep="${k}" value="${esc(e[k] || '')}"></label>`;
    const salvar = '<div class="actions" style="margin-top:12px"><button class="btn primary" data-a="cfg-empresa">Salvar</button></div>';
    return `${antiga.length ? `<div class="card" style="margin-bottom:16px"><div class="hd"><div><h3>Neste aparelho os relatórios de obra usavam outros dados</h3><p>Agora vale o cadastro abaixo. Se algum destes for o certo, copie para ele e salve.</p></div></div><div class="bd"><dl class="kv">${antiga.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><div class="actions" style="margin-top:12px"><button class="btn sm" data-a="cfg-empresa-antiga">Dispensar</button></div></div></div>` : ''}
      ${duas(cartao('Sua empresa', 'Um cadastro só: orçamentos, contratos, obras, Diário, notas e boletos usam estes dados.', `<div class="grid2">
          ${f('nome', 'Nome')}${f('cnpj', 'CNPJ')}${f('razao', 'Razão social', 'span2')}${f('endereco', 'Endereço completo', 'span2')}
          ${f('cidade', 'Cidade (data dos documentos)')}${f('telefone', 'Telefone', '', 'tel')}${f('email', 'E-mail')}${f('site', 'Site')}${f('pix', 'Chave Pix (contratos)')}${f('banco', 'Banco (contratos)')}</div>${salvar}`),
    `${cartao('Responsável técnico', 'Quem assina orçamentos, contratos, diários e PDFs. Documentos já assinados não mudam.', `<div class="grid2">${f('responsavel', 'Nome')}${f('registro', 'Registro profissional')}${f('cargo', 'Cargo no Diário e nas assinaturas')}${f('cargoOrc', 'Cargo nos orçamentos')}</div>${salvar}`)}
        ${(Sis.assinaturaConfig && Sis.assinaturaConfig.card()) || semDiario()}`)}`;
  }
  /** O Diário guarda uma cópia do cadastro, lida pela equipe e pela Área do cliente. Só escreve se já baixou a configuração de lá. */
  function espelharNoDiario() {
    const D = window.RDOB;
    if (!Sis.empresa.salva() || !diario() || !D.store.get('obras', 'config')) return;
    const e = Sis.empresa.dados(), c = D.config();
    const novo = { empresa: Object.assign({}, c.empresa, { nome: e.nome, telefone: e.telefone, email: e.email, site: e.site }),
      responsavel: Object.assign({}, c.responsavel, { nome: e.responsavel, cargo: e.cargo, registro: e.registro, email: e.email }) };
    if (JSON.stringify([c.empresa, c.responsavel]) !== JSON.stringify([novo.empresa, novo.responsavel])) D.salvarConfig(Object.assign({}, c, novo));
  }
  let esperaEspelho = 0;
  const agendarEspelho = () => { clearTimeout(esperaEspelho); esperaEspelho = setTimeout(espelharNoDiario, 800); };
  store.ouvir(agendarEspelho);
  if (window.RDOB) window.RDOB.store.ouvir(agendarEspelho);

  function abaGeral() {
    const st = sync.estado(), info = sync.info(), celular = matchMedia('(max-width: 899px)').matches;
    const host = info.url ? info.url.replace(/^https?:\/\//, '') : '-';
    return duas(cartao('Conta e sincronização', '', `
          <dl class="kv"><dt>Conta</dt><dd>${esc(info.email || '-')}</dd><dt>Projeto</dt><dd>${esc(host)}</dd>
            <dt>Situação</dt><dd>${esc(st.txt)}</dd><dt>Aguardando envio</dt><dd>${info.pendentes}</dd>
            <dt>Última sincronização</dt><dd>${info.ultima ? info.ultima.toLocaleString('pt-BR') : '-'}</dd>
            ${info.erro ? `<dt>Erro</dt><dd class="small" style="color:var(--over);word-break:break-word">${esc(info.erro)}</dd>` : ''}</dl>
          <p class="small muted">Tudo fica guardado no aparelho e no Supabase. Sem internet, o que você lança fica na fila e sobe sozinho quando a conexão volta.</p>
          <div class="actions"><button class="btn primary" data-a="cfg-sync">${icone('nuvem')}Sincronizar agora</button><button class="btn" data-a="cfg-sair">${icone('sair')}Sair da conta</button></div>`),
    cartao('Backup', 'Dois arquivos: o sistema (agenda, clientes, orçamentos, contratos, notas e obras) e o Diário de obra (diários, Área do cliente e Fiscalização). As fotos já ficam no seu Drive.', `
          ${FS_OK && !celular ? `<dl class="kv"><dt>Pasta</dt><dd>${B.pasta ? `<b>${esc(B.pasta.name)}</b>` : 'Não escolhida'}</dd><dt>Último backup</dt><dd>${B.ultimo ? B.ultimo.toLocaleString('pt-BR') : '-'}</dd>
            ${B.status === 'permissao' ? '<dt>Situação</dt><dd>Aguardando você liberar a pasta nesta sessão</dd>' : ''}</dl>
            <p class="small muted">Escolha a pasta do Google Drive no computador. O sistema grava uma cópia ao abrir e a cada 30 minutos, com histórico diário dos últimos ${MAX_HIST} dias.</p>
            <div class="actions">${B.pasta ? `<button class="btn primary" data-a="cfg-bkp">${icone('pasta')}Fazer backup agora</button>` : ''}<button class="btn ${B.pasta ? '' : 'primary'}" data-a="cfg-pasta">${icone('pasta')}${B.pasta ? 'Trocar pasta' : 'Escolher pasta de backup'}</button></div>`
            : '<p class="small muted">O backup automático na pasta do Drive é feito pelo computador. Aqui você pode baixar uma cópia ou restaurar.</p>'}
          <div class="actions" style="margin-top:10px"><button class="btn" data-a="cfg-exportar">${icone('baixar')}Baixar backup</button><button class="btn" data-a="cfg-restaurar">${icone('enviar')}Restaurar backup</button></div>`));
  }
  function abaSistema() {
    const chave = kvLocal.get('ia-chave', '');
    const atalho = (rota, ic, tit, txt) => `<a class="cfg-ir" href="${rota}">${icone(ic)}<span><b>${tit}</b><small>${txt}</small></span>${icone('dir')}</a>`;
    return duas(`${Sis.verificador ? cartao('Verificar o sistema', 'Compara os módulos uns com os outros: boletos e parcelas, orçamentos e contratos, obras, Área do cliente e clientes repetidos. Você decide o que acertar.', `<div class="actions"><a class="btn primary" href="#/configuracoes/verificar">${icone('check')}Abrir a verificação</a></div>`) : ''}
        ${cartao('Ajustes que ficam em cada módulo', '', `<div class="cfg-irs">
          ${atalho('#/cobranca?aba=config', 'nota', 'Notas e boletos', 'Impostos, serviços, boleto e conexão com o banco')}
          ${atalho('#/rdo/config', 'rdo', 'Diário de obra', 'Ponte do Google Drive, importação e fotos')}
          ${atalho('#/contratos?aba=modelos', 'contrato', 'Contratos', 'Modelos de contrato')}
          ${atalho('#/acessos', 'chave', 'Acessos', 'Logins da equipe e dos clientes')}</div>`)}`,
    `${cartao('Ditado com IA', 'Usado em Clientes para cadastrar um serviço falando.', `
          <label class="f"><span>Chave da API da Anthropic</span><input class="inp" type="password" id="cfg-ia" value="${esc(chave)}" placeholder="sk-ant-..." autocomplete="off"></label>
          <p class="small muted">Fica guardada só neste aparelho, nunca no código do site.</p>
          <div class="actions"><button class="btn primary" data-a="cfg-ia-salvar">Salvar chave</button>${chave ? '<button class="btn" data-a="cfg-ia-remover">Remover</button>' : ''}</div>`)}
        ${cartao('Usar no celular como app', '', `
          <ol class="passos"><li>Abra portal.souzaengenharia.com no Chrome do celular e entre.</li><li>Toque no menu de três pontos e escolha "Adicionar à tela inicial" ou "Instalar app".</li><li>O ícone da Souza aparece na tela do celular e abre em tela cheia, também sem internet.</li></ol>
          <p class="small muted" style="margin-top:8px">No iPhone, use o Safari, toque em Compartilhar e escolha "Adicionar à Tela de Início".</p>`)}
        <p class="tiny muted">Sistema Souza Engenharia, versão ${esc(Sis.VERSAO)}. <button class="link" data-a="sis-diagnostico">Copiar diagnóstico</button> (versão, sincronização e últimos erros, sem dados de clientes)</p>`);
  }
  /** Campos com botão Salvar que foram mexidos e ainda não foram salvos. */
  const mexidos = (el) => $$('[data-oc], [data-ep], #cfg-ia', el).some((i) => (i.tagName === 'SELECT' ? i.selectedIndex !== Math.max(0, [...i.options].findIndex((o) => o.defaultSelected)) : i.value !== i.defaultValue));
  function renderConfig(el, qual) {
    const aba = ABAS.some(([k]) => k === qual) ? qual : qual === 'assinatura' ? 'empresa' : 'geral', obras = Sis.obrasConfig, orc = Sis.orcamentosConfig;
    const corpo = { geral: abaGeral, sistema: abaSistema,
      empresa: abaEmpresa,
      orcamentos: () => (orc ? duas(...orc.cards()) : ''),
      obras: () => (obras ? duas(obras.cardCategorias(), obras.cardLogo()) : '') };
    el.innerHTML = `<div class="pagehead"><div><h1>Configurações</h1><p>Conta, backup, dados da empresa e padrões do sistema</p></div></div>
      <nav class="ob-abas" aria-label="Seções das configurações">${ABAS.map(([k, r]) => `<a href="#/configuracoes${k === 'geral' ? '' : '/' + k}" class="${aba === k ? 'ativo' : ''}"${aba === k ? ' aria-current="page"' : ''}>${r}</a>`).join('')}</nav>
      ${corpo[aba]()}`;
    const nav = $('.ob-abas', el), at = $('.ativo', nav);
    nav.scrollLeft = at.offsetLeft - nav.offsetLeft - 70;
    nav.addEventListener('click', async (e) => {
      const a = e.target.closest('a'); if (!a || !mexidos(el)) return;
      e.preventDefault();
      if (await ui.confirmar({ titulo: 'Sair sem salvar?', msg: 'Você mudou campos nesta aba e ainda não salvou.', ok: 'Sair sem salvar' })) location.hash = a.getAttribute('href');
    });
  }
  const A = Sis.acoes;
  A['cfg-empresa'] = () => {
    const d = {}, campo = (k) => $(`[data-ep="${k}"]`), mal = (k, msg) => { campo(k).classList.add('erro'); campo(k).focus(); ui.toast(msg); };
    $$('[data-ep]').forEach((i) => { i.classList.remove('erro'); d[i.dataset.ep] = i.value.trim(); });
    const falta = ['nome', 'cnpj', 'razao', 'endereco', 'responsavel', 'registro'].find((k) => !d[k]);
    if (falta) { mal(falta, 'Preencha este campo: ele sai em contratos, notas e boletos.'); return; }
    if (d.cnpj.replace(/\D/g, '').length !== 14 || !Sis.cadastro.docValido(d.cnpj)) { mal('cnpj', 'CNPJ inválido.'); return; }
    d.cnpj = Sis.cadastro.docFmt(d.cnpj);
    Sis.empresa.salvar(d); espelharNoDiario();
    Sis.desenhar(true); ui.toast('Cadastro da empresa salvo.');
  };
  A['cfg-empresa-antiga'] = async () => { await Sis.obrasConfig.esquecerAntiga(); Sis.desenhar(true); };
  A['cfg-sync'] = async () => { await sync.agora(); Sis.desenhar(true); const st = sync.estado(); ui.toast(st.cls === 'erro' ? 'Erro: ' + (st.title || st.txt) : st.txt); };
  A['cfg-sair'] = () => Sis.sair();
  A['cfg-bkp'] = async () => { await backupPasta(true); Sis.desenhar(true); };
  A['cfg-pasta'] = () => escolherPasta();
  A['cfg-sem-backup'] = () => { kvLocal.set('sem-backup', true); Sis.desenhar(true); ui.toast('Certo, não aviso mais neste computador.', '', { rot: 'Desfazer', fn: () => { kvLocal.set('sem-backup', false); Sis.desenhar(true); } }); };
  A['cfg-exportar'] = exportarTudo;
  A['cfg-restaurar'] = restaurar;
  A['cfg-ia-salvar'] = () => { const v = $('#cfg-ia').value.trim(); kvLocal.set('ia-chave', v); ui.toast(v ? 'Chave salva neste aparelho.' : 'Chave removida.'); Sis.desenhar(true); };
  A['cfg-ia-remover'] = () => { kvLocal.set('ia-chave', ''); ui.toast('Chave removida.'); Sis.desenhar(true); };

  Sis.modulo({ id: 'sistemas', nome: 'Sistemas', icone: 'sistemas', sistema: false, render: renderSistemas });
  Sis.modulo({ id: 'configuracoes', nome: 'Configurações', icone: 'config', sistema: false, render: (el, partes) => { if (partes && partes[0] === 'verificar' && Sis.verificador) { Sis.verificador.render(el); return; } const aba = (partes || [])[0];
    renderConfig(el, aba);
    if (FS_OK && !B.pasta) carregarBackup().then(() => { const r = Sis.rota(); if (B.pasta && r.mod === 'configuracoes' && !r.partes[0]) renderConfig(el); }); } });
})();
