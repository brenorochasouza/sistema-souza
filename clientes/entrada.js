/* =========================================================
   Entrada da Área do cliente (clientes.souzaengenharia.com).
   A página de lá só carrega este arquivo; ele traz o sistema
   daqui (mesmo código do Diário de obra), então qualquer
   atualização vale para as duas entradas.
   ========================================================= */
(function () {
  var V = '1.4.47';
  var RAIZ = new URL('..', document.currentScript.src).href;
  window.SOUZA_RAIZ = RAIZ;
  window.PORTAL_SESSAO = true;
  window.SOUZA_SEM_SW = true;
  window.SOUZA_AREA = true;
  var css = document.createElement('link');
  css.rel = 'stylesheet'; css.href = RAIZ + 'css/estilo.css?v=' + V;
  document.head.appendChild(css);
  var js = ['js/config.js', 'js/nucleo.js', 'js/rdo-relatorio.js', 'js/obra-painel.js', 'js/rdo-dados.js', 'js/rdo.js', 'clientesobras/portal.js', 'js/fiscal-base.js', 'js/fiscal-portal.js'];
  var ultimo = 'rdo/app.js';
  function falhou() {
    var a = document.getElementById('app');
    if (a) a.innerHTML = '<p style="padding:48px 16px;text-align:center;font-family:sans-serif;color:#555">Não foi possível carregar a Área do cliente. Confira a internet e tente de novo.</p>';
  }
  function por(f, pronto) {
    var s = document.createElement('script');
    s.src = RAIZ + f + '?v=' + V;
    s.async = false; // baixa todos juntos e executa nesta ordem
    s.onload = pronto;
    s.onerror = falhou;
    document.head.appendChild(s);
  }
  var adiante = document.createElement('link');
  adiante.rel = 'preload'; adiante.as = 'script'; adiante.href = RAIZ + ultimo + '?v=' + V;
  document.head.appendChild(adiante);
  var faltam = js.length;
  js.forEach(function (f) { por(f, function () { if (--faltam === 0) por(ultimo); }); });
})();
