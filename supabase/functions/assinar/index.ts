// Assinatura de contratos dentro do portal. Projeto RDO, bucket privado "assinaturas".
// Publicar com verify_jwt desligado: quem assina não tem login. O master é conferido no banco (rdo_eh_dono)
// e cada pessoa entra pelo link dela, que só esta função sabe gerar. Tabelas e regras: supabase/sql/assinatura_contratos.sql
import { PDFDocument, rgb, StandardFonts } from "npm:pdf-lib@1.17.1";
import qrcode from "npm:qrcode-generator@1.4.4";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const PORTAL = "https://portal.souzaengenharia.com/";
const BALDE = "assinaturas";
const LIMITE = 15 * 1024 * 1024;
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
// deno-lint-ignore no-explicit-any
type Obj = Record<string, any>;
class Recado extends Error { constructor(m: string, public status = 400, public motivo = "") { super(m); } }
const resp = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const txt = (v: unknown, n = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const digitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");
const sha256 = async (b: Uint8Array) => hex(await crypto.subtle.digest("SHA-256", b as BufferSource));
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[a-z]{2,}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/* ---------- banco e arquivos (chave de serviço) ---------- */
const chave = () => { const k = env("SUPABASE_SERVICE_ROLE_KEY"); return { apikey: k, Authorization: "Bearer " + k }; };
async function rpc(fn: string, corpo: Obj = {}) {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, { method: "POST", headers: { ...chave(), "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const t = await r.text();
  if (!r.ok) {
    if (/assin_envio_unico/.test(t)) throw new Recado("Este contrato já tem um pedido de assinatura aberto. Cancele o anterior para enviar de novo.", 409);
    console.error("banco", fn, r.status, t.slice(0, 300)); throw new Error("Banco: " + r.status);
  }
  return t ? JSON.parse(t) : null;
}
const obj = (c: string) => `${env("SUPABASE_URL")}/storage/v1/object/${c}`;
async function guardar(caminho: string, b: Uint8Array) {
  const r = await fetch(obj(`${BALDE}/${caminho}`), { method: "POST", headers: { ...chave(), "Content-Type": "application/pdf", "x-upsert": "false" }, body: b as BodyInit });
  if (r.ok) return true;
  const t = await r.text();
  if (r.status === 409 || /Duplicate|already exists/i.test(t)) return false;
  throw new Error("Arquivo: " + r.status + " " + t.slice(0, 200));
}
async function ler(caminho: string) {
  const r = await fetch(obj(`authenticated/${BALDE}/${caminho}`), { headers: chave() });
  if (!r.ok) throw new Error("Ler arquivo: " + r.status);
  return new Uint8Array(await r.arrayBuffer());
}
async function enderecoTemporario(caminho: string) {
  const r = await fetch(obj(`sign/${BALDE}/${caminho}`), { method: "POST", headers: { ...chave(), "Content-Type": "application/json" }, body: JSON.stringify({ expiresIn: 600 }) });
  if (!r.ok) throw new Error("Endereço do arquivo: " + r.status);
  return `${env("SUPABASE_URL")}/storage/v1${(await r.json()).signedURL}`;
}
async function apagarArquivos(caminhos: string[]) {
  const r = await fetch(obj(BALDE), { method: "DELETE", headers: { ...chave(), "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: caminhos }) });
  if (!r.ok) throw new Error("Apagar arquivo: " + r.status);
}

/* ---------- links e códigos ---------- */
async function hmac(segredo: string, m: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(m)));
}
const igual = (a: string, b: string) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const selo = async (seg: string, id: string) => (await hmac(seg, "link:" + id)).slice(0, 40);
const linkDe = async (seg: string, id: string) => `${PORTAL}assinar/#${id}.${await selo(seg, id)}`;
async function pessoaDoLink(t: unknown, seg: string) {
  const [id, s] = String(t ?? "").split(".");
  if (!UUID.test(id ?? "") || !s || !igual(s, await selo(seg, id))) throw new Recado("Este link não é válido. Peça um novo à Souza Engenharia.", 404, "link");
  const e = await rpc("assin_da_pessoa", { p_pessoa: id });
  const p = e?.pessoas?.find((x: Obj) => x.id === id);
  if (!p || p.papel === "contratada") throw new Recado("Este pedido de assinatura não existe mais.", 404, "link");
  return { e, p };
}
const ALFA = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
function sorteio(n: number, alfa: string) {
  let s = ""; const teto = 256 - (256 % alfa.length);
  while (s.length < n) for (const b of crypto.getRandomValues(new Uint8Array(n * 2))) if (b < teto && s.length < n) s += alfa[b % alfa.length];
  return s;
}
const codigoFmt = (c: string) => `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8)}`;
const mascara = (e: string) => { const [a, d] = e.split("@"); return `${a.slice(0, 2)}${"•".repeat(Math.max(3, a.length - 3))}${a.length > 3 ? a.slice(-1) : ""}@${d}`; };

/* ---------- e-mail (Apps Script de Breno) ---------- */
const html = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
async function correio(cfg: Obj, para: string, assunto: string, linhas: string[], destaque = "") {
  if (!cfg.correio_url) throw new Recado("O envio de e-mail ainda não foi configurado.", 503, "correio");
  const corpo = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#2A2418;max-width:520px">${linhas.map((l) => `<p>${/^https:\/\//.test(l) ? `<a href="${html(l)}">${html(l)}</a>` : html(l)}</p>`).join("")}${destaque ? `<p style="font-size:30px;font-weight:bold;letter-spacing:6px;color:#C43E50">${html(destaque)}</p>` : ""}<p style="color:#6B645A;font-size:13px">Souza Engenharia</p></div>`;
  const r = await fetch(cfg.correio_url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ senha: cfg.correio_senha, para, assunto, texto: [...linhas, destaque].filter(Boolean).join("\n\n"), html: corpo }) });
  let j: Obj = {}; try { j = JSON.parse(await r.text()); } catch { /* página de erro do Google */ }
  if (!j.ok) { console.error("correio", r.status, j.erro ?? "sem resposta"); throw new Recado("Não conseguimos enviar o e-mail agora. Tente de novo em alguns minutos.", 502, "correio"); }
}
const semFalhar = async (f: Promise<unknown>) => { try { await f; } catch (e) { console.error((e as Error).message); } };

/* ---------- PDF final ---------- */
/** Onde a pessoa rubrica: as páginas e a caixa das iniciais (nulo quando ela não rubrica). */
function faixaRub(r: Obj | undefined) {
  if (!r || !Array.isArray(r.pags)) return null;
  const pags = [...new Set(r.pags.map(Number))].filter((n) => Number.isInteger(n) && n >= 0).slice(0, 300), [x, y, w, h] = [r.x, r.y, r.w, r.h].map(Number);
  return pags.length && [x, y, w, h].every(Number.isFinite) && w > 5 && h > 5 ? { pags, x, y, w, h } : null;
}
/** Iniciais do nome, sem "de", "da", "dos"... Igual a js/contrato-posicionar.js. */
const iniciais = (n: string) => n.trim().split(/\s+/).filter((p) => p && !/^(d[aeo]s?|e)$/i.test(p)).map((p) => p[0].toUpperCase()).slice(0, 5).join("");
const ESPECIAIS = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
const cabe = (c: string) => (c >= " " && c <= "~") || (c >= "\u00a0" && c <= "\u00ff") || ESPECIAIS.includes(c);
const imp = (s: unknown) => Array.from(String(s ?? "").normalize("NFC")).map((c) => (cabe(c) ? c : Array.from(c.normalize("NFKD")).filter(cabe).join(""))).join("");
const cpfFmt = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const quando = (iso: string) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date(iso)).replace(",", " às");
const PAPEL: Record<string, string> = { contratada: "Contratada", contratante: "Contratante", testemunha: "Testemunha" };

