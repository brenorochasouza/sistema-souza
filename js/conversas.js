'use strict';
/* =========================================================
   Conversas: o WhatsApp da empresa, só leitura. Mostra quem
   espera resposta, quem veio de anúncio e o que foi prometido.
   Os dados vêm da função "zap" a cada abertura e NÃO ficam
   guardados no aparelho. O portal não envia mensagem: o botão
   copia o texto ou abre o WhatsApp com ele, e quem envia é o Breno.
   A IA só começa a ler depois que ele separa as conversas pessoais.
   ========================================================= */
(function () {
  const { $, esc, hojeISO, deISO, dataBR, casa } = Sis.util;
  const { ui, icone, clientes, funcao } = Sis;
  const est = { d: null, erro: '', buscando: false, em: 0, aba: 'hoje', pessoais: new Set(), busca: '', fone: '', msgs: null, erroMsgs: '', textos: {} };
  const TIPOS = { audio: 'Áudio', voice: 'Áudio', image: 'Foto', video: 'Vídeo', document: 'Arquivo', sticker: 'Figurinha', location: 'Localização', contacts: 'Contato' };

  /* ---------------- contas ---------------- */
  // números antigos vêm do WhatsApp sem o nono dígito: compara o DDD e os oito finais
  const chave = (f) => { let d = String(f || '').replace(/\D/g, ''); if (d.length > 11 && d.startsWith('55')) d = d.slice(2); return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : ''; };
  function donos() { const m = new Map(); clientes.lista().forEach((c) => { const k = chave(c.fiscal && c.fiscal.fone); if (k && !m.has(k)) m.set(k, c); }); return m; }
  const foneBR = (f) => { let d = String(f); if (d.startsWith('55') && d.length >= 12) d = d.slice(2); else return '+' + d; return `(${d.slice(0, 2)}) ${d.slice(2, -4)}-${d.slice(-4)}`; };
  const nomeDe = (c, m) => { const cli = m.get(chave(c.fone)); return cli ? cli.nome : c.nome || foneBR(c.fone); };
  const minutosDe = (iso) => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  const ha = (iso) => { const n = minutosDe(iso); if (n < 60) return `${n} min`; if (n < 1440) return `${Math.floor(n / 60)} h`; const d = Math.floor(n / 1440); return `${d} ${d === 1 ? 'dia' : 'dias'}`; };
  /** Espera de verdade: a leitura por IA tira da fila o "ok, obrigado". Antes de ela ler, vale a última mensagem. */
  const espera = (c) => !!c.espera && !(c.emDia && c.analise && c.analise.responder === false && !c.analise.ouvir && !porOuvir(c));
  const recente = (iso, dias) => iso && Date.now() - Date.parse(iso) < dias * 86400000;
  const doAnuncio = (c) => !!c.anuncio && recente(c.anuncioEm, 14);
  const previa = (c) => { const u = c.ultima || {}; const t = TIPOS[u.tipo]; return [t, u.texto].filter(Boolean).join(': ') || 'Mensagem'; };
  /** A última mensagem da pessoa é áudio, foto ou arquivo: a IA não abre, então a conversa não pode parecer resolvida. */
  const porOuvir = (c) => { const u = c.ultima || {}; return !u.minha && ['audio', 'voice', 'image', 'video', 'document'].includes(u.tipo) ? TIPOS[u.tipo] : ''; };
  const resumo = (c) => (c.emDia && c.analise && c.analise.assunto) || previa(c);
  function prazo(t) {
    if (t.feitaEm) return ['Feito', 'ok'];
    if (!t.prazo) return ['Sem data', 'neutro'];
    const n = Math.round((deISO(t.prazo) - deISO(hojeISO())) / 86400000);
    return n < 0 ? [n === -1 ? 'Venceu ontem' : `Venceu há ${-n} dias`, 'estourado'] : n === 0 ? ['Hoje', 'atencao'] : [`Até ${dataBR(t.prazo).slice(0, 5)}`, 'neutro'];
  }

  /* ---------------- busca no servidor ---------------- */
  const naTela = () => Sis.rota().mod === 'conversas' && !ui.modalAberto() && !(document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName));
  async function buscar() {
    if (est.buscando) return;
    est.buscando = true;
    try { est.d = await funcao('zap', { acao: 'lista' }); est.erro = ''; } catch (e) { est.erro = e.message; }
    est.buscando = false; est.em = Date.now();
    if (naTela()) Sis.desenhar(true);
  }
  async function buscarMsgs(fone) {
    try { const r = await funcao('zap', { acao: 'conversa', fone }); if (est.fone !== fone) return; est.msgs = r.mensagens; est.erroMsgs = ''; } catch (e) { if (est.fone !== fone) return; est.erroMsgs = e.message; }
    if (naTela()) Sis.desenhar(true);
  }
  async function marcar(acao, id, aviso) {
    try { await funcao('zap', { acao, id }); if (aviso) ui.toast(aviso); await buscar(); } catch (e) { ui.toast(e.message, 'erro'); Sis.desenhar(true); }
  }
  setInterval(() => { if (Sis.rota().mod === 'conversas' && !document.hidden && Date.now() - est.em > 55000) { buscar(); if (est.fone) buscarMsgs(est.fone); } }, 20000);

  /* ---------------- telas ---------------- */
  const linha = (c, m) => {
    const cli = m.get(chave(c.fone)), pronta = c.emDia && c.analise && c.analise.resposta;
    return `<a class="cv-l" href="#/conversas/${esc(c.fone)}"><div><b>${esc(nomeDe(c, m))}</b><small>${esc(c.anuncio && doAnuncio(c) ? 'Anúncio: ' + c.anuncio.titulo : cli ? 'Cliente' : c.nome ? foneBR(c.fone) : 'Fora do cadastro')}</small></div>
      <div><span>${porOuvir(c) ? `<span class="chip atencao">${porOuvir(c)} para abrir</span> ` : ''}${esc(resumo(c))}</span><small class="${espera(c) && minutosDe(c.espera) >= 60 ? 'neg' : ''}">${espera(c) ? 'Esperando há ' + ha(c.espera) : c.ultima && c.ultima.minha ? 'Você respondeu há ' + ha(c.ultimaEm) : 'Há ' + ha(c.ultimaEm)}</small></div>
      <span class="btn sm ${pronta ? 'suave' : ''}">${pronta ? 'Ver resposta pronta' : 'Abrir conversa'}</span></a>`;
  };
  const tarefa = (t, m, comNome = true) => { const [txt, cls] = prazo(t); return `<label class="cv-t ${t.feitaEm ? 'feita' : ''}"><input type="checkbox" data-tarefa="${esc(t.id)}" ${t.feitaEm ? 'checked' : ''}><span><b>${esc(t.texto)}</b><small>${comNome ? esc(nomeDe(t, m)) : ''}${comNome && t.trecho ? ', ' : ''}${t.trecho ? `“${esc(t.trecho)}”` : ''}</small></span><span class="chip ${cls}">${txt}</span></label>`; };
  const grupo = (titulo, n, corpo, cls = 'neutro') => `<section class="card cv-g"><header><h2>${titulo}</h2><span class="chip ${cls}">${n}</span></header>${corpo}</section>`;

  function telaLista(el) {
    const m = donos(), cs = est.d.conversas, esp = cs.filter(espera).sort((a, b) => a.espera.localeCompare(b.espera));
    const anun = esp.filter(doAnuncio), outros = esp.filter((c) => !doAnuncio(c) && recente(c.espera, 30)), velhas = esp.filter((c) => !doAnuncio(c) && !recente(c.espera, 30)), falta = cs.filter((c) => !c.emDia).length, ts = est.d.tarefas, abertas = ts.filter((t) => !t.feitaEm);
    const atras = abertas.filter((t) => t.prazo && t.prazo < hojeISO()).length;
    if (est.d.ligado && !est.d.liberada) { telaSeparar(el, cs, m); return; }
    const cab = `<div class="pagehead"><div><h1>Conversas</h1><p>WhatsApp da empresa</p></div><div class="seg"><button class="${est.aba === 'hoje' ? 'on' : ''}" data-aba="hoje">Hoje</button><button class="${est.aba === 'todas' ? 'on' : ''}" data-aba="todas">Todas</button></div></div>
      ${est.erro ? `<div class="cv-av">${icone('alerta')}<span>Não atualizou: ${esc(est.erro)}</span></div>` : ''}
      ${!est.d.ligado ? `<div class="cv-av">${icone('info')}<span>O número ainda não está ligado.</span></div>` : !est.d.leitura ? `<div class="cv-av">${icone('info')}<span>A leitura por IA está desligada: a fila aparece, mas sem resposta pronta nem lista do que fazer.</span></div>` : falta > 5 ? `<div class="cv-av calmo">${icone('info')}<span>Lendo o histórico: ${falta === 1 ? 'falta 1 conversa' : `faltam ${falta} conversas`}. A lista cresce enquanto isso.</span></div>` : ''}`;
    if (est.aba === 'todas') {
      const l = cs.filter((c) => !est.busca || casa(`${nomeDe(c, m)} ${c.nome} ${c.fone} ${resumo(c)}`, est.busca));
      el.innerHTML = cab + `<input class="inp cv-busca" type="search" placeholder="Buscar pelo nome, número ou assunto" value="${esc(est.busca)}">
        <section class="card cv-g">${l.map((c) => linha(c, m)).join('') || '<div class="empty">Nenhuma conversa encontrada.</div>'}</section>
        ${est.d.ignoradas.length ? grupo('Conversas que o portal não lê', est.d.ignoradas.length, est.d.ignoradas.map((i) => `<div class="cv-i"><span>${esc(nomeDe(i, m))}</span><button class="btn sm" data-voltar="${esc(i.fone)}">Voltar a ler</button></div>`).join('')) : ''}`;
      $('.cv-busca', el).addEventListener('input', (e) => { est.busca = e.target.value; telaLista(el); const i = $('.cv-busca', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
    } else {
      el.innerHTML = cab + `<div class="cv-kp"><div><small>Esperando você</small><b>${esp.length}</b><i class="${esp.length && minutosDe(esp[0].espera) >= 1440 ? 'neg' : ''}">${esp.length ? 'a mais antiga, ' + ha(esp[0].espera) : 'tudo respondido'}</i></div>
        <div><small>Vieram de anúncio</small><b>${cs.filter((c) => c.anuncio && recente(c.anuncioEm, 7)).length}</b><i>nos últimos 7 dias</i></div>
        <div><small>Coisas a fazer</small><b>${abertas.length}</b><i class="${atras ? 'neg' : ''}">${atras ? `${atras} ${atras === 1 ? 'atrasada' : 'atrasadas'}` : 'nada atrasado'}</i></div></div>
        ${anun.length ? grupo('Vieram de anúncio', anun.length, anun.map((c) => linha(c, m)).join(''), 'aditivo') : ''}
        ${outros.length ? grupo('Sem resposta', outros.length, outros.map((c) => linha(c, m)).join('')) : ''}
        ${velhas.length ? `<details class="card cv-g"><summary>Sem resposta há mais de 30 dias <span class="chip neutro">${velhas.length}</span></summary>${velhas.map((c) => linha(c, m)).join('')}</details>` : ''}
        ${ts.length ? grupo('O que você ficou de fazer', abertas.length, ts.map((t) => tarefa(t, m)).join('')) : ''}
        ${!esp.length && !ts.length ? '<div class="card"><div class="empty"><b>Nada esperando você</b>As mensagens novas aparecem aqui sozinhas.</div></div>' : ''}`;
    }
    el.querySelectorAll('[data-aba]').forEach((b) => b.addEventListener('click', () => { est.aba = b.dataset.aba; Sis.desenhar(true); }));
    el.querySelectorAll('[data-voltar]').forEach((b) => b.addEventListener('click', () => marcar('voltar', b.dataset.voltar, 'O portal volta a ler as próximas mensagens.')));
    ligarTarefas(el);
  }
  /** Antes da primeira leitura: Breno marca o que é pessoal. Nada foi para a IA até aqui. */
  function telaSeparar(el, cs, m) {
    const n = cs.length - est.pessoais.size, l = cs.filter((c) => !est.busca || casa(`${nomeDe(c, m)} ${c.nome} ${c.fone} ${previa(c)}`, est.busca));
    el.innerHTML = `<div class="pagehead"><div><h1>Começar a leitura</h1><p>Se alguma conversa for pessoal, marque. As marcadas são apagadas do portal e não são lidas pela IA. No seu WhatsApp nada muda.</p></div></div>
      ${!cs.length ? '<div class="card"><div class="empty"><b>Esperando o histórico</b>As conversas aparecem aqui conforme o WhatsApp envia.</div></div>' : `<input class="inp cv-busca" type="search" placeholder="Buscar pelo nome ou número" value="${esc(est.busca)}">
      <section class="card cv-g"><header><h2>Conversas recebidas</h2><span class="chip neutro">${cs.length}</span></header>${l.map((c) => `<label class="cv-t"><input type="checkbox" data-pessoal="${esc(c.fone)}" ${est.pessoais.has(c.fone) ? 'checked' : ''}><span><b>${esc(nomeDe(c, m))}</b><small>${esc(previa(c))}</small></span><span class="chip ${est.pessoais.has(c.fone) ? 'atencao' : 'neutro'}">${est.pessoais.has(c.fone) ? 'Pessoal' : m.get(chave(c.fone)) ? 'Cliente' : 'Há ' + ha(c.ultimaEm)}</span></label>`).join('')}</section>
      <div class="cv-fim"><span>Espere o número parar de crescer antes de começar.</span><button class="btn primary" data-liberar>Ler ${n === 1 ? '1 conversa' : `${n} conversas`}</button></div>`}`;
    const b = $('.cv-busca', el); if (b) b.addEventListener('input', () => { est.busca = b.value; telaSeparar(el, cs, m); const i = $('.cv-busca', el); i.focus(); i.setSelectionRange(i.value.length, i.value.length); });
    el.querySelectorAll('[data-pessoal]').forEach((i) => i.addEventListener('change', () => { est.pessoais[i.checked ? 'add' : 'delete'](i.dataset.pessoal); const y = scrollY; telaSeparar(el, cs, m); scrollTo(0, y); }));
    const lb = $('[data-liberar]', el); if (lb) lb.addEventListener('click', async () => {
      if (!(await ui.confirmar({ titulo: 'Começar a leitura?', msg: `A IA vai ler ${n} ${n === 1 ? 'conversa' : 'conversas'}. ${est.pessoais.size ? `${est.pessoais.size} ${est.pessoais.size === 1 ? 'pessoal será apagada' : 'pessoais serão apagadas'} do portal.` : 'Você não marcou nenhuma como pessoal.'}`, ok: 'Começar' }))) return;
      try { await funcao('zap', { acao: 'liberar', pessoais: [...est.pessoais] }); est.pessoais.clear(); est.busca = ''; await buscar(); } catch (e) { ui.toast(e.message, 'erro'); }
    });
  }
  const ligarTarefas = (el) => el.querySelectorAll('[data-tarefa]').forEach((i) => i.addEventListener('change', () => { i.disabled = true; marcar(i.checked ? 'feita' : 'reabrir', i.dataset.tarefa); }));

  function telaConversa(el, fone) {
    const c = est.d.conversas.find((x) => x.fone === fone), m = donos();
    if (!c) { el.innerHTML = '<div class="card"><div class="empty"><b>Conversa não encontrada</b><a class="btn" href="#/conversas">Voltar para Conversas</a></div></div>'; return; }
    if (est.fone !== fone) { est.fone = fone; est.msgs = null; est.erroMsgs = ''; buscarMsgs(fone); }
    const a = (c.emDia && c.analise) || {}, cli = m.get(chave(fone)), ts = est.d.tarefas.filter((t) => t.fone === fone);
    const texto = est.textos[fone] !== undefined ? est.textos[fone] : a.resposta || '';
    let dia = '';
    const msgs = est.erroMsgs ? `<p class="muted">${esc(est.erroMsgs)}</p>` : !est.msgs ? '<p class="muted">Carregando…</p>' : est.msgs.map((x) => {
      const d = new Date(x.em), dd = d.toLocaleDateString('pt-BR'), sep = dd !== dia ? `<p class="cv-dia">${dd}</p>` : ''; dia = dd;
      return `${sep}<div class="cv-m ${x.minha ? 'eu' : ''}">${TIPOS[x.tipo] ? `<em>${TIPOS[x.tipo]}</em> ` : ''}${esc(x.texto).replace(/\n/g, '<br>') || (TIPOS[x.tipo] ? '' : '<em>Mensagem sem texto</em>')}<small>${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</small></div>`;
    }).join('');
    el.innerHTML = `<div class="pagehead"><div><h1>${esc(nomeDe(c, m))}</h1><p>${esc(foneBR(fone))}${c.anuncio ? ` · Veio do anúncio: ${esc(c.anuncio.titulo)}` : ''}</p></div><a class="btn" href="#/conversas">Voltar para Conversas</a></div>
      <div class="cv-2"><section class="card cv-g"><header><h2>Conversa</h2></header><div class="cv-msgs">${msgs}</div></section>
      <div><section class="card cv-g"><header><h2>Resposta</h2></header><div class="cv-p">
        ${a.ouvir ? `<div class="cv-av">${icone('info')}<span>Há áudio, foto ou arquivo que a IA não abre. Veja no WhatsApp antes de responder.</span></div>` : ''}
        <textarea class="inp" rows="7" aria-label="Texto da resposta" placeholder="${espera(c) ? 'Escreva aqui ou responda direto no WhatsApp' : 'Ninguém esperando resposta nesta conversa'}">${esc(texto)}</textarea>
        <button class="btn primary grande" data-copiar>${icone('copiar')}Copiar resposta</button>
        <a class="btn grande" target="_blank" rel="noopener" data-abrir>Abrir no WhatsApp com este texto</a>
        <p class="muted small">Você envia pelo próprio WhatsApp. O portal não envia nada sozinho.</p>
        ${espera(c) ? '<button class="btn sm ghost" data-dispensar>Não precisa responder</button>' : ''}</div></section>
      ${a.dados && (a.dados.length || a.falta) ? `<section class="card cv-g"><header><h2>O que já dá para saber</h2></header><dl class="cv-kv">${a.dados.map((d) => `<dt>${esc(d.rotulo)}</dt><dd>${esc(d.valor)}</dd>`).join('')}${a.falta ? `<dt>Falta saber</dt><dd>${esc(a.falta)}</dd>` : ''}</dl></section>` : ''}
      ${ts.length ? `<section class="card cv-g"><header><h2>O que você ficou de fazer</h2></header>${ts.map((t) => tarefa(t, m, false)).join('')}</section>` : ''}
      <div class="actions">${cli ? `<a class="btn" href="#/clientes/ficha/${esc(cli.id)}">Abrir ficha do cliente</a>` : '<button class="btn" data-cadastrar>Cadastrar cliente</button>'}<button class="btn ghost" data-ignorar>Não ler esta conversa</button></div></div></div>`;
    const tx = $('textarea', el), ab = $('[data-abrir]', el), pinta = () => { ab.href = `https://wa.me/${fone}${tx.value.trim() ? '?text=' + encodeURIComponent(tx.value.trim()) : ''}`; };
    pinta(); tx.addEventListener('input', () => { est.textos[fone] = tx.value; pinta(); });
    $('[data-copiar]', el).addEventListener('click', async () => { if (!tx.value.trim()) { ui.toast('Não há texto para copiar.'); return; } try { await navigator.clipboard.writeText(tx.value.trim()); } catch { tx.select(); document.execCommand('copy'); } ui.toast('Resposta copiada.'); });
    const cx = $('.cv-msgs', el); cx.scrollTop = cx.scrollHeight;
    const ds = $('[data-dispensar]', el); if (ds) ds.addEventListener('click', () => marcar('dispensar', fone, 'Saiu da fila. Volta se a pessoa escrever de novo.'));
    const cd = $('[data-cadastrar]', el); if (cd) cd.addEventListener('click', () => Sis.editarCliente(null, (id) => { if (!clientes.get(id).fiscal || !clientes.get(id).fiscal.fone) clientes.salvarDados(id, Object.assign(clientes.dados(id), { fone: fone.replace(/^55/, '') })); Sis.desenhar(true); }));
    $('[data-ignorar]', el).addEventListener('click', async () => {
      if (!(await ui.confirmar({ titulo: 'Não ler esta conversa?', msg: 'O portal apaga as mensagens dela que estão guardadas aqui e não guarda as próximas. No seu WhatsApp nada muda. Use para família e assuntos pessoais.', ok: 'Não ler' }))) return;
      est.fone = ''; await marcar('ignorar', fone, 'O portal não lê mais esta conversa.'); location.hash = '#/conversas';
    });
    ligarTarefas(el);
  }

  function render(el, partes) {
    if (!est.d) {
      el.innerHTML = `<div class="pagehead"><div><h1>Conversas</h1><p>WhatsApp da empresa</p></div></div><div class="card"><div class="empty">${est.erro ? `<b>Não foi possível abrir as conversas</b>${esc(est.erro)}<p style="margin-top:14px"><button class="btn" data-de-novo>Tentar de novo</button></p>` : 'Carregando…'}</div></div>`;
      const b = $('[data-de-novo]', el); if (b) b.addEventListener('click', () => { est.erro = ''; Sis.desenhar(true); });
      if (!est.erro) buscar();
      return;
    }
    if (Date.now() - est.em > 55000) buscar();
    if (partes[0]) telaConversa(el, partes[0]); else { est.fone = ''; telaLista(el); }
  }
  Sis.ICONES.conversas = '<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-5A8 8 0 1 1 21 12z"/>';
  Sis.modulo({ id: 'conversas', nome: 'Conversas', desc: 'WhatsApp da empresa', icone: 'conversas', sistema: true, render });
})();
