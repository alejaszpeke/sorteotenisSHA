/* Invitación a instalar la app en el celular (solo versión web). */
(function () {
  if ('serviceWorker' in navigator) window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () {}); });
  var standalone = (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone;
  if (standalone) return;
  var KEY = 'sha_install_hidden', hidden = false;
  try { hidden = localStorage.getItem(KEY) === '1'; } catch (e) {}
  function box(html, onOk) {
    var d = document.createElement('div');
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:78px;z-index:8;max-width:536px;margin:0 auto;background:#cdff08;color:#0a3d24;border-radius:16px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.4);font-size:14px;display:flex;gap:10px;align-items:center';
    d.innerHTML = '<img src="icons/icon-192.png" alt="" style="width:40px;height:40px;border-radius:10px;flex:none"><div style="flex:1">' + html + '</div>';
    if (onOk) { var b = document.createElement('button'); b.textContent = 'Instalar'; b.style.cssText = 'background:#0a3d24;color:#cdff08;padding:9px 14px'; b.onclick = function () { onOk(); d.remove(); }; d.appendChild(b); }
    var x = document.createElement('button'); x.textContent = '✕'; x.setAttribute('aria-label', 'Cerrar');
    x.style.cssText = 'background:none;color:#0a3d24;padding:6px 8px';
    x.onclick = function () { d.remove(); try { localStorage.setItem(KEY, '1'); } catch (e) {} };
    d.appendChild(x); document.body.appendChild(d);
  }
  // Android / Chrome / Edge: el navegador avisa que se puede instalar.
  window.addEventListener('beforeinstallprompt', function (ev) {
    ev.preventDefault(); if (hidden) return;
    box('<b>Tené la app en tu celular</b><br>Un toque y entrás directo a anotarte.', function () { ev.prompt(); });
  });
  // iPhone / iPad (Safari): no hay botón automático, se explica cómo.
  var ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios && !hidden) window.addEventListener('load', function () {
    box('<b>Tené la app en tu iPhone</b><br>En Safari tocá <b>Compartir</b> (cuadrado con flecha ↑) y después <b>“Agregar a inicio”</b>.');
  });
})();
