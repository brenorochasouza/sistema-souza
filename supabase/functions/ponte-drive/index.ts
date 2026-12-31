// Manda as fotos originais da equipe para o Google Drive sem entregar a senha da ponte aos aparelhos.
// Projeto RDO. Publicar com verify_jwt desligado: o login é conferido no banco por ponte_autoriza.
// Pedido: POST, login no Authorization, cabeçalho x-dados (JSON em encodeURIComponent)
//   foto:   { acao:'foto', diario, foto, nome, tipo }   corpo = foto em base64
//   apagar: { acao:'apagar', id }                       sem corpo
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-dados",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const LIMITE = 48 * 1024 * 1024; // o Apps Script recusa acima de 50 MB
const resp = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const limpo = (s: unknown) => String(s ?? "").replace(/[\\/:*?"<>|]/g, "-").replace(/\s+/g, " ").trim().slice(0, 180);

async function rest(caminho: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const k = env("SUPABASE_SERVICE_ROLE_KEY");
  const r = await fetch(env("SUPABASE_URL") + "/rest/v1/" + caminho, {
    ...init,
    headers: { apikey: k, Authorization: "Bearer " + k, "Content-Type": "application/json", ...(init.headers ?? {}) },
  });
  const t = await r.text();
  if (!r.ok) throw new Error("Banco: " + r.status);
  return t ? JSON.parse(t) : null;
}

export async function tratar(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return resp({ ok: false, erro: "Use POST." }, 405);
  try {
    const login = req.headers.get("authorization") ?? "";
    if (!/^Bearer .+/.test(login)) return resp({ ok: false, erro: "Entre de novo no sistema." }, 401);
    const p = JSON.parse(decodeURIComponent(req.headers.get("x-dados") ?? "%7B%7D"));
    const acao = String(p.acao ?? "");

    // quem decide é o banco, com o login de quem pediu
    const a = await fetch(env("SUPABASE_URL") + "/rest/v1/rpc/ponte_autoriza", {
      method: "POST",
      headers: { apikey: req.headers.get("apikey") || env("SUPABASE_ANON_KEY"), Authorization: login, "Content-Type": "application/json" },
      body: JSON.stringify({ p_acao: acao, p_diario: String(p.diario ?? ""), p_foto: String((acao === "apagar" ? p.id : p.foto) ?? "") }),
    });
    const quem = await a.json().catch(() => null);
    if (!a.ok) {
      const st = a.status === 401 ? 401 : 403;
      return resp({ ok: false, erro: st === 401 ? "Entre de novo no sistema." : quem?.message || "Sem permissão." }, st);
    }

    const envio: Record<string, unknown> = { acao };
    if (acao === "foto") {
      if (Number(req.headers.get("content-length") ?? 0) > LIMITE) return resp({ ok: false, erro: "A foto é grande demais para o Drive." }, 413);
      const base64 = await req.text();
      if (base64.length > LIMITE) return resp({ ok: false, erro: "A foto é grande demais para o Drive." }, 413);
      if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return resp({ ok: false, erro: "A foto chegou incompleta." }, 400);
      const tipo = /^image\/[a-z0-9.+-]+$/i.test(String(p.tipo ?? "")) ? p.tipo : "image/jpeg";
      Object.assign(envio, { obra: limpo(quem.obra), dia: limpo(quem.dia), nome: limpo(p.nome) || "foto.jpg", tipo, base64 });
    } else envio.ids = [String(p.id)];

    const cfg = await rest("obras?id=eq.config&select=ponte:dados->ponte");
    const ponte = cfg?.[0]?.ponte ?? {};
    if (!ponte.url) return resp({ ok: false, erro: "A ponte do Google Drive ainda não foi configurada." }, 503);
    const d = await fetch(ponte.url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ ...envio, senha: ponte.senha }),
    });
    let j: Record<string, unknown>;
    try { j = JSON.parse(await d.text()); } catch { return resp({ ok: false, erro: "A ponte do Drive não respondeu como esperado." }, 502); }
    if (!j.ok) return resp({ ok: false, erro: String(j.erro || "A ponte do Drive recusou o envio.") }, 502);

    if (acao === "apagar") {
      await rest("ponte_envios?drive_id=eq." + encodeURIComponent(String(p.id)), { method: "DELETE" });
      return resp({ ok: true });
    }
    // a foto já está no Drive: uma falha neste registro não pode fazer o aparelho enviar de novo
    try {
      await rest("ponte_envios", {
        method: "POST",
        headers: { Prefer: "resolution=ignore-duplicates" },
        body: JSON.stringify({ drive_id: j.id, foto: String(p.foto), diario: String(p.diario), uid: quem.uid }),
      });
    } catch (e) { console.error("registro do envio", (e as Error).message); }
    return resp({ ok: true, id: j.id, url: j.url, pasta: j.pasta }); // sem a pasta geral da obra
  } catch (e) {
    console.error((e as Error).message);
    return resp({ ok: false, erro: "Não foi possível falar com o Drive. O sistema tenta de novo." }, 500);
  }
}
if (import.meta.main) Deno.serve(tratar);
