/* Notas e boletos: boleto com Pix pelo Banco Inter e NFS-e pelo Emissor Nacional (Sefin Nacional).
   As duas integrações passam pela função "cobranca" do Supabase, que guarda o e-CNPJ A1 e as chaves do banco.
   Aqui ficam só os registros (tabela comercial, tipos "boleto" e "nfse") e a configuração ("config-cobranca").
   A parcela do contrato guarda o id do boleto e da nota; quando o Inter confirma o pagamento, a parcela
   fica recebida com a data e o valor pagos. */
(function () {
  const { $, $$, esc, r2, brl, uid, hojeISO, dataBR, isoData, somaDias, MESES_LONGOS } = Sis.util;
  const diasDeHoje = (n) => isoData(somaDias(new Date(), n));
  const { store, ui, icone, clientes } = Sis;
  const A = Sis.acoes;
  const T = 'comercial', CFG = 'cfg-cobranca';
  const IBGE_SALVADOR = '2927408';
  const CONSULTA = 'https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=';
  const CONSULTA_TESTE = 'https://www.producaorestrita.nfse.gov.br/ConsultaPublica/?tpc=1&chave='; // a nota de teste não existe no portal de verdade

  Object.assign(Sis.ICONES, {
    boleto: '<path d="M4 6v12M7 6v12M10 6v12M13 6v12M16 6v12M19 6v12"/><path d="M3 4h18v16H3z" opacity=".35"/>',
    pix: '<path d="M12 3l4 4-4 4-4-4z"/><path d="M12 13l4 4-4 4-4-4z"/><path d="M3 12l4-4 4 4-4 4z"/><path d="M13 12l4-4 4 4-4 4z"/>',
    atualizar: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
    imprimir: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
  });

  /* ---------------- configuração ---------------- */
  const PADRAO = {
    emissor: { cnpj: '', razao: '', im: '', email: '', fone: '', cMun: IBGE_SALVADOR, regApTribSN: '1', pTotTribSN: '', pIssSN: '', retem: false, serie: '70', proxDps: 1, ambiente: 'homologacao' },
    servicos: [
      { id: 's1', nome: 'Laudos e inspeções (engenharia)', cTribNac: '070101', cNBS: '', descricao: 'Serviços de engenharia: ', obra: false },
      { id: 's2', nome: 'Fiscalização de obra', cTribNac: '071901', cNBS: '', descricao: 'Acompanhamento e fiscalização da execução de obra de engenharia: ', obra: true },
      { id: 's3', nome: 'Obra de impermeabilização e reforma', cTribNac: '070201', cNBS: '', descricao: 'Execução de obra de construção civil: ', obra: true },
    ],
    ibscbs: { ativo: false, cIndOp: '', cst: '', cClassTrib: '' },
    boleto: { multa: 2, juros: 1, diasAgenda: 30, prazo: 7, mensagem: 'Souza Engenharia. Dúvidas: (71) 99723-7168', endereco: '', conta: '0001 / ' },
  };
  function cfg() {
    const r = store.get(T, CFG), d = (r && r.dados) || {};
    const e = Sis.empresa.dados(); // CNPJ, razão social, contato e endereço são do cadastro da empresa
    return {
      emissor: Object.assign({}, PADRAO.emissor, d.emissor || {}, { cnpj: dig(e.cnpj), razao: e.razao, email: e.email, fone: dig(e.telefone) }),
      servicos: Array.isArray(d.servicos) ? d.servicos : PADRAO.servicos.map((s) => Object.assign({}, s)),
      ibscbs: Object.assign({}, PADRAO.ibscbs, d.ibscbs || {}),
      boleto: Object.assign({}, PADRAO.boleto, d.boleto || {}, { endereco: e.endereco }),
    };
  }
  /* As alíquotas do Simples mudam com o faturamento: cada mês guarda as que foram confirmadas para ele, em emissor.aliqMes { 'AAAA-MM': { s, i } }.
     Antes desse registro existir, as que estavam no sistema eram as de 12/2026 (confirmado por Breno em 30/12/2026). */
  const aliqMeses = (e) => (e.aliqMes ? e.aliqMes : pct(e.pTotTribSN) ? { '2026-12': { s: pct(e.pTotTribSN), i: pct(e.pIssSN) } } : {});
  const comAliq = (e, mes, s, i) => Object.assign({}, aliqMeses(e), { [mes]: { s: pct(s), i: pct(i) } });
  const mesBR = (m) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
  function salvarCfg(muda) {
    const c = cfg();
    store.salvar(T, CFG, 'config-cobranca', Object.assign(c, muda));
  }
  const dig = (s) => String(s == null ? '' : s).replace(/\D/g, '');
  /** Valor digitado, com a mesma regra de Clientes: 1.500,50, 1500.50 e 1500,5 valem o que parecem; 15.000 é quinze mil. */
  function reais(v) {
    const t = String(v == null ? '' : v).replace(/R\$|\s/g, '');
    const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(t) ? t.replace(/\./g, '') : t);
    return Number.isFinite(n) ? n : 0;
  }
  const pct = (v) => Number(String(v == null ? '' : v).replace('%', '').replace(',', '.').trim()) || 0;
  const pctBR = (v) => pct(v).toFixed(2).replace('.', ',') + '%';
  /** Regras da Receita para ME e EPP: a alíquota do Simples é obrigatória; a do ISS só com retenção, de 1,80% a 5,00%. */
  function erroAliq(total, iss, retido) {
    const t = pct(total), i = pct(iss);
    if (!(t > 0 && t < 100)) return 'Informe a alíquota total do Simples (ex.: 8,05). Sem ela a Receita recusa a nota.';
    if (retido && !i) return 'Com o ISS retido, informe a alíquota do ISS (ex.: 3,23).';
    if (i && (i < 1.8 || i > 5)) return 'A alíquota do ISS vai de 1,80% a 5,00%.';
    if (i && i >= t) return 'A alíquota do ISS é uma parte da total do Simples: confira os dois números.';
    return '';
  }
  const emissorPronto = (c = cfg()) => dig(c.emissor.cnpj).length === 14 && /^\d{7}$/.test(dig(c.emissor.cMun));
  const producao = (c = cfg()) => c.emissor.ambiente === 'producao';

  /* ---------------- registros ---------------- */
  const boletos = () => store.dados(T, 'boleto').sort((a, b) => String(b.emitidoEm || '').localeCompare(String(a.emitidoEm || '')));
  const notas = () => store.dados(T, 'nfse').sort((a, b) => String(b.emitidaEm || '').localeCompare(String(a.emitidaEm || '')));
  const boleto = (id) => { const r = id && store.get(T, id); return r && r.tipo === 'boleto' ? Object.assign({ id: r.id }, r.dados) : null; };
  const nota = (id) => { const r = id && store.get(T, id); return r && r.tipo === 'nfse' ? Object.assign({ id: r.id }, r.dados) : null; };
  const salvarBoleto = (b) => { const { id, ...d } = b; store.salvar(T, id, 'boleto', d, d.clienteId || null); };
  const salvarNota = (n) => { const { id, ...d } = n; store.salvar(T, id, 'nfse', d, d.clienteId || null); };

  const PAGO = ['RECEBIDO', 'MARCADO_RECEBIDO'], FIM = ['CANCELADO', 'EXPIRADO', 'FALHA_EMISSAO'];
  const pagoB = (b) => PAGO.includes(b.situacao);
  const abertoB = (b) => !pagoB(b) && !FIM.includes(b.situacao);
  const vencidoB = (b) => abertoB(b) && b.vencimento && b.vencimento < hojeISO();
  function sitBoleto(b) {
    if (pagoB(b)) return { cls: 'ok', rot: 'Pago', txt: `Pago em ${dataBR(b.dataSituacao || b.pagoEm || '')}${b.origem ? ` (${b.origem === 'PIX' ? 'Pix' : 'boleto'})` : ''}` };
    if (b.situacao === 'CANCELADO') return { cls: 'neutro', rot: 'Cancelado', txt: 'Cancelado' };
    if (b.situacao === 'EXPIRADO') return { cls: 'neutro', rot: 'Expirado', txt: 'Expirou sem pagamento' };
    if (b.situacao === 'FALHA_EMISSAO') return { cls: 'estourado', rot: 'Falhou', txt: 'O banco não conseguiu emitir' };
    if (b.situacao === 'EM_PROCESSAMENTO') return { cls: 'atencao', rot: 'Processando', txt: 'O banco ainda está registrando' };
    if (vencidoB(b)) return { cls: 'estourado', rot: 'Vencido', txt: `Venceu em ${dataBR(b.vencimento)}` };
    return { cls: 'atencao', rot: 'A receber', txt: `Vence em ${dataBR(b.vencimento)}` };
  }
  const sitNota = (n) => (n.situacao === 'cancelada' ? { cls: 'neutro', rot: 'Cancelada' } : { cls: 'ok', rot: n.ambiente === 'producao' ? 'Emitida' : 'Teste' });

  /* ---------------- servidor (função do Supabase) ---------------- */
  let foraDoAr = false;
  async function chamar(acao, corpo = {}) {
    if (!navigator.onLine) throw Object.assign(new Error('Sem internet. Notas e boletos só saem com conexão.'), { antes: true });
    try {
      const j = await Sis.funcao('cobranca', Object.assign({ acao }, corpo));
      foraDoAr = false;
      return j;
    } catch (e) {
      if (e.status === 404 && /publicada/.test(e.message)) foraDoAr = true;
      const falta = e.dados && e.dados.falta && e.dados.falta.length ? ` Falta no Supabase: ${e.dados.falta.join(', ')}.` : '';
      throw Object.assign(new Error(e.message + falta), { status: e.status, dados: e.dados });
    }
  }

  /* ---------------- cliente: dados para nota e boleto ---------------- */
  /** Os dados fiscais do cliente (CNPJ, e-mail, endereço com CEP e código IBGE). */
  function fiscalDe(clienteId) {
    const c = clienteId ? clientes.get(clienteId) || {} : {};
    const f = c.fiscal || {};
    return { doc: f.doc || '', nome: f.nome || c.nome || '', email: f.email || '', fone: f.fone || '',
      end: Object.assign({ cep: '', logradouro: '', numero: '', complemento: '', bairro: '', cidade: '', uf: '', cMun: '' }, f.end || {}) };
  }
  /** Grava no cadastro do cliente (o mesmo que o contrato e os outros documentos usam), sem apagar o representante. */
  function guardarFiscal(clienteId, f) {
    if (!clienteId || !clientes.get(clienteId)) return;
    clientes.salvarDados(clienteId, { doc: f.doc, nome: f.nome, email: f.email, fone: f.fone, end: f.end });
  }
  const docFmt = (d) => { d = dig(d); return d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d.length === 11 ? d.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4') : d; };
  function docValido(d) {
    d = dig(d);
    const calc = (b, pesos) => { const s = pesos.reduce((t, p, i) => t + Number(b[i]) * p, 0) % 11; return s < 2 ? 0 : 11 - s; };
    if (d.length === 11) {
      if (/^(\d)\1+$/.test(d)) return false;
      const c1 = (d.slice(0, 9).split('').reduce((t, n, i) => t + Number(n) * (10 - i), 0) * 10) % 11 % 10;
      const c2 = (d.slice(0, 10).split('').reduce((t, n, i) => t + Number(n) * (11 - i), 0) * 10) % 11 % 10;
      return c1 === Number(d[9]) && c2 === Number(d[10]);
    }
    if (d.length === 14) {
      if (/^(\d)\1+$/.test(d)) return false;
      return calc(d, [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[12]) && calc(d, [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === Number(d[13]);
    }
    return false;
  }
  /** Endereço pelo CEP (ViaCEP), com o código IBGE do município. */
  async function buscarCep(cep) {
    const c = dig(cep);
    if (c.length !== 8) return null;
    try {
      const r = await fetch(`https://viacep.com.br/ws/${c}/json/`);
      const j = await r.json();
      return j && !j.erro ? { logradouro: j.logradouro || '', bairro: j.bairro || '', cidade: j.localidade || '', uf: j.uf || '', cMun: j.ibge || '' } : null;
    } catch { return null; }
  }
  /** Dados públicos do CNPJ (BrasilAPI, base da Receita): razão social e endereço com o código IBGE. */
  async function buscarCnpj(cnpj) {
    const c = dig(cnpj);
    if (c.length !== 14) return null;
    try {
      const r = await fetch(`https://brasilapi.com.br/api/cnpj/v1/${c}`);
      if (!r.ok) return null;
      const j = await r.json();
      const tipo = String(j.descricao_tipo_de_logradouro || '').trim(), lgr = String(j.logradouro || '').trim();
      return {
        nome: String(j.razao_social || '').trim(),
        email: String(j.email || '').trim().toLowerCase(),
        fone: dig(j.ddd_telefone_1 || ''),
        end: { cep: dig(j.cep), logradouro: tipo && !lgr.toUpperCase().startsWith(tipo.toUpperCase()) ? `${tipo} ${lgr}` : lgr, numero: String(j.numero || '').trim(), complemento: String(j.complemento || '').trim(),
          bairro: String(j.bairro || '').trim(), cidade: String(j.municipio || '').trim(), uf: String(j.uf || '').trim().toUpperCase(), cMun: String(j.codigo_municipio_ibge || '').trim() },
      };
    } catch { return null; }
  }
  /** Campos de pessoa (tomador ou pagador) para os modais. */
  function htmlPessoa(f, titulo) {
    const e = f.end;
    return `<fieldset class="cb-pes"><legend>${esc(titulo)}</legend><div class="grid2">
        <label class="f req"><span>CNPJ ou CPF</span><input class="inp" name="doc" inputmode="numeric" value="${esc(docFmt(f.doc))}" placeholder="Com o CNPJ, o resto se preenche"></label>
        <label class="f req"><span>Nome ou razão social</span><input class="inp" name="pnome" value="${esc(f.nome)}"></label>
        <label class="f"><span>E-mail</span><input class="inp" name="email" type="email" value="${esc(f.email)}"></label>
        <label class="f"><span>Telefone</span><input class="inp" name="fone" inputmode="tel" value="${esc(f.fone)}"></label>
        <label class="f req"><span>CEP</span><input class="inp" name="cep" inputmode="numeric" value="${esc(e.cep)}" placeholder="Preenche o endereço"></label>
        <label class="f req"><span>Logradouro</span><input class="inp" name="logradouro" value="${esc(e.logradouro)}"></label>
        <label class="f req"><span>Número</span><input class="inp" name="numero" value="${esc(e.numero)}"></label>
        <label class="f"><span>Complemento</span><input class="inp" name="complemento" value="${esc(e.complemento)}"></label>
        <label class="f req"><span>Bairro</span><input class="inp" name="bairro" value="${esc(e.bairro)}"></label>
        <label class="f req"><span>Cidade / UF</span><span class="cb-cid"><input class="inp" name="cidade" value="${esc(e.cidade)}"><input class="inp" name="uf" maxlength="2" value="${esc(e.uf)}"></span></label>
        <input type="hidden" name="cMun" value="${esc(e.cMun)}">
      </div><label class="chk"><input type="checkbox" name="guardar" checked><span>Guardar no cadastro do cliente (vale para a nota, o boleto e o contrato)</span></label></fieldset>`;
  }
  function ligarCep(el) {
    const avisar = () => { const p = $('[data-q=pes]', el); if (p) p.dispatchEvent(new Event('cb-endereco')); };
    const d = $('[name=doc]', el);
    if (d) d.addEventListener('change', async () => {
      if (dig(d.value).length !== 14 || !docValido(d.value)) return;
      d.value = docFmt(d.value);
      const r = await buscarCnpj(d.value); if (!r) return;
      const por = (k, val) => { const x = $(`[name=${k}]`, el); if (x && val && !x.value.trim()) x.value = val; };
      por('pnome', r.nome); por('email', r.email); por('fone', r.fone);
      const vazio = !dig(($('[name=cep]', el) || {}).value || '');
      if (vazio) { for (const k of ['cep', 'logradouro', 'numero', 'complemento', 'bairro', 'cidade', 'uf']) por(k, r.end[k]); const m = $('[name=cMun]', el); if (m) m.value = r.end.cMun; }
      avisar();
      ui.toast('Dados do CNPJ preenchidos. Confira o endereço.');
    });
    const i = $('[name=cep]', el); if (!i) return;
    i.addEventListener('change', async () => {
      const mun = $('[name=cMun]', el); if (mun) mun.value = ''; // o do CEP antigo não vale mais
      const r = await buscarCep(i.value); if (!r) return;
      for (const k of ['logradouro', 'bairro', 'cidade', 'uf', 'cMun']) { const x = $(`[name=${k}]`, el); if (x && (k === 'cMun' || !x.value.trim() || k === 'cidade' || k === 'uf')) x.value = r[k]; }
      avisar();
      const n = $('[name=numero]', el); if (n && !n.value) n.focus();
    });
  }
  function lerPessoa(el) {
    const v = (n) => ($(`[name=${n}]`, el) ? $(`[name=${n}]`, el).value.trim() : '');
    return { doc: dig(v('doc')), nome: v('pnome'), email: v('email'), fone: v('fone'),
      end: { cep: dig(v('cep')), logradouro: v('logradouro'), numero: v('numero'), complemento: v('complemento'), bairro: v('bairro'), cidade: v('cidade'), uf: v('uf').toUpperCase(), cMun: dig(v('cMun')) } };
  }
  /** Confere a pessoa e marca os campos que faltam. */
  function checarPessoa(el, f, { ibge = false } = {}) {
    const ruins = [];
    if (!docValido(f.doc)) ruins.push('doc');
    if (!f.nome) ruins.push('pnome');
    if (dig(f.end.cep).length !== 8) ruins.push('cep');
    for (const k of ['logradouro', 'numero', 'bairro', 'cidade']) if (!f.end[k]) ruins.push(k);
    if (!/^[A-Z]{2}$/.test(f.end.uf)) ruins.push('uf');
    if (f.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(f.email)) ruins.push('email');
    ruins.forEach((n) => { const x = $(`[name=${n}]`, el); if (x) x.classList.add('erro'); });
    if (ibge && !/^\d{7}$/.test(f.end.cMun)) { ruins.push('cMun'); $('[name=cep]', el).classList.add('erro'); }
    if (ruins.includes('doc')) return 'CNPJ ou CPF inválido.';
    if (ruins.includes('cMun')) return 'Confirme o CEP: a nota precisa do código IBGE do município, que vem pelo CEP.';
    return ruins.length ? 'Preencha os campos marcados.' : '';
  }

  /* ---------------- parcelas do contrato ---------------- */
  /** Localiza a parcela pelo id (e dá um id à parcela que ainda não tem). */
  function parcelaDe(sid, pid) {
    const s = Sis.comercial && Sis.comercial.servico(sid);
    if (!s || !s.contrato) return null;
    const i = (s.contrato.parcelas || []).findIndex((p) => p.id === pid);
    return i < 0 ? null : { s, i, p: s.contrato.parcelas[i] };
  }
  function ligarParcela(sid, i, campos) {
    const s = Sis.comercial && Sis.comercial.servico(sid);
    if (!s || !s.contrato || !s.contrato.parcelas[i]) return null;
    const p = s.contrato.parcelas[i];
    if (!p.id) p.id = 'p' + uid().slice(0, 8);
    Object.assign(p, campos);
    const r = store.get(T, s.id);
    store.salvar(T, s.id, 'servico', Object.assign({}, r.dados, { contrato: s.contrato }), r.grupo || null);
    return p.id;
  }
  const refTexto = (ref) => { const x = ref && parcelaDe(ref.sid, ref.pid); return x ? `${x.p.desc}${x.s.tipo ? ` · ${x.s.tipo}` : ''}` : ''; };

  /** A parcela é guardada pelo identificador, e não pela posição: a lista pode mudar com a janela aberta. */
  function fixarRef(ref) {
    const s = ref && Sis.comercial && Sis.comercial.servico(ref.sid), p = s && s.contrato && (s.contrato.parcelas || [])[ref.i];
    return p ? { sid: ref.sid, pid: p.id || ligarParcela(ref.sid, ref.i, {}) } : null;
  }
  /** Liga à parcela de `ref` ({ sid, pid }). Devolve a referência, ou null se a parcela não existe mais. */
  function ligarPorId(ref, campos) {
    const x = ref && parcelaDe(ref.sid, ref.pid);
    if (!x) return null;
    ligarParcela(ref.sid, x.i, campos);
    return { sid: ref.sid, pid: ref.pid };
  }
  /** Boleto valendo (em aberto ou pago) desta parcela. */
  const boletoDe = (sid, p) => boletos().find((b) => !FIM.includes(b.situacao) && (b.id === p.boletoId || (p.id && b.ref && b.ref.pid === p.id && b.ref.sid === sid))) || null;
  const boletoDaParcela = (ref) => { const x = ref && parcelaDe(ref.sid, ref.pid); return x ? boletoDe(ref.sid, x.p) : null; };
  /** Nota de verdade, não cancelada, que já cobre esta parcela ou este boleto. */
  function notaDaCobranca(ref, boletoId) {
    const x = ref && parcelaDe(ref.sid, ref.pid), b = boletoId && boleto(boletoId);
    return notas().find((n) => n.situacao !== 'cancelada' && n.ambiente === 'producao'
      && ((x && (n.id === x.p.nfseId || (n.ref && n.ref.pid === ref.pid && n.ref.sid === ref.sid))) || (b && (n.id === b.nfseId || n.boletoId === boletoId)))) || null;
  }
  const avisoJaTemNota = (n) => ui.alerta({ titulo: 'Esta cobrança já tem nota', msg: `A nota nº ${n.numero}, de ${brl(n.valor)}, já foi emitida em ${dataBR(String(n.emitidaEm).slice(0, 10))}. Nada novo foi emitido. Se ela saiu errada, cancele em Notas fiscais e emita outra.` });
  /** Um clique por vez: o segundo é ignorado enquanto o primeiro não termina. */
  const umaVez = (fn) => async (mm) => { if (mm.ocupado) return; mm.ocupado = true; try { await fn(mm); } finally { mm.ocupado = false; } };

  /* ---------------- boleto ---------------- */
  const seuNumero = () => ('S' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 36).toString(36).toUpperCase()).slice(0, 15);
  const vencPadrao = () => { const c = cfg(); return diasDeHoje(Number(c.boleto.prazo) || 7); };

  /** Parcelas em aberto do cliente que ainda não têm boleto valendo. */
  const parcelasSemBoleto = (cid) => (cid ? parcelasTodas() : []).filter((x) => x.s.clienteId === cid && !x.p.pago && !boletoDe(x.s.id, x.p));
  /** Quanto cobrar da parcela: com a nota já emitida e o ISS retido, vai sem o imposto. */
  function valorCobrar(p) {
    const nf = p.nfseId && nota(p.nfseId);
    return nf && nf.situacao !== 'cancelada' && nf.issRetido && nf.iss > 0 && r2(nf.valor) === r2(p.valor) ? liquido(nf) : p.valor;
  }

  /** O erro deixa dúvida se o banco criou o boleto? Sem internet, dado recusado ou segredo faltando: não criou. */
  const semCerteza = (e) => !e.antes && (!e.status || e.status >= 500) && !(e.dados && (e.dados.falta || e.dados.detalhe));
  const avisoIncerto = (num) => `\nO boleto pode ter sido criado mesmo assim. Antes de tentar de novo, confira no app do Inter se a cobrança ${num} já existe, para não emitir duas vezes.`;

  /** Emite boleto. `ref` liga à parcela do contrato ({ sid, i }). */
  function modalBoleto({ clienteId = '', valor = 0, vencimento = '', descricao = '', ref = null } = {}) {
    const c = cfg();
    let cli = clienteId;
    ref = fixarRef(ref);
    const jaTem = (alvo) => { const b = boletoDaParcela(alvo); if (b) ui.alerta({ titulo: 'Esta parcela já tem boleto', msg: `O boleto de ${brl(b.valor)}, com vencimento em ${dataBR(b.vencimento)}, ${pagoB(b) ? 'já foi pago' : 'continua valendo'}. ${pagoB(b) ? 'Nada novo foi emitido.' : 'Para emitir outro, cancele este antes.'}` }); return !!b; };
    if (jaTem(ref)) return;
    const f = fiscalDe(cli);
    const num = seuNumero(); // o mesmo nas novas tentativas, para achar no banco se a rede cair no meio
    let escolha = false; // sem `ref`: { sid, i } da parcela escolhida, false = avulso, null = falta escolher
    let incerto = false; // um envio anterior ficou sem resposta: o boleto pode já existir no banco
    const m = ui.abrirModal({
      titulo: 'Emitir boleto com Pix', largo: true,
      sub: ref ? esc(descricao) : 'Banco Inter: boleto e Pix no mesmo documento',
      corpo: `${ref ? '' : '<div data-q="cli"></div><div data-q="parc"></div>'}
        <div class="grid2"><label class="f req"><span>Valor (R$)</span><input class="inp money" name="valor" inputmode="decimal" value="${valor > 0 ? esc(r2(valor).toFixed(2).replace('.', ',')) : ''}"></label>
          <label class="f req"><span>Vencimento</span><input class="inp" type="date" name="venc" value="${esc(vencimento && vencimento >= hojeISO() ? vencimento : vencPadrao())}" min="${hojeISO()}"></label>
          <label class="f span2"><span>Referente a (sai no boleto)</span><input class="inp" name="desc" maxlength="78" value="${esc(descricao)}"></label>
          <label class="f"><span>Multa após o vencimento (%)</span><input class="inp" name="multa" inputmode="decimal" value="${esc(String(c.boleto.multa).replace('.', ','))}"></label>
          <label class="f"><span>Juros ao mês (%)</span><input class="inp" name="juros" inputmode="decimal" value="${esc(String(c.boleto.juros).replace('.', ','))}"></label></div>
        <div data-q="pes">${htmlPessoa(f, 'Pagador')}</div>
        ${c.boleto.mensagem ? `<p class="small muted">Mensagem no boleto: ${esc(c.boleto.mensagem)}</p>` : ''}`,
      aoAbrir: (el) => {
        ligarCep(el);
        if (ref) return;
        // boleto pela parcela: é o que faz o pagamento dar baixa sozinho no contrato
        const perguntarParcela = () => {
          const l = parcelasSemBoleto(cli), o = $('[data-q=parc]', el);
          escolha = l.length ? null : false;
          o.innerHTML = l.length ? `<label class="f req"><span>De qual parcela?</span><select class="inp" name="parc"><option value="">Escolha</option>${l.map((x, k) => `<option value="${k}">${esc([x.p.desc, x.s.tipo].filter(Boolean).join(' · '))}: ${brl(x.p.valor)}${x.p.venc ? `, vence ${dataBR(x.p.venc)}` : ''}</option>`).join('')}<option value="avulso">Nenhuma: boleto avulso, sem baixa em contrato</option></select></label>` : '';
          if (l.length) $('[name=parc]', o).addEventListener('change', (ev) => {
            const k = ev.target.value, x = l[+k];
            escolha = k === '' ? null : k === 'avulso' ? false : fixarRef({ sid: x.s.id, i: x.i });
            if (!escolha) return;
            const val = valorCobrar(x.p);
            if (val > 0) $('[name=valor]', el).value = r2(val).toFixed(2).replace('.', ',');
            if (x.p.venc && x.p.venc >= hojeISO()) $('[name=venc]', el).value = x.p.venc;
            $('[name=desc]', el).value = `${x.p.desc}${x.s.tipo ? ' - ' + x.s.tipo : ''}`.slice(0, 78);
          });
        };
        Sis.seletorCliente($('[data-q=cli]', el), { clienteId: cli, rotulo: 'Cliente', obrigatorio: true, aoMudar: (id) => { cli = id; $('[data-q=pes]', el).innerHTML = htmlPessoa(fiscalDe(id), 'Pagador'); ligarCep(el); perguntarParcela(); } });
        perguntarParcela();
      },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Emitir boleto', classe: 'primary', acao: umaVez(async (mm) => {
        const el = mm.el;
        $$('.erro', el).forEach((x) => x.classList.remove('erro'));
        const v = (n) => $(`[name=${n}]`, el).value.trim();
        const val = reais(v('valor'));
        const p = lerPessoa(el);
        let erro = checarPessoa(el, p);
        if (!cli && !ref) erro = 'Escolha o cliente.';
        else if (!ref && escolha === null) { $('[name=parc]', el).classList.add('erro'); erro = erro || 'Escolha a parcela, ou marque boleto avulso.'; }
        if (!(val >= 2.5)) { $('[name=valor]', el).classList.add('erro'); erro = erro || 'O Banco Inter só emite boleto a partir de R$ 2,50.'; }
        if (!v('venc') || v('venc') < hojeISO()) { $('[name=venc]', el).classList.add('erro'); erro = erro || 'O vencimento não pode ser no passado.'; }
        if (erro) { ui.toast(erro); return; }
        if (jaTem(ref || escolha)) return; // pode ter saído em outra janela
        if (incerto && !(await ui.confirmar({ titulo: 'Já conferiu no app do Inter?', msg: `O envio anterior ficou sem resposta. Se a cobrança ${num} já aparece no Inter, não emita de novo: seriam dois boletos para o mesmo cliente.`, ok: 'Não está lá, emitir' }))) return;
        const bt = $('.mf .primary', el); bt.disabled = true; bt.textContent = 'Emitindo…';
        const corpo = { seuNumero: num, valor: r2(val), vencimento: v('venc'), diasAgenda: Number(c.boleto.diasAgenda) || 30,
          multa: Number(v('multa').replace(',', '.')) || 0, juros: Number(v('juros').replace(',', '.')) || 0,
          mensagem: [v('desc'), c.boleto.mensagem].filter(Boolean), pagador: p };
        let r;
        try { r = await chamar('boleto.emitir', { boleto: corpo }); }
        catch (e) { bt.disabled = false; bt.textContent = 'Emitir boleto'; if (semCerteza(e)) incerto = true; ui.alerta({ titulo: 'Sem resposta do banco', msg: `${e.message}${incerto ? avisoIncerto(num) : ''}` }); return; }
        if (!r || !r.ok) {
          bt.disabled = false; bt.textContent = 'Emitir boleto';
          const falhou = !r || r.status >= 500 || (r.status >= 200 && r.status < 300); // o banco falhou ou respondeu pela metade: pode ter criado
          if (falhou) incerto = true;
          ui.alerta({ titulo: falhou ? 'O banco não confirmou o boleto' : 'O banco recusou o boleto', msg: (r && r.erros || ['Erro desconhecido.']).join('\n') + (falhou ? avisoIncerto(num) : '') });
          return;
        }
        const cid = cli || (ref && Sis.comercial.servico(ref.sid).clienteId) || '';
        if ($('[name=guardar]', el).checked) guardarFiscal(cid, p);
        const id = 'bol' + uid().slice(0, 10);
        const refOk = ligarPorId(ref || escolha, { boletoId: id });
        salvarBoleto({ id, codigo: r.codigo, seuNumero: corpo.seuNumero, valor: corpo.valor, vencimento: corpo.vencimento, descricao: v('desc'), clienteId: cid,
          pagador: { nome: p.nome, doc: p.doc }, situacao: r.situacao || 'EM_PROCESSAMENTO', dataSituacao: r.dataSituacao || '', nossoNumero: r.nossoNumero || '', ambiente: r.ambiente || 'producao',
          linha: r.linha || '', pix: r.pix || '', emitidoEm: new Date().toISOString(), ref: refOk, multa: corpo.multa, juros: corpo.juros });
        mm.fechar();
        Sis.desenhar(true);
        modalBoletoPronto(id, true);
      }) }],
    });
    return m;
  }

  function modalBoletoPronto(id, novo = false) {
    const b = boleto(id); if (!b) return;
    ui.abrirModal({
      titulo: novo ? 'Boleto emitido' : 'Boleto', sub: `${brl(b.valor)} · vence ${dataBR(b.vencimento)}`,
      corpo: `${b.linha ? `<label class="f"><span>Linha digitável</span><input class="inp cb-cod" readonly value="${esc(linhaFmt(b.linha))}"></label>` : '<p class="small">O banco ainda está registrando. A linha digitável aparece em instantes na lista de boletos.</p>'}
        ${b.pix ? `<div class="cb-pix"><div class="cb-qr" data-q="qr"></div><label class="f"><span>Pix copia e cola</span><textarea class="inp cb-cod" rows="3" readonly>${esc(b.pix)}</textarea></label></div>` : ''}`,
      aoAbrir: (el) => { if (b.pix && window.Fiscal) window.Fiscal.qrSvg(b.pix).then((s) => { const q = $('[data-q=qr]', el); if (q) q.innerHTML = s; }).catch(() => {}); },
      botoes: [...(abertoB(b) ? [{ rot: 'Cancelar boleto', classe: 'danger', esq: true, acao: async (m) => { m.fechar(); await cancelarBoleto(id); } }] : []), { rot: 'Fechar' }, { rot: 'PDF do banco', icone: 'baixar', acao: () => baixarPdf(id) }, { rot: 'Boleto Souza', icone: 'imprimir', acao: () => imprimirBoleto(id) }, { rot: 'Enviar pelo WhatsApp', classe: 'primary', icone: 'compartilhar', acao: () => window.open(whatsBoleto(b), '_blank', 'noopener') }],
    });
  }
  const linhaFmt = (l) => { const d = dig(l); return d.length === 47 ? `${d.slice(0, 5)}.${d.slice(5, 10)} ${d.slice(10, 15)}.${d.slice(15, 21)} ${d.slice(21, 26)}.${d.slice(26, 32)} ${d.slice(32, 33)} ${d.slice(33)}` : l; };
  function whatsBoleto(b) {
    const venceu = b.vencimento < Sis.util.hojeISO(), quem = clientes.saudacao(b.clienteId);
    const t = (venceu ? `${quem} Tudo bem? Passando para lembrar do boleto de ${brl(b.valor)}${b.descricao ? `, referente a ${b.descricao}` : ''}, que venceu em ${dataBR(b.vencimento)}. Se o pagamento já foi feito, pode desconsiderar.`
      : `${quem} Segue o boleto de ${brl(b.valor)}${b.descricao ? `, referente a ${b.descricao}` : ''}, com vencimento em ${dataBR(b.vencimento)}.`)
      + `${b.linha ? `\n\nLinha digitável:\n${linhaFmt(b.linha)}` : ''}${b.pix ? `\n\nPix copia e cola:\n${b.pix}` : ''}\n\nSouza Engenharia`;
    return clientes.zap(b.clienteId, t);
  }
  /* ---------------- boleto com a marca da Souza ----------------
     Em cima o recibo do pagador (logo, resumo, Pix); embaixo a ficha de compensação no padrão FEBRABAN,
     com o código de barras intercalado 2 de 5 montado a partir da linha digitável que o Inter devolve. */
  /** Linha digitável (47 números) para o código de barras (44 números). */
  function barrasDaLinha(l) {
    const d = dig(l);
    return d.length === 47 ? d.slice(0, 4) + d[32] + d.slice(33, 47) + d.slice(4, 9) + d.slice(10, 20) + d.slice(21, 31) : '';
  }
  /** Código de barras I2/5 em SVG, no tamanho do padrão (cerca de 103 mm por 13 mm). */
  function svgBarras(cod) {
    if (!/^\d{44}$/.test(cod)) return '';
    const P = ['00110', '10001', '01001', '11000', '00101', '10100', '01100', '00011', '10010', '01010'];
    let x = 0, r = '';
    const bar = (w, preto) => { if (preto) r += `<rect x="${x}" y="0" width="${w}" height="50"/>`; x += w; };
    bar(1, 1); bar(1, 0); bar(1, 1); bar(1, 0);
    for (let i = 0; i < 44; i += 2) { const a = P[+cod[i]], b = P[+cod[i + 1]]; for (let k = 0; k < 5; k++) { bar(a[k] === '1' ? 3 : 1, 1); bar(b[k] === '1' ? 3 : 1, 0); } }
    bar(3, 1); bar(1, 0); bar(1, 1);
    return `<svg class="bl-barras" viewBox="0 0 ${x} 50" preserveAspectRatio="none" shape-rendering="crispEdges">${r}</svg>`;
  }
  async function imprimirBoleto(id) {
    const b = boleto(id); if (!b) return;
    if (!b.linha) { ui.toast('O banco ainda está registrando este boleto. Tente em instantes.'); return; }
    const c = cfg(), e = c.emissor, f = fiscalDe(b.clienteId);
    const pag = { nome: f.nome || (b.pagador || {}).nome || '', doc: f.doc || (b.pagador || {}).doc || '', end: f.end };
    const endTxt = [pag.end.logradouro, pag.end.numero, pag.end.complemento, pag.end.bairro].filter(Boolean).join(', ');
    const cid = [pag.end.cidade, pag.end.uf].filter(Boolean).join('/');
    const cepF = (x) => (/^\d{8}$/.test(dig(x)) ? `${dig(x).slice(0, 5)}-${dig(x).slice(5)}` : '');
    const nfId = b.nfseId || (b.ref && (parcelaDe(b.ref.sid, b.ref.pid) || { p: {} }).p.nfseId);
    const n = nfId && nota(nfId), comNota = n && n.situacao !== 'cancelada';
    const ret = comNota && n.issRetido && n.iss > 0 && Math.abs(r2(n.valor - n.iss) - r2(b.valor)) < 0.02;
    const multa = b.multa != null ? b.multa : c.boleto.multa, juros = b.juros != null ? b.juros : c.boleto.juros;
    const regra = [Number(multa) > 0 ? `multa de ${pctBR(multa)}` : '', Number(juros) > 0 ? `juros de ${pctBR(juros)} ao mês` : ''].filter(Boolean).join(' e ');
    const itens = ret
      ? [[`Serviço conforme NFS-e nº ${n.numero}`, brl(n.valor)], [`ISS retido pelo condomínio (${pctBR(n.pIss)})`, '- ' + brl(n.iss)]]
      : [[b.descricao || (comNota ? `Serviço conforme NFS-e nº ${n.numero}` : 'Serviço'), brl(b.valor)]];
    const ld = linhaFmt(b.linha), barras = svgBarras(barrasDaLinha(b.linha));
    let qr = '';
    try { qr = b.pix && window.Fiscal ? await window.Fiscal.qrSvg(b.pix) : ''; } catch { /* sem QR */ }
    const hoje = dataBR(hojeISO()), emit = dataBR(String(b.emitidoEm || hojeISO()).slice(0, 10));
    const vDoc = brl(b.valor).replace(/^R\$\s?/, '');
    const celula = (rot, val, cls = '') => `<div class="bl-c ${cls}"><i>${esc(rot)}</i><b>${val ? esc(val) : '&nbsp;'}</b></div>`;
    const sandbox = b.ambiente === 'sandbox';
    const html = `<div class="bl">
      <section class="bl-rec">
        <div class="bl-cab"><img src="${window.SOUZA_RAIZ || ''}img/logo.png?v=${Sis.VERSAO}" alt="Souza Engenharia">
          <div class="bl-emp"><b>${esc(e.razao || 'Souza Engenharia')}</b><br>CNPJ ${esc(docFmt(e.cnpj))}${c.boleto.endereco ? `<br>${esc(c.boleto.endereco)}` : ''}<br>${esc([e.fone ? foneFmt(e.fone) : '', e.email].filter(Boolean).join(' · '))}</div></div>
        <div class="bl-ola"><div><small>Cobrança para</small><h2>${esc(pag.nome)}</h2>
            <p>${esc([pag.doc ? `${dig(pag.doc).length === 14 ? 'CNPJ' : 'CPF'} ${docFmt(pag.doc)}` : '', [endTxt, cid].filter(Boolean).join(', ')].filter(Boolean).join(' · '))}</p>
            ${b.descricao ? `<p>Referente a <b>${esc(b.descricao)}</b></p>` : ''}</div>
          <div class="bl-valor"><small>Valor a pagar</small><strong>${esc(brl(b.valor))}</strong><small>Vencimento</small><span>${esc(dataBR(b.vencimento))}</span></div></div>
        <table class="bl-itens"><thead><tr><th>Descrição</th><th>Valor</th></tr></thead><tbody>
          ${itens.map(([a, v]) => `<tr><td>${esc(a)}</td><td>${esc(v)}</td></tr>`).join('')}
          ${itens.length > 1 ? `<tr class="bl-tot"><td>Total do boleto</td><td>${esc(brl(b.valor))}</td></tr>` : ''}</tbody></table>
        <div class="bl-pagar">${qr ? `<div class="bl-qr">${qr}</div>` : ''}<div><h3>${b.pix ? 'Pague com Pix ou pela linha digitável' : 'Pague pela linha digitável'}</h3>
          <p>${b.pix ? 'Aponte a câmera do app do banco para o código ou copie a linha abaixo.' : 'Copie a linha abaixo no app do seu banco.'}${regra ? ` Depois do vencimento: ${esc(regra)}.` : ''}</p>
          <div class="bl-cod">${esc(ld)}</div></div></div>
        <div class="bl-rod"><span>${comNota ? 'Nota fiscal enviada junto. ' : ''}Dúvidas: <b>${esc(e.fone ? foneFmt(e.fone) : '')}</b></span><span>souzaengenharia.com</span></div>
      </section>
      <div class="bl-corte"><span>Corte aqui · Ficha de compensação</span></div>
      <section class="bl-ficha">
        <div class="bl-fb"><span class="bl-bco">Banco Inter</span><span class="bl-num">077-9</span><span class="bl-ld">${esc(ld)}</span></div>
        <div class="bl-g">${celula('Local de pagamento', `Pagável em qualquer banco${b.pix ? ' ou pelo Pix' : ''} até o vencimento`)}${celula('Vencimento', dataBR(b.vencimento), 'r')}</div>
        <div class="bl-g">${celula('Beneficiário', `${(e.razao || '').toUpperCase()} · CNPJ ${docFmt(e.cnpj)}`)}${celula('Agência / Código do beneficiário', c.boleto.conta || '', 'r')}</div>
        <div class="bl-g"><div class="bl-l5">${celula('Data do documento', emit)}${celula('Nº do documento', b.seuNumero || '')}${celula('Espécie doc.', 'DS')}${celula('Aceite', 'N')}${celula('Data processamento', hoje)}
            ${celula('Uso do banco', '')}${celula('Carteira', '')}${celula('Espécie', 'R$')}${celula('Quantidade', '')}${celula('Valor', '')}</div>
          <div>${celula('Nosso número', b.nossoNumero || '', 'r')}${celula('(=) Valor do documento', vDoc, 'r')}</div></div>
        <div class="bl-g"><div class="bl-c bl-instr"><i>Instruções (texto de responsabilidade do beneficiário)</i>${regra ? `Após o vencimento, cobrar ${esc(regra)}.<br>` : ''}${b.descricao ? esc(b.descricao) + '<br>' : ''}${esc(c.boleto.mensagem || '')}</div>
          <div>${celula('(-) Desconto / Abatimento', '', 'r')}${celula('(+) Mora / Multa', '', 'r')}${celula('(=) Valor cobrado', '', 'r')}</div></div>
        <div class="bl-sac"><i>Pagador</i>${esc(`${pag.nome}${pag.doc ? ` · ${dig(pag.doc).length === 14 ? 'CNPJ' : 'CPF'} ${docFmt(pag.doc)}` : ''}`.toUpperCase())}<br>${esc([endTxt, cepF(pag.end.cep), cid].filter(Boolean).join(' · ').toUpperCase())}</div>
        <div class="bl-aut"><span>Sacador/Avalista</span><span>Autenticação mecânica · Ficha de compensação</span></div>
        ${barras}${sandbox ? '<div class="bl-teste">BOLETO DE TESTE (SANDBOX)</div>' : ''}
      </section></div>`;
    window.ObraPainel.imprimir(html, { titulo: `Boleto ${pag.nome} ${dataBR(b.vencimento).replace(/\//g, '-')}`.replace(/[\\/:*?"<>|]/g, '-'), margem: '10mm 10mm 10mm 10mm' });
  }
  const foneFmt = (f) => { const d = dig(f); return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : d.length === 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}` : f; };
  async function baixarPdf(id) {
    const b = boleto(id); if (!b) return;
    ui.toast('Buscando o PDF no banco…');
    try {
      const r = await chamar('boleto.pdf', { codigo: b.codigo });
      if (!r.ok) throw new Error((r.erros || []).join(' '));
      baixar(b64Bytes(r.pdf), `Boleto ${b.pagador && b.pagador.nome ? b.pagador.nome + ' ' : ''}${dataBR(b.vencimento).replace(/\//g, '-')}.pdf`, 'application/pdf');
    } catch (e) { ui.alerta({ titulo: 'Não deu para baixar o PDF', msg: e.message }); }
  }
  /** Boleto que o banco confirmou como pago: grava e dá baixa na parcela dele. */
  function registrarPago(b) {
    salvarBoleto(b);
    const p = b.ref && parcelaDe(b.ref.sid, b.ref.pid);
    if (p && !p.p.pago && Sis.comercial) Sis.comercial.marcarParcela(p.s.id, p.i, true, { data: b.dataSituacao || hojeISO(), valor: b.valorRecebido || b.valor });
  }
  const MOTIVOS = ['Emitido por engano', 'Não é mais necessário', 'Valor ou vencimento errado', 'Cliente pagou de outra forma'];
  /** Pergunta o motivo. Devolve o texto, ou null se desistiu. */
  const pedirMotivo = (b) => new Promise((res) => {
    const x = b.ref && parcelaDe(b.ref.sid, b.ref.pid), n = [b.nfseId, x && x.p.nfseId].map((k) => k && nota(k)).find((k) => k && k.situacao !== 'cancelada' && k.ambiente === 'producao');
    ui.abrirModal({
      titulo: 'Cancelar o boleto?', sub: `${esc((b.pagador && b.pagador.nome) || clientes.nome(b.clienteId) || '')} · ${brl(b.valor)} · vence ${dataBR(b.vencimento)}`,
      corpo: `<label class="f"><span>Motivo</span><select class="inp" name="motivo">${MOTIVOS.map((m) => `<option>${esc(m)}</option>`).join('')}</select></label>
        <p class="small">O banco baixa o boleto e o Pix, e ninguém mais consegue pagar por eles. Não dá para desfazer.${x && !x.p.pago ? ' A parcela continua a receber e fica livre para outro boleto.' : ''}</p>
        ${n ? `<p class="small aviso-campo">A nota fiscal nº ${esc(n.numero)} não é cancelada junto. Se ela também foi engano, cancele em Notas fiscais.</p>` : ''}`,
      botoes: [{ rot: 'Voltar' }, { rot: 'Cancelar boleto', classe: 'danger', acao: (m) => { const v = $('[name=motivo]', m.el).value; m.fechar(); res(v); } }],
      aoCancelar: () => res(null),
    });
  });
  /** Cancela no banco e confere o resultado lá mesmo. Devolve true se cancelou (ou se o banco já tinha encerrado o boleto). */
  const _cancelando = new Set();
  async function cancelarBoleto(id, { perguntar = true, motivo = 'Cancelado pelo emissor' } = {}) {
    let b = boleto(id); if (!b || _cancelando.has(id)) return false;
    if (perguntar) { motivo = await pedirMotivo(b); if (!motivo) return false; }
    _cancelando.add(id);
    ui.toast('Cancelando no banco...');
    try {
      let aceito = false, erro = '', sit = null;
      try { const r = await chamar('boleto.cancelar', { codigo: b.codigo, motivo }); aceito = !!(r && r.ok); if (!aceito) erro = ((r && r.erros) || []).join(' '); }
      catch (e) { erro = e.message; }
      // a resposta pode se perder no caminho e o cliente pode ter pago neste minuto: quem diz como ficou é o banco
      for (let k = 0; k < (aceito ? 3 : 1); k++) {
        if (k) await new Promise((ok) => setTimeout(ok, 1500));
        try { const x = await chamar('boleto.consultar', { codigo: b.codigo }); if (x && x.ok) sit = x; } catch { /* fica com o que já se sabe */ }
        if (sit && (pagoB(sit) || FIM.includes(sit.situacao))) break;
      }
      b = boleto(id) || b; // pode ter mudado durante a espera
      if (sit && pagoB(sit)) {
        registrarPago(Object.assign({}, b, { situacao: sit.situacao, dataSituacao: sit.dataSituacao || hojeISO(), valorRecebido: sit.valorRecebido || 0, origem: sit.origem || '' }));
        Sis.desenhar(true);
        await ui.alerta({ titulo: 'Este boleto já foi pago', msg: `O banco recebeu ${brl(sit.valorRecebido || b.valor)}. O boleto não foi cancelado${b.ref ? ' e a parcela ficou como recebida' : ''}.` });
        return false;
      }
      const encerrado = !!sit && FIM.includes(sit.situacao);
      if (!aceito && !encerrado) {
        await ui.alerta({ titulo: sit ? 'O banco não cancelou' : 'Não deu para confirmar', msg: `${erro || 'Erro desconhecido.'}${sit ? '\nO boleto continua valendo.' : '\nPode ser que o banco tenha cancelado mesmo assim. Tente de novo em alguns minutos ou confira no app do Inter.'}` });
        return false;
      }
      // aceito mas ainda não baixado lá: `conferir` mantém a consulta até o banco encerrar
      salvarBoleto(Object.assign({}, b, { situacao: encerrado ? sit.situacao : 'CANCELADO', dataSituacao: hojeISO(), motivoCanc: motivo, conferir: encerrado ? 0 : Date.now() }));
      let livre = false;
      const x = b.ref && parcelaDe(b.ref.sid, b.ref.pid);
      if (x && x.p.boletoId === id) { ligarParcela(x.s.id, x.i, { boletoId: '' }); livre = !x.p.pago; }
      ui.toast(`Boleto cancelado.${livre ? ' A parcela está livre para outro boleto.' : ''}`); Sis.desenhar(true);
      return true;
    } finally { _cancelando.delete(id); }
  }
  /** Parcela recebida por fora (Pix direto, transferência) com o boleto ainda aberto: oferece cancelar no banco. */
  async function oferecerCancelar(id) {
    const b = boleto(id); if (!b || !abertoB(b)) return;
    const ok = await ui.confirmar({ titulo: 'Cancelar o boleto desta parcela?', msg: `A parcela já está como recebida, mas o boleto de ${brl(b.valor)}, com vencimento em ${dataBR(b.vencimento)}, continua valendo no banco. Se foi o próprio boleto que o cliente pagou, deixe como está: a confirmação do banco chega sozinha.`, ok: 'Cancelar o boleto' });
    if (ok) await cancelarBoleto(id, { perguntar: false, motivo: 'Cliente pagou de outra forma' });
  }

  /** Baixa automática: pergunta ao banco a situação dos boletos em aberto e marca as parcelas pagas. */
  let _sinc = null, _ultimo = 0;
  async function sincronizarBoletos({ silencioso = true, forcar = false } = {}) {
    if (_sinc) return _sinc;
    if (foraDoAr && !forcar) return 0;
    const abertos = boletos().filter((b) => (abertoB(b) || b.conferir) && b.codigo && !_cancelando.has(b.id));
    if (!abertos.length || !navigator.onLine) return 0;
    if (!forcar && Date.now() - _ultimo < 5 * 60000) return 0;
    _ultimo = Date.now();
    _sinc = (async () => {
      let pagos = 0;
      try {
        for (let i = 0; i < abertos.length; i += 40) {
          const r = await chamar('boleto.situacoes', { codigos: abertos.slice(i, i + 40).map((b) => b.codigo) });
          for (const x of (r && r.lista) || []) {
            if (!x.ok) continue;
            const b = abertos.find((y) => y.codigo === x.codigo); if (!b) continue;
            if (b.conferir && !pagoB(x)) { // cancelamento pedido e ainda sem confirmação
              if (FIM.includes(x.situacao)) salvarBoleto(Object.assign({}, b, { conferir: 0 }));
              else if (Date.now() - b.conferir > 3600000) { // uma hora depois o banco ainda cobra: volta a valer
                salvarBoleto(Object.assign({}, b, { situacao: x.situacao, conferir: 0 }));
                const p = b.ref && parcelaDe(b.ref.sid, b.ref.pid); if (p && !p.p.boletoId) ligarParcela(p.s.id, p.i, { boletoId: b.id });
                ui.toast(`O banco não concluiu o cancelamento do boleto de ${brl(b.valor)}. Ele continua valendo.`, 'erro');
              }
              continue;
            }
            const novo = Object.assign({}, b, { conferir: 0, situacao: x.situacao, dataSituacao: x.dataSituacao || b.dataSituacao || '', linha: x.linha || b.linha, pix: x.pix || b.pix,
              nossoNumero: x.nossoNumero || b.nossoNumero, valorRecebido: x.valorRecebido || b.valorRecebido || 0, origem: x.origem || b.origem || '' });
            if (b.conferir === undefined) delete novo.conferir;
            if (JSON.stringify(novo) === JSON.stringify(b)) continue;
            if (pagoB(novo)) { pagos++; registrarPago(novo); } else salvarBoleto(novo);
          }
        }
        if (pagos) ui.toast(pagos === 1 ? 'Um boleto foi pago e a parcela já está como recebida.' : `${pagos} boletos foram pagos e as parcelas já estão como recebidas.`);
        if (pagos || !silencioso) Sis.desenhar(true);
      } catch (e) {
        if (!silencioso) ui.toast(e.message);
      } finally { _sinc = null; }
      return pagos;
    })();
    return _sinc;
  }

  /* ---------------- nota fiscal ---------------- */
  function modalNota({ clienteId = '', valor = 0, descricao = '', ref = null, boletoId = '', depois = null } = {}) {
    const c = cfg();
    if (!emissorPronto(c)) { ui.alerta({ titulo: 'Falta configurar o emissor', msg: 'Preencha o CNPJ e o município em Notas e boletos > Configurar.' }); location.hash = '#/cobranca?aba=config'; return; }
    ref = fixarRef(ref);
    const jaNota = producao(c) && notaDaCobranca(ref, boletoId);
    if (jaNota) { avisoJaTemNota(jaNota); return; }
    let cli = clienteId;
    const f = fiscalDe(cli);
    const sv = c.servicos[0] || { cTribNac: '', descricao: '' };
    // o cliente que reteve o ISS na última nota costuma reter na próxima
    const retemDe = (id) => { const u = id && notas().filter((n) => n.clienteId === id && n.situacao !== 'cancelada' && n.issRetido !== undefined).sort((a, b) => String(b.emitidaEm).localeCompare(String(a.emitidaEm)))[0]; return u ? !!u.issRetido : !!c.emissor.retem; };
    const ehCpf = (el) => dig(lerPessoa(el).doc).length === 11; // pessoa física: o município costuma não aceitar a retenção (E0667)
    const m = ui.abrirModal({
      titulo: `Emitir nota fiscal${producao(c) ? '' : ' de teste'}`, largo: true,
      sub: producao(c) ? 'NFS-e pelo Emissor Nacional, com o seu e-CNPJ' : 'Ambiente de homologação: a nota sai sem valor fiscal',
      corpo: `${ref ? '' : '<div data-q="cli"></div>'}
        <div class="grid2"><label class="f req span2"><span>Serviço</span><select class="inp" name="serv">${c.servicos.map((s) => `<option value="${esc(s.id)}">${esc(s.nome)} (${esc(s.cTribNac)})</option>`).join('')}</select></label>
          <label class="f req span2"><span>Descrição do serviço (sai na nota)</span><textarea class="inp" name="desc" rows="4" maxlength="2000">${esc(descricao ? (sv.descricao || '') + descricao : sv.descricao || '')}</textarea></label>
          <label class="f req"><span>Valor do serviço (R$)</span><input class="inp money" name="valor" inputmode="decimal" value="${valor > 0 ? esc(r2(valor).toFixed(2).replace('.', ',')) : ''}"></label>
          <label class="f req"><span>Competência</span><input class="inp" type="date" name="compet" value="${hojeISO()}" max="${hojeISO()}"></label>
          <label class="f req"><span>Alíquota do Simples, total (%)</span><input class="inp" name="psn" inputmode="decimal" value="${c.emissor.pTotTribSN ? esc(pct(c.emissor.pTotTribSN).toFixed(2).replace('.', ',')) : ''}" placeholder="Ex.: 8,05"></label>
          <label class="f req" data-q="piss"><span>Alíquota do ISS (%)</span><input class="inp" name="piss" inputmode="decimal" value="${c.emissor.pIssSN ? esc(pct(c.emissor.pIssSN).toFixed(2).replace('.', ',')) : ''}" placeholder="Ex.: 3,23"></label>
          <div class="cb-aliq span2" data-q="aliq" hidden><b></b><p></p><label class="chk"><input type="checkbox" name="aliqok"><span></span></label></div>
          <label class="chk span2"><input type="checkbox" name="retido" ${retemDe(cli) ? 'checked' : ''}><span>O cliente retém o ISS</span></label>
          <p class="small muted span2" data-q="liq"></p></div>
        <div data-q="pes">${htmlPessoa(f, 'Tomador')}</div>
        <fieldset class="cb-pes" data-q="obra" ${sv.obra ? '' : 'hidden'}><legend>Endereço da obra</legend>
          <label class="chk"><input type="checkbox" name="omesmo" checked><span>Mesmo endereço do cliente</span></label>
          <div class="grid2" data-q="oend" hidden>
          <label class="f req"><span>CEP</span><input class="inp" name="ocep" inputmode="numeric" placeholder="Preenche o endereço"></label>
          <label class="f req"><span>Logradouro</span><input class="inp" name="olgr"></label>
          <label class="f"><span>Número</span><input class="inp" name="onro"></label>
          <label class="f req"><span>Bairro</span><input class="inp" name="obai"></label></div>
          <p class="small muted" data-q="olocal" aria-live="polite"></p></fieldset>`,
      aoAbrir: (el) => {
        ligarCep(el);
        const selS = $('[name=serv]', el);
        selS.addEventListener('change', () => {
          const s = c.servicos.find((x) => x.id === selS.value) || {};
          $('[data-q=obra]', el).hidden = !s.obra;
          const d = $('[name=desc]', el), antes = (c.servicos.find((x) => d.value.startsWith(x.descricao || '\u0000')) || {}).descricao || '';
          d.value = (s.descricao || '') + d.value.slice(antes.length);
        });
        const valorTela = () => reais($('[name=valor]', el).value);
        const contas = () => {
          const ret = $('[name=retido]', el).checked, iss = r2(valorTela() * pct($('[name=piss]', el).value) / 100);
          $('[data-q=piss]', el).hidden = !ret;
          $('[data-q=liq]', el).textContent = !ret ? 'Sem retenção: o ISS é pago por você, dentro do DAS.' : ehCpf(el) ? 'Cliente pessoa física: em geral não retém ISS, e a Receita pode recusar a nota (E0667). Só deixe marcado se o contador confirmar.' : iss > 0 ? `O cliente recolhe ${brl(iss)} de ISS e paga ${brl(r2(valorTela() - iss))} a você.` : '';
        };
        ['valor', 'piss', 'retido'].forEach((n) => { const x = $(`[name=${n}]`, el); x.addEventListener('input', contas); x.addEventListener('change', contas); });
        // alíquotas do mês da competência: mês confirmado traz as dele; mês novo pede para conferir
        let mesVisto = '';
        const verMes = () => {
          const mes = $('[name=compet]', el).value.slice(0, 7), e = cfg().emissor, sabe = aliqMeses(e), cx = $('[data-q=aliq]', el), falta = !!mes && !sabe[mes];
          cx.hidden = !falta;
          if (mes === mesVisto) return;
          mesVisto = mes; $('[name=aliqok]', el).checked = false;
          if (sabe[mes]) { $('[name=psn]', el).value = sabe[mes].s.toFixed(2).replace('.', ','); if (sabe[mes].i) $('[name=piss]', el).value = sabe[mes].i.toFixed(2).replace('.', ','); }
          else if (falta) {
            const ult = Object.keys(sabe).sort().pop();
            $('b', cx).textContent = `Alíquotas de ${mesBR(mes)} ainda não confirmadas`;
            $('p', cx).textContent = `${ult ? `As que estão acima são de ${mesBR(ult)}. ` : ''}A do Simples muda com o faturamento: confira com o contador e, se mudou, corrija acima.`;
            $('span', cx).textContent = `Conferi: as alíquotas acima valem para ${mesBR(mes)}`;
          }
          contas();
        };
        $('[name=compet]', el).addEventListener('input', verMes); $('[name=compet]', el).addEventListener('change', verMes);
        verMes();
        // cliente com CPF: a retenção sai desmarcada; volta ao padrão quando o documento passa a ser CNPJ
        let cpf = null;
        const verDoc = () => { const n = dig(lerPessoa(el).doc).length, agora = n === 11 ? true : n === 14 ? false : cpf; if (agora !== cpf) { if (agora) $('[name=retido]', el).checked = false; else if (cpf) $('[name=retido]', el).checked = retemDe(cli); cpf = agora; } contas(); };
        verDoc();
        $('[data-q=pes]', el).addEventListener('input', verDoc);
        // a obra: quase sempre no endereço do cliente, que já vem do cadastro. Mostra sempre onde a nota vai dizer que ela fica
        const oc = $('[name=ocep]', el), om = $('[name=omesmo]', el);
        let obraCid = '';
        const mostrarObra = () => {
          const o = $('[data-q=olocal]', el), e = lerPessoa(el).end;
          $('[data-q=oend]', el).hidden = om.checked;
          const falta = [[dig(e.cep).length === 8, 'CEP'], [e.logradouro, 'logradouro'], [e.numero, 'número'], [e.bairro, 'bairro'], [e.cidade && e.uf, 'cidade']].filter((x) => !x[0]).map((x) => x[1]);
          const ruim = om.checked && falta.length > 0;
          o.className = `small ${ruim ? 'cb-obra-falta' : 'muted'}`;
          o.textContent = ruim ? `O endereço do cliente está incompleto: falta ${falta.join(', ')}. Complete em Tomador, aqui em cima.`
            : om.checked ? `A nota sai com a obra em: ${e.logradouro}, ${e.numero}, ${e.bairro}, ${e.cidade}/${e.uf}, CEP ${e.cep}. O ISS é desse município.`
              : obraCid ? `Município da obra: ${obraCid}. O ISS é dele.` : 'O ISS é do município da obra, que vem pelo CEP.';
        };
        om.addEventListener('change', () => { mostrarObra(); if (!om.checked) oc.focus(); });
        oc.addEventListener('change', async () => { obraCid = ''; const r = await buscarCep(oc.value); if (r) { $('[name=olgr]', el).value = r.logradouro; $('[name=obai]', el).value = r.bairro; obraCid = `${r.cidade}/${r.uf}`; } mostrarObra(); });
        $('[data-q=pes]', el).addEventListener('input', mostrarObra);
        $('[data-q=pes]', el).addEventListener('cb-endereco', mostrarObra);
        mostrarObra();
        if (!ref) Sis.seletorCliente($('[data-q=cli]', el), { clienteId: cli, rotulo: 'Cliente', obrigatorio: true, aoMudar: (id) => { cli = id; $('[data-q=pes]', el).innerHTML = htmlPessoa(fiscalDe(id), 'Tomador'); ligarCep(el); $('[name=retido]', el).checked = retemDe(id); cpf = null; verDoc(); mostrarObra(); } });
      },
      botoes: [{ rot: 'Cancelar' }, { rot: producao(c) ? 'Emitir nota' : 'Emitir nota de teste', classe: 'primary', acao: umaVez(async (mm) => {
        const el = mm.el;
        $$('.erro', el).forEach((x) => x.classList.remove('erro'));
        const v = (n) => $(`[name=${n}]`, el).value.trim();
        const val = reais(v('valor'));
        const s = c.servicos.find((x) => x.id === v('serv'));
        const p = lerPessoa(el);
        // cadastro sem o código do município, ou CEP que não tinha respondido: busca agora
        if (dig(p.end.cep).length === 8 && !/^\d{7}$/.test(p.end.cMun)) { const m = await buscarCep(p.end.cep); if (m && m.cMun) { p.end.cMun = m.cMun; $('[name=cMun]', el).value = m.cMun; } }
        let erro = checarPessoa(el, p, { ibge: true });
        if (!cli && !ref) erro = 'Escolha o cliente.';
        if (!(val > 0)) { $('[name=valor]', el).classList.add('erro'); erro = erro || 'Informe o valor.'; }
        if (!v('desc')) { $('[name=desc]', el).classList.add('erro'); erro = erro || 'Escreva a descrição do serviço.'; }
        if (!s || !/^\d{6}$/.test(dig(s.cTribNac))) erro = erro || 'O serviço escolhido está sem o código de tributação nacional (Configurar).';
        const retido = $('[name=retido]', el).checked, eAl = erroAliq(v('psn'), retido ? v('piss') : '', retido);
        if (eAl) { $(/ISS/.test(eAl) ? '[name=piss]' : '[name=psn]', el).classList.add('erro'); erro = erro || eAl; }
        const mes = v('compet').slice(0, 7);
        if (!mes) { $('[name=compet]', el).classList.add('erro'); erro = erro || 'Informe a competência.'; }
        else if (!aliqMeses(cfg().emissor)[mes] && !$('[name=aliqok]', el).checked) { $('[data-q=aliq]', el).scrollIntoView({ block: 'center' }); erro = erro || `Confirme as alíquotas de ${mesBR(mes)}.`; }
        const ocep = s && s.obra ? dig(v('ocep')) : '';
        const obraEscrita = !!(s && s.obra) && !$('[name=omesmo]', el).checked;
        if (obraEscrita && (ocep.length !== 8 || !v('olgr') || !v('obai'))) { ['ocep', 'olgr', 'obai'].forEach((n) => { if (!v(n) || (n === 'ocep' && ocep.length !== 8)) $(`[name=${n}]`, el).classList.add('erro'); }); erro = erro || 'Complete o endereço da obra, ou marque que é o mesmo do cliente.'; }
        if (erro) { ui.toast(erro); return; }
        // o ISS da obra é do município dela: o código IBGE vem pelo CEP
        let obraMun = p.end.cMun;
        if (obraEscrita) {
          const o = await buscarCep(ocep);
          if (!o || !/^\d{7}$/.test(o.cMun)) { $('[name=ocep]', el).classList.add('erro'); ui.toast('Não deu para achar o município da obra pelo CEP. Confira o CEP e tente de novo.'); return; }
          obraMun = o.cMun;
        }
        const iss = retido ? r2(val * pct(v('piss')) / 100) : 0;
        const nd = producao(c) && notaDaCobranca(ref, boletoId); // pode ter saído em outra janela
        if (nd) { avisoJaTemNota(nd); return; }
        // sem parcela dos dois lados não dá para saber se é outro serviço: mostra a parecida e deixa decidir
        const igual = producao(c) && notas().find((n) => n.situacao !== 'cancelada' && n.ambiente === 'producao' && !(n.ref && ref) && dig((n.tomador || {}).doc) === dig(p.doc) && Math.abs(n.valor - val) < 0.005 && String(n.emitidaEm) >= diasDeHoje(-45));
        const ok = await ui.confirmar({ titulo: producao(c) ? 'Emitir a nota fiscal?' : 'Emitir a nota de teste?',
          msg: `${brl(val)} para ${p.nome} (${docFmt(p.doc)}).\n${s.nome}.\nSimples: ${pctBR(v('psn'))}. ${retido ? `ISS retido pelo cliente: ${pctBR(v('piss'))}, ${brl(iss)}.` : 'ISS não retido.'}${producao(c) ? '\nA nota vale na hora. Para desfazer, só cancelando.' : ''}${igual ? `\n\nAtenção: já existe a nota nº ${igual.numero}, de mesmo valor, para este cliente (${dataBR(String(igual.emitidaEm).slice(0, 10))}). Só continue se for outro serviço.` : ''}`, ok: 'Emitir' });
        if (!ok) return;
        const bt = $('.mf .primary', el); bt.disabled = true; bt.textContent = 'Emitindo…';
        // mesmo endereço do cliente: é o do tomador (o Emissor Nacional pede o local da obra nos serviços de construção)
        const obra = !s.obra ? null : obraEscrita ? { end: { cep: ocep, logradouro: v('olgr'), numero: v('onro') || 'S/N', bairro: v('obai') } }
          : { end: { cep: p.end.cep, logradouro: p.end.logradouro, numero: p.end.numero || 'S/N', complemento: p.end.complemento, bairro: p.end.bairro } };
        const cid = cli || (ref && Sis.comercial.servico(ref.sid).clienteId) || '';
        if ($('[name=guardar]', el).checked) guardarFiscal(cid, p);
        // as alíquotas digitadas aqui viram as próximas, sem precisar voltar em Configurar
        // (e ficam guardadas como as do mês; nota de mês antigo não mexe nas atuais)
        const eAt = cfg().emissor, tab = aliqMeses(eAt), issMes = retido ? v('piss') : (tab[mes] || {}).i || v('piss'), atual = !Object.keys(tab).some((m) => m > mes);
        salvarCfg({ emissor: Object.assign({}, eAt, { aliqMes: comAliq(eAt, mes, v('psn'), issMes) }, atual ? { pTotTribSN: String(pct(v('psn'))) } : {}, dig(p.doc).length === 14 ? { retem: retido } : {}, retido && atual ? { pIssSN: String(pct(v('piss'))) } : {}) });
        const r = await emitirNota({ tomador: p, servico: s, descricao: v('desc'), valor: r2(val), competencia: v('compet'), issRetido: retido, pIss: retido ? pct(v('piss')) : 0, pSimples: pct(v('psn')), obra, local: s.obra ? obraMun : '' });
        if (!r.ok) { bt.disabled = false; bt.textContent = producao(c) ? 'Emitir nota' : 'Emitir nota de teste'; ui.alerta({ titulo: 'A Receita não aceitou a nota', msg: r.erros.join('\n') }); return; }
        const id = 'nf' + uid().slice(0, 10);
        let refOk = null;
        const vale = c.emissor.ambiente === 'producao'; // a de teste não vale: não ocupa a parcela nem o boleto
        if (ref && vale) refOk = ligarPorId(ref, { nfseId: id });
        salvarNota({ id, chave: r.chave, numero: r.numero, idDps: r.idDps, serie: r.serie, nDps: r.nDps, emitidaEm: r.dhProc || new Date().toISOString(), competencia: v('compet'),
          valor: r2(val), issRetido: retido, iss, pIss: retido ? pct(v('piss')) : 0, pSimples: pct(v('psn')), descricao: v('desc'), servico: s.nome, cTribNac: s.cTribNac, tomador: { nome: p.nome, doc: p.doc }, clienteId: cid, ref: refOk, boletoId: vale ? boletoId : '',
          ambiente: c.emissor.ambiente, situacao: 'emitida', xmlGz: r.xmlGz || '' });
        if (boletoId && vale) { const b = boleto(boletoId); if (b) salvarBoleto(Object.assign(b, { nfseId: id })); }
        mm.fechar();
        Sis.desenhar(true);
        if (depois) { if (r.alertas && r.alertas.length) ui.toast(r.alertas[0]); depois(id); } else modalNotaPronta(id, r.alertas);
      }) }],
    });
    return m;
  }

  /** Monta a DPS, envia e trata a DPS já enviada (rede caiu depois de a Receita aceitar). */
  async function emitirNota({ tomador, servico, descricao, valor, competencia, issRetido, pIss, pSimples = 0, obra, local = '' }) {
    const c = cfg(), e = c.emissor;
    // nunca abaixo do maior já usado: a configuração pode ter voltado atrás (backup, outro aparelho)
    const numero = notas().filter((n) => n.ambiente === e.ambiente && Number(n.serie) === Number(e.serie || 70)).reduce((m, n) => Math.max(m, (Number(n.nDps) || 0) + 1), Number(e.proxDps) || 1);
    const dps = {
      ambiente: e.ambiente, serie: String(e.serie || '70'), numero, competencia,
      prestador: { cnpj: e.cnpj, fone: e.fone, email: e.email, cMun: e.cMun, regApTribSN: e.regApTribSN, pTotTribSN: pSimples || Number(String(e.pTotTribSN).replace(',', '.')) || 0 }, // a do mês da competência, que está na tela
      tomador: { doc: tomador.doc, nome: tomador.nome, email: tomador.email, fone: tomador.fone, end: tomador.end },
      servico: { cTribNac: dig(servico.cTribNac), cTribMun: dig(servico.cTribMun), cNBS: dig(servico.cNBS), descricao, obra, cLocPrestacao: dig(local) },
      valor, issRetido, pAliqIss: issRetido ? pIss : 0,
      ibscbs: c.ibscbs.ativo ? { cIndOp: c.ibscbs.cIndOp, cst: c.ibscbs.cst, cClassTrib: c.ibscbs.cClassTrib } : null,
    };
    let r;
    try { r = await chamar('nfse.emitir', { dps }); }
    catch (err) { return { ok: false, erros: [err.message].concat(semCerteza(err) ? ['Se a Receita chegou a receber, a nota não se perde: emita de novo com os mesmos dados, que o sistema recupera a que já existe em vez de fazer outra.'] : []) }; }
    // o número foi usado (deu certo, ou a Receita já tinha essa DPS): o próximo é outro
    const usado = r.ok || (r.erros || []).some((x) => /E0014|já processada|duplic/i.test(x));
    const avancar = () => salvarCfg({ emissor: Object.assign({}, cfg().emissor, { proxDps: Math.max(numero + 1, Number(cfg().emissor.proxDps) || 1) }) });
    if (r.ok) avancar();
    if (!r.ok && usado && r.idDps) {
      // a Receita já tem essa DPS: se for esta mesma nota (a conexão caiu depois do envio), recupera; se for outra, só pula o número
      let x = null, igual = null;
      try { x = await chamar('nfse.porDps', { ambiente: e.ambiente, idDps: r.idDps }); if (x && x.ok) igual = notas().some((n) => n.chave === x.chave) ? false : await mesmaNota(x.xmlGz, { valor, doc: tomador.doc, competencia, descricao }); } catch { /* sem resposta: igual continua null */ }
      // sem saber se é a mesma, o número não avança: avançar faria outra nota para o mesmo serviço
      if (igual === null) return { ok: false, erros: [`A Receita já tem a nota de número ${numero} da série ${dps.serie}, mas não deu para conferir se é esta. Nada novo foi emitido. Espere alguns minutos e emita de novo com os mesmos dados.`] };
      avancar();
      if (!igual && !notas().some((n) => n.chave === x.chave)) await guardarAchada(x, r.idDps, e.ambiente, dps.serie, numero);
      if (igual) {
        return { ok: true, chave: x.chave, numero: x.numero, idDps: r.idDps, xmlGz: x.xmlGz, serie: dps.serie, nDps: numero, alertas: ['A conexão tinha caído depois do envio: a nota foi recuperada na Receita, sem emitir outra.'] };
      }
      return { ok: false, erros: [`O número ${numero} da série ${dps.serie} já tinha sido usado em outra nota, que está em Notas fiscais. O próximo número já está reservado: confira a lista e, se esta ainda não saiu, emita de novo.`] };
    }
    return r.ok ? Object.assign(r, { serie: dps.serie, nDps: numero }) : { ok: false, erros: r.erros || ['Erro desconhecido.'] };
  }

  function modalNotaPronta(id, alertas) {
    const n = nota(id); if (!n) return;
    ui.abrirModal({
      titulo: `Nota fiscal nº ${n.numero || '-'} emitida`, sub: `${brl(n.valor)}${n.issRetido ? ` (${brl(liquido(n))} sem o ISS retido)` : ''} · ${esc(n.tomador.nome)}${n.ambiente === 'producao' ? '' : ' · teste, sem valor fiscal'}`,
      corpo: `<p class="small">Chave de acesso: <span class="cb-chave">${esc(n.chave)}</span></p>${(alertas || []).length ? `<p class="small muted">${alertas.map(esc).join('<br>')}</p>` : ''}`,
      botoes: [{ rot: 'Fechar' }, { rot: 'DANFSe', icone: 'nota', acao: () => imprimirDanfse(id) }, { rot: 'Enviar pelo WhatsApp', classe: 'primary', icone: 'compartilhar', acao: () => window.open(whatsNota(n), '_blank', 'noopener') }],
    });
  }
  const urlConsulta = (n) => (n.ambiente === 'producao' ? CONSULTA : CONSULTA_TESTE) + n.chave;
  /** O que o cliente paga: com ISS retido, o imposto fica com ele. */
  const liquido = (n) => r2((n.valor || 0) - (n.issRetido ? n.iss || 0 : 0));
  function whatsNota(n) {
    const t = `Olá! Segue a nota fiscal de serviço nº ${n.numero} de ${brl(n.valor)}${n.issRetido ? ` (ISS retido de ${brl(n.iss)}, valor a pagar ${brl(liquido(n))})` : ''}${n.descricao ? `, referente a ${n.descricao.split('\n')[0].slice(0, 120)}` : ''}.\n\nConsulta e PDF oficial:\n${urlConsulta(n)}\n\nSouza Engenharia`;
    return clientes.zap(n.clienteId, t);
  }
  async function cancelarNota(id) {
    const n = nota(id); if (!n) return;
    ui.abrirModal({
      titulo: `Cancelar a nota nº ${n.numero}?`, sub: `${brl(n.valor)} · ${esc(n.tomador.nome)}`,
      corpo: `<div class="grid2"><label class="f span2"><span>Motivo</span><select class="inp" name="cod"><option value="1">Erro na emissão</option><option value="2">Serviço não prestado</option><option value="9">Outros</option></select></label>
        <label class="f req span2"><span>Explique (mínimo 15 letras)</span><input class="inp" name="mot" maxlength="255"></label></div>
        <p class="small muted">O cancelamento vai para a Receita na hora e não dá para desfazer. Prazos e regras de cancelamento do município valem: se recusar, a mensagem diz o motivo.</p>`,
      botoes: [{ rot: 'Voltar' }, { rot: 'Cancelar a nota', classe: 'danger', acao: async (m) => {
        const mot = $('[name=mot]', m.el).value.trim();
        if (mot.length < 15) { $('[name=mot]', m.el).classList.add('erro'); ui.toast('Explique com pelo menos 15 letras.'); return; }
        const bt = $('.mf .danger', m.el); bt.disabled = true;
        try {
          const r = await chamar('nfse.cancelar', { ambiente: n.ambiente, chave: n.chave, cnpj: cfg().emissor.cnpj, motivo: mot, codigo: $('[name=cod]', m.el).value });
          if (!r.ok) throw new Error((r.erros || []).join('\n'));
          salvarNota(Object.assign(n, { situacao: 'cancelada', canceladaEm: r.em || new Date().toISOString(), motivoCanc: mot }));
          if (n.ref) { const x = parcelaDe(n.ref.sid, n.ref.pid); if (x && x.p.nfseId === id) ligarParcela(x.s.id, x.i, { nfseId: '' }); }
          m.fechar(); ui.toast('Nota cancelada.'); Sis.desenhar(true);
        } catch (e) { bt.disabled = false; ui.alerta({ titulo: 'A Receita não cancelou', msg: e.message }); }
      } }],
    });
  }

  /* ---------------- DANFSe (modelo da NT 008 v1.03, a partir do XML da nota) ---------------- */
  async function gunzip(b64) {
    const st = new Blob([b64Bytes(b64)]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new TextDecoder().decode(await new Response(st).arrayBuffer());
  }
  const xmlDe = (n) => (n.xmlGz ? gunzip(n.xmlGz) : Promise.resolve(''));
  const soTexto = (t) => String(t || '').replace(/&(amp|lt|gt|quot|apos|#\d+);/g, ' ').replace(/[&<>"']/g, ' ').normalize('NFD').replace(/[^0-9a-z]/gi, '').toLowerCase().slice(0, 300);
  /** Nota que está na Receita e não estava no sistema (a resposta se perdeu): entra na lista, sem ligar a nenhuma parcela. */
  async function guardarAchada(x, idDps, ambiente, serie, nDps) {
    let t = ''; try { t = await gunzip(x.xmlGz); } catch { return; }
    const g = (re) => (t.match(re) || [])[1] || '', un = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
    const doc = g(/<toma>[\s\S]*?<(?:CNPJ|CPF)>(\d+)</), valor = Number(g(/<vServ>([\d.]+)</)) || 0, pIss = Number(g(/<pAliq>([\d.]+)</)) || 0, issRetido = g(/<tpRetISSQN>(\d)</) === '2';
    const dono = notas().concat(boletos()).find((y) => y.clienteId && dig((y.tomador || y.pagador || {}).doc) === doc);
    salvarNota({ id: 'nf' + uid().slice(0, 10), chave: x.chave, numero: x.numero, idDps, serie, nDps, emitidaEm: g(/<dhProc>([^<]+)</) || new Date().toISOString(), competencia: g(/<dCompet>([^<]+)</),
      valor, issRetido, iss: issRetido ? r2(valor * pIss / 100) : 0, pIss, pSimples: Number(g(/<pTotTribSN>([\d.]+)</)) || 0, descricao: un(g(/<xDescServ>([^<]*)</)), servico: 'Recuperada da Receita', cTribNac: g(/<cTribNac>(\d+)</),
      tomador: { nome: un(g(/<toma>[\s\S]*?<xNome>([^<]*)</)), doc }, clienteId: dono ? dono.clienteId : '', ref: null, boletoId: '', ambiente, situacao: 'emitida', xmlGz: x.xmlGz || '' });
  }
  /** A nota que a Receita devolveu é a que se tentou emitir? Mesmo valor e mesmo tomador podem ser duas parcelas iguais:
      se a competência ou a descrição não batem, pergunta. Devolve null se não deu para ler ou se ficou sem resposta. */
  async function mesmaNota(xmlGz, { valor, doc, competencia, descricao }) {
    if (!xmlGz) return null;
    try {
      const x = await gunzip(xmlGz);
      const v = Number((x.match(/<vServ>([\d.]+)<\/vServ>/) || [])[1]);
      const t = ((x.match(/<toma>[\s\S]*?<(?:CNPJ|CPF)>(\d+)</) || [])[1]) || '';
      if (!(Math.abs(v - valor) < 0.005 && t === dig(doc))) return false;
      const comp = (x.match(/<dCompet>([^<]+)</) || [])[1] || competencia, des = (x.match(/<xDescServ>([^<]*)</) || [])[1];
      if (comp === competencia && (des === undefined || soTexto(des) === soTexto(descricao))) return true;
      const q = await ui.escolher({ titulo: 'A Receita já tem uma nota parecida', msg: `Mesmo cliente e mesmo valor (${brl(valor)}), competência ${dataBR(comp)}:\n"${String(des || '').slice(0, 200)}"\n\nÉ a nota que você está emitindo agora?`, opcoes: [{ v: 'sim', rot: 'É esta', primario: true }, { v: 'nao', rot: 'É outra nota' }] });
      return q === 'sim' ? true : q === 'nao' ? false : null;
    } catch { return null; }
  }
  const UFS = { 11: 'RO', 12: 'AC', 13: 'AM', 14: 'RR', 15: 'PA', 16: 'AP', 17: 'TO', 21: 'MA', 22: 'PI', 23: 'CE', 24: 'RN', 25: 'PB', 26: 'PE', 27: 'AL', 28: 'SE', 29: 'BA', 31: 'MG', 32: 'ES', 33: 'RJ', 35: 'SP', 41: 'PR', 42: 'SC', 43: 'RS', 50: 'MS', 51: 'MT', 52: 'GO', 53: 'DF' };
  /** DANFSe v2.1: o modelo é o do Anexo I da NT 008 v1.03. Disposição, fontes e cores são obrigatórias, e só entra o que está no XML: não pôr logo nem cor da Souza aqui. */
  function htmlDanfse({ g, no, dps, prest, toma, emit, n, ch, qr, homolog, dh, endTxt, cepFmt, razao }) {
    const val = no('valores'), ibs = no('IBSCBS', no('infNFSe')), ibsDps = no('IBSCBS', dps), interm = no('interm', dps), dest = no('dest', dps), obra = no('obra', dps);
    const corta = (t, k) => (t.length > k ? t.slice(0, k - 3).trimEnd() + '...' : t);
    const v = (x) => (x === '' || x == null ? '' : brl(Number(x)));
    const p = (x) => (x === '' || x == null ? '' : `${Number(x).toFixed(2).replace('.', ',')}%`);
    const soma = (...xs) => (xs.some((x) => x !== '') ? r2(xs.reduce((t, x) => t + (Number(x) || 0), 0)) : '');
    const junta = (...xs) => (xs.some(Boolean) ? xs.map((x) => x || '-').join(' / ') : '');
    const uf = (m) => UFS[String(m).slice(0, 2)] || '';
    // o XML traz só o código do município das pessoas: o nome sai dos municípios que ele cita e do cadastro do cliente
    const nomes = { [g('cLocEmi', dps)]: g('xLocEmi'), [g('cLocIncid')]: g('xLocIncid'), [g('cLocPrestacao', dps)]: g('xLocPrestacao') };
    const cad = ((fiscalDe(n.clienteId) || {}).end) || {}; if (cad.cMun && !nomes[cad.cMun]) nomes[cad.cMun] = cad.cidade;
    const cp = (rot, x, cls = '') => `<div class="dn-c ${cls}"><b>${esc(rot)}</b><span>${x === '' || x == null ? '-' : esc(x)}</span></div>`;
    const tit = (t) => `<div class="dn-c dn-t">${esc(t)}</div>`;
    const bloco = (h, cls = '') => `<div class="dn-b ${cls}">${h}</div>`;
    const vazio = (t) => `<div class="dn-b dn-vz">${esc(t)}</div>`;
    const pessoa = (t, x, { im = true, extra = '', e = null } = {}) => {
      const ender = e ? no('enderNac', e) : no('end', x), m = g('cMun', ender || x), doc = g('CNPJ', x) || g('CPF', x);
      return bloco(`${tit(t)}${cp('CNPJ / CPF / NIF', doc ? docFmt(doc) : g('NIF', x))}${im ? cp('Indicador Municipal (Inscrição)', g('IM', x) || (e ? g('IM', e) : '')) : '<div class="dn-c"></div>'}${cp('Telefone', foneFmt(g('fone', x) || (e ? g('fone', e) : '')))}
        ${cp('Nome / Nome Empresarial', corta(g('xNome', x) || (e ? g('xNome', e) || razao : ''), 80), 'dn-2')}${cp('Município / Sigla UF', junta(nomes[m], uf(m)))}${cp('Código IBGE / CEP', junta(m, cepFmt(g('CEP', ender || x))))}
        ${cp('Endereço', corta(ender ? endTxt(ender) : '', 80), 'dn-2')}${cp('E-mail', corta(g('email', x) || (e ? g('email', e) : ''), 80), 'dn-2')}${extra}`);
    };
    const sn = { 1: 'Não Optante', 2: 'Optante - Microempreendedor Individual (MEI)', 3: 'Optante - Microempresa ou Empresa de Pequeno Porte (ME/EPP)' }[g('opSimpNac', prest)];
    const regAp = { 1: 'Regime de apuração dos tributos federais e municipal pelo SN', 2: 'Regime de apuração dos tributos federais pelo SN e ISSQN por fora do SN', 3: 'Regime de apuração dos tributos federais e municipal por fora do SN' }[g('regApTribSN', prest)];
    const regEsp = { 0: 'Nenhum', 1: 'Ato Cooperado', 2: 'Estimativa', 3: 'Microempresa Municipal', 4: 'Notário ou Registrador', 5: 'Profissional Autônomo', 6: 'Sociedade de Profissionais', 9: 'Outros' }[g('regEspTrib', prest)];
    const tribIss = { 1: 'Operação tributável', 2: 'Imunidade', 3: 'Exportação de serviço', 4: 'Não Incidência' }[g('tribISSQN', dps)];
    const ret = { 1: 'Não Retido', 2: 'Retido pelo Tomador', 3: 'Retido pelo Intermediário' }[g('tpRetISSQN', dps)];
    const pc = g('tpRetPisCofins', dps), pcRet = pc === '1';
    const pcTxt = { 0: 'PIS/COFINS/CSLL Não Retidos', 1: 'PIS/COFINS Retidos', 2: 'PIS/COFINS Não Retidos', 3: 'PIS/COFINS/CSLL Retidos' }[pc] || pc;
    const linhas = g('xDescServ', dps).split('\n'), muitas = linhas.length > 16;
    const desc = corta(linhas.slice(0, 16).join('\n'), 1300) + (muitas ? '\n(...)' : '');
    const cTrib = `${g('cTribNac', dps).replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3')} / ${g('cTribMun', dps) || '-'}`;
    const nbs = g('cNBS', dps).replace(/^(\d)(\d{4})(\d{2})(\d{2})$/, '$1.$2.$3.$4');
    const inc = g('cLocIncid'), loc = g('cLocPrestacao', dps);
    const val0 = (t) => (val ? g(t, val) : '');
    const comp = [['Inf. Cont.', g('xInfComp', dps)], ['NFS-e Subst.', g('chSubstda', dps)], ['Doc. Ref.', g('docRef', dps)],
      ['Inf. Obra - Cód. Obra', obra ? g('cObra', obra) : ''], ['Inf. Obra - CIB', obra ? g('cCIB', obra) : ''], ['Inf. Obra - CEP', obra ? cepFmt(g('CEP', obra)) : ''], ['Insc. Imob.', obra ? g('inscImobFisc', obra) : ''],
      ['Doc. Tec.', g('idDocTec', dps)], ['Núm. Ped.', g('xPed', dps)], ['Inf. A. T. Mun.', g('xOutInf')]].filter((x) => x[1]).map(([r, x]) => `${r}: ${x.replace(/\s+/g, ' ')}`).join(' | ');
    const pTot = g('pTotTribSN', dps), ib = (t) => (ibs ? g(t, ibs) : '');
    const situ = { 100: 'NFS-e Gerada', 102: 'NFS-e de Decisão Judicial', 103: 'NFS-e Avulsa', 107: 'NFS-e MEI' }[g('cStat')] || g('cStat');
    return `<div class="dn">${n.situacao === 'cancelada' ? '<div class="dn-agua">CANCELADA</div>' : ''}
      <div class="dn-cab"><img src="${window.SOUZA_RAIZ || ''}img/nfse.png?v=${Sis.VERSAO}" alt="NFS-e, Nota Fiscal de Serviço eletrônica">
        <div class="dn-tit"><b>DANFSe v2.1</b><b>Documento Auxiliar da NFS-e</b>${homolog ? '<b class="dn-hom">NFS-e SEM VALIDADE JURÍDICA</b>' : ''}</div>
        <div class="dn-mun"><span>Município: ${esc(junta(g('xLocEmi'), uf(g('cLocEmi', dps))))}</span><small>Ambiente Gerador: ${esc({ 1: '1 - Prefeitura', 2: '2 - Sistema Nacional da NFS-e' }[g('ambGer')] || '-')}</small><small>Tipo de Ambiente: ${homolog ? '2 - Homologação' : '1 - Produção'}</small></div></div>
      <div class="dn-id"><div class="dn-g3">${cp('CHAVE DE ACESSO DA NFS-E', ch, 'dn-3')}
        ${cp('NÚMERO DA NFS-E', g('nNFSe'))}${cp('COMPETÊNCIA DA NFS-E', g('dCompet', dps) ? dataBR(g('dCompet', dps)) : '')}${cp('DATA E HORA DA EMISSÃO DA NFS-E', dh(g('dhProc')))}
        ${cp('NÚMERO DA DPS', g('nDPS', dps))}${cp('SÉRIE DA DPS', g('serie', dps))}${cp('DATA E HORA DA EMISSÃO DA DPS', dh(g('dhEmi', dps)))}
        ${cp('EMITENTE DA NFS-E', { 1: 'Prestador', 2: 'Tomador', 3: 'Intermediário' }[g('tpEmit', dps)], 'dn-s')}${cp('SITUAÇÃO DA NFS-E', situ)}${cp('FINALIDADE', g('finNFSe', dps) === '0' ? 'NFS-e regular' : g('finNFSe', dps))}</div>
        <div class="dn-qr">${qr}<small>A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e</small></div></div>
      ${pessoa('PRESTADOR / FORNECEDOR', prest, { e: emit, extra: `${cp('Simples Nacional na Data de Competência', sn)}${cp('Regime de Apuração Tributária pelo SN', regAp, 'dn-2')}${cp('Reg. Apur. Tributária pelo SN para IBS/CBS', '')}` })}
      ${toma ? pessoa('TOMADOR / ADQUIRENTE', toma) : vazio('TOMADOR/ADQUIRENTE DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
      ${dest ? pessoa('DESTINATÁRIO DA OPERAÇÃO', dest, { im: false }) : vazio(g('indDest', dps) === '0' ? 'O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO' : 'DESTINATÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
      ${interm ? pessoa('INTERMEDIÁRIO DA OPERAÇÃO', interm) : vazio('INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e')}
      ${bloco(`${tit('SERVIÇO PRESTADO')}${cp('Código de Tributação Nacional / Municipal', cTrib)}${cp('Código da NBS', nbs)}${cp('Local da Prestação / Sigla UF / País', `${g('xLocPrestacao') || '-'} / ${uf(loc) || '-'} / BR`)}
        <div class="dn-c dn-4"><span>${esc(corta(g('xTribMun') || g('xTribNac'), 170))}</span></div>${cp('Descrição do Serviço', desc, 'dn-4 dn-desc')}`, 'dn-cresce')}
      ${bloco(`${tit('TRIBUTAÇÃO MUNICIPAL (ISSQN)')}${cp('Tipo de Tributação do ISSQN', tribIss)}${cp('Município / Sigla UF / País de Incidência do ISSQN', inc ? `${g('xLocIncid') || '-'} / ${uf(inc)} / BR` : '', 'dn-2')}
        ${cp('Regime Especial de Tributação do ISSQN', regEsp)}${cp('Tipo de Imunidade do ISSQN', g('tpImunidade', dps))}${cp('Suspensão da Exigibilidade do ISSQN', g('tpSusp', dps))}${cp('Número Processo Suspensão', g('nProcesso', dps))}
        ${cp('BC ISSQN', v(val0('vBC')))}${cp('Alíquota Aplicada', p(val0('pAliqAplic')))}${cp('Retenção do ISSQN', ret)}${cp('ISSQN Apurado', v(val0('vISSQN')))}`)}
      ${bloco(`${tit('TRIBUTAÇÃO FEDERAL (EXCETO CBS)')}${cp('IRRF', v(g('vRetIRRF', dps)))}${cp('Contribuição Previdenciária - Retida', v(g('vRetCP', dps)))}${cp('Contribuições Sociais - Retidas', v(pcRet ? soma(g('vRetCSLL', dps), g('vPis', dps), g('vCofins', dps)) : g('vRetCSLL', dps)))}
        ${g('dCompet', dps) < '2027' ? `${cp('PIS - Débito Apuração Própria', v(pcRet ? 0 : g('vPis', dps)))}${cp('COFINS - Débito Apuração Própria', v(pcRet ? 0 : g('vCofins', dps)))}${cp('Descrição Contrib. Sociais - Retidas', pcTxt, 'dn-2')}` : ''}`)}
      ${bloco(`${tit('TRIBUTAÇÃO IBS / CBS')}${cp('CST / cClassTrib', ibsDps ? junta(g('CST', ibsDps), g('cClassTrib', ibsDps)) : '')}${cp('Indicador de Operação / Código IBGE Incidência / Município Incidência / Sigla UF', ibsDps ? junta(g('cIndOp', ibsDps), ib('cLocalidadeIncid'), ib('xLocalidadeIncid'), uf(ib('cLocalidadeIncid'))) : '', 'dn-2')}
        ${cp('Ajustes da Base de Cálculo', ibs ? v(Math.abs(soma(g('vDescIncond', dps), val0('vISSQN'), g('vPis', dps), g('vCofins', dps), ib('vCalcAjusteBCIBSCBS')) || 0)) : '')}${cp('Base de Cálculo Após Ajustes', v(ib('vBC')))}${cp('Red. Alíquota IBS / Red. Alíquota CBS', junta(p(ib('pRedAliqUF')), p(ib('pRedAliqMun')), p(ib('pRedAliqCBS'))))}${cp('Alíquota - IBS UF / IBS Mun', junta(p(ib('pIBSUF')), p(ib('pIBSMun'))))}
        ${cp('Alíq. Efetiva Municipal - IBS', p(ib('pAliqEfetMun')))}${cp('Valor Apurado Municipal - IBS', v(ib('vIBSMun')))}${cp('Alíq. Efetiva Estadual - IBS', p(ib('pAliqEfetUF')))}${cp('Valor Apurado Estadual - IBS', v(ib('vIBSUF')))}
        ${cp('Valor Total Apurado - IBS', v(ib('vIBSTot')))}${cp('Alíquota - CBS', p(ib('pCBS')))}${cp('Alíquota Efetiva - CBS', p(ib('pAliqEfetCBS')))}${cp('Valor Total Apurado - CBS', v(ib('vCBS')))}`)}
      ${g('opSimpNac', prest) === '1' ? '' : bloco(`${tit('SIMPLES NACIONAL')}${cp('Receita Bruta no Simples Nacional', '', 'dn-3')}`)}
      ${bloco(`${tit('VALOR TOTAL DA NFS-E')}${cp('Valor da Operação / Serviço', v(g('vServ', dps)))}${cp('Desconto Incondicionado', v(g('vDescIncond', dps)))}${cp('Desconto Condicionado', v(g('vDescCond', dps)))}
        ${cp('Total das Retenções (ISSQN / Federais)', v(val0('vTotalRet')))}${cp('Valor Líquido da NFS-e', v(val0('vLiq')))}${cp('Total do IBS/CBS', v(soma(ib('vIBSTot'), ib('vCBS'))))}${cp('Valor Líquido da NFS-e + IBS/CBS', v(ib('vTotNF') || val0('vLiq')), 'dn-s dn-forte')}`)}
      <div class="dn-b dn-inf"><div class="dn-c dn-t dn-4">INFORMAÇÕES COMPLEMENTARES</div><p>${comp ? esc(corta(comp, 2000)) + '<br>' : ''}Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: ${pTot ? `Alíquota no Simples Nacional: ${p(pTot)}` : 'Federais: - ; Estaduais: - ; Municipais: -'}</p></div>
    </div>`;
  }
  async function imprimirDanfse(id) {
    const n = nota(id); if (!n) return;
    const xml = await xmlDe(n);
    if (!xml) { window.open(urlConsulta(n), '_blank', 'noopener'); return; }
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    const g = (sel, base = doc) => { const e = base.getElementsByTagName(sel)[0]; return e ? e.textContent.trim() : ''; };
    const no = (sel, base = doc) => base.getElementsByTagName(sel)[0] || null;
    const dps = no('infDPS'), prest = no('prest', dps), toma = no('toma', dps), emit = no('emit');
    const c = cfg(), homolog = g('tpAmb', dps) === '2';
    const ch = (g('chaveAcesso') || (no('infNFSe') && no('infNFSe').getAttribute('Id') || '').replace(/^NFS/, '')) || n.chave;
    let qr = '';
    try { qr = window.Fiscal ? await window.Fiscal.qrSvg((homolog ? CONSULTA_TESTE : CONSULTA) + ch) : ''; } catch { /* sem QR */ }
    const dh = (s) => (s ? `${dataBR(s.slice(0, 10))} ${s.slice(11, 19)}` : '-');
    const endTxt = (base) => base ? [g('xLgr', base), g('nro', base), g('xCpl', base), g('xBairro', base)].filter(Boolean).join(', ') : '';
    const cepFmt = (c) => (/^\d{8}$/.test(c) ? `${c.slice(0, 5)}-${c.slice(5)}` : c);
    const pTot = g('pTotTribSN', dps);
    const html = htmlDanfse({ doc, g, no, dps, prest, toma, emit, n, ch, qr, homolog, dh, endTxt, cepFmt, razao: c.emissor.razao });
    // folha da Souza na frente: resumo com a marca; a DANFSe oficial (sem cor nem logo, NT 008) vem na página seguinte
    const ce = c.emissor, bId = n.boletoId || (n.ref && (parcelaDe(n.ref.sid, n.ref.pid) || { p: {} }).p.boletoId);
    const bol = bId && boleto(bId), bolOk = bol && !FIM.includes(bol.situacao) && bol.linha;
    const vServ = Number(g('vServ', dps)) || n.valor || 0, issRet = g('tpRetISSQN', dps) === '2' ? (Number(g('vISSQN')) || n.iss || 0) : 0;
    const vLiq = Number(g('vLiq')) || r2(vServ - issRet);
    const tomEnd = [endTxt(no('end', toma)), cepFmt(g('CEP', toma))].filter(Boolean).join(' · ');
    const codServ = `${g('cTribNac', dps).replace(/^(\d{2})(\d{2})(\d{2})$/, '$1.$2.$3')}${g('cTribMun', dps) ? ' / ' + g('cTribMun', dps) : ''}`;
    const folha = `<div class="bl bl-folha">
      <div class="bl-cab"><img src="${window.SOUZA_RAIZ || ''}img/logo.png?v=${Sis.VERSAO}" alt="Souza Engenharia">
        <div class="bl-emp"><b>${esc(g('xNome', emit) || ce.razao || '')}</b><br>CNPJ ${esc(docFmt(ce.cnpj))}${c.boleto.endereco ? `<br>${esc(c.boleto.endereco)}` : ''}<br>${esc([ce.fone ? foneFmt(ce.fone) : '', ce.email].filter(Boolean).join(' · '))}</div></div>
      <div class="bl-ola"><div><small>Nota fiscal de serviço${homolog ? ' · teste, sem validade jurídica' : ''}</small><h2 class="bl-nf">NFS-e nº ${esc(g('nNFSe') || n.numero || '-')}</h2>
          <p>Emitida em ${esc(dh(g('dhProc')).slice(0, 10))}${g('dCompet', dps) ? ` · Competência ${esc(dataBR(g('dCompet', dps)).slice(3))}` : ''}</p></div>
        <div class="bl-valor"><small>Valor a receber</small><strong>${esc(brl(vLiq))}</strong>${bolOk ? `<small>Boleto vence em</small><span>${esc(dataBR(bol.vencimento))}</span>` : ''}</div></div>
      <div class="bl-sec"><i>Tomador do serviço</i><b>${esc(g('xNome', toma))}</b><p>${esc([docFmt(g('CNPJ', toma) || g('CPF', toma)), tomEnd].filter(Boolean).join(' · '))}</p></div>
      <div class="bl-sec"><i>Serviço prestado</i><b>${esc(g('xDescServ', dps).split('\n')[0].slice(0, 160))}</b><p>Código ${esc(codServ)}${g('xTribNac') ? ' · ' + esc(g('xTribNac')) : ''}</p></div>
      <table class="bl-itens"><thead><tr><th>Valores</th><th></th></tr></thead><tbody>
        <tr><td>Valor do serviço</td><td>${esc(brl(vServ))}</td></tr>
        ${issRet ? `<tr><td>ISS retido pelo tomador${g('pAliqAplic') ? ` (${esc(pctBR(g('pAliqAplic')))})` : ''}</td><td>- ${esc(brl(issRet))}</td></tr>` : ''}
        <tr class="bl-tot"><td>Valor líquido a pagar</td><td class="bl-rubi">${esc(brl(vLiq))}</td></tr></tbody></table>
      ${pTot ? `<p class="bl-mini">Simples Nacional: tributos aproximados de ${esc(Number(pTot).toFixed(2).replace('.', ','))}% (Lei 12.741/2012).${issRet ? ' O tomador recolhe o ISS retido ao município.' : ''}</p>` : ''}
      <div class="bl-dois">
        <div class="bl-card"><h3>Como pagar</h3>${bolOk
          ? `<p>Boleto com Pix do Banco Inter, vencimento ${esc(dataBR(bol.vencimento))}. O boleto segue junto.</p><div class="bl-cod">${esc(linhaFmt(bol.linha))}</div>`
          : `<p>Conforme o combinado em contrato. Dúvidas: ${esc(ce.fone ? foneFmt(ce.fone) : '')}.</p>`}</div>
        <div class="bl-card bl-cons">${qr ? `<div class="bl-qr">${qr}</div>` : ''}<div><h3>Consulte a nota</h3><p>Leia o código para abrir a nota no portal nacional da NFS-e.</p><div class="bl-chave">${esc(ch)}</div></div></div></div>
      <p class="bl-mini">A nota fiscal oficial (DANFSe) está na página seguinte. Esta folha é um resumo e não substitui a nota.</p>
    </div><div class="bl-quebra"></div>`;
    window.ObraPainel.imprimir(folha + html, { titulo: `NFS-e ${n.numero} - ${n.tomador.nome}`.replace(/[\\/:*?"<>|]/g, '-'), rodape: `NFS-e nº ${n.numero} · chave ${ch}`, margem: '8mm 8mm 10mm 8mm', extra: '@page danfse{size:A4 portrait;margin:2mm;@bottom-center{content:none}@bottom-right{content:none}}' });
  }
  async function baixarXml(id) {
    const n = nota(id); if (!n) return;
    const xml = await xmlDe(n);
    if (!xml) { ui.toast('Esta nota está sem o XML guardado.'); return; }
    baixar(new TextEncoder().encode(xml), `NFS-e ${n.numero} - ${n.chave}.xml`, 'application/xml');
  }

  /* ---------------- arquivos ---------------- */
  function b64Bytes(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function baixar(bytes, nome, tipo) {
    const url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    const a = document.createElement('a'); a.href = url; a.download = nome.replace(/[\\/:*?"<>|]/g, '-');
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  /** ZIP simples (sem compressão), suficiente para mandar os XMLs ao contador. */
  function zip(arquivos) {
    const enc = new TextEncoder(), tab = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; tab[n] = c >>> 0; }
    const crc = (u) => { let c = 0xffffffff; for (let i = 0; i < u.length; i++) c = tab[(c ^ u[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const partes = [], central = [];
    let off = 0;
    const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)), dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate());
    for (const f of arquivos) {
      const nome = enc.encode(f.nome), dados = typeof f.dados === 'string' ? enc.encode(f.dados) : f.dados, c = crc(dados);
      const loc = new DataView(new ArrayBuffer(30));
      [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x0800, 2], [8, 0, 2], [10, dt, 2], [12, dd, 2], [14, c, 4], [18, dados.length, 4], [22, dados.length, 4], [26, nome.length, 2], [28, 0, 2]]
        .forEach(([o, v, t]) => (t === 4 ? loc.setUint32(o, v, true) : loc.setUint16(o, v, true)));
      partes.push(new Uint8Array(loc.buffer), nome, dados);
      const cen = new DataView(new ArrayBuffer(46));
      [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x0800, 2], [10, 0, 2], [12, dt, 2], [14, dd, 2], [16, c, 4], [20, dados.length, 4], [24, dados.length, 4], [28, nome.length, 2], [30, 0, 2], [32, 0, 2], [34, 0, 2], [36, 0, 2], [38, 0, 4], [42, off, 4]]
        .forEach(([o, v, t]) => (t === 4 ? cen.setUint32(o, v, true) : cen.setUint16(o, v, true)));
      central.push(new Uint8Array(cen.buffer), nome);
      off += 30 + nome.length + dados.length;
    }
    const tamC = central.reduce((t, p) => t + p.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    [[0, 0x06054b50, 4], [4, 0, 2], [6, 0, 2], [8, arquivos.length, 2], [10, arquivos.length, 2], [12, tamC, 4], [16, off, 4], [20, 0, 2]]
      .forEach(([o, v, t]) => (t === 4 ? fim.setUint32(o, v, true) : fim.setUint16(o, v, true)));
    return new Blob(partes.concat(central, [new Uint8Array(fim.buffer)]), { type: 'application/zip' });
  }
  /** Notas do mês para o contador: planilha (CSV) e os XMLs num ZIP. */
  async function exportarMes(mes) {
    const ns = notas().filter((n) => n.ambiente === 'producao' && String(n.competencia || n.emitidaEm || '').slice(0, 7) === mes);
    if (!ns.length) { ui.toast('Nenhuma nota de produção nessa competência.'); return; }
    const csvCel = (x) => `"${String(x == null ? '' : x).replace(/"/g, '""')}"`;
    const linhas = [['Número', 'Emissão', 'Competência', 'Tomador', 'CPF/CNPJ', 'Serviço', 'Código', 'Valor', 'Situação', 'Chave de acesso'].map(csvCel).join(';')]
      .concat(ns.map((n) => [n.numero, dataBR(String(n.emitidaEm).slice(0, 10)), dataBR(n.competencia), n.tomador.nome, docFmt(n.tomador.doc), n.servico, n.cTribNac, r2(n.valor).toFixed(2).replace('.', ','), n.situacao === 'cancelada' ? 'Cancelada' : 'Emitida', `'${n.chave}`].map(csvCel).join(';')));
    const total = ns.filter((n) => n.situacao !== 'cancelada').reduce((t, n) => t + n.valor, 0);
    linhas.push(['', '', '', '', '', '', 'Total', r2(total).toFixed(2).replace('.', ','), '', ''].map(csvCel).join(';'));
    const arqs = [{ nome: `Notas ${mes}.csv`, dados: '\ufeff' + linhas.join('\r\n') }];
    for (const n of ns) { const x = await xmlDe(n); if (x) arqs.push({ nome: `XML/NFS-e ${n.numero} - ${n.chave}.xml`, dados: x }); }
    const blob = zip(arqs);
    baixar(new Uint8Array(await blob.arrayBuffer()), `Souza Engenharia - NFS-e ${mes}.zip`, 'application/zip');
  }

  /* ---------------- certificado: preparar o texto para o Supabase ---------------- */
  let _forge = null;
  function forge() {
    if (window.forge) return Promise.resolve(window.forge);
    if (!_forge) _forge = new Promise((ok, erro) => { const s = document.createElement('script'); s.src = 'js/lib/forge-1.4.5.min.js'; s.onload = () => ok(window.forge); s.onerror = () => { _forge = null; erro(new Error('Sem a biblioteca do certificado (confira a internet).')); }; document.head.appendChild(s); });
    return _forge;
  }
  async function lerPfx(arquivo, senha) {
    const fg = await forge();
    const bytes = new Uint8Array(await arquivo.arrayBuffer());
    let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    let p12;
    try { p12 = fg.pkcs12.pkcs12FromAsn1(fg.asn1.fromDer(bin), false, senha); }
    catch { throw new Error('Não abriu: a senha está errada ou o arquivo não é um .pfx.'); }
    const kb = (p12.getBags({ bagType: fg.pki.oids.pkcs8ShroudedKeyBag })[fg.pki.oids.pkcs8ShroudedKeyBag] || [])[0] || (p12.getBags({ bagType: fg.pki.oids.keyBag })[fg.pki.oids.keyBag] || [])[0];
    if (!kb || !kb.key) throw new Error('O arquivo não tem a chave privada. Exporte o certificado com a chave.');
    const certs = (p12.getBags({ bagType: fg.pki.oids.certBag })[fg.pki.oids.certBag] || []).map((b) => b.cert).filter(Boolean);
    const t = certs.find((c) => c.publicKey.n && c.publicKey.n.toString(16) === kb.key.n.toString(16));
    if (!t) throw new Error('O certificado do titular não está no arquivo.');
    const cn = String((t.subject.getField('CN') || {}).value || '');
    return { titular: cn.replace(/:\d{14}$/, ''), cnpj: (cn.match(/:(\d{14})$/) || [])[1] || '', validade: t.validity.notAfter.toISOString().slice(0, 10), b64: btoa(bin) };
  }

  /* ---------------- telas ---------------- */
  const est = { aba: 'receber', rec: '', filtro: 'abertos', mes: hojeISO().slice(0, 7), teste: null };
  const chip = (s) => `<span class="chip ${s.cls}">${esc(s.rot)}</span>`;
  const bti = (a, ic, rot, extra = '') => `<button class="btn icon sm" data-a="${a}" ${extra} aria-label="${esc(rot)}" title="${esc(rot)}">${icone(ic)}</button>`;

  function linhaBoleto(b) {
    const s = sitBoleto(b), cli = clientes.nome(b.clienteId) || (b.pagador && b.pagador.nome) || '';
    const nf = notaDaCobranca(b.ref, b.id);
    return `<li class="cb-li"><div class="cb-li-t"><b>${esc(cli)}</b><small>${esc(b.descricao || refTexto(b.ref) || 'Boleto avulso')} · ${esc(s.txt)}${nf ? ` · NF ${esc(nf.numero)}` : ''}</small></div>
      <span class="cb-v">${brl(b.valor)}</span>${chip(s)}
      <span class="cb-acs">${b.linha && abertoB(b) ? bti('cb-b-linha', 'copiar', 'Copiar linha digitável', `data-id="${b.id}"`) : ''}${b.codigo && !FIM.includes(b.situacao) ? bti('cb-b-pdf', 'imprimir', 'Boleto com a marca da Souza', `data-id="${b.id}"`) : ''}
        ${abertoB(b) ? `<a class="btn icon sm" href="${esc(whatsBoleto(b))}" target="_blank" rel="noopener" aria-label="Enviar pelo WhatsApp" title="Enviar pelo WhatsApp">${icone('compartilhar')}</a>` : ''}
        ${pagoB(b) && !nf ? `<button class="btn sm" data-a="cb-b-nota" data-id="${b.id}">${icone('nota')}Emitir nota</button>` : ''}
        ${abertoB(b) ? bti('cb-b-ver', 'pix', 'Ver linha e Pix', `data-id="${b.id}"`) + `<button type="button" class="btn sm" data-a="cb-b-cancelar" data-id="${b.id}">Cancelar</button>` : ''}</span></li>`;
  }
  function linhaNota(n) {
    const s = sitNota(n), cli = clientes.nome(n.clienteId) || n.tomador.nome;
    return `<li class="cb-li ${n.situacao === 'cancelada' ? 'cb-off' : ''}"><span class="cb-n">nº ${esc(n.numero || '-')}</span><div class="cb-li-t"><b>${esc(cli)}</b><small>${esc(dataBR(String(n.emitidaEm).slice(0, 10)))} · ${esc(n.servico || '')}${n.ref ? ` · ${esc(refTexto(n.ref))}` : ''}</small></div>
      <span class="cb-v">${brl(n.valor)}</span>${chip(s)}
      <span class="cb-acs">${bti('cb-n-danfse', 'imprimir', 'DANFSe para imprimir', `data-id="${n.id}"`)}${bti('cb-n-xml', 'baixar', 'Baixar o XML', `data-id="${n.id}"`)}
        ${n.situacao !== 'cancelada' ? `<a class="btn icon sm" href="${esc(whatsNota(n))}" target="_blank" rel="noopener" aria-label="Enviar pelo WhatsApp" title="Enviar pelo WhatsApp">${icone('compartilhar')}</a>${bti('cb-n-cancelar', 'lixo', 'Cancelar a nota', `data-id="${n.id}"`)}` : ''}</span></li>`;
  }

  /* ---------------- a receber: as parcelas de todos os contratos, mês a mês ---------------- */
  /** Todas as parcelas dos contratos fechados, com o serviço e a posição. */
  const parcelasTodas = store.memo([T], () => (Sis.comercial ? Sis.comercial.servicos() : []).filter((s) => s.etapa === 'aprovado' && s.contrato && !s.contrato.pendente)
    .flatMap((s) => (s.contrato.parcelas || []).map((p, i) => ({ s, p, i }))));
  const mesDe = (iso) => String(iso || '').slice(0, 7);
  const maisMes = (m, n) => { const [a, b] = m.split('-').map(Number), x = new Date(a, b - 1 + n, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  const recebido = (p) => Sis.comercial.recebidoDe(p);
  function linhaParcela({ s, p, i }) {
    const hoje = hojeISO(), atras = !p.pago && p.venc && p.venc < hoje, n = p.nfseId && nota(p.nfseId), temNota = n && n.situacao !== 'cancelada';
    return `<li class="cb-r ${p.pago ? 'pago' : atras ? 'atras' : ''}">${p.pago ? `<span class="ck on" aria-hidden="true">${icone('check')}</span>` : `<button class="ck" data-a="ini-parcela" data-id="${esc(s.id)}" data-i="${i}" title="Marcar como recebida" aria-label="Marcar como recebida">${icone('check')}</button>`}
      <a class="cb-r-t ini-abre" href="#/clientes/ficha/${esc(s.clienteId)}"><b class="tit">${esc(clientes.nome(s.clienteId) || 'Sem cliente')}</b><small>${esc([p.desc, s.tipo].filter(Boolean).join(' · '))}</small></a>
      <span class="cb-r-d">${p.pago ? `Recebido em ${dataBR(p.dataPago)}` : p.venc ? `${atras ? 'Venceu' : 'Vence'} em ${dataBR(p.venc)}` : 'Sem data'}</span>
      <span class="cb-r-a">${p.pago ? (temNota ? `<button type="button" class="btn sm ghost" data-a="cb-p-vern" data-id="${esc(n.id)}">${icone('nota')}NF nº ${esc(n.numero)}</button>` : `<button type="button" class="btn sm ghost" data-a="cb-p-nota" data-sid="${esc(s.id)}" data-i="${i}">${icone('nota')}Emitir nota</button>`)
        : `${p.venc ? '' : `<button type="button" class="btn sm" data-a="ini-venc" data-id="${esc(s.id)}" data-i="${i}">Pôr vencimento</button>`}${acoesParcela(s.id, i)}${atras ? `<button type="button" class="btn sm" data-a="ini-cobrar" data-id="${esc(s.id)}" data-i="${i}" title="WhatsApp com a cobrança pronta">${icone('balao')}Cobrar</button>` : ''}`}</span>
      <b class="cb-r-v n">${brl(p.pago ? recebido(p) : p.valor)}</b></li>`;
  }
  function telaReceber() {
    const hoje = hojeISO(), atual = mesDe(hoje), l = parcelasTodas(), abertas = l.filter((x) => !x.p.pago), pagas = l.filter((x) => x.p.pago);
    const venc = abertas.filter((x) => x.p.venc && x.p.venc < hoje), sem = abertas.filter((x) => !x.p.venc);
    const soma = (a, f = (x) => Number(x.p.valor) || 0) => a.reduce((t, x) => t + f(x), 0), somaRec = (a) => soma(a, (x) => recebido(x.p));
    // meses: dois para trás (o que entrou) e até um ano à frente (o que vai entrar)
    const ult = abertas.map((x) => mesDe(x.p.venc)).filter(Boolean).sort().pop() || atual, meses = [];
    for (let m = maisMes(atual, -2); meses.length < 15 && (m <= ult || m <= maisMes(atual, 3)); m = maisMes(m, 1)) meses.push(m);
    if (!est.rec || (est.rec !== 'venc' && est.rec !== 'sem' && !meses.includes(est.rec))) est.rec = atual;
    const doMes = (m) => abertas.filter((x) => mesDe(x.p.venc) === m), noMes = (m) => pagas.filter((x) => mesDe(x.p.dataPago) === m);
    const vals = meses.map((m) => (m < atual ? somaRec(noMes(m)) : soma(doMes(m)))), max = Math.max(1, ...vals);
    const chip = (k, rot, v, cls = '', pct = 0) => `<button type="button" class="cb-m ${cls} ${est.rec === k ? 'on' : ''}" data-a="cb-rec" data-v="${k}" aria-pressed="${est.rec === k}"><span>${rot}</span><b>${Sis.util.brl0(v)}</b><i style="width:${Math.round(pct * 100)}%"></i></button>`;
    const nomeM = (m) => { const [a, b] = m.split('-'); return `${MESES_LONGOS[+b - 1].slice(0, 3)}${a !== atual.slice(0, 4) ? ' ' + a.slice(2) : ''}`; };
    const porVenc = (a, b) => String(a.p.venc || '9').localeCompare(String(b.p.venc || '9')), porPago = (a, b) => String(b.p.dataPago).localeCompare(String(a.p.dataPago));
    const grupo = (rot, a, tot, cls = '') => (a.length ? `<div class="cb-rg ${cls}"><h4>${rot}<span class="n">${brl(tot)}</span></h4><ul class="cb-rl">${a.map(linhaParcela).join('')}</ul></div>` : '');
    const m = est.rec, mes = m !== 'venc' && m !== 'sem';
    let corpo;
    if (m === 'venc') corpo = grupo(`${venc.length} ${venc.length === 1 ? 'parcela vencida' : 'parcelas vencidas'}`, venc.sort(porVenc), soma(venc), 'ruim');
    else if (m === 'sem') corpo = grupo('Sem data de vencimento (na entrega ou a combinar)', sem, soma(sem));
    else {
      const antes = m === atual ? venc.filter((x) => mesDe(x.p.venc) < atual).sort(porVenc) : [], ab = doMes(m).sort(porVenc), pg = noMes(m).sort(porPago);
      corpo = grupo('Vencidas dos meses anteriores', antes, soma(antes), 'ruim') + grupo(`A receber em ${mesNome(m)}`, ab, soma(ab)) + grupo(`Recebido em ${mesNome(m)}`, pg, somaRec(pg), 'ok');
    }
    return `<div class="cb-meses" role="group" aria-label="Período">${venc.length ? chip('venc', 'Vencidas', soma(venc), 'ruim') : ''}${meses.map((x, k) => chip(x, nomeM(x), vals[k], x < atual ? 'passou' : x === atual ? 'atual' : '', vals[k] / max)).join('')}${sem.length ? chip('sem', 'Sem data', soma(sem)) : ''}</div>
      <section class="card cb-rec">${corpo || `<div class="empty">${mes ? `Nada a receber em ${esc(mesNome(m))}.` : 'Nada aqui.'} As parcelas vêm dos contratos registrados em Clientes.</div>`}</section>`;
  }
  A['cb-rec'] = (b) => { est.rec = b.dataset.v; Sis.desenhar(true); };
  /** Última conferência automática (a função do Supabase roda de hora em hora, mesmo com o portal fechado). */
  function txtRotina() {
    const r = store.get(T, 'baixa-auto'), d = r && r.dados; if (!d || !d.em) return '';
    const q = new Date(d.em), parada = Date.now() - q > 3 * 3600000, erro = (d.erros || [])[0];
    const quando = `${dataBR(isoData(q))} às ${String(q.getHours()).padStart(2, '0')}:${String(q.getMinutes()).padStart(2, '0')}`;
    return `<p class="small ${parada || erro ? 'cb-teste ruim' : 'muted'}">${parada ? `A conferência automática não roda desde ${quando}.` : `Conferido no banco em ${quando}.`}${erro ? ` ${esc(erro)}` : ''}</p>`;
  }
  function telaBoletos() {
    const bs = boletos(), hoje = hojeISO(), mes = hoje.slice(0, 7);
    const aRec = bs.filter((b) => abertoB(b) && !vencidoB(b)), venc = bs.filter(vencidoB), pagosMes = bs.filter((b) => pagoB(b) && String(b.dataSituacao).slice(0, 7) === mes);
    const soma = (l, k = 'valor') => l.reduce((t, b) => t + (Number(b[k]) || Number(b.valor) || 0), 0);
    const lista = est.filtro === 'abertos' ? bs.filter(abertoB) : est.filtro === 'pagos' ? bs.filter(pagoB) : bs;
    return `<div class="cb-kpis"><div><span>A receber</span><b>${brl(soma(aRec))}</b><small>${aRec.length} ${aRec.length === 1 ? 'boleto' : 'boletos'}</small></div>
        <div class="${venc.length ? 'cb-ruim' : ''}"><span>Vencidos</span><b>${brl(soma(venc))}</b><small>${venc.length} ${venc.length === 1 ? 'boleto' : 'boletos'}</small></div>
        <div><span>Recebido no mês</span><b>${brl(soma(pagosMes, 'valorRecebido'))}</b><small>${pagosMes.length} ${pagosMes.length === 1 ? 'boleto pago' : 'boletos pagos'}</small></div></div>
      <section class="card"><div class="hd"><div class="seg">${[['abertos', 'Em aberto'], ['pagos', 'Pagos'], ['todos', 'Todos']].map(([k, r]) => `<button class="${est.filtro === k ? 'on' : ''}" data-a="cb-filtro" data-v="${k}">${r}</button>`).join('')}</div>
        ${txtRotina()}<div class="actions">${bs.some(abertoB) ? `<button class="btn sm ghost" data-a="cb-sinc">${icone('atualizar')}Conferir pagamentos</button>` : ''}</div></div>
        ${lista.length ? `<ul class="cb-lista">${lista.map(linhaBoleto).join('')}</ul>` : `<div class="empty">${est.filtro === 'abertos' ? 'Nenhum boleto em aberto.' : 'Nenhum boleto aqui.'} Emita pelo botão Novo boleto ou pela parcela do contrato, em Clientes.</div>`}</section>`;
  }
  function telaNotas() {
    const ns = notas(), mes = est.mes;
    const doMes = ns.filter((n) => String(n.competencia || n.emitidaEm || '').slice(0, 7) === mes);
    const prod = doMes.filter((n) => n.ambiente === 'producao' && n.situacao !== 'cancelada');
    return `<section class="card"><div class="hd"><div><h3>Notas de ${esc(mesNome(mes))}</h3><p>${prod.length} ${prod.length === 1 ? 'nota emitida' : 'notas emitidas'} · ${brl(prod.reduce((t, n) => t + n.valor, 0))}</p></div>
        <div class="actions"><input class="inp sm" type="month" data-q="mes" value="${esc(mes)}" aria-label="Competência"><button class="btn sm" data-a="cb-exportar">${icone('baixar')}Para o contador</button></div></div>
        ${doMes.length ? `<ul class="cb-lista">${doMes.map(linhaNota).join('')}</ul>` : '<div class="empty">Nenhuma nota nessa competência.</div>'}</section>`;
  }
  const mesNome = (m) => { const [a, b] = m.split('-'); return `${MESES_LONGOS[Number(b) - 1] || b} de ${a}`; };

  function telaConfig() {
    const c = cfg(), e = c.emissor, t = est.teste;
    const srv = (s, i) => `<div class="cb-srv" data-i="${i}"><input class="inp" data-k="nome" value="${esc(s.nome)}" placeholder="Nome do serviço"><input class="inp" data-k="cTribNac" value="${esc(s.cTribNac)}" placeholder="Cód. nacional (6 números)" inputmode="numeric" maxlength="6"><input class="inp" data-k="cTribMun" value="${esc(s.cTribMun || '')}" placeholder="Cód. municipal (ex.: 178)" inputmode="numeric" maxlength="3">
      <input class="inp" data-k="cNBS" value="${esc(s.cNBS || '')}" placeholder="NBS (9 números, opcional)" inputmode="numeric" maxlength="9"><input class="inp cb-srv-d" data-k="descricao" value="${esc(s.descricao || '')}" placeholder="Início da descrição na nota">
      <label class="chk"><input type="checkbox" data-k="obra" ${s.obra ? 'checked' : ''}><span>Pede o endereço da obra</span></label>${bti('cb-srv-tirar', 'lixo', 'Tirar este serviço', `data-i="${i}"`)}</div>`;
    return `<section class="card"><div class="hd"><div><h3>Certificado e conexão</h3><p>O certificado e as chaves do banco ficam só nos segredos da função do Supabase.</p></div><div class="actions"><button class="btn sm" data-a="cb-testar">${icone('atualizar')}Testar conexão</button></div></div>
        <div class="bd"><div data-q="conexao">${t ? htmlTeste(t) + htmlProximo(t) : CONFERINDO}</div>
          <details class="cb-prep" ${est.prepAberto ? 'open' : ''}><summary>Preparar o certificado e-CNPJ A1 para o Supabase</summary>
            <p class="small">Escolha o arquivo .pfx e digite a senha. O arquivo é lido só neste aparelho: nada vai para o servidor. Sai o texto para colar no segredo <b>NFSE_PFX_B64</b>; a senha vai no segredo <b>NFSE_PFX_SENHA</b>.</p>
            <div class="grid2"><label class="f"><span>Arquivo .pfx${est.pfxArq ? `: ${esc(est.pfxArq.name)}` : ''}</span><input class="inp" type="file" accept=".pfx,.p12" data-q="pfx"></label><label class="f"><span>Senha do certificado</span><input class="inp" type="password" data-q="pfxsenha" autocomplete="off"></label></div>
            <div class="actions"><button class="btn sm" data-a="cb-pfx">Conferir e preparar</button></div><div data-q="pfxres">${est.pfxHtml || ''}</div></details></div></section>
      <section class="card"><div class="hd"><div><h3>Emissor da nota</h3><p>Simples Nacional, NFS-e pelo Emissor Nacional (Salvador obriga desde 01/11/2026).</p></div></div><div class="bd" data-q="emissor">
        <div class="cb-amb"><label class="chk"><input type="radio" name="amb" value="homologacao" ${producao(c) ? '' : 'checked'}><span><b>Homologação</b> (teste, sem valor fiscal)</span></label>
          <label class="chk"><input type="radio" name="amb" value="producao" ${producao(c) ? 'checked' : ''}><span><b>Produção</b> (nota de verdade)</span></label></div>
        <dl class="kv" style="margin:12px 0"><dt>Empresa</dt><dd>${esc(e.razao)}</dd><dt>CNPJ</dt><dd>${esc(docFmt(e.cnpj))}</dd><dt>Contato</dt><dd>${esc([e.fone ? foneFmt(e.fone) : '', e.email].filter(Boolean).join(' · '))}</dd><dt>Endereço no boleto</dt><dd>${esc(c.boleto.endereco)}</dd></dl>
        <p class="small muted">Vêm do cadastro da empresa. <a href="#/configuracoes/empresa">Mudar em Configurações</a></p>
        <div class="grid2">
          <label class="f req"><span>Código IBGE do município</span><input class="inp" name="cMun" inputmode="numeric" maxlength="7" value="${esc(e.cMun)}"></label>
          <label class="f"><span>Regime de apuração</span><select class="inp" name="regApTribSN"><option value="1" ${e.regApTribSN === '1' ? 'selected' : ''}>Federais e ISS pelo Simples</option><option value="2" ${e.regApTribSN === '2' ? 'selected' : ''}>Federais pelo Simples, ISS por fora</option><option value="3" ${e.regApTribSN === '3' ? 'selected' : ''}>Federais e ISS por fora</option></select></label>
          <label class="f req"><span>Alíquota do Simples, total (%)</span><input class="inp" name="pTotTribSN" inputmode="decimal" value="${esc(String(e.pTotTribSN || '').replace('.', ','))}" placeholder="Ex.: 8,05"></label>
          <label class="f"><span>ISS dentro do Simples (%)</span><input class="inp" name="pIssSN" inputmode="decimal" value="${esc(String(e.pIssSN || '').replace('.', ','))}" placeholder="Ex.: 3,23"></label>
          <label class="f"><span>Série da DPS</span><input class="inp" name="serie" inputmode="numeric" maxlength="5" value="${esc(e.serie)}"></label><label class="f"><span>Próximo número da DPS</span><input class="inp" name="proxDps" inputmode="numeric" value="${esc(String(e.proxDps))}"></label></div>
        <p class="small muted">A alíquota total sai em toda nota. A do ISS só vai quando o cliente retém o ISS (sem retenção, a Receita recusa). As duas mudam com o faturamento: atualize quando o contador avisar.</p>
        <p class="small muted">Use uma série só para o sistema (ex.: 70), diferente da usada no site do Emissor Nacional, para os números não se cruzarem.</p></div></section>
      <section class="card"><div class="hd"><div><h3>Serviços</h3><p>Os códigos saem na nota. Confirme com o contador o código de tributação nacional (6 números) e a NBS de cada um.</p></div><div class="actions"><button class="btn sm" data-a="cb-srv-mais">${icone('mais')}Serviço</button></div></div>
        <div class="bd" data-q="srvs">${c.servicos.map(srv).join('')}</div></section>
      <section class="card"><div class="hd"><div><h3>IBS e CBS</h3><p>Grupo da reforma tributária. Ative só se o contador pedir; ele passa os códigos.</p></div></div><div class="bd" data-q="ibs">
        <label class="chk"><input type="checkbox" name="ibsAtivo" ${c.ibscbs.ativo ? 'checked' : ''}><span>Informar o grupo IBS/CBS na nota</span></label>
        <div class="grid3"><label class="f"><span>Indicador da operação (cIndOp)</span><input class="inp" name="cIndOp" value="${esc(c.ibscbs.cIndOp)}" inputmode="numeric" maxlength="6"></label>
          <label class="f"><span>CST</span><input class="inp" name="cst" value="${esc(c.ibscbs.cst)}" inputmode="numeric" maxlength="3"></label><label class="f"><span>Classificação (cClassTrib)</span><input class="inp" name="cClassTrib" value="${esc(c.ibscbs.cClassTrib)}" inputmode="numeric" maxlength="6"></label></div></div></section>
      <section class="card"><div class="hd"><div><h3>Boleto</h3><p>Banco Inter: boleto com Pix, cobrado depois do vencimento com multa e juros.</p></div></div><div class="bd" data-q="bol">
        <div class="grid3"><label class="f"><span>Multa (%)</span><input class="inp" name="multa" inputmode="decimal" value="${esc(String(c.boleto.multa).replace('.', ','))}"></label>
          <label class="f"><span>Juros ao mês (%)</span><input class="inp" name="juros" inputmode="decimal" value="${esc(String(c.boleto.juros).replace('.', ','))}"></label>
          <label class="f"><span>Vencimento padrão (dias)</span><input class="inp" name="prazo" inputmode="numeric" value="${esc(String(c.boleto.prazo))}"></label>
          <label class="f"><span>Baixa automática após vencer (dias)</span><input class="inp" name="diasAgenda" inputmode="numeric" value="${esc(String(c.boleto.diasAgenda))}"></label>
          <label class="f span2"><span>Mensagem no boleto</span><input class="inp" name="mensagem" maxlength="78" value="${esc(c.boleto.mensagem)}"></label>
          <label class="f"><span>Agência / código do beneficiário (Inter)</span><input class="inp" name="bconta" value="${esc(c.boleto.conta || '')}" placeholder="0001 / número da conta"></label></div></div></section>
      <div class="actions cb-salvar"><button class="btn primary" data-a="cb-cfg-salvar">${icone('check')}Salvar configuração</button></div>`;
  }
  function htmlTeste(t) {
    if (t.erro) return `<p class="cb-teste ruim">${icone('alerta')}${esc(t.erro)}</p>`;
    return `<ul class="cb-teste">${t.certificado ? `<li class="bom">${icone('check')}Certificado de ${esc(t.certificado.titular)} (CNPJ ${esc(docFmt(t.certificado.cnpj))}), válido até ${esc(dataBR(t.certificado.validade))}</li>` : `<li class="ruim">${icone('alerta')}${esc(t.certificadoErro || 'Certificado não configurado.')}</li>`}
      ${t.inter ? `<li class="bom">${icone('check')}Banco Inter conectado (${t.inter.ambiente === 'sandbox' ? 'sandbox, para teste' : 'produção'})</li>` : `<li class="ruim">${icone('alerta')}${esc(t.interErro || 'Banco Inter não configurado.')}</li>`}
      ${t.sefin ? `<li class="bom">${icone('check')}Sefin Nacional respondeu (${t.sefin.ambiente === 'producao' ? 'produção' : 'homologação'}, leiaute ${esc(t.sefin.leiaute)}): conexão e certificado aceitos</li>`
        : t.certificado ? `<li class="ruim">${icone('alerta')}${esc(t.sefinErro || 'Sefin Nacional sem resposta.')}</li>` : ''}
      </ul>`;
  }

  function render(el, partes, params = {}) {
    if (params.aba && ['receber', 'boletos', 'notas', 'config'].includes(params.aba)) est.aba = params.aba;
    const chegou = location.hash; // filtro e mês que vieram da busca valem só na chegada
    if (chegou !== est.chegou) { est.chegou = chegou; if (['abertos', 'pagos', 'todos'].includes(params.f)) est.filtro = params.f; if (/^\d{4}-\d{2}$/.test(params.mes || '')) est.mes = params.mes; }
    const c = cfg();
    el.innerHTML = `<div class="pagehead"><div><h1>Notas e boletos</h1><p>Boleto com Pix pelo Banco Inter e NFS-e pelo Emissor Nacional</p></div>
        <div class="actions">${producao(c) ? '' : '<span class="chip atencao" title="As notas saem sem valor fiscal até você mudar para Produção em Configurar">Nota em homologação</span>'}
          <button class="btn" data-a="cb-novo-boleto">${icone('boleto')}Novo boleto</button><button class="btn primary" data-a="cb-nova-nota">${icone('nota')}Nova nota</button></div></div>
      ${!emissorPronto(c) && est.aba !== 'config' ? `<div class="card cb-aviso"><div class="bd">${icone('info')}<span>Antes da primeira nota, preencha o emissor e teste a conexão em <a href="#/cobranca?aba=config">Configurar</a>.</span></div></div>` : ''}
      <nav class="ob-abas">${[['receber', 'A receber'], ['boletos', 'Boletos'], ['notas', 'Notas fiscais'], ['config', 'Configurar']].map(([k, r]) => `<a href="#/cobranca?aba=${k}" class="${est.aba === k ? 'ativo' : ''}">${r}</a>`).join('')}</nav>
      ${est.aba === 'notas' ? telaNotas() : est.aba === 'config' ? telaConfig() : est.aba === 'boletos' ? telaBoletos() : telaReceber()}`;
    const mOn = $('.cb-m.on', el); if (mOn) mOn.parentElement.scrollLeft = mOn.offsetLeft - mOn.parentElement.offsetLeft - 70;
    if (est.aba !== 'config') { est.pfxHtml = ''; est.pfxArq = null; est.prepAberto = false; }
    const dt = $('.cb-prep', el);
    if (dt) dt.addEventListener('toggle', () => { est.prepAberto = dt.open; });
    const fi = $('[data-q=pfx]', el);
    if (fi) fi.addEventListener('change', () => { est.pfxArq = fi.files[0] || null; });
    const m = $('[data-q=mes]', el);
    if (m) m.addEventListener('change', () => { if (m.value) { est.mes = m.value; render(el, partes, {}); } });
    if (est.aba === 'boletos' || est.aba === 'receber') sincronizarBoletos();
    if (est.aba === 'config' && (!est.teste || est.testouEm < Date.now() - 4000 && pendente(est.teste))) testar();
  }

  /* ---------------- ações ---------------- */
  A['cb-novo-boleto'] = () => modalBoleto();
  A['cb-nova-nota'] = () => modalNota();
  A['cb-filtro'] = (b) => { est.filtro = b.dataset.v; Sis.desenhar(true); };
  A['cb-sinc'] = async () => { ui.toast('Conferindo no banco…'); const n = await sincronizarBoletos({ silencioso: false, forcar: true }); if (!n) ui.toast('Nenhum pagamento novo.'); };
  A['cb-b-pdf'] = (b) => imprimirBoleto(b.dataset.id);
  A['cb-b-pdfbanco'] = (b) => baixarPdf(b.dataset.id);
  A['cb-b-ver'] = (b) => modalBoletoPronto(b.dataset.id);
  A['cb-b-cancelar'] = (b) => cancelarBoleto(b.dataset.id);
  A['cb-b-linha'] = async (b) => { const x = boleto(b.dataset.id); if (!x) return; try { await navigator.clipboard.writeText(dig(x.linha)); ui.toast('Linha digitável copiada.'); } catch { modalBoletoPronto(x.id); } };
  A['cb-b-nota'] = (b) => { // o valor é o do serviço: juros, multa e ISS retido não mudam a nota
    const x = boleto(b.dataset.id); if (!x) return;
    const p = x.ref && parcelaDe(x.ref.sid, x.ref.pid);
    modalNota({ clienteId: x.clienteId, valor: p ? p.p.valor : x.valor, descricao: x.descricao || '', ref: p ? { sid: p.s.id, i: p.i } : null, boletoId: x.id });
  };
  A['cb-n-danfse'] = (b) => imprimirDanfse(b.dataset.id);
  A['cb-n-xml'] = (b) => baixarXml(b.dataset.id);
  A['cb-n-cancelar'] = (b) => cancelarNota(b.dataset.id);
  A['cb-exportar'] = () => exportarMes(est.mes);
  A['cb-srv-mais'] = () => { const c = cfg(); lerConfigTela(c); c.servicos.push({ id: 's' + uid().slice(0, 6), nome: '', cTribNac: '', cTribMun: '', cNBS: '', descricao: '', obra: false }); salvarCfg({ servicos: c.servicos }); Sis.desenhar(true); };
  A['cb-srv-tirar'] = (b) => { const c = cfg(); lerConfigTela(c); c.servicos.splice(+b.dataset.i, 1); salvarCfg({ servicos: c.servicos }); Sis.desenhar(true); };
  /** Lê a tela de configuração para o objeto (sem salvar). Devolve o texto do primeiro problema. */
  function lerConfigTela(c) {
    const v = (sel) => { const x = $(sel); return x ? (x.type === 'checkbox' ? x.checked : x.value.trim()) : ''; };
    if (!$('[data-q=emissor]')) return '';
    c.emissor = Object.assign(c.emissor, {
      ambiente: ($('[name=amb]:checked') || {}).value || 'homologacao', im: v('[data-q=emissor] [name=im]'),
      cMun: dig(v('[data-q=emissor] [name=cMun]')), regApTribSN: v('[name=regApTribSN]'),
      pTotTribSN: v('[data-q=emissor] [name=pTotTribSN]').replace('%', '').replace(',', '.').trim(), pIssSN: v('[data-q=emissor] [name=pIssSN]').replace('%', '').replace(',', '.').trim(), serie: dig(v('[name=serie]')) || '70', proxDps: Math.max(1, parseInt(dig(v('[name=proxDps]')), 10) || 1),
    });
    c.servicos = $$('[data-q=srvs] .cb-srv').map((d, i) => {
      const k = (n) => $(`[data-k=${n}]`, d); const ant = c.servicos[i] || {};
      return { id: ant.id || 's' + uid().slice(0, 6), nome: k('nome').value.trim(), cTribNac: dig(k('cTribNac').value), cTribMun: dig((k('cTribMun') || {}).value), cNBS: dig(k('cNBS').value), descricao: k('descricao').value, obra: k('obra').checked };
    });
    c.ibscbs = { ativo: v('[name=ibsAtivo]'), cIndOp: dig(v('[name=cIndOp]')), cst: dig(v('[name=cst]')), cClassTrib: dig(v('[name=cClassTrib]')) };
    const num = (s, d) => { const n = Number(String(s).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : d; };
    c.boleto = { multa: num(v('[data-q=bol] [name=multa]'), 2), juros: num(v('[data-q=bol] [name=juros]'), 1), prazo: Math.round(num(v('[name=prazo]'), 7)), diasAgenda: Math.min(60, Math.round(num(v('[name=diasAgenda]'), 30))), mensagem: v('[name=mensagem]'), endereco: c.boleto.endereco, conta: v('[name=bconta]') };
    if (c.emissor.cnpj && !docValido(c.emissor.cnpj)) return 'CNPJ inválido no cadastro da empresa (Configurações).';
    if (!/^\d{7}$/.test(c.emissor.cMun)) return 'O código IBGE do município tem 7 números (Salvador: 2927408).';
    if (!/^\d{1,4}$|^[0-8]\d{4}$/.test(c.emissor.serie)) return 'Série da DPS inválida: até 5 números, sem começar por 9.';
    const eAl = erroAliq(c.emissor.pTotTribSN, c.emissor.pIssSN, false); if (eAl) return eAl;
    const sv = c.servicos.find((s) => !s.nome || !/^\d{6}$/.test(s.cTribNac) || (s.cNBS && !/^\d{9}$/.test(s.cNBS)));
    if (sv) return `Serviço "${sv.nome || 'sem nome'}": dê um nome, o código nacional com 6 números e a NBS com 9 (ou em branco).`;
    if (c.ibscbs.ativo && (!c.ibscbs.cst || !c.ibscbs.cClassTrib)) return 'IBS/CBS: informe CST e cClassTrib, ou desative o grupo.';
    return '';
  }
  A['cb-cfg-salvar'] = async () => {
    const c = cfg(), antes = c.emissor.ambiente, eAnt = Object.assign({}, c.emissor);
    const erro = lerConfigTela(c);
    // alíquota trocada aqui vale para o mês de hoje
    if (pct(eAnt.pTotTribSN) !== pct(c.emissor.pTotTribSN) || pct(eAnt.pIssSN) !== pct(c.emissor.pIssSN)) c.emissor.aliqMes = comAliq(eAnt, hojeISO().slice(0, 7), c.emissor.pTotTribSN, c.emissor.pIssSN);
    if (erro) { ui.toast(erro); return; }
    if (antes !== 'producao' && c.emissor.ambiente === 'producao' && !(await ui.confirmar({ titulo: 'Passar para produção?', msg: 'A partir daqui as notas valem de verdade. Faça isso depois de emitir e conferir uma nota de teste.', ok: 'Passar para produção' }))) return;
    salvarCfg(c); ui.toast('Configuração salva.'); Sis.desenhar(true);
  };
  /** Confere a função, o certificado, o banco e a Sefin, e mostra o próximo passo. */
  async function testar() {
    if (est.testando) return;
    est.testando = true;
    try { est.teste = await chamar('ping', { ambiente: cfg().emissor.ambiente }); } catch (e) { est.teste = { erro: e.message, status: e.status }; }
    est.testando = false; est.testouEm = Date.now();
    const o = $('[data-q=conexao]'); if (o) o.innerHTML = htmlTeste(est.teste) + htmlProximo(est.teste); // só este bloco: o que estiver digitado continua na tela
  }
  A['cb-testar'] = async (b) => { b.disabled = true; const o = $('[data-q=conexao]'); if (o) o.innerHTML = CONFERINDO; await testar(); b.disabled = false; };
  const pendente = (t) => !!t.erro || t.versao !== FUNCAO || !t.sefin || !t.inter || !!(t.falta || []).length;
  // voltou do Supabase ou da Netlify: confere de novo sozinho
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || est.aba !== 'config' || !est.teste || !pendente(est.teste) || est.testouEm > Date.now() - 4000) return;
    if (Sis.rota().mod === 'cobranca') testar();
  });
  /* Os passos de configuração ficam aqui na tela: o sistema mostra só o próximo, com o botão que leva até lá. */
  const FUNCAO = '1.3.3'; // a mesma VERSAO de supabase/functions/cobranca/index.ts
  const CONFERINDO = '<p class="small muted">Conferindo a função, o certificado, o banco e a Sefin…</p>';
  const painelSb = (c) => { const r = /^https:\/\/([a-z0-9]+)\.supabase\./.exec((window.SOUZA_CONFIG || {}).supabaseUrl || ''); return r ? `https://supabase.com/dashboard/project/${r[1]}/${c}` : 'https://supabase.com/dashboard'; };
  let codigoFn = '';
  async function lerCodigo() { if (!codigoFn) { const r = await fetch(`supabase/functions/cobranca/index.ts?t=${Date.now()}`, { cache: 'no-store' }); if (!r.ok) throw new Error('Não deu para ler o código agora.'); codigoFn = await r.text(); } return codigoFn; }
  A['cb-fn-copiar'] = async () => { try { await navigator.clipboard.writeText(await lerCodigo()); ui.toast('Código copiado. No Supabase, apague o que estiver lá, cole e clique em Deploy.'); } catch (e) { ui.toast('Não deu para copiar aqui. Tente pelo computador.', 'erro'); } };
  const ext = (u, r, pri) => `<a class="btn sm${pri ? ' primary' : ''}" href="${esc(u)}" target="_blank" rel="noopener">${icone('link')}${r}</a>`;
  function htmlProximo(t) {
    const falta = t.falta || [], passo = (tit, txt, bts) => `<div class="cb-passo"><b>Próximo passo: ${tit}</b><p>${txt}</p><div class="actions">${bts}</div></div>`;
    const copiar = `<button class="btn sm primary" data-a="cb-fn-copiar">${icone('copiar')}Copiar o código</button>`;
    if (t.erro && t.status === 404) { lerCodigo().catch(() => {}); return passo('publicar a função', 'No Supabase, crie uma função pelo editor com o nome exato <b>cobranca</b>, cole o código e clique em Deploy.', copiar + ext(painelSb('functions'), 'Abrir o Supabase')); }
    if (t.erro) return '';
    if (t.versao !== FUNCAO) { lerCodigo().catch(() => {}); return passo('atualizar a função no Supabase', 'Copie o código, abra a função, apague o que estiver lá, cole e clique em <b>Deploy</b>. Quando voltar para cá, o sistema confere sozinho.', copiar + ext(painelSb('functions/cobranca/code'), 'Abrir a função')); }
    const outros = falta.filter((x) => x !== 'PONTE_URL');
    if (outros.length) return passo('completar os segredos', `Cadastre no Supabase: <b>${esc(outros.join(', '))}</b>.`, ext(painelSb('functions/secrets'), 'Abrir os segredos', true));
    if (falta.includes('PONTE_URL')) return passo('pôr o endereço da ponte', 'Abra o projeto da ponte na Netlify, copie o endereço que termina em .netlify.app e cadastre no Supabase com o nome <b>PONTE_URL</b>.', ext(painelSb('functions/secrets'), 'Abrir os segredos', true) + ext('https://app.netlify.com', 'Abrir a Netlify'));
    if (t.sefin && !producao(cfg())) return passo('emitir uma nota de teste', 'Tudo ligado. Emita uma nota em homologação, confira, e só então mude para Produção aqui em cima.', `<button class="btn sm primary" data-a="cb-nova-nota">${icone('nota')}Nova nota</button>`);
    return '';
  }
  A['cb-pfx'] = async () => {
    const arq = (($('[data-q=pfx]') || {}).files || [])[0] || est.pfxArq, senha = ($('[data-q=pfxsenha]') || {}).value || '';
    const mostrar = (h) => { est.pfxHtml = h; const o = $('[data-q=pfxres]'); if (o) o.innerHTML = h; };
    if (!arq || !senha) { ui.toast('Escolha o arquivo .pfx e digite a senha.'); return; }
    mostrar('<p class="small muted">Lendo o certificado…</p>');
    try {
      const r = await lerPfx(arq, senha);
      const e = cfg().emissor, outro = r.cnpj && dig(e.cnpj) && r.cnpj !== dig(e.cnpj);
      mostrar(`<ul class="cb-teste"><li class="bom">${icone('check')}${esc(r.titular)} · CNPJ ${esc(docFmt(r.cnpj))} · válido até ${esc(dataBR(r.validade))}</li>${outro ? `<li class="ruim">${icone('alerta')}Este CNPJ é diferente do emissor configurado (${esc(docFmt(e.cnpj))}).</li>` : ''}</ul>
        <label class="f"><span>Texto para o segredo NFSE_PFX_B64</span><textarea class="inp cb-cod" rows="4" readonly data-q="pfxb64">${esc(r.b64)}</textarea></label>
        <div class="actions"><button class="btn sm primary" data-a="cb-pfx-copiar">${icone('copiar')}Copiar o texto</button></div>`);
      const sn = $('[data-q=pfxsenha]'); if (sn) sn.value = '';
    } catch (e) { mostrar(`<p class="cb-teste ruim">${icone('alerta')}${esc(e.message)}</p>`); }
  };
  A['cb-pfx-copiar'] = async () => { const t = $('[data-q=pfxb64]'); try { await navigator.clipboard.writeText(t.value); ui.toast('Copiado. Cole no segredo NFSE_PFX_B64 do Supabase.'); } catch { t.select(); ui.toast('Selecionado: copie com Ctrl+C.'); } };

  /* ---------------- integração: carteira, Início e Área do cliente ---------------- */
  /** Chips da parcela no card do contrato (boleto e nota ligados). */
  function chipsParcela(p) {
    const b = p.boletoId && boleto(p.boletoId), n = p.nfseId && nota(p.nfseId);
    return `${b ? `<span class="chip ${sitBoleto(b).cls} cb-pchip" title="${esc(sitBoleto(b).txt)}">${icone('boleto')}${esc(sitBoleto(b).rot)}</span>` : ''}${n && n.situacao !== 'cancelada' ? `<span class="chip ok cb-pchip">${icone('nota')}NF ${esc(n.numero)}</span>` : ''}`;
  }
  /** Botões de boleto e nota no modal da parcela. */
  function acoesParcela(sid, i) {
    const s = Sis.comercial && Sis.comercial.servico(sid), p = s && s.contrato && s.contrato.parcelas[i];
    if (!p) return '';
    const b = p.boletoId && boleto(p.boletoId), n = p.nfseId && nota(p.nfseId);
    return `<div class="cb-parc">${b && !FIM.includes(b.situacao) ? `<button type="button" class="btn sm" data-a="cb-p-verb" data-id="${esc(b.id)}">${icone('boleto')}Boleto: ${esc(sitBoleto(b).rot.toLowerCase())}</button>`
      : !p.pago ? `<button type="button" class="btn sm" data-a="cb-p-boleto" data-sid="${esc(sid)}" data-i="${i}">${icone('boleto')}Emitir boleto</button>` : ''}
      ${n && n.situacao !== 'cancelada' ? `<button type="button" class="btn sm" data-a="cb-p-vern" data-id="${esc(n.id)}">${icone('nota')}NF nº ${esc(n.numero)}</button>`
      : `<button type="button" class="btn sm" data-a="cb-p-nota" data-sid="${esc(sid)}" data-i="${i}">${icone('nota')}Emitir nota</button>`}
      ${!b && !n && !p.pago ? `<button type="button" class="btn sm primary" data-a="cb-p-ambos" data-sid="${esc(sid)}" data-i="${i}">${icone('nota')}Nota e boleto</button>` : ''}</div>`;
  }
  const fecharModais = () => $$('.modal-bg').forEach((m) => m.remove());
  A['cb-p-boleto'] = (b) => {
    const s = Sis.comercial.servico(b.dataset.sid), i = +b.dataset.i, p = s.contrato.parcelas[i], nf = p.nfseId && nota(p.nfseId);
    fecharModais();
    const comRet = nf && nf.situacao !== 'cancelada' && nf.issRetido && nf.iss > 0 && r2(nf.valor) === r2(p.valor);
    if (comRet) ui.toast(`Boleto sem o ISS retido na nota ${nf.numero}: ${brl(p.valor)} menos ${brl(nf.iss)}.`);
    modalBoleto({ clienteId: s.clienteId, valor: comRet ? liquido(nf) : p.valor, vencimento: p.venc, descricao: `${p.desc}${s.tipo ? ' - ' + s.tipo : ''}`.slice(0, 78), ref: { sid: s.id, i } });
  };
  A['cb-p-nota'] = (b) => {
    const s = Sis.comercial.servico(b.dataset.sid), i = +b.dataset.i, p = s.contrato.parcelas[i];
    fecharModais();
    modalNota({ clienteId: s.clienteId, valor: p.valor, descricao: `${p.desc}${s.tipo ? ' - ' + s.tipo : ''}`, ref: { sid: s.id, i }, boletoId: p.boletoId || '' });
  };
  /** Nota e boleto de uma vez: emite a nota e abre o boleto já com o valor líquido (sem o ISS retido). */
  A['cb-p-ambos'] = (b) => {
    const s = Sis.comercial.servico(b.dataset.sid), i = +b.dataset.i, p = s.contrato.parcelas[i], desc = `${p.desc}${s.tipo ? ' - ' + s.tipo : ''}`;
    fecharModais();
    modalNota({ clienteId: s.clienteId, valor: p.valor, descricao: desc, ref: { sid: s.id, i }, depois: (nid) => {
      const nf = nota(nid), comRet = nf && nf.issRetido && nf.iss > 0;
      ui.toast(`${nf && nf.ambiente !== 'producao' ? 'Nota de teste emitida, sem valor fiscal. O boleto a seguir é de verdade' : `Nota ${nf && nf.numero ? 'nº ' + nf.numero + ' ' : ''}emitida. Agora o boleto`}${comRet ? `, sem o ISS retido (${brl(nf.iss)})` : ''}.`);
      modalBoleto({ clienteId: s.clienteId, valor: comRet ? liquido(nf) : p.valor, vencimento: p.venc, descricao: desc.slice(0, 78), ref: { sid: s.id, i } });
    } });
  };
  A['cb-p-verb'] = (b) => { fecharModais(); modalBoletoPronto(b.dataset.id); };
  A['cb-p-vern'] = (b) => { fecharModais(); modalNotaPronta(b.dataset.id); };

  /** O que a Área do cliente mostra da parcela: boleto em aberto (linha e Pix) e a nota (link oficial). Só produção. */
  function publico(p) {
    const b = p.boletoId && boleto(p.boletoId), n = p.nfseId && nota(p.nfseId);
    const out = {};
    if (b && abertoB(b) && b.linha && b.ambiente !== 'sandbox') out.boleto = { linha: b.linha, pix: b.pix || '', venc: b.vencimento, valor: b.valor };
    if (n && n.situacao !== 'cancelada' && n.ambiente === 'producao') out.nota = { numero: n.numero, url: urlConsulta(n) };
    return out.boleto || out.nota ? out : null;
  }
  /** Avisos do Início: boletos vencidos e boletos pagos ainda sem nota. */
  function alertas() {
    const bs = boletos();
    const vencidos = bs.filter(vencidoB);
    const semNota = bs.filter((b) => pagoB(b) && !b.nfseId && !(b.ref && (parcelaDe(b.ref.sid, b.ref.pid) || { p: {} }).p.nfseId) && String(b.dataSituacao) >= diasDeHoje(-60));
    return { vencidos, semNota };
  }

  Sis.cobranca = { cfg, boletos, notas, boleto, nota, aberto: abertoB, cancelar: cancelarBoleto, linkZap: whatsBoleto, oferecerCancelar, chipsParcela, acoesParcela, publico, alertas, sincronizarBoletos, sitBoleto, modalBoleto, modalNota, emitirNota, docValido };
  Sis.modulo({
    id: 'cobranca', nome: 'Notas e boletos', desc: 'Boleto com Pix e nota fiscal', icone: 'nota', sistema: true, render,
    buscar(t) {
      const nome = (x) => clientes.nome(x.clienteId) || (x.pagador || x.tomador || {}).nome || '', num = dig(t);
      const casa = (txt, val) => Sis.util.casa(txt, t) || (num.length >= 2 && String(Math.round(Number(val) * 100)).startsWith(num));
      return notas().filter((x) => (num && String(x.numero) === num) || casa(`nota nf ${x.numero} ${nome(x)} ${x.descricao || ''}`, x.valor)).slice(0, 3).map((x) => ({ tipo: 'Nota fiscal', titulo: `NF ${x.numero || '-'} · ${nome(x)}`, sub: `${brl(x.valor)} · ${dataBR(String(x.emitidaEm).slice(0, 10))}${x.situacao === 'cancelada' ? ' · cancelada' : ''}`, rota: `#/cobranca?aba=notas&mes=${String(x.competencia || x.emitidaEm || '').slice(0, 7)}` }))
        .concat(boletos().filter((x) => casa(`boleto ${nome(x)} ${x.descricao || ''}`, x.valor)).slice(0, 3).map((x) => ({ tipo: 'Boleto', titulo: `${brl(x.valor)} · ${nome(x)}`, sub: `${sitBoleto(x).txt}${x.descricao ? ' · ' + x.descricao : ''}`, rota: `#/cobranca?aba=boletos&f=${abertoB(x) ? 'abertos' : pagoB(x) ? 'pagos' : 'todos'}` })));
    },
  });

  // baixa automática: ao abrir o sistema e a cada 30 minutos com ele aberto
  setTimeout(() => sincronizarBoletos(), 8000);
  setInterval(() => { if (document.visibilityState === 'visible') sincronizarBoletos(); }, 30 * 60000);
})();
