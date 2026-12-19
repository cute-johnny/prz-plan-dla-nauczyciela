// System motywów Plan PRZ: kierunki WMiFS + tryby INSANE.
// Ustawia data-theme przed pierwszym malowaniem (<head>, bez defer), montuje przełącznik w .bar i opcjonalne mikro-dźwięki WebAudio.
(function () {
  var GROUPS = [
    {
      label: 'Kierunki WMiFS',
      items: [
        { id: 'iiad', name: 'Inżynieria i analiza danych', sub: 'Notatnik obliczeniowy · DataFrame', sw: ['#f4f6f9', '#0f5cc0', '#e03e2d'] },
        { id: 'mat-eko', name: 'Matematyka w ekonomii', sub: 'Financial Times · Księga główna', sw: ['#fff1e5', '#990f3d', '#0d7680'] },
        { id: 'inz-med', name: 'Inżynieria w medycynie', sub: 'Kardiomonitor · Stacja DICOM', sw: ['#091014', '#00e676', '#29b6f6'] },
      ],
    },
    {
      label: 'Tryby INSANE',
      items: [
        { id: 'cs', name: 'Counter-Strike', sub: 'VGUI 1.6 · Buy Menu · C4 HUD', sw: ['#2d3528', '#ffb000', '#7aa9dc'] },
        { id: 'minecraft', name: 'Minecraft', sub: 'Ekwipunek · Sloty · Tooltip', sw: ['#c6c6c6', '#55ff55', '#5000ff'] },
        { id: 'web2007', name: '2007 ahh page', sub: 'Portal rocznika · GG · XP Gloss', sw: ['#d6e4f5', '#1b67c9', '#ffd400'] },
        { id: 'realistic', name: 'Very REALISTIC', sub: 'Gablota dziekanatu · Post-it · Korek', sw: ['#a8794d', '#fef08a', '#dc2626'] },
      ],
    },
  ];
  var ALL = [];
  GROUPS.forEach(function (g) { g.items.forEach(function (it) { ALL.push(it); }); });

  var KEY = 'prz-theme-v3', TEX_KEY = 'prz-textures-v1', SFX_KEY = 'prz-sfx-v1';
  var root = document.documentElement, saved = null, texSaved = null, sfxSaved = null;
  try {
    saved = localStorage.getItem(KEY);
    texSaved = localStorage.getItem(TEX_KEY);
    sfxSaved = localStorage.getItem(SFX_KEY);
  } catch (e) { /* tryb prywatny */ }

  function byId(id) {
    for (var i = 0; i < ALL.length; i++) if (ALL[i].id === id) return ALL[i];
    return null;
  }

  if (!byId(saved)) saved = 'iiad';
  if (texSaved !== 'on' && texSaved !== 'off') texSaved = 'on';
  if (sfxSaved !== 'on' && sfxSaved !== 'off') sfxSaved = 'on';

  root.dataset.theme = saved;
  root.dataset.textures = texSaved;
  root.dataset.sfx = sfxSaved;

  // --- Proceduralny syntezator mikro-dźwięków WebAudio (zero zewnętrznych plików, zgodny z CSP 'self') ---
  var actx = null;
  function ctx() {
    if (root.dataset.sfx === 'off') return null;
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    if (!actx) {
      try { actx = new AC(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume().catch(function () {});
    return actx;
  }

  function tone(c, type, f0, f1, start, dur, peak) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, start);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + Math.min(0.006, dur * 0.25));
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start(start);
    o.stop(start + dur + 0.01);
  }

  function noiseBurst(c, start, dur, filterFreq, peak) {
    var len = Math.max(64, Math.floor(c.sampleRate * dur));
    var buf = c.createBuffer(1, len, c.sampleRate);
    var data = buf.getChannelData(0);
    // Deterministyczny ciąg pseudolosowy (LFSR), zero Math.random
    var seed = 0x5a3c;
    for (var i = 0; i < len; i++) {
      seed = ((seed << 1) ^ (((seed >> 14) ^ (seed >> 13)) & 1)) & 0x7fff;
      data[i] = (seed / 0x3fff - 1) * (1 - i / len);
    }
    var src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain();
    src.buffer = buf;
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq, start);
    flt.Q.setValueAtTime(2.2, start);
    g.gain.setValueAtTime(peak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(c.destination);
    src.start(start);
  }

  function playSfx(kind) {
    var c = ctx();
    if (!c) return;
    var t = c.currentTime, th = root.dataset.theme;
    if (th === 'cs') {
      if (kind === 'select' || kind === 'special') {
        tone(c, 'sine', 2637, 2637, t, 0.055, 0.048);
        tone(c, 'sine', 2637, 2637, t + 0.095, 0.055, 0.048);
      } else if (kind === 'better') {
        tone(c, 'triangle', 1480, 1975, t, 0.06, 0.04);
      } else {
        tone(c, 'square', 1280, 520, t, 0.022, 0.026);
        noiseBurst(c, t, 0.016, 2200, 0.02);
      }
    } else if (th === 'minecraft') {
      if (kind === 'select' || kind === 'better') {
        tone(c, 'sine', 987.8, 987.8, t, 0.065, 0.042);
        tone(c, 'sine', 1318.5, 1568, t + 0.06, 0.11, 0.045);
      } else {
        tone(c, 'square', 580, 290, t, 0.028, 0.032);
        noiseBurst(c, t, 0.024, 1400, 0.028);
      }
    } else if (th === 'web2007') {
      if (kind === 'select' || kind === 'open') {
        tone(c, 'triangle', 784, 784, t, 0.075, 0.045);
        tone(c, 'triangle', 987.8, 987.8, t + 0.075, 0.075, 0.045);
        tone(c, 'triangle', 1174.7, 1174.7, t + 0.15, 0.13, 0.05);
      } else {
        tone(c, 'sine', 1150, 480, t, 0.018, 0.03);
      }
    } else if (th === 'realistic') {
      tone(c, 'sine', 185, 72, t, 0.034, 0.05);
      noiseBurst(c, t, 0.022, 2600, 0.024);
    } else if (th === 'inz-med') {
      if (kind === 'select' || kind === 'open') {
        tone(c, 'sine', 960, 960, t, 0.028, 0.024);
      }
    } else if (kind === 'select') {
      tone(c, 'sine', 640, 820, t, 0.025, 0.018);
    }
  }

  function svgEl(markup) {
    var wrap = document.createElement('span');
    wrap.innerHTML = markup;
    return wrap.firstElementChild;
  }

  var ICON_SOUND_ON = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 6h2.6L8.5 3v10L5.1 10H2.5V6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="M11 5.3a3.8 3.8 0 0 1 0 5.4M12.9 3.6a6.3 6.3 0 0 1 0 8.8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';
  var ICON_SOUND_OFF = '<svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 6h2.6L8.5 3v10L5.1 10H2.5V6Z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/><path d="m11 6 3.5 4m0-4L11 10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

  function ensureThemesCss(id) {
    if (id === 'iiad' || document.getElementById('prz-themes-css')) return;
    var link = document.createElement('link');
    link.id = 'prz-themes-css';
    link.rel = 'stylesheet';
    link.href = '/css/themes.css';
    document.head.appendChild(link);
  }

  if (saved !== 'iiad') ensureThemesCss(saved);

  function mountUi() {
    var bar = document.querySelector('.bar');
    if (!bar) return;

    // --- 1. Przełącznik motywu i dźwięku w górnym pasku (.bar) ---
    var ctrl = document.createElement('div');
    ctrl.className = 'theme-ctrl';

    var sfxBtn = document.createElement('button');
    sfxBtn.type = 'button';
    sfxBtn.className = 'sfx-btn';
    sfxBtn.id = 'sfx-btn';

    var wrap = document.createElement('div');
    wrap.className = 'tpick-wrap';

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tpick-btn';
    btn.id = 'theme-btn';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', 'Wybierz motyw strony');

    var btnSw = document.createElement('span');
    btnSw.className = 'tpick-sw';
    var btnLbl = document.createElement('span');
    btnLbl.className = 'tpick-lbl';
    var btnChev = svgEl('<svg class="tpick-chev" width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M3 4.5 6 7.5l3-3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>');
    btn.append(btnSw, btnLbl, btnChev);

    var pop = document.createElement('div');
    pop.className = 'tpick-pop';
    pop.id = 'theme-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Motywy strony');
    pop.hidden = true;

    var optButtons = {};
    GROUPS.forEach(function (g) {
      var sec = document.createElement('div');
      sec.className = 'tpick-sec';
      var hd = document.createElement('div');
      hd.className = 'tpick-hd';
      hd.textContent = g.label;
      sec.append(hd);
      g.items.forEach(function (it) {
        var ob = document.createElement('button');
        ob.type = 'button';
        ob.className = 'tpick-opt';
        ob.dataset.themeId = it.id;

        var sw = document.createElement('span');
        sw.className = 'tpick-opt-sw';
        sw.style.background = it.sw[0];
        sw.style.borderColor = it.sw[1];
        var dot = document.createElement('i');
        dot.style.background = it.sw[1];
        var dot2 = document.createElement('i');
        dot2.style.background = it.sw[2];
        sw.append(dot, dot2);

        var txt = document.createElement('span');
        txt.className = 'tpick-opt-txt';
        var nm = document.createElement('b');
        nm.textContent = it.name;
        var sb = document.createElement('small');
        sb.textContent = it.sub;
        txt.append(nm, sb);

        ob.append(sw, txt);
        ob.onclick = function () {
          applyTheme(it.id, true);
          closePop();
        };
        optButtons[it.id] = ob;
        sec.append(ob);
      });
      pop.append(sec);
    });

    var footRow = document.createElement('div');
    footRow.className = 'tpick-foot';

    var texLbl = document.createElement('label');
    texLbl.className = 'tpick-chk';
    var texIn = document.createElement('input');
    texIn.type = 'checkbox';
    texIn.checked = root.dataset.textures === 'on';
    var texSpan = document.createElement('span');
    texSpan.textContent = 'Tekstury';
    texLbl.append(texIn, texSpan);

    var sfxLbl = document.createElement('label');
    sfxLbl.className = 'tpick-chk';
    var sfxIn = document.createElement('input');
    sfxIn.type = 'checkbox';
    sfxIn.checked = root.dataset.sfx === 'on';
    var sfxSpan = document.createElement('span');
    sfxSpan.textContent = 'Dźwięki UI';
    sfxLbl.append(sfxIn, sfxSpan);

    footRow.append(texLbl, sfxLbl);
    pop.append(footRow);

    wrap.append(btn, pop);
    ctrl.append(sfxBtn, wrap);

    var menu = bar.querySelector('.menu');
    if (menu) bar.insertBefore(ctrl, menu);
    else bar.append(ctrl);

    // --- 2. Paski świata dla motywów INSANE (widoczne wyłącznie w swoim motywie) ---
    var stageRibbon = document.createElement('div');
    stageRibbon.className = 'theme-ribbon';
    stageRibbon.setAttribute('aria-hidden', 'true');
    stageRibbon.innerHTML =
      '<div class="tr-cs">' +
        '<span class="tr-tag">DE_PRZ_WMIFS</span>' +
        '<span class="tr-sep">///</span>' +
        '<span>ROUND <b>01:45</b></span>' +
        '<span class="tr-cash">$16000</span>' +
        '<span class="tr-teams"><i class="ct">CT: WYKŁADY</i> · <i class="tt">T: LABY</i> · <i class="he">KEVLAR: ĆW</i></span>' +
      '</div>' +
      '<div class="tr-mc">' +
        '<div class="mc-stat mc-hearts" title="Zdrowie studenta"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
        '<div class="mc-xp"><span class="mc-lvl">27</span><div class="mc-xp-track"><div class="mc-xp-fill"></div></div></div>' +
        '<div class="mc-stat mc-armor" title="Pancerz ECTS"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
      '</div>' +
      '<div class="tr-w07">' +
        '<span class="w07-badge">OGŁOSZENIE</span>' +
        '<div class="w07-marquee"><span>~* Witamy w Oficjalnym Portalu Planu Zajęć WMiFS PRz [edycja zima 2007] *~ :: Admin dostępny na Gadu-Gadu #42137 (opis: „kolos z algebry xD”) :: Strona zoptymalizowana pod Mozilla Firefox 2.0 (1024x768) :: Pozdrowienia dla wszystkich grup laboratoryjnych!! :.</span></div>' +
      '</div>';
    bar.insertAdjacentElement('afterend', stageRibbon);

    var foot = document.createElement('footer');
    foot.className = 'foot';
    foot.innerHTML =
      '<div class="w07-foot" aria-hidden="true">' +
        '<span class="b88 b88-xhtml"><b>W3C</b><span>XHTML 1.0</span></span>' +
        '<span class="b88 b88-ff"><b>GET</b><span>FIREFOX 2</span></span>' +
        '<span class="b88 b88-gg"><b>GG</b><span>#42137</span></span>' +
        '<span class="b88 b88-amp"><b>WINAMP</b><span>5.3 PRO</span></span>' +
        '<span class="b88 b88-paj"><b>PAJĄCZEK</b><span>5 NxG</span></span>' +
        '<span class="w07-cnt">LICZNIK GOŚCI: <b>0042137</b></span>' +
      '</div>' +
      '<div class="real-foot" aria-hidden="true">GABLOTA DZIEKANATU WMiFS · BUDYNEK L · AL. POWSTAŃCÓW WARSZAWY</div>';
    document.body.append(foot);

    var verBadge = document.createElement('a');
    verBadge.className = 'ver-badge';
    verBadge.href = '/wersja';
    verBadge.textContent = 'v1.0.0';
    verBadge.title = 'Wersja aplikacji i historia zmian';
    if (location.pathname === '/wersja' || location.pathname === '/wersja.html') {
      verBadge.setAttribute('aria-current', 'page');
    }
    document.body.append(verBadge);

    function syncSfxUi() {
      var on = root.dataset.sfx === 'on';
      sfxIn.checked = on;
      sfxBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      sfxBtn.setAttribute('aria-label', on ? 'Wycisz dźwięki motywów' : 'Włącz dźwięki motywów');
      sfxBtn.title = on ? 'Dźwięki motywów: włączone (kliknij, aby wyciszyć)' : 'Dźwięki motywów: wyciszone';
      sfxBtn.replaceChildren(svgEl(on ? ICON_SOUND_ON : ICON_SOUND_OFF));
    }

    function syncPickerUi() {
      var cur = byId(root.dataset.theme) || ALL[0];
      btnLbl.textContent = cur.name;
      btnSw.style.background = cur.sw[0];
      btnSw.style.boxShadow = 'inset 0 0 0 2px ' + cur.sw[1];
      Object.keys(optButtons).forEach(function (id) {
        var active = id === cur.id;
        optButtons[id].classList.toggle('on', active);
        optButtons[id].setAttribute('aria-current', active ? 'true' : 'false');
      });
    }

    function applyTheme(id, withSound) {
      if (!byId(id)) return;
      ensureThemesCss(id);
      root.dataset.theme = id;
      try { localStorage.setItem(KEY, id); } catch (e) {}
      syncPickerUi();
      if (withSound) playSfx('select');
      window.dispatchEvent(new CustomEvent('prz-theme-change', { detail: { theme: id } }));
    }

    function closePop() {
      pop.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
    }

    function openPop() {
      pop.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
    }

    btn.onclick = function () {
      pop.hidden ? openPop() : closePop();
    };

    sfxBtn.onclick = function () {
      var next = root.dataset.sfx === 'on' ? 'off' : 'on';
      root.dataset.sfx = next;
      try { localStorage.setItem(SFX_KEY, next); } catch (e) {}
      syncSfxUi();
      if (next === 'on') playSfx('click');
    };

    sfxIn.onchange = function () {
      var next = sfxIn.checked ? 'on' : 'off';
      root.dataset.sfx = next;
      try { localStorage.setItem(SFX_KEY, next); } catch (e) {}
      syncSfxUi();
      if (next === 'on') playSfx('click');
    };

    texIn.onchange = function () {
      var val = texIn.checked ? 'on' : 'off';
      root.dataset.textures = val;
      try { localStorage.setItem(TEX_KEY, val); } catch (e) {}
    };

    document.addEventListener('click', function (e) {
      if (!pop.hidden && !e.target.closest('.tpick-wrap')) closePop();
      // Subtelne dźwięki interakcji na kafelkach, okienkach i propozycjach
      var t = e.target;
      if (!t || !t.closest || t.closest('.tpick-wrap') || t.closest('#sfx-btn')) return;
      if (t.closest('.cand-chip.better, .ghost.better')) playSfx('better');
      else if (t.closest('.ev.now-ev, .row.now-ev')) playSfx('special');
      else if (t.closest('.ev, .agenda .row')) playSfx('open');
      else if (t.closest('.gap, .agenda .gaprow, .btn, .cand-chip, .seg button')) playSfx('click');
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !pop.hidden) closePop();
    });

    syncPickerUi();
    syncSfxUi();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mountUi);
  else mountUi();
})();