async function montarFinal(original: Uint8Array, e: Obj): Promise<Uint8Array> {
  const doc = await PDFDocument.load(original, { updateMetadata: false });
  const f = await doc.embedFont(StandardFonts.Helvetica), fb = await doc.embedFont(StandardFonts.HelveticaBold), fm = await doc.embedFont(StandardFonts.Courier), fr = await doc.embedFont(StandardFonts.TimesRomanBoldItalic);
  const tinta = rgb(0.16, 0.14, 0.09), cinza = rgb(0.42, 0.39, 0.35), marca = rgb(0.77, 0.24, 0.31), linha = rgb(0.86, 0.84, 0.8);
  const curto = (s: string, fonte: typeof f, tam: number, larg: number) => { let t = imp(s); if (fonte.widthOfTextAtSize(t, tam) <= larg) return t; while (t.length > 1 && fonte.widthOfTextAtSize(t + "…", tam) > larg) t = t.slice(0, -1); return t + "…"; };
  const quebrar = (s: string, fonte: typeof f, tam: number, larg: number) => {
    const out: string[] = []; let cur = "";
    for (const p of imp(s).split(" ")) { const t = cur ? cur + " " + p : p; if (fonte.widthOfTextAtSize(t, tam) <= larg) cur = t; else { if (cur) out.push(cur); cur = curto(p, fonte, tam, larg); } }
    if (cur) out.push(cur); return out;
  };
  // no lugar de cada um, acima da linha de assinatura
  for (const p of e.pessoas) {
    const l = p.lugar ?? {}, pg = Number.isInteger(l.pag) ? doc.getPages()[l.pag] : null;
    if (!pg) continue;
    const nome = !p.cargo ? p.nome : `${p.nome}, ${p.cargo}`;
    const linhas: [string, typeof f, number][] = [["Assinado eletronicamente por", f, 6.5], [nome, fb, 8.5], [`CPF ${cpfFmt(p.cpf)} · ${quando(p.assinado_em)}`, f, 7]];
    const k = l.k || 1; let y = l.y + 25 * k;
    for (const [t, fonte, tam] of linhas) { pg.drawText(curto(t, fonte, tam * k, l.w), { x: l.x, y, size: tam * k, font: fonte, color: t === nome ? tinta : cinza }); y -= 10 * k; }
    const r = l.rub, ini = r ? imp(iniciais(p.nome)) : "";
    if (ini) for (const n of r.pags) {
      const tam = Math.min(r.h * 0.6, 16, (r.w * 0.92 * 10) / fr.widthOfTextAtSize(ini, 10)), lt = fr.widthOfTextAtSize(ini, tam);
      doc.getPages()[n]?.drawText(ini, { x: r.x + (r.w - lt) / 2, y: r.y + (r.h - tam * 0.68) / 2, size: tam, font: fr, color: tinta });
    }
  }
  // folha com o registro das assinaturas
  const L = 56, W = 595.28, H = 841.89, larg = W - 2 * L;
  let pg = doc.addPage([W, H]), y = H - 60;
  const escrever = (s: string, fonte: typeof f, tam: number, cor = tinta, x = L, w = larg) => { for (const t of quebrar(s, fonte, tam, w)) { pg.drawText(t, { x, y, size: tam, font: fonte, color: cor }); y -= tam * 1.4; } };
  escrever("Registro das assinaturas", fb, 18, marca); y -= 4;
  escrever(e.titulo, fb, 11); escrever(`${e.paginas} ${e.paginas === 1 ? "página" : "páginas"}, mais este registro. Horários de Salvador (UTC-3).`, f, 9.5, cinza); y -= 8;
  for (const p of e.pessoas) {
    if (y < 220) { pg = doc.addPage([W, H]); y = H - 60; }
    pg.drawLine({ start: { x: L, y: y + 6 }, end: { x: W - L, y: y + 6 }, thickness: 0.6, color: linha }); y -= 10;
    escrever(`${PAPEL[p.papel]}: ${p.nome}${p.cargo ? `, ${p.cargo}` : ""}`, fb, 10.5);
    escrever(`CPF ${cpfFmt(p.cpf)} · assinou em ${quando(p.assinado_em)}`, f, 9.5);
    escrever(p.meio === "login" ? "Confirmação: login do responsável no sistema da Souza Engenharia" : `Confirmação: código de uso único enviado para ${mascara(p.email)}`, f, 9, cinza);
    escrever(`Endereço de internet (IP): ${p.ip || "não informado"}`, f, 9, cinza); y -= 6;
  }
  if (y < 200) { pg = doc.addPage([W, H]); y = H - 60; }
  pg.drawLine({ start: { x: L, y: y + 6 }, end: { x: W - L, y: y + 6 }, thickness: 0.6, color: linha }); y -= 10;
  const topo = y, wq = larg - 120;
  escrever("Cada pessoa declarou que leu o contrato e aceitou assinar por meio eletrônico (MP 2.200-2/2001, art. 10, § 2º).", f, 9, cinza, L, wq); y -= 4;
  escrever("Impressão digital do contrato antes das assinaturas (SHA-256)", f, 8.5, cinza, L, wq);
  for (const parte of [e.hash_original.slice(0, 32), e.hash_original.slice(32)]) { pg.drawText(parte, { x: L, y, size: 9, font: fm, color: tinta }); y -= 12; }
  y -= 4;
  if (e.teste) escrever("TESTE: este documento não vale como contrato.", fb, 11, marca, L, wq);
  else {
    escrever(`Código de verificação: ${codigoFmt(e.codigo)}`, fb, 11, tinta, L, wq);
    escrever(`Confira em ${PORTAL.replace("https://", "")}verificar`, f, 9, cinza, L, wq);
    const q = qrcode(0, "M"); q.addData(`${PORTAL}verificar/?c=${e.codigo}`); q.make();
    const n = q.getModuleCount(), s = 96 / n, x0 = W - L - 96, y0 = topo - 88;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) pg.drawRectangle({ x: x0 + c * s, y: y0 + 96 - (r + 1) * s, width: s + 0.15, height: s + 0.15, color: tinta });
  }
  doc.setProducer("Souza Engenharia"); doc.setModificationDate(new Date(e.assinado_em));
  return await doc.save();
}

