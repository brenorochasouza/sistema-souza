// Notas e boletos da Souza Engenharia.
// NFS-e pelo Emissor Nacional (Sefin Nacional, DPS 1.02 assinada com o e-CNPJ A1) e
// boleto com Pix pelo Banco Inter (API Cobrança v3).
//
// Roda como Edge Function "cobranca" no Supabase do sistema principal. Só o responsável usa:
// o login do sistema vai junto e o e-mail precisa ser o do segredo DONO_EMAIL.
// O certificado e as chaves do banco ficam nos segredos da função, nunca no código:
//   DONO_EMAIL           e-mail do login do sistema
//   NFSE_PFX_B64         arquivo .pfx do e-CNPJ A1 em base64 (o sistema prepara em Configurar)
//   NFSE_PFX_SENHA       senha do .pfx
//   INTER_CLIENT_ID      Client Id da aplicação no Internet Banking PJ
//   INTER_CLIENT_SECRET  Client Secret da aplicação
//   INTER_CERT           conteúdo do arquivo .crt da aplicação
//   INTER_KEY            conteúdo do arquivo .key da aplicação
//   INTER_CONTA          número da conta corrente (opcional se a aplicação tem uma só conta)
//   INTER_AMBIENTE       producao ou sandbox (padrão: producao)
//   PONTE_URL            endereço do projeto da ponte na Netlify (ex.: https://souza-ponte.netlify.app)
//   PONTE_CHAVE          (opcional) a mesma chave do segredo PONTE_CHAVE da Netlify; sem ela, a ponte confere o certificado
//   NFSE_LEIAUTE         (opcional) "1.01" para emitir em produção no leiaute antigo; o padrão é 1.02 (NT 009)
//   ROTINA_CHAVE         (baixa automática) chave longa e aleatória, a mesma do cofre do banco e a do SQL da área
//   AREA_URL             (opcional) endereço do projeto Supabase da Área do cliente; o padrão é o mesmo do js/config.js
//   AREA_ANON            (opcional) chave pública desse projeto; o padrão é a mesma do js/config.js
//   TLS_CA               (opcional) cadeia PEM extra para confiar no servidor, se algum usar AC própria

// deno-lint-ignore-file no-explicit-any
import forge from "npm:node-forge@1.4.5";
import { SignedXml } from "npm:xml-crypto@6.1.2";

const VERSAO = "1.3.3"; // o sistema compara com esta para avisar que há código novo
const env = (k: string) => (Deno.env.get(k) ?? "").trim();

/* ------------------------------------------------------------------ respostas */

class Falha extends Error {
  status: number;
  extra: Record<string, unknown>;
  constructor(msg: string, status = 400, extra: Record<string, unknown> = {}) {
    super(msg);
    this.status = status;
    this.extra = extra;
  }
}

const ORIGENS = ["https://portal.souzaengenharia.com", "https://breno.souzaengenharia.com", "http://localhost:8080", "http://127.0.0.1:8080"]
  .concat(env("ORIGENS").split(",").map((s) => s.trim()).filter(Boolean));

function cors(req: Request): Record<string, string> {
  const o = req.headers.get("Origin") || "";
  return {
    "Access-Control-Allow-Origin": ORIGENS.includes(o) ? o : ORIGENS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

/* ------------------------------------------------------------------ autenticação */

async function dono(req: Request) {
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) throw new Falha("Entre no sistema de novo.", 401);
  const url = env("SUPABASE_URL");
  const chave = req.headers.get("apikey") || env("SUPABASE_ANON_KEY");
  const r = await fetch(`${url}/auth/v1/user`, { headers: { apikey: chave, Authorization: `Bearer ${tok}` } });
  if (!r.ok) throw new Falha("A sessão expirou. Entre no sistema de novo.", 401);
  const u = await r.json();
  const email = env("DONO_EMAIL").toLowerCase();
  if (!email) throw new Falha("Falta o segredo DONO_EMAIL na função do Supabase.", 500, { falta: ["DONO_EMAIL"] });
  if (String(u.email || "").toLowerCase() !== email) throw new Falha("Só o responsável pode emitir notas e boletos.", 403);
  return u;
}

/* ------------------------------------------------------------------ HTTPS com certificado (mTLS) */

type Tls = { cert: string; key: string };
type Resp = { status: number; texto: string };

// deno-lint-ignore no-explicit-any
const D = Deno as any;

type Init = { method?: string; headers?: Record<string, string>; body?: string; tempo?: number };

// A Sefin (e servidores que pedem certificado do cliente) recusa HTTP/2 com "endpoint requires HTTP/1.1":
// a conexão é sempre HTTP/1.1.
async function https(url: string, tls: Tls, init: Init = {}): Promise<Resp> {
  const tempo = init.tempo ?? 45000;
  if (typeof D.createHttpClient === "function" && env("TLS_NODE") !== "1") {
    const ca = env("TLS_CA") ? { caCerts: [pemNormal(env("TLS_CA"))] } : {};
    const client = D.createHttpClient({ cert: tls.cert, key: tls.key, certChain: tls.cert, privateKey: tls.key, http1: true, http2: false, ...ca });
    try {
      // deno-lint-ignore no-explicit-any
      const r = await fetch(url, { method: init.method || "GET", headers: init.headers, body: init.body, client, signal: AbortSignal.timeout(tempo) } as any);
      return { status: r.status, texto: await r.text() };
    } catch (e) {
      // runtime que ignora "http2: false": o servidor recusou o HTTP/2 antes de processar, então dá para repetir pelo https do Node
      if (/http2|HTTP\/1\.1|HTTP_1_1_REQUIRED/i.test(String((e as Error)?.message || e))) return await httpsNode(url, tls, init, tempo);
      throw e;
    } finally {
      try { client.close(); } catch { /* já fechado */ }
    }
  }
  return await httpsNode(url, tls, init, tempo);
}

/** O https do Node (só HTTP/1.1), que também apresenta o certificado. */
async function httpsNode(url: string, tls: Tls, init: Init, tempo: number): Promise<Resp> {
  const mod = await import("node:https");
  const u = new URL(url);
  const corpo = init.body ? new TextEncoder().encode(init.body) : null;
  const cab = { ...(init.headers || {}), ...(corpo ? { "Content-Length": String(corpo.length) } : {}) };
  return await new Promise<Resp>((ok, erro) => {
    const req = mod.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method: init.method || "GET",
      headers: cab, cert: tls.cert, key: tls.key, timeout: tempo,
      ...(env("TLS_CA") ? { ca: pemNormal(env("TLS_CA")) } : {}),
    }, (res) => {
      const partes: Uint8Array[] = [];
      res.on("data", (c: Uint8Array) => partes.push(c));
      res.on("end", () => ok({ status: res.statusCode || 0, texto: new TextDecoder().decode(juntar(partes)) }));
    });
    req.on("error", erro);
    req.on("timeout", () => req.destroy(new Error("Tempo esgotado.")));
    if (corpo) req.write(corpo);
    req.end();
  });
}

