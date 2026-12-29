(function () {
  'use strict';
  if (!('serviceWorker' in navigator)) return;
  var base = document.currentScript ? new URL('./', document.currentScript.src) : new URL('./', location.href);
  function register() {
    navigator.serviceWorker.register(new URL('sw.js', base).href, {
      scope: base.href,
      updateViaCache: 'none'
    }).then(function (registration) {
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && navigator.onLine) registration.update().catch(function () {});
      });
    }).catch(function () {
      // The site continues to work as a normal website if registration fails.
    });
  }
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register, {once: true});
})();
