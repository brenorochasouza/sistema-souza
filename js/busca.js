'use strict';
/* =========================================================
   Busca em qualquer tela (Ctrl+K, "/" ou a lupa): acha o que
   existe em todos os módulos, abre qualquer tela e cria o que
   precisar. Sem nada digitado, mostra os últimos abertos.
   ========================================================= */
(function () {
  const { $, $$, esc, norm, casa, hojeISO, hhmm, kvLocal } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const A = Sis.acoes;
  const rdo = () => { const B = window.RDOB; return B && B.store && B.pronto && B.pronto() && B.conectado() ? B.store : null; };

  /* ---------------- tipos de resultado ---------------- */
  // ordem de desempate, nome do grupo e ícone
  const TIPOS = {
    Cliente: [0, 'Clientes', 'clientes'], 'Serviço': [1, 'Serviços', 'maleta'], 'Orçamento': [2, 'Orçamentos', 'orcamento'], Contrato: [3, 'Contratos', 'contrato'],
    Obra: [4, 'Obras', 'obras'], 'Diário de obra': [5, 'Diário de obra', 'rdo'], 'Fiscalização': [6, 'Fiscalização', 'prancheta'], 'Área do cliente': [7, 'Área do cliente', 'pasta'],
    Agenda: [8, 'Agenda', 'agenda'], Tarefa: [9, 'A fazer', 'check'], Boleto: [10, 'Boletos', 'boleto'], 'Nota fiscal': [11, 'Notas fiscais', 'nota'], 'Renovação': [12, 'Renovações', 'repetir'], Nota: [13, 'Notas de obra', 'nota'],
    Ir: [14, 'Ir para', 'dir'], Criar: [15, 'Criar', 'mais'],
  };

  /* ---------------- criar e ir ---------------- */
  const proxHora = () => hhmm(Math.min(20 * 60, Math.ceil((new Date().getHours() * 60 + new Date().getMinutes()) / 60) * 60));
  /** Vai para o módulo e, com a tela pronta, executa. */
  const em = (rota, fn) => () => { if (!location.hash.startsWith(rota)) location.hash = rota; setTimeout(fn, 120); };
  const comRdo = (rota, fn) => em(rota, () => { if (rdo()) fn(); });
  const CRIAR = [
    ['Compromisso', 'agenda', 'agenda reuniao marcar vistoria', () => Sis.agenda.novoCompromisso({ data: hojeISO(), hora: proxHora() })],
    ['Tarefa', 'check', 'a fazer lembrete pendencia anotar', em('#/agenda/tarefas', () => { const i = $('[data-tf-nova]'); if (i) i.focus(); })],
    ['Serviço ou visita', 'maleta', 'cliente carteira proposta visita', () => Sis.comercial.novo()],
    ['Orçamento', 'orcamento', 'planilha proposta', () => A['orc-novo']()],
    ['Cliente', 'clientes', 'cadastro condominio', () => Sis.editarCliente(null, (id) => { location.hash = '#/clientes/ficha/' + id; })],
    ['Contrato', 'contrato', 'gerar', () => A['ct-novo']()],
    ['Boleto', 'boleto', 'emitir pix cobranca', () => A['cb-novo-boleto']()],
    ['Nota fiscal', 'nota', 'emitir nfs-e nfse', () => A['cb-nova-nota']()],
    ['Obra: custos e receitas', 'obras', 'financeiro', () => Sis.obras.nova()],
    ['Obra no Diário', 'rdo', 'rdo relatorio diario', comRdo('#/rdo', () => A['rdo-nova-obra']())],
    ['Obra fiscalizada', 'prancheta', 'fiscalizacao ocorrencia', comRdo('#/fiscalizacao', () => A['fs-obra-nova']())],
    ['Renovação de laudo', 'repetir', 'avulsa', () => A['rn-novo']()],
  ];
  const IR = [
    ['Cadastro de clientes', 'clientes', 'lista', '#/clientes/cadastro'],
    ['Tarefas', 'check', 'a fazer pendencias', '#/agenda/tarefas'],
    ['Verificar o sistema', 'check', 'conferir integracao repetidos duplicados espaco supabase', '#/configuracoes/verificar'],
    ['Configurações', 'config', 'backup restaurar conta sair sincronizacao', '#/configuracoes'],
    ['Dados da empresa e assinatura', 'config', 'configuracoes cadastro cnpj endereco telefone pix rubrica crea responsavel', '#/configuracoes/empresa'],
    ['Padrões dos orçamentos', 'config', 'configuracoes bdi imposto validade modelo', '#/configuracoes/orcamentos'],
    ['Categorias de despesa e logo', 'config', 'configuracoes obras relatorio', '#/configuracoes/obras'],
    ['Ditado com IA e diagnóstico', 'config', 'configuracoes chave app celular versao', '#/configuracoes/sistema'],
  ];
  const destinos = () => Sis.modulos.filter((m) => m.sistema).map((m) => [m.nome, m.icone, m.desc || '', '#/' + m.id]).concat(IR);

  /* ---------------- últimos abertos ---------------- */
  const reg = (tab, tipo, id) => { const r = store.get(tab, id); return r && r.tipo === tipo ? r.dados : null; };
  const regRdo = (tab, tipo, id) => { const R = rdo(), r = R && R.get(tab, id); return r && !r.excluido && r.tipo === tipo ? r.dados : null; };
  const TELAS = [
    ['clientes/ficha', 'Cliente', (id) => { const c = clientes.get(id); return c && [clientes.rotulo(id), c.endereco]; }],
    ['orcamentos', 'Orçamento', (id) => { const d = reg('orcamentos', 'orcamento', id); return d && [d.titulo || d.codigo, [d.codigo, clientes.nome(d.clienteId)].filter(Boolean).join(' · ')]; }],
    ['obras', 'Obra', (id) => { const d = reg('obras', 'obra', id); return d && d.obra && [d.obra.nome, clientes.nome(d.obra.clienteId)]; }],
    ['contratos', 'Contrato', (id) => { const d = reg('comercial', 'contrato', id); return d && [[d.codigo, (d.contratante || {}).nome].filter(Boolean).join(' · '), d.objeto]; }],
    ['rdo', 'Diário de obra', (id) => { const d = regRdo('obras', 'obra', id); return d && [d.nome, d.contrato]; }],
    ['fiscalizacao', 'Fiscalização', (id) => { const d = regRdo('ocorrencias', 'obra', id); return d && [d.nome, d.construtora]; }],
    ['area', 'Área do cliente', (id) => { const d = regRdo('portal', 'cliente', id); return d && [[d.numero, d.nome].filter(Boolean).join('. '), '']; }],
  ];
  /** O registro que uma tela mostra, ou null (tela sem registro, ou registro excluído). */
  function deRota(rota) {
    for (const [pre, tipo, fn] of TELAS) {
      const m = String(rota).match(new RegExp(`^#/${pre}/([^/?]+)`));
      const x = m && fn(m[1]);
      if (x && x[0]) return { tipo, titulo: x[0], sub: x[1] || '', rota: `#/${pre}/${m[1]}` };
    }
    return null;
  }
  const MAX = 8;
  function lembrar() {
    const x = deRota(location.hash); if (!x) return;
    const l = kvLocal.get('recentes', []).filter((r) => r !== x.rota);
    kvLocal.set('recentes', [x.rota].concat(l).slice(0, MAX));
  }
  window.addEventListener('hashchange', () => setTimeout(lembrar, 400));
  const recentes = () => kvLocal.get('recentes', []).filter((r) => !location.hash.startsWith(r)).map(deRota).filter(Boolean).slice(0, 6);

  /* ---------------- resultados ---------------- */
  /** Quanto menor, melhor: título que começa com o texto, palavra que começa, título que contém, todas as palavras, outro campo. */
  function nota(x, t) {
    const n = norm(x.titulo).replace(/^\d+\. /, '');
    return n.startsWith(t) ? 0 : n.includes(' ' + t) ? 1 : n.includes(t) ? 2 : casa(n, t) ? 3 : 4;
  }
  const ordemTipo = (tipo) => (TIPOS[tipo] || [9])[0];
  function buscar(texto) {
    const t = norm(texto);
    if (t.length < 2) return [];
    const achou = [];
    Sis.buscadores.forEach((fn) => { try { achou.push(...fn(t)); } catch (e) { console.error(e); } });
    // "novo contrato", "emitir boleto": o verbo só aponta para a lista de criar
    const verbo = t.match(/^(nov[oa]|criar|emitir|lancar|cadastrar|gerar|marcar)\b\s*(.*)$/), tc = verbo ? verbo[2] : t;
    CRIAR.forEach(([rot, ic, chaves, acao]) => { if ((verbo && !tc) || (tc && casa(rot + ' ' + chaves, tc))) achou.push({ tipo: 'Criar', titulo: rot, ic, acao, n: verbo ? -1 : norm(rot).startsWith(tc) ? 0 : 5 }); });
    destinos().forEach(([rot, ic, chaves, rota]) => { if (casa(rot, t) || (t.length > 3 && casa(rot + ' ' + chaves, t))) achou.push({ tipo: 'Ir', titulo: rot, ic, rota, n: norm(rot).startsWith(t) ? 0 : 5 }); });
    const grupos = new Map();
    achou.forEach((x) => { x.n = x.n ?? nota(x, t); if (!grupos.has(x.tipo)) grupos.set(x.tipo, []); grupos.get(x.tipo).push(x); });
    const out = [...grupos.entries()].map(([tipo, l]) => { l.sort((a, b) => a.n - b.n); return { tipo, l: l.slice(0, tipo === 'Criar' && verbo && !tc ? 12 : 5), n: l[0].n }; })
      // primeiro o que começa com o texto; depois, sempre na mesma ordem
      .sort((a, b) => (a.n < 0 ? 0 : a.n === 0 ? 1 : 2) - (b.n < 0 ? 0 : b.n === 0 ? 1 : 2) || ordemTipo(a.tipo) - ordemTipo(b.tipo));
    // o que foi digitado também vira tarefa ou serviço novo, sem sair daqui
    const cru = texto.trim();
    if (!verbo && cru.length > 2) {
      const fim = [{ tipo: 'Usar', titulo: `Anotar nas tarefas: “${cru}”`, ic: 'check', acao: () => { const id = Sis.agenda.novaTarefa(cru); ui.toast('Tarefa anotada.', '', { rot: 'Desfazer', fn: () => { store.excluir('agenda', id); Sis.desenhar(true); } }); Sis.desenhar(true); } }];
      if (!clientes.porNome(cru)) fim.push({ tipo: 'Usar', titulo: `Novo serviço para “${cru}”`, ic: 'maleta', acao: () => Sis.comercial.novo('', '', cru) });
      out.push({ tipo: 'Usar', l: fim });
    }
    return out;
  }

  /* ---------------- janela ---------------- */
  function realcar(texto, ps) {
    const s = String(texto || ''), n = norm(s);
    if (n.length !== s.length) return esc(s);
    let out = '', k = 0;
    ps.map((p) => [n.indexOf(p), p.length]).filter((m) => m[0] >= 0).sort((a, b) => a[0] - b[0]).forEach(([i, q]) => { if (i < k) return; out += esc(s.slice(k, i)) + '<mark>' + esc(s.slice(i, i + q)) + '</mark>'; k = i + q; });
    return out + esc(s.slice(k));
  }
  const idCliente = (x) => (x.tipo === 'Cliente' ? x.rota.split('/').pop() : '');
  /** Atalhos do primeiro cliente encontrado: criar sem abrir a ficha. */
  const doCliente = (cid) => [
    ['Serviço', 'maleta', () => Sis.comercial.novo(cid)],
    ['Orçamento', 'orcamento', () => { const n = clientes.numero(cid); Sis.orcamentos.novo({ clienteId: cid, codigo: n ? `SE${n}` : '' }); }],
    ['Compromisso', 'agenda', () => Sis.agenda.novoCompromisso({ data: hojeISO(), hora: proxHora(), clienteId: cid })],
    ...(clientes.dados(cid).fone ? [['WhatsApp', 'compartilhar', () => window.open(clientes.zap(cid), '_blank', 'noopener')]] : []),
    ...(clientes.endereco(cid) ? [['Mapa', 'mapa', () => ui.abrirMapa(clientes.endereco(cid))]] : []),
  ];

  let aberta = null;
  function abrir(inicial = '') {
    if (aberta && !aberta.fechado) { const i = $('.bp-inp', aberta.el); i.focus(); i.select(); return; }
    let itens = [], atalhos = [], marcado = 0, timer = null;
    aberta = ui.abrirModal({
      titulo: 'Buscar',
      corpo: `<div class="bp-campo">${icone('busca')}<input class="bp-inp" type="search" placeholder="Cliente, obra, orçamento, nota ou o que quer fazer" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="go" role="combobox" aria-expanded="true" aria-controls="bp-lista" value="${esc(inicial)}"><button class="btn icon bp-x" type="button" aria-label="Fechar a busca">${icone('fechar')}</button></div>
        <div class="bp-lista" id="bp-lista" role="listbox"></div>
        <div class="bp-pe" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> escolher</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div>`,
      aoAbrir: (el, m) => {
        m.el.classList.add('bp');
        const inp = $('.bp-inp', el), lista = $('.bp-lista', el);
        const item = (x, ps) => {
          const i = itens.push(x) - 1, T = TIPOS[x.tipo] || [];
          const dentro = `<span class="bp-ic">${icone(x.ic || T[2] || 'dir')}</span><span class="bp-t"><b>${ps ? realcar(x.titulo, ps) : esc(x.titulo)}</b>${x.sub ? `<small>${ps ? realcar(x.sub, ps) : esc(x.sub)}</small>` : ''}</span>${x.mostrarTipo ? `<span class="bp-tp">${esc(x.tipo)}</span>` : ''}`;
          return x.rota ? `<a class="bp-it" role="option" href="${esc(x.rota)}" data-i="${i}">${dentro}</a>` : `<button type="button" class="bp-it" role="option" data-i="${i}">${dentro}</button>`;
        };
        const marcar = (rolar) => $$('.bp-it', lista).forEach((b) => { const on = +b.dataset.i === marcado; b.classList.toggle('on', on); b.setAttribute('aria-selected', String(on)); if (on && rolar) b.scrollIntoView({ block: 'nearest' }); });
        function pintar() {
          clearTimeout(timer); itens = []; atalhos = []; marcado = 0;
          const texto = inp.value, ps = norm(texto).split(' ').filter(Boolean);
          let h = '';
          if (norm(texto).length < 2) {
            const r = recentes();
            if (r.length) h += `<div class="bp-g"><h3>Últimos abertos</h3>${r.map((x) => item(Object.assign({ mostrarTipo: true }, x))).join('')}</div>`;
            h += `<div class="bp-g"><h3>Criar</h3><div class="bp-chips">${CRIAR.map(([rot, ic, , acao]) => { atalhos.push(acao); return `<button type="button" class="bp-chip" data-at="${atalhos.length - 1}">${icone(ic)}${esc(rot)}</button>`; }).join('')}</div></div>`;
          } else {
            let primeiro = true;
            buscar(texto).forEach((g) => {
              h += `<div class="bp-g">${g.tipo === 'Usar' ? '' : `<h3>${esc((TIPOS[g.tipo] || [0, g.tipo])[1])}</h3>`}${g.l.map((x) => {
                let s = item(x, g.tipo === 'Usar' ? null : ps);
                if (primeiro && idCliente(x)) { primeiro = false; s += `<div class="bp-chips bp-cli">${doCliente(idCliente(x)).map(([rot, ic, fn]) => { atalhos.push(fn); return `<button type="button" class="bp-chip" data-at="${atalhos.length - 1}">${icone(ic)}${esc(rot)}</button>`; }).join('')}</div>`; }
                return s;
              }).join('')}</div>`;
            });
          }
          lista.innerHTML = h; lista.scrollTop = 0; marcar();
        }
        const usar = (x) => { m.fechar(); if (x.acao) x.acao(); else if (location.hash === x.rota) Sis.desenhar(true); else location.hash = x.rota; };
        inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(pintar, 90); });
        inp.addEventListener('keydown', (e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!itens.length) return; marcado = (marcado + (e.key === 'ArrowDown' ? 1 : itens.length - 1)) % itens.length; marcar(true); } else if (e.key === 'Enter') { e.preventDefault(); if (timer) pintar(); if (itens[marcado]) usar(itens[marcado]); }
        });
        lista.addEventListener('mousemove', (e) => { const b = e.target.closest('.bp-it'); if (b && +b.dataset.i !== marcado) { marcado = +b.dataset.i; marcar(); } });
        lista.addEventListener('click', (e) => {
          const c = e.target.closest('[data-at]'); if (c) { m.fechar(); atalhos[+c.dataset.at](); return; }
          const b = e.target.closest('.bp-it'); if (!b) return;
          if (e.ctrlKey || e.metaKey || e.shiftKey) { setTimeout(() => m.fechar(), 0); return; } // abre em outra aba
          e.preventDefault(); usar(itens[+b.dataset.i]);
        });
        $('.bp-x', el).addEventListener('click', () => m.fechar());
        pintar();
        inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);
      },
    });
  }
  A['sis-busca'] = () => abrir();
  Sis.abrirBusca = abrir;

  document.addEventListener('keydown', (e) => {
    if (!$('#conteudo')) return; // tela de entrada
    const k = (e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && String(e.key).toLowerCase() === 'k';
    const a = document.activeElement, livre = !a || !(/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
    if (!k && !(e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && livre)) return;
    if (ui.modalAberto() && !(aberta && !aberta.fechado)) return; // não cobre uma janela com dados sendo preenchidos
    e.preventDefault(); abrir();
  });
})();