function juntar(partes: Uint8Array[]) {
  const n = partes.reduce((t, p) => t + p.length, 0), out = new Uint8Array(n);
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

/** PEM colado no painel do Supabase: aceita com quebras de linha, com "\\n" escrito ou tudo numa linha só (o campo pode juntar as linhas). */
function pemNormal(s: string) {
  const t = String(s || "").replace(/\\n/g, "\n").trim();
  const blocos = [...t.matchAll(/-----BEGIN ([A-Z0-9 ]+)-----([\s\S]*?)-----END \1-----/g)];
  if (!blocos.length) return t;
  return blocos.map(([, tipo, corpo]) => {
    const b = corpo.replace(/[^A-Za-z0-9+/=]/g, "");
    return `-----BEGIN ${tipo}-----\n${(b.match(/.{1,64}/g) || []).join("\n")}\n-----END ${tipo}-----`;
  }).join("\n") + "\n";
}
const lerJson = (t: string) => { try { return t ? JSON.parse(t) : null; } catch { return null; } };

/* ------------------------------------------------------------------ certificado A1 */

type Cert = Tls & { pem: string; titular: string; cnpj: string; validade: string; corpo: string };
let _cert: Cert | null = null;

function certificado(): Cert {
  if (_cert) return _cert;
  const b64 = env("NFSE_PFX_B64").replace(/\s+/g, ""), senha = Deno.env.get("NFSE_PFX_SENHA") ?? "";
  const falta = [!b64 && "NFSE_PFX_B64", !senha && "NFSE_PFX_SENHA"].filter(Boolean);
  if (falta.length) throw new Falha("Falta o certificado e-CNPJ nos segredos da função.", 500, { falta });
  let p12: any;
  try {
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.decode64(b64)), false, senha);
  } catch {
    throw new Falha("Não deu para abrir o certificado: confira o NFSE_PFX_B64 e a senha (NFSE_PFX_SENHA).", 500);
  }
  const bags = (oid: string) => (p12.getBags({ bagType: oid })[oid] || []) as any[];
  const chave = (bags(forge.pki.oids.pkcs8ShroudedKeyBag)[0] || bags(forge.pki.oids.keyBag)[0] || {}).key;
  if (!chave) throw new Falha("O certificado não tem a chave privada.", 500);
  const certs = bags(forge.pki.oids.certBag).map((b) => b.cert).filter(Boolean) as any[];
  // o do titular é o que tem a mesma chave pública da chave privada
  const n = chave.n.toString(16);
  const titular = certs.find((c) => c.publicKey.n && c.publicKey.n.toString(16) === n);
  if (!titular) throw new Falha("O certificado do titular não está no arquivo .pfx.", 500);
  const cadeia = [titular].concat(certs.filter((c) => c !== titular && c.subject.hash !== c.issuer.hash));
  const pem = forge.pki.certificateToPem(titular);
  const cn = String((titular.subject.getField("CN") || {}).value || "");
  const cnpj = (cn.match(/:(\d{14})$/) || [])[1] || "";
  if (titular.validity.notAfter < new Date()) throw new Falha(`O certificado venceu em ${titular.validity.notAfter.toLocaleDateString("pt-BR")}.`, 500);
  const pkcs8 = forge.pki.privateKeyInfoToPem(forge.pki.wrapRsaPrivateKey(forge.pki.privateKeyToAsn1(chave)));
  _cert = {
    cert: cadeia.map((c) => forge.pki.certificateToPem(c)).join(""),
    key: pkcs8,
    pem,
    corpo: pem.replace(/-----[^-]+-----|\s+/g, ""),
    titular: cn.replace(/:\d{14}$/, ""),
    cnpj,
    validade: titular.validity.notAfter.toISOString().slice(0, 10),
  };
  return _cert;
}

/* ------------------------------------------------------------------ XML */

