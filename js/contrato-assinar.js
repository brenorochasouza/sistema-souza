'use strict';
/* =========================================================
   Assinar o contrato pelo portal: você assina, manda o link ao
   contratante e, se o contrato tiver, às testemunhas. As regras e os
   dados pessoais ficam no servidor (função "assinar", banco do Diário);
   aqui só o contrato é travado enquanto a coleta está aberta:
     coleta: { envio, em }  assinaturas abertas (edição travada)
     envioPortal            o pedido que terminou assinado
   Um teste percorre o mesmo caminho sem travar nem marcar o contrato.
   ========================================================= */
(function () {
  const { $, $$, esc, dataBR, isoData, p2, kvLocal, zap } = Sis.util;
  const { ui, icone } = Sis;
  const A = Sis.acoes, C = Sis.contratos, B = window.RDOB;
  Object.assign(Sis.ICONES, { assinar: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>' });

  const pronto = () => !!(B && B.pronto() && B.conectado() && B.perfil() === 'master');
  const chamar = (acao, dados = {}) => B.funcao('assinar', Object.assign({ acao }, dados));
  const quando = (iso) => { const d = new Date(iso); return `${dataBR(isoData(d))} às ${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const PAPEL = { contratada: 'Contratada', contratante: 'Contratante', testemunha: 'Testemunha' };
  const E = { porCt: new Map(), em: new Map(), rodando: new Set(), geral: 0 };

  function papelDe(e, p) {
    if (p.papel !== 'testemunha') return PAPEL[p.papel];
    const ts = e.pessoas.filter((x) => x.papel === 'testemunha');
    return ts.length > 1 ? `${ts.indexOf(p) + 1}ª testemunha` : 'Testemunha';
  }
  function linhaPessoa(e, p, i) {
    const cls = p.assinado_em ? 'ok' : p.vez ? 'vez' : '', papel = papelDe(e, p);
    const det = [p.nome && papel, p.cargo, p.assinado_em ? `assinou em ${quando(p.assinado_em)}` : p.visto_em ? `abriu o contrato em ${quando(p.visto_em)}` : p.email].filter(Boolean).join(' · ');
    const acoes = p.assinado_em ? '<span class="chip ok">Assinou</span>'
      : p.vez ? `<button class="btn sm" data-a="ca-copiar" data-e="${esc(e.id)}" data-p="${esc(p.id)}">${icone('copiar')}Copiar link</button><button class="btn sm primary" data-a="ca-zap" data-e="${esc(e.id)}" data-p="${esc(p.id)}">${icone('enviar')}WhatsApp</button>`
        : e.situacao === 'aberto' ? '<span class="chip">Espera a vez</span>' : '';
    return `<div class="ca-q"><span class="ca-n ${cls}">${p.assinado_em ? icone('check') : i + 1}</span><div><b>${esc(p.nome || papel)}</b><small>${esc(det)}</small></div><div class="ca-ac">${acoes}</div></div>`;
  }
  function cartao(e) {
    const n = e.pessoas.filter((p) => p.assinado_em).length, t = e.pessoas.length;
    const sub = e.situacao === 'concluido' ? `As ${t} pessoas assinaram.${e.teste ? '' : e.drive ? ' O PDF está no seu Drive.' : ' A cópia no Drive ainda não foi feita: o sistema tenta de novo quando você abrir o contrato.'}`
      : e.situacao === 'assinado' ? 'Todos assinaram. Montando o PDF final: abra o contrato de novo em instantes.'
        : e.situacao === 'cancelado' ? 'Envio cancelado.' : `${n} de ${t} assinaram.${e.teste ? '' : ' O contrato fica travado até terminar; para mudar o texto, cancele e envie de novo.'}`;
    const id = `data-e="${esc(e.id)}"`;
    return `<section class="card ca-card"><div class="hd"><div><h3>${e.teste ? 'Teste de assinatura' : 'Assinaturas'}</h3><p>${sub}</p></div><div class="actions">
        ${e.situacao === 'concluido' ? `<button class="btn sm" data-a="ca-pdf" ${id}>${icone('baixar')}Baixar assinado</button>` : ''}
        ${e.situacao === 'aberto' && !e.teste ? `<button class="btn sm ghost" data-a="ca-cancelar" ${id}>Cancelar envio</button>` : ''}
        ${e.teste || e.situacao === 'cancelado' ? `<button class="btn sm ghost" data-a="ca-apagar" ${id}>${icone('lixo')}${e.teste ? 'Apagar teste' : 'Apagar dados'}</button>` : ''}</div></div>
      <div class="bd">${e.pessoas.map((p, i) => linhaPessoa(e, p, i)).join('')}</div></section>`;
  }
  function html(ct) {
    const l = E.porCt.get(ct.id);
    if (!l) return ct.coleta ? `<div class="card ct-aviso"><div class="bd">${icone('cadeado')}<span>As assinaturas deste contrato estão abertas desde ${esc(quando(ct.coleta.em))}. ${pronto() ? 'Buscando quem já assinou…' : 'Conecte à internet para ver quem já assinou.'}</span></div></div>` : '';
    return l.map(cartao).join('');
  }
  function repintar(id) {
    const a = C.aberto(), q = $('[data-q=coleta]');
    if (q && a && a.ct.id === id) q.innerHTML = html(a.ct);
  }

  /** Leva para o contrato o que aconteceu no servidor. Devolve true se algum contrato mudou. */
  async function aplicar(envios) {
    let mudou = false; const ultimo = new Map(); // o pedido mais recente de cada contrato (a lista vem do mais novo para o mais antigo)
    envios.forEach((e) => { if (!e.teste && !ultimo.has(e.contrato)) ultimo.set(e.contrato, e.id); });
    for (const e of envios.slice().reverse()) {
      if (e.teste) continue;
      const ct = C.contrato(e.contrato); if (!ct) continue;
      const meu = ct.coleta && ct.coleta.envio === e.id, link = (e.drive && e.drive.url) || '';
      let m = null;
      // a trava pode não ter sido gravada (janela fechada na hora): vale o pedido mais recente. Reaberto de propósito já tem envioPortal
      const solto = !ct.coleta && ct.situacao !== 'assinado' && ct.envioPortal !== e.id && ultimo.get(ct.id) === e.id;
      if (e.situacao === 'concluido' && (meu || solto)) m = { situacao: 'assinado', assinadoEm: isoData(new Date(e.assinado_em)), coleta: null, envioPortal: e.id, linkAssinado: link };
      else if (e.situacao === 'concluido' && ct.envioPortal === e.id && link && !ct.linkAssinado) m = { linkAssinado: link };
      else if (e.situacao === 'cancelado' && meu) m = { coleta: null };
      else if ((e.situacao === 'aberto' || e.situacao === 'assinado') && !meu && ct.situacao !== 'assinado') m = { coleta: { envio: e.id, em: e.criado_em } }; // enviado em outro aparelho
      if (!m) continue;
      await C.mudarContrato(ct.id, m); mudou = true;
      if (m.linkAssinado) C.linkNaArea(ct.sid, link);
      if (m.situacao) ui.toast(`Contrato ${ct.codigo || ''} assinado por todos.`);
    }
    return mudou;
  }
  /** Contrato aberto na tela: busca os pedidos dele (no máximo a cada 20 s). */
  async function atualizar(id, forcar = false) {
    if (!pronto() || !navigator.onLine || E.rodando.has(id)) return;
    if (!forcar && Date.now() - (E.em.get(id) || 0) < 20000) return;
    E.rodando.add(id); E.em.set(id, Date.now());
    try {
      const j = await chamar('lista', { contrato: id });
      E.porCt.set(id, j.envios);
      if (await aplicar(j.envios)) Sis.desenhar(true); else repintar(id);
    } catch (e) { const ct = C.contrato(id); if (forcar || (ct && ct.coleta)) ui.toast(e.message, 'erro'); }
    finally { E.rodando.delete(id); }
  }
  /** Lista de contratos: confere os que esperam assinatura (no máximo a cada 3 min). */
  async function conferir() {
    if (!pronto() || !navigator.onLine || Date.now() - E.geral < 180000) return;
    if (!C.contratos().some((c) => c.situacao !== 'assinado' || (c.envioPortal && !c.linkAssinado))) return;
    E.geral = Date.now();
    try { if (await aplicar((await chamar('lista')).envios)) Sis.desenhar(true); } catch { /* tenta na próxima */ }
  }

  /* ---------- envio de e-mail: instalado uma vez na conta Google de Breno ---------- */
  const programa = (senha) => `// Portal Souza Engenharia: envia os códigos de assinatura pela sua conta Google.
const SENHA = '${senha}';
function doPost(e) {
  const r = (o) => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.senha !== SENHA) return r({ ok: false, erro: 'senha' });
    MailApp.sendEmail({ to: d.para === 'eu' ? Session.getEffectiveUser().getEmail() : d.para, subject: d.assunto, body: d.texto, htmlBody: d.html, name: 'Souza Engenharia' });
    return r({ ok: true });
  } catch (x) { return r({ ok: false, erro: String(x) }); }
}
// Rode esta função uma vez para o Google pedir a sua permissão.
function autorizar() { MailApp.sendEmail(Session.getEffectiveUser().getEmail(), 'Portal: permissão concedida', 'O portal já pode enviar os códigos de assinatura.'); }
`;
  function instalarCorreio(senha, depois) {
    ui.abrirModal({
      titulo: 'Ligar o envio de códigos', sub: 'Uma vez só. Os e-mails saem da sua conta Google.', largo: true,
      corpo: `<ol class="ca-passos">
          <li><button class="btn sm" data-q="cop">${icone('copiar')}Copiar o programa</button> e abra <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">um projeto novo no Google</a>, com a sua conta.</li>
          <li>Apague o que estiver lá, cole o programa e salve.</li>
          <li>No alto, escolha a função <b>autorizar</b> e toque em <b>Executar</b>. Aceite as permissões. O Google avisa que o app não foi verificado: é o seu, toque em Avançado e continue. Chega um e-mail para você.</li>
          <li>Toque em <b>Implantar</b>, <b>Nova implantação</b>, tipo <b>App da Web</b>. Executar como: <b>Eu</b>. Quem pode acessar: <b>Qualquer pessoa</b>.</li>
          <li>Copie o endereço do app da Web e cole aqui:</li></ol>
        <label class="f"><span>Endereço do app da Web</span><input class="inp" name="url" placeholder="https://script.google.com/macros/s/…/exec" autocapitalize="off" spellcheck="false"></label>
        <p class="small muted">O programa leva uma senha própria, criada pelo sistema. Não é a senha do seu Google.</p>`,
      aoAbrir: (el) => $('[data-q=cop]', el).addEventListener('click', () => copiar(programa(senha), 'Programa copiado.')),
      botoes: [{ rot: 'Cancelar' }, { rot: 'Testar e ligar', classe: 'primary', acao: ocupado('Enviando o teste…', async (m) => {
        await chamar('ajustes', { url: $('[name=url]', m.el).value.trim() });
        m.fechar(); ui.toast('Envio ligado. Um e-mail de teste foi para você.'); if (depois) depois();
      }) }],
    });
  }
  async function copiar(t, msg) { try { await navigator.clipboard.writeText(t); ui.toast(msg); } catch { ui.toast('O navegador não deixou copiar.', 'erro'); } }
  /** Botão do modal que chama o servidor: trava enquanto espera e mostra a recusa. */
  function ocupado(rot, fn) {
    return async (m) => {
      const bs = $$('.mf .btn', m.el), b = bs[bs.length - 1], antes = b.innerHTML; if (b.disabled) return;
      bs.forEach((x) => { x.disabled = true; }); b.textContent = rot;
      try { await fn(m); } catch (e) { ui.toast(e.message, 'erro'); } finally { bs.forEach((x) => { x.disabled = false; }); b.innerHTML = antes; }
    };
  }

  /* ---------- quem assina ---------- */
  async function gerarPdf(a, teste, nT) {
    await Sis.pdfLibs();
    const url = B.config().assinatura || '', larg = (kvLocal.get('assin.lugar', {}) || {}).ass || 60;
    const k = a.ct.contratante || {}, doc = String(k.doc || '').replace(/\D/g, ''), emp = Sis.empresa.dados();
    return ContratoPDF.gerar(a.html, {
      codigo: a.ct.codigo || 'Contrato', rodape: window.ObraPainel.RODAPE, logo: C.LOGO(), altoAss: larg * 72 / 25.4 * (await ContratoPosicionar.proporcao(url)), teste,
      contratante: { nome: String(k.nome || '').trim().toUpperCase(), doc: doc ? `${doc.length === 11 ? 'CPF' : 'CNPJ'}: ${Sis.cadastro.docFmt(doc)}` : '', pj: doc.length !== 11 },
      contratada: { nome: emp.nome.toUpperCase(), razao: emp.razao, cnpj: emp.cnpj }, testemunhas: nT,
    });
  }
  const eu = () => { const r = (B.config() || {}).responsavel || {}, e = Sis.empresa.dados(); return { nome: String(r.nome || e.responsavel || '').replace(/^Eng\.\s*/, ''), cargo: r.cargo || e.cargo || '' }; };
  A['ct-assinar'] = async (b) => {
    const a0 = C.aberto(); if (!a0) return;
    if (!pronto()) { ui.toast('Entre no Diário de obra e confira a internet para assinar.', 'erro'); return; }
    await C.salvarAgora();
    if (/class="ct-var-x"/.test(a0.html)) { ui.toast('O texto tem um campo entre chaves que não existe. Corrija antes de assinar.', 'erro'); return; }
    b.disabled = true;
    let aj; try { aj = await chamar('ajustes'); } catch (e) { ui.toast(e.message, 'erro'); return; } finally { b.disabled = false; }
    if (!aj.pronto) { instalarCorreio(aj.senha, () => quemAssina()); return; }
    quemAssina();
  };
  function quemAssina() {
    const a = C.aberto(); if (!a) return;
    const k = a.ct.contratante || {}, n = C.nTest(a.ct), m0 = eu();
    const f = (nome, rot, v = '', ex = '') => `<label class="f"><span>${rot}</span><input class="inp" name="${nome}" value="${esc(v)}" autocomplete="off" ${ex}></label>`;
    const mail = 'type="email" inputmode="email" autocapitalize="off" spellcheck="false"', tel = 'type="tel" inputmode="tel" placeholder="(71) 90000-0000"';
    const pes = (pre, tit, num, ex = {}) => `<div class="ca-p" data-p="${pre}"><h4><span class="ca-n">${num}</span>${tit}</h4><div class="grid2">${f(pre + '.nome', 'Nome (opcional)', ex.nome)}${f(pre + '.email', 'E-mail, para o código', ex.email, mail)}${f(pre + '.fone', 'WhatsApp, para o link (opcional)', ex.fone, tel)}</div></div>`;
    const lacuna = /_{8,}/.test(a.html);
    ui.abrirModal({
      titulo: 'Quem assina', sub: esc(`${a.ct.codigo || 'Contrato'} · cada um só recebe a vez depois do anterior`), largo: true,
      corpo: `${lacuna ? `<div class="lg-faixa solto">${icone('info')}<span>O contrato tem um espaço em branco (documento ou endereço). Confira antes de assinar.</span></div>` : ''}
        <div class="ca-p"><h4><span class="ca-n vez">1</span>Você, pela contratada</h4><p class="small muted" style="margin:0 0 8px">${esc([m0.nome, m0.cargo].filter(Boolean).join(', '))}. Você assina no próximo passo, depois de pôr cada assinatura no lugar.</p>
          <div class="grid2">${f('cpf', 'Seu CPF', kvLocal.get('assin.cpf', ''), 'inputmode="numeric" placeholder="000.000.000-00"')}</div></div>
        ${pes('k', 'Contratante', 2, { nome: (k.rep || {}).nome || '', email: k.email || '', fone: k.fone || '' })}
        ${Array.from({ length: n }, (_, i) => pes('t' + i, n > 1 ? `${i + 1}ª testemunha` : 'Testemunha', 3 + i)).join('')}
        <p class="small muted">Nome completo, CPF, nascimento e cargo cada um preenche na hora de assinar. ${n ? '' : 'Este contrato não tem testemunhas; para incluir, use o campo Quantas testemunhas.'}</p>
        <label class="chk" style="align-items:flex-start;margin-top:12px"><input type="checkbox" name="teste"><span><b>É um teste</b><br><small class="muted">O PDF sai com a marca "sem valor", o contrato não é travado nem marcado como assinado, e depois você apaga tudo.</small></span></label>`,
      botoes: [{ rot: 'Cancelar' }, { rot: 'Continuar', classe: 'primary', acao: ocupado('Montando o PDF…', async (m) => {
        const v = (x) => $(`[name="${x}"]`, m.el).value.trim(), teste = $('[name=teste]', m.el).checked, cpf = v('cpf').replace(/\D/g, '');
        $$('.inp.erro', m.el).forEach((x) => x.classList.remove('erro'));
        const mal = (x, msg) => { const i = $(`[name="${x}"]`, m.el); i.classList.add('erro'); i.focus(); throw new Error(msg); };
        if (cpf.length !== 11 || !Sis.cadastro.docValido(cpf)) mal('cpf', 'Confira o seu CPF.');
        const outros = ['k', ...Array.from({ length: n }, (_, i) => 't' + i)], vistos = new Set();
        outros.forEach((p) => {
          const e = v(p + '.email').toLowerCase();
          if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(e)) mal(p + '.email', 'Falta um e-mail válido: é por ele que a pessoa recebe o código.');
          if (vistos.has(e)) mal(p + '.email', 'Cada pessoa precisa de um e-mail próprio: o código é o que prova quem assinou.');
          vistos.add(e);
        });
        const r = await gerarPdf(a, teste, n);
        const pessoas = [Object.assign({ papel: 'contratada' }, m0), ...outros.map((p, i) => ({ papel: i ? 'testemunha' : 'contratante', nome: v(p + '.nome'), email: v(p + '.email'), fone: v(p + '.fone') }))];
        const titulo = [a.ct.codigo, 'Contrato', String(k.nome || '').trim()].filter(Boolean).join(' - ');
        kvLocal.set('assin.cpf', v('cpf'));
        const urls = { assinatura: B.config().assinatura || '', rubrica: B.config().rubrica || '' };
        await ContratoPosicionar.abrir(Object.assign({ bytes: r.bytes, lugares: r.lugares, botao: 'Assinar e gerar o link',
          pessoas: pessoas.map((p, i) => ({ papel: p.papel, nome: p.nome, rotulo: i < 2 ? PAPEL[p.papel] : n > 1 ? `${i - 1}ª testemunha` : 'Testemunha' })),
          aoConfirmar: ocupado('Assinando…', async (m2) => { const x = m2.lugar; await enviar(a, { titulo, teste, cpf, pessoas: pessoas.map((p, i) => Object.assign({ lugar: x.lugares[i] }, p)) }, await ContratoPDF.marcar(r.bytes, x.meu, urls)); m2.fechar(); m2.limpar(); m.fechar(); }) }, urls));
      }) }],
    });
  }
  /** Manda ao servidor: a sua assinatura vale daqui em diante e o contrato fica travado. */
  async function enviar(a, dados, pdf) {
    const j = await chamar('criar', Object.assign({ contrato: a.ct.id, pdf: await B.blobBase64(new Blob([pdf])) }, dados));
    E.porCt.set(a.ct.id, [j.envio, ...(E.porCt.get(a.ct.id) || [])]);
    if (!dados.teste) await C.mudarContrato(a.ct.id, { coleta: { envio: j.envio.id, em: j.envio.criado_em } });
    ui.toast('Você assinou. Agora mande o link ao contratante.'); Sis.desenhar(true); window.scrollTo(0, 0);
  }

  /* ---------- acompanhamento ---------- */
  const envio = (b) => { const a = C.aberto(); return a && (E.porCt.get(a.ct.id) || []).find((e) => e.id === b.dataset.e); };
  const pessoa = (b) => { const e = envio(b); return e && e.pessoas.find((p) => p.id === b.dataset.p); };
  A['ca-copiar'] = (b) => { const p = pessoa(b); if (p) copiar(p.link, 'Link copiado. Ele é só desta pessoa.'); };
  A['ca-zap'] = (b) => {
    const e = envio(b), p = pessoa(b); if (!p) return;
    window.open(zap(p.fone, `Olá${p.nome ? ', ' + p.nome.split(' ')[0] : ''}! Segue o link para ler e assinar o contrato "${e.titulo}"${p.papel === 'testemunha' ? ' como testemunha' : ''}. O link é pessoal, e o código de confirmação chega no seu e-mail: ${p.link}`), '_blank', 'noopener');
  };
  A['ca-pdf'] = async (b) => {
    const w = window.open('', '_blank');
    try { const j = await chamar('pdf', { envio: b.dataset.e }); if (w) w.location.href = j.url; else location.href = j.url; } catch (e) { if (w) w.close(); ui.toast(e.message, 'erro'); }
  };
  A['ca-cancelar'] = async (b) => {
    const e = envio(b); if (!e) return;
    if (!(await ui.confirmar({ titulo: 'Cancelar o envio?', msg: 'Os links param de funcionar e as assinaturas já feitas neste envio não valem mais. O contrato volta a poder ser editado.', ok: 'Cancelar o envio', perigo: true }))) return;
    try { await chamar('cancelar', { envio: e.id }); } catch (x) { ui.toast(x.message, 'erro'); }
    atualizar(e.contrato, true);
  };
  A['ca-apagar'] = async (b) => {
    const e = envio(b); if (!e) return;
    if (!(await ui.confirmar({ titulo: e.teste ? 'Apagar o teste?' : 'Apagar os dados deste envio?', msg: 'O PDF, os nomes, os CPFs e as datas de nascimento deste envio são apagados de vez. Não dá para desfazer.', ok: 'Apagar', perigo: true }))) return;
    try {
      await chamar('apagar', { envio: e.id });
      E.porCt.set(e.contrato, (E.porCt.get(e.contrato) || []).filter((x) => x.id !== e.id)); ui.toast('Apagado.'); repintar(e.contrato);
    } catch (x) { ui.toast(x.message, 'erro'); }
  };

  Sis.contratoAssinar = { html, atualizar, conferir };
  setTimeout(conferir, 15000);
})();
