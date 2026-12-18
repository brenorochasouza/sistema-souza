/* Ponte da NFS-e (Netlify Functions, Node).
   A Sefin Nacional (IIS) só pede o certificado do cliente renegociando a conexão TLS 1.2.
   O Supabase (Deno, rustls) não renegocia; o Node (OpenSSL) sim. Esta função só faz a conexão:
   recebe da função "cobranca" do Supabase o pedido já pronto (XML assinado) com o certificado,
   abre a conexão com a Sefin e devolve a resposta. Não guarda nada e não registra o conteúdo.

   Segredo na Netlify: PONTE_CHAVE (a mesma do segredo PONTE_CHAVE do Supabase, com 32 letras ou mais).
   Só para teste local: PONTE_HOSTS_EXTRA (ex.: "127.0.0.1:9443") libera outro servidor além da Sefin. */
import https from 'node:https';
import crypto from 'node:crypto';

export const config = { path: '/sefin' };

const HOSTS = ['sefin.nfse.gov.br', 'sefin.producaorestrita.nfse.gov.br', 'adn.nfse.gov.br', 'adn.producaorestrita.nfse.gov.br'];
const LIMITE = 2 * 1024 * 1024;

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

function iguais(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

function permitido(u) {
  if (u.protocol !== 'https:') return false;
  const extra = String(process.env.PONTE_HOSTS_EXTRA || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (extra.includes(u.host)) return true;
  return !u.port && HOSTS.includes(u.hostname);
}

function pedir(u, { method, headers, body, cert, key, tempo }) {
  const corpo = body ? Buffer.from(String(body), 'utf8') : null;
  return new Promise((ok, erro) => {
    const req = https.request({
      hostname: u.hostname, port: u.port || 443, path: u.pathname + u.search, method,
      headers: { ...headers, ...(corpo ? { 'Content-Length': String(corpo.length) } : {}) },
      cert, key, agent: false, timeout: tempo,
      // TLS 1.2: a Sefin pede o certificado por renegociação, que não existe no TLS 1.3
      maxVersion: 'TLSv1.2',
    }, (res) => {
      const partes = [];
      res.on('data', (c) => partes.push(c));
      res.on('end', () => ok({ status: res.statusCode || 0, texto: Buffer.concat(partes).toString('utf8') }));
      res.on('error', erro);
    });
    req.on('timeout', () => req.destroy(new Error('Tempo esgotado esperando a Sefin.')));
    req.on('error', erro);
    if (corpo) req.write(corpo);
    req.end();
  });
}

export default async (req) => {
  if (req.method !== 'POST') return json(405, { erro: 'Use POST.' });
  const chave = String(process.env.PONTE_CHAVE || '');
  if (chave.length < 32) return json(500, { erro: 'Falta o segredo PONTE_CHAVE na Netlify (32 letras ou mais).' });
  if (!iguais(req.headers.get('authorization') || '', 'Bearer ' + chave)) return json(401, { erro: 'Chave da ponte errada.' });
  const bruto = await req.text();
  if (bruto.length > LIMITE) return json(413, { erro: 'Pedido grande demais.' });
  let p;
  try { p = JSON.parse(bruto); } catch { return json(400, { erro: 'Pedido inválido.' }); }
  let u;
  try { u = new URL(String(p.url || '')); } catch { return json(400, { erro: 'Endereço inválido.' }); }
  if (!permitido(u)) return json(403, { erro: 'A ponte só conversa com a Sefin Nacional.' });
  const method = String(p.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) return json(400, { erro: 'Método não aceito.' });
  const cert = String(p.cert || ''), key = String(p.key || '');
  if (!/-----BEGIN CERTIFICATE-----/.test(cert) || !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(key)) return json(400, { erro: 'Faltou o certificado.' });
  const headers = {};
  for (const [k, v] of Object.entries(p.headers || {})) if (/^(content-type|accept)$/i.test(k)) headers[k] = String(v);
  const tempo = Math.min(Math.max(Number(p.tempo) || 9000, 1000), 9000);
  try {
    const r = await pedir(u, { method, headers, body: method === 'POST' ? p.body : null, cert, key, tempo });
    return json(200, r);
  } catch (e) {
    return json(502, { erro: String((e && e.message) || e) });
  }
};
