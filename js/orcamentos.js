'use strict';
/* =========================================================
   Orçamentos: planilhas orçamentárias por etapas, itens e
   subitens, com material, mão de obra e BDI. Impressão em A4
   (ou PDF), exportação e importação de planilhas do Excel.
   Orçamento de serviço técnico (tipoOrc "servico"): custos por
   m², por dia, por unidade ou valor fechado, imposto sobre o
   subtotal e preço final (cálculo interno).
   Tabela "orcamentos": um registro por orçamento
   (tipo "orcamento", grupo = cliente) e um de configuração.
   ========================================================= */
(function () {
  const { $, $$, esc, norm, brl, hojeISO, dataBR } = Sis.util;
  const { store, ui, icone, clientes } = Sis;
  const T = 'orcamentos';
  const A = Sis.acoes;

  Object.assign(Sis.ICONES, {
    orcamento: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6.5h8"/><path d="M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01"/>',
    pontos: '<circle cx="12" cy="5" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="12" cy="19" r="1.3"/>',
    cima: '<path d="m6 15 6-6 6 6"/>',
    baixo: '<path d="m6 9 6 6 6-6"/>',
    imprimir: '<path d="M6 9V3h12v6"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8" rx="1"/>',
    planilha: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/>',
    desfazer: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
    refazer: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
    recuar: '<path d="M5 4v7a3 3 0 0 0 3 3h12"/><path d="m16 10 4 4-4 4"/>',
    avancar: '<path d="M19 20v-7a3 3 0 0 0-3-3H4"/><path d="m8 14-4-4 4-4"/>',
    balao: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    recolher: '<path d="m7 20 5-5 5 5M7 4l5 5 5-5"/>',
    expandir: '<path d="m7 15 5 5 5-5M7 9l5-5 5 5"/>',
    grafico: '<path d="M3 3v18h18"/><path d="M7 16v-4M12 16V8M17 16v-7"/>',
    dados: '<path d="M14 3v4a1 1 0 0 0 1 1h4"/><path d="M17 21H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7l5 5v11a2 2 0 0 1-2 2z"/><path d="M9 13h6M9 17h4"/>',
    mover: '<path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/>',
    etiqueta: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
    porcento: '<path d="M19 5 5 19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/>',
    arrastar: '<circle cx="9" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/><circle cx="9" cy="18" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="18" r="1.4" fill="currentColor" stroke="none"/>',
    vinculo: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  });

  /* ---------------- constantes ---------------- */
  const STATUS = [
    ['elaboracao', 'Em elaboração', 'neutro'],
    ['enviado', 'Enviado', 'info'],
    ['aprovado', 'Aprovado', 'ok'],
    ['recusado', 'Recusado', 'estourado'],
  ];
  const ST = Object.fromEntries(STATUS.map(([k, n, c]) => [k, { n, c }]));
  const MODALIDADES = [['global', 'Preço global'], ['unitario', 'Preço unitário'], ['administracao', 'Administração']];
  const MOD = Object.fromEntries(MODALIDADES);
  const TITULO_MOD = { global: 'Obra por preço global', unitario: 'Obra por preço unitário', administracao: 'Obra por administração' };
  const UNIDADES = ['und', 'm²', 'm', 'm³', 'vb', 'mês', 'kg', 'h', 'dia', 'pç', 'cj', 'L', 't'];
  const ETAPAS_PADRAO = ['SERVIÇOS TÉCNICOS', 'ADMINISTRAÇÃO', 'SERVIÇOS PRELIMINARES', 'DEMOLIÇÕES, RETIRADAS E RECOMPOSIÇÕES',
    'ALVENARIAS E DIVISÓRIAS', 'PISOS E REVESTIMENTOS', 'FORROS', 'PORTAS, PORTAS ESPECIAIS E ESQUADRIAS METÁLICAS', 'PINTURA',
    'INSTALAÇÕES', 'LIMPEZA'];
  const CONFIG_PADRAO = { bdi: 36, bdiRotulo: 'BDI + LUCRO + IMPOSTO', imposto: 0, impostoBase: 'custo_bdi', impostoRotulo: 'IMPOSTOS', validade: 30, observacoes: '' };
  /** Base do imposto na obra por preço global. */
  const BASES_IMP = [['custo_bdi', 'Custo direto + BDI'], ['custo', 'Só o custo direto']];
  const IMPRESSAO_PADRAO = { orientacao: 'paisagem', quantitativo: 'mostrar', precos: 'separado', totaisItem: true, bdi: 'separado', resumo: true, obs: true, assinatura: true, extenso: true };
  /** Opções de impressão salvas no orçamento (aceita o formato antigo, com "colunas"). */
  function opImpressao(salvas) {
    const v = Object.assign({}, salvas || {});
    if (!v.precos && v.colunas === 'resumida') v.precos = 'unitario';
    delete v.colunas;
    const op = Object.assign({}, IMPRESSAO_PADRAO, v);
    if (!['separado', 'coluna', 'embutido'].includes(op.bdi)) op.bdi = 'separado';
    return op;
  }
  const ID_CONFIG = 'config';

  /* ---------------- números ---------------- */
  const _q = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  const _v = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vazio = (n) => n === null || n === undefined || n === '' || !isFinite(n);
  const fq = (n) => (vazio(n) ? '' : _q.format(n));
  const fv = (n) => (vazio(n) ? '' : _v.format(Math.round(n * 100) / 100 + 0));
  const nn = (n) => (vazio(n) ? 0 : Number(n));
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const pct = (x, casas = 1) => (isFinite(x) ? (x * 100).toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) : '0') + '%';
  /** Valor digitado como no Excel: "1.600", "85,5", "12,5*3+2" ou "=21*2". */
  const cru = (n) => (vazio(n) ? '' : String(Math.round(n * 1e6) / 1e6).replace('.', ','));
  function lerNumero(s) {
    const orig = String(s ?? '').trim();
    let t = orig.replace(/^=/, '').replace(/R\$/gi, '').replace(/\s+/g, '');
    if (!t) return { v: null, f: '' };
    t = t.replace(/\d[\d.,]*/g, (tok) => {
      if (tok.includes(',')) return tok.replace(/\./g, '').replace(',', '.');
      if (/^\d{1,3}(\.\d{3})+$/.test(tok)) return tok.replace(/\./g, '');
      return tok;
    });
    if (!/^[0-9.+\-*/()]+$/.test(t) || /[.]{2,}|\d\.\d+\./.test(t)) return null;
    const expr = /[+*/()]/.test(t) || /.-/.test(t);
    let v;
    try { v = Function('"use strict";return (' + t + ')')(); } catch { return null; }
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return { v: Math.round(v * 1e6) / 1e6, f: expr ? orig.replace(/^=/, '') : '' };
  }

  /** Número em pt-BR dentro de uma conta (1.234,5 ou 1234,5) para o formato do JavaScript. */
  const tokNum = (tok) => (tok.includes(',') ? tok.replace(/\./g, '').replace(',', '.') : /^\d{1,3}(\.\d{3})+$/.test(tok) ? tok.replace(/\./g, '') : tok);
  /** Conta da quantidade: números, + - * / ( ), N% e a quantidade de outros itens ({{id}}). valorRef(id) devolve a quantidade. */
  function avaliarConta(txt, valorRef) {
    let t = String(txt ?? '').trim().replace(/^=/, '').replace(/R\$/gi, '').replace(/\s+/g, '');
    if (!t) return { v: null };
    t = t.replace(/(\d[\d.,]*)%/g, '($1/100)').replace(/\d[\d.,]*/g, tokNum);
    let falta = false;
    t = t.replace(/\{\{([^}]+)\}\}/g, (m, id) => { const x = valorRef ? valorRef(id) : null; if (x == null) { falta = true; return '0'; } return `(${Number(x).toFixed(6)})`; });
    if (!/^[0-9.+\-*/()]+$/.test(t) || /[.]{2,}|\d\.\d+\./.test(t)) return null;
    let v;
    try { v = Function('"use strict";return (' + t + ')')(); } catch { return null; }
    if (typeof v !== 'number' || !isFinite(v)) return null;
    return { v: Math.round(v * 1e6) / 1e6, falta };
  }

  /** Valor por extenso em reais. */
  function extenso(valor) {
    const U = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
    const D = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
    const C = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
    const ate999 = (n) => {
      if (n === 100) return 'cem';
      const c = Math.floor(n / 100), r = n % 100, p = [];
      if (c) p.push(C[c]);
      if (r) p.push(r < 20 ? U[r] : D[Math.floor(r / 10)] + (r % 10 ? ' e ' + U[r % 10] : ''));
      return p.join(' e ');
    };
    const inteiro = (n) => {
      if (n === 0) return 'zero';
      const grupos = [];
      for (let x = n; x > 0; x = Math.floor(x / 1000)) grupos.push(x % 1000);
      const nomes = [['', ''], ['mil', 'mil'], ['milhão', 'milhões'], ['bilhão', 'bilhões']];
      const partes = [];
      for (let i = grupos.length - 1; i >= 0; i--) {
        const g = grupos[i];
        if (!g) continue;
        const txt = i === 1 && g === 1 ? 'mil' : ate999(g) + (i ? ' ' + nomes[i][g === 1 ? 0 : 1] : '');
        partes.push({ txt, g, i });
      }
      return partes.map((p, k) => {
        if (k === 0) return p.txt;
        const ultimo = k === partes.length - 1;
        return (ultimo && (p.g < 100 || p.g % 100 === 0) ? ' e ' : ' ') + p.txt;
      }).join('');
    };
    const cent = Math.round(Math.abs(valor) * 100);
    const reais = Math.floor(cent / 100), cts = cent % 100;
    const partes = [];
    if (reais) {
      const r = inteiro(reais);
      const deReais = reais >= 1e6 && reais % 1e6 === 0 ? ' de' : '';
      partes.push(r + deReais + (reais === 1 ? ' real' : ' reais'));
    }
    if (cts) partes.push(inteiro(cts) + (cts === 1 ? ' centavo' : ' centavos'));
    return partes.length ? partes.join(' e ') : 'zero real';
  }

  /* ---------------- dados ---------------- */
  const copia = (v) => JSON.parse(JSON.stringify(v));
  const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-3);
  const temSub = (l) => Array.isArray(l.sub) && l.sub.length > 0;
  /** Níveis da planilha: 1 = item (1.1), 2 = subitem (1.1.1), 3 = subitem do subitem (1.1.1.1). */
  const MAX_NIVEL = 3;
  /** Percorre as linhas em ordem, entrando nos subitens: fn(linha, número, nível, pai). */
  function cadaLinha(lista, pre, fn, nivel = 1, pai = null) {
    lista.forEach((l, j) => { const n = `${pre}.${j + 1}`; fn(l, n, nivel, pai); if (temSub(l)) cadaLinha(l.sub, n, fn, nivel + 1, l); });
  }
  const folhasDe = (l) => (temSub(l) ? l.sub.flatMap(folhasDe) : [l]);
  const descendentes = (l) => (temSub(l) ? l.sub.flatMap((x) => [x, ...descendentes(x)]) : []);
  /** Quantos níveis a linha ocupa: 1 sem subitens, 2 com subitens, 3 com subitens que têm subitens. */
  const alturaDe = (l) => (temSub(l) ? 1 + Math.max(...l.sub.map(alturaDe)) : 1);
  const novaLinha = (p = {}) => Object.assign({ id: rid(), desc: '', un: '', qtd: null, mat: null, mdo: null }, p);
  const novaEtapa = (titulo = '') => ({ id: rid(), titulo, itens: [] });
  function novosIds(l, mapa = null) { const velho = l.id; l.id = rid(); if (mapa && velho) mapa.set(velho, l.id); if (l.sub) l.sub.forEach((x) => novosIds(x, mapa)); if (l.itens) l.itens.forEach((x) => novosIds(x, mapa)); return l; }

  function config() {
    const r = store.get(T, ID_CONFIG);
    const c = (r && r.dados) || {};
    return Object.assign({}, CONFIG_PADRAO, c, { empresa: Object.assign(Sis.empresa.dados(), { cargo: Sis.empresa.dados().cargoOrc }) });
  }
  function salvarConfig(c) { store.salvar(T, ID_CONFIG, 'config', c); }

  function normalizar(o) {
    o.etapas = Array.isArray(o.etapas) ? o.etapas : [];
    o.etapas.forEach((e) => {
      e.id = e.id || rid(); e.titulo = e.titulo || ''; e.itens = Array.isArray(e.itens) ? e.itens : [];
      const ids = (ls) => ls.forEach((l) => { l.id = l.id || rid(); if (Array.isArray(l.sub)) ids(l.sub); });
      ids(e.itens);
    });
    o.status = ST[o.status] ? o.status : 'elaboracao';
    o.modalidade = MOD[o.modalidade] ? o.modalidade : 'global';
    o.bdi = vazio(o.bdi) ? 0 : Number(o.bdi);
    o.bdiRotulo = o.bdiRotulo || CONFIG_PADRAO.bdiRotulo;
    o.imposto = vazio(o.imposto) ? 0 : Number(o.imposto);
    o.impostoBase = o.impostoBase === 'custo' ? 'custo' : 'custo_bdi';
    o.impostoRotulo = o.impostoRotulo || CONFIG_PADRAO.impostoRotulo;
    o.impressao = opImpressao(o.impressao);
    if (o.tipoOrc === 'servico') normServ(o); else delete o.tipoOrc;
    recalcularQtds(o);
    return o;
  }
  const registro = (id) => { const r = store.get(T, id); return r && r.tipo === 'orcamento' ? r : null; };
  const listaOrc = () => store.lista(T, 'orcamento').map((r) => normalizar(Object.assign({ id: r.id }, copia(r.dados))));

  /** Número do orçamento: código interno digitado pelo Breno (ex.: SE268.REF). */
  const campoNumero = (v = '') => `<label class="f req"><span>Número do orçamento</span><input class="inp" name="codigo" value="${esc(v)}" placeholder="Ex.: SE268.REF" autocomplete="off" autocapitalize="characters" spellcheck="false" autofocus></label>`;
  /** Lê e confere o número do modal. Retorna null se faltar ou já existir. */
  function lerNumeroOrc(raiz) {
    const campo = $('[name=codigo]', raiz);
    const v = campo.value.trim();
    if (!v) { campo.classList.add('erro'); campo.focus(); ui.toast('Informe o número do orçamento.'); return null; }
    const outro = listaOrc().find((o) => norm(o.codigo || '') === norm(v));
    if (outro) { campo.classList.add('erro'); campo.focus(); ui.toast(`O número ${v} já está no orçamento "${outro.titulo || 'sem título'}".`); return null; }
    return v;
  }
  /** Nome do arquivo: número - nome da obra. */
  const nomeArquivo = (o) => [o.codigo, o.titulo].map((x) => String(x || '').trim()).filter(Boolean).join(' - ').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, ' ').trim() || 'Orçamento';

  /* ---------------- cálculo ----------------
     Linha: total = quantidade x (material + mão de obra).
     Item com subitens: soma dos subitens. Etapa: soma dos itens.
     Valor final = custo direto + BDI (% sobre o custo direto, sem os itens isentos de BDI)
     + imposto, só na obra por preço global (% sobre o custo direto
     ou sobre custo direto + BDI, conforme a escolha). */
  const comImposto = (o) => o.modalidade === 'global' && nn(o.imposto) > 0;
  function taxas(o) {
    const b = nn(o.bdi) / 100, i = comImposto(o) ? nn(o.imposto) / 100 : 0, sobreBdi = o.impostoBase !== 'custo';
    return { b, i, sobreBdi, fator: 1 + b + i * (sobreBdi ? 1 + b : 1) };
  }
  function calcular(o) {
    const m = new Map();
    let nItens = 0, nSub = 0, nNeg = 0, nIsentos = 0;
    const folha = (l) => {
      if (l.neg) return { mat: 0, mdo: 0, tot: 0, bb: 0, unit: null, neg: true, isento: !!l.semBdi };
      const q = nn(l.qtd), a = nn(l.mat), b = nn(l.mdo), tot = q * (a + b);
      if (l.semBdi) nIsentos++;
      return { mat: q * a, mdo: q * b, tot, bb: l.semBdi ? 0 : tot, unit: vazio(l.mat) && vazio(l.mdo) ? null : a + b, neg: false, isento: !!l.semBdi };
    };
    const soma = (xs) => xs.reduce((s, x) => ({ mat: s.mat + x.mat, mdo: s.mdo + x.mdo, tot: s.tot + x.tot, bb: s.bb + x.bb }), { mat: 0, mdo: 0, tot: 0, bb: 0 });
    const etapas = o.etapas.map((e) => {
      const no = (l, nivel) => {
        if (nivel === 1) nItens++; else nSub++;
        let r;
        if (temSub(l)) {
          const ss = l.sub.map((x) => no(x, nivel + 1));
          r = soma(ss); r.neg = ss.every((x) => x.neg); r.unit = null; r.isento = ss.every((x) => x.isento);
        } else { r = folha(l); if (r.neg) nNeg++; }
        m.set(l.id, r);
        return r;
      };
      const its = e.itens.map((l) => no(l, 1));
      const r = soma(its);
      r.neg = its.length > 0 && its.some((x) => x.neg) && Math.abs(r.tot) < 0.005;
      m.set(e.id, r);
      return r;
    });
    const t = soma(etapas);
    const tx = taxas(o);
    const bdiValor = t.bb * tx.b;
    const impostoValor = (t.tot + (tx.sobreBdi ? bdiValor : 0)) * tx.i;
    return { m, etapas, mat: t.mat, mdo: t.mdo, direto: t.tot, baseBdi: t.bb, isento: t.tot - t.bb, nIsentos, bdiValor, impostoValor, final: t.tot + bdiValor + impostoValor, nItens, nSub, nNeg };
  }
  /** Serviço: vale o preço fechado da proposta; sem preço nela, o calculado pelos custos. */
  const totalServ = (o) => { const p = o.proposta, P = Sis.propostas; return p && (P.total(p) > 0 || P.mensal(p) > 0) ? P.total(p) : calcServ(o).final; };
  const totalFinal = (o) => (ehServ(o) ? totalServ(o) : calcular(o).final);
  const nomeServ = (o) => (o.proposta ? Sis.propostas.TIPOS[o.proposta.tipo].nome : o.servico.nomeModelo);

  /* ---------------- serviço técnico: modelos e cálculo ----------------
     Linha: total = quantidade x valor. Por m² usa a área, por dia os
     dias de campo (a quantidade da linha, se digitada, vale no lugar).
     Preço final = subtotal + imposto (% sobre o subtotal). */
  const FORMAS = [['m2', 'Por m²', 'm²'], ['dia', 'Por dia', 'dias'], ['un', 'Por unidade', 'un'], ['fixo', 'Valor fechado', '']];
  const FORMA = Object.fromEntries(FORMAS.map(([k, n, u]) => [k, { n, u }]));
  const MODELOS_SERV = {
    fachada: { nome: 'Inspeção de fachadas', imposto: 15, linhas: [
      { desc: 'Alpinistas', forma: 'm2', valor: 1.2 },
      { desc: 'Assistente de engenharia', forma: 'dia', valor: null },
      { desc: 'Técnico de segurança', forma: 'dia', valor: null },
      { desc: 'Materiais', forma: 'fixo', valor: null },
      { desc: 'Elaboração do laudo', forma: 'fixo', valor: null },
    ] },
  };
  const ehServ = (o) => !!o && o.tipoOrc === 'servico';
  /** Modelos de serviço: os prontos (com a sua versão, se você salvou por cima) e os seus. */
  function modelosServ() {
    const meus = config().modelosServ || {};
    const r = {};
    Object.keys(MODELOS_SERV).forEach((k) => { r[k] = Object.assign({}, meus[k] || MODELOS_SERV[k], { pronto: true, mudado: !!meus[k] }); });
    Object.keys(meus).forEach((k) => { if (!r[k]) r[k] = Object.assign({}, meus[k]); });
    return r;
  }
  function novoServ(chave) {
    const m = modelosServ()[chave] || (chave ? MODELOS_SERV.fachada : { nome: 'Serviço', linhas: [] });
    return { modelo: chave, nomeModelo: m.nome, area: null, dias: null, imposto: vazio(m.imposto) ? 15 : Number(m.imposto),
      linhas: (m.linhas || []).map((l) => ({ id: rid(), desc: l.desc || '', forma: FORMA[l.forma] ? l.forma : 'fixo', valor: vazio(l.valor) ? null : Number(l.valor), qtd: null })) };
  }
  function normServ(o) {
    const s = o.servico = Object.assign({ modelo: '', nomeModelo: 'Serviço técnico', area: null, dias: null, imposto: 15, linhas: [] }, o.servico || {});
    s.linhas = Array.isArray(s.linhas) ? s.linhas : [];
    s.linhas.forEach((l) => { l.id = l.id || rid(); l.forma = FORMA[l.forma] ? l.forma : 'fixo'; });
    if (o.proposta) { Sis.propostas.normalizar(o.proposta); if (!Sis.propostas.TIPOS[o.proposta.tipo]) o.proposta.tipo = 'livre'; }
  }
  /** Área e quantidades sem casas decimais sobrando: 2.500, 12,5. */
  const fa = (n) => (vazio(n) ? '' : Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
  const qtdAuto = (s, l) => (l.forma === 'm2' ? nn(s.area) : l.forma === 'dia' ? nn(s.dias) : 1);
  const qtdLinha = (s, l) => (l.forma === 'fixo' ? 1 : vazio(l.qtd) ? qtdAuto(s, l) : nn(l.qtd));
  function calcServ(o) {
    const s = o.servico, m = new Map();
    let subtotal = 0;
    s.linhas.forEach((l) => { const q = qtdLinha(s, l), tot = q * nn(l.valor); m.set(l.id, { q, tot }); subtotal += tot; });
    const impostoValor = subtotal * nn(s.imposto) / 100, final = subtotal + impostoValor;
    return { m, subtotal, impostoValor, final, porM2: nn(s.area) > 0 ? final / nn(s.area) : null };
  }

  /* ---------------- estado da tela ---------------- */
  const est = {
    id: null, orc: null, ver: null, base: null, sujo: false, timer: null, salvo: 'ok',
    desfazer: [], refazer: [], antes: null, recolhidas: new Set(),
    filtro: 'elaboracao', busca: '', abcTodos: false, cel: false, pintando: false,
  };
  /** Troca o HTML sem que o campo removido (o Chrome dispara focusout na remoção) grave o valor antigo. */
  function trocarHTML(el, html) {
    est.pintando = true;
    try { el.innerHTML = html; } finally { est.pintando = false; }
  }
  const MQ_CEL = '(max-width: 1023px)';
  const celular = () => matchMedia(MQ_CEL).matches;

  function abrirOrc(id) {
    const r = registro(id);
    if (!r) return null;
    if (est.id === id && est.orc) {
      if (r.atualizado_em !== est.ver && !est.sujo) { est.orc = normalizar(Object.assign({ id }, copia(r.dados))); est.ver = r.atualizado_em; est.base = r.dados; }
      return est.orc;
    }
    salvarAgora();
    est.id = id; est.orc = normalizar(Object.assign({ id }, copia(r.dados))); est.ver = r.atualizado_em; est.base = r.dados;
    est.desfazer = []; est.refazer = []; est.recolhidas = new Set(); est.abcTodos = false; est.livre = null;
    return est.orc;
  }
  function marcarSalvo(s) {
    est.salvo = s;
    const el = $('#orc-salvo');
    if (el) { el.className = 'o-salvo ' + s; el.textContent = s === 'ok' ? 'Salvo' : 'Salvando…'; }
  }
  /* Orçamento aprovado fica travado: é o que o cliente aceitou. Só muda depois de Liberar edição, e só enquanto a tela está nele. */
  const travado = () => { const r = est.id && registro(est.id); return !!r && r.dados.status === 'aprovado' && est.livre !== est.id; };
  function recusarEdicao() {
    const r = registro(est.id);
    est.orc = normalizar(Object.assign({ id: est.id }, copia(r.dados))); est.ver = r.atualizado_em; est.base = r.dados;
    clearTimeout(est.timer); est.sujo = false; est.desfazer = []; est.refazer = []; marcarSalvo('ok');
    ui.toast('Orçamento aprovado não muda. Use "Liberar edição" ou faça uma nova versão.');
    setTimeout(() => Sis.desenhar(true), 0);
  }
  function htmlTrava(o) {
    if (o.status !== 'aprovado') return '';
    if (travado()) return `<div class="lg-faixa o-trava" id="orc-trava">${icone('cadeado')}<span><b>Aprovado${o.statusEm ? ` em ${Sis.util.dataBR(o.statusEm)}` : ''}.</b> Travado para continuar igual ao que o cliente aceitou.</span><button class="btn sm" data-a="orc-versao">Fazer nova versão</button><button class="btn sm ghost" data-a="orc-liberar">Liberar edição</button></div>`;
    const s = o.servicoId && Sis.comercial ? Sis.comercial.servico(o.servicoId) : null, ct = s && s.contrato && !s.contrato.pendente ? Sis.comercial.valorContrato(s) : 0, t = totalFinal(o);
    return `<div class="lg-faixa solto" id="orc-trava">${icone('editar')}<span><b>Edição liberada.</b> ${ct && Math.abs(ct - t) > 0.005 ? `O orçamento está em ${brl(t)} e o contrato em Clientes, em ${brl(ct)}.` : 'O contrato em Clientes não muda sozinho.'}</span><button class="btn sm" data-a="orc-travar">Travar de novo</button></div>`;
  }
  const LIVRES = new Set(['orc-status', 'orc-mais', 'orc-imprimir', 'orc-excel', 'orc-abc', 'orc-rec', 'orc-rec-todas', 'orc-ligar', 'orc-liberar', 'orc-versao', 'lg-servico', 'pr-pdf', 'pr-ver', 'pr-config']);
  /** Desliga os campos e os botões de editar da tela travada. A proteção de verdade está em salvarDepois. */
  function travarTela() {
    const el = $('.o-ed') || $('.o-sv'); if (!el) return;
    const t = travado(); el.classList.toggle('o-travado', t); if (!t) return;
    $$('input, select, textarea, button', el).forEach((x) => { if (!LIVRES.has(x.dataset.a)) x.disabled = true; });
  }
  A['orc-versao'] = () => duplicarOrc();
  A['orc-travar'] = () => { salvarAgora(); est.livre = null; Sis.desenhar(true); };
  A['orc-liberar'] = async () => {
    const id = est.id;
    if (!(await ui.confirmar({ titulo: 'Liberar a edição?', msg: 'O que você mudar deixa de ser igual ao que o cliente aprovou, e o contrato em Clientes não muda sozinho. Para uma proposta diferente, prefira fazer uma nova versão.', ok: 'Liberar edição' }))) return;
    if (est.id !== id) return;
    est.livre = id; Sis.desenhar(true);
  };
  function salvarDepois(passe) {
    if (passe !== true && travado()) { recusarEdicao(); return; }
    est.sujo = true; marcarSalvo('salvando');
    clearTimeout(est.timer); est.timer = setTimeout(salvarAgora, 450);
  }
  function salvarAgora() {
    clearTimeout(est.timer); est.timer = null;
    if (!est.sujo || !est.orc) return;
    const o = est.orc, r = registro(o.id);
    if (!r) { est.sujo = false; return; }
    let d = copia(o); delete d.id;
    // o mesmo orçamento mudou em outro aparelho enquanto você digitava: ficam as duas mudanças
    if (r.atualizado_em !== est.ver && est.base) { d = copia(Sis.util.mesclar(est.base, d, r.dados)); est.orc = normalizar(Object.assign({ id: o.id }, copia(d))); }
    d.atualizadoEm = new Date().toISOString();
    store.salvar(T, o.id, 'orcamento', d, o.clienteId || null);
    const novo = store.mapa(T).get(o.id); est.ver = novo.atualizado_em; est.base = novo.dados;
    est.sujo = false; marcarSalvo('ok');
    const tr = $('#orc-trava'); if (tr && est.livre === o.id) tr.outerHTML = htmlTrava(est.orc);
  }
  // chegou uma versão nova do orçamento aberto: a próxima tecla já parte dela, mesmo com o cursor num campo
  store.ouvir(({ origem }) => {
    if (origem !== 'remoto' || !est.orc || est.sujo || !est.id) return;
    const r = registro(est.id);
    if (!r || r.atualizado_em === est.ver) return;
    est.orc = normalizar(Object.assign({ id: est.id }, copia(r.dados))); est.ver = r.atualizado_em; est.base = r.dados;
    est.desfazer = []; est.refazer = []; atualizarBotoesHist(); // desfazer voltaria também o que veio do outro aparelho
  });
  window.addEventListener('pagehide', salvarAgora);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') salvarAgora(); });

  /** Altera o orçamento aberto guardando o estado anterior para desfazer. */
  function mudar(fn, { pintar: repintar = true, foco = null, passe = false } = {}) {
    if (!passe && travado()) { recusarEdicao(); return; }
    empilhar(JSON.stringify(est.orc));
    const antes = qtdsAgora(est.orc);
    fn(est.orc);
    consertarRefs(est.orc, antes);
    recalcularQtds(est.orc);
    salvarDepois(passe);
    if (repintar) pintar(foco);
  }
  function empilhar(antes) {
    est.desfazer.push(antes);
    if (est.desfazer.length > 100) est.desfazer.shift();
    est.refazer = [];
    atualizarBotoesHist();
  }
  function desfazer() {
    if (!est.desfazer.length) { ui.toast('Nada para desfazer.'); return; }
    est.refazer.push(JSON.stringify(est.orc));
    est.orc = normalizar(JSON.parse(est.desfazer.pop()));
    salvarDepois(); pintarTudo();
  }
  function refazer() {
    if (!est.refazer.length) return;
    est.desfazer.push(JSON.stringify(est.orc));
    est.orc = normalizar(JSON.parse(est.refazer.pop()));
    salvarDepois(); pintarTudo();
  }
  function atualizarBotoesHist() {
    const d = $('[data-a="orc-desfazer"]'), r = $('[data-a="orc-refazer"]');
    if (d) d.disabled = !est.desfazer.length;
    if (r) r.disabled = !est.refazer.length;
  }

  /** Onde está uma linha: etapa, lista que a contém, posição e item pai (se for subitem). */
  function acharLinha(o, id) {
    for (const e of o.etapas) {
      const busca = (lista, pai, nivel) => {
        for (let i = 0; i < lista.length; i++) {
          const l = lista[i];
          if (l.id === id) return { etapa: e, lista, idx: i, pai, linha: l, nivel };
          if (Array.isArray(l.sub)) { const r = busca(l.sub, l, nivel + 1); if (r) return r; }
        }
        return null;
      };
      const r = busca(e.itens, null, 1);
      if (r) return r;
    }
    return null;
  }
  const acharEtapa = (o, id) => o.etapas.find((e) => e.id === id) || null;
  /* ---------- quantidade com a quantidade de outro item ----------
     Na tela a referência aparece como [1.2] (ou #1.2); guardada como {{id}}, segue o item quando ele muda de número. */
  const temRef = (qf) => /\{\{[^}]+\}\}/.test(qf || '');
  const refsDe = (qf) => [...String(qf || '').matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]);
  function mapaLinhas(o) { const m = new Map(); o.etapas.forEach((e) => cadaLinha(e.itens, '', (l) => m.set(l.id, l))); return m; }
  function linhaPorNumero(o, num) { let achou = null; o.etapas.forEach((e, i) => cadaLinha(e.itens, String(i + 1), (l, n) => { if (n === num) achou = l; })); return achou; }
  /** A quantidade do item "de" depende (direta ou indiretamente) da do item "alvo"? */
  function usaQtdDe(o, de, alvo, m = mapaLinhas(o), vistos = new Set()) {
    if (vistos.has(de)) return false; vistos.add(de);
    const l = m.get(de); if (!l) return false;
    return refsDe(l.qf).some((id) => id === alvo || usaQtdDe(o, id, alvo, m, vistos));
  }
  /** Fórmula guardada para mostrar: {{id}} vira [número]. */
  const qfTexto = (o, qf) => String(qf || '').replace(/\{\{([^}]+)\}\}/g, (m, id) => `[${numeroDe(o, id) || '?'}]`);
  /** Lê a quantidade digitada: número, conta, N% e [1.2] ou #1.2 para usar a quantidade de outro item. */
  function lerQtd(s, o, eu) {
    const orig = String(s ?? '').trim();
    if (orig === '=') return null;
    if (!/[[#%]/.test(orig)) return lerNumero(s);
    let erro = '';
    const m = mapaLinhas(o);
    const f = orig.replace(/^=/, '').trim().replace(/\[\s*(\d+(?:\.\d+){1,3})\s*\]|#(\d+(?:\.\d+){1,3})/g, (x, a, b) => {
      const num = a || b, alvo = linhaPorNumero(o, num);
      if (!alvo) erro = erro || `Não existe o item ${num}.`;
      else if (temSub(alvo)) erro = erro || `O item ${num} é a soma dos subitens dele e não tem quantidade própria. Use um dos subitens.`;
      else if (eu && (alvo.id === eu || usaQtdDe(o, alvo.id, eu, m))) erro = erro || `O item ${num} já usa a quantidade deste item (referência circular).`;
      else return `{{${alvo.id}}}`;
      return '0';
    });
    if (erro) return { erro };
    const r = avaliarConta(f, (id) => { const l = m.get(id); return l ? nn(l.qtd) : null; });
    if (!r) return null;
    return { v: r.v, f: temRef(f) || /[+*/()%]/.test(f) || /.-/.test(f) ? f : '' };
  }
  /** Refaz as quantidades que usam outros itens. Devolve os ids que mudaram. */
  function recalcularQtds(o) {
    const m = mapaLinhas(o), pronto = new Map(), andando = new Set(), mudou = new Set();
    const qtdDe = (id) => {
      const l = m.get(id);
      if (!l || temSub(l)) return null;
      if (!temRef(l.qf)) return nn(l.qtd);
      if (pronto.has(id)) return pronto.get(id);
      if (andando.has(id)) return null;
      andando.add(id);
      const r = avaliarConta(l.qf, qtdDe);
      andando.delete(id);
      if (r && r.v != null && !r.falta && r.v !== l.qtd) { l.qtd = r.v; mudou.add(id); }
      pronto.set(id, nn(l.qtd));
      return nn(l.qtd);
    };
    m.forEach((l, id) => { if (temRef(l.qf)) qtdDe(id); });
    return mudou;
  }
  /** Depois de excluir ou agrupar um item, quem usava a quantidade dele passa a usar o subitem (se for o mesmo valor) ou o número fixo. */
  function consertarRefs(o, antes) {
    const m = mapaLinhas(o);
    m.forEach((l) => {
      if (!temRef(l.qf)) return;
      l.qf = l.qf.replace(/\{\{([^}]+)\}\}/g, (x, id) => {
        const alvo = m.get(id);
        if (alvo && !temSub(alvo)) return x;
        const v = antes.get(id);
        const f0 = alvo && folhasDe(alvo)[0];
        if (f0 && v != null && nn(f0.qtd) === v) return `{{${f0.id}}}`;
        return v == null ? '0' : String(v).replace('.', ',');
      });
      if (!/[+*/()%{]/.test(l.qf) && !/.-/.test(l.qf)) delete l.qf;
    });
  }
  const qtdsAgora = (o) => { const a = new Map(); mapaLinhas(o).forEach((l, id) => { if (!temSub(l)) a.set(id, nn(l.qtd)); }); return a; };
  /** Numa cópia de itens, as referências entre os itens copiados passam a apontar para as cópias. */
  function remapearRefs(raizes, mapa) {
    const vai = (l) => { if (temRef(l.qf)) l.qf = l.qf.replace(/\{\{([^}]+)\}\}/g, (x, id) => (mapa.has(id) ? `{{${mapa.get(id)}}}` : x)); (l.sub || []).forEach(vai); (l.itens || []).forEach(vai); };
    raizes.forEach(vai);
  }

  /** Número da linha na planilha (1.2, 1.2.3 ou 1.2.3.4). */
  function numeroDe(o, id) {
    let achou = '';
    o.etapas.forEach((e, i) => { if (e.id === id) achou = String(i + 1); else if (!achou) cadaLinha(e.itens, String(i + 1), (l, n) => { if (l.id === id) achou = n; }); });
    return achou;
  }

  /* ---------------- banco ainda sem a tabela ---------------- */
  function avisoTabela() {
    const aus = Sis.sync.ausentes ? Sis.sync.ausentes() : null;
    if (!aus || !aus.has(T)) return '';
    return `<div class="banner warn"><div><b>Falta criar a tabela de orçamentos no Supabase.</b> Os orçamentos estão salvos neste aparelho e sobem para a nuvem assim que o script <b>4_orcamentos.sql</b> for executado no SQL Editor.</div></div>`;
  }

  /* =========================================================
     Lista de orçamentos
     ========================================================= */
  function cardOrc(o) {
    if (ehServ(o)) return cardServ(o);
    const c = calcular(o);
    const cli = clientes.nome(o.clienteId);
    const st = ST[o.status];
    return `<a class="o-card" href="#/orcamentos/${esc(o.id)}">
      <div class="o-card-top"><span class="o-cod">Nº ${esc(o.codigo || 's/n')}</span><span class="chip ${st.c}">${st.n}</span></div>
      <b class="o-card-tit">${esc(o.titulo || 'Orçamento sem título')}</b>
      <span class="o-card-cli">${esc(cli || 'Sem cliente')}</span>
      <div class="o-card-pe"><div><small>Valor final</small><b class="n">${brl(c.final)}</b></div>
        <div class="dir"><small>${dataBR(o.data)}</small><small>${o.etapas.length} ${o.etapas.length === 1 ? 'etapa' : 'etapas'} · ${c.nItens + c.nSub} linhas</small></div></div>
    </a>`;
  }
  function cardServ(o) {
    const s = o.servico, st = ST[o.status], mes = o.proposta ? Sis.propostas.mensal(o.proposta) : 0;
    return `<a class="o-card" href="#/orcamentos/${esc(o.id)}">
      <div class="o-card-top"><span class="o-cod">Nº ${esc(o.codigo || 's/n')}</span><span class="chip ${st.c}">${st.n}</span></div>
      <b class="o-card-tit">${esc(o.titulo || 'Orçamento sem título')}</b>
      <span class="o-card-cli">${esc(clientes.nome(o.clienteId) || 'Sem cliente')}</span>
      <div class="o-card-pe"><div><small>${o.proposta ? 'Proposta' : 'Preço final'}</small><b class="n">${brl(totalServ(o))}</b></div>
        <div class="dir"><small>${dataBR(o.data)}</small><small>${esc(nomeServ(o))}${mes ? ` · + ${brl(mes)} por mês` : nn(s.area) ? ` · ${fa(s.area)} m²` : ''}</small></div></div>
    </a>`;
  }
  function renderLista(el) {
    salvarAgora();
    const todos = listaOrc().sort((a, b) => String(b.atualizadoEm || b.data || '').localeCompare(String(a.atualizadoEm || a.data || '')));
    const t = norm(est.busca);
    const contar = (k) => todos.filter((o) => o.status === k);
    const soma = (l) => l.reduce((s, o) => s + totalFinal(o), 0);
    const ano = String(new Date().getFullYear());
    const aprovAno = contar('aprovado').filter((o) => String(o.data || '').startsWith(ano));
    const decididos = todos.filter((o) => (o.status === 'aprovado' || o.status === 'recusado') && String(o.data || '').startsWith(ano));
    const vis = todos.filter((o) => (est.filtro === 'todos' || o.status === est.filtro)
      && (!t || norm([o.titulo, o.codigo, clientes.nome(o.clienteId)].join(' ')).includes(t)));
    const filtros = [['todos', 'Todos', todos.length]].concat(STATUS.map(([k, n]) => [k, n, contar(k).length]));
    el.innerHTML = `<div class="pagehead"><div><h1>Orçamentos</h1><p>Planilha para obras e proposta pronta para os outros serviços</p></div>
        <div class="actions"><button class="btn" data-a="pr-config">Apresentação e referências</button><button class="btn" data-a="orc-importar">${icone('enviar')}Importar planilha</button><button class="btn primary" data-a="orc-novo">${icone('mais')}Novo orçamento</button></div></div>
      ${avisoTabela()}
      <div class="o-painel">
        <div><span>Em elaboração</span><b>${contar('elaboracao').length}</b><small class="n">${brl(soma(contar('elaboracao')))}</small></div>
        <div><span>Enviados, aguardando</span><b>${contar('enviado').length}</b><small class="n">${brl(soma(contar('enviado')))}</small></div>
        <div><span>Aprovados em ${ano}</span><b>${aprovAno.length}</b><small class="n">${brl(soma(aprovAno))}</small></div>
        <div><span>Taxa de aprovação em ${ano}</span><b>${decididos.length ? pct(aprovAno.length / decididos.length, 0) : '-'}</b><small>${decididos.length} ${decididos.length === 1 ? 'decidido' : 'decididos'}</small></div>
      </div>
      <div class="o-filtros"><div class="seg">${filtros.map(([k, n, q]) => `<button data-a="orc-filtro" data-f="${k}" class="${est.filtro === k ? 'on' : ''}">${n}${q ? ` <span class="o-q">${q}</span>` : ''}</button>`).join('')}</div>
        <div class="o-busca">${icone('busca')}<input class="inp" id="orc-busca" placeholder="Buscar por obra, cliente ou número" value="${esc(est.busca)}" autocomplete="off"></div></div>
      ${vis.length ? `<div class="o-grid">${vis.map(cardOrc).join('')}</div>`
        : `<div class="card"><div class="empty"><b>${todos.length ? 'Nenhum orçamento neste filtro' : 'Nenhum orçamento ainda'}</b>${todos.length ? 'Troque o filtro ou a busca.' : 'Crie o primeiro orçamento ou importe uma planilha do Excel.'}
          ${todos.length ? '' : `<div class="actions" style="justify-content:center;margin-top:14px"><button class="btn primary" data-a="orc-novo">${icone('mais')}Novo orçamento</button></div>`}</div></div>`}`;
    const inp = $('#orc-busca', el);
    inp.addEventListener('input', () => {
      est.busca = inp.value;
      const pos = inp.selectionStart;
      renderLista(el);
      const n = $('#orc-busca', el); n.focus(); n.setSelectionRange(pos, pos);
    });
  }
  A['orc-filtro'] = (b) => { est.filtro = b.dataset.f; Sis.desenhar(true); };

  /* ---------------- novo orçamento ---------------- */
  function criarOrc(dados) {
    const cfg = config();
    const o = normalizar(Object.assign({
      codigo: '', titulo: '', clienteId: '', local: '', modalidade: 'global', data: hojeISO(),
      validade: cfg.validade, status: 'elaboracao', bdi: cfg.bdi, bdiRotulo: cfg.bdiRotulo,
      imposto: cfg.imposto, impostoBase: cfg.impostoBase, impostoRotulo: cfg.impostoRotulo,
      etapas: [], observacoes: cfg.observacoes || '', criadoEm: new Date().toISOString(),
    }, dados));
    const id = Sis.util.uid();
    const d = copia(o); delete d.id;
    d.atualizadoEm = new Date().toISOString();
    store.salvar(T, id, 'orcamento', d, o.clienteId || null);
    return id;
  }
  /** Campos de imposto dos modais: só aparecem na obra por preço global. */
  const camposImposto = (imposto, base) => `<label class="f" data-imp><span>Imposto (%)</span><input class="inp money" name="imposto" inputmode="decimal" value="${esc(cru(imposto))}" placeholder="0"></label>
        <label class="f" data-imp><span>Imposto sobre</span><select class="inp" name="impostoBase">${BASES_IMP.map(([k, n]) => `<option value="${k}" ${base === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`;
  function ligarImposto(raiz) {
    const sel = $('[name=modalidade]', raiz);
    const serv = () => { const t = $('[name=tipoOrc]:checked', raiz); return !!t && t.value === 'servico'; };
    const mostrar = () => $$('[data-imp]', raiz).forEach((x) => { x.hidden = serv() || sel.value !== 'global'; });
    sel.addEventListener('change', mostrar); mostrar();
    return mostrar;
  }
  /** Lê o imposto do modal. Retorna null se o valor digitado for inválido. */
  function lerImposto(raiz) {
    const modalidade = $('[name=modalidade]', raiz).value;
    const campo = $('[name=imposto]', raiz);
    if (modalidade !== 'global') return {};
    const r = lerNumero(campo.value);
    if (!r || (r.v !== null && r.v < 0)) { campo.classList.add('erro'); campo.focus(); return null; }
    return { imposto: r.v === null ? 0 : r.v, impostoBase: $('[name=impostoBase]', raiz).value };
  }
  A['orc-novo'] = () => novoOrcamento();
  /** Janela de orçamento novo. Com `pre` ({ servicoId, clienteId, codigo, titulo, tecnico }), já vem preenchida e ligada ao serviço de Clientes. */
  function novoOrcamento(pre = {}) {
    const cfg = config();
    const outros = listaOrc().filter((o) => !ehServ(o)).sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    const ms = modelosServ();
    let sel;
    ui.abrirModal({
      titulo: 'Novo orçamento', sub: 'Obra usa a planilha. Os outros serviços já vêm com a proposta no padrão da Souza.',
      corpo: `<div class="o-inicio o-tipo">
          <label class="o-op"><input type="radio" name="tipoOrc" value="obra" checked><span><b>Obra</b><small>Planilha por etapas, itens e subitens</small></span></label>
          <label class="o-op"><input type="radio" name="tipoOrc" value="servico"><span><b>Serviço</b><small>Inspeção, laudo, projeto, consultoria ou fiscalização: proposta pronta</small></span></label>
        </div>
        <div class="grid2">
        ${campoNumero(pre.codigo || '')}
        <label class="f" data-serv hidden><span>Tipo de serviço</span><select class="inp" name="tipoProp">${Object.entries(Sis.propostas.TIPOS).map(([k, m]) => `<option value="${esc(k)}">${esc(m.nome)}</option>`).join('')}</select></label>
        <label class="f" data-serv hidden><span>Cálculo dos custos (interno)</span><select class="inp" name="modeloServ"><option value="">Sem custos agora</option>${Object.entries(ms).map(([k, m]) => `<option value="${esc(k)}">${esc(m.nome)}</option>`).join('')}</select></label>
        <label class="f" data-obra><span>Modalidade</span><select class="inp" name="modalidade">${MODALIDADES.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
        <label class="f req span2"><span>Obra ou serviço</span><input class="inp" name="titulo" value="${esc(pre.titulo || '')}" placeholder="Ex.: Impermeabilização da cobertura"></label>
        <div class="span2" id="orc-n-cli"></div>
        <label class="f span2" data-q="sv" hidden><span>Serviço em Clientes</span><select class="inp" name="servicoId"></select><small class="muted">Ligado, a situação do orçamento e a do serviço andam juntas, e o valor vai para o contrato.</small></label>
        <label class="f" data-obra><span>BDI (%)</span><input class="inp money" name="bdi" inputmode="decimal" value="${esc(cru(cfg.bdi))}"></label>
        ${camposImposto(cfg.imposto, cfg.impostoBase)}
      </div>
      <div class="f" data-obra><span class="secao-form">Começar com</span>
        <div class="o-inicio">
          <label class="o-op"><input type="radio" name="base" value="padrao" checked><span><b>Etapas padrão</b><small>${ETAPAS_PADRAO.length} etapas da Souza, sem itens</small></span></label>
          <label class="o-op"><input type="radio" name="base" value="branco"><span><b>Em branco</b><small>Você cria as etapas</small></span></label>
          <label class="o-op ${outros.length ? '' : 'off'}"><input type="radio" name="base" value="copia" ${outros.length ? '' : 'disabled'}><span><b>Cópia de outro orçamento</b><small>Etapas, itens e preços</small></span></label>
        </div>
        <select class="inp" name="origem" hidden>${outros.map((o) => `<option value="${esc(o.id)}">${esc((o.codigo ? o.codigo + ' · ' : '') + (o.titulo || 'Sem título'))}</option>`).join('')}</select>
      </div>`,
      aoAbrir: (m) => {
        const boxSv = $('[data-q=sv]', m), selSv = $('[name=servicoId]', m);
        const pintarSv = (cid) => {
          const l = servicosLivres(cid);
          boxSv.hidden = !l.length;
          selSv.innerHTML = `<option value="">Não ligar agora</option>${l.map((x) => `<option value="${esc(x.id)}">${esc(rotuloServ(x))}</option>`).join('')}`;
          if (pre.servicoId && l.some((x) => x.id === pre.servicoId)) selSv.value = pre.servicoId;
          else { const esperando = l.filter((x) => ['agendar', 'agendada', 'enviar'].includes(x.etapa)); if (esperando.length === 1) selSv.value = esperando[0].id; }
        };
        sel = Sis.seletorCliente($('#orc-n-cli', m), { clienteId: pre.clienteId || '', rotulo: 'Cliente', aoMudar: pintarSv });
        pintarSv(pre.clienteId || '');
        const imp = ligarImposto(m);
        const tit = $('[name=titulo]', m);
        $$('[name=tipoOrc]', m).forEach((r) => r.addEventListener('change', () => {
          const serv = $('[name=tipoOrc]:checked', m).value === 'servico';
          $$('[data-obra]', m).forEach((x) => { x.hidden = serv; });
          $$('[data-serv]', m).forEach((x) => { x.hidden = !serv; });
          tit.placeholder = serv ? 'Ex.: Inspeção de fachadas do Condomínio Bosque' : 'Ex.: Impermeabilização da cobertura';
          imp();
        }));
        $$('[name=base]', m).forEach((r) => r.addEventListener('change', () => { $('[name=origem]', m).hidden = $('[name=base]:checked', m).value !== 'copia'; }));
        const tp = $('[name=tipoProp]', m), custos = () => { const k = Sis.propostas.TIPOS[tp.value].custos; $('[name=modeloServ]', m).value = k || ''; };
        tp.value = pre.tipoProp || 'ip'; custos(); tp.addEventListener('change', custos);
        if (pre.tecnico) { const t = $('[name=tipoOrc][value=servico]', m); t.checked = true; t.dispatchEvent(new Event('change')); }
      },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Criar orçamento', classe: 'primary', acao: (m) => {
          const codigo = lerNumeroOrc(m.el); if (!codigo) return;
          const titulo = $('[name=titulo]', m.el).value.trim();
          if (!titulo) { $('[name=titulo]', m.el).classList.add('erro'); $('[name=titulo]', m.el).focus(); return; }
          const erro = sel.validar(); if (erro) { ui.toast(erro); return; }
          if ($('[name=tipoOrc]:checked', m.el).value === 'servico') {
            const id = criarOrc({ codigo, titulo, clienteId: sel.valor().clienteId, servicoId: $('[name=servicoId]', m.el).value, tipoOrc: 'servico', servico: novoServ($('[name=modeloServ]', m.el).value), proposta: Sis.propostas.nova($('[name=tipoProp]', m.el).value), bdi: 0, imposto: 0, etapas: [], observacoes: '' });
            m.fechar();
            location.hash = `#/orcamentos/${id}`;
            return;
          }
          const bdi = lerNumero($('[name=bdi]', m.el).value);
          if (!bdi || bdi.v === null) { $('[name=bdi]', m.el).classList.add('erro'); return; }
          const imp = lerImposto(m.el); if (!imp) return;
          const base = $('[name=base]:checked', m.el).value;
          let etapas = [];
          if (base === 'padrao') etapas = ETAPAS_PADRAO.map((t) => novaEtapa(t));
          if (base === 'copia') {
            const src = listaOrc().find((o) => o.id === $('[name=origem]', m.el).value);
            if (src) { const mapa = new Map(); etapas = copia(src.etapas).map((e) => novosIds(e, mapa)); remapearRefs(etapas, mapa); }
          }
          const id = criarOrc(Object.assign({ codigo, titulo, clienteId: sel.valor().clienteId, servicoId: $('[name=servicoId]', m.el).value, modalidade: $('[name=modalidade]', m.el).value, bdi: bdi.v, etapas }, imp));
          m.fechar();
          location.hash = `#/orcamentos/${id}`;
        },
      }],
    });
  }

  /* ---------------- ligação com o serviço da carteira (Clientes) ----------------
     orcamento.servicoId = o serviço. A situação dos dois anda junta e o valor vai para o contrato. */
  const ETAPA_ROT = { agendar: 'visita a marcar', agendada: 'visita marcada', enviar: 'orçamento a enviar', aberto: 'em aberto', aprovado: 'contratado', recusado: 'recusado' };
  const rotuloServ = (s) => `${s.tipo || 'Serviço'} (${ETAPA_ROT[s.etapa] || s.etapa})`;
  /** Serviços do cliente que podem receber um orçamento (os recusados e antigos ficam no fim). */
  function servicosLivres(cid) {
    if (!cid || !Sis.comercial) return [];
    const peso = { enviar: 0, agendada: 1, agendar: 2, aberto: 3, aprovado: 4, recusado: 5 };
    return Sis.comercial.servicos().filter((s) => s.clienteId === cid).sort((a, b) => (peso[a.etapa] ?? 9) - (peso[b.etapa] ?? 9) || String(b.mudouEm || '').localeCompare(String(a.mudouEm || '')));
  }
  const _tot = new Map(); // total por orçamento, refeito só quando ele muda
  function totalDe(r) {
    const c = _tot.get(r.id); if (c && c.ver === r.atualizado_em) return c.total;
    const total = Math.round(totalFinal(normalizar(Object.assign({ id: r.id }, copia(r.dados)))) * 100) / 100;
    _tot.set(r.id, { ver: r.atualizado_em, total });
    return total;
  }
  /** Mensalidade, prazo e formas de pagamento da proposta (sugestão para Clientes e Contratos). */
  function daProposta(d) {
    const p = d.tipoOrc === 'servico' && d.proposta ? Sis.propostas.normalizar(copia(d.proposta)) : null;
    return p ? { mensal: Sis.propostas.mensal(p), prazo: p.prazo || '', pagamentos: Sis.propostas.pagamentos(p) } : { mensal: 0, prazo: '', pagamentos: [] };
  }
  /** Resumo de um orçamento para os cartões de Clientes e a ficha do cliente. */
  function resumo(id) {
    const r = registro(id); if (!r) return null;
    const d = r.dados, st = ST[d.status] ? d.status : 'elaboracao';
    return { id, codigo: d.codigo || '', titulo: d.titulo || 'Sem título', status: st, rot: ST[st].n, cls: ST[st].c, total: totalDe(r), data: d.data || '', clienteId: d.clienteId || '', servicoId: d.servicoId || '', tecnico: d.tipoOrc === 'servico', ...daProposta(d), em: d.atualizadoEm || d.criadoEm || '' };
  }
  const recentes = (l) => l.map((x) => resumo(x.id)).filter(Boolean).sort((a, b) => String(b.em).localeCompare(String(a.em)));
  /** Orçamentos ligados a um serviço, o mais recente primeiro. */
  const doServico = (sid) => recentes(Sis.ligacoes ? Sis.ligacoes.doServico(sid).orcamentos : []);
  /** Orçamentos de um cliente que ainda não estão ligados a nenhum serviço. */
  const soltosDe = (cid) => recentes(Sis.ligacoes ? Sis.ligacoes.doCliente(cid).orcamentos.filter((x) => !x.dados.servicoId) : []);
  /** Muda campos de um orçamento, esteja ele aberto na tela ou não. */
  function gravarCampos(id, campos) {
    const r = registro(id); if (!r) return;
    if (est.id === id && est.orc && est.sujo) { Object.assign(est.orc, campos); salvarAgora(); return; }
    store.salvar(T, id, 'orcamento', Object.assign({}, r.dados, campos, { atualizadoEm: new Date().toISOString() }), (campos.clienteId || r.dados.clienteId) || null);
  }
  function porStatus(id, status) { const r = registro(id); if (r && r.dados.status !== status) gravarCampos(id, { status, statusEm: hojeISO() }); }
  const ligar = (id, servicoId) => gravarCampos(id, { servicoId: servicoId || '' });
  /** Orçamento novo para um serviço da carteira, já com cliente, número e nome. */
  function criarPara(sid) {
    const s = Sis.comercial && Sis.comercial.servico(sid); if (!s) return;
    const nat = s.natureza, tp = nat === 'obra' ? '' : Sis.propostas.tipoDe(s.tipo) || (nat === 'servico' ? 'livre' : ''), sig = (tp && Sis.propostas.TIPOS[tp].sigla) || (Sis.contratos ? Sis.contratos.sigla(s.tipo) : ''), num = clientes.numero(s.clienteId);
    const usados = new Set(store.lista(T, 'orcamento').map((r) => norm(r.dados.codigo || '')));
    let codigo = num ? `SE${num}${sig ? '.' + sig : ''}` : '';
    if (codigo && usados.has(norm(codigo))) { let k = 2; while (usados.has(norm(`${codigo}-${k}`))) k++; codigo = `${codigo}-${k}`; }
    novoOrcamento({ servicoId: sid, clienteId: s.clienteId, codigo, titulo: `${s.tipo || 'Serviço'}${clientes.nome(s.clienteId) ? ' - ' + clientes.nome(s.clienteId) : ''}`, tecnico: !!tp, tipoProp: tp });
  }
  /** O orçamento aberto mudou de situação: o serviço da carteira acompanha. */
  function avisarCarteira() {
    const o = est.orc; if (!o || !o.servicoId || !Sis.comercial || !Sis.comercial.doOrcamento) return;
    salvarAgora();
    Sis.comercial.doOrcamento(o.servicoId, o.status, o.id);
  }
  /** Linha "Serviço em Clientes" no topo do orçamento. */
  function htmlLigado(o) {
    const s = o.servicoId && Sis.comercial ? Sis.comercial.servico(o.servicoId) : null;
    if (s) return `<div class="lg-faixa">${icone('vinculo')}<span>Ligado a <b>${esc(s.tipo || 'Serviço')}</b> em Clientes, ${esc(ETAPA_ROT[s.etapa] || s.etapa)}</span><button class="btn sm ghost" data-a="lg-servico" data-id="${esc(s.id)}">Tudo deste serviço</button><button class="btn sm ghost" data-a="orc-ligar">Trocar</button></div>`;
    if (!o.clienteId || !Sis.comercial) return '';
    return `<div class="lg-faixa solto">${icone('vinculo')}<span>Este orçamento ainda não está ligado a um serviço em Clientes.</span><button class="btn sm" data-a="orc-ligar">Ligar</button></div>`;
  }
  A['orc-ligar'] = () => {
    const o = est.orc; if (!o) return;
    if (!o.clienteId) { ui.toast('Escolha antes o cliente do orçamento.'); return; }
    const l = servicosLivres(o.clienteId);
    ui.abrirModal({
      titulo: 'Ligar a um serviço de Clientes', sub: esc(clientes.nome(o.clienteId)),
      corpo: `<p class="msg" style="margin-top:0">A situação do orçamento e a do serviço passam a andar juntas, e o valor vai para o contrato.</p>
        <div class="lg-ops">${l.map((s) => `<label class="r-perfil"><input type="radio" name="sv" value="${esc(s.id)}" ${o.servicoId === s.id ? 'checked' : ''}><span><b>${esc(s.tipo || 'Serviço')}</b><small>${esc(ETAPA_ROT[s.etapa] || s.etapa)}${s.obs ? ' · ' + esc(String(s.obs).slice(0, 60)) : ''}</small></span></label>`).join('')}
        <label class="r-perfil"><input type="radio" name="sv" value="novo" ${l.length ? '' : 'checked'}><span><b>Criar o serviço agora</b><small>Entra em Clientes na etapa que combina com a situação deste orçamento</small></span></label></div>`,
      botoes: [...(o.servicoId ? [{ rot: 'Desligar', classe: 'danger', esq: true, acao: (m) => { o.servicoId = ''; salvarDepois(true); salvarAgora(); m.fechar(); Sis.desenhar(true); } }] : []), { rot: 'Cancelar' }, { rot: 'Ligar', classe: 'primary', acao: (m) => {
        const r = $('[name=sv]:checked', m.el); if (!r) { ui.toast('Escolha o serviço.'); return; }
        let sid = r.value;
        if (sid === 'novo') sid = Sis.comercial.criar(o.clienteId, o.titulo || 'Serviço', { etapa: o.status === 'enviado' || o.status === 'aprovado' ? 'aberto' : o.status === 'recusado' ? 'recusado' : 'enviar' });
        o.servicoId = sid; salvarDepois(true); salvarAgora(); m.fechar(); Sis.desenhar(true);
        ui.toast('Orçamento ligado ao serviço.');
        if (o.status !== 'elaboracao') avisarCarteira();
      } }],
    });
  };

  /* =========================================================
     Orçamento aberto: topo, abas, planilha, resumo e dados
     ========================================================= */
  const ABAS = [['planilha', 'Planilha', 'planilha'], ['resumo', 'Resumo', 'grafico'], ['dados', 'Dados e condições', 'dados']];
  const NUMS = new Set(['qtd', 'mat', 'mdo']);
  const totHTML = (r) => (r.neg ? '<span class="o-negc">A negociar</span>' : fv(r.tot) + (r.isento ? '<small class="o-isen">sem BDI</small>' : ''));
  const totEtapa = (r, c) => (r.neg ? '<span class="o-negc">A negociar</span>' : `<b class="n">${brl(r.tot)}</b><small>${c.direto ? pct(r.tot / c.direto) : ''}</small>`);
  const pctTxt = (v) => pct(nn(v) / 100, Math.round(nn(v) * 100) % 100 ? 2 : 0);
  const bdiTxt = (o) => pctTxt(o.bdi);
  const impTxt = (o) => pctTxt(o.imposto);
  const baseImpTxt = (o) => (o.impostoBase === 'custo' ? 'sobre o custo direto' : 'sobre custo + BDI');

  function htmlTopo(o) {
    const st = ST[o.status], cli = clientes.nome(o.clienteId);
    if (ehServ(o)) {
      return `<div class="ob-topo o-topo"><a class="btn icon" href="#/orcamentos" aria-label="Voltar para orçamentos">${icone('esq')}</a>
      <div class="tit"><b>${esc(o.titulo || 'Orçamento sem título')}</b><span>Nº ${esc(o.codigo || 's/n')} · ${esc(cli || 'Sem cliente')} · ${esc(nomeServ(o))}</span></div>
      <div class="actions"><span class="o-salvo ${est.salvo}" id="orc-salvo">${est.salvo === 'ok' ? 'Salvo' : 'Salvando…'}</span><button class="chip ${st.c} o-st" data-a="orc-status" aria-label="Situação do orçamento">${st.n}${icone('baixo')}</button>
        ${o.proposta ? `<button class="btn primary" data-a="pr-pdf">${icone('imprimir')}<span>Gerar PDF</span></button>` : ''}
        <button class="btn icon" data-a="orc-mais" aria-label="Mais opções">${icone('pontos')}</button></div></div>`;
    }
    return `<div class="ob-topo o-topo"><a class="btn icon" href="#/orcamentos" aria-label="Voltar para orçamentos">${icone('esq')}</a>
      <div class="tit"><b>${esc(o.titulo || 'Orçamento sem título')}</b><span>Nº ${esc(o.codigo || 's/n')} · ${esc(cli || 'Sem cliente')} · ${MOD[o.modalidade]}</span></div>
      <div class="actions"><button class="chip ${st.c} o-st" data-a="orc-status" aria-label="Situação do orçamento">${st.n}${icone('baixo')}</button>
        <button class="btn" data-a="orc-imprimir">${icone('imprimir')}<span>Imprimir / PDF</span></button>
        <button class="btn o-so-pc" data-a="orc-excel">${icone('planilha')}<span>Excel</span></button>
        <button class="btn icon" data-a="orc-mais" aria-label="Mais opções">${icone('pontos')}</button></div></div>`;
  }
  function htmlKpis(o, c) {
    const d = c.direto;
    const imp = comImposto(o);
    return `<div class="o-kpis ${imp ? 'com-imp' : ''}">
      <div class="o-k"><span>Custo direto</span><b class="n">${brl(c.direto)}</b><small>${o.etapas.length} ${o.etapas.length === 1 ? 'etapa' : 'etapas'} · ${c.nItens} itens · ${c.nSub} subitens</small></div>
      <div class="o-k"><span>Material</span><b class="n">${brl(c.mat)}</b><small>${d ? pct(c.mat / d) : '0%'} do custo direto</small></div>
      <div class="o-k"><span>Mão de obra</span><b class="n">${brl(c.mdo)}</b><small>${d ? pct(c.mdo / d) : '0%'} do custo direto</small></div>
      <div class="o-k"><span>${esc(o.bdiRotulo)}</span><b class="n">${brl(c.bdiValor)}</b><small>${c.isento > 0.005 ? `${bdiTxt(o)} sobre ${brl(c.baseBdi)} (${c.nIsentos} ${c.nIsentos === 1 ? 'isento' : 'isentos'})` : `${bdiTxt(o)} sobre o custo direto`}</small></div>
      ${imp ? `<div class="o-k"><span>${esc(o.impostoRotulo)}</span><b class="n">${brl(c.impostoValor)}</b><small>${impTxt(o)} ${baseImpTxt(o)}</small></div>` : ''}
      <div class="o-k hero"><span>Valor final</span><b class="n">${brl(c.final)}</b><small>${c.nNeg ? `Fora do total: ${c.nNeg} ${c.nNeg === 1 ? 'linha' : 'linhas'} a negociar` : imp ? 'Custo direto + BDI + imposto' : 'Custo direto + BDI'}</small></div>
    </div>`;
  }
  function htmlBarra(o, c) {
    return `<div class="o-b-it o-so-pc"><span>Custo direto</span><b class="n">${brl(c.direto)}</b></div>
      <div class="o-b-it"><span>${esc(o.bdiRotulo)} (${bdiTxt(o)})</span><b class="n">${brl(c.bdiValor)}</b></div>
      ${comImposto(o) ? `<div class="o-b-it"><span>${esc(o.impostoRotulo)} (${impTxt(o)})</span><b class="n">${brl(c.impostoValor)}</b></div>` : ''}
      <div class="o-b-it fim"><span>Valor final</span><b class="n">${brl(c.final)}</b></div>`;
  }

  function renderOrc(el, id, aba) {
    const o = abrirOrc(id);
    if (!o) { el.innerHTML = '<div class="card"><div class="empty"><b>Orçamento não encontrado</b><a href="#/orcamentos">Ver todos os orçamentos</a></div></div>'; return; }
    if (ehServ(o)) { if (aba === 'custos') renderServ(el, o); else renderProposta(el, o); return; }
    est.cel = celular();
    const c = calcular(o);
    trocarHTML(el, `<div class="o-ed" data-aba="${aba}">
      ${htmlTopo(o)}
      ${avisoTabela()}${htmlTrava(o)}${htmlLigado(o)}
      <nav class="ob-abas">${ABAS.map(([k, n, ic]) => `<a href="#/orcamentos/${esc(o.id)}${k === 'planilha' ? '' : '/' + k}" class="${k === aba ? 'ativo' : ''}">${icone(ic)}${n}</a>`).join('')}</nav>
      ${aba !== 'dados' ? `<div id="orc-kpis">${htmlKpis(o, c)}</div>` : ''}
      <div id="orc-corpo">${corpoAba(aba, o, c)}</div>
      ${aba === 'planilha' && o.etapas.length ? `<div class="o-barra" id="orc-barra">${htmlBarra(o, c)}</div>` : ''}
    </div>`);
    posRender(el, aba); travarTela();
  }
  const abaAtual = () => { const ed = $('.o-ed'); return ed ? ed.dataset.aba : null; };
  function corpoAba(aba, o, c) {
    if (aba === 'resumo') return htmlResumo(o, c);
    if (aba === 'dados') return htmlDados(o);
    return htmlPlanilha(o, c);
  }
  /** Redesenha a aba aberta sem refazer a tela toda (mantém a rolagem). */
  function pintar(foco) {
    const corpo = $('#orc-corpo');
    if (!corpo || !est.orc) return;
    fecharPop();
    const aba = abaAtual(), o = est.orc, c = calcular(o);
    est.cel = celular();
    trocarHTML(corpo, corpoAba(aba, o, c));
    const k = $('#orc-kpis'); if (k) k.innerHTML = htmlKpis(o, c);
    const b = $('#orc-barra');
    if (b) b.innerHTML = htmlBarra(o, c);
    else if (aba === 'planilha' && o.etapas.length) corpo.insertAdjacentHTML('afterend', `<div class="o-barra" id="orc-barra">${htmlBarra(o, c)}</div>`);
    posRender(corpo, aba); travarTela();
    if (foco) {
      const f = $(foco);
      if (f) { f.focus({ preventScroll: false }); if (f.tagName === 'INPUT' && f.select) f.select(); f.scrollIntoView({ block: 'nearest' }); }
    }
  }
  function pintarTopo() {
    const t = $('.o-topo');
    if (t && est.orc) t.outerHTML = htmlTopo(est.orc);
  }
  const pintarTudo = () => Sis.desenhar(true);

  function crescerTodos(raiz) {
    const tas = $$('textarea.o-auto', raiz);
    tas.forEach((t) => { t.style.height = 'auto'; });
    const hs = tas.map((t) => t.scrollHeight);
    tas.forEach((t, i) => { t.style.height = hs[i] + 'px'; });
  }
  function crescer(t) { t.style.height = 'auto'; t.style.height = t.scrollHeight + 'px'; }
  function posRender(raiz, aba) {
    crescerTodos(raiz);
    atualizarBotoesHist();
    if (aba === 'dados') {
      const r = $('#orc-d-cli');
      if (r) Sis.seletorCliente(r, { clienteId: est.orc.clienteId, rotulo: 'Cliente', aoMudar: (id) => { mudar((o) => { o.clienteId = id; }, { pintar: false }); pintarTopo(); atualizarLocal(); } });
    }
  }

  /* ---------------- planilha ---------------- */
  function unidadesUsadas(o) {
    const s = new Set(UNIDADES);
    listaOrc().concat([o]).forEach((x) => x.etapas.forEach((e) => cadaLinha(e.itens, '', (l) => { if (l.un) s.add(l.un); })));
    return [...s];
  }
  function htmlPlanilha(o, c) {
    const todas = o.etapas.length && o.etapas.every((e) => est.recolhidas.has(e.id));
    const tool = `<div class="o-tool">
      <button class="btn sm primary" data-a="orc-add-etapa">${icone('mais')}Etapa</button>
      ${o.etapas.length ? `<button class="btn sm ghost" data-a="orc-rec-todas">${icone(todas ? 'expandir' : 'recolher')}${todas ? 'Expandir etapas' : 'Recolher etapas'}</button>` : ''}
      <span class="o-esp"></span>
      <button class="btn icon" data-a="orc-desfazer" title="Desfazer (Ctrl+Z)" aria-label="Desfazer" ${est.desfazer.length ? '' : 'disabled'}>${icone('desfazer')}</button>
      <button class="btn icon" data-a="orc-refazer" title="Refazer (Ctrl+Y)" aria-label="Refazer" ${est.refazer.length ? '' : 'disabled'}>${icone('refazer')}</button>
      <span class="o-salvo ${est.salvo}" id="orc-salvo">${est.salvo === 'ok' ? 'Salvo' : 'Salvando…'}</span></div>
      <datalist id="orc-uns">${unidadesUsadas(o).map((u) => `<option value="${esc(u)}">`).join('')}</datalist>`;
    if (!o.etapas.length) {
      return tool + `<div class="card"><div class="empty"><b>Planilha vazia</b>Comece pelas etapas da obra. Cada etapa recebe itens, e cada item pode ter subitens.
        <div class="actions" style="justify-content:center;margin-top:14px"><button class="btn" data-a="orc-etapas-padrao">Usar as etapas padrão</button><button class="btn primary" data-a="orc-add-etapa">${icone('mais')}Nova etapa</button></div></div></div>`;
    }
    return tool + `<div id="orc-plan">${est.cel ? planilhaCel(o, c) : planilhaPC(o, c)}</div>`
      + (est.cel ? '' : `<p class="o-dica">Enter vai para a linha de baixo · Ctrl+Enter insere um item abaixo · Alt+↑/↓ move a linha · nas quantidades e preços dá para digitar contas, como 12,5*3+2 · na quantidade, =[1.2] usa a do item 1.2 e =[1.2]*10% usa 10% dela (com a conta aberta, clique na outra linha)</p>`);
  }

  function planilhaPC(o, c) {
    let h = `<table class="o-tab"><colgroup><col class="c-n"><col class="c-d"><col class="c-q"><col class="c-u"><col class="c-v"><col class="c-v"><col class="c-pu"><col class="c-t"><col class="c-m"></colgroup>
      <thead><tr><th>Item</th><th>Descrição dos serviços</th><th class="num">Quant.</th><th class="c">Unid.</th><th class="num">Material</th><th class="num">Mão de obra</th><th class="num">Preço unit.</th><th class="num">Total (R$)</th><th><span class="sr">Opções</span></th></tr></thead>`;
    o.etapas.forEach((e, i) => { h += tbodyEtapa(e, i, c); });
    return h + `</table><button class="o-add-et" data-a="orc-add-etapa">${icone('mais')}Nova etapa</button>`;
  }
  function tbodyEtapa(e, i, c) {
    const n = i + 1, r = c.m.get(e.id), rec = est.recolhidas.has(e.id);
    let h = `<tbody class="o-etapa ${rec ? 'rec' : ''}" data-e="${e.id}">
      <tr class="o-et"><td class="o-n"><button class="o-chev" data-a="orc-rec" data-e="${e.id}" aria-label="${rec ? 'Expandir' : 'Recolher'} etapa" aria-expanded="${!rec}">${icone(rec ? 'dir' : 'baixo')}</button><span class="o-badge">${n}</span></td>
        <td colspan="6"><input class="o-in o-et-tit" data-f="titulo" data-e="${e.id}" value="${esc(e.titulo)}" placeholder="Nome da etapa" autocomplete="off"${rec ? ` title="${e.itens.length} ${e.itens.length === 1 ? 'item' : 'itens'} recolhidos"` : ''}></td>
        <td class="num o-tot" data-t="${e.id}" data-k="e">${totEtapa(r, c)}</td>
        <td class="o-ac"><button class="btn icon o-mn" data-a="orc-menu" data-k="etapa" data-e="${e.id}" aria-label="Opções da etapa ${n}">${icone('pontos')}</button></td></tr>`;
    if (!rec && e.obs != null) {
      h += `<tr class="o-obs o-obs-et" data-eo="${e.id}"><td></td><td colspan="7"><div class="o-obs-b">${icone('balao')}<span class="rot">Observação da etapa</span>
        <textarea class="o-in o-auto" data-f="obs" data-e="${e.id}" rows="1" placeholder="Escreva a observação desta etapa">${esc(e.obs)}</textarea></div></td>
        <td class="o-ac"><button class="btn icon" data-a="orc-obs-et-x" data-e="${e.id}" aria-label="Remover observação da etapa" title="Remover observação">${icone('fechar')}</button></td></tr>`;
    }
    if (!rec) {
      cadaLinha(e.itens, String(n), (l, num, nivel) => { h += linhaPC(l, num, nivel, c); });
      h += `<tr class="o-add"><td></td><td colspan="8"><button class="o-addb" data-a="orc-add-item" data-e="${e.id}">${icone('mais')}Item na etapa ${n}</button>${e.itens.length ? '' : '<span class="o-vaz">Etapa sem itens</span>'}</td></tr>`;
    }
    return h + '</tbody>';
  }
  function linhaPC(l, num, nivel, c) {
    const r = c.m.get(l.id), g = temSub(l);
    const cls = ['o-it', nivel > 1 ? 'o-sub' : '', nivel > 2 ? 'o-sub2' : '', g ? 'o-grp' : '', l.neg ? 'o-neg' : ''].filter(Boolean).join(' ');
    const inpN = (f, fmt) => `<td class="o-c"><input class="o-in num${f === 'qtd' && temRef(l.qf) ? ' o-fx' : ''}" data-f="${f}" inputmode="decimal" autocomplete="off" value="${esc(fmt(l[f]))}"${f === 'qtd' && l.qf ? ` title="${temRef(l.qf) ? 'Quantidade calculada' : 'Memória de cálculo'}: =${esc(qfTexto(est.orc, l.qf))}"` : ''}></td>`;
    let h = `<tr class="${cls}" data-l="${l.id}"><td class="o-n"><span class="o-arr" data-arr="${l.id}" title="Arraste para mudar a posição">${icone('arrastar')}</span>${num}</td>
      <td class="o-dc"><div class="sugere"><textarea class="o-in o-desc o-auto" data-f="desc" rows="1" placeholder="${g ? 'Descrição do item' : 'Descrição do serviço'}">${esc(l.desc)}</textarea><div class="lista-sug o-sugs" hidden></div></div></td>`;
    if (g) h += `<td colspan="4" class="o-gcel"><span class="o-gdet" data-g="${l.id}">${l.sub.length} ${l.sub.length === 1 ? 'subitem' : 'subitens'}</span><button class="o-addb" data-a="orc-add-sub" data-l="${l.id}">${icone('mais')}Subitem</button></td><td class="o-pu"></td>`;
    else h += `${inpN('qtd', fq)}<td class="o-c"><input class="o-in o-un" data-f="un" list="orc-uns" autocomplete="off" value="${esc(l.un)}" aria-label="Unidade"></td>${inpN('mat', fv)}${inpN('mdo', fv)}<td class="num o-pu" data-u="${l.id}">${r.unit == null ? '' : fv(r.unit)}</td>`;
    h += `<td class="num o-tot" data-t="${l.id}">${totHTML(r)}</td>
      <td class="o-ac"><button class="btn icon o-mn" data-a="orc-menu" data-k="${nivel > 1 ? 'sub' : 'item'}" data-l="${l.id}" aria-label="Opções do item ${num}">${icone('pontos')}</button></td></tr>`;
    if (l.obs != null) {
      h += `<tr class="o-obs ${nivel > 1 ? 'o-sub' : ''} ${nivel > 2 ? 'o-sub2' : ''}" data-l="${l.id}"><td></td><td colspan="7"><div class="o-obs-b">${icone('balao')}<span class="rot">Observação</span>
        <textarea class="o-in o-auto" data-f="obs" rows="1" placeholder="Escreva a observação deste item">${esc(l.obs)}</textarea></div></td>
        <td class="o-ac"><button class="btn icon" data-a="orc-obs-x" data-l="${l.id}" aria-label="Remover observação" title="Remover observação">${icone('fechar')}</button></td></tr>`;
    }
    return h;
  }

  function planilhaCel(o, c) {
    return o.etapas.map((e, i) => {
      const n = i + 1, r = c.m.get(e.id), rec = est.recolhidas.has(e.id);
      let h = `<section class="o-ce ${rec ? 'rec' : ''}" data-e="${e.id}">
        <div class="o-ce-h"><button class="o-ce-tit" data-a="orc-rec" data-e="${e.id}" aria-expanded="${!rec}"><span class="o-badge">${n}</span><span class="nm">${esc(e.titulo || 'Etapa sem nome')}</span></button>
          <span class="o-ce-tot" data-t="${e.id}" data-k="e">${totEtapa(r, c)}</span>
          <button class="btn icon" data-a="orc-menu" data-k="etapa" data-e="${e.id}" aria-label="Opções da etapa ${n}">${icone('pontos')}</button></div>`;
      if (!rec && e.obs) h += `<button class="o-ce-ob" data-a="orc-obs-et" data-e="${e.id}">${icone('balao')}<span>${esc(e.obs)}</span></button>`;
      if (!rec) {
        h += '<div class="o-ce-l">';
        cadaLinha(e.itens, String(n), (l, num, nivel) => { h += linhaCel(l, num, nivel, c); });
        h += `<button class="o-ce-add" data-a="orc-add-item" data-e="${e.id}">${icone('mais')}Item na etapa ${n}</button></div>`;
      }
      return h + '</section>';
    }).join('') + `<button class="o-add-et" data-a="orc-add-etapa">${icone('mais')}Nova etapa</button>`;
  }
  function linhaCel(l, num, nivel, c) {
    const r = c.m.get(l.id), g = temSub(l);
    const det = g ? `${l.sub.length} ${l.sub.length === 1 ? 'subitem' : 'subitens'}`
      : l.neg ? 'Valores a negociar'
        : [vazio(l.qtd) ? '' : `${fq(l.qtd)} ${l.un || ''}`.trim(), r.unit != null ? `x ${fv(r.unit)}` : ''].filter(Boolean).join(' ');
    return `<button class="o-cl ${nivel > 1 ? 'sub' : ''} ${nivel > 2 ? 'sub2' : ''} ${g ? 'grp' : ''}" data-a="orc-editar" data-l="${l.id}">
      <span class="o-arr" data-arr="${l.id}" aria-label="Arrastar para mudar a posição">${icone('arrastar')}</span><span class="n">${num}</span><span class="d"><span class="tx">${esc(l.desc || 'Sem descrição')}</span>${det ? `<small>${esc(det)}</small>` : ''}${l.obs ? `<small class="ob">${icone('balao')}${esc(l.obs)}</small>` : ''}</span>
      <span class="t" data-t="${l.id}">${totHTML(r)}</span></button>`;
  }

  /** Atualiza só os valores calculados enquanto se digita. */
  /** Quantidades que usam a do item editado mudam na hora, na tela. */
  function atualizarDependentes(campo) {
    const mudou = recalcularQtds(est.orc);
    mudou.forEach((id) => {
      const inp = $(`#orc-corpo tr[data-l="${id}"] [data-f="qtd"]`);
      const l = acharLinha(est.orc, id);
      if (inp && inp !== campo && l) { inp.value = fq(l.linha.qtd); inp.classList.add('o-fx-mudou'); setTimeout(() => inp.classList.remove('o-fx-mudou'), 700); }
    });
  }
  /* Com a conta aberta (=...), clicar em outra linha põe a quantidade dela na conta, como no Excel. */
  document.addEventListener('mousedown', (ev) => {
    const at = document.activeElement;
    if (!at || at.dataset.f !== 'qtd' || !at.closest('#orc-corpo') || !/^=/.test(at.value)) return;
    const i0 = at.selectionStart ?? at.value.length, i1 = at.selectionEnd ?? i0;
    if (!/[=+\-*/(]\s*$/.test(at.value.slice(0, i0))) return;
    const tr = ev.target.closest && ev.target.closest('#orc-corpo tr.o-it[data-l]');
    if (!tr || tr.contains(at)) return;
    const p = acharLinha(est.orc, tr.dataset.l); if (!p || temSub(p.linha)) return;
    ev.preventDefault();
    const ins = `[${numeroDe(est.orc, p.linha.id)}]`;
    at.value = at.value.slice(0, i0) + ins + at.value.slice(i1);
    at.setSelectionRange(i0 + ins.length, i0 + ins.length);
    at.dispatchEvent(new Event('input', { bubbles: true }));
  }, true);
  function atualizarCalculos() {
    const o = est.orc; if (!o) return;
    const c = calcular(o);
    $$('#orc-corpo [data-t]').forEach((td) => { const r = c.m.get(td.dataset.t); if (r) td.innerHTML = td.dataset.k === 'e' ? totEtapa(r, c) : totHTML(r); });
    $$('#orc-corpo [data-u]').forEach((td) => { const r = c.m.get(td.dataset.u); td.textContent = r && r.unit != null ? fv(r.unit) : ''; });
    const k = $('#orc-kpis'); if (k) k.innerHTML = htmlKpis(o, c);
    const b = $('#orc-barra'); if (b) b.innerHTML = htmlBarra(o, c);
  }

  /* ---------------- edição direto na planilha ---------------- */
  const ehCampo = (t) => !!(t && t.closest && t.dataset && t.dataset.f && t.closest('.o-ed'));
  function alvoCampo(t) {
    if (!est.orc) return null;
    if (t.dataset.e) { const e = acharEtapa(est.orc, t.dataset.e); return e ? { obj: e } : null; }
    const tr = t.closest('[data-l]');
    const p = tr && acharLinha(est.orc, tr.dataset.l);
    return p ? { obj: p.linha, pos: p } : null;
  }
  document.addEventListener('focusin', (ev) => {
    const t = ev.target;
    if (!ehCampo(t)) return;
    est.antes = JSON.stringify(est.orc);
    if (t.classList.contains('num')) {
      const a = alvoCampo(t);
      if (a) {
        t._antes = { v: a.obj[t.dataset.f], qf: a.obj.qf };
        t.value = t.dataset.f === 'qtd' && a.obj.qf ? '=' + qfTexto(est.orc, a.obj.qf) : cru(a.obj[t.dataset.f]);
        t.select(); t._selFoco = true;
      }
    }
    if (t.classList.contains('o-desc') && !t._sug) {
      t._sug = true;
      const lid = t.closest('[data-l]').dataset.l;
      ui.sugestoes(t, t.nextElementSibling, fonteCatalogo(lid), (it) => usarCatalogo(lid, it));
    }
  });
  /* O clique que deu foco não desfaz a seleção do número inteiro. */
  document.addEventListener('mouseup', (ev) => { const t = ev.target; if (t && t._selFoco) { ev.preventDefault(); t._selFoco = false; } });
  document.addEventListener('input', (ev) => {
    const t = ev.target;
    if (t) t._selFoco = false;
    if (!ehCampo(t)) return;
    const a = alvoCampo(t); if (!a) return;
    const f = t.dataset.f;
    if (t.tagName === 'TEXTAREA') crescer(t);
    if (NUMS.has(f)) {
      const r = f === 'qtd' ? lerQtd(t.value, est.orc, a.obj.id) : lerNumero(t.value);
      const ruim = r === null || !!(r && r.erro);
      t.classList.toggle('erro', ruim);
      t._erroQtd = r && r.erro ? r.erro : '';
      if (ruim) return;
      a.obj[f] = r.v;
      if (f === 'qtd') { if (r.f) a.obj.qf = r.f; else delete a.obj.qf; t.classList.toggle('o-fx', temRef(r.f)); }
      atualizarDependentes(t);
      if (a.obj.neg && r.v !== null) { delete a.obj.neg; const tr = t.closest('tr'); if (tr) tr.classList.remove('o-neg'); }
      atualizarCalculos();
    } else a.obj[f] = t.value;
    salvarDepois();
  });
  document.addEventListener('focusout', (ev) => {
    const t = ev.target;
    if (est.pintando || !ehCampo(t) || !t.isConnected) return;
    const a = alvoCampo(t); if (!a) return;
    const f = t.dataset.f;
    let repintar = false;
    if (NUMS.has(f)) {
      if (t.classList.contains('erro')) {
        // conta que ficou errada: volta ao valor de antes de entrar no campo
        if (t._erroQtd) ui.toast(t._erroQtd);
        if (t._antes) {
          a.obj[f] = t._antes.v;
          if (f === 'qtd') { if (t._antes.qf) a.obj.qf = t._antes.qf; else delete a.obj.qf; t.classList.toggle('o-fx', temRef(a.obj.qf)); }
          atualizarDependentes(t); atualizarCalculos();
        }
      }
      t.classList.remove('erro'); t._erroQtd = ''; t._antes = null;
      t.value = f === 'qtd' ? fq(a.obj[f]) : fv(a.obj[f]);
      if (f === 'qtd') t.title = a.obj.qf ? `${temRef(a.obj.qf) ? 'Quantidade calculada' : 'Memória de cálculo'}: =${qfTexto(est.orc, a.obj.qf)}` : '';
    } else if (f === 'obs') {
      if (!t.value.trim()) { delete a.obj.obs; repintar = true; } else a.obj.obs = t.value.trim();
    } else {
      const v = t.value.trim();
      if (v !== t.value) t.value = v;
      a.obj[f] = v;
    }
    const agora = JSON.stringify(est.orc);
    if (est.antes && est.antes !== agora) { empilhar(est.antes); salvarDepois(); }
    est.antes = null;
    if (repintar) setTimeout(() => pintar(), 0);
  });
  document.addEventListener('keydown', (ev) => {
    if (!est.orc || Sis.rota().mod !== 'orcamentos' || !$('.o-ed')) return;
    if (ev.key === 'Escape' && popAtual) { ev.preventDefault(); ev.stopPropagation(); fecharPop(); return; }
    if (ui.modalAberto()) return;
    const t = ev.target, mod = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
    const emCampo = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
    if (mod && !ev.shiftKey && k === 'z' && !emCampo) { ev.preventDefault(); desfazer(); return; }
    if (mod && (k === 'y' || (ev.shiftKey && k === 'z')) && !emCampo) { ev.preventDefault(); refazer(); return; }
    if (!ehCampo(t) || ev.defaultPrevented) return;
    const tr = t.closest('[data-l]');
    if (ev.key === 'Enter' && mod) {
      ev.preventDefault();
      if (tr) inserirAbaixo(tr.dataset.l);
      else if (t.dataset.e) addItem(t.dataset.e, { inicio: true });
      return;
    }
    if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') && tr && !t.closest('.o-obs')) {
      ev.preventDefault();
      const f = t.dataset.f, id = tr.dataset.l;
      mover(id, ev.key === 'ArrowUp' ? -1 : 1, `tr.o-it[data-l="${id}"] [data-f="${f}"]`);
      return;
    }
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.altKey) {
      ev.preventDefault();
      focarVizinho(t, 1);
    }
  });
  /** Enter: mesmo campo na linha de baixo (como no Excel). */
  function focarVizinho(t, dir) {
    const f = t.dataset.f;
    if (t.dataset.e) {
      const prox = $(`tbody[data-e="${t.dataset.e}"] tr.o-it [data-f="desc"]`);
      if (prox) prox.focus(); else t.blur();
      return;
    }
    const linhas = $$('#orc-plan tr.o-it').filter((x) => x.querySelector(`[data-f="${f}"]`));
    const atual = t.closest('tr.o-it, tr.o-obs');
    let i = linhas.indexOf(atual);
    if (i < 0 && atual) i = linhas.findIndex((x) => x.dataset.l === atual.dataset.l);
    const alvo = linhas[i + dir];
    if (alvo) { const c = alvo.querySelector(`[data-f="${f}"]`); c.focus(); if (c.select && c.tagName === 'INPUT') c.select(); }
    else t.blur();
  }

  /* ---------------- catálogo: serviços já usados em outros orçamentos ---------------- */
  function catalogo() {
    const mapa = new Map();
    const fontes = listaOrc().filter((o) => o.id !== (est.orc && est.orc.id));
    if (est.orc) fontes.push(est.orc);
    fontes.forEach((o) => {
      const quando = o.atualizadoEm || o.data || '';
      const add = (l) => {
        if (temSub(l) || !l.desc || l.neg || (vazio(l.mat) && vazio(l.mdo))) return;
        const k = norm(l.desc) + '|' + norm(l.un);
        const ex = mapa.get(k);
        if (!ex || quando >= ex.quando) mapa.set(k, { id: l.id, desc: l.desc, un: l.un || '', mat: l.mat, mdo: l.mdo, quando, orc: o.codigo || '' });
      };
      o.etapas.forEach((e) => cadaLinha(e.itens, '', add));
    });
    return [...mapa.values()];
  }
  function fonteCatalogo(lid) {
    let cache = null;
    return (t) => {
      if (t.length < 3) return [];
      if (!cache) cache = catalogo();
      return cache.filter((x) => x.id !== lid && norm(x.desc).includes(t))
        .sort((a, b) => (norm(a.desc).startsWith(t) ? 0 : 1) - (norm(b.desc).startsWith(t) ? 0 : 1) || String(b.quando).localeCompare(String(a.quando)))
        .map((x) => Object.assign({ titulo: x.desc, sub: `${x.un || 'sem unidade'} · material ${fv(nn(x.mat))} · mão de obra ${fv(nn(x.mdo))}${x.orc ? ' · orç. ' + x.orc : ''}` }, x));
    };
  }
  function usarCatalogo(lid, it) {
    mudar((o) => {
      const p = acharLinha(o, lid); if (!p) return;
      Object.assign(p.linha, { desc: it.desc, un: it.un, mat: it.mat, mdo: it.mdo });
      delete p.linha.neg;
    }, { foco: `tr.o-it[data-l="${lid}"] [data-f="qtd"]` });
  }

  /* ---------------- menus ---------------- */
  let popAtual = null, popAncora = null, popY = 0;
  let popVigia = null;
  function fecharPop() { if (popAtual) { popAtual.remove(); popAtual = null; popAncora = null; } if (popVigia) { popVigia(); popVigia = null; } }
  function popover(ancora, itens) {
    if (popAtual && popAncora === ancora) { fecharPop(); return; }
    fecharPop();
    const p = document.createElement('div');
    p.className = 'o-pop'; p.setAttribute('role', 'menu');
    p.innerHTML = itens.map((it, i) => (it === '-' ? '<hr>' : `<button type="button" role="menuitem" data-i="${i}" class="${it.perigo ? 'perigo' : ''} ${it.on ? 'on' : ''}" ${it.off ? 'disabled' : ''}>${it.ic ? icone(it.ic) : '<span class="ic"></span>'}<span>${esc(it.rot)}</span>${it.atalho ? `<kbd>${esc(it.atalho)}</kbd>` : ''}</button>`)).join('');
    document.body.appendChild(p);
    popAtual = p; popAncora = ancora; popY = window.scrollY; popVigia = ui.aoVoltar(() => { popVigia = null; fecharPop(); });
    const r = ancora.getBoundingClientRect(), w = p.offsetWidth, h = p.offsetHeight;
    let x = Math.min(r.right - w, innerWidth - w - 8); if (x < 8) x = 8;
    let y = r.bottom + 4; if (y + h > innerHeight - 8) y = Math.max(8, r.top - h - 4);
    p.style.left = x + 'px'; p.style.top = y + 'px';
    p.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-i]'); if (!b) return;
      const it = itens[+b.dataset.i]; fecharPop(); it.acao();
    });
    p.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const bs = $$('button:not([disabled])', p), i = bs.indexOf(document.activeElement);
      const n = bs[(i + (e.key === 'ArrowDown' ? 1 : bs.length - 1)) % bs.length]; if (n) n.focus();
    });
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(() => { const b = p.querySelector('button:not([disabled])'); if (b) b.focus(); }, 0);
  }
  document.addEventListener('mousedown', (e) => { if (popAtual && !popAtual.contains(e.target) && !(popAncora && popAncora.contains(e.target))) fecharPop(); }, true);
  document.addEventListener('touchstart', (e) => { if (popAtual && !popAtual.contains(e.target) && !(popAncora && popAncora.contains(e.target))) fecharPop(); }, { capture: true, passive: true });
  window.addEventListener('resize', fecharPop);
  window.addEventListener('hashchange', () => { fecharPop(); salvarAgora(); });
  document.addEventListener('scroll', (e) => {
    if (!popAtual) return;
    if (e.target === document ? Math.abs(window.scrollY - popY) > 6 : (e.target.contains && e.target.contains(popAncora))) fecharPop();
  }, true);

  function menuLinha(el) {
    const id = el.dataset.l, o = est.orc, pos = acharLinha(o, id);
    if (!pos) return;
    const sub = !!pos.pai, l = pos.linha, grp = temSub(l), nivel = pos.nivel;
    const it = [{ rot: 'Editar em janela', ic: 'editar', acao: () => editarLinha(id) }];
    if (nivel < MAX_NIVEL) it.push({ rot: 'Adicionar subitem', ic: 'recuar', acao: () => addSub(id) });
    it.push({ rot: sub ? 'Inserir subitem abaixo' : 'Inserir item abaixo', ic: 'mais', atalho: 'Ctrl+Enter', acao: () => inserirAbaixo(id) });
    it.push({ rot: 'Duplicar', ic: 'copiar', acao: () => duplicar(id) });
    it.push('-');
    it.push({ rot: 'Mover para cima', ic: 'cima', atalho: 'Alt+↑', off: pos.idx === 0, acao: () => mover(id, -1) });
    it.push({ rot: 'Mover para baixo', ic: 'baixo', atalho: 'Alt+↓', off: pos.idx === pos.lista.length - 1, acao: () => mover(id, 1) });
    if (!sub) it.push({ rot: 'Mover para outra etapa', ic: 'mover', off: o.etapas.length < 2, acao: () => moverParaEtapa(id) });
    if (nivel < MAX_NIVEL) it.push({ rot: sub ? 'Virar subitem do subitem acima' : 'Virar subitem do item acima', ic: 'recuar', off: pos.idx === 0 || nivel + alturaDe(l) > MAX_NIVEL, acao: () => recuar(id) });
    if (sub) it.push({ rot: nivel === 2 ? 'Virar item da etapa' : `Virar subitem do item ${numeroDe(o, acharLinha(o, pos.pai.id).pai.id)}`, ic: 'avancar', acao: () => avancar(id) });
    it.push('-');
    it.push({ rot: l.obs != null ? 'Remover observação' : 'Adicionar observação', ic: 'balao', acao: () => alternarObs(id) });
    if (!grp) it.push({ rot: l.neg ? 'Tirar "a negociar"' : 'Marcar "a negociar"', ic: 'etiqueta', acao: () => alternarNeg(id) });
    const isento = grp ? folhasDe(l).every((x) => x.semBdi) : !!l.semBdi;
    it.push({ rot: grp ? (isento ? 'Aplicar BDI nos subitens' : 'Isentar subitens de BDI') : isento ? 'Aplicar BDI' : 'Isentar de BDI', ic: 'porcento', acao: () => alternarIsencao(id) });
    it.push('-');
    it.push({ rot: grp ? 'Excluir item e subitens' : 'Excluir', ic: 'lixo', perigo: true, acao: () => excluirLinha(id) });
    popover(el, it);
  }
  function menuEtapa(el) {
    const eid = el.dataset.e, o = est.orc, i = o.etapas.findIndex((e) => e.id === eid);
    if (i < 0) return;
    const rec = est.recolhidas.has(eid);
    popover(el, [
      { rot: 'Adicionar item', ic: 'mais', acao: () => addItem(eid) },
      { rot: 'Renomear etapa', ic: 'editar', acao: () => renomearEtapa(eid) },
      ...(o.etapas[i].obs == null || (est.cel && !o.etapas[i].obs)
        ? [{ rot: 'Adicionar observação', ic: 'balao', acao: () => obsEtapa(eid) }]
        : est.cel
        ? [{ rot: 'Editar observação', ic: 'balao', acao: () => obsEtapa(eid) }, { rot: 'Remover observação', ic: 'fechar', acao: () => obsEtapa(eid, true) }]
        : [{ rot: 'Remover observação', ic: 'balao', acao: () => obsEtapa(eid, true) }]),
      { rot: 'Inserir etapa abaixo', ic: 'mais', acao: () => addEtapa(eid) },
      { rot: 'Duplicar etapa', ic: 'copiar', acao: () => duplicarEtapa(eid) },
      '-',
      { rot: 'Mover para cima', ic: 'cima', off: i === 0, acao: () => moverEtapa(eid, -1) },
      { rot: 'Mover para baixo', ic: 'baixo', off: i === o.etapas.length - 1, acao: () => moverEtapa(eid, 1) },
      { rot: rec ? 'Expandir' : 'Recolher', ic: rec ? 'expandir' : 'recolher', acao: () => alternarRec(eid) },
      '-',
      { rot: 'Excluir etapa', ic: 'lixo', perigo: true, acao: () => excluirEtapa(eid) },
    ]);
  }

  /* ---------------- operações nas linhas ---------------- */
  const focoDesc = (id) => `tr.o-it[data-l="${id}"] [data-f="desc"]`;
  function virarGrupo(l) {
    if (temSub(l)) return false;
    const tinha = !vazio(l.qtd) || !vazio(l.mat) || !vazio(l.mdo) || !!l.neg;
    l.sub = [];
    if (tinha) {
      const s = novaLinha({ desc: l.desc, un: l.un, qtd: l.qtd, mat: l.mat, mdo: l.mdo });
      if (l.qf) s.qf = l.qf;
      if (l.neg) s.neg = true;
      l.sub.push(s);
    }
    ['un', 'qtd', 'mat', 'mdo', 'qf', 'neg'].forEach((k) => { delete l[k]; });
    return tinha;
  }
  function limparGrupo(l) { if (Array.isArray(l.sub) && !l.sub.length) { delete l.sub; Object.assign(l, { un: '', qtd: null, mat: null, mdo: null }); } }
  /** Insere uma linha nova: alvo = { etapa, abaixoDe } para item ou { pai, abaixoDe } para subitem. */
  function inserirLinha(o, alvo, n) {
    let moveu = false;
    if (alvo.pai) {
      const p = acharLinha(o, alvo.pai);
      if (!p || p.nivel >= MAX_NIVEL) return false;
      moveu = virarGrupo(p.linha);
      const k = alvo.abaixoDe ? p.linha.sub.findIndex((x) => x.id === alvo.abaixoDe) : -1;
      p.linha.sub.splice(k >= 0 ? k + 1 : p.linha.sub.length, 0, n);
      est.recolhidas.delete(p.etapa.id);
    } else {
      const e = acharEtapa(o, alvo.etapa);
      if (!e) return false;
      const k = alvo.abaixoDe ? e.itens.findIndex((x) => x.id === alvo.abaixoDe) : -1;
      e.itens.splice(alvo.inicio ? 0 : k >= 0 ? k + 1 : e.itens.length, 0, n);
      est.recolhidas.delete(e.id);
    }
    if (moveu) setTimeout(() => ui.toast('O item virou grupo: os valores dele passaram para o primeiro subitem.'), 0);
    return true;
  }
  function addItem(eid, { abaixoDe = null, inicio = false } = {}) {
    const alvo = { etapa: eid, abaixoDe, inicio };
    if (est.cel) { editarLinha(null, alvo); return; }
    const n = novaLinha();
    mudar((o) => inserirLinha(o, alvo, n), { foco: focoDesc(n.id) });
  }
  function addSub(lid, abaixoDe = null) {
    const alvo = { pai: lid, abaixoDe };
    if (est.cel) { editarLinha(null, alvo); return; }
    const n = novaLinha();
    mudar((o) => inserirLinha(o, alvo, n), { foco: focoDesc(n.id) });
  }
  function inserirAbaixo(id) {
    const pos = acharLinha(est.orc, id); if (!pos) return;
    if (pos.pai) addSub(pos.pai.id, id); else addItem(pos.etapa.id, { abaixoDe: id });
  }
  function duplicar(id) {
    let nid = null;
    mudar((o) => {
      const p = acharLinha(o, id); if (!p) return;
      const mapa = new Map(); const n = novosIds(copia(p.linha), mapa); remapearRefs([n], mapa); nid = n.id;
      p.lista.splice(p.idx + 1, 0, n);
    }, { foco: null });
    if (nid && !est.cel) { const f = $(focoDesc(nid)); if (f) f.focus(); }
    ui.toast('Linha duplicada.');
  }
  function mover(id, dir, foco = null) {
    const p = acharLinha(est.orc, id);
    if (!p || p.idx + dir < 0 || p.idx + dir >= p.lista.length) return;
    mudar((o) => { const q = acharLinha(o, id); const [x] = q.lista.splice(q.idx, 1); q.lista.splice(q.idx + dir, 0, x); }, { foco });
  }
  function moverParaEtapa(id) {
    const o = est.orc, p = acharLinha(o, id); if (!p || p.pai) return;
    const opcoes = o.etapas.map((e, i) => ({ e, i })).filter((x) => x.e.id !== p.etapa.id);
    ui.abrirModal({
      titulo: `Mover o item ${numeroDe(o, id)}`, sub: esc(p.linha.desc || 'Sem descrição'), folha: true,
      corpo: `<label class="f"><span>Para a etapa</span><select class="inp" name="etapa">${opcoes.map((x) => `<option value="${x.e.id}">${x.i + 1}. ${esc(x.e.titulo || 'Etapa sem nome')}</option>`).join('')}</select></label>
        <p class="small muted">O item entra no fim da etapa escolhida${temSub(p.linha) ? ', com os subitens' : ''}.</p>`,
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Mover', classe: 'primary', acao: (m) => {
          const dest = $('[name=etapa]', m.el).value;
          m.fechar();
          mudar((x) => { const q = acharLinha(x, id); const [l] = q.lista.splice(q.idx, 1); const e = acharEtapa(x, dest); e.itens.push(l); est.recolhidas.delete(dest); });
          ui.toast(`Item movido para a etapa ${o.etapas.findIndex((e) => e.id === dest) + 1}.`);
        },
      }],
    });
  }
  function recuar(id) {
    const p = acharLinha(est.orc, id);
    if (!p || p.idx === 0 || p.nivel + alturaDe(p.linha) > MAX_NIVEL) return;
    mudar((o) => {
      const q = acharLinha(o, id), anterior = q.lista[q.idx - 1];
      const [l] = q.lista.splice(q.idx, 1);
      virarGrupo(anterior);
      if (!temSub(l)) delete l.sub;
      anterior.sub.push(l);
    }, { foco: est.cel ? null : focoDesc(id) });
  }
  /* ---------- arrastar itens para mudar a posição ----------
     Item vai para qualquer posição de qualquer etapa; item sem subitens também pode entrar num grupo
     (vira subitem) e subitem pode sair do grupo (vira item). Item com subitens leva os subitens junto. */
  const ARR = { on: false };
  const linhasDom = (id) => [...document.querySelectorAll(est.cel ? `#orc-plan .o-cl[data-l="${id}"]` : `#orc-plan tr[data-l="${id}"]`)];
  const caixa = (els) => {
    const rs = els.map((e) => e.getBoundingClientRect()).filter((r) => r.height);
    return rs.length ? { top: Math.min(...rs.map((r) => r.top)), bottom: Math.max(...rs.map((r) => r.bottom)), left: Math.min(...rs.map((r) => r.left)), right: Math.max(...rs.map((r) => r.right)) } : null;
  };
  /** Onde a linha arrastada entraria com o ponteiro na altura y: { e, pai, idx, nivel, y, x0, x1 }.
      Entra num grupo quando o ponteiro está nos subitens dele e a linha (com os subitens dela) cabe nos 3 níveis. */
  function alvoArraste(y) {
    const o = est.orc, id = ARR.id, alt = alturaDe(ARR.linha);
    const conts = o.etapas.map((e) => ({ e, el: document.querySelector(`#orc-plan [data-e="${e.id}"]${est.cel ? '.o-ce' : '.o-etapa'}`) })).filter((c) => c.el);
    if (!conts.length) return null;
    let c = conts.find((x) => { const r = x.el.getBoundingClientRect(); return y >= r.top && y <= r.bottom; });
    if (!c) c = y < conts[0].el.getBoundingClientRect().top ? conts[0] : conts[conts.length - 1];
    const rc = c.el.getBoundingClientRect();
    const recuo = (nivel) => rc.left + 8 + (nivel - 1) * (est.cel ? 22 : 26);
    const alvo = (pai, idx, nivel, yy, rec = false) => ({ e: c.e.id, pai, idx, nivel, y: yy, x0: recuo(nivel), x1: rc.right - 8, rec });
    const cab = c.el.querySelector(est.cel ? '.o-ce-h' : 'tr.o-et').getBoundingClientRect();
    if (est.recolhidas.has(c.e.id)) return alvo(null, c.e.itens.filter((l) => l.id !== id).length, 1, cab.bottom, true);
    const fora = new Set([id, ...descendentes(ARR.linha).map((x) => x.id)]);
    const blocoDe = (l) => caixa([...linhasDom(l.id), ...descendentes(l).filter((x) => !fora.has(x.id)).flatMap((x) => linhasDom(x.id))]);
    const lista = (ls, pai, nivel, yIni) => {
      const its = ls.filter((l) => l.id !== id);
      let idx = 0, yL = yIni;
      for (const l of its) {
        const principal = caixa(linhasDom(l.id).slice(0, 1)), bloco = blocoDe(l);
        if (!principal || !bloco) continue;
        const meio = (principal.top + principal.bottom) / 2;
        const cabeDentro = temSub(l) && nivel + alt <= MAX_NIVEL;
        if (cabeDentro && y >= meio && y <= bloco.bottom) return lista(l.sub, l.id, nivel + 1, principal.bottom);
        if (y < (temSub(l) ? meio : (bloco.top + bloco.bottom) / 2)) return alvo(pai, idx, nivel, bloco.top);
        idx++; yL = bloco.bottom;
      }
      return alvo(pai, idx, nivel, yL);
    };
    return lista(c.e.itens, null, 1, cab.bottom);
  }
  function iniciarArraste(id, ev, alca) {
    const p = acharLinha(est.orc, id); if (!p) return;
    Object.assign(ARR, { on: false, id, linha: p.linha, x: ev.clientX, y: ev.clientY, y0: ev.clientY, alvo: null, pid: ev.pointerId, alca });
    try { alca.setPointerCapture(ev.pointerId); } catch (e) { /* sem captura */ }
    window.addEventListener('pointermove', moverArraste);
    window.addEventListener('pointerup', soltarArraste);
    window.addEventListener('pointercancel', cancelarArraste);
    window.addEventListener('keydown', teclaArraste);
  }
  function comecarDeVerdade() {
    ARR.on = true;
    const ids = [ARR.id, ...descendentes(ARR.linha).map((x) => x.id)];
    ARR.els = ids.flatMap(linhasDom);
    ARR.els.forEach((e) => e.classList.add('o-arrastado'));
    document.body.classList.add('o-arrastando');
    const num = numeroDe(est.orc, ARR.id);
    ARR.fant = document.createElement('div');
    ARR.fant.className = 'o-fant';
    ARR.fant.innerHTML = `<b>${esc(num)}</b> ${esc(ARR.linha.desc || 'Sem descrição')}${temSub(ARR.linha) ? ` <small>com ${descendentes(ARR.linha).length} ${descendentes(ARR.linha).length === 1 ? 'subitem' : 'subitens'}</small>` : ''}`;
    ARR.ind = document.createElement('div');
    ARR.ind.className = 'o-ind';
    document.body.append(ARR.fant, ARR.ind);
    const passo = () => {
      if (!ARR.on) return;
      const m = 70, v = ARR.y < m ? -Math.ceil((m - ARR.y) / 5) : ARR.y > innerHeight - m ? Math.ceil((ARR.y - innerHeight + m) / 5) : 0;
      if (v) window.scrollBy(0, v);
      desenharArraste();
      ARR.raf = requestAnimationFrame(passo);
    };
    ARR.raf = requestAnimationFrame(passo);
  }
  function desenharArraste() {
    ARR.fant.style.transform = `translate(${ARR.x + 14}px, ${ARR.y - 12}px)`;
    const a = alvoArraste(ARR.y);
    ARR.alvo = a;
    if (!a) { ARR.ind.hidden = true; return; }
    ARR.ind.hidden = false;
    ARR.ind.classList.toggle('sub', a.nivel > 1);
    ARR.ind.classList.toggle('rec', !!a.rec);
    Object.assign(ARR.ind.style, { top: `${a.y - 1.5}px`, left: `${a.x0}px`, width: `${Math.max(40, a.x1 - a.x0)}px` });
  }
  function moverArraste(ev) {
    if (ev.pointerId !== ARR.pid) return;
    ARR.x = ev.clientX; ARR.y = ev.clientY;
    if (!ARR.on) { if (Math.abs(ev.clientY - ARR.y0) < 5) return; comecarDeVerdade(); }
    ev.preventDefault();
  }
  function encerrarArraste() {
    cancelAnimationFrame(ARR.raf);
    window.removeEventListener('pointermove', moverArraste);
    window.removeEventListener('pointerup', soltarArraste);
    window.removeEventListener('pointercancel', cancelarArraste);
    window.removeEventListener('keydown', teclaArraste);
    (ARR.els || []).forEach((e) => e.classList.remove('o-arrastado'));
    document.body.classList.remove('o-arrastando');
    if (ARR.fant) ARR.fant.remove();
    if (ARR.ind) ARR.ind.remove();
    const estava = ARR.on;
    Object.assign(ARR, { on: false, els: null, fant: null, ind: null });
    return estava;
  }
  function cancelarArraste() { encerrarArraste(); }
  function teclaArraste(ev) { if (ev.key === 'Escape') { ev.preventDefault(); encerrarArraste(); } }
  function soltarArraste(ev) {
    if (ev.pointerId !== ARR.pid) return;
    if (ARR.on) desenharArraste();
    const a = ARR.alvo, id = ARR.id;
    if (!encerrarArraste() || !a) return;
    soltarLinha(id, a);
  }
  /** Move a linha para o alvo (índices contados sem a própria linha). */
  function soltarLinha(id, a) {
    const p = acharLinha(est.orc, id); if (!p) return;
    if (a.nivel + alturaDe(p.linha) - 1 > MAX_NIVEL) return;
    const igual = (p.pai ? p.pai.id : null) === a.pai && p.etapa.id === a.e && p.idx === a.idx;
    if (igual) return;
    const de = p.nivel;
    mudar((o) => {
      const q = acharLinha(o, id);
      const [l] = q.lista.splice(q.idx, 1);
      if (q.pai) limparGrupo(q.pai);
      if (a.pai) acharLinha(o, a.pai).linha.sub.splice(a.idx, 0, l);
      else acharEtapa(o, a.e).itens.splice(a.idx, 0, l);
    }, { foco: null });
    const num = numeroDe(est.orc, id);
    if (a.rec) ui.toast(`Item movido para o fim da etapa ${num.split('.')[0]}.`);
    else if (de !== a.nivel) ui.toast(`Agora é o ${a.nivel === 1 ? 'item' : 'subitem'} ${num}.`);
    const el = linhasDom(id)[0];
    if (el) { el.classList.add('o-solto'); setTimeout(() => el.classList.remove('o-solto'), 900); }
  }
  document.addEventListener('pointerdown', (ev) => {
    const h = ev.target.closest && ev.target.closest('#orc-plan [data-arr]');
    if (!h || !est.orc || travado() || ev.button > 0 || ARR.id && ARR.on) return;
    ev.preventDefault();
    iniciarArraste(h.dataset.arr, ev, h);
  });
  // a alça não abre a edição do item (no celular a linha inteira é um botão)
  document.addEventListener('click', (ev) => { if (ev.target.closest && ev.target.closest('#orc-plan [data-arr]')) { ev.preventDefault(); ev.stopPropagation(); } }, true);

  function avancar(id) {
    const p = acharLinha(est.orc, id); if (!p || !p.pai) return;
    mudar((o) => {
      const q = acharLinha(o, id), pai = q.pai;
      const [l] = pai.sub.splice(q.idx, 1);
      const pp = acharLinha(o, pai.id);
      pp.lista.splice(pp.idx + 1, 0, l);
      limparGrupo(pai);
    }, { foco: est.cel ? null : focoDesc(id) });
  }
  function alternarObs(id) {
    const p = acharLinha(est.orc, id); if (!p) return;
    if (p.linha.obs != null) { mudar((o) => { delete acharLinha(o, id).linha.obs; }); return; }
    if (est.cel) { editarLinha(id, null, 'obs'); return; }
    mudar((o) => { acharLinha(o, id).linha.obs = ''; }, { foco: `tr.o-obs[data-l="${id}"] textarea` });
  }
  function alternarNeg(id) {
    const p = acharLinha(est.orc, id); if (!p) return;
    const vira = !p.linha.neg;
    mudar((o) => { const l = acharLinha(o, id).linha; if (vira) l.neg = true; else delete l.neg; });
    ui.toast(vira ? 'Linha marcada como "a negociar": fica fora do total.' : 'A linha voltou a entrar no total.');
  }
  /** Item isento de BDI: entra no custo direto, mas fica fora da base do BDI. Num item com subitens, vale para todos. */
  function alternarIsencao(id) {
    const p = acharLinha(est.orc, id); if (!p) return;
    const grp = temSub(p.linha);
    const vira = grp ? !folhasDe(p.linha).every((x) => x.semBdi) : !p.linha.semBdi;
    mudar((o) => {
      const l = acharLinha(o, id).linha;
      (grp ? folhasDe(l) : [l]).forEach((x) => { if (vira) x.semBdi = true; else delete x.semBdi; });
    });
    ui.toast(vira ? (grp ? 'Subitens isentos de BDI: ficam fora da base do BDI.' : 'Item isento de BDI: fica fora da base do BDI.') : 'O BDI volta a incidir sobre ' + (grp ? 'os subitens.' : 'o item.'));
  }
  async function excluirLinha(id) {
    const p = acharLinha(est.orc, id); if (!p) return;
    const num = numeroDe(est.orc, id);
    if (temSub(p.linha)) {
      const ok = await ui.confirmar({ titulo: `Excluir o item ${num}?`, msg: `O item "${p.linha.desc || 'sem descrição'}" e os ${descendentes(p.linha).length} subitens dele saem do orçamento.`, ok: 'Excluir', perigo: true });
      if (!ok) return;
    }
    const saem = new Set([id, ...descendentes(p.linha).map((x) => x.id)]);
    const usam = []; est.orc.etapas.forEach((e, i) => cadaLinha(e.itens, String(i + 1), (l, n) => { if (!saem.has(l.id) && refsDe(l.qf).some((r) => saem.has(r))) usam.push(n); }));
    mudar((o) => { const q = acharLinha(o, id); q.lista.splice(q.idx, 1); if (q.pai) limparGrupo(q.pai); });
    ui.toast(`Item ${num} excluído.${usam.length ? ` ${usam.length === 1 ? 'O item' : 'Os itens'} ${usam.join(', ')} ${usam.length === 1 ? 'usava' : 'usavam'} a quantidade dele e ${usam.length === 1 ? 'ficou' : 'ficaram'} com o número fixo.` : ''} Ctrl+Z ou o botão Desfazer traz de volta.`);
  }

  /* ---------------- operações nas etapas ---------------- */
  function addEtapa(abaixoDe) {
    const ins = (titulo) => {
      const n = novaEtapa(titulo);
      mudar((o) => { const k = abaixoDe ? o.etapas.findIndex((e) => e.id === abaixoDe) : -1; o.etapas.splice(k >= 0 ? k + 1 : o.etapas.length, 0, n); }, { foco: est.cel ? null : `input[data-e="${n.id}"]` });
      return n;
    };
    if (est.cel) { pedirNomeEtapa('Nova etapa', '', (t) => ins(t)); return; }
    ins('');
  }
  function pedirNomeEtapa(titulo, valor, cb) {
    ui.abrirModal({
      titulo, folha: true,
      corpo: `<label class="f req"><span>Nome da etapa</span><input class="inp" name="nome" value="${esc(valor)}" placeholder="Ex.: IMPERMEABILIZAÇÃO" autofocus></label>`,
      aoAbrir: (el) => { const i = $('[name=nome]', el); setTimeout(() => i.focus(), 60); i.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('.mf .primary', el.parentNode).click(); } }); },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => { const v = $('[name=nome]', m.el).value.trim(); if (!v) { $('[name=nome]', m.el).classList.add('erro'); return; } m.fechar(); cb(v); } }],
    });
  }
  function renomearEtapa(eid) {
    if (!est.cel) { const i = $(`input[data-e="${eid}"]`); if (i) { i.focus(); i.select(); } return; }
    const e = acharEtapa(est.orc, eid); if (!e) return;
    pedirNomeEtapa('Renomear etapa', e.titulo, (t) => mudar((o) => { acharEtapa(o, eid).titulo = t; }));
  }
  /** Observação da etapa: sai logo abaixo do nome da etapa, na tela, na impressão e no Excel. */
  function obsEtapa(eid, remover = false) {
    const e = acharEtapa(est.orc, eid); if (!e) return;
    if (remover) { mudar((o) => { delete acharEtapa(o, eid).obs; }); return; }
    if (!est.cel) {
      est.recolhidas.delete(eid);
      mudar((o) => { const x = acharEtapa(o, eid); if (x.obs == null) x.obs = ''; }, { foco: `tr.o-obs-et[data-eo="${eid}"] textarea` });
      return;
    }
    ui.abrirModal({
      titulo: 'Observação da etapa', sub: esc(e.titulo || ''), folha: true,
      corpo: `<label class="f"><span>Observação</span><textarea class="inp" name="obs" rows="4" placeholder="Sai logo abaixo do nome da etapa">${esc(e.obs || '')}</textarea></label>`,
      aoAbrir: (el) => { setTimeout(() => $('[name=obs]', el).focus(), 60); },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (m) => { const v = $('[name=obs]', m.el).value.trim(); m.fechar(); mudar((o) => { const x = acharEtapa(o, eid); if (v) x.obs = v; else delete x.obs; }); } }],
    });
  }
  function duplicarEtapa(eid) {
    mudar((o) => { const i = o.etapas.findIndex((e) => e.id === eid); const mapa = new Map(); const n = novosIds(copia(o.etapas[i]), mapa); remapearRefs([n], mapa); n.titulo = (n.titulo + ' (cópia)').trim(); o.etapas.splice(i + 1, 0, n); });
    ui.toast('Etapa duplicada.');
  }
  function moverEtapa(eid, dir) {
    mudar((o) => { const i = o.etapas.findIndex((e) => e.id === eid); if (i + dir < 0 || i + dir >= o.etapas.length) return; const [e] = o.etapas.splice(i, 1); o.etapas.splice(i + dir, 0, e); });
  }
  async function excluirEtapa(eid) {
    const o = est.orc, i = o.etapas.findIndex((e) => e.id === eid); if (i < 0) return;
    const e = o.etapas[i];
    if (e.itens.length) {
      let n = 0; cadaLinha(e.itens, '', () => { n++; });
      const ok = await ui.confirmar({ titulo: `Excluir a etapa ${i + 1}?`, msg: `"${e.titulo || 'Etapa sem nome'}" tem ${n} ${n === 1 ? 'linha' : 'linhas'} que também serão excluídas.`, ok: 'Excluir etapa', perigo: true });
      if (!ok) return;
    }
    mudar((x) => { x.etapas.splice(x.etapas.findIndex((y) => y.id === eid), 1); });
    ui.toast(`Etapa ${i + 1} excluída. Desfazer traz de volta.`);
  }
  function alternarRec(eid) {
    if (est.recolhidas.has(eid)) est.recolhidas.delete(eid); else est.recolhidas.add(eid);
    pintar();
  }

  /* ---------------- janela de edição (celular e "Editar em janela") ---------------- */
  function editarLinha(id, alvo = null, focar = null) {
    const o = est.orc;
    const pos = id ? acharLinha(o, id) : null;
    if (id && !pos) return;
    const l = pos ? copia(pos.linha) : novaLinha();
    const sub = pos ? !!pos.pai : !!(alvo && alvo.pai);
    const grp = pos && temSub(pos.linha);
    const nivel = pos ? pos.nivel : alvo && alvo.pai ? acharLinha(o, alvo.pai).nivel + 1 : 1;
    const refOps = [];
    o.etapas.forEach((e, i) => cadaLinha(e.itens, String(i + 1), (x, n) => { if (!temSub(x) && x.id !== id && !(id && usaQtdDe(o, x.id, id)) && !vazio(x.qtd)) refOps.push({ n, x }); }));
    let num;
    if (pos) num = numeroDe(o, id);
    else if (alvo.pai) { const p = acharLinha(o, alvo.pai); num = numeroDe(o, alvo.pai) + '.' + ((p.linha.sub || []).length + (temSub(p.linha) ? 1 : (vazio(p.linha.qtd) && vazio(p.linha.mat) && vazio(p.linha.mdo) ? 1 : 2))); }
    else { const e = acharEtapa(o, alvo.etapa); num = `${o.etapas.indexOf(e) + 1}.${e.itens.length + 1}`; }
    const titulo = pos ? `${sub ? 'Subitem' : 'Item'} ${num}` : `Novo ${sub ? 'subitem' : 'item'}`;
    const acoes = pos ? [
      nivel < MAX_NIVEL ? ['addsub', 'recuar', 'Adicionar subitem'] : null,
      ['abaixo', 'mais', sub ? 'Subitem abaixo' : 'Item abaixo'],
      ['dup', 'copiar', 'Duplicar'],
      ['cima', 'cima', 'Subir', pos.idx === 0],
      ['baixo', 'baixo', 'Descer', pos.idx === pos.lista.length - 1],
      !sub ? ['etapa', 'mover', 'Outra etapa', o.etapas.length < 2] : null,
      nivel < MAX_NIVEL ? ['recuar', 'recuar', 'Virar subitem', pos.idx === 0 || nivel + alturaDe(pos.linha) > MAX_NIVEL] : null,
      sub ? ['avancar', 'avancar', nivel === 2 ? 'Virar item' : 'Subir um nível'] : null,
    ].filter(Boolean) : [];
    const m = ui.abrirModal({
      titulo, sub: pos ? '' : `Entra como ${num}`, folha: true,
      corpo: `<label class="f req"><span>Descrição${grp ? ' do item' : ' do serviço'}</span><div class="sugere"><textarea class="inp" name="desc" rows="3" placeholder="Ex.: Pintura em parede acrílico acetinado">${esc(l.desc)}</textarea><div class="lista-sug" hidden></div></div></label>
        ${grp ? `<p class="small muted o-grp-nota">${icone('info')}Este item é a soma dos ${pos.linha.sub.length} subitens dele. Quantidade e preços ficam nos subitens.</p>` : `
        <div class="grid2 o-mg">
          <label class="f"><span>Quantidade</span><input class="inp money" name="qtd" inputmode="decimal" value="${esc(l.qf ? '=' + qfTexto(o, l.qf) : cru(l.qtd))}" autocomplete="off"></label>
          <label class="f"><span>Unidade</span><input class="inp" name="un" list="orc-uns" value="${esc(l.un)}" autocomplete="off"></label>
          <div class="o-uns span2">${UNIDADES.slice(0, 9).map((u) => `<button type="button" class="o-un-b ${l.un === u ? 'on' : ''}" data-u="${esc(u)}">${esc(u)}</button>`).join('')}</div>
          <label class="f"><span>Material (R$ por unidade)</span><input class="inp money" name="mat" inputmode="decimal" value="${esc(cru(l.mat))}" autocomplete="off"></label>
          <label class="f"><span>Mão de obra (R$ por unidade)</span><input class="inp money" name="mdo" inputmode="decimal" value="${esc(cru(l.mdo))}" autocomplete="off"></label>
        </div>
        ${refOps.length ? `<div class="o-refq"><button type="button" class="btn suave sm" data-refq>${icone('vinculo')}Usar a quantidade de outro item</button>
          <div class="o-refq-p" hidden>
            <label class="f"><span>Item</span><select class="inp" name="refq">${refOps.map(({ n, x }) => `<option value="${n}">${esc(n)} ${esc((x.desc || 'Sem descrição').slice(0, 60))} (${fq(x.qtd)}${x.un ? ' ' + esc(x.un) : ''})</option>`).join('')}</select></label>
            <label class="f o-refq-pc"><span>Percentual</span><input class="inp money" name="refp" inputmode="decimal" value="100" autocomplete="off"></label>
            <button type="button" class="btn primary sm" data-refq-ok>Usar</button>
          </div>
          <p class="small muted o-refq-dica">Também dá para digitar: <b>=[1.2]</b> usa a quantidade do item 1.2, <b>=[1.2]*10%</b> usa 10% dela, <b>=[1.2]+[1.3]</b> soma as duas.</p></div>` : ''}
        <div class="o-prev" data-prev></div>
        <label class="chk"><input type="checkbox" name="neg" ${l.neg ? 'checked' : ''}> <span>Valores a negociar (fica fora do total)</span></label>
        <label class="chk"><input type="checkbox" name="semBdi" ${l.semBdi ? 'checked' : ''}> <span>Isento de BDI (entra no custo, fica fora da base do BDI)</span></label>`}
        <label class="f"><span>Observação</span><textarea class="inp" name="obs" rows="2" placeholder="Opcional. Aparece logo abaixo da linha">${esc(l.obs || '')}</textarea></label>
        ${acoes.length ? `<div class="o-m-acoes">${acoes.map(([k, ic, rot, off]) => `<button type="button" class="btn sm" data-ma="${k}" ${off ? 'disabled' : ''}>${icone(ic)}${rot}</button>`).join('')}</div>` : ''}`,
      aoAbrir: (el, mm) => {
        const q = (n) => $(`[name=${n}]`, el);
        const prev = $('[data-prev]', el);
        const atualizar = () => {
          if (!prev) return;
          const v = ['qtd', 'mat', 'mdo'].map((n) => (n === 'qtd' ? lerQtd(q(n).value, o, pos ? id : null) : lerNumero(q(n).value)));
          ['qtd', 'mat', 'mdo'].forEach((n, i) => q(n).classList.toggle('erro', v[i] === null || !!(v[i] && v[i].erro)));
          if (v[0] && v[0].erro) { prev.innerHTML = `<span class="aviso-campo">${esc(v[0].erro)}</span>`; return; }
          if (v.some((x) => x === null)) { prev.innerHTML = '<span class="aviso-campo">Confira os números digitados.</span>'; return; }
          const [qq, a, b] = v.map((x) => nn(x.v));
          const conta = v[0].f ? `<span>Quantidade <b class="n">${fq(v[0].v)}</b></span>` : '';
          prev.innerHTML = `${conta}<span>Preço unitário <b class="n">${brl(a + b)}</b></span><span>Total <b class="n">${q('neg').checked ? 'A negociar' : brl(qq * (a + b))}</b></span>`;
        };
        if (prev) { ['qtd', 'mat', 'mdo'].forEach((n) => q(n).addEventListener('input', atualizar)); q('neg').addEventListener('change', atualizar); atualizar(); }
        const bRef = $('[data-refq]', el);
        if (bRef) {
          const painel = $('.o-refq-p', el);
          bRef.addEventListener('click', () => { painel.hidden = !painel.hidden; if (!painel.hidden) q('refq').focus(); });
          $('[data-refq-ok]', el).addEventListener('click', () => {
            const pc = lerNumero(q('refp').value);
            if (!pc || pc.v == null) { q('refp').classList.add('erro'); q('refp').focus(); return; }
            q('refp').classList.remove('erro');
            const pcs = String(pc.v).replace('.', ',');
            q('qtd').value = `=[${q('refq').value}]${pc.v === 100 ? '' : `*${pcs}%`}`;
            painel.hidden = true;
            atualizar(); q('qtd').focus();
          });
        }
        $$('.o-un-b', el).forEach((b) => b.addEventListener('click', () => { q('un').value = b.dataset.u; $$('.o-un-b', el).forEach((x) => x.classList.toggle('on', x === b)); }));
        const desc = q('desc');
        ui.sugestoes(desc, desc.nextElementSibling, fonteCatalogo(id), (it) => {
          desc.value = it.desc;
          if (q('un')) { q('un').value = it.un; q('mat').value = cru(it.mat); q('mdo').value = cru(it.mdo); atualizar(); q('qtd').focus(); }
        });
        $$('[data-ma]', el).forEach((b) => b.addEventListener('click', () => {
          if (!aplicar(mm, false)) return;
          mm.fechar();
          const k = b.dataset.ma;
          if (k === 'addsub') addSub(id);
          else if (k === 'abaixo') inserirAbaixo(id);
          else if (k === 'dup') duplicar(id);
          else if (k === 'cima') mover(id, -1);
          else if (k === 'baixo') mover(id, 1);
          else if (k === 'etapa') moverParaEtapa(id);
          else if (k === 'recuar') recuar(id);
          else if (k === 'avancar') avancar(id);
        }));
        if (focar) setTimeout(() => { const f = q(focar); if (f) f.focus(); }, 80);
        else if (!pos && !matchMedia('(pointer: coarse)').matches) setTimeout(() => desc.focus(), 60);
      },
      botoes: pos
        ? [{ rot: 'Excluir', classe: 'danger', esq: true, icone: 'lixo', acao: (mm) => { mm.fechar(); excluirLinha(id); } }, { rot: 'Cancelar' }, { rot: 'Salvar', classe: 'primary', acao: (mm) => { if (aplicar(mm, true)) mm.fechar(); } }]
        : [{ rot: 'Cancelar' }, { rot: 'Adicionar e criar outro', acao: (mm) => { if (aplicar(mm, true)) { mm.fechar(); editarLinha(null, alvoSeguinte()); } } }, { rot: 'Adicionar', classe: 'primary', acao: (mm) => { if (aplicar(mm, true)) mm.fechar(); } }],
    });
    let ultimoNovo = null;
    const alvoSeguinte = () => (alvo.pai ? { pai: alvo.pai, abaixoDe: ultimoNovo } : { etapa: alvo.etapa, abaixoDe: ultimoNovo });
    /** Lê a janela e grava. Retorna false se algo precisa ser corrigido. */
    function aplicar(mm, mostrar) {
      const el = mm.el, q = (n) => $(`[name=${n}]`, el);
      const campos = { desc: q('desc').value.trim() };
      const obs = q('obs').value.trim();
      if (!grp) {
        const v = {};
        for (const n of ['qtd', 'mat', 'mdo']) {
          const r = n === 'qtd' ? lerQtd(q(n).value, o, pos ? id : null) : lerNumero(q(n).value);
          if (r && r.erro) { q(n).classList.add('erro'); q(n).focus(); ui.toast(r.erro); return false; }
          if (r === null) { q(n).classList.add('erro'); q(n).focus(); return false; }
          v[n] = r;
        }
        Object.assign(campos, { un: q('un').value.trim(), qtd: v.qtd.v, mat: v.mat.v, mdo: v.mdo.v, qf: v.qtd.f || undefined, neg: q('neg').checked || undefined, semBdi: q('semBdi').checked || undefined });
      }
      if (!pos && !campos.desc && vazio(campos.qtd) && vazio(campos.mat) && vazio(campos.mdo)) { q('desc').classList.add('erro'); q('desc').focus(); return false; }
      const antes = pos ? JSON.stringify(pos.linha) : null;
      const aplicarEm = (x) => {
        Object.keys(campos).forEach((k) => { if (campos[k] === undefined) delete x[k]; else x[k] = campos[k]; });
        if (obs) x.obs = obs; else delete x.obs;
      };
      if (pos) {
        const teste = copia(pos.linha); aplicarEm(teste);
        if (JSON.stringify(teste) !== antes) mudar((x) => aplicarEm(acharLinha(x, id).linha));
      } else {
        const n = novaLinha(); aplicarEm(n); ultimoNovo = n.id;
        mudar((x) => inserirLinha(x, alvo, n));
        if (mostrar) ui.toast(`${sub ? 'Subitem' : 'Item'} ${num} adicionado.`);
      }
      return true;
    }
    return m;
  }

  /* ---------------- resumo ---------------- */
  function htmlResumo(o, c) {
    if (!o.etapas.length) return '<div class="card"><div class="empty"><b>Sem etapas ainda</b>O resumo aparece quando a planilha tiver valores.</div></div>';
    const d = c.direto;
    const max = Math.max(0, ...c.etapas.map((r) => r.tot)) || 1;
    const barras = o.etapas.map((e, i) => {
      const r = c.etapas[i];
      return `<div class="o-rb"><div class="o-rb-n"><span class="o-badge">${i + 1}</span><span class="nm">${esc(e.titulo || 'Etapa sem nome')}</span></div>
        <div class="o-rb-trk" title="Material ${brl(r.mat)} · Mão de obra ${brl(r.mdo)}"><i class="m" style="width:${(r.mat / max) * 100}%"></i><i class="d" style="width:${(r.mdo / max) * 100}%"></i></div>
        <div class="o-rb-v">${r.neg ? '<span class="o-negc">A negociar</span>' : `<b class="n">${brl(r.tot)}</b><small>${d ? pct(r.tot / d) : ''}</small>`}</div></div>`;
    }).join('');
    const folhas = [];
    o.etapas.forEach((e, i) => cadaLinha(e.itens, String(i + 1), (l, n) => { if (!temSub(l)) folhas.push({ n, l, r: c.m.get(l.id) }); }));
    let acum = 0;
    const abc = folhas.filter((f) => f.r.tot > 0).sort((a, b) => b.r.tot - a.r.tot).map((f) => {
      const antes = d ? acum / d : 0;
      acum += f.r.tot;
      return Object.assign(f, { p: d ? f.r.tot / d : 0, pa: d ? acum / d : 0, cl: antes < 0.8 ? 'A' : antes < 0.95 ? 'B' : 'C' });
    });
    const cont = { A: 0, B: 0, C: 0 }; abc.forEach((x) => { cont[x.cl]++; });
    const mostrar = est.abcTodos ? abc : abc.slice(0, 15);
    const pm = d ? c.mat / d : 0;
    return `<div class="o-res">
      <div class="card o-res-et"><div class="hd"><div><h3>Custo por etapa</h3><p>Custo direto, sem BDI</p></div><div class="legend"><span><i class="sw" style="background:var(--brand)"></i>Material</span><span><i class="sw" style="background:var(--apagar)"></i>Mão de obra</span></div></div><div class="bd">${barras}</div></div>
      <div class="card"><div class="hd"><div><h3>Formação do preço</h3><p>Do custo direto ao valor final</p></div></div><div class="bd">
        <div class="o-comp"><i class="m" style="flex:${c.mat}"></i><i class="d" style="flex:${c.mdo}"></i><i class="b" style="flex:${c.bdiValor}"></i>${c.impostoValor ? `<i class="x" style="flex:${c.impostoValor}"></i>` : ''}</div>
        <dl class="o-dl"><dt><i class="sw" style="background:var(--brand)"></i>Material</dt><dd class="n">${brl(c.mat)}</dd><dd>${pct(pm)}</dd>
          <dt><i class="sw" style="background:var(--apagar)"></i>Mão de obra</dt><dd class="n">${brl(c.mdo)}</dd><dd>${d ? pct(1 - pm) : '0%'}</dd>
          <dt class="t">Custo direto</dt><dd class="n t">${brl(c.direto)}</dd><dd class="t">100%</dd>
          <dt><i class="sw" style="background:var(--ink)"></i>${esc(o.bdiRotulo)}</dt><dd class="n">${brl(c.bdiValor)}</dd><dd>${bdiTxt(o)}</dd>
          ${comImposto(o) ? `<dt><i class="sw" style="background:var(--imposto)"></i>${esc(o.impostoRotulo)}</dt><dd class="n">${brl(c.impostoValor)}</dd><dd>${impTxt(o)}</dd>` : ''}
          <dt class="f">Valor final</dt><dd class="n f">${brl(c.final)}</dd><dd class="f"></dd></dl>
        <p class="small muted o-ext">${esc(extenso(c.final))}</p></div></div>
      <div class="card o-res-abc"><div class="hd"><div><h3>Curva ABC dos serviços</h3><p>${abc.length ? `Classe A: ${cont.A} ${cont.A === 1 ? 'serviço soma' : 'serviços somam'} 80% do custo direto · B: ${cont.B} · C: ${cont.C}` : 'Sem serviços com valor.'}</p></div></div>
        ${abc.length ? `<div class="bd flush tblwrap"><table class="tbl o-abc"><thead><tr><th>Classe</th><th>Item</th><th>Serviço</th><th class="num">Total</th><th class="num">%</th><th class="num">% acumulado</th></tr></thead><tbody>
          ${mostrar.map((x) => `<tr><td><span class="o-cl-abc ${x.cl}">${x.cl}</span></td><td class="n">${x.n}</td><td>${esc(x.l.desc || 'Sem descrição')}</td><td class="num">${brl(x.r.tot)}</td><td class="num">${pct(x.p)}</td><td class="num">${pct(x.pa)}</td></tr>`).join('')}
          </tbody></table></div>${abc.length > 15 ? `<div class="bd" style="padding-top:10px"><button class="link" data-a="orc-abc">${est.abcTodos ? 'Mostrar só os 15 maiores' : `Ver todos os ${abc.length} serviços`}</button></div>` : ''}` : ''}</div>
    </div>`;
  }
  A['orc-abc'] = () => { est.abcTodos = !est.abcTodos; pintar(); };

  /* ---------------- dados e condições ---------------- */
  function htmlDados(o) {
    const cli = clientes.get(o.clienteId);
    return `<div class="o-dados">
      <div class="card"><div class="hd"><h3>Identificação</h3></div><div class="bd"><div class="grid2">
        <label class="f req span2"><span>Obra ou serviço</span><input class="inp" data-o="titulo" value="${esc(o.titulo)}"></label>
        <label class="f"><span>Número do orçamento</span><input class="inp" data-o="codigo" value="${esc(o.codigo || '')}" placeholder="Ex.: SE268.REF" autocapitalize="characters" spellcheck="false"></label>
        <label class="f"><span>Data</span><input class="inp" type="date" data-o="data" value="${esc(o.data || '')}"></label>
        <div class="span2" id="orc-d-cli"></div>
        <label class="f span2"><span>Local da obra</span><input class="inp" data-o="local" id="orc-local" value="${esc(o.local || '')}" placeholder="${esc(cli && cli.endereco ? 'Vazio: usa o endereço do cliente' : 'Endereço da obra')}"></label>
      </div></div></div>
      <div class="card"><div class="hd"><h3>Preço e situação</h3></div><div class="bd"><div class="grid2">
        <label class="f"><span>Modalidade</span><select class="inp" data-o="modalidade">${MODALIDADES.map(([k, n]) => `<option value="${k}" ${o.modalidade === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f"><span>Situação</span><select class="inp" data-o="status">${STATUS.map(([k, n]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f"><span>BDI (%)</span><input class="inp money" data-o="bdi" inputmode="decimal" value="${esc(cru(o.bdi))}"></label>
        <label class="f"><span>Validade da proposta (dias)</span><input class="inp money" data-o="validade" inputmode="numeric" value="${esc(o.validade ?? '')}"></label>
        <label class="f span2"><span>Nome do BDI na planilha</span><input class="inp" data-o="bdiRotulo" value="${esc(o.bdiRotulo)}"></label>
        ${o.modalidade === 'global' ? `<label class="f"><span>Imposto (%)</span><input class="inp money" data-o="imposto" inputmode="decimal" value="${esc(cru(o.imposto))}" placeholder="0"></label>
        <label class="f"><span>Imposto sobre</span><select class="inp" data-o="impostoBase">${BASES_IMP.map(([k, n]) => `<option value="${k}" ${o.impostoBase === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="f span2"><span>Nome do imposto na planilha</span><input class="inp" data-o="impostoRotulo" value="${esc(o.impostoRotulo)}"></label>` : ''}
      </div><p class="small muted" style="margin:10px 0 0">${o.modalidade === 'global'
        ? `O BDI incide sobre o custo direto (material + mão de obra). O imposto incide ${o.impostoBase === 'custo' ? 'só sobre o custo direto' : 'sobre o custo direto + BDI'}. Valor final = custo direto + BDI + imposto.`
        : 'O BDI incide sobre o custo direto (material + mão de obra). Valor final = custo direto + BDI.'}</p></div></div>
      <div class="card o-dados-obs"><div class="hd"><div><h3>Observações e condições</h3><p>Saem no fim da planilha impressa. Ex.: prazo de execução, forma de pagamento, o que não está incluso.</p></div></div>
        <div class="bd"><textarea class="inp" data-o="observacoes" rows="8" placeholder="Uma condição por linha">${esc(o.observacoes || '')}</textarea></div></div>
    </div>`;
  }
  function atualizarLocal() {
    const i = $('#orc-local'); if (!i || !est.orc) return;
    const c = clientes.get(est.orc.clienteId);
    i.placeholder = c && c.endereco ? 'Vazio: usa o endereço do cliente' : 'Endereço da obra';
  }
  document.addEventListener('change', (ev) => {
    const t = ev.target;
    if (!t.dataset || !t.dataset.o || !t.closest('.o-ed') || !est.orc) return;
    const k = t.dataset.o;
    let v = t.value;
    if (k === 'bdi') { const r = lerNumero(v); if (!r || r.v === null || r.v < 0) { t.classList.add('erro'); ui.toast('Informe o BDI em %, por exemplo 36.'); return; } v = r.v; t.value = cru(v); }
    else if (k === 'imposto') { const r = lerNumero(v); if (!r || (r.v !== null && r.v < 0)) { t.classList.add('erro'); ui.toast('Informe o imposto em %, por exemplo 8.'); return; } v = r.v === null ? 0 : r.v; t.value = cru(v); }
    else if (k === 'impostoRotulo' || k === 'bdiRotulo') { v = v.trim() || CONFIG_PADRAO[k]; t.value = v; }
    else if (k === 'validade') { v = v.trim() === '' ? null : parseInt(v, 10); if (v !== null && !(v >= 0)) { t.classList.add('erro'); return; } }
    else if (k !== 'observacoes') v = v.trim();
    t.classList.remove('erro');
    if (k === 'titulo' && !v) { t.classList.add('erro'); return; }
    mudar((o) => { o[k] = v; if (k === 'status') o.statusEm = hojeISO(); }, { pintar: false });
    pintarTopo();
    if (k === 'modalidade' || k === 'impostoBase') pintar();
    if (k === 'status') { salvarAgora(); est.livre = null; est.desfazer = []; est.refazer = []; Sis.desenhar(true); avisarCarteira(); }
  });

  /* ---------------- situação, duplicar, excluir ---------------- */
  async function mudarStatus(k) {
    if (!est.orc || est.orc.status === k) return;
    const id = est.id;
    if (est.orc.status === 'aprovado' && !(await ui.confirmar({ titulo: `Mudar para "${ST[k].n}"?`, msg: 'O orçamento deixa de valer como aprovado e volta a aceitar mudanças. O contrato em Clientes continua como está.', ok: 'Mudar' }))) return;
    if (!est.orc || est.id !== id) return;
    mudar((o) => { o.status = k; o.statusEm = hojeISO(); }, { pintar: false, passe: true });
    salvarAgora(); est.livre = null; est.desfazer = []; est.refazer = []; Sis.desenhar(true);
    pintarTopo();
    const s = $('[data-o="status"]'); if (s) s.value = k;
    ui.toast(`Situação: ${ST[k].n}.`);
    avisarCarteira();
  }
  A['orc-status'] = (el) => popover(el, STATUS.map(([k, n]) => ({ rot: n, ic: est.orc.status === k ? 'check' : '', on: est.orc.status === k, acao: () => mudarStatus(k) })));
  function duplicarOrc() {
    salvarAgora();
    const o = est.orc;
    const d = copia(o); delete d.id;
    const id = criarOrc(Object.assign(d, { codigo: o.codigo || '', titulo: (o.titulo || 'Orçamento') + ' (cópia)', status: 'elaboracao', statusEm: null, data: hojeISO(), etapas: (() => { const mapa = new Map(); const es = copia(o.etapas).map((e) => novosIds(e, mapa)); remapearRefs(es, mapa); return es; })(), criadoEm: new Date().toISOString() }));
    location.hash = `#/orcamentos/${id}`;
    ui.toast(ehServ(o) ? 'Orçamento duplicado com o mesmo número. Se precisar, troque o número.' : 'Orçamento duplicado com o mesmo número. Se precisar, troque em Dados e condições.');
  }
  async function excluirOrc() {
    const o = est.orc;
    if (o.status === 'aprovado') { ui.toast('Orçamento aprovado não pode ser excluído. Se precisar mesmo, mude antes a situação.'); return; }
    const ok = await ui.confirmar({ titulo: 'Excluir orçamento?', msg: `O orçamento ${o.codigo || ''} "${o.titulo}" será excluído de todos os aparelhos.`, ok: 'Excluir', perigo: true });
    if (!ok) return;
    clearTimeout(est.timer); est.sujo = false;
    est.id = null; est.orc = null;
    store.excluirComDesfazer(T, o.id, 'Orçamento excluído.', () => { location.hash = `#/orcamentos/${o.id}`; });
    location.hash = '#/orcamentos';
  }
  A['orc-mais'] = (el) => popover(el, ehServ(est.orc) ? [
    { rot: 'Salvar custos como modelo', ic: 'lista', acao: salvarModeloServ },
    { rot: 'Apresentação e referências', ic: 'dados', acao: () => A['pr-config']() },
    { rot: 'Duplicar orçamento', ic: 'copiar', acao: duplicarOrc },
    '-',
    { rot: 'Excluir orçamento', ic: 'lixo', perigo: true, acao: excluirOrc },
  ] : [
    { rot: 'Imprimir ou salvar PDF', ic: 'imprimir', acao: () => A['orc-imprimir']() },
    { rot: 'Exportar para Excel', ic: 'planilha', acao: () => A['orc-excel']() },
    { rot: 'Duplicar orçamento', ic: 'copiar', acao: duplicarOrc },
    { rot: 'Dados e condições', ic: 'dados', acao: () => { location.hash = `#/orcamentos/${est.orc.id}/dados`; } },
    '-',
    { rot: 'Excluir orçamento', ic: 'lixo', perigo: true, acao: excluirOrc },
  ]);

  /* ---------------- ações da planilha ---------------- */
  A['orc-menu'] = (el) => (el.dataset.k === 'etapa' ? menuEtapa(el) : menuLinha(el));
  A['orc-add-item'] = (el) => addItem(el.dataset.e);
  A['orc-add-sub'] = (el) => addSub(el.dataset.l);
  A['orc-add-etapa'] = () => addEtapa(null);
  A['orc-rec'] = (el) => alternarRec(el.dataset.e);
  A['orc-rec-todas'] = () => {
    const ids = est.orc.etapas.map((e) => e.id);
    if (ids.every((i) => est.recolhidas.has(i))) est.recolhidas.clear(); else ids.forEach((i) => est.recolhidas.add(i));
    pintar();
  };
  A['orc-etapas-padrao'] = () => mudar((o) => { ETAPAS_PADRAO.forEach((t) => o.etapas.push(novaEtapa(t))); });
  A['orc-desfazer'] = () => desfazer();
  A['orc-refazer'] = () => refazer();
  A['orc-editar'] = (el) => editarLinha(el.dataset.l);
  A['orc-obs-x'] = (el) => alternarObs(el.dataset.l);
  A['orc-obs-et-x'] = (el) => obsEtapa(el.dataset.e, true);
  A['orc-obs-et'] = (el) => obsEtapa(el.dataset.e);
  matchMedia(MQ_CEL).addEventListener('change', () => { if (Sis.rota().mod === 'orcamentos' && $('.o-ed') && !ui.modalAberto()) pintar(); });

  /* =========================================================
     Impressão em A4 e "Salvar como PDF"
     ========================================================= */
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const DATA_LONGA = (iso) => { if (!iso) return ''; const [a, m, d] = iso.split('-').map(Number); return `${d} de ${Sis.util.MESES_LONGOS[m - 1]} de ${a}`; };
  /** Valores para impressão e Excel. Com o BDI (e o imposto) embutido, os preços unitários são arredondados ao centavo. */
  function valoresSaida(o, embutido) {
    const tx = taxas(o);
    const m = new Map();
    const folha = (l) => {
      const semPreco = vazio(l.mat) && vazio(l.mdo);
      const f = embutido ? (l.semBdi ? 1 + tx.i : tx.fator) : 1;
      if (l.neg) return { neg: true, mu: null, du: null, unit: null, tm: 0, td: 0, tot: 0, bb: 0 };
      const q = nn(l.qtd);
      let a = nn(l.mat), b = nn(l.mdo);
      if (embutido) { a = r2(a * f); b = r2(b * f); }
      const tm = embutido ? r2(q * a) : q * a, td = embutido ? r2(q * b) : q * b;
      return { neg: false, mu: vazio(l.mat) ? null : a, du: vazio(l.mdo) ? null : b, unit: semPreco ? null : a + b, tm, td, tot: tm + td, bb: l.semBdi ? 0 : tm + td };
    };
    const soma = (xs) => xs.reduce((s, x) => ({ tm: s.tm + x.tm, td: s.td + x.td, tot: s.tot + x.tot, bb: s.bb + x.bb }), { tm: 0, td: 0, tot: 0, bb: 0 });
    const ets = o.etapas.map((e) => {
      const no = (l) => {
        let r;
        if (temSub(l)) { const ss = l.sub.map(no); r = soma(ss); r.neg = ss.every((x) => x.neg); }
        else r = folha(l);
        m.set(l.id, r); return r;
      };
      const its = e.itens.map(no);
      const r = soma(its); r.neg = its.length > 0 && its.some((x) => x.neg) && Math.abs(r.tot) < 0.005;
      m.set(e.id, r); return r;
    });
    const t = soma(ets);
    const bdi = embutido ? 0 : t.bb * tx.b;
    const imposto = embutido ? 0 : (t.tot + (tx.sobreBdi ? bdi : 0)) * tx.i;
    return { m, tm: t.tm, td: t.td, direto: t.tot, baseBdi: t.bb, bdi, imposto, final: t.tot + bdi + imposto };
  }

  /** Colunas da planilha impressa. Na folha em pé os títulos usam siglas, explicadas na legenda. */
  function colunasImp(o, op) {
    const semQ = op.quantitativo === 'ocultar', sep = !semQ && op.precos !== 'unitario';
    const bcol = op.bdi === 'coluna', ret = op.orientacao === 'retrato';
    const bt = bdiTxt(o);
    const C = [];
    const add = (k, nome, sigla, w, cls = '') => C.push({ k, tit: ret ? sigla : nome, cls, w });
    const fundo = o.etapas.some((e) => e.itens.some((l) => alturaDe(l) >= 3));
    add('i', 'Item', 'Item', fundo ? (ret ? 7.5 : 5.5) : ret ? 5.5 : 4.5, 'c-i');
    add('d', 'Descrição dos serviços', 'Descrição dos serviços', 0);
    if (!semQ) {
      add('q', 'Quant.', 'Qtd.', ret ? 7 : 6, 'num c-q');
      add('u', 'Unid.', 'Un.', ret ? 5.6 : 4.5, 'c-u');
      if (sep) {
        add('mu', 'Material', 'MAT', ret ? 7.6 : 7.5, 'num');
        add('du', 'Mão de obra', 'MO', ret ? 7.6 : 7.5, 'num');
        if (op.totaisItem) { add('tm', 'Total material', 'Tot. MAT', ret ? 8.8 : 8.5, 'num'); add('td', 'Total mão de obra', 'Tot. MO', ret ? 8.8 : 8.5, 'num'); }
      }
      add('pu', bcol ? 'Preço unit. s/ BDI' : 'Preço unit.', 'P. unit.', ret ? 8 : 8, 'num');
    } else if (bcol) add('v', 'Valor s/ BDI', 'Valor', ret ? 14 : 12, 'num');
    if (bcol) add('b', `BDI (${bt})`, `BDI (${bt})`, semQ ? (ret ? 12 : 11) : ret ? 8.4 : 7.5, 'num');
    add('t', bcol ? 'Total c/ BDI' : semQ ? 'Valor' : 'Total', 'Total', semQ ? (ret ? 16 : 14) : ret ? 9.6 : 9, 'num pe-t');
    C.find((c) => c.k === 'd').w = Math.max(16, 100 - C.reduce((x, c) => x + c.w, 0));
    const ks = new Set(C.map((c) => c.k));
    const leg = !ret ? [] : [
      ks.has('mu') && 'MAT e MO: preço unitário de material e de mão de obra',
      ks.has('tm') && 'Tot. MAT e Tot. MO: total de material e de mão de obra do item',
      ks.has('pu') && (bcol ? 'P. unit.: preço unitário sem BDI' : ks.has('mu') ? 'P. unit.: preço unitário (MAT + MO)' : ''),
      ks.has('v') && 'Valor: valor do item sem BDI',
      ks.has('b') && `BDI (${bt}): valor do BDI de cada item`,
      bcol && 'Total: valor com BDI',
    ].filter(Boolean);
    return { C, ks, semQ, sep, bcol, leg };
  }

  function htmlImpressao(o, op) {
    const cfg = config(), e = cfg.empresa;
    const emb = op.bdi === 'embutido';
    const { C, semQ, bcol, leg } = colunasImp(o, op);
    const imp = comImposto(o);
    const incl = imp ? `BDI de ${bdiTxt(o)} e imposto de ${impTxt(o)} inclusos` : `BDI de ${bdiTxt(o)} incluso`;
    const V = valoresSaida(o, emb);
    const tb = bcol ? taxas(o).b : 0;
    const cli = clientes.get(o.clienteId);
    const local = o.local || (cli && cli.endereco) || '';
    const nc = C.length;
    const negc = '<span class="pe-neg">A negociar</span>';
    const tot = (r) => (r.neg ? negc : fv(r.tot));
    /** Valores das colunas de soma (grupo de subitens, subtotal da etapa). */
    const somas = (r) => ({ tm: fv(r.tm), td: fv(r.td), v: r.neg ? '' : fv(r.tot), b: r.neg ? '' : fv(r.bb * tb), t: r.neg ? negc : bcol ? fv(r.tot + r.bb * tb) : fv(r.tot) });
    const isen = '<span class="pe-isen">(sem BDI)</span>';
    const agregada = (cls, num, texto, vals) => {
      const resto = C.slice(1);
      let n = 0;
      while (n < resto.length - 1 && !(resto[n].k in vals) && resto[n].k !== 't') n++;
      n = Math.max(1, n);
      return `<tr class="${cls}"><td class="c-i">${num}</td><td colspan="${n}">${texto}</td>`
        + resto.slice(n).map((c) => `<td class="${c.cls.includes('num') ? 'num' : ''}">${c.k in vals ? vals[c.k] : ''}</td>`).join('') + '</tr>';
    };
    const linha = (l, num, nivel) => {
      const r = V.m.get(l.id), g = temSub(l), sub = nivel > 1;
      let h;
      if (g) h = agregada(`pe-grp${sub ? ' pe-grp2' : ''}`, num, esc(l.desc), somas(r));
      else {
        const neg = r.neg;
        const val = {
          i: num, d: esc(l.desc) + (l.semBdi ? ' ' + isen : ''), q: fq(l.qtd), u: esc(l.un), mu: neg ? '' : fv(r.mu), du: neg ? '' : fv(r.du), tm: neg ? '' : fv(r.tm), td: neg ? '' : fv(r.td),
          pu: neg ? '' : fv(r.unit), v: neg ? '' : fv(r.tot), b: neg ? '' : l.semBdi ? '<span class="pe-isen">isento</span>' : fv(r.tot * tb), t: neg ? negc : bcol ? fv(r.tot + r.bb * tb) : fv(r.tot),
        };
        h = `<tr class="${sub ? `pe-sub${nivel > 2 ? ' pe-sub2' : ''}` : 'pe-it'}">${C.map((c) => `<td class="${c.k === 'd' ? 'pe-d' : c.cls}">${val[c.k]}</td>`).join('')}</tr>`;
      }
      if (l.obs) h += `<tr class="pe-obs"><td></td><td colspan="${nc - 1}"><b>Observação:</b> ${esc(l.obs)}</td></tr>`;
      return h;
    };
    let corpo = '';
    o.etapas.forEach((et, i) => {
      const n = i + 1, re = V.m.get(et.id);
      corpo += `<tbody><tr class="pe-et"><td class="c-i">${n}</td><td colspan="${nc - 1}">${esc(et.titulo)}</td></tr>`;
      if (et.obs) corpo += `<tr class="pe-obs pe-obs-et"><td></td><td colspan="${nc - 1}"><b>Observação:</b> ${esc(et.obs)}</td></tr>`;
      cadaLinha(et.itens, String(n), (l, num, nivel) => { corpo += linha(l, num, nivel); });
      if (!et.itens.length) corpo += `<tr class="pe-it"><td></td><td colspan="${nc - 1}" class="pe-vaz">Sem itens</td></tr>`;
      corpo += agregada('pe-st', '', `Subtotal da etapa ${n}`, somas(re));
      corpo += '</tbody>';
    });
    const cab = `<tr>${C.map((c) => `<th class="${c.cls.replace('pe-t', '').trim()}">${esc(c.tit)}</th>`).join('')}</tr>`;
    const resSep = op.precos !== 'unitario';
    const mo = (a, b) => (resSep ? `<td class="num">${a}</td><td class="num">${b}</td>` : '');
    const span = resSep ? 3 : 1;
    const resumo = op.resumo ? `<h2>Resumo por etapa</h2><table class="pe-res"><colgroup><col style="width:6%"><col>${resSep ? '<col style="width:13%"><col style="width:13%">' : ''}<col style="width:14%"><col style="width:8%"></colgroup><thead><tr><th class="c-i">Item</th><th>Etapa</th>${resSep ? '<th class="num">Material</th><th class="num">Mão de obra</th>' : ''}<th class="num">Total</th><th class="num">%</th></tr></thead><tbody>
        ${o.etapas.map((et, i) => { const r = V.m.get(et.id); return `<tr><td class="c-i">${i + 1}</td><td>${esc(et.titulo)}</td>${mo(fv(r.tm), fv(r.td))}<td class="num">${tot(r)}</td><td class="num">${V.direto && !r.neg ? pct(r.tot / V.direto) : ''}</td></tr>`; }).join('')}</tbody>
        <tfoot>${emb ? '' : `<tr><td></td><td>Custo direto</td>${mo(fv(V.tm), fv(V.td))}<td class="num">${fv(V.direto)}</td><td class="num">100%</td></tr>
          <tr><td></td><td colspan="${span}">${esc(o.bdiRotulo)} (${bdiTxt(o)})</td><td class="num">${fv(V.bdi)}</td><td></td></tr>
          ${imp ? `<tr><td></td><td colspan="${span}">${esc(o.impostoRotulo)} (${impTxt(o)})</td><td class="num">${fv(V.imposto)}</td><td></td></tr>` : ''}`}
          <tr class="f"><td></td><td colspan="${span}">Valor final${emb ? ` (${incl})` : ''}</td><td class="num">${fv(V.final)}</td><td></td></tr></tfoot></table>` : '';
    const fim = `<div class="pe-fim"><table class="pe-tot">
        ${emb ? '' : `<tr><td>Subtotal geral (custo direto)</td><td class="num">${brl(V.direto)}</td></tr><tr><td>${esc(o.bdiRotulo)} (${bdiTxt(o)})</td><td class="num">${brl(V.bdi)}</td></tr>`
          + (imp ? `<tr><td>${esc(o.impostoRotulo)} (${impTxt(o)})</td><td class="num">${brl(V.imposto)}</td></tr>` : '')}
        <tr class="f"><td>Valor final da obra${emb ? ` (${incl})` : ''}</td><td class="num">${brl(V.final)}</td></tr></table>
        ${op.extenso ? `<p class="pe-ext">${esc(cap(extenso(V.final)))}.</p>` : ''}</div>`;
    const temNeg = calcular(o).nNeg > 0;
    const temIsen = o.etapas.some((et) => et.itens.some((l) => folhasDe(l).some((x) => x.semBdi && !x.neg)));
    const notas = [emb ? (semQ ? `Valores com ${incl}.` : `Preços unitários com ${incl}, arredondados ao centavo.`) : '', temNeg ? 'Itens "a negociar" não entram no valor final.' : '', temIsen ? (emb ? 'Os itens marcados "sem BDI" não têm o BDI embutido no preço.' : `${esc(o.bdiRotulo)} (${bdiTxt(o)}) calculado sobre ${brl(V.baseBdi)}: os itens marcados "sem BDI" ficam fora dessa base.`) : ''].filter(Boolean);
    return `<div class="rp pe ${op.orientacao === 'retrato' ? 'retrato' : ''} ${nc <= 6 ? 'resumida' : ''} ${nc >= 10 ? 'cheia' : ''} ${semQ ? 'semquant' : ''}">
      <div class="rp-head"><div class="rp-logo"><img src="img/logo.png?v=${Sis.VERSAO}" alt="${esc(e.nome)}"></div>
        <div class="rp-tit"><h1>Planilha orçamentária</h1><div class="pe-mod">${TITULO_MOD[o.modalidade]}</div><div>Orçamento nº ${esc(o.codigo || 's/n')} · ${dataBR(o.data)}${o.validade ? ` · Validade de ${o.validade} dias` : ''}</div></div></div>
      <div class="rp-obra">
        <div><b>Obra:</b> ${esc(o.titulo)}</div><div><b>Cliente:</b> ${esc(cli ? cli.nome : '-')}</div>
        <div><b>Local:</b> ${esc(local || '-')}</div><div><b>Responsável técnico:</b> ${esc([e.responsavel, e.cargo].filter(Boolean).join(', '))}</div>
        <div><b>Contato:</b> ${esc([e.telefone, e.email].filter(Boolean).join(' · '))}</div><div><b>Registro:</b> ${esc(e.registro || '-')}</div>
      </div>
      ${resumo}
      ${op.resumo ? '<h2>Planilha detalhada</h2>' : ''}
      <table class="pe-tab"><colgroup>${C.map((c) => `<col style="width:${c.w}%">`).join('')}</colgroup><thead>${cab}</thead>${corpo}</table>
      ${leg.length ? `<p class="pe-leg">${leg.join('; ')}.</p>` : ''}
      ${fim}
      ${notas.length ? `<p class="obs">${notas.join(' ')}</p>` : ''}
      ${op.obs && (o.observacoes || '').trim() ? `<div class="pe-cond"><h2>Observações e condições</h2><div class="pe-obsg">${esc(o.observacoes.trim())}</div></div>` : ''}
      ${op.assinatura ? `<div class="pe-assin"><div class="pe-local">${esc(e.cidade ? e.cidade + ', ' : '')}${DATA_LONGA(o.data || hojeISO())}.</div>
        <div class="pe-ass"><b>${esc(e.responsavel)}</b>${e.cargo ? `<br>${esc(e.cargo)}` : ''}${e.registro ? `<br>${esc(e.registro)}` : ''}</div></div>` : ''}
    </div>`;
  }
  const cssStr = (s) => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, ' ') + '"';
  function imprimir(o, op) {
    const e = config().empresa;
    $('#print-root').innerHTML = htmlImpressao(o, op);
    let st = $('#estilo-pagina');
    if (!st) { st = document.createElement('style'); st.id = 'estilo-pagina'; document.head.appendChild(st); }
    const rod = [e.nome, e.cnpj ? 'CNPJ ' + e.cnpj : '', `Orçamento nº ${o.codigo || 's/n'}`].filter(Boolean).join(' · ');
    st.textContent = `@page{size:A4 ${op.orientacao === 'retrato' ? 'portrait' : 'landscape'};margin:11mm 10mm 13mm 10mm;
      @bottom-left{content:${cssStr(rod)};font-family:"Segoe UI",Arial,sans-serif;font-size:7.5pt;color:#777}
      @bottom-right{content:"Página " counter(page) " de " counter(pages);font-family:"Segoe UI",Arial,sans-serif;font-size:7.5pt;color:#777}}`;
    const tituloAnt = document.title;
    document.title = nomeArquivo(o);
    document.body.classList.add('imprimindo');
    const fim = () => {
      document.body.classList.remove('imprimindo');
      document.title = tituloAnt;
      $('#print-root').innerHTML = '';
      window.removeEventListener('afterprint', fim);
    };
    window.addEventListener('afterprint', fim);
    const imgs = $$('#print-root img');
    Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()))).then(() => setTimeout(() => window.print(), 60));
  }
  A['orc-imprimir'] = () => {
    salvarAgora();
    const o = est.orc; if (!o) return;
    if (!o.etapas.length) { ui.toast('A planilha ainda não tem etapas.'); return; }
    const op = opImpressao(o.impressao);
    const seg = (k, ops) => `<div class="seg o-seg" data-op="${k}">${ops.map(([v, n]) => `<button type="button" data-v="${v}" class="${op[k] === v ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    const chk = (k, n) => `<label class="chk"><input type="checkbox" data-op="${k}" ${op[k] ? 'checked' : ''}> <span>${n}</span></label>`;
    ui.abrirModal({
      titulo: 'Imprimir ou salvar PDF', sub: 'Na janela de impressão, escolha "Salvar como PDF" para gerar o arquivo.',
      corpo: `<div class="o-imp">
        <div class="f"><span>Folha</span>${seg('orientacao', [['paisagem', 'A4 deitada'], ['retrato', 'A4 em pé']])}<small class="o-dica" data-dica-retrato>Em pé, os títulos das colunas usam siglas (MAT, MO, Tot. MAT...), com a legenda logo abaixo da planilha.</small></div>
        <div class="f"><span>Quantitativo</span>${seg('quantitativo', [['mostrar', 'Mostrar quantidades e preços unitários'], ['ocultar', 'Só o valor de cada item']])}</div>
        <div class="f" data-precos><span>Preços</span>${seg('precos', [['separado', 'Material e mão de obra separados'], ['unitario', 'Só preço unitário']])}<small class="o-dica" data-dica-precos>Sem quantitativo, vale só para o resumo por etapa.</small></div>
        <div class="f" data-totais>${chk('totaisItem', 'Mostrar o total de material e o de mão de obra de cada item')}</div>
        <div class="f"><span>BDI</span>${seg('bdi', [['separado', 'Valor total na última linha'], ['coluna', 'Coluna com o BDI de cada item'], ['embutido', 'Embutido nos preços']])}</div>
        <div class="o-imp-chk">${chk('resumo', 'Resumo por etapa no início')}${chk('extenso', 'Valor final por extenso')}${chk('obs', 'Observações e condições')}${chk('assinatura', 'Local, data e assinatura')}</div></div>`,
      aoAbrir: (el) => {
        const desliga = (f, off) => { f.classList.toggle('o-off', off); $$('button,input', f).forEach((b) => { b.disabled = off; }); };
        const cols = () => {
          const semQ = op.quantitativo === 'ocultar';
          desliga($('[data-precos]', el), semQ && !op.resumo);
          desliga($('[data-totais]', el), semQ || op.precos === 'unitario');
          $('[data-dica-precos]', el).hidden = !(semQ && op.resumo);
          $('[data-dica-retrato]', el).hidden = op.orientacao !== 'retrato';
        };
        $$('.o-seg', el).forEach((s) => s.addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (!b || b.disabled) return; op[s.dataset.op] = b.dataset.v; $$('button', s).forEach((x) => x.classList.toggle('on', x === b)); cols(); }));
        cols();
        $$('input[data-op]', el).forEach((c) => c.addEventListener('change', () => { op[c.dataset.op] = c.checked; cols(); }));
      },
      botoes: [{ rot: 'Cancelar' }, {
        rot: 'Imprimir', classe: 'primary', icone: 'imprimir', acao: (m) => {
          if (JSON.stringify(op) !== JSON.stringify(opImpressao(o.impressao))) { est.orc.impressao = Object.assign({}, op); salvarDepois(true); salvarAgora(); }
          m.fechar();
          imprimir(est.orc, op);
        },
      }],
    });
  };

  /* =========================================================
     Excel: exportar (.xlsx com fórmulas, no modelo da planilha)
     ========================================================= */
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
  /** Arquivo .zip sem compressão (o Excel aceita). */
  function zip(arquivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    const agora = new Date();
    const dosT = (agora.getHours() << 11) | (agora.getMinutes() << 5) | (agora.getSeconds() >> 1);
    const dosD = ((agora.getFullYear() - 1980) << 9) | ((agora.getMonth() + 1) << 5) | agora.getDate();
    let off = 0;
    for (const a of arquivos) {
      const nome = enc.encode(a.nome), d = typeof a.dados === 'string' ? enc.encode(a.dados) : a.dados, crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
      h.setUint16(10, dosT, true); h.setUint16(12, dosD, true); h.setUint32(14, crc, true);
      h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nome.length, true); h.setUint16(28, 0, true);
      partes.push(new Uint8Array(h.buffer), nome, d);
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
      c.setUint16(12, dosT, true); c.setUint16(14, dosD, true); c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true);
      c.setUint16(28, nome.length, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nome);
      off += 30 + nome.length + d.length;
    }
    const tamC = central.reduce((s, x) => s + x.length, 0);
    const fim = new DataView(new ArrayBuffer(22));
    fim.setUint32(0, 0x06054b50, true); fim.setUint16(8, arquivos.length, true); fim.setUint16(10, arquivos.length, true);
    fim.setUint32(12, tamC, true); fim.setUint32(16, off, true);
    return new Blob([...partes, ...central, new Uint8Array(fim.buffer)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const xe = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const xn = (n) => String(Math.round(n * 1e9) / 1e9);

  async function gerarXlsx(o) {
    const cfg = config(), e = cfg.empresa;
    const cli = clientes.get(o.clienteId);
    const V = valoresSaida(o, false);
    /* estilos (índices em cellXfs) */
    const X = { hd: 1, etN: 2, etT: 3, itN: 4, itD: 5, itU: 6, itQ: 7, itV: 8, grN: 9, grD: 10, grV: 11, grE: 12, sbN: 13, sbD: 14, sbU: 15, sbQ: 16, sbV: 17, obs: 18, stL: 19, stV: 20, fL: 21, fV: 22, cab: 23, fimL: 24, fimV: 25, neg: 26 };
    const linhas = [];   // { r, ht, cels: [[col, xml]] }
    const merges = [];
    let r = 1;
    const cel = {
      t: (c, v, s) => [c, `<c r="${c}${r}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${xe(v)}</t></is></c>`],
      n: (c, v, s) => [c, vazio(v) ? `<c r="${c}${r}" s="${s}"/>` : `<c r="${c}${r}" s="${s}"><v>${xn(v)}</v></c>`],
      f: (c, f, v, s) => [c, `<c r="${c}${r}" s="${s}"><f>${xe(f)}</f><v>${xn(nn(v))}</v></c>`],
      e: (c, s) => [c, `<c r="${c}${r}" s="${s}"/>`],
    };
    const alt = (txt, porLinha, minimo = 16.5, passo = 15.6) => Math.max(minimo, Math.ceil(Math.max(1, String(txt || '').length) / porLinha) * passo + 2);
    const add = (cels, ht) => { linhas.push({ r, ht, cels }); r++; };
    const COLS = ['B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K'];

    /* cabeçalho com o logo */
    r = 2;
    const cabTxt = [
      ['PLANILHA ORÇAMENTÁRIA PARA ' + TITULO_MOD[o.modalidade].toUpperCase(), 'b', 15, 'FFC43E50'],
      ['OBRA: ' + String(o.titulo || '').toUpperCase(), 'b', 12.5, 'FF2A2418'],
      [`Cliente: ${cli ? cli.nome : '-'}${o.local || (cli && cli.endereco) ? ' · ' + (o.local || cli.endereco) : ''}`, '', 11, 'FF2A2418'],
      [`Orçamento nº ${o.codigo || 's/n'} · ${dataBR(o.data)}${o.validade ? ` · Validade de ${o.validade} dias` : ''}`, '', 11, 'FF2A2418'],
      [`${e.responsavel}${e.cargo ? ' - ' + e.cargo : ''}${e.registro ? ' · ' + e.registro : ''}`, '', 11, 'FF4B4438'],
      [[e.telefone, e.email, e.site].filter(Boolean).join(' · '), '', 11, 'FF4B4438'],
    ];
    const rich = cabTxt.map(([t, b, sz, cor], i) => `<r><rPr>${b ? '<b/>' : ''}<sz val="${sz}"/><color rgb="${cor}"/><rFont val="Aptos Narrow"/><family val="2"/></rPr><t xml:space="preserve">${xe(t)}${i < cabTxt.length - 1 ? '\n' : ''}</t></r>`).join('');
    add([['D', `<c r="D2" s="${X.cab}" t="inlineStr"><is>${rich}</is></c>`]], 118);
    merges.push('D2:K2');
    r = 4;
    add([cel.t('B', 'ITEM', X.hd), cel.t('C', 'DESCRIÇÃO DOS SERVIÇOS', X.hd), cel.t('D', 'QUANT.', X.hd), cel.t('E', 'UNID.', X.hd), cel.t('F', 'MATERIAL', X.hd), cel.t('G', 'MÃO DE OBRA', X.hd), cel.t('H', 'TOTAL MAT', X.hd), cel.t('I', 'TOTAL MDO', X.hd), cel.t('J', 'P. UNIT. R$', X.hd), cel.t('K', 'R$ TOTAL', X.hd)], 22);
    r = 6;
    const subtotais = [], isentosK = [];
    /* quantidade com conta vira fórmula no Excel; a quantidade de outro item vira a célula dele (D da linha) */
    const linhaDe = new Map();
    const contaExcel = (qf) => String(qf).replace(/^=/, '').replace(/\s+/g, '').replace(/\{\{([^}]+)\}\}/g, '§$1§').replace(/\d[\d.,]*/g, tokNum);
    const linhaFolha = (l, num, sub) => {
      const x = V.m.get(l.id);
      linhaDe.set(l.id, r);
      const [sN, sD, sU, sQ, sV] = sub ? [X.sbN, X.sbD, X.sbU, X.sbQ, X.sbV] : [X.itN, X.itD, X.itU, X.itQ, X.itV];
      const q = l.qtd, a = l.neg ? null : l.mat, b = l.neg ? null : l.mdo;
      const qq = nn(q), aa = nn(a), bb = nn(b);
      if (l.semBdi && !l.neg) isentosK.push(r);
      add([cel.t('B', num, sN), cel.t('C', l.desc + (l.semBdi ? ' (sem BDI)' : ''), sD), l.qf ? cel.f('D', contaExcel(l.qf), q, sQ) : cel.n('D', q, sQ), cel.t('E', l.un, sU), cel.n('F', a, sV), cel.n('G', b, sV),
        cel.f('H', `F${r}*D${r}`, qq * aa, sV), cel.f('I', `G${r}*D${r}`, qq * bb, sV), cel.f('J', `G${r}+F${r}`, aa + bb, sV),
        l.neg ? cel.t('K', 'A NEGOCIAR', X.neg) : cel.f('K', `J${r}*D${r}`, x.tot, sV)], alt(l.desc, 64));
      return r - 1;
    };
    const linhaObs = (l) => {
      if (!l.obs) return;
      add([cel.t('B', 'OBSERVAÇÃO: ' + l.obs, X.obs), ...COLS.slice(1).map((c) => cel.e(c, X.obs))], alt('OBSERVAÇÃO: ' + l.obs, 190));
      merges.push(`B${r - 1}:K${r - 1}`);
    };
    o.etapas.forEach((et, i) => {
      const n = i + 1;
      add([cel.n('B', n, X.etN), cel.t('C', et.titulo, X.etT), ...COLS.slice(2).map((c) => cel.e(c, X.etT))], 19);
      merges.push(`C${r - 1}:K${r - 1}`);
      linhaObs(et);
      const nivel1 = [];
      /** Linha (e subitens) no Excel; devolve a linha da planilha. O grupo soma só os filhos diretos. */
      const bloco = (l, num, nivel) => {
        if (!temSub(l)) { const rr = linhaFolha(l, num, nivel > 1); linhaObs(l); return rr; }
        const x = V.m.get(l.id);
        const rg = r;
        add([cel.t('B', num, X.grN), cel.t('C', l.desc, X.grD), cel.e('D', X.grE), cel.e('E', X.grE), cel.e('F', X.grE), cel.e('G', X.grE),
          cel.f('H', `SUM(H${rg + 1}:H${rg + 1})`, x.tm, X.grV), cel.f('I', `SUM(I${rg + 1}:I${rg + 1})`, x.td, X.grV), cel.e('J', X.grE), cel.f('K', `SUM(K${rg + 1}:K${rg + 1})`, x.tot, X.grV)], alt(l.desc, 64));
        linhaObs(l);
        const filhos = l.sub.map((s, k) => bloco(s, `${num}.${k + 1}`, nivel + 1));
        const simples = l.sub.every((s) => !temSub(s));
        const ini = rg + 1 + (l.obs ? 1 : 0);
        const fx = (col) => (simples ? `SUM(${col}${ini}:${col}${filhos[filhos.length - 1]})` : filhos.map((k) => `${col}${k}`).join('+'));
        const ln = linhas.find((y) => y.r === rg);
        ln.cels = ln.cels.map(([c, xml]) => [c, xml.replace(/SUM\(([HIK])\d+:[HIK]\d+\)/, (m0, col) => fx(col))]);
        return rg;
      };
      et.itens.forEach((l, j) => { nivel1.push(bloco(l, `${n}.${j + 1}`, 1)); });
      const x = V.m.get(et.id);
      const temGrupo = et.itens.some(temSub);
      const f = !nivel1.length ? '0' : temGrupo ? nivel1.map((k) => `K${k}`).join('+') : `SUM(K${nivel1[0]}:K${nivel1[nivel1.length - 1]})`;
      add([cel.t('B', 'SUBTOTAL', X.stL), ...COLS.slice(1, 9).map((c) => cel.e(c, X.stL)), cel.f('K', f, x.tot, X.stV)], 18);
      merges.push(`B${r - 1}:J${r - 1}`);
      subtotais.push(r - 1);
      r++;
    });
    const rSG = r;
    add([cel.t('B', 'SUBTOTAL GERAL', X.fimL), ...COLS.slice(1, 9).map((c) => cel.e(c, X.fimL)), cel.f('K', subtotais.map((k) => `K${k}`).join('+') || '0', V.direto, X.fimV)], 20);
    merges.push(`B${rSG}:J${rSG}`);
    add([cel.t('B', `${o.bdiRotulo} (${bdiTxt(o)})`, X.fimL), ...COLS.slice(1, 9).map((c) => cel.e(c, X.fimL)), cel.f('K', `${isentosK.length ? `(K${rSG}-(${isentosK.map((k) => 'K' + k).join('+')}))` : `K${rSG}`}*${xn(nn(o.bdi) / 100)}`, V.bdi, X.fimV)], 20);
    merges.push(`B${rSG + 1}:J${rSG + 1}`);
    let rFim = rSG + 1;
    if (comImposto(o)) {
      const baseF = o.impostoBase === 'custo' ? `K${rSG}` : `(K${rSG}+K${rSG + 1})`;
      add([cel.t('B', `${o.impostoRotulo} (${impTxt(o)})`, X.fimL), ...COLS.slice(1, 9).map((c) => cel.e(c, X.fimL)), cel.f('K', `${baseF}*${xn(nn(o.imposto) / 100)}`, V.imposto, X.fimV)], 20);
      merges.push(`B${rSG + 2}:J${rSG + 2}`);
      rFim = rSG + 2;
    }
    add([cel.t('B', 'VALOR FINAL DA OBRA', X.fimL), ...COLS.slice(1, 9).map((c) => cel.e(c, X.fimL)), cel.f('K', `SUM(K${rSG}:K${rFim})`, V.final, X.fimV)], 22);
    merges.push(`B${rFim + 1}:J${rFim + 1}`);
    if ((o.observacoes || '').trim()) {
      r++;
      const t = 'OBSERVAÇÕES E CONDIÇÕES\n' + o.observacoes.trim();
      add([cel.t('B', t, X.cab), ...COLS.slice(1).map((c) => cel.e(c, X.cab))], Math.max(30, t.split('\n').reduce((s, l) => s + Math.ceil(Math.max(1, l.length) / 190), 0) * 15.6 + 4));
      merges.push(`B${r - 1}:K${r - 1}`);
    }
    const ultima = r - 1;

    const mq = mapaLinhas(o);
    linhas.forEach((ln) => { ln.cels = ln.cels.map(([c, xml]) => [c, xml.replace(/§([^§]+)§/g, (m, id) => (linhaDe.has(id) ? `D${linhaDe.get(id)}` : xn(nn((mq.get(id) || {}).qtd))))]); });
    const sheetRows = linhas.map((l) => `<row r="${l.r}"${l.ht ? ` ht="${l.ht}" customHeight="1"` : ''}>${l.cels.sort((a, b) => a[0].localeCompare(b[0])).map((c) => c[1]).join('')}</row>`).join('');
    const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1:K${ultima}"/><sheetViews><sheetView workbookViewId="0" showGridLines="0" zoomScale="90" zoomScaleNormal="90"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="C6" sqref="C6"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="2.7" customWidth="1"/><col min="2" max="2" width="9.5" customWidth="1"/><col min="3" max="3" width="62" customWidth="1"/><col min="4" max="4" width="10.5" customWidth="1"/><col min="5" max="5" width="8" customWidth="1"/><col min="6" max="10" width="15.5" customWidth="1"/><col min="11" max="11" width="17.5" customWidth="1"/></cols><sheetData>${sheetRows}</sheetData><mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/><headerFooter><oddFooter>&amp;L&amp;8${xe(e.nome)} · Orçamento nº ${xe(o.codigo || '')}&amp;R&amp;8Página &amp;P de &amp;N</oddFooter></headerFooter><drawing r:id="rId1"/></worksheet>`;

    const borda = '<left style="thin"><color rgb="FFDAD6CF"/></left><right style="thin"><color rgb="FFDAD6CF"/></right><top style="thin"><color rgb="FFDAD6CF"/></top><bottom style="thin"><color rgb="FFDAD6CF"/></bottom><diagonal/>';
    const xf = (font, fill, border, numFmt, al) => `<xf numFmtId="${numFmt}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyFont="1" applyFill="1" applyBorder="1"${numFmt ? ' applyNumberFormat="1"' : ''} applyAlignment="1"><alignment ${al}/></xf>`;
    const C = 'horizontal="center" vertical="center"', L = 'horizontal="left" vertical="center" wrapText="1"', Li = 'horizontal="left" vertical="center" wrapText="1" indent="2"', R = 'vertical="center"', RR = 'horizontal="right" vertical="center"';
    const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="_-&quot;R$&quot;\\ * #,##0.00_-;\\-&quot;R$&quot;\\ * #,##0.00_-;_-&quot;R$&quot;\\ * &quot;-&quot;??_-;_-@_-"/><numFmt numFmtId="165" formatCode="#,##0.00##"/></numFmts>
<fonts count="7"><font><sz val="11"/><color rgb="FF2A2418"/><name val="Aptos Narrow"/><family val="2"/></font><font><sz val="12"/><color rgb="FF2A2418"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FFFFFFFF"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FF2A2418"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="13"/><color rgb="FFFFFFFF"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><i/><sz val="11.5"/><color rgb="FF9C2F40"/><name val="Aptos Narrow"/><family val="2"/></font><font><b/><sz val="12"/><color rgb="FF9C2F40"/><name val="Aptos Narrow"/><family val="2"/></font></fonts>
<fills count="9"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF9F3141"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFC43E50"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF2F2F2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE6E2DC"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFAFAF8"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFBEEF0"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFFFFF"/><bgColor indexed="64"/></patternFill></fill></fills>
<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>${borda}</border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="27"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
${xf(2, 2, 1, 0, C + ' wrapText="1"')}
${xf(2, 3, 1, 0, C)}${xf(2, 3, 1, 0, 'horizontal="left" vertical="center"')}
${xf(1, 4, 1, 0, C)}${xf(1, 4, 1, 0, L)}${xf(1, 4, 1, 0, C)}${xf(1, 4, 1, 165, C)}${xf(1, 4, 1, 164, R)}
${xf(3, 5, 1, 0, C)}${xf(3, 5, 1, 0, L)}${xf(3, 5, 1, 164, R)}${xf(3, 5, 1, 0, R)}
${xf(1, 6, 1, 0, C)}${xf(1, 6, 1, 0, Li)}${xf(1, 6, 1, 0, C)}${xf(1, 6, 1, 165, C)}${xf(1, 6, 1, 164, R)}
${xf(5, 7, 1, 0, L)}
${xf(2, 2, 1, 0, RR)}${xf(2, 2, 1, 164, R)}
${xf(4, 2, 1, 0, RR)}${xf(4, 2, 1, 164, R)}
${xf(0, 8, 0, 0, 'horizontal="left" vertical="center" wrapText="1" indent="1"')}
${xf(4, 2, 1, 0, RR)}${xf(4, 2, 1, 164, R)}
${xf(6, 4, 1, 0, C)}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

    let logo = null;
    try { const resp = await fetch(`img/logo.png?v=${Sis.VERSAO}`); if (resp.ok) logo = new Uint8Array(await resp.arrayBuffer()); } catch { /* sem logo */ }
    const arquivos = [
      { nome: '[Content_Types].xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${logo ? '<Override PartName="/xl/drawings/drawing1.xml" ContentType="application/vnd.openxmlformats-officedocument.drawing+xml"/>' : ''}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>` },
      { nome: '_rels/.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>` },
      { nome: 'docProps/core.xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xe(`Orçamento ${o.codigo || ''} - ${o.titulo || ''}`)}</dc:title><dc:creator>${xe(e.nome)}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().slice(0, 19)}Z</dcterms:created></cp:coreProperties>` },
      { nome: 'xl/workbook.xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><bookViews><workbookView/></bookViews><sheets><sheet name="ORÇAMENTO" sheetId="1" r:id="rId1"/></sheets><definedNames><definedName name="_xlnm.Print_Titles" localSheetId="0">'ORÇAMENTO'!$4:$4</definedName></definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>` },
      { nome: 'xl/_rels/workbook.xml.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
      { nome: 'xl/styles.xml', dados: styles },
      { nome: 'xl/worksheets/sheet1.xml', dados: logo ? sheet : sheet.replace('<drawing r:id="rId1"/>', '') },
    ];
    if (logo) {
      const px = 9525, w = 250, h = Math.round(250 * 381 / 900);
      arquivos.push(
        { nome: 'xl/worksheets/_rels/sheet1.xml.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing1.xml"/></Relationships>` },
        { nome: 'xl/drawings/drawing1.xml', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:colOff>${12 * px}</xdr:colOff><xdr:row>1</xdr:row><xdr:rowOff>${30 * px}</xdr:rowOff></xdr:from><xdr:ext cx="${w * px}" cy="${h * px}"/><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="Logo"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${w * px}" cy="${h * px}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:oneCellAnchor></xdr:wsDr>` },
        { nome: 'xl/drawings/_rels/drawing1.xml.rels', dados: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/image1.png"/></Relationships>` },
        { nome: 'xl/media/image1.png', dados: logo },
      );
    }
    return zip(arquivos);
  }
  A['orc-excel'] = async () => {
    salvarAgora();
    const o = est.orc; if (!o) return;
    if (!o.etapas.length) { ui.toast('A planilha ainda não tem etapas.'); return; }
    try {
      const blob = await gerarXlsx(o);
      const nome = nomeArquivo(o) + '.xlsx';
      ui.baixarArquivo(nome, blob);
      ui.toast('Planilha do Excel gerada, com as fórmulas.');
    } catch (e) { console.error(e); ui.toast('Não foi possível gerar a planilha: ' + e.message, 'erro'); }
  };

  /* =========================================================
     Excel: importar uma planilha no modelo da Souza
     ========================================================= */
  function lerZip(buf) {
    const dv = new DataView(buf);
    let i = buf.byteLength - 22;
    while (i >= 0 && dv.getUint32(i, true) !== 0x06054b50) i--;
    if (i < 0) throw new Error('O arquivo não é uma planilha .xlsx.');
    const n = dv.getUint16(i + 10, true);
    let p = dv.getUint32(i + 16, true);
    const dec = new TextDecoder();
    const arq = {};
    for (let k = 0; k < n; k++) {
      const metodo = dv.getUint16(p + 10, true), tamC = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), loc = dv.getUint32(p + 42, true);
      arq[dec.decode(new Uint8Array(buf, p + 46, nl))] = { metodo, tamC, loc };
      p += 46 + nl + el + cl;
    }
    return {
      tem: (nome) => !!arq[nome],
      async ler(nome) {
        const a = arq[nome];
        if (!a) return null;
        const ini = a.loc + 30 + dv.getUint16(a.loc + 26, true) + dv.getUint16(a.loc + 28, true);
        const dados = new Uint8Array(buf, ini, a.tamC);
        if (a.metodo === 0) return dec.decode(dados);
        if (a.metodo !== 8 || typeof DecompressionStream === 'undefined') throw new Error('Este navegador não consegue abrir a planilha. Atualize o navegador.');
        const out = await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
        return dec.decode(out);
      },
    };
  }
  /** Linhas da primeira aba de um .xlsx: [{ r: número da linha, cel: { A: valor, B: valor, ... } }]. */
  async function lerLinhasXlsx(arquivo) {
    const z = lerZip(await arquivo.arrayBuffer());
    const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
    const tags = (d, t) => Array.from(d.getElementsByTagName(t));
    const wb = xml(await z.ler('xl/workbook.xml'));
    const rels = xml(await z.ler('xl/_rels/workbook.xml.rels'));
    const folha = tags(wb, 'sheet')[0];
    if (!folha) throw new Error('A planilha não tem abas.');
    const rid = folha.getAttribute('r:id') || folha.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
    const rel = tags(rels, 'Relationship').find((x) => x.getAttribute('Id') === rid);
    let alvo = rel ? rel.getAttribute('Target') : 'worksheets/sheet1.xml';
    alvo = alvo.startsWith('/') ? alvo.slice(1) : 'xl/' + alvo.replace(/^\.\//, '');
    const textoDe = (n) => tags(n, 't').map((t) => t.textContent).join('');
    const ss = z.tem('xl/sharedStrings.xml') ? tags(xml(await z.ler('xl/sharedStrings.xml')), 'si').map(textoDe) : [];
    const sh = xml(await z.ler(alvo));
    const linhas = [];
    tags(sh, 'row').forEach((row) => {
      const cel = {};
      tags(row, 'c').forEach((c) => {
        const ref = c.getAttribute('r') || '', col = ref.replace(/\d+/g, ''), t = c.getAttribute('t');
        const v = c.getElementsByTagName('v')[0];
        let val = null;
        if (t === 's') val = v ? ss[+v.textContent] ?? '' : '';
        else if (t === 'inlineStr') val = textoDe(c);
        else if (t === 'str' || t === 'e') val = v ? v.textContent : '';
        else if (t === 'b') val = v ? v.textContent === '1' : null;
        else if (v && v.textContent !== '') val = Number(v.textContent);
        if (val !== null && val !== '') cel[col] = val;
      });
      if (Object.keys(cel).length) linhas.push({ r: +row.getAttribute('r'), cel });
    });
    return linhas;
  }
  const lerXlsx = async (arquivo) => interpretarPlanilha(await lerLinhasXlsx(arquivo));
  /** Lê o modelo de planilha da Souza: etapas (1), itens (1.1), subitens (1.1.1), subtítulos sem número e observações. */
  function interpretarPlanilha(linhas) {
    const txt = (v) => (v === null || v === undefined ? '' : String(v)).replace(/\s+/g, ' ').trim();
    const cols = { item: 'B', desc: 'C', u: 'D', q: 'E', mat: 'F', mdo: 'G' };
    const head = linhas.find((l) => Object.values(l.cel).some((v) => typeof v === 'string' && /descri/i.test(norm(v))));
    if (head) {
      Object.entries(head.cel).forEach(([k, v]) => {
        const t = norm(String(v));
        if (/^item/.test(t)) cols.item = k;
        else if (/descri/.test(t)) cols.desc = k;
        else if (/^quant/.test(t)) cols.q = k;
        else if (/^unid/.test(t)) cols.u = k;
        else if (/^material/.test(t)) cols.mat = k;
        else if (/^mao de obra|^m\.? ?o\.?$/.test(t)) cols.mdo = k;
      });
    }
    const o = { titulo: '', modalidade: 'global', bdi: null, bdiRotulo: '', imposto: null, impostoRotulo: '', etapas: [] };
    const renum = [];
    let etapa = null, grupo = null, ultimo = null, ultimoItem = null, ultimoSub = null;
    const numCel = (v) => (vazio(v) || typeof v !== 'number' ? (typeof v === 'string' && /^-?[\d.,]+$/.test(v.trim()) ? Number(v.replace(/\./g, '').replace(',', '.')) : null) : v);
    for (const l of linhas) {
      const c = l.cel;
      if (!head || l.r < head.r) {
        Object.values(c).forEach((v) => {
          const s = String(v);
          const m = s.match(/OBRA\s*:\s*([^\n]+)/i); if (m && !o.titulo) o.titulo = txt(m[1]);
          if (/pre[cç]o\s+unit/i.test(s)) o.modalidade = 'unitario'; else if (/administra/i.test(s)) o.modalidade = 'administracao';
        });
        continue;
      }
      if (l.r === head.r) continue;
      const it = txt(c[cols.item]), ds = txt(c[cols.desc]);
      if (!it && !ds) continue;
      const rot = it || ds;
      // bloco "OBSERVAÇÕES E CONDIÇÕES" do fim da planilha (o Excel do sistema exporta assim): vira as observações do orçamento
      const bruto = String(c[cols.item] ?? '');
      if (/^\s*observa[çc][õo]es\s+e\s+condi[çc][õo]es/i.test(bruto)) {
        o.observacoes = bruto.replace(/^\s*observa[çc][õo]es\s+e\s+condi[çc][õo]es\s*:?[ \t]*\r?\n?/i, '').split(/\r?\n/).map((x) => x.trim()).join('\n').trim();
        continue;
      }
      if (/^observa/i.test(rot)) {
        const tObs = txt(rot.replace(/^observa[çc][ãa]o\s*:?\s*/i, ''));
        if (ultimo) ultimo.obs = tObs; else if (etapa) etapa.obs = tObs;
        continue;
      }
      if (/imposto/i.test(rot) && !/bdi/i.test(rot) && !ds) {
        const m = rot.match(/\(\s*(\d+(?:[.,]\d+)?)\s*%/);
        if (m) o.imposto = Number(m[1].replace(',', '.'));
        o.impostoRotulo = txt(rot.replace(/\(.*\)/, ''));
        continue;
      }
      if (/bdi/i.test(rot) && !ds) {
        const m = rot.match(/\(\s*(\d+(?:[.,]\d+)?)\s*%\s*\)/);
        if (m) o.bdi = Number(m[1].replace(',', '.'));
        o.bdiRotulo = txt(rot.replace(/\(.*\)/, ''));
        continue;
      }
      if (/^(sub ?total|valor final|total geral|total)/i.test(norm(rot))) continue;
      const nItem = typeof c[cols.item] === 'number' ? c[cols.item] : null;
      if (nItem !== null && Number.isInteger(nItem) && ds) {
        etapa = { id: rid(), titulo: ds, itens: [] }; o.etapas.push(etapa); grupo = null; ultimo = null; ultimoItem = null; ultimoSub = null;
        continue;
      }
      if (!etapa) { etapa = { id: rid(), titulo: 'ETAPA', itens: [] }; o.etapas.push(etapa); }
      const ref = nItem !== null ? String(nItem) : it;
      if (!ref && ds) {
        grupo = novaLinha({ desc: ds, sub: [] }); delete grupo.un; delete grupo.qtd; delete grupo.mat; delete grupo.mdo;
        etapa.itens.push(grupo); ultimo = grupo; ultimoItem = grupo; ultimoSub = null;
        continue;
      }
      if (!/^\d+(\.\d+){1,3}$/.test(ref)) continue;
      const va = c[cols.u], vb = c[cols.q];
      let un = '', qtd = null;
      if (typeof va === 'number' && typeof vb !== 'number') { qtd = va; un = txt(vb); }
      else if (typeof vb === 'number') { qtd = vb; un = txt(va); }
      else { un = txt(va || vb); qtd = numCel(va) ?? numCel(vb); }
      const semBdi = /\(\s*sem\s+bdi\s*\)\s*$/i.test(ds);
      const lin = novaLinha({ desc: semBdi ? txt(ds.replace(/\(\s*sem\s+bdi\s*\)\s*$/i, '')) : ds, un, qtd: vazio(qtd) ? null : Math.round(qtd * 1e6) / 1e6, mat: vazio(numCel(c[cols.mat])) ? null : Math.round(numCel(c[cols.mat]) * 1e6) / 1e6, mdo: vazio(numCel(c[cols.mdo])) ? null : Math.round(numCel(c[cols.mdo]) * 1e6) / 1e6 });
      if (vazio(lin.qtd) && vazio(lin.mat) && vazio(lin.mdo)) { lin.neg = true; lin._vazio = true; }
      if (semBdi) lin.semBdi = true;
      const niveis = ref.split('.').length;
      // linha numerada sem valores seguida de linhas mais fundas é o título do grupo (o Excel exporta assim)
      const grupoDe = (x) => { if (x._vazio && !temSub(x)) { delete x.neg; x.sub = []; } else virarGrupo(x); delete x._vazio; };
      if (niveis === 4 && ultimoSub) {
        grupoDe(ultimoSub); ultimoSub.sub.push(lin);
      } else if (niveis >= 3 && ultimoItem) {
        grupoDe(ultimoItem); ultimoItem.sub.push(lin); ultimoSub = lin;
      } else if (grupo && niveis === 2) {
        grupo.sub.push(lin); ultimoSub = lin;
      } else {
        grupo = null; etapa.itens.push(lin); ultimoItem = lin; ultimoSub = null;
      }
      lin._ref = ref;
      ultimo = lin;
    }
    const limpa = (ls) => ls.forEach((l) => { if (Array.isArray(l.sub) && l.sub.length) limpa(l.sub); else delete l.sub; });
    o.etapas.forEach((e) => limpa(e.itens));
    const chk = (x, num) => { if (x._ref && x._ref.split('.').length === num.split('.').length && x._ref !== num) renum.push([x._ref, num]); delete x._ref; delete x._vazio; };
    o.etapas.forEach((e, i) => cadaLinha(e.itens, String(i + 1), (l, num) => chk(l, num)));
    return { orc: o, renum };
  }
  A['orc-importar'] = () => {
    ui.escolherArquivo('.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', async (f) => {
      let res;
      try { res = await lerXlsx(f); } catch (e) { console.error(e); ui.alerta({ titulo: 'Não consegui ler a planilha', msg: e.message }); return; }
      const p = res.orc;
      if (!p.etapas.length) { ui.alerta({ titulo: 'Nenhuma etapa encontrada', msg: 'A planilha precisa seguir o modelo: número da etapa na coluna ITEM, itens numerados como 1.1 e subitens como 1.1.1.' }); return; }
      const cfg = config();
      if (p.bdi === null) p.bdi = cfg.bdi;
      if (!p.bdiRotulo) p.bdiRotulo = cfg.bdiRotulo;
      const c = calcular(normalizar(copia(p)));
      let sel;
      ui.abrirModal({
        titulo: 'Importar planilha', sub: esc(f.name),
        corpo: `<div class="o-imp-res"><div><b>${p.etapas.length}</b><span>etapas</span></div><div><b>${c.nItens}</b><span>itens</span></div><div><b>${c.nSub}</b><span>subitens</span></div><div class="w"><b class="n">${brl(c.direto)}</b><span>custo direto</span></div></div>
          ${p.observacoes ? `<p class="small muted">As observações e condições da planilha (${p.observacoes.split('\n').filter(Boolean).length} ${p.observacoes.split('\n').filter(Boolean).length === 1 ? 'linha' : 'linhas'}) entram em Dados e condições.</p>` : ''}
          ${res.renum.length ? `<p class="small muted">${res.renum.length} ${res.renum.length === 1 ? 'linha tinha numeração diferente e foi renumerada' : 'linhas tinham numeração diferente e foram renumeradas'}: ${res.renum.slice(0, 6).map(([a, b]) => `${esc(a)} → ${esc(b)}`).join(', ')}${res.renum.length > 6 ? '…' : ''}</p>` : ''}
          <div class="grid2">${campoNumero()}<div></div><label class="f req span2"><span>Obra ou serviço</span><input class="inp" name="titulo" value="${esc(p.titulo)}"></label>
          <div class="span2" id="orc-i-cli"></div>
          <label class="f"><span>Modalidade</span><select class="inp" name="modalidade">${MODALIDADES.map(([k, n]) => `<option value="${k}" ${p.modalidade === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label class="f"><span>BDI (%)</span><input class="inp money" name="bdi" inputmode="decimal" value="${esc(cru(p.bdi))}"></label>
          ${camposImposto(p.imposto ?? 0, cfg.impostoBase)}</div>`,
        aoAbrir: (el) => { sel = Sis.seletorCliente($('#orc-i-cli', el), { rotulo: 'Cliente' }); ligarImposto(el); },
        botoes: [{ rot: 'Cancelar' }, {
          rot: 'Criar orçamento', classe: 'primary', acao: (m) => {
            const codigo = lerNumeroOrc(m.el); if (!codigo) return;
            const titulo = $('[name=titulo]', m.el).value.trim();
            if (!titulo) { $('[name=titulo]', m.el).classList.add('erro'); return; }
            const erro = sel.validar(); if (erro) { ui.toast(erro); return; }
            const bdi = lerNumero($('[name=bdi]', m.el).value);
            if (!bdi || bdi.v === null) { $('[name=bdi]', m.el).classList.add('erro'); return; }
            const imp = lerImposto(m.el); if (!imp) return;
            const id = criarOrc(Object.assign({ codigo, titulo, clienteId: sel.valor().clienteId, modalidade: $('[name=modalidade]', m.el).value, bdi: bdi.v, bdiRotulo: p.bdiRotulo, etapas: p.etapas }, imp, p.impostoRotulo ? { impostoRotulo: p.impostoRotulo } : {}, p.observacoes ? { observacoes: p.observacoes } : {}));
            m.fechar();
            location.hash = `#/orcamentos/${id}`;
            ui.toast('Planilha importada.');
          },
        }],
      });
    });
  };

  /* =========================================================
     Configurações: cabeçalho e padrões dos orçamentos
     ========================================================= */
  /** Coluna da esquerda e da direita da aba Orçamentos. */
  function cardsConfig() {
    const c = config();
    const f = (k, rot, v, extra = '') => `<label class="f ${extra}"><span>${rot}</span><input class="inp" data-oc="${k}" value="${esc(v ?? '')}"></label>`;
    const salvar = '<div class="actions" style="margin-top:12px"><button class="btn primary" data-a="orc-cfg-salvar">Salvar</button></div>';
    return [`<div class="card"><div class="hd"><div><h3>Padrões de um orçamento novo</h3><p>Você ainda pode mudar em cada orçamento.</p></div></div><div class="bd">
      <div class="grid2">
        ${f('bdi', 'BDI padrão (%)', cru(c.bdi))}${f('bdiRotulo', 'Nome do BDI', c.bdiRotulo)}
        ${f('imposto', 'Imposto na obra por preço global (%)', cru(c.imposto))}${f('impostoRotulo', 'Nome do imposto', c.impostoRotulo)}
        <label class="f"><span>Imposto sobre</span><select class="inp" data-oc="impostoBase">${BASES_IMP.map(([k, n]) => `<option value="${k}" ${c.impostoBase === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        ${f('validade', 'Validade (dias)', c.validade)}
        <label class="f span2"><span>Observações</span><textarea class="inp" data-oc="observacoes" rows="4" placeholder="Ex.: Prazo de execução, forma de pagamento">${esc(c.observacoes || '')}</textarea></label>
      </div>${salvar}</div></div>`,
    `<div class="card"><div class="bd cfg-mods">${htmlModelosServ()}</div></div>`];
  }
  A['orc-cfg-salvar'] = () => {
    const c = config();
    const novo = { bdi: c.bdi, validade: c.validade, bdiRotulo: c.bdiRotulo, imposto: c.imposto, impostoBase: c.impostoBase, impostoRotulo: c.impostoRotulo, observacoes: c.observacoes };
    if (c.modelosServ) novo.modelosServ = c.modelosServ;
    for (const el of $$('[data-oc]')) {
      const k = el.dataset.oc, v = el.value.trim();
      if (k === 'bdi') { const r = lerNumero(v); if (!r || r.v === null) { el.classList.add('erro'); ui.toast('Confira o BDI padrão.'); return; } novo.bdi = r.v; }
      else if (k === 'imposto') { const r = lerNumero(v); if (!r || (r.v !== null && r.v < 0)) { el.classList.add('erro'); ui.toast('Confira o imposto padrão.'); return; } novo.imposto = r.v === null ? 0 : r.v; }
      else if (k === 'impostoRotulo' || k === 'bdiRotulo') novo[k] = v || CONFIG_PADRAO[k];
      else if (k === 'validade') { const n = v === '' ? null : parseInt(v, 10); if (n !== null && !(n >= 0)) { el.classList.add('erro'); return; } novo.validade = n; }
      else novo[k] = k === 'observacoes' ? el.value : v;
    }
    salvarConfig(novo);
    Sis.desenhar(true);
    ui.toast('Padrões dos orçamentos salvos.');
  };

  /* =========================================================
     Orçamento de serviço técnico aberto
     ========================================================= */
  const kpisServ = (o, c) => `<div class="o-k"><span>Subtotal dos serviços</span><b class="n">${brl(c.subtotal)}</b><small>${o.servico.linhas.length} ${o.servico.linhas.length === 1 ? 'linha' : 'linhas'} de custo</small></div>
    <div class="o-k"><span>Imposto</span><b class="n">${brl(c.impostoValor)}</b><small>${pctTxt(o.servico.imposto)} sobre o subtotal</small></div>
    <div class="o-k"><span>Preço por m²</span><b class="n">${c.porM2 === null ? '-' : brl(c.porM2)}</b><small>${nn(o.servico.area) ? `${fa(o.servico.area)} m² de fachada` : 'Informe a área'}</small></div>
    <div class="o-k hero"><span>Preço final</span><b class="n">${brl(c.final)}</b><small>Subtotal + imposto</small></div>`;
  function linhasServ(o, c) {
    const s = o.servico;
    const cab = '<div class="sv-ln sv-cab"><span>Descrição</span><span>Como calcula</span><span class="n">Valor (R$)</span><span class="n">Quantidade</span><span class="n">Total</span><span></span></div>';
    const ls = s.linhas.map((l) => `<div class="sv-ln" data-sl="${esc(l.id)}">
        <input class="inp sv-d" data-slf="desc" value="${esc(l.desc)}" placeholder="Ex.: Locação de equipamento" aria-label="Descrição">
        <select class="inp" data-slf="forma" aria-label="Como calcula">${FORMAS.map(([k, n]) => `<option value="${k}" ${l.forma === k ? 'selected' : ''}>${n}</option>`).join('')}</select>
        <input class="inp money n" data-slf="valor" inputmode="decimal" value="${esc(cru(l.valor))}" placeholder="0,00" aria-label="Valor">
        ${l.forma === 'fixo' ? '<span class="sv-q"><span class="muted">1</span></span>' : `<span class="sv-q"><input class="inp money n" data-slf="qtd" inputmode="decimal" value="${esc(cru(l.qtd))}" placeholder="${esc(fa(qtdAuto(s, l)) || '0')}" aria-label="Quantidade" title="${l.forma === 'un' ? 'Quantidade' : `Em branco: ${l.forma === 'm2' ? 'a área de fachada' : 'os dias de campo'}`}"><small>${FORMA[l.forma].u}</small></span>`}
        <b class="n sv-tot" data-tot>${brl(c.m.get(l.id).tot)}</b>
        <button class="btn icon sm" data-a="sv-x" data-l="${esc(l.id)}" aria-label="Tirar a linha" title="Tirar a linha">${icone('fechar')}</button></div>`).join('');
    const pe = `<div class="sv-pe"><span>Subtotal dos serviços</span><b class="n" data-sub>${brl(c.subtotal)}</b></div>
      <div class="sv-pe"><span>Imposto de <input class="inp money n sv-imp" data-sf="imposto" inputmode="decimal" value="${esc(cru(s.imposto))}" aria-label="Imposto em %">%<span class="sv-so-pc"> sobre o subtotal</span></span><b class="n" data-imp>${brl(c.impostoValor)}</b></div>
      <div class="sv-pe fim"><span>Preço final</span><b class="n" data-fin>${brl(c.final)}</b></div>`;
    return `${cab}${ls || '<p class="small muted sv-vazio">Nenhuma linha de custo.</p>'}${pe}`;
  }
  const abasServ = (o, aba) => `<nav class="ob-abas">${[['', 'Proposta', 'dados'], ['custos', 'Custos (interno)', 'planilha']].map(([k, n, ic]) => `<a href="#/orcamentos/${esc(o.id)}${k ? '/' + k : ''}" class="${k === aba ? 'ativo' : ''}">${icone(ic)}${n}</a>`).join('')}</nav>`;
  const ponte = {
    orc: () => est.orc, salvar: salvarDepois, topo: () => pintarTopo(), empresa: () => config().empresa, lerNumero, cru,
    calculado: () => calcServ(est.orc).final, status: (k) => mudarStatus(k), arquivo: () => nomeArquivo(est.orc),
    cliente: () => { const x = $('#sv-cli'); if (x) Sis.seletorCliente(x, { clienteId: est.orc.clienteId, rotulo: 'Cliente', aoMudar: (id) => { est.orc.clienteId = id; salvarDepois(); pintarTopo(); Sis.propostas.contas(); Sis.propostas.previa(); } }); },
  };
  function renderProposta(el, o) {
    trocarHTML(el, `<div class="o-sv">${htmlTopo(o)}${avisoTabela()}${htmlTrava(o)}${htmlLigado(o)}${abasServ(o, '')}<div id="pr-raiz"></div></div>`);
    Sis.propostas.editor($('#pr-raiz', el), ponte);
    ponte.cliente();
    ligarServ($('.o-sv', el)); travarTela();
  }
  A['pr-pdf'] = () => { salvarAgora(); Sis.propostas.imprimir(); };
  function renderServ(el, o) {
    const s = o.servico, c = calcServ(o);
    trocarHTML(el, `<div class="o-sv">
      ${htmlTopo(o)}
      ${avisoTabela()}${htmlTrava(o)}${htmlLigado(o)}${abasServ(o, 'custos')}
      ${o.proposta && Math.abs(totalServ(o) - c.final) > 0.005 ? `<p class="small muted">Preço na proposta: <b>${brl(totalServ(o))}</b>. O cálculo abaixo é interno e não muda a proposta sozinho.</p>` : ''}
      <div class="o-kpis sv-kpis" id="sv-kpis">${kpisServ(o, c)}</div>
      <section class="card"><div class="hd"><div><h3>Dados do serviço</h3><p>${esc(s.nomeModelo)}</p></div></div><div class="bd"><div class="sv-dados">
        <label class="f"><span>Área de fachada (m²)</span><input class="inp money n" data-sf="area" inputmode="decimal" value="${esc(cru(s.area))}" placeholder="0"></label>
        <label class="f"><span>Dias de campo</span><input class="inp money n" data-sf="dias" inputmode="decimal" value="${esc(cru(s.dias))}" placeholder="0"></label></div></div></section>
      <section class="card"><div class="hd"><div><h3>Custos</h3><p>Por m² usa a área de fachada e por dia usa os dias de campo. Se uma linha tiver outra quantidade, digite na coluna Quantidade.</p></div></div>
        <div class="bd"><div class="sv-tab" id="sv-linhas">${linhasServ(o, c)}</div>
        <div class="actions"><button class="btn sm" data-a="sv-add">${icone('mais')}Linha de custo</button></div></div></section>
      <section class="card"><div class="hd"><div><h3>Orçamento</h3></div></div><div class="bd"><div class="grid2">
        <label class="f req"><span>Número do orçamento</span><input class="inp" data-sf="codigo" value="${esc(o.codigo || '')}" autocapitalize="characters" spellcheck="false"></label>
        <label class="f"><span>Data</span><input class="inp" type="date" data-sf="data" value="${esc(o.data || '')}"></label>
        <label class="f req span2"><span>Obra ou serviço</span><input class="inp" data-sf="titulo" value="${esc(o.titulo || '')}"></label>
        <div class="span2" id="sv-cli"></div>
        <label class="f span2"><span>Observações internas</span><textarea class="inp" data-sf="observacoes" rows="3" placeholder="Ex.: 4 torres, acesso pela cobertura">${esc(o.observacoes || '')}</textarea></label></div></div></section>
    </div>`);
    Sis.seletorCliente($('#sv-cli', el), { clienteId: o.clienteId, rotulo: 'Cliente', aoMudar: (id) => { est.orc.clienteId = id; salvarDepois(); pintarTopo(); } });
    ligarServ($('.o-sv', el)); travarTela();
  }
  /** Atualiza os totais sem redesenhar os campos (o cursor fica onde está). */
  function atualizarServ() {
    const raiz = $('.o-sv'); if (!raiz || !est.orc) return;
    const o = est.orc, s = o.servico, c = calcServ(o);
    s.linhas.forEach((l) => {
      const ln = raiz.querySelector(`[data-sl="${l.id}"]`); if (!ln) return;
      $('[data-tot]', ln).textContent = brl(c.m.get(l.id).tot);
      const q = $('[data-slf=qtd]', ln); if (q) q.placeholder = fa(qtdAuto(s, l)) || '0';
    });
    $('[data-sub]', raiz).textContent = brl(c.subtotal);
    $('[data-imp]', raiz).textContent = brl(c.impostoValor);
    $('[data-fin]', raiz).textContent = brl(c.final);
    $('#sv-kpis', raiz).innerHTML = kpisServ(o, c);
  }
  function pintarLinhasServ(foco) {
    const t = $('#sv-linhas'); if (!t || !est.orc) return;
    trocarHTML(t, linhasServ(est.orc, calcServ(est.orc)));
    atualizarServ();
    if (foco) { const f = t.querySelector(foco); if (f) f.focus(); }
  }
  const NUM_SERV = new Set(['area', 'dias', 'imposto', 'valor', 'qtd']);
  function ligarServ(raiz) {
    if (!raiz) return;
    const alvo = (t) => {
      const ln = t.closest('[data-sl]');
      if (t.dataset.slf && ln) return { obj: est.orc.servico.linhas.find((l) => l.id === ln.dataset.sl), k: t.dataset.slf };
      if (t.dataset.sf) return { obj: ['area', 'dias', 'imposto'].includes(t.dataset.sf) ? est.orc.servico : est.orc, k: t.dataset.sf };
      return null;
    };
    raiz.addEventListener('input', (ev) => {
      const t = ev.target, a = alvo(t); if (!a || !a.obj || est.pintando) return;
      if (NUM_SERV.has(a.k)) {
        const r = lerNumero(t.value);
        if (!r || (r.v !== null && r.v < 0)) { t.classList.add('erro'); return; }
        t.classList.remove('erro');
        a.obj[a.k] = r.v;
        salvarDepois(); atualizarServ();
      } else if (a.k === 'desc' || a.k === 'observacoes') { a.obj[a.k] = t.value; salvarDepois(); }
    });
    raiz.addEventListener('change', (ev) => {
      const t = ev.target, a = alvo(t); if (!a || !a.obj) return;
      if (a.k === 'forma') { a.obj.forma = t.value; a.obj.qtd = null; salvarDepois(); pintarLinhasServ(`[data-sl="${a.obj.id}"] [data-slf=valor]`); return; }
      if (NUM_SERV.has(a.k)) { if (!t.classList.contains('erro')) t.value = cru(a.obj[a.k]); return; }
      if (a.k === 'desc') { a.obj.desc = t.value.trim(); t.value = a.obj.desc; salvarDepois(); return; }
      if (a.k === 'titulo') { const v = t.value.trim(); if (!v) { t.classList.add('erro'); return; } t.classList.remove('erro'); est.orc.titulo = v; }
      else if (a.k === 'codigo') {
        const v = t.value.trim();
        const outro = v && listaOrc().find((x) => x.id !== est.orc.id && norm(x.codigo || '') === norm(v));
        if (!v || outro) { t.classList.add('erro'); ui.toast(outro ? `O número ${v} já está no orçamento "${outro.titulo || 'sem título'}".` : 'Informe o número do orçamento.'); return; }
        t.classList.remove('erro'); est.orc.codigo = v;
      } else if (a.k === 'data') est.orc.data = t.value;
      else return;
      salvarDepois(); pintarTopo();
    });
  }
  A['sv-add'] = () => {
    if (!ehServ(est.orc)) return;
    const l = { id: rid(), desc: '', forma: 'fixo', valor: null, qtd: null };
    est.orc.servico.linhas.push(l);
    salvarDepois(); pintarLinhasServ(`[data-sl="${l.id}"] [data-slf=desc]`);
  };
  A['sv-x'] = (b) => {
    if (!ehServ(est.orc)) return;
    const ls = est.orc.servico.linhas, i = ls.findIndex((l) => l.id === b.dataset.l); if (i < 0) return;
    const [tirada] = ls.splice(i, 1);
    salvarDepois(); pintarLinhasServ();
    ui.toast(`Linha "${tirada.desc || 'sem descrição'}" tirada.`);
  };
  /** Nome já usado por um modelo (para substituir em vez de duplicar). */
  const chaveModeloServ = (nome) => { const ms = modelosServ(); return Object.keys(ms).find((k) => norm(ms[k].nome) === norm(nome)) || null; };
  function gravarModelosServ(meus) {
    const r = store.get(T, ID_CONFIG);
    salvarConfig(Object.assign({}, (r && r.dados) || {}, { modelosServ: meus }));
  }
  function salvarModeloServ() {
    salvarAgora();
    const s = est.orc.servico;
    ui.abrirModal({
      titulo: 'Salvar como modelo', sub: 'Os próximos orçamentos deste modelo já vêm com estas linhas, valores e imposto. Área, dias e quantidades digitadas não entram.',
      corpo: `<label class="f req"><span>Nome do modelo</span><input class="inp" name="nome" value="${esc(s.nomeModelo || '')}" autofocus></label><p class="small muted" data-q="aviso" style="margin:8px 0 0"></p>`,
      aoAbrir: (m) => {
        const i = $('[name=nome]', m), av = $('[data-q=aviso]', m);
        const ver = () => { const k = chaveModeloServ(i.value); av.textContent = !i.value.trim() ? '' : k ? `Substitui o modelo "${modelosServ()[k].nome}".` : 'Cria um modelo novo, que aparece em Novo orçamento > Serviço técnico.'; };
        i.addEventListener('input', ver); ver();
      },
      botoes: [{ rot: 'Cancelar' }, { rot: 'Salvar modelo', classe: 'primary', acao: (m) => {
        const nome = $('[name=nome]', m.el).value.trim();
        if (!nome) { $('[name=nome]', m.el).classList.add('erro'); return; }
        const k = chaveModeloServ(nome) || Sis.util.uid();
        const meus = Object.assign({}, config().modelosServ || {});
        meus[k] = { nome, imposto: s.imposto, linhas: s.linhas.map((l) => ({ desc: l.desc, forma: l.forma, valor: l.valor })) };
        gravarModelosServ(meus);
        Object.assign(est.orc.servico, { modelo: k, nomeModelo: nome });
        salvarDepois(); pintarTopo();
        m.fechar();
        ui.toast(`Modelo "${nome}" salvo.`);
      } }],
    });
  }
  function htmlModelosServ() {
    const ms = modelosServ();
    return `<div class="sv-mods"><span class="secao-form">Modelos de serviço técnico</span>
      <p class="small muted">Para mudar um modelo, abra um orçamento dele, ajuste as linhas e use Mais opções > Salvar como modelo.</p>
      ${Object.entries(ms).map(([k, m]) => `<div class="sv-mod"><span><b>${esc(m.nome)}</b><small>${(m.linhas || []).length} linhas · imposto de ${pctTxt(m.imposto)}${m.pronto ? (m.mudado ? ' · modelo pronto, alterado por você' : ' · modelo pronto') : ''}</small></span>
        ${m.pronto ? (m.mudado ? `<button class="btn sm" data-a="sv-mod-x" data-k="${esc(k)}">Voltar ao original</button>` : '') : `<button class="btn sm ghost" data-a="sv-mod-x" data-k="${esc(k)}">${icone('lixo')}Excluir</button>`}</div>`).join('')}</div>`;
  }
  A['sv-mod-x'] = async (b) => {
    const ms = modelosServ(), m = ms[b.dataset.k]; if (!m) return;
    const ok = await ui.confirmar(m.pronto ? { titulo: `Voltar o modelo "${m.nome}" ao original?`, msg: 'As linhas e os valores que você salvou neste modelo são desfeitos. Os orçamentos já feitos não mudam.', ok: 'Voltar ao original' }
      : { titulo: `Excluir o modelo "${m.nome}"?`, msg: 'Os orçamentos já feitos com ele não mudam.', ok: 'Excluir', perigo: true });
    if (!ok) return;
    const meus = Object.assign({}, config().modelosServ || {}); delete meus[b.dataset.k];
    gravarModelosServ(meus);
    Sis.desenhar(true);
  };

  /* =========================================================
     Registro no sistema
     ========================================================= */
  Sis.orcamentosConfig = { cards: cardsConfig };
  Sis.orcamentos = { lista: listaOrc, calcular, calcServ, extenso, lerNumero, interpretarPlanilha, gerarXlsx, lerXlsx, lerLinhasXlsx, ehServ,
    resumo, doServico, soltosDe, porStatus, ligar, criarPara, novo: novoOrcamento, um: (id) => { const r = registro(id); return r ? normalizar(Object.assign({ id }, copia(r.dados))) : null; } };
  Sis.menu = popover; // menu suspenso, para os outros módulos
  Sis.modulo({
    id: 'orcamentos', nome: 'Orçamentos', desc: 'Planilhas por etapas e itens', icone: 'orcamento', sistema: true,
    render(el, partes) {
      if (est.sujo) salvarAgora();
      if (partes[0]) renderOrc(el, partes[0], partes[1] === 'custos' || ABAS.some((a) => a[0] === partes[1]) ? partes[1] : 'planilha');
      else renderLista(el);
    },
    buscar(t) {
      return store.lista(T, 'orcamento').filter((r) => Sis.util.casa(`${r.dados.titulo} ${r.dados.codigo} ${clientes.nome(r.dados.clienteId)}`, t))
        .sort((a, b) => String(b.dados.atualizadoEm || '').localeCompare(String(a.dados.atualizadoEm || ''))).slice(0, 4).map((r) => resumo(r.id))
        .map((o) => ({ tipo: 'Orçamento', titulo: o.titulo, sub: `Nº ${o.codigo || 's/n'} · ${clientes.nome(o.clienteId) || 'sem cliente'} · ${brl(o.total)}`, rota: `#/orcamentos/${o.id}` }));
    },
  });
})();
