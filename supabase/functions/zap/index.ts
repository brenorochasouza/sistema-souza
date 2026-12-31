// Conversas do WhatsApp: recebe as mensagens da YCloud (parceira oficial da Meta), guarda e pede a leitura à IA.
// Não envia mensagem nenhuma. Projeto carteira-souza, publicar com verify_jwt desligado: a YCloud não tem login.
// Quem entra: a YCloud, pela assinatura; a rotina do banco, pelo x-rotina; e o dono, pelo login do portal.
// Segredos: YCLOUD_SEGREDO (do webhook), ANTHROPIC_API_KEY, DONO_EMAIL (já existe). Opcional: ZAP_MODELO.
// Tabelas e regras: supabase/sql/conversas_whatsapp.sql
import Anthropic from "npm:@anthropic-ai/sdk";
import { doEvento, igual, montar, PEDIDO, FORMATO, limpar } from "./regras.ts";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const CORS = {
  "Access-Control-Allow-Origin": "https://portal.souzaengenharia.com",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
class Recado extends Error { constructor(m: string, public status = 400) { super(m); } }
const resp = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function rpc(fn: string, corpo: Record<string, unknown> = {}) {
  const k = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(`${env("SUPABASE_URL")}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: k, Authorization: "Bearer " + k, "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
  const t = await r.text();
  if (!r.ok) { console.error("banco", fn, r.status, t.slice(0, 200)); throw new Error("Banco: " + r.status); }
  return t ? JSON.parse(t) : null;
}
async function hmac(segredo: string, m: string) {
  const e = new TextEncoder();
  const k = await crypto.subtle.importKey("raw", e.encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, e.encode(m)))).map((x) => x.toString(16).padStart(2, "0")).join("");
}

/* ---------- YCloud ---------- */
async function receber(req: Request, cab: string) {
  const cru = await req.text(), segredo = env("YCLOUD_SEGREDO");
  const p = Object.fromEntries(cab.split(",").map((x) => x.trim().split("=", 2)));
  if (!segredo || !p.t || !p.s || !igual(await hmac(segredo, `${p.t}.${cru}`), String(p.s).toLowerCase())) throw new Recado("Assinatura recusada.", 401);
  const m = doEvento(JSON.parse(cru));
  if (m) await rpc("zap_receber", { p: m }); // se o banco falhar, responde 500 e a YCloud tenta de novo
  return new Response(null, { status: 204 });
}

/* ---------- leitura por IA ---------- */
async function ler() {
  if (!env("ANTHROPIC_API_KEY")) return { lidas: 0 };
  const lista = await rpc("zap_a_ler", { p_max: 10 });
  const ia = new Anthropic({ apiKey: env("ANTHROPIC_API_KEY"), timeout: 60_000 });
  let lidas = 0;
  await Promise.all(lista.map(async (c: any) => {
    try {
      const r = await ia.messages.create({
        model: env("ZAP_MODELO") || "claude-haiku-5-5", max_tokens: 6000, system: PEDIDO,
        output_config: { effort: "low", format: FORMATO as any },
        messages: [{ role: "user", content: montar(c, new Date()) }],
      });
      if (r.stop_reason !== "end_turn") throw new Error("parou em " + r.stop_reason);
      const a = limpar(JSON.parse(r.content.filter((b) => b.type === "text").map((b: any) => b.text).join("")), c);
      await rpc("zap_lida", { p_fone: c.fone, p_ate: c.ultima_em, p_analise: a.analise, p_novas: a.novas, p_feitas: a.feitas });
      lidas++;
    } catch (e) { console.error("leitura", (e as Error).name, String((e as Error).message).slice(0, 160)); } // sem conteúdo da conversa no registro
  }));
  return { lidas, total: lista.length };
}

async function dono(req: Request) {
  const tok = req.headers.get("Authorization") || "", email = env("DONO_EMAIL").toLowerCase();
  const r = await fetch(`${env("SUPABASE_URL")}/auth/v1/user`, { headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: tok } });
  if (!r.ok) throw new Recado("A sessão expirou. Entre no sistema de novo.", 401);
  if (!email || String((await r.json()).email || "").toLowerCase() !== email) throw new Recado("Só o responsável vê as conversas.", 403);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  try {
    if (req.method !== "POST") throw new Recado("Use POST.", 405);
    const cab = req.headers.get("YCloud-Signature");
    if (cab) return await receber(req, cab);
    const rotina = req.headers.get("x-rotina");
    if (rotina) {
      if (!igual(rotina, await rpc("zap_segredo"))) throw new Recado("Chave da rotina recusada.", 401);
      return resp(await ler());
    }
    await dono(req);
    const p = await req.json();
    if (p.acao === "lista") return resp({ ...(await rpc("zap_lista")), ligado: !!env("YCLOUD_SEGREDO"), leitura: !!env("ANTHROPIC_API_KEY") });
    if (p.acao === "conversa") return resp({ mensagens: await rpc("zap_conversa", { p_fone: String(p.fone) }) });
    if (["feita", "reabrir", "dispensar", "ignorar", "voltar"].includes(p.acao)) { await rpc("zap_marcar", { p_acao: p.acao, p_id: String(p.id) }); return resp({ ok: true }); }
    if (p.acao === "liberar") { await rpc("zap_liberar", { p_pessoais: (Array.isArray(p.pessoais) ? p.pessoais : []).map(String) }); return resp({ ok: true }); }
    throw new Recado("Ação desconhecida.");
  } catch (e) {
    if (e instanceof Recado) return resp({ erro: e.message }, e.status);
    console.error("zap", String((e as Error).message).slice(0, 200));
    return resp({ erro: "Não foi possível concluir. Tente de novo." }, 500);
  }
});