const esc = (s: unknown) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** O leiaute só aceita Latin-1 e não aceita espaço nas pontas. */
function texto(s: unknown, max = 255, linhas = false) {
  let t = String(s ?? "")
    .replace(/[\u2013\u2014\u2212]/g, "-").replace(/[\u2018\u2019\u00b4]/g, "'").replace(/[\u201c\u201d]/g, '"')
    .replace(/\u2026/g, "...").replace(/\u00a0/g, " ").normalize("NFC");
  t = linhas ? t.replace(/\r\n?/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n") : t.replace(/\s+/g, " ");
  t = Array.from(t).map((c) => (c === "\n" || (c.codePointAt(0)! >= 32 && c.codePointAt(0)! <= 255) ? c : "")).join("");
  return t.trim().slice(0, max).trim();
}
const dig = (s: unknown) => String(s ?? "").replace(/\D/g, "");
const dec2 = (v: unknown) => (Math.round(Number(v) * 100) / 100).toFixed(2);
const tag = (n: string, v: unknown) => (v === undefined || v === null || v === "" ? "" : `<${n}>${esc(v)}</${n}>`);

/** Data e hora de Brasília (-03:00), como o leiaute pede. */
function agoraBR(d = new Date()) {
  const b = new Date(d.getTime() - 3 * 3600 * 1000).toISOString().slice(0, 19);
  return `${b}-03:00`;
}

const NS = "http://www.sped.fazenda.gov.br/nfse";

type Endereco = { cep?: string; cMun?: string; logradouro?: string; numero?: string; complemento?: string; bairro?: string };
type Pessoa = { doc?: string; nome?: string; email?: string; fone?: string; im?: string; end?: Endereco };

function xmlEndereco(nome: string, e: Endereco) {
  if (!e || !dig(e.cep) || !dig(e.cMun)) return "";
  return `<${nome}><endNac><cMun>${dig(e.cMun)}</cMun><CEP>${dig(e.cep)}</CEP></endNac>`
    + `${tag("xLgr", texto(e.logradouro, 255))}${tag("nro", texto(e.numero || "S/N", 60))}${tag("xCpl", texto(e.complemento, 156))}${tag("xBairro", texto(e.bairro, 60))}</${nome}>`;
}

function xmlPessoa(nome: string, p: Pessoa) {
  const doc = dig(p.doc);
  const id = doc.length === 14 ? `<CNPJ>${doc}</CNPJ>` : doc.length === 11 ? `<CPF>${doc}</CPF>` : "";
  if (!id) throw new Falha("CPF ou CNPJ do tomador inválido.");
  return `<${nome}>${id}${tag("IM", String(p.im || "").replace(/[^0-9A-Za-z]/g, "").slice(0, 15))}${tag("xNome", texto(p.nome, 300))}${xmlEndereco("end", p.end || {})}`
    + `${tag("fone", dig(p.fone).length >= 6 ? dig(p.fone).slice(0, 20) : "")}${tag("email", texto(p.email, 80))}</${nome}>`;
}

type Dps = {
  ambiente: "producao" | "homologacao";
  serie: string; numero: number; competencia?: string; emitidaEm?: string;
  prestador: { cnpj: string; im?: string; fone?: string; email?: string; cMun: string; regApTribSN?: string; regEspTrib?: string; pTotTribSN?: number };
  tomador: Pessoa;
  servico: { cTribNac: string; cTribMun?: string; cNBS?: string; descricao: string; cLocPrestacao?: string; infCompl?: string;
    obra?: { cObra?: string; end?: Endereco } };
  valor: number; issRetido?: boolean; pAliqIss?: number;
  ibscbs?: { cIndOp?: string; cst?: string; cClassTrib?: string; indFinal?: string } | null;
};

function idDps(d: Dps) {
  return `DPS${dig(d.prestador.cMun).padStart(7, "0")}2${dig(d.prestador.cnpj).padStart(14, "0")}${dig(d.serie).padStart(5, "0")}${String(d.numero).padStart(15, "0")}`;
}

function montarDps(d: Dps) {
  const p = d.prestador, s = d.servico;
  if (dig(p.cnpj).length !== 14) throw new Falha("CNPJ do emissor inválido (Configurar).");
  if (!/^\d{7}$/.test(dig(p.cMun))) throw new Falha("Código IBGE do município do emissor inválido (Configurar).");
  if (!/^\d{6}$/.test(dig(s.cTribNac))) throw new Falha("Código de tributação nacional do serviço inválido: são 6 números.");
  if (!(d.valor > 0)) throw new Falha("Valor do serviço inválido.");
  if (!/^\d{1,4}$|^[0-8]\d{4}$/.test(dig(d.serie))) throw new Falha("Série da DPS inválida (Configurar).");
  if (!(d.numero >= 1)) throw new Falha("Número da DPS inválido.");
  const desc = texto(s.descricao, 2000, true);
  if (!desc) throw new Falha("Escreva a descrição do serviço.");
  const quando = d.emitidaEm ? new Date(d.emitidaEm) : new Date();
  const dh = agoraBR(quando), compet = d.competencia || dh.slice(0, 10);
  // ME e EPP: a alíquota do Simples é obrigatória (E0712); a do ISS só vai com retenção (E0621 e E0625), de 1,80% a 5,00% (E0595)
  const pTot = Number(p.pTotTribSN), pIss = Number(d.pAliqIss);
  if (!(pTot > 0 && pTot < 100)) throw new Falha("Informe a alíquota total do Simples (Configurar): sem ela a Receita recusa a nota.");
  const issNoSimples = (p.regApTribSN || "1") === "1"; // com o ISS por fora do Simples, a alíquota é a do município (E0635)
  if (d.issRetido && issNoSimples && !(pIss >= 1.8 && pIss <= 5)) throw new Falha("Com o ISS retido, informe a alíquota do ISS, de 1,80% a 5,00%.");
  const totTrib = `<pTotTribSN>${dec2(pTot)}</pTotTribSN>`;
  const obra = s.obra && (s.obra.cObra || (s.obra.end && dig(s.obra.end.cep)))
    ? `<obra>${s.obra.cObra ? tag("cObra", texto(s.obra.cObra, 30))
      : `<end><CEP>${dig(s.obra.end!.cep)}</CEP>${tag("xLgr", texto(s.obra.end!.logradouro, 255))}${tag("nro", texto(s.obra.end!.numero || "S/N", 60))}${tag("xCpl", texto(s.obra.end!.complemento, 156))}${tag("xBairro", texto(s.obra.end!.bairro, 60))}</end>`}</obra>`
    : "";
  const v = leiaute(d.ambiente), v102 = v === "1.02";
  const xDesc = `<xDescServ>${esc(desc)}</xDescServ>`;
  // 1.02: o indicador de destinatário sai do IBSCBS e vai para a raiz, depois do tomador (0 = o tomador é o destinatário)
  const ib = d.ibscbs && d.ibscbs.cst && d.ibscbs.cClassTrib
    ? `<IBSCBS>${tag("indFinal", d.ibscbs.indFinal || "0")}${tag("cIndOp", dig(d.ibscbs.cIndOp))}${v102 ? "" : "<indDest>0</indDest>"}<valores><trib><CST>${dig(d.ibscbs.cst)}</CST><cClassTrib>${dig(d.ibscbs.cClassTrib)}</cClassTrib></trib></valores></IBSCBS>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8"?>`
    + `<DPS xmlns="${NS}" versao="${v}"><infDPS Id="${idDps(d)}">`
    + `<tpAmb>${d.ambiente === "producao" ? 1 : 2}</tpAmb><dhEmi>${dh}</dhEmi><verAplic>SouzaSistema_${VERSAO}</verAplic>`
    + `<serie>${Number(dig(d.serie))}</serie><nDPS>${d.numero}</nDPS><dCompet>${compet}</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe>`
    + `<cLocEmi>${dig(p.cMun)}</cLocEmi>`
    + `<prest><CNPJ>${dig(p.cnpj)}</CNPJ>${tag("IM", String(p.im || "").replace(/[^0-9A-Za-z]/g, "").slice(0, 15))}${tag("fone", dig(p.fone).length >= 6 ? dig(p.fone).slice(0, 20) : "")}${tag("email", texto(p.email, 80))}`
    + `<regTrib><opSimpNac>3</opSimpNac><regApTribSN>${p.regApTribSN || "1"}</regApTribSN><regEspTrib>${p.regEspTrib || "0"}</regEspTrib></regTrib></prest>`
    + xmlPessoa("toma", d.tomador)
    + (v102 ? "<indDest>0</indDest>" : "")
    + `<serv><locPrest><cLocPrestacao>${dig(s.cLocPrestacao || p.cMun)}</cLocPrestacao></locPrest>`
    + `<cServ><cTribNac>${dig(s.cTribNac)}</cTribNac>${tag("cTribMun", codMunicipal(d))}${v102 ? tag("cNBS", dig(s.cNBS)) + xDesc : xDesc + tag("cNBS", dig(s.cNBS))}</cServ>` // a ordem mudou: no 1.02 a descrição vai no fim; no 1.01, antes da NBS
    + `${obra}${s.infCompl ? `<infoCompl>${tag("xInfComp", texto(s.infCompl, 2000, true))}</infoCompl>` : ""}</serv>`
    + `<valores><vServPrest><vServ>${dec2(d.valor)}</vServ></vServPrest>`
    + `<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>${d.issRetido ? 2 : 1}</tpRetISSQN>${d.issRetido && issNoSimples ? tag("pAliq", dec2(pIss)) : ""}</tribMun><totTrib>${totTrib}</totTrib></trib></valores>`
    + ib
    + `</infDPS></DPS>`;
}

function montarCancelamento(chave: string, cnpj: string, ambiente: string, motivo: string, codigo: string) {
  const m = texto(motivo, 255);
  if (m.length < 15) throw new Falha("Explique o motivo do cancelamento com pelo menos 15 letras.");
  return `<?xml version="1.0" encoding="UTF-8"?>`
    + `<pedRegEvento xmlns="${NS}" versao="${leiaute(ambiente)}"><infPedReg Id="PRE${chave}101101">`
    + `<tpAmb>${ambiente === "producao" ? 1 : 2}</tpAmb><verAplic>SouzaSistema_${VERSAO}</verAplic><dhEvento>${agoraBR()}</dhEvento>`
    + `<CNPJAutor>${dig(cnpj)}</CNPJAutor><chNFSe>${chave}</chNFSe>`
    + `<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>${["1", "2", "9"].includes(codigo) ? codigo : "1"}</cMotivo><xMotivo>${esc(m)}</xMotivo></e101101>`
    + `</infPedReg></pedRegEvento>`;
}

/** Assinatura XMLDSig do bloco infDPS (ou infPedReg): RSA-SHA256, C14N, envelopada, logo depois do bloco. */
function assinar(xml: string, no: "infDPS" | "infPedReg") {
  const c = certificado();
  const sig = new SignedXml({
    privateKey: c.key,
    publicCert: c.pem,
    signatureAlgorithm: "http://www.w3.org/2001/04/xmldsig-more#rsa-sha256",
    canonicalizationAlgorithm: "http://www.w3.org/TR/2001/REC-xml-c14n-20010315",
  });
  sig.addReference({
    xpath: `//*[local-name(.)='${no}']`,
    digestAlgorithm: "http://www.w3.org/2001/04/xmlenc#sha256",
    transforms: ["http://www.w3.org/2000/09/xmldsig#enveloped-signature", "http://www.w3.org/TR/2001/REC-xml-c14n-20010315"],
  });
  sig.computeSignature(xml, { location: { reference: `//*[local-name(.)='${no}']`, action: "after" } });
  return sig.getSignedXml();
}

async function gzipB64(s: string) {
  const st = new Blob([new TextEncoder().encode(s)]).stream().pipeThrough(new CompressionStream("gzip"));
  return b64(new Uint8Array(await new Response(st).arrayBuffer()));
}
async function gunzipB64(s: string) {
  const st = new Blob([deb64(s)]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new TextDecoder().decode(await new Response(st).arrayBuffer());
}
function b64(u: Uint8Array) {
  let s = "";
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
  return btoa(s);
}
function deb64(s: string) {
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}

/* ------------------------------------------------------------------ Sefin Nacional (NFS-e) */

// Leiaute 1.02 (NT 009): o único aceito na produção restrita; em produção fica no endereço /v2.
// O 1.01 (NT 004) segue aceito em produção no endereço antigo durante a transição (NFSE_LEIAUTE=1.01).
const leiaute = (amb: string) => (amb === "producao" && env("NFSE_LEIAUTE") === "1.01" ? "1.01" : "1.02");
const SEFIN = {
  homologacao: "https://sefin.producaorestrita.nfse.gov.br/SefinNacional",
  producao: "https://sefin.nfse.gov.br/v2",
  producao101: "https://sefin.nfse.gov.br/SefinNacional",
};
const sefinBase = (amb: string) => env("NFSE_URL_" + (amb === "producao" ? "PRODUCAO" : "HOMOLOGACAO"))
  || (amb !== "producao" ? SEFIN.homologacao : leiaute(amb) === "1.01" ? SEFIN.producao101 : SEFIN.producao);
const CHAVE = /^[0-9A-Z]{50}$/;

/** Erros da Sefin vêm em formatos diferentes; vira uma lista de textos legíveis. */
function errosSefin(j: unknown, status: number): string[] {
  const lista: unknown[] = Array.isArray(j) ? j : j && typeof j === "object"
    ? ((j as Record<string, unknown>).erros || (j as Record<string, unknown>).erro || []) as unknown[] : [];
  const val = (o: Record<string, unknown>, ...k: string[]) => {
    for (const [a, v] of Object.entries(o)) if (k.includes(a.toLowerCase()) && v) return String(v);
    return "";
  };
  const out = (Array.isArray(lista) ? lista : []).filter((x) => x && typeof x === "object").map((x) => {
    const o = x as Record<string, unknown>, cod = val(o, "codigo"), d = val(o, "descricao", "mensagem"), c = val(o, "complemento");
    return [cod, d].filter(Boolean).join(" ") + (c ? ` (${c})` : "");
  }).filter(Boolean);
  if (!out.length && j && typeof j === "object") {
    const m = val(j as Record<string, unknown>, "mensagem", "message", "title", "detail");
    if (m) out.push(m);
  }
  if (!out.length) out.push(`A Sefin respondeu com erro ${status}.`);
  return out;
}

/** Aceita o endereço da ponte do jeito que for colado: com ou sem https://, com ou sem /sefin. */
function ponteUrl(): string {
  const t = env("PONTE_URL").replace(/\s+/g, "");
  if (!t) return "";
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(t) ? t : "https://" + t); } catch { throw new Falha("O segredo PONTE_URL não é um endereço válido. Cole o endereço do projeto da Netlify.", 500); }
  if (u.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(u.hostname)) throw new Falha("O PONTE_URL precisa começar com https://", 500);
  if (/(^|\.)app\.netlify\.com$/.test(u.hostname)) throw new Falha("O PONTE_URL está com o endereço do painel da Netlify. Use o endereço do projeto, que termina em .netlify.app.", 500);
  return u.origin + "/sefin";
}

