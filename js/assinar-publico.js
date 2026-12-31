'use strict';
/* =========================================================
   Assinar contrato (página pública, sem login). Cada pessoa entra
   pelo link dela (#identificação.selo), lê o contrato, informa os
   dados, recebe um código no e-mail e assina. Tudo é conferido no
   servidor, pela função "assinar"; nada fica guardado neste aparelho.
   ========================================================= */
(function () {
  const cfg = window.SOUZA_CONFIG || {};
  const FUNCAO = String(cfg.rdoUrl || '').replace(/\/+$/, '') + '/functions/v1/assinar', CHAVE = cfg.rdoChave || '';
  const LOGO = '../img/logo.png?v=1.4.76', FONE = '(71) 99723-7168';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ic = (p) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  const IC = {
    ok: '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.8 2.8L16.5 9"/>', x: '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>', rel: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    arquivo: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/>', caneta: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  };
  const CARGOS = {
    contratante: ['Síndico(a)', 'Administrador(a)', 'Gestor(a)', 'Gerente', 'Representante legal pela contratante'],
    testemunha: ['Morador(a)', 'Subsíndico(a)', 'Conselheiro(a) fiscal', 'Síndico(a)', 'Administrador(a)', 'Funcionário(a) do condomínio'],
  };
  const PAPEL = { contratada: 'Contratada', contratante: 'Contratante', testemunha: 'Testemunha' };
  const S = { t: location.hash.slice(1), d: null, enviado: false };
  const quando = (iso) => { const d = new Date(iso); return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`; };

  async function chamar(acao, dados) {
    let r;
    try { r = await fetch(FUNCAO, { method: 'POST', headers: { apikey: CHAVE, Authorization: 'Bearer ' + CHAVE, 'Content-Type': 'application/json' }, body: JSON.stringify(Object.assign({ acao, t: S.t }, dados)) }); }
    catch { throw new Error('Sem resposta. Confira a internet e tente de novo.'); }
    const j = await r.json().catch(() => null);
    if (!j || !j.ok) throw Object.assign(new Error((j && j.erro) || `Algo falhou. Tente de novo ou fale com a Souza Engenharia pelo ${FONE}.`), { motivo: j && j.motivo });
    return j;
  }
  const faixa = (cls, icone, t, s) => `<div class="vf-st ${cls}">${ic(icone)}<div><b>${t}</b><span>${s}</span></div></div>`;
  function tela(corpo) {
    const d = S.d;
    $('#app').innerHTML = `<div class="pt vf"><header class="pt-topo"><img class="pt-logo" src="${LOGO}" alt="Souza Engenharia"></header>
      <div class="pagehead"><div><h1>Assinar contrato</h1><p>${d ? `${esc(d.titulo)}<br>` : ''}Enviado por Souza Engenharia</p></div></div>${d && d.teste ? faixa('vf-aviso', IC.arquivo, 'Isto é um teste', 'O documento não vale como contrato.') : ''}${corpo}</div>`;
  }
  const quem = () => `<section class="card"><div class="hd"><div><h3>Quem assina</h3></div></div><div class="bd">${S.d.pessoas.map((p) => `<div class="ca-q"><span class="ca-n ${p.assinou ? 'ok' : ''}">${ic(p.assinou ? '<path d="M20 6 9 17l-5-5"/>' : IC.rel)}</span><div><b>${esc(p.nome || PAPEL[p.papel])}</b><small>${p.nome ? PAPEL[p.papel] + ' · ' : ''}${p.assinou ? 'assinou' : 'ainda não assinou'}</small></div></div>`).join('')}</div></section>`;
  const botaoPdf = (rot) => `<section class="card"><div class="bd" style="padding-top:16px"><button class="btn grande" id="as-ler" type="button">${ic(IC.arquivo)}${rot}</button></div></section>`;
  function ligarPdf() {
    $('#as-ler').addEventListener('click', async () => {
      const w = window.open('', '_blank');
      try { const j = await chamar('pdf'); if (w) w.location.href = j.url; else location.href = j.url; } catch (e) { if (w) w.close(); aviso(e.message); }
    });
  }
  function aviso(m) { const q = $('#as-erro'); if (q) { q.innerHTML = m ? faixa('vf-nao', IC.x, 'Confira', esc(m)) : ''; if (m) q.scrollIntoView({ block: 'center' }); } else if (m) alert(m); }

  function desenhar() {
    const d = S.d;
    if (d.assinado_em) {
      const fim = d.situacao === 'concluido';
      tela(`${faixa('vf-ok', IC.ok, 'Você assinou', `Em ${esc(quando(d.assinado_em))}. ${fim ? 'Todos já assinaram.' : 'Quando todos assinarem, você recebe um e-mail com a sua cópia.'}`)}
        ${botaoPdf(fim ? 'Baixar o contrato assinado' : 'Ver o contrato')}<div id="as-erro"></div>${quem()}`);
      ligarPdf(); return;
    }
    if (!d.vez) { tela(`${faixa('vf-aviso', IC.rel, 'Ainda não é a sua vez', 'Outra pessoa precisa assinar antes. Guarde este link e volte depois.')}${botaoPdf('Ler o contrato')}<div id="as-erro"></div>${quem()}`); ligarPdf(); return; }
    const f = (id, rot, ex = '') => `<label class="f"><span>${rot}</span><input class="inp" id="${id}" ${ex}></label>`;
    tela(`${botaoPdf(`Ler o contrato inteiro (${d.paginas} ${d.paginas === 1 ? 'página' : 'páginas'})`)}
      <form id="as-form" class="as-form" onsubmit="return false">
      <section class="card"><div class="hd"><div><h3>Seus dados</h3><p>Você assina como ${PAPEL[d.papel].toLowerCase()}.</p></div></div><div class="bd">
        ${f('as-nome', 'Nome completo', `value="${esc(d.nome)}" autocomplete="name"`)}
        ${f('as-cpf', 'CPF', 'inputmode="numeric" placeholder="000.000.000-00" maxlength="14" autocomplete="off"')}
        ${f('as-nasc', 'Data de nascimento', 'inputmode="numeric" placeholder="dd/mm/aaaa" maxlength="10" autocomplete="bday"')}
        ${d.pedeCargo ? `<label class="f"><span>Cargo</span><select class="inp" id="as-cargo"><option value="">Escolha</option>${CARGOS[d.papel].map((c) => `<option>${esc(c)}</option>`).join('')}<option value="outro">Outro</option></select></label>
          <div id="as-outro-c" hidden>${f('as-outro', 'Qual?', 'maxlength="80"')}</div>` : ''}
        <p class="small muted">Nome, CPF${d.pedeCargo ? ' e cargo' : ''} aparecem no contrato${d.rubrica ? ', e as suas iniciais rubricam as páginas' : ''}. A data de nascimento não aparece. Guardamos também o e-mail, a hora, o endereço de internet e o aparelho, só para comprovar esta assinatura. Dúvidas sobre os seus dados: ${FONE}.</p></div></section>
      <section class="card"><div class="hd"><div><h3>Código de confirmação</h3><p id="as-cst">Informe o seu e-mail. O código chega nele e vale por 10 minutos.</p></div></div><div class="bd">
        ${f('as-mail', 'Seu e-mail', 'type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="160"')}
        <button class="btn grande" type="button" id="as-pedir">Receber o código</button>
        <div id="as-cod-c" hidden>${f('as-cod', 'Código de 6 números', 'inputmode="numeric" autocomplete="one-time-code" maxlength="7"')}</div></div></section>
      <label class="chk as-ac"><input type="checkbox" id="as-ok"><span>Li o contrato e concordo em assinar por meio eletrônico.</span></label>
      <div id="as-erro"></div>
      <button class="btn primary grande" type="submit" id="as-ir" disabled>${ic(IC.caneta)}Assinar</button></form>${quem()}`);
    ligarPdf();
    const num = (v) => v.replace(/\D/g, '');
    $('#as-cpf').addEventListener('input', (e) => { const n = num(e.target.value).slice(0, 11); e.target.value = n.replace(/^(\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3})(\d)/, '$1.$2').replace(/^(\d{3}\.\d{3}\.\d{3})(\d)/, '$1-$2'); });
    $('#as-nasc').addEventListener('input', (e) => { const n = num(e.target.value).slice(0, 8); e.target.value = [n.slice(0, 2), n.slice(2, 4), n.slice(4)].filter(Boolean).join('/'); });
    const cargo = $('#as-cargo');
    if (cargo) cargo.addEventListener('change', () => { $('#as-outro-c').hidden = cargo.value !== 'outro'; if (cargo.value === 'outro') $('#as-outro').focus(); });
    const libera = () => { $('#as-ir').disabled = !(S.enviado && $('#as-ok').checked); };
    $('#as-ok').addEventListener('change', libera);
    $('#as-pedir').addEventListener('click', async () => {
      const mail = $('#as-mail').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(mail)) { aviso('Confira o seu e-mail: é nele que o código chega.'); $('#as-mail').focus(); return; }
      const b = $('#as-pedir'); b.disabled = true; b.textContent = 'Enviando…'; aviso('');
      let ok = false;
      try { const j = await chamar('codigo', { email: mail }); ok = true; S.enviado = true; $('#as-cod-c').hidden = false; $('#as-cst').textContent = `Enviado para ${j.email}. Vale por 10 minutos. Se não achar, olhe o lixo eletrônico. Errou o e-mail? Corrija e peça outro código.`; $('#as-cod').value = ''; $('#as-cod').focus(); libera(); }
      catch (e) { if (e.motivo === 'espere') { S.enviado = true; $('#as-cod-c').hidden = false; libera(); } aviso(e.message); }
      b.textContent = S.enviado ? 'Enviar outro código' : 'Receber o código'; setTimeout(() => { b.disabled = false; }, ok ? 45000 : 1500);
    });
    $('#as-form').addEventListener('submit', async () => {
      const b = $('#as-ir'); if (b.disabled) return;
      const nasc = $('#as-nasc').value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/), cg = cargo ? (cargo.value === 'outro' ? $('#as-outro').value.trim() : cargo.value) : '';
      if (!/\S\s+\S/.test($('#as-nome').value.trim())) { aviso('Escreva o nome completo, com sobrenome.'); return; }
      if (num($('#as-cpf').value).length !== 11) { aviso('Confira o CPF.'); return; }
      if (!nasc) { aviso('Escreva a data de nascimento como dia, mês e ano: 01/01/1980.'); return; }
      if (cargo && !cg) { aviso('Escolha o seu cargo.'); return; }
      if (num($('#as-cod').value).length !== 6) { aviso('Digite os 6 números do código que chegou no seu e-mail.'); return; }
      aviso(''); b.disabled = true; const antes = b.innerHTML; b.textContent = 'Assinando…';
      try { S.d = await chamar('assinar', { nome: $('#as-nome').value.trim(), cpf: num($('#as-cpf').value), nascimento: `${nasc[3]}-${nasc[2]}-${nasc[1]}`, cargo: cg, codigo: num($('#as-cod').value), aceite: $('#as-ok').checked }); desenhar(); window.scrollTo(0, 0); }
      catch (e) { if (e.motivo === 'ja_assinou') { abrir(); return; } b.innerHTML = antes; b.disabled = false; aviso(e.message); }
    });
  }
  async function abrir() {
    if (!S.t) { tela(faixa('vf-nao', IC.x, 'Link incompleto', `Abra o link inteiro que você recebeu. Se continuar, fale com a Souza Engenharia pelo ${FONE}.`)); return; }
    try { S.d = await chamar('abrir'); desenhar(); }
    catch (e) { S.d = null; tela(faixa('vf-nao', IC.x, 'Não foi possível abrir', esc(e.message))); }
  }
  window.addEventListener('hashchange', () => { S.t = location.hash.slice(1); S.enviado = false; S.d = null; abrir(); });
  abrir();
})();