async function mandarDrive(e: Obj, b: Uint8Array) {
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/obras?id=eq.config&select=ponte:dados->ponte`, { headers: chave() });
  const ponte = (await r.json())?.[0]?.ponte ?? {};
  if (!ponte.url) return null;
  let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  const nome = `${e.titulo} - assinado - ${codigoFmt(e.codigo)}.pdf`.replace(/[\\/:*?"<>|]/g, "-");
  const d = await fetch(ponte.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ acao: "foto", obra: "Contratos assinados", dia: e.assinado_em.slice(0, 7), nome, base64: btoa(s), tipo: "application/pdf", senha: ponte.senha }) });
  const j = JSON.parse(await d.text());
  if (!j.ok) throw new Error("Drive: " + j.erro);
  return { id: j.id, url: j.url };
}
/** Todos assinaram: monta o PDF, guarda e manda ao Drive. Pode repetir: o primeiro PDF guardado é o que vale. */
async function finalizar(e: Obj): Promise<Obj> {
  if (e.situacao !== "assinado" && !(e.situacao === "concluido" && !e.teste && !e.drive)) return e;
  const primeira = e.situacao === "assinado", caminho = `${e.arquivo}/assinado.pdf`;
  let b: Uint8Array;
  if (primeira) {
    const original = await ler(`${e.arquivo}/original.pdf`);
    if (await sha256(original) !== e.hash_original) throw new Error("O arquivo original não confere com o registro.");
    b = await montarFinal(original, e);
    if (!(await guardar(caminho, b))) b = await ler(caminho);
  } else b = await ler(caminho);
  let drive = null;
  if (!e.teste) { try { drive = await mandarDrive(e, b); } catch (x) { console.error((x as Error).message); } }
  await rpc("assin_concluir", { p_envio: e.id, p_hash: await sha256(b), p_drive: drive });
  return await rpc("assin_envio", { p_envio: e.id });
}

/* ---------- respostas ---------- */
/** O que o master vê: sem os dados que só servem de prova no banco. */
async function paraMaster(e: Obj, seg: string) {
  const pessoas = await Promise.all(e.pessoas.map(async (p: Obj) => ({
    id: p.id, ordem: p.ordem, papel: p.papel, nome: p.nome, cargo: p.cargo, email: p.email, fone: p.fone, visto_em: p.visto_em, assinado_em: p.assinado_em, cpf: p.cpf,
    link: p.papel === "contratada" ? "" : await linkDe(seg, p.id),
    vez: e.situacao === "aberto" && !p.assinado_em && !e.pessoas.some((a: Obj) => a.ordem < p.ordem && !a.assinado_em && a.papel !== p.papel),
  })));
  return { id: e.id, contrato: e.contrato, codigo: e.codigo, titulo: e.titulo, teste: e.teste, situacao: e.situacao, criado_em: e.criado_em, assinado_em: e.assinado_em, drive: e.drive, pessoas };
}
/** Cargo: sempre para testemunha; do contratante, só quando assina por empresa ou condomínio. */
const pedeCargo = (p: Obj) => p.papel === "testemunha" || !!p.lugar?.pj;
function paraPessoa(e: Obj, p: Obj) {
  const vez = e.situacao === "aberto" && !p.assinado_em && !e.pessoas.some((a: Obj) => a.ordem < p.ordem && !a.assinado_em && a.papel !== p.papel);
  return {
    titulo: e.titulo, teste: e.teste, situacao: e.situacao, paginas: e.paginas, papel: p.papel, nome: p.nome, cargo: p.cargo, pedeCargo: pedeCargo(p), rubrica: !!p.lugar?.rub, email: mascara(p.email), assinado_em: p.assinado_em, vez,
    pessoas: e.pessoas.map((x: Obj) => ({ papel: x.papel, nome: x.nome, assinou: !!x.assinado_em })),
  };
}
const RECUSA: Record<string, string> = {
  nao_achei: "Este pedido de assinatura não existe mais.", ja_assinou: "Você já assinou este contrato.", fora_da_vez: "Ainda não é a sua vez de assinar, ou este pedido foi encerrado.",
  codigo_vencido: "O código venceu. Peça outro.", codigo_bloqueado: "Foram muitas tentativas com o código errado. Peça outro.", codigo_errado: "O código não confere. Olhe o e-mail mais recente.",
  nascimento: "Confira a data de nascimento. Quem assina precisa ter 18 anos ou mais.", cpf: "Este CPF não é válido. Confira os números.", cpf_repetido: "Este CPF já assinou este contrato. Cada pessoa assina uma vez.", nome: "Escreva o nome completo, com sobrenome.",
  espere: "Acabamos de enviar um código. Espere um minuto para pedir outro.", muitos: "Você já pediu muitos códigos. Tente de novo daqui a uma hora.",
};
const conferir = (r: string) => { if (RECUSA[r]) throw new Recado(RECUSA[r], 400, r); };

/* ---------- pedidos ---------- */
async function tratar(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ ok: false, erro: "Use POST." }, 405);
  try {
    if (Number(req.headers.get("content-length") ?? 0) > LIMITE * 1.4) throw new Recado("O contrato é grande demais.", 413);
    const c: Obj = await req.json().catch(() => ({}));
    const ip = (req.headers.get("cf-connecting-ip") || (req.headers.get("x-forwarded-for") ?? "").split(",")[0]).trim().slice(0, 60), ap = txt(req.headers.get("user-agent"), 300);
    const cfg = await rpc("assin_ajustes"), seg = cfg.segredo as string;

    /* ----- quem recebeu o link ----- */
    if (c.t !== undefined) {
      const { e, p } = await pessoaDoLink(c.t, seg);
      if (e.situacao === "cancelado") throw new Recado("Este pedido de assinatura foi cancelado pela Souza Engenharia.", 410, "cancelado");
      if (c.acao === "abrir") { if (!p.visto_em) await rpc("assin_evento", { p_pessoa: p.id, p_tipo: "visto", p_ip: ip, p_ap: ap }); return resp({ ok: true, ...paraPessoa(e, p) }); }
      if (c.acao === "pdf") return resp({ ok: true, url: await enderecoTemporario(`${e.arquivo}/${e.situacao === "concluido" ? "assinado" : "original"}.pdf`), final: e.situacao === "concluido" });
      if (c.acao === "codigo") {
        if (!cfg.correio_url) throw new Recado("O envio de e-mail ainda não foi configurado.", 503, "correio");
        const cod = sorteio(6, "0123456789");
        conferir(await rpc("assin_codigo", { p_pessoa: p.id, p_hash: await hmac(seg, `codigo:${p.id}:${cod}`), p_ip: ip, p_ap: ap }));
        await correio(cfg, p.email, `${cod} é o seu código para assinar`, [p.nome ? `Olá, ${p.nome}.` : "Olá.", `Use o código abaixo para assinar "${e.titulo}". Ele vale por 10 minutos. Não passe este código a ninguém, nem à Souza Engenharia.`, "Se você não pediu, ignore este e-mail."], cod);
        return resp({ ok: true, email: mascara(p.email) });
      }
      if (c.acao === "assinar") {
        if (c.aceite !== true) throw new Recado("Marque que você leu e concorda em assinar.");
        if (pedeCargo(p) && !txt(c.cargo, 80)) throw new Recado("Escolha o seu cargo.");
        const nasc = /^\d{4}-\d{2}-\d{2}$/.test(String(c.nascimento)) && !isNaN(Date.parse(c.nascimento)) && new Date(c.nascimento + "T00:00:00Z").toISOString().startsWith(c.nascimento) ? c.nascimento : null;
        const r = await rpc("assin_assinar", { p_pessoa: p.id, p_hash: await hmac(seg, `codigo:${p.id}:${digitos(c.codigo)}`), p_meio: "codigo", p_nome: txt(c.nome, 120), p_cargo: txt(c.cargo, 80), p_cpf: digitos(c.cpf), p_nasc: nasc, p_ip: ip, p_ap: ap });
        conferir(r);
        let n = await rpc("assin_envio", { p_envio: e.id });
        // a assinatura já está gravada: falha no PDF ou no e-mail não volta atrás (o master refaz ao abrir o contrato)
        if (r === "todos") { try { n = await finalizar(n); } catch (x) { console.error("final", (x as Error).message); } }
        const eu = n.pessoas.find((x: Obj) => x.id === p.id);
        const pend = n.pessoas.filter((x: Obj) => !x.assinado_em);
        await semFalhar(correio(cfg, "eu", `${eu.nome} assinou: ${e.titulo}`, [`${eu.nome} (${PAPEL[eu.papel].toLowerCase()}) assinou "${e.titulo}".`, pend.length ? `Falta: ${pend.map((x: Obj) => `${x.nome || "quem ainda não informou o nome"} (${PAPEL[x.papel].toLowerCase()})`).join(", ")}. Abra o contrato no portal para mandar o link.` : "Todos assinaram. O PDF está no contrato, no portal."]));
        if (n.situacao === "concluido") for (const x of n.pessoas) if (x.papel !== "contratada") await semFalhar(linkDe(seg, x.id).then((l) => correio(cfg, x.email, `Contrato assinado: ${e.titulo}`, [`Olá, ${x.nome}.`, `Todos assinaram "${e.titulo}". Baixe a sua cópia por este link pessoal:`, l])));
        return resp({ ok: true, ...paraPessoa(n, eu) });
      }
      throw new Recado("Pedido desconhecido.");
    }

    /* ----- master ----- */
    const login = req.headers.get("authorization") ?? "";
    const d = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/rdo_eh_dono`, { method: "POST", headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: login, "Content-Type": "application/json" }, body: "{}" });
    if (!d.ok || (await d.json()) !== true) throw new Recado("Entre de novo no sistema.", 401);

    if (c.acao === "ajustes") {
      if (c.url !== undefined) {
        const u = String(c.url).trim();
        if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(u)) throw new Recado("O endereço precisa começar com https://script.google.com/macros/s/ e terminar em /exec.");
        const novo = { ...cfg, correio_url: u };
        await correio(novo, "eu", "Teste do envio de códigos", ["O envio de e-mail do portal está funcionando."]);
        await rpc("assin_ajustes", { p_url: u });
        return resp({ ok: true, pronto: true });
      }
      return resp({ ok: true, pronto: !!cfg.correio_url, senha: cfg.correio_senha });
    }
    if (c.acao === "lista") {
      const l: Obj[] = await rpc("assin_lista", { p_contrato: c.contrato ? String(c.contrato) : null });
      const out = [];
      for (let e of l) {
        try { e = await finalizar(e); } catch (x) { console.error("final", (x as Error).message); }
        out.push(await paraMaster(e, seg));
      }
      return resp({ ok: true, pronto: !!cfg.correio_url, envios: out });
    }
    if (c.acao === "criar") {
      const ps: Obj[] = Array.isArray(c.pessoas) ? c.pessoas : [];
      const papeis = ps.map((p) => p.papel).join(",");
      if (!/^contratada,contratante(,testemunha){0,20}$/.test(papeis)) throw new Recado("Confira quem assina: você, o contratante e as testemunhas.");
      const emails = new Set<string>();
      const pessoas = ps.map((p, i) => {
        const x = { papel: p.papel, nome: txt(p.nome, 120), cargo: txt(p.cargo, 80), email: txt(p.email, 160).toLowerCase(), fone: digitos(p.fone).slice(0, 15), lugar: { pag: Number(p.lugar?.pag), x: Number(p.lugar?.x), y: Number(p.lugar?.y), w: Number(p.lugar?.w), k: Math.min(2, Math.max(0.5, Number(p.lugar?.k) || 1)), pj: !!p.lugar?.pj, rub: i ? faixaRub(p.lugar?.rub) : null } };
        if (![x.lugar.pag, x.lugar.x, x.lugar.y, x.lugar.w].every(Number.isFinite)) throw new Recado("O contrato veio sem o lugar das assinaturas.");
        if (i) {
          if (!EMAIL.test(x.email)) throw new Recado(`Confira o e-mail de ${x.nome || `quem assina como ${PAPEL[x.papel].toLowerCase()}`}.`);
          if (emails.has(x.email)) throw new Recado("Cada pessoa precisa de um e-mail próprio: o código é o que prova quem assinou.");
          emails.add(x.email);
        }
        return x;
      });
      const bin = atob(String(c.pdf ?? "")), b = Uint8Array.from(bin, (z) => z.charCodeAt(0));
      if (b.length < 100 || b.length > LIMITE || !bin.startsWith("%PDF-")) throw new Recado("O PDF do contrato chegou incompleto.");
      const paginas = (await PDFDocument.load(b, { updateMetadata: false })).getPageCount();
      if (pessoas.some((p) => !Number.isInteger(p.lugar.pag) || p.lugar.pag < 0 || p.lugar.pag >= paginas || p.lugar.rub?.pags.some((n: number) => n >= paginas))) throw new Recado("O contrato veio sem o lugar das assinaturas.");
      const arquivo = crypto.randomUUID();
      await guardar(`${arquivo}/original.pdf`, b);
      let id = "";
      try {
        id = await rpc("assin_criar", { p: { contrato: txt(c.contrato, 80), codigo: sorteio(10, ALFA), titulo: txt(c.titulo, 160), teste: c.teste === true, arquivo, paginas, hash: await sha256(b), pessoas } });
        const e = await rpc("assin_envio", { p_envio: id }), eu = e.pessoas[0];
        conferir(await rpc("assin_assinar", { p_pessoa: eu.id, p_hash: null, p_meio: "login", p_nome: eu.nome, p_cargo: eu.cargo, p_cpf: digitos(c.cpf), p_nasc: null, p_ip: ip, p_ap: ap }));
      } catch (x) {
        // sem a assinatura do master o pedido não vale: nada fica pela metade
        if (id) { await semFalhar(rpc("assin_cancelar", { p_envio: id })); await semFalhar(rpc("assin_apagar", { p_envio: id })); }
        await semFalhar(apagarArquivos([`${arquivo}/original.pdf`]));
        throw x;
      }
      return resp({ ok: true, envio: await paraMaster(await rpc("assin_envio", { p_envio: id }), seg) });
    }
    if (c.acao === "cancelar" || c.acao === "apagar" || c.acao === "pdf") {
      if (!UUID.test(String(c.envio ?? ""))) throw new Recado("Pedido não encontrado.", 404);
      const e = await rpc("assin_envio", { p_envio: c.envio });
      if (!e) throw new Recado("Pedido não encontrado.", 404);
      if (c.acao === "pdf") return resp({ ok: true, url: await enderecoTemporario(`${e.arquivo}/${e.situacao === "concluido" ? "assinado" : "original"}.pdf`) });
      if (c.acao === "cancelar") { if (!(await rpc("assin_cancelar", { p_envio: e.id }))) throw new Recado("Todos já assinaram: este contrato não pode mais ser cancelado por aqui.", 409); return resp({ ok: true }); }
      if (!e.teste && e.situacao !== "cancelado") throw new Recado("Só dá para apagar testes e pedidos cancelados.", 409);
      await apagarArquivos([`${e.arquivo}/original.pdf`, `${e.arquivo}/assinado.pdf`]);
      await rpc("assin_apagar", { p_envio: e.id });
      return resp({ ok: true });
    }
    throw new Recado("Pedido desconhecido.");
  } catch (e) {
    if (e instanceof Recado) return resp({ ok: false, erro: e.message, motivo: e.motivo }, e.status);
    console.error((e as Error).message);
    return resp({ ok: false, erro: "Algo falhou do nosso lado. Tente de novo em instantes." }, 500);
  }
}
Deno.serve(tratar);