/** A conexão com a Sefin vai pela ponte da Netlify (Node), porque a Sefin renegocia o TLS para pedir o certificado. */
async function pelaPonte(ponte: string, url: string, c: Cert, init: Init): Promise<Resp> {
  const chave = env("PONTE_CHAVE");
  let r: Response;
  try {
    r = await fetch(ponte, {
      method: "POST", redirect: "manual",
      headers: { "Content-Type": "application/json", ...(chave ? { Authorization: `Bearer ${chave}` } : {}) },
      body: JSON.stringify({ url, method: init.method || "GET", headers: init.headers || {}, body: init.body || null, cert: c.cert, key: c.key, tempo: 40000 }),
      signal: AbortSignal.timeout(58000),
    });
  } catch (e) {
    throw new Falha(`A ponte da NFS-e não respondeu (${(e as Error).message}). Confira o PONTE_URL.`, 502);
  }
  const t = await r.text(), j = lerJson(t);
  if (r.ok && j && typeof j.status === "number") return { status: j.status, texto: String(j.texto ?? "") };
  if (j && j.erro) throw new Falha(r.status === 502 ? `Sem resposta da Sefin Nacional: ${j.erro}` : `A ponte da NFS-e recusou: ${j.erro}`, 502);
  if (r.status === 404) throw new Falha("A ponte não foi encontrada nesse endereço. Confira o PONTE_URL e se o projeto foi publicado na Netlify.", 502);
  // sem JSON: página de login da Netlify na frente da ponte
  if ([301, 302, 303, 307, 308, 401, 403].includes(r.status) || (r.ok && /<html/i.test(t))) throw new Falha('O projeto da ponte está privado na Netlify. Abra o projeto lá e clique em "Make public".', 502);
  throw new Falha(`A ponte da NFS-e falhou (erro ${r.status}). Veja na Netlify se o projeto está publicado.`, 502);
}

async function sefin(amb: string, metodo: string, caminho: string, corpo?: unknown) {
  const c = certificado();
  const url = sefinBase(amb) + caminho;
  const init: Init = { method: metodo, body: corpo ? JSON.stringify(corpo) : undefined, headers: { "Content-Type": "application/json", Accept: "application/json" } };
  let r: Resp;
  const ponte = ponteUrl();
  if (ponte) r = await pelaPonte(ponte, url, c, init);
  else {
    try {
      r = await https(url, c, init);
    } catch (e) {
      const m = (e as Error).message;
      const dica = /reset|close_notify|closed|HTTP\/1\.1/i.test(m) ? " Falta a ponte: publique o projeto na Netlify e ponha o endereço no segredo PONTE_URL." : "";
      throw new Falha(`Sem resposta da Sefin Nacional: ${m}.${dica}`, 502);
    }
  }
  return { status: r.status, json: lerJson(r.texto), texto: r.texto };
}

/** Teste de conexão: consulta uma DPS que não existe. Qualquer resposta da Sefin mostra que a conexão e o certificado passaram. */
async function sefinTeste(amb: string) {
  const c = certificado();
  const id = `DPS2927408${"2"}${(c.cnpj || "0").padStart(14, "0")}99999${"9".repeat(15)}`;
  const r = await sefin(amb, "GET", `/dps/${id}`);
  if (/E4007|certificado de cliente/i.test(r.texto)) throw new Falha("A Sefin não recebeu o certificado (E4007).", 502);
  return { ok: true, ambiente: amb === "producao" ? "producao" : "homologacao", leiaute: leiaute(amb), status: r.status, ponte: !!env("PONTE_URL") };
}

/** O código municipal cadastrado é o do município do emissor: em obra de outra cidade, onde o ISS é devido, ele não vale (E0314). */
const codMunicipal = (d: Dps) => (dig(d.servico.cLocPrestacao || d.prestador.cMun) === dig(d.prestador.cMun) ? dig(d.servico.cTribMun) : "");

const PARAMETROS = { homologacao: "https://adn.producaorestrita.nfse.gov.br/parametrizacao", producao: "https://adn.nfse.gov.br/parametrizacao" };

