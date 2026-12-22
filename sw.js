/* Guarda uma cópia do sistema no aparelho para abrir sem internet.
   Com internet, sempre busca a versão mais nova e atualiza a cópia. */
const CACHE = 'souza-1.4.39';
const ARQUIVOS = [
  './', 'index.html', 'manifest.webmanifest',
  'css/estilo.css?v=1.4.39',
  'js/config.js?v=1.4.39', 'js/nucleo.js?v=1.4.39', 'js/inicio.js?v=1.4.39', 'js/agenda.js?v=1.4.39',
  'js/clientes.js?v=1.4.39', 'js/orcamentos.js?v=1.4.39', 'js/renovacoes.js?v=1.4.39', 'js/obras.js?v=1.4.39', 'js/rdo-relatorio.js?v=1.4.39', 'js/obra-painel.js?v=1.4.39', 'js/rdo-dados.js?v=1.4.39', 'js/rdo.js?v=1.4.39', 'js/area-cliente.js?v=1.4.39', 'js/area-obra.js?v=1.4.39', 'js/fiscal-base.js?v=1.4.39', 'js/fiscalizacao.js?v=1.4.39', 'js/fiscal-portal.js?v=1.4.39', 'js/assinatura.js?v=1.4.39', 'js/cobranca.js?v=1.4.39', 'js/contratos-modelos.js?v=1.4.39', 'js/contratos.js?v=1.4.39', 'js/ligacoes.js?v=1.4.39', 'js/ficha.js?v=1.4.39', 'js/acessos.js?v=1.4.39', 'js/configuracoes.js?v=1.4.39',
  'rdo/', 'rdo/app.js?v=1.4.39', 'rdo/manifest.webmanifest', 'clientesobras/portal.js?v=1.4.39',
  'img/logo.png?v=1.4.39', 'img/favicon.png', 'img/icone-192.png', 'img/icone-512.png', 'img/apple-touch-icon.png',
  'fonts/instrument-sans-latin-400-normal.woff2', 'fonts/instrument-sans-latin-500-normal.woff2', 'fonts/instrument-sans-latin-600-normal.woff2',
  'fonts/instrument-sans-latin-ext-400-normal.woff2', 'fonts/instrument-sans-latin-ext-500-normal.woff2', 'fonts/instrument-sans-latin-ext-600-normal.woff2',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQUIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

/* Internet lenta (obra, subsolo): se a rede não responder em 4 s, abre a cópia
   do aparelho e deixa a versão nova terminando de baixar para a próxima vez. */
const ESPERA = 4000;

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  const daRede = fetch(req).then((res) => {
    if (res.ok) { const copia = res.clone(); caches.open(CACHE).then((c) => c.put(req, copia)); }
    return res;
  });
  // o portal antigo (clientesobras) e a entrada do Diário (/rdo) nunca caem na tela do sistema
  const caminho = new URL(req.url).pathname;
  const pagina = req.mode !== 'navigate' || caminho.includes('/clientesobras') || caminho.includes('/verificar') ? null : /\/rdo(\/|$)/.test(caminho) ? 'rdo/' : 'index.html';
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
