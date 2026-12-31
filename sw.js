/* Guarda uma cópia do sistema no aparelho para abrir rápido e sem internet.
   Os arquivos têm a versão no endereço (?v=): nunca mudam, então abrem direto da cópia.
   Só a página vai à internet, para saber se saiu versão nova. */
const CACHE = 'souza-1.4.76';
const LIBS = 'souza-libs'; // bibliotecas grandes (PDF, certificado): não mudam entre as versões
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest',
  'css/estilo.css?v=1.4.76',
  'js/config.js?v=1.4.76', 'js/nucleo.js?v=1.4.76', 'js/inicio.js?v=1.4.76', 'js/agenda.js?v=1.4.76',
  'js/clientes.js?v=1.4.76', 'js/propostas.js?v=1.4.76', 'js/conversas.js?v=1.4.76', 'js/orcamentos.js?v=1.4.76', 'js/renovacoes.js?v=1.4.76', 'js/obras.js?v=1.4.76', 'js/rdo-relatorio.js?v=1.4.76', 'js/obra-painel.js?v=1.4.76', 'js/rdo-dados.js?v=1.4.76', 'js/rdo.js?v=1.4.76', 'js/area-cliente.js?v=1.4.76', 'js/area-obra.js?v=1.4.76', 'js/fiscal-base.js?v=1.4.76', 'js/fiscalizacao.js?v=1.4.76', 'js/fiscal-portal.js?v=1.4.76', 'js/assinatura.js?v=1.4.76', 'js/cobranca.js?v=1.4.76', 'js/contratos-modelos.js?v=1.4.76', 'js/contratos.js?v=1.4.76', 'js/contrato-pdf.js?v=1.4.76', 'js/contrato-posicionar.js?v=1.4.76', 'js/contrato-assinar.js?v=1.4.76', 'js/ligacoes.js?v=1.4.76', 'js/ficha.js?v=1.4.76', 'js/acessos.js?v=1.4.76', 'js/configuracoes.js?v=1.4.76', 'js/verificador.js?v=1.4.76', 'js/busca.js?v=1.4.76',
  'rdo/', 'rdo/app.js?v=1.4.76', 'rdo/manifest.webmanifest', 'clientesobras/portal.js?v=1.4.76',
  'img/logo.png?v=1.4.76', 'img/nfse.png?v=1.4.76', 'img/favicon.png', 'img/icone-192.png', 'img/icone-512.png', 'img/apple-touch-icon.png',
  'fonts/instrument-sans-latin-400-normal.woff2', 'fonts/instrument-sans-latin-500-normal.woff2', 'fonts/instrument-sans-latin-600-normal.woff2',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-latin-700-normal.woff2',
  'fonts/instrument-sans-latin-ext-400-normal.woff2', 'fonts/instrument-sans-latin-ext-500-normal.woff2', 'fonts/instrument-sans-latin-ext-600-normal.woff2',
];

self.addEventListener('install', (e) => {
  // "no-cache": confere cada arquivo com o servidor (a versão nova nunca nasce com um arquivo antigo),
  // mas não baixa de novo o que a página acabou de baixar
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS.map((u) => new Request(u, { cache: 'no-cache' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE && k !== LIBS).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/* Internet lenta (obra, subsolo): se a página não chegar em 1,5 s, abre a cópia do aparelho
   e deixa a versão nova terminando de baixar para a próxima vez. */
const ESPERA = 1500;
const guardar = (nome, req, res) => { const copia = res.clone(); return caches.open(nome).then((c) => c.put(req, copia)).catch(() => {}); };

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  const caminho = url.pathname;

  // arquivos com versão, fontes e bibliotecas: da cópia, sem esperar a internet
  const lib = caminho.includes('/js/lib/');
  if (req.mode !== 'navigate' && (lib || /^\?v=[\d.]+$/.test(url.search) || caminho.includes('/fonts/'))) {
    e.respondWith(caches.match(req).then((r) => r || fetch(req).then((res) => { if (res.ok) e.waitUntil(guardar(lib ? LIBS : CACHE, req, res)); return res; })));
    return;
  }

  // páginas e o resto: internet primeiro, com a cópia de reserva
  const daRede = fetch(req).then((res) => { if (res.ok) guardar(CACHE, req, res); return res; });
  // o portal antigo (clientesobras) e a entrada do Diário (/rdo) nunca caem na tela do sistema
  const pagina = req.mode !== 'navigate' || caminho.includes('/clientesobras') || caminho.includes('/verificar') || caminho.includes('/assinar') ? null : /\/rdo(\/|$)/.test(caminho) ? 'rdo/' : 'index.html';
  const doCache = () => caches.match(req).then((r) => r || (pagina ? caches.match(pagina) : undefined));
  e.respondWith(new Promise((resolve) => {
    let feito = false;
    const entregar = (r) => { if (!feito && r) { feito = true; resolve(r); } };
    const timer = setTimeout(() => doCache().then(entregar), ESPERA);
    daRede.then((res) => { clearTimeout(timer); entregar(res); })
      .catch(() => { clearTimeout(timer); doCache().then((r) => entregar(r || Response.error())); });
  }));
  e.waitUntil(daRede.catch(() => {}));
});