/** O município tem este código (07.02.01.177) valendo nesta data? Só consulta. null: não deu para saber. */
async function codigoExiste(amb: "homologacao" | "producao", cMun: string, cTribNac: string, cTribMun: string, data: string): Promise<boolean | null> {
  const cod = `${dig(cTribNac).replace(/(\d{2})(?=\d)/g, "$1.")}.${dig(cTribMun).padStart(3, "0")}`;
  try {
    const url = `${PARAMETROS[amb]}/${cMun}/${cod}/${data}/aliquota`, init: Init = { method: "GET", headers: { Accept: "application/json" } };
    const ponte = ponteUrl(), c = certificado();
    const r = ponte ? await pelaPonte(ponte, url, c, init) : await https(url, c, init);
    const j = lerJson(r.texto) as Record<string, unknown> | null;
    if (r.status === 200 && j && j.aliquotas && Object.keys(j.aliquotas as object).length) return true;
    return r.status === 404 && j ? false : null;
  } catch { return null; }
}

/** Emite; na recusa do código municipal (E0314), consulta o cadastro do município nos dois ambientes para dizer a causa.
    No teste, se o código só falta no cadastro de teste, repete sem ele: a recusada não vira nota e o teste não tem valor fiscal. */
async function nfseEmitir(d: Dps) {
  const r = await nfseEnviar(d), cod = codMunicipal(d);
  if (r.ok || !cod || !(r.erros || []).some((x) => /E0314/.test(x))) return r;
  const cMun = dig(d.prestador.cMun), quer = [cMun, d.servico.cTribNac, cod, d.competencia] as const;
  const [teste, prod] = await Promise.all([codigoExiste("homologacao", ...quer), codigoExiste("producao", ...quer)]);
  const nome = (v: boolean | null) => (v === null ? "não deu para consultar" : v ? "existe" : "não existe");
  const info = `Código enviado: ${dig(d.servico.cTribNac)}, municipal ${cod}, município ${cMun}. No cadastro da Receita: teste, ${nome(teste)}; produção, ${nome(prod)}.`;
  if (d.ambiente !== "producao" && teste !== true && prod === true) {
    const s = await nfseEnviar({ ...d, servico: { ...d.servico, cTribMun: "" } });
    const aviso = `${info} O teste foi repetido sem o código municipal; a nota de verdade vai com ele.`;
    return s.ok ? { ...s, alertas: [aviso, ...(s.alertas || [])] } : { ...s, erros: [...(s.erros || []), aviso] };
  }
  return { ...r, erros: [...(r.erros || []), info] };
}

async function nfseEnviar(d: Dps) {
  const c = certificado();
  if (c.cnpj && dig(d.prestador.cnpj) !== c.cnpj) throw new Falha(`O certificado é do CNPJ ${c.cnpj}, diferente do CNPJ do emissor em Configurar.`);
  const xml = assinar(montarDps(d), "infDPS");
  const r = await sefin(d.ambiente, "POST", "/nfse", { dpsXmlGZipB64: await gzipB64(xml) });
  const j = r.json as Record<string, unknown> | null;
  if (r.status >= 200 && r.status < 300 && j && j.chaveAcesso) {
    const xmlNfse = j.nfseXmlGZipB64 ? await gunzipB64(String(j.nfseXmlGZipB64)) : "";
    return {
      ok: true, chave: String(j.chaveAcesso), idDps: String(j.idDps || idDps(d)),
      numero: (xmlNfse.match(/<nNFSe>(\d+)<\/nNFSe>/) || [])[1] || "",
      dhProc: String(j.dataHoraProcessamento || (xmlNfse.match(/<dhProc>([^<]+)<\/dhProc>/) || [])[1] || ""),
      xmlGz: String(j.nfseXmlGZipB64 || ""), alertas: errosSefin({ erros: j.alertas || [] }, 0).filter((x) => !/respondeu com erro/.test(x)),
    };
  }
  // DPS já enviada (rede caiu depois de a Sefin aceitar): busca a nota pelo Id da DPS
  const erros = errosSefin(j, r.status);
  return { ok: false, status: r.status, erros, idDps: idDps(d) };
}

async function nfseConsultar(amb: string, chave: string) {
  if (!CHAVE.test(chave)) throw new Falha("Chave de acesso inválida.");
  const r = await sefin(amb, "GET", `/nfse/${chave}`);
  const j = r.json as Record<string, unknown> | null;
  if (r.status === 200 && j && j.nfseXmlGZipB64) {
    const xml = await gunzipB64(String(j.nfseXmlGZipB64));
    return { ok: true, chave, xmlGz: String(j.nfseXmlGZipB64), numero: (xml.match(/<nNFSe>(\d+)<\/nNFSe>/) || [])[1] || "", cStat: (xml.match(/<cStat>(\d+)<\/cStat>/) || [])[1] || "" };
  }
  return { ok: false, status: r.status, erros: errosSefin(j, r.status) };
}

async function nfsePorDps(amb: string, id: string) {
  if (!/^DPS\d{7}[12][0-9A-Z]{14}\d{20}$/.test(id)) throw new Falha("Id da DPS inválido.");
  const r = await sefin(amb, "GET", `/dps/${id}`);
  const j = r.json as Record<string, unknown> | null;
  const chave = j && (j.chaveAcesso || (JSON.stringify(j).match(/"([0-9A-Z]{50})"/) || [])[1]);
  if (r.status === 200 && chave) return nfseConsultar(amb, String(chave));
  return { ok: false, status: r.status, erros: errosSefin(j, r.status) };
}

