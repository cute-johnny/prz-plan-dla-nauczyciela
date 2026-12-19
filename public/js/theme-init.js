// Minimalny skrypt synchroniczny w <head>: ustawia data-theme przed pierwszym malowaniem (zero FOUC)
// i ładuje themes.css tylko dla motywów innych niż domyślny iiad.
(function () {
  var VALID = { iiad: 1, 'mat-eko': 1, 'inz-med': 1, cs: 1, minecraft: 1, web2007: 1, realistic: 1 };
  var r = document.documentElement, th = 'iiad', tx = 'on', sf = 'on';
  try {
    var s = localStorage.getItem('prz-theme-v3');
    if (s && VALID[s]) th = s;
    var t = localStorage.getItem('prz-textures-v1');
    if (t === 'on' || t === 'off') tx = t;
    var f = localStorage.getItem('prz-sfx-v1');
    if (f === 'on' || f === 'off') sf = f;
  } catch (e) {}
  r.dataset.theme = th;
  r.dataset.textures = tx;
  r.dataset.sfx = sf;
  if (th !== 'iiad') {
    var l = document.createElement('link');
    l.id = 'prz-themes-css';
    l.rel = 'stylesheet';
    l.href = '/css/themes.css';
    document.head.appendChild(l);
  }
})();
