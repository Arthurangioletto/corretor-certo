// Rede de segurança da abertura: se o arquivo do app veio quebrado (atualização no meio do caminho),
// baixa de novo sem usar o cache do navegador e recarrega. No máximo 2 tentativas por aba.
(function () {
  var CHAVE = 'cc-reabrir';
  function n() { try { return Number(sessionStorage.getItem(CHAVE)) || 0; } catch (e) { return 2; } }
  function abriu() { return !document.querySelector('#app > p[role=status]'); }
  function consertar() {
    if (abriu()) return;
    var p = document.querySelector('#app > p[role=status]');
    if (n() >= 2) { p.lastChild.textContent = 'Não abriu. Confira a internet e abra de novo em um minuto.'; return; }
    try { sessionStorage.setItem(CHAVE, String(n() + 1)); } catch (e) { return; }
    var arquivos = [].map.call(document.querySelectorAll('script[type=module][src], link[rel=stylesheet][href^="/assets/"], link[rel=modulepreload]'), function (x) { return x.src || x.href; });
    Promise.all(arquivos.map(function (u) { return fetch(u, { cache: 'reload' }).catch(function () {}); })).then(function () { location.reload(); });
  }
  window.addEventListener('error', function (e) { if (e.target && e.target.tagName === 'SCRIPT') setTimeout(consertar, 1500); }, true);
  setTimeout(function () { if (abriu()) { try { sessionStorage.removeItem(CHAVE); } catch (e) { /* */ } } else consertar(); }, 12000);
})();