async function nfseCancelar(amb: string, chave: string, cnpj: string, motivo: string, codigo: string) {
  if (!CHAVE.test(chave)) throw new Falha("Chave de acesso inválida.");
  const xml = assinar(montarCancelamento(chave, cnpj, amb, motivo, codigo), "infPedReg");
  const r = await sefin(amb, "POST", `/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: await gzipB64(xml) });
  const j = r.json as Record<string, unknown> | null;
  if (r.status >= 200 && r.status < 300) {
    const ret = j && (j.retEvento as Record<string, unknown>);
    if (ret && ret.cStat && String(ret.cStat) !== "144" && String(ret.cStat) !== "135") {
      return { ok: false, status: r.status, erros: [String(ret.xMotivo || `Evento recusado (${ret.cStat}).`)] };
    }
    return { ok: true, eventoXmlGz: String((j && j.eventoXmlGZipB64) || ""), em: new Date().toISOString() };
  }
  return { ok: false, status: r.status, erros: errosSefin(j, r.status) };
}

/* ------------------------------------------------------------------ Banco Inter (Cobrança v3) */

const INTER = { producao: "https://cdpj.partners.bancointer.com.br", sandbox: "https://cdpj-sandbox.partners.uatinter.co" };
const interBase = () => env("INTER_URL") || (env("INTER_AMBIENTE").toLowerCase() === "sandbox" ? INTER.sandbox : INTER.producao);
let _token: { valor: string; ate: number } | null = null;

function interTls(): Tls & { id: string; segredo: string } {
  const falta = ["INTER_CLIENT_ID", "INTER_CLIENT_SECRET", "INTER_CERT", "INTER_KEY"].filter((k) => !env(k));
  if (falta.length) throw new Falha("Falta configurar o Banco Inter nos segredos da função.", 500, { falta });
  return { cert: pemNormal(env("INTER_CERT")), key: pemNormal(env("INTER_KEY")), id: env("INTER_CLIENT_ID"), segredo: env("INTER_CLIENT_SECRET") };
}

async function interToken() {
  if (_token && _token.ate > Date.now() + 60000) return _token.valor;
  const t = interTls();
  const corpo = new URLSearchParams({ client_id: t.id, client_secret: t.segredo, grant_type: "client_credentials", scope: "boleto-cobranca.read boleto-cobranca.write" });
  let r: Resp;
  try {
    r = await https(`${interBase()}/oauth/v2/token`, t, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: corpo.toString() });
  } catch (e) {
    throw new Falha(`Sem resposta do Banco Inter: ${(e as Error).message}`, 502);
  }
  const j = lerJson(r.texto);
  if (r.status !== 200 || !j || !j.access_token) throw new Falha(`O Banco Inter recusou as credenciais (${r.status}). Confira Client Id, Client Secret, certificado e os escopos de cobrança da aplicação.`, 502, { detalhe: j || r.texto.slice(0, 300) });
  _token = { valor: j.access_token, ate: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
  return _token.valor;
}

function errosInter(j: unknown, status: number): string[] {
  const o = (j && typeof j === "object" ? j : {}) as Record<string, unknown>;
  const out: string[] = [];
  if (o.title) out.push(String(o.title) + (o.detail ? `: ${o.detail}` : ""));
  else if (o.detail) out.push(String(o.detail));
  for (const v of (Array.isArray(o.violacoes) ? o.violacoes : []) as Record<string, unknown>[]) {
    out.push([v.propriedade, v.razao, v.valor !== undefined ? `(valor: ${v.valor})` : ""].filter(Boolean).join(" "));
  }
  if (!out.length) out.push(`O Banco Inter respondeu com erro ${status}.`);
  return out;
}

// deno-lint-ignore no-explicit-any
async function inter(metodo: string, caminho: string, corpo?: unknown, tentativa = 0, aceita = "application/json"): Promise<{ status: number; json: any }> {
  const t = interTls(), tok = await interToken();
  const h: Record<string, string> = { Authorization: `Bearer ${tok}`, "Content-Type": "application/json", Accept: aceita };
  if (env("INTER_CONTA")) h["x-conta-corrente"] = dig(env("INTER_CONTA"));
  let r: Resp;
  try {
    r = await https(`${interBase()}/cobranca/v3${caminho}`, t, { method: metodo, headers: h, body: corpo ? JSON.stringify(corpo) : undefined });
  } catch (e) {
    throw new Falha(`Sem resposta do Banco Inter: ${(e as Error).message}`, 502);
  }
  // token revogado ou vencido antes da hora: pede outro e tenta uma vez mais (com 401 o banco não processou nada)
  if (r.status === 401) { _token = null; if (!tentativa) return inter(metodo, caminho, corpo, 1, aceita); }
  return { status: r.status, json: lerJson(r.texto) };
}

/** DDD e número, aceitando +55 ou zero na frente. Fixo tem 10 números; celular, 11. */
function telefoneBR(v: unknown) {
  let f = dig(v).replace(/^0+/, "");
  if (f.length > 11 && f.startsWith("55")) f = f.slice(2);
  return f.length === 10 || f.length === 11 ? { ddd: f.slice(0, 2), telefone: f.slice(2) } : {};
}

type Pagador = { doc: string; nome: string; email?: string; fone?: string; end: Endereco & { cidade?: string; uf?: string } };

function corpoBoleto(b: { seuNumero: string; valor: number; vencimento: string; pagador: Pagador; diasAgenda?: number; multa?: number; juros?: number; mensagem?: string[] }) {
  const doc = dig(b.pagador.doc), e = b.pagador.end || {} as Pagador["end"];
  if (![11, 14].includes(doc.length)) throw new Falha("CPF ou CNPJ do pagador inválido.");
  if (!(b.valor >= 2.5)) throw new Falha("O Banco Inter só emite boleto a partir de R$ 2,50.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(b.vencimento)) throw new Falha("Data de vencimento inválida.");
  const falta = [!texto(b.pagador.nome) && "nome", !texto(e.logradouro) && "endereço", !texto(e.cidade) && "cidade", !/^[A-Z]{2}$/.test(String(e.uf || "").toUpperCase()) && "UF", dig(e.cep).length !== 8 && "CEP"].filter(Boolean);
  if (falta.length) throw new Falha(`Faltam dados do pagador: ${falta.join(", ")}.`);
  const corpo: Record<string, unknown> = {
    seuNumero: texto(b.seuNumero, 15) || "1",
    valorNominal: Number(dec2(b.valor)),
    dataVencimento: b.vencimento,
    numDiasAgenda: Math.max(0, Math.min(60, Math.round(b.diasAgenda ?? 30))),
    pagador: {
      cpfCnpj: doc, tipoPessoa: doc.length === 14 ? "JURIDICA" : "FISICA", nome: texto(b.pagador.nome, 100),
      endereco: texto(e.logradouro, 100), numero: texto(e.numero, 10) || undefined, complemento: texto(e.complemento, 30) || undefined,
      bairro: texto(e.bairro, 60) || undefined, cidade: texto(e.cidade, 60), uf: String(e.uf).toUpperCase(), cep: dig(e.cep),
      email: texto(b.pagador.email, 50) || undefined,
      ...telefoneBR(b.pagador.fone),
    },
    formasRecebimento: ["BOLETO", "PIX"],
  };
  if (Number(b.multa) > 0) corpo.multa = { codigo: "PERCENTUAL", taxa: Number(dec2(b.multa)) };
  if (Number(b.juros) > 0) corpo.mora = { codigo: "TAXAMENSAL", taxa: Number(dec2(b.juros)) };
  const ls = (b.mensagem || []).map((l) => texto(l, 78)).filter(Boolean).slice(0, 5);
  if (ls.length) corpo.mensagem = Object.fromEntries(ls.map((l, i) => [`linha${i + 1}`, l]));
  return corpo;
}

function resumoCobranca(j: Record<string, unknown>) {
  const c = (j.cobranca || {}) as Record<string, unknown>, b = (j.boleto || {}) as Record<string, unknown>, p = (j.pix || {}) as Record<string, unknown>;
  return {
    codigo: String(c.codigoSolicitacao || ""), seuNumero: String(c.seuNumero || ""), situacao: String(c.situacao || ""),
    dataSituacao: String(c.dataSituacao || ""), vencimento: String(c.dataVencimento || ""), valor: Number(c.valorNominal) || 0,
    valorRecebido: Number(c.valorTotalRecebido) || 0, origem: String(c.origemRecebimento || ""), motivoCancelamento: String(c.motivoCancelamento || ""),
    nossoNumero: String(b.nossoNumero || ""), linha: String(b.linhaDigitavel || ""), codigoBarras: String(b.codigoBarras || ""), pix: String(p.pixCopiaECola || ""),
  };
}

async function boletoConsultar(codigo: string) {
  if (!/^[0-9a-fA-F-]{8,40}$/.test(codigo)) throw new Falha("Código da cobrança inválido.");
  const r = await inter("GET", `/cobrancas/${codigo}`);
  if (r.status === 200 && r.json) return { ok: true as const, ...resumoCobranca(r.json) };
  return { ok: false as const, status: r.status, codigo, erros: errosInter(r.json, r.status) };
}

async function boletoEmitir(b: Parameters<typeof corpoBoleto>[0]) {
  const r = await inter("POST", "/cobrancas", corpoBoleto(b));
  if (r.status !== 200 || !r.json || !r.json.codigoSolicitacao) return { ok: false, status: r.status, erros: errosInter(r.json, r.status) };
  const codigo = String(r.json.codigoSolicitacao);
  // a emissão é assíncrona: espera a linha digitável por alguns segundos
  let c: Record<string, unknown> = { ok: true, codigo, situacao: "EM_PROCESSAMENTO" };
  for (let i = 0; i < 5; i++) {
    await new Promise((ok) => setTimeout(ok, i ? 1500 : 600));
    // o boleto já existe: se a consulta cair, devolve o código mesmo assim, para não parecer que falhou
    const x = await boletoConsultar(codigo).catch(() => ({ ok: false as const }));
    if (x.ok) { c = x; if (x.linha || x.situacao === "FALHA_EMISSAO") break; }
  }
  return { ...c, ambiente: env("INTER_AMBIENTE").toLowerCase() === "sandbox" ? "sandbox" : "producao" };
}

/* ------------------------------------------------------------------ baixa automática (de hora em hora, pelo agendador do banco) */

type Linha = { id: string; user_id: string; dados: any; atualizado_em: string };
const PAGO = ["RECEBIDO", "MARCADO_RECEBIDO"], FIM = ["CANCELADO", "EXPIRADO", "FALHA_EMISSAO"];
const aberto = (s: string) => !PAGO.includes(s) && !FIM.includes(s);
const CONSULTA_NFSE = "https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave="; // a mesma do js/cobranca.js

async function iguais(a: string, b: string) {
  const h = async (s: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  const [x, y] = [await h(a), await h(b)];
  return x.reduce((t, v, i) => t | (v ^ y[i]), 0) === 0;
}

async function tabela(caminho: string, init: { method?: string; body?: unknown; prefer?: string } = {}) {
  const k = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/${caminho}`, {
    method: init.method || "GET", signal: AbortSignal.timeout(20000), body: init.body === undefined ? undefined : JSON.stringify(init.body),
    headers: { apikey: k, Authorization: `Bearer ${k}`, "Content-Type": "application/json", ...(init.prefer ? { Prefer: init.prefer } : {}) },
  });
  if (!r.ok) throw new Error(`Banco de dados: erro ${r.status}.`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}
// públicos: os mesmos do js/config.js, que o portal entrega a qualquer visitante
const AREA_URL = () => env("AREA_URL") || "https://vtdeumwhmmffzhxhmnur.supabase.co";
const AREA_ANON = () => env("AREA_ANON") || "sb_publishable_C5bmB_nPWMFlxmCnDzIa8w_VVzGN02t";
async function area(fn: string, corpo: Record<string, unknown>) {
  const k = AREA_ANON();
  const r = await fetch(`${AREA_URL().replace(/\/+$/, "")}/rest/v1/rpc/${fn}`, {
    method: "POST", signal: AbortSignal.timeout(20000), body: JSON.stringify({ p_chave: env("ROTINA_CHAVE"), ...corpo }),
    headers: { apikey: k, ...(k.startsWith("eyJ") ? { Authorization: `Bearer ${k}` } : {}), "Content-Type": "application/json" },
  });
  if (!r.ok) throw new Error(`Área do cliente: erro ${r.status}.`);
  return await r.json();
}

/** Muda um registro sem passar por cima do portal: só grava se ninguém mexeu desde a leitura; se mexeu, lê de novo.
    `muda` altera os dados e devolve false quando não há o que gravar. */
async function mudar(id: string, muda: (d: any) => boolean): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const [l] = await tabela(`comercial?id=eq.${encodeURIComponent(id)}&excluido=is.false&select=id,user_id,dados,atualizado_em`) as Linha[];
    if (!l || !muda(l.dados)) return;
    const em = new Date(Math.max(Date.now(), Date.parse(l.atualizado_em) + 2)).toISOString();
    const r = await tabela(`comercial?id=eq.${encodeURIComponent(id)}&user_id=eq.${l.user_id}&atualizado_em=eq.${encodeURIComponent(l.atualizado_em)}&select=id`,
      { method: "PATCH", body: { dados: l.dados, atualizado_em: em }, prefer: "return=representation" });
    if (r.length) return;
  }
  throw new Error("O registro está sendo editado agora; fica para a próxima conferência.");
}

