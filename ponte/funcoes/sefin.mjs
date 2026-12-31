/* Ponte da NFS-e (Netlify Functions, Node).
   A Sefin Nacional (IIS) só pede o certificado do cliente renegociando a conexão TLS 1.2.
   O Supabase (Deno, rustls) não renegocia; o Node (OpenSSL) sim. Esta função só faz a conexão:
   recebe da função "cobranca" do Supabase o pedido já pronto (XML assinado) com o certificado,
   abre a conexão com a Sefin e devolve a resposta. Não guarda nada e não registra o conteúdo.

   Não precisa de nenhum segredo na Netlify: só aceita pedido feito com o certificado da Souza Engenharia
   (o CNPJ está dentro dele) e só conversa com a Sefin. A chave extra só é cobrada
   com PONTE_CHAVE e PONTE_CHAVE_OBRIGATORIA=1 na Netlify: antes, ponha o mesmo valor de PONTE_CHAVE no Supabase.
   Só para teste local: PONTE_CNPJ e PONTE_HOSTS_EXTRA (ex.: "127.0.0.1:9443"). */
import https from 'node:https';
import crypto from 'node:crypto';

export const config = { path: '/sefin' };

const HOSTS = ['sefin.nfse.gov.br', 'sefin.producaorestrita.nfse.gov.br', 'adn.nfse.gov.br', 'adn.producaorestrita.nfse.gov.br'];
const LIMITE = 2 * 1024 * 1024;
const CNPJ = String(process.env.PONTE_CNPJ || '49885935000191');
const VERSAO = 3;

const json = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

const exigeChave = () => process.env.PONTE_CHAVE_OBRIGATORIA === '1' && !!process.env.PONTE_CHAVE;

function iguais(a, b) {
  const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
}

/** A chave privada é deste certificado? Sem isso, o certificado (que é público) bastaria para usar a ponte. */
function parCerto(cert, key) {
  try { return new crypto.X509Certificate(cert).checkPrivateKey(crypto.createPrivateKey(key)); } catch { return false; }
}

/** O certificado é da empresa? O CNPJ vem dentro dele (no nome do titular e no campo próprio da ICP-Brasil). */
function daEmpresa(pem) {
  try { return new crypto.X509Certificate(pem).raw.includes(Buffer.from(CNPJ, 'latin1')); } catch { return false; }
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

/** Erros de conexão em português, para aparecerem assim no sistema. */
function explicar(e) {
  const c = String((e && e.code) || ''), m = String((e && e.message) || e);
  if (/UNABLE_TO|SELF_SIGNED|ISSUER_CERT|CERT_HAS_EXPIRED/.test(c)) return `A ponte não reconheceu o certificado do site da Sefin (${c}).`;
  if (/ALERT|BAD_CERTIFICATE|CERTIFICATE_UNKNOWN/.test(c)) return `A Sefin recusou o certificado e-CNPJ (${c}).`;
  if (/ENOTFOUND|EAI_AGAIN/.test(c)) return `A ponte não encontrou o endereço da Sefin (${c}).`;
  if (/ECONNRESET|ECONNREFUSED|ETIMEDOUT/.test(c)) return `A Sefin fechou a conexão (${c}).`;
  return m;
}

export default async (req) => {
  // abrir o endereço no navegador mostra que a ponte está publicada
  if (req.method === 'GET') return json(200, { ok: true, ponte: 'NFS-e Souza Engenharia', versao: VERSAO, node: process.version, regiao: process.env.AWS_REGION || '', chaveObrigatoria: exigeChave() });
  if (req.method !== 'POST') return json(405, { erro: 'Use POST.' });
  const bruto = await req.text();
  if (bruto.length > LIMITE) return json(413, { erro: 'Pedido grande demais.' });
  let p;
  try { p = JSON.parse(bruto); } catch { return json(400, { erro: 'Pedido inválido.' }); }
  const cert = String(p.cert || ''), key = String(p.key || ''), chave = String(process.env.PONTE_CHAVE || '');
  if (exigeChave() && !iguais(req.headers.get('authorization') || '', 'Bearer ' + chave)) return json(401, { erro: 'A chave PONTE_CHAVE do Supabase não é a mesma da Netlify.' });
  if (!/-----BEGIN CERTIFICATE-----/.test(cert) || !/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(key)) return json(400, { erro: 'Faltou o certificado.' });
  if (!daEmpresa(cert) || !parCerto(cert, key)) return json(401, { erro: 'A ponte só aceita o certificado da Souza Engenharia.' });
  let u;
  try { u = new URL(String(p.url || '')); } catch { return json(400, { erro: 'Endereço inválido.' }); }
  if (!permitido(u)) return json(403, { erro: 'A ponte só conversa com a Sefin Nacional.' });
  const method = String(p.method || 'GET').toUpperCase();
  if (!['GET', 'POST'].includes(method)) return json(400, { erro: 'Método não aceito.' });
  const headers = {};
  for (const [k, v] of Object.entries(p.headers || {})) if (/^(content-type|accept)$/i.test(k)) headers[k] = String(v);
  const tempo = Math.min(Math.max(Number(p.tempo) || 30000, 1000), 45000); // a Netlify corta em 60 s
  const ir = () => pedir(u, { method, headers, body: method === 'POST' ? p.body : null, cert, key, tempo });
  try {
    // consulta pode repetir; emissão e cancelamento, nunca
    return json(200, await ir().catch((e) => { if (method === 'GET' && e && e.code === 'ECONNRESET') return ir(); throw e; }));
  } catch (e) {
    return json(502, { erro: explicar(e), codigo: String((e && e.code) || '') });
  }
};