/** A mesma regra do portal (anotarPago, em clientes.js): diferença de juros ou desconto fica em valorPago. */
function pagarParcela(p: any, data: string, valor: number) {
  p.pago = true; p.dataPago = data;
  delete p.valorPago;
  if (!(valor > 0)) return;
  if (!(Number(p.valor) > 0)) p.valor = Number(dec2(valor));
  else if (Math.abs(valor - p.valor) >= 0.005) p.valorPago = Number(dec2(valor));
}

/** O retrato dos pagamentos que o cliente vê (finDe, em area-cliente.js, e publico, em cobranca.js). */
function financeiroDe(contrato: any, reg: (id: string) => any) {
  const ps = (contrato.parcelas || []).map((p: any) => {
    const x: any = { desc: p.desc || "", valor: Number(p.valor) || 0, venc: p.venc || "", pago: !!p.pago, dataPago: p.pago ? p.dataPago || "" : "" };
    const b = p.boletoId && reg(p.boletoId), n = p.nfseId && reg(p.nfseId), c: any = {};
    if (b && aberto(b.situacao) && b.linha && b.ambiente !== "sandbox") c.boleto = { linha: b.linha, pix: b.pix || "", venc: b.vencimento, valor: b.valor };
    if (n && n.situacao !== "cancelada" && n.ambiente === "producao") c.nota = { numero: n.numero, url: CONSULTA_NFSE + n.chave };
    if (c.boleto || c.nota) x.cobranca = c;
    return x;
  });
  return { valor: Number(contrato.valor) || ps.reduce((t: number, p: any) => t + p.valor, 0), parcelas: ps };
}
/** Trava "só depois do pagamento total" (aplicarPagamento, em rdo-relatorio.js). */
function aplicarPagamento(lista: any[], pago: boolean): boolean {
  let mudou = false;
  for (const n of lista || []) {
    if (n.bloqueio && n.bloqueio.pagamento && n.bloqueio.ativo !== !pago) { n.bloqueio.ativo = !pago; mudou = true; }
    if (n.filhos && aplicarPagamento(n.filhos, pago)) mudou = true;
  }
  return mudou;
}
/** Comparação sem depender da ordem das chaves (o banco reordena o JSON). */
const canon = (v: any): string => Array.isArray(v) ? `[${v.map(canon).join()}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join()}}` : JSON.stringify(v ?? null);

async function rotinaBaixa() {
  const res = { conferidos: 0, pagos: 0, area: 0, erros: [] as string[] };
  const boletos = await tabela("comercial?tipo=eq.boleto&excluido=is.false&select=id,user_id,dados,atualizado_em") as Linha[];
  if (!boletos.length) return res;
  const abertos = boletos.filter((l) => l.dados.codigo && aberto(l.dados.situacao)).sort((a, b) => String(a.dados.vencimento).localeCompare(String(b.dados.vencimento))).slice(0, 150);
  const falhou = (onde: string, e: unknown) => { res.erros.push(`${onde}: ${(e as Error).message}`.slice(0, 200)); };
  const conferir = async (l: Linha) => {
    const x = await boletoConsultar(l.dados.codigo);
    if (!x.ok) throw new Error(x.erros.join(" "));
    res.conferidos++;
    const pago = PAGO.includes(x.situacao), ref = l.dados.ref;
    // primeiro a parcela: se ela falhar, o boleto continua "em aberto" e a próxima conferência tenta de novo
    if (pago && ref && ref.sid && ref.pid) {
      await mudar(ref.sid, (d) => {
        const p = ((d.contrato || {}).parcelas || []).find((y: any) => y.id === ref.pid);
        if (!p || p.pago) return false;
        pagarParcela(p, x.dataSituacao || agoraBR().slice(0, 10), x.valorRecebido || l.dados.valor);
        return true;
      });
    }
    let novoPago = false;
    await mudar(l.id, (d) => {
      const antes = canon(d);
      novoPago = pago && aberto(d.situacao);
      Object.assign(d, { situacao: x.situacao || d.situacao, dataSituacao: x.dataSituacao || d.dataSituacao || "", linha: x.linha || d.linha || "", pix: x.pix || d.pix || "",
        nossoNumero: x.nossoNumero || d.nossoNumero || "", valorRecebido: x.valorRecebido || d.valorRecebido || 0, origem: x.origem || d.origem || "" });
      return canon(d) !== antes;
    });
    if (novoPago) res.pagos++;
  };
  for (let i = 0; i < abertos.length; i += 5) await Promise.all(abertos.slice(i, i + 5).map((l) => conferir(l).catch((e) => falhou(`Boleto ${l.dados.seuNumero || l.id}`, e))));

  // Área do cliente: compara com o que está lá, então uma falha se conserta sozinha na conferência seguinte
  const sids = [...new Set(boletos.map((l) => l.dados.ref && l.dados.ref.sid).filter(Boolean))] as string[];
  if (sids.length) {
    try {
      const linhas = await area("baixa_ler", { p_contratos: sids }) as any[];
      if (linhas.length) {
        const regs = await tabela("comercial?tipo=in.(servico,boleto,nfse)&excluido=is.false&select=id,dados") as Linha[];
        const mapa = new Map(regs.map((r) => [r.id, r.dados]));
        for (const s of linhas) {
          try {
            const c = (mapa.get(s.contrato_id) || {}).contrato;
            if (!c) continue; // contrato saiu da carteira: o cliente continua vendo o último retrato
            const f = financeiroDe(c, (id) => mapa.get(id));
            const est = Array.isArray(s.estrutura) ? s.estrutura : null;
            const trava = !!est && aplicarPagamento(est, f.parcelas.length > 0 && f.parcelas.every((p: any) => p.pago));
            if (!trava && canon(f) === canon(s.financeiro)) continue;
            if (await area("baixa_gravar", { p_id: s.id, p_em: s.atualizado_em, p_financeiro: f, p_estrutura: trava ? est : null })) res.area++;
          } catch (e) { falhou("Área do cliente", e); }
        }
      }
    } catch (e) { falhou("Área do cliente", e); }
  }
  // o portal mostra quando foi a última conferência, para uma parada não passar despercebida
  const agora = new Date().toISOString();
  await tabela("comercial?on_conflict=id", { method: "POST", prefer: "resolution=merge-duplicates,return=minimal",
    body: { id: "baixa-auto", user_id: boletos[0].user_id, tipo: "baixa-auto", grupo: null, excluido: false, atualizado_em: agora, dados: { em: agora, ...res, erros: res.erros.slice(0, 5) } } });
  return res;
}

/* ------------------------------------------------------------------ ações */

type Corpo = Record<string, unknown>;
const ACOES: Record<string, (c: Corpo) => Promise<unknown>> = {
  async ping(c) {
    const out: Record<string, unknown> = { versao: VERSAO, falta: [] as string[] };
    const falta = out.falta as string[];
    try { const k = certificado(); out.certificado = { titular: k.titular, cnpj: k.cnpj, validade: k.validade }; }
    catch (e) { out.certificadoErro = (e as Error).message; falta.push(...(((e as Falha).extra || {}).falta as string[] || [])); }
    if (c.inter !== false) {
      try { await interToken(); out.inter = { ok: true, ambiente: env("INTER_AMBIENTE") || "producao" }; }
      catch (e) { out.interErro = (e as Error).message; falta.push(...(((e as Falha).extra || {}).falta as string[] || [])); }
    }
    if (!env("PONTE_URL")) { falta.push("PONTE_URL"); out.sefinErro = "Falta a ponte da nota fiscal: publique o projeto na Netlify e ponha o endereço no segredo PONTE_URL."; }
    else if (out.certificado && c.sefin !== false) {
      try { out.sefin = await sefinTeste(String(c.ambiente || "homologacao")); }
      catch (e) { out.sefinErro = (e as Error).message; }
    }
    return out;
  },
  "nfse.emitir": (c) => nfseEmitir(c.dps as Dps),
  "nfse.consultar": (c) => nfseConsultar(String(c.ambiente), String(c.chave)),
  "nfse.porDps": (c) => nfsePorDps(String(c.ambiente), String(c.idDps)),
  "nfse.cancelar": (c) => nfseCancelar(String(c.ambiente), String(c.chave), String(c.cnpj), String(c.motivo || ""), String(c.codigo || "1")),
  "nfse.previa": async (c) => ({ ok: true, xml: montarDps(c.dps as Dps), id: idDps(c.dps as Dps) }),
  "boleto.emitir": (c) => boletoEmitir(c.boleto as Parameters<typeof corpoBoleto>[0]),
  "boleto.consultar": (c) => boletoConsultar(String(c.codigo)),
  async "boleto.situacoes"(c) {
    const cods = (Array.isArray(c.codigos) ? c.codigos : []).map(String).slice(0, 40);
    const out = [];
    for (const k of cods) out.push(await boletoConsultar(k).catch((e) => ({ ok: false, codigo: k, erros: [(e as Error).message] })));
    return { ok: true, lista: out };
  },
  async "boleto.pdf"(c) {
    const r = await inter("GET", `/cobrancas/${String(c.codigo)}/pdf`);
    if (r.status === 200 && r.json && r.json.pdf) return { ok: true, pdf: String(r.json.pdf) };
    return { ok: false, status: r.status, erros: errosInter(r.json, r.status) };
  },
  async "boleto.cancelar"(c) {
    // sucesso é 202 sem corpo; com Accept application/json o banco recusa o pedido (só declara application/problem+json)
    const r = await inter("POST", `/cobrancas/${String(c.codigo)}/cancelar`, { motivoCancelamento: texto(c.motivo || "Cancelado pelo emissor", 50) }, 0, "*/*");
    if (r.status >= 200 && r.status < 300) return { ok: true };
    return { ok: false, status: r.status, erros: errosInter(r.json, r.status) };
  },
  async "boleto.pagarSandbox"(c) {
    if (env("INTER_AMBIENTE").toLowerCase() !== "sandbox") throw new Falha("Só no sandbox do Inter.");
    const r = await inter("POST", `/cobrancas/${String(c.codigo)}/pagar`, { pagarCom: c.pix ? "PIX" : "BOLETO" });
    return r.status >= 200 && r.status < 300 ? { ok: true } : { ok: false, status: r.status, erros: errosInter(r.json, r.status) };
  },
};

export async function tratar(req: Request): Promise<Response> {
  const h = cors(req);
  if (req.method === "OPTIONS") return new Response("ok", { headers: h });
  const resp = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { ...h, "Content-Type": "application/json; charset=utf-8" } });
  try {
    if (req.method !== "POST") throw new Falha("Use POST.", 405);
    const rotina = req.headers.get("x-rotina");
    if (rotina) { // o agendador do banco: só faz a conferência, nenhuma outra ação
      if (env("ROTINA_CHAVE").length < 32 || !(await iguais(rotina, env("ROTINA_CHAVE")))) throw new Falha("Chave da rotina recusada.", 401);
      return resp({ ok: true, ...(await rotinaBaixa()) });
    }
    await dono(req);
    const c = (await req.json().catch(() => ({}))) as Corpo;
    const fn = ACOES[String(c.acao || "")];
    if (!fn) throw new Falha("Ação desconhecida.", 400);
    return resp(await fn(c));
  } catch (e) {
    const f = e instanceof Falha ? e : new Falha((e as Error).message || "Erro inesperado.", 500);
    return resp({ ok: false, erro: f.message, ...f.extra }, f.status);
  }
}

if (import.meta.main) {
  const porta = Number(env("PORTA_LOCAL"));
  if (porta) Deno.serve({ port: porta }, tratar); else Deno.serve(tratar);
}
