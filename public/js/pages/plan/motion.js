// Choreografia płynnych animacji UI we wszystkich motywach (krzywe z easings.net + technika FLIP):
// centralne powiększanie okna szczegółów (#det) od środka ekranu, płynne rozwijanie paska #scan
// oraz lot przenoszonych zajęć do wybranego terminu / okienka.
import { $, el } from '../../lib/dom.js';

// Krzywe z easings.net
const EASE_OUT_QUINT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const EASE_IN_CUBIC = 'cubic-bezier(0.32, 0, 0.67, 0)';
const EASE_OUT_BACK = 'cubic-bezier(0.34, 1.56, 0.64, 1)';
// easeInOutCubic: łagodny start i hamowanie, ruch widać od początku do końca (przesuwanie treści pod spodem)
const EASE_IN_OUT_CUBIC = 'cubic-bezier(0.65, 0, 0.35, 1)';
// ile trwa zmiana wysokości wiersza; treść pod spodem (siatka planu) przesuwa się w tym samym tempie
const SWAP_RESIZE_MS = 380;
const EASE_IN_OUT_QUART = (t) => (t < 0.5 ? 8 * t * t * t * t : 1 - Math.pow(-2 * t + 2, 4) / 2);

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

let scanAnimToken = 0;
let currentScanAnim = null;
let detAnimToken = 0;
let currentDetAnim = null;
let currentScrimAnim = null;
let scrollRaf = 0;
const agendaStageState = new WeakMap();

/** Zapisuje stan wysokości paska #scan przed jego przebudową, żeby płynnie zanimować zmianę rozmiaru. */
export function snapshotMovePanel() {
  const box = $('#scan');
  if (!box) return { wasHidden: true, height: 0 };
  return { wasHidden: box.hidden, height: box.hidden ? 0 : box.offsetHeight };
}

/** Płynnie rozwija, zmienia wysokość albo zwija pasek #scan bez nagłego przeskoku siatki planu. */
export function animateMovePanelTransition(prev, shouldOpen) {
  const box = $('#scan');
  if (!box) return;
  const token = ++scanAnimToken;
  if (currentScanAnim) {
    currentScanAnim.cancel();
    currentScanAnim = null;
  }
  if (prefersReducedMotion() || !box.animate) {
    box.hidden = !shouldOpen;
    return;
  }

  // Zamykanie paska: płynne wsunięcie w górę i ściągnięcie luki flex (--gap)
  if (!shouldOpen) {
    if (prev.wasHidden || prev.height <= 0) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    const cs = getComputedStyle(box);
    const gapPx = parseFloat(getComputedStyle(box.parentElement).rowGap || '20') || 20;
    const anim = box.animate(
      [
        {
          height: prev.height + 'px',
          paddingTop: cs.paddingTop,
          paddingBottom: cs.paddingBottom,
          marginBottom: '0px',
          opacity: 1,
          transform: 'translateY(0) scale(1)',
          overflow: 'hidden',
        },
        {
          height: '0px',
          paddingTop: '0px',
          paddingBottom: '0px',
          marginBottom: -gapPx + 'px',
          opacity: 0,
          transform: 'translateY(-8px) scale(0.985)',
          overflow: 'hidden',
        },
      ],
      { duration: 340, easing: EASE_OUT_QUINT },
    );
    currentScanAnim = anim;
    anim.onfinish = () => {
      if (token === scanAnimToken) box.hidden = true;
      if (currentScanAnim === anim) currentScanAnim = null;
    };
    return;
  }

  // Otwieranie od zera
  box.hidden = false;
  const nextHeight = box.offsetHeight;
  if (prev.wasHidden || prev.height <= 0) {
    const cs = getComputedStyle(box);
    const gapPx = parseFloat(getComputedStyle(box.parentElement).rowGap || '20') || 20;
    const anim = box.animate(
      [
        {
          height: '0px',
          paddingTop: '0px',
          paddingBottom: '0px',
          marginBottom: -gapPx + 'px',
          opacity: 0,
          transform: 'translateY(-10px) scale(0.985)',
          overflow: 'hidden',
        },
        {
          height: nextHeight + 'px',
          paddingTop: cs.paddingTop,
          paddingBottom: cs.paddingBottom,
          marginBottom: '0px',
          opacity: 1,
          transform: 'translateY(0) scale(1)',
          overflow: 'hidden',
        },
      ],
      { duration: 460, easing: EASE_OUT_QUINT },
    );
    currentScanAnim = anim;
    anim.onfinish = () => {
      if (currentScanAnim === anim) currentScanAnim = null;
    };
    return;
  }

  // Płynna zmiana wysokości już otwartego paska (np. po zakończeniu skanu lub rozwinięciu opcji)
  if (Math.abs(nextHeight - prev.height) > 3) {
    const anim = box.animate(
      [
        { height: prev.height + 'px', overflow: 'hidden' },
        { height: nextHeight + 'px', overflow: 'hidden' },
      ],
      { duration: 380, easing: EASE_OUT_QUINT },
    );
    currentScanAnim = anim;
    anim.onfinish = () => {
      if (currentScanAnim === anim) currentScanAnim = null;
    };
  }
}

/** Płynne przewinięcie widoku z krzywą easeInOutQuart (przerywane natychmiast, gdy użytkownik sam przewija). */
export function smoothScrollToY(targetY, duration = 560) {
  if (prefersReducedMotion()) {
    window.scrollTo(0, targetY);
    return;
  }
  cancelAnimationFrame(scrollRaf);
  const startY = window.scrollY;
  const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
  const clampedY = Math.max(0, Math.min(maxScroll, targetY));
  const delta = clampedY - startY;
  if (Math.abs(delta) < 8) return;

  const startTime = performance.now();
  const abort = () => {
    cancelAnimationFrame(scrollRaf);
    cleanup();
  };
  const cleanup = () => {
    window.removeEventListener('wheel', abort, { passive: true });
    window.removeEventListener('touchstart', abort, { passive: true });
  };
  window.addEventListener('wheel', abort, { passive: true });
  window.addEventListener('touchstart', abort, { passive: true });

  const step = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = EASE_IN_OUT_QUART(progress);
    window.scrollTo(0, startY + delta * eased);
    if (progress < 1) scrollRaf = requestAnimationFrame(step);
    else cleanup();
  };
  scrollRaf = requestAnimationFrame(step);
}

/** Płynnie przewija na smartfonie do paska przenoszenia (#scan) na górze strony. */
export function scrollMobileToScanTop(duration = 620) {
  const scanBox = $('#scan');
  if (!scanBox || scanBox.hidden) return;
  const bar = $('.bar');
  const stickyOffset = bar && getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight + 10 : 12;
  const targetY = Math.max(0, window.scrollY + scanBox.getBoundingClientRect().top - stickyOffset);
  smoothScrollToY(targetY, duration);
}
export function snapshotPreviewRelativeRect() {
  const mainEl = $('#main');
  if (!mainEl) return null;
  const isMobile = window.innerWidth <= 640;
  const preview = mainEl.querySelector(isMobile ? '.agenda .row.preview' : '.ev.preview');
  if (!preview) return null;
  const mainRect = mainEl.getBoundingClientRect();
  const rect = preview.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  return {
    left: rect.left - mainRect.left,
    top: rect.top - mainRect.top,
    width: rect.width,
    height: rect.height,
  };
}

/**
 * Prowadzi wzrok użytkownika: kafelek zajęć płynnie przelatuje ze starego miejsca (albo poprzedniego kandydata)
 * w nowe miejsce na planie (np. w kliknięte okienko), z delikatnym uniesieniem po łuku (easeOutQuint).
 */
export function animatePreviewFlight({ fromOrigin = false, prevRelRect = null, guideScroll = false } = {}) {
  const mainEl = $('#main');
  if (!mainEl) return;
  mainEl.querySelectorAll('.ev-flyer, .origin-pulse').forEach((node) => node.remove());

  const isMobile = window.innerWidth <= 640;
  const preview = mainEl.querySelector(isMobile ? '.agenda .row.preview' : '.ev.preview');
  const origin = mainEl.querySelector(isMobile ? '.agenda .row.moving' : '.ev.moving');

  if (guideScroll) {
    const scanBox = $('#scan');
    if (isMobile && scanBox && !scanBox.hidden) {
      scrollMobileToScanTop(620);
    } else {
      const focusEl = preview || origin || scanBox;
      if (focusEl) {
        const rect = focusEl.getBoundingClientRect();
        const topBarOffset = 136;
        if (rect.top < topBarOffset || rect.bottom > window.innerHeight - 24) {
          const targetY = window.scrollY + rect.top - topBarOffset;
          smoothScrollToY(targetY, 580);
        }
      }
    }
  }

  if (!preview || prefersReducedMotion() || !preview.animate) return;

  const mainRect = mainEl.getBoundingClientRect();
  const toRect = preview.getBoundingClientRect();
  if (!toRect.width || !toRect.height) return;
  const toRel = {
    left: toRect.left - mainRect.left,
    top: toRect.top - mainRect.top,
    width: toRect.width,
    height: toRect.height,
  };

  let fromRel = prevRelRect;
  if (!fromRel && fromOrigin && origin) {
    const originRect = origin.getBoundingClientRect();
    if (originRect.width && originRect.height) {
      fromRel = {
        left: originRect.left - mainRect.left,
        top: originRect.top - mainRect.top,
        width: originRect.width,
        height: originRect.height,
      };
      const pulse = el('div', 'origin-pulse');
      pulse.style.left = fromRel.left + 'px';
      pulse.style.top = fromRel.top + 'px';
      pulse.style.width = fromRel.width + 'px';
      pulse.style.height = fromRel.height + 'px';
      mainEl.append(pulse);
      setTimeout(() => pulse.remove(), 750);
    }
  }

  if (!fromRel) {
    preview.classList.add('preview-settle');
    return;
  }

  const dx = fromRel.left - toRel.left;
  const dy = fromRel.top - toRel.top;
  if (Math.hypot(dx, dy) < 4) {
    preview.classList.add('preview-settle');
    return;
  }

  const flyer = preview.cloneNode(true);
  flyer.classList.remove('preview');
  flyer.classList.add('ev-flyer');
  flyer.removeAttribute('style');
  flyer.style.left = toRel.left + 'px';
  flyer.style.top = toRel.top + 'px';
  flyer.style.width = toRel.width + 'px';
  flyer.style.height = toRel.height + 'px';
  flyer.setAttribute('aria-hidden', 'true');
  flyer.tabIndex = -1;
  mainEl.append(flyer);

  preview.style.opacity = '0';
  const scaleX = fromRel.width / toRel.width;
  const scaleY = fromRel.height / toRel.height;
  const midX = dx * 0.34;
  const midY = dy * 0.34 - 10;
  const duration = fromOrigin ? 600 : 380;

  const anim = flyer.animate(
    [
      {
        transformOrigin: 'top left',
        transform: `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`,
        boxShadow: '0 4px 12px rgba(15, 23, 42, 0.14)',
        opacity: 0.92,
      },
      {
        offset: 0.42,
        transformOrigin: 'top left',
        transform: `translate(${midX}px, ${midY}px) scale(${((scaleX + 1) / 2) * 1.03}, ${((scaleY + 1) / 2) * 1.03})`,
        boxShadow: '0 18px 38px rgba(15, 23, 42, 0.26)',
        opacity: 1,
      },
      {
        transformOrigin: 'top left',
        transform: 'translate(0, 0) scale(1, 1)',
        boxShadow: '0 6px 18px rgba(15, 23, 42, 0.12)',
        opacity: 1,
      },
    ],
    {
      duration,
      easing: EASE_OUT_QUINT,
      fill: 'forwards',
    },
  );

  const finish = () => {
    flyer.remove();
    if (preview.isConnected) {
      preview.style.opacity = '';
      preview.classList.remove('preview-settle');
      void preview.offsetWidth;
      preview.classList.add('preview-settle');
    }
  };
  anim.onfinish = finish;
  anim.oncancel = finish;
}

/**
 * Otwiera okno szczegółów (#det) pośrodku ekranu — wyrasta płynnie od małego do dużego
 * prosto ze środka (scale 0.28 -> 1.025 -> 1 na krzywej easeOutQuint z easings.net).
 */
export function animateDetailOpen(panel, _opener, wasHidden) {
  if (!panel) return;
  const scrim = $('#det-scrim');
  const token = ++detAnimToken;
  if (currentDetAnim) {
    currentDetAnim.cancel();
    currentDetAnim = null;
  }
  if (currentScrimAnim) {
    currentScrimAnim.cancel();
    currentScrimAnim = null;
  }
  delete panel.dataset.closing;
  panel.hidden = false;
  if (scrim) scrim.hidden = false;
  if (prefersReducedMotion() || !panel.animate) return;

  if (scrim && wasHidden) {
    currentScrimAnim = scrim.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: 320,
      easing: EASE_OUT_QUINT,
    });
  }

  const keyframes = wasHidden
    ? [
        { opacity: 0, transform: 'translate(-50%, -50%) scale(0.28)' },
        { offset: 0.68, opacity: 1, transform: 'translate(-50%, -50%) scale(1.025)' },
        { offset: 0.86, opacity: 1, transform: 'translate(-50%, -50%) scale(0.996)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      ]
    : [
        { opacity: 0.72, transform: 'translate(-50%, -50%) scale(0.84)' },
        { offset: 0.7, opacity: 1, transform: 'translate(-50%, -50%) scale(1.015)' },
        { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      ];

  const anim = panel.animate(keyframes, {
    duration: wasHidden ? 420 : 300,
    easing: EASE_OUT_QUINT,
  });
  currentDetAnim = anim;
  anim.onfinish = () => {
    if (token === detAnimToken && currentDetAnim === anim) currentDetAnim = null;
  };
}

/** Zamyka okno szczegółów (#det), zmniejszając je płynnie z powrotem do środka ekranu. */
export function animateDetailClose(panel) {
  if (!panel || panel.hidden || panel.dataset.closing === '1') return;
  const scrim = $('#det-scrim');
  const token = ++detAnimToken;
  if (currentDetAnim) {
    currentDetAnim.cancel();
    currentDetAnim = null;
  }
  if (currentScrimAnim) {
    currentScrimAnim.cancel();
    currentScrimAnim = null;
  }
  if (prefersReducedMotion() || !panel.animate) {
    panel.hidden = true;
    if (scrim) scrim.hidden = true;
    return;
  }
  panel.dataset.closing = '1';
  if (scrim && !scrim.hidden) {
    currentScrimAnim = scrim.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: 210,
      easing: EASE_IN_CUBIC,
    });
  }
  const anim = panel.animate(
    [
      { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(0.42)' },
    ],
    { duration: 220, easing: EASE_IN_CUBIC },
  );
  currentDetAnim = anim;
  anim.onfinish = () => {
    if (token === detAnimToken) {
      delete panel.dataset.closing;
      panel.hidden = true;
      if (scrim) scrim.hidden = true;
    }
    if (currentDetAnim === anim) currentDetAnim = null;
  };
}

/**
 * Płynnie podmienia aktywny dzień w mobilnej agendzie bez przewijania strony (przesunięcie kierunkowe,
 * płynna zmiana wysokości kontenera oraz delikatne wejście kart zajęć).
 */
export function animateAgendaTabSwitch(stage, prevPanel, nextPanel, direction) {
  if (!stage || !nextPanel) return;
  const prevState = agendaStageState.get(stage) || { token: 0, animations: [], activePanel: null };
  for (const anim of prevState.animations) anim.cancel();
  const token = prevState.token + 1;
  const stageState = { token, animations: [], activePanel: nextPanel };
  agendaStageState.set(stage, stageState);

  for (const panel of stage.querySelectorAll('.ag-panel')) {
    panel.classList.remove('ag-exiting');
    if (panel !== prevPanel && panel !== nextPanel) panel.hidden = true;
  }

  if (prevPanel === nextPanel || !prevPanel || prefersReducedMotion() || !nextPanel.animate) {
    for (const panel of stage.querySelectorAll('.ag-panel')) panel.hidden = panel !== nextPanel;
    return;
  }

  const prevHeight = stage.offsetHeight;
  prevPanel.hidden = false;
  prevPanel.classList.add('ag-exiting');
  nextPanel.hidden = false;
  const nextHeight = nextPanel.offsetHeight;

  const prevAnim = prevPanel.animate(
    [
      { opacity: 1, transform: 'translateX(0)' },
      { opacity: 0, transform: 'translateX(' + -direction * 20 + 'px)' },
    ],
    { duration: 170, easing: EASE_IN_CUBIC },
  );
  prevAnim.onfinish = () => {
    if (stageState.token === token) {
      prevPanel.hidden = true;
      prevPanel.classList.remove('ag-exiting');
    }
  };
  stageState.animations.push(prevAnim);

  const nextAnim = nextPanel.animate(
    [
      { opacity: 0, transform: 'translateX(' + direction * 22 + 'px)' },
      { opacity: 1, transform: 'translateX(0)' },
    ],
    { duration: 280, easing: EASE_OUT_QUINT },
  );
  stageState.animations.push(nextAnim);

  if (Math.abs(nextHeight - prevHeight) > 2 && stage.animate) {
    const heightAnim = stage.animate(
      [
        { height: prevHeight + 'px', overflow: 'hidden' },
        { height: nextHeight + 'px', overflow: 'hidden' },
      ],
      { duration: 280, easing: EASE_OUT_QUINT },
    );
    stageState.animations.push(heightAnim);
  }

  const items = nextPanel.querySelectorAll('ul > li');
  for (let index = 0; index < Math.min(6, items.length); index++) {
    const item = items[index];
    if (!item.animate) continue;
    const itemAnim = item.animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 230, delay: index * 22, easing: EASE_OUT_QUINT, fill: 'backwards' },
    );
    stageState.animations.push(itemAnim);
  }

  nextAnim.onfinish = () => {
    if (stageState.token === token) {
      prevPanel.hidden = true;
      prevPanel.classList.remove('ag-exiting');
      stageState.animations = [];
    }
  };
}

let roomPickAnim = null;

/**
 * Rozwija albo zwija listę wolnych sal (.room-pick) tak jak pasek #scan: wysokość + przenikanie,
 * przy otwieraniu wiersze budynków wchodzą kolejno. `done` wywoływane po zwinięciu (albo od razu bez animacji).
 */
export function animateRoomPicker(pick, open, done = () => {}) {
  if (roomPickAnim) {
    roomPickAnim.cancel();
    roomPickAnim = null;
  }
  if (!pick || prefersReducedMotion() || !pick.animate) {
    done();
    return;
  }
  const cs = getComputedStyle(pick);
  const full = {
    height: pick.offsetHeight + 'px',
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    opacity: 1,
    transform: 'translateY(0)',
    overflow: 'hidden',
  };
  const empty = {
    height: '0px',
    paddingTop: '0px',
    paddingBottom: '0px',
    opacity: 0,
    transform: 'translateY(-8px)',
    overflow: 'hidden',
  };
  const anim = pick.animate(open ? [empty, full] : [full, empty], {
    duration: open ? 380 : 240,
    easing: open ? EASE_OUT_QUINT : EASE_IN_CUBIC,
  });
  roomPickAnim = anim;
  anim.onfinish = () => {
    if (roomPickAnim === anim) roomPickAnim = null;
    if (!open) done();
  };
  if (!open) return;
  const rows = pick.querySelectorAll('.room-grp');
  for (let index = 0; index < Math.min(8, rows.length); index++) {
    rows[index].animate(
      [
        { opacity: 0, transform: 'translateY(6px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 230, delay: 60 + index * 22, easing: EASE_OUT_QUINT, fill: 'backwards' },
    );
  }
  // smartfon: lista może wyjść poza ekran, więc po rozwinięciu przewiń do niej
  if (window.innerWidth <= 640) {
    anim.addEventListener('finish', () => pick.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  }
}

/**
 * Rozwija albo zwija blok (np. wyjaśnienie „?”): wysokość + przenikanie, jak lista sal, bez kaskady wierszy.
 * Przy otwieraniu element musi być już widoczny; `done` wywoływane po zwinięciu (albo od razu bez animacji).
 */
export function animateCollapse(node, open, done = () => {}) {
  for (const anim of node.getAnimations?.() || []) anim.cancel();
  if (prefersReducedMotion() || !node.animate) {
    done();
    return;
  }
  const cs = getComputedStyle(node);
  const full = {
    height: node.offsetHeight + 'px',
    paddingTop: cs.paddingTop,
    paddingBottom: cs.paddingBottom,
    opacity: 1,
    transform: 'translateY(0)',
    overflow: 'hidden',
  };
  const empty = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, transform: 'translateY(-6px)', overflow: 'hidden' };
  const anim = node.animate(open ? [empty, full] : [full, empty], {
    duration: open ? 320 : 200,
    easing: open ? EASE_OUT_QUINT : EASE_IN_CUBIC,
  });
  if (!open) anim.onfinish = () => done();
}

/**
 * Nagłówek paska po zmianie terminu: tekst wjeżdża od dołu, pigułki „wyskakują” (easeOutBack),
 * zamiast podmieniać się skokiem.
 */
export function animateHeadlineChange(headline) {
  if (!headline || prefersReducedMotion() || !headline.animate) return;
  headline.animate(
    [
      { opacity: 0, transform: 'translateY(6px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ],
    { duration: 260, easing: EASE_OUT_QUINT },
  );
  headline.querySelectorAll('.pill').forEach((pill, index) =>
    pill.animate(
      [
        { opacity: 0, transform: 'scale(.85)' },
        { opacity: 1, transform: 'scale(1)' },
      ],
      { duration: 340, delay: 70 + index * 50, easing: EASE_OUT_BACK, fill: 'backwards' },
    ),
  );
}

/**
 * Płynnie podmienia zawartość wiersza (np. #mdetail, #msources): `mutate` przebudowuje element,
 * a zmiana wysokości, pojawienie się i zniknięcie są animowane zamiast skakać.
 */
export function animateSwap(box, mutate) {
  if (!box || prefersReducedMotion() || !box.animate) {
    mutate();
    return;
  }
  const wasHidden = box.hidden,
    prevHeight = wasHidden ? 0 : box.offsetHeight,
    prevText = box.textContent;
  // kopia starej treści do przenikania (bez listy sal, która zostaje na miejscu, i bez id);
  // gdy poprzednia kopia jeszcze gaśnie, obecna treść nie zdążyła się pokazać: kopii nie robimy
  const ghost = wasHidden || swapGhosts.has(box) ? null : box.cloneNode(true);
  for (const anim of box.getAnimations()) anim.cancel();
  mutate();
  const collapsed = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0, overflow: 'hidden' };
  if (box.hidden) {
    if (wasHidden || prevHeight === 0) return;
    // znikanie: zostaw starą treść widoczną i zwiń ją, dopiero potem ukryj
    box.hidden = false;
    const anim = box.animate([{ height: prevHeight + 'px', opacity: 1, overflow: 'hidden' }, collapsed], {
      duration: SWAP_RESIZE_MS,
      easing: EASE_IN_OUT_CUBIC,
    });
    anim.onfinish = () => (box.hidden = true);
    return;
  }
  const nextHeight = box.offsetHeight;
  if (wasHidden) {
    const cs = getComputedStyle(box);
    box.animate(
      [
        collapsed,
        {
          height: nextHeight + 'px',
          paddingTop: cs.paddingTop,
          paddingBottom: cs.paddingBottom,
          opacity: 1,
          overflow: 'hidden',
        },
      ],
      { duration: SWAP_RESIZE_MS, easing: EASE_IN_OUT_CUBIC },
    );
    return;
  }
  // ta sama linia z nową treścią: stara treść odjeżdża w górę i gaśnie, nowa wjeżdża od dołu (przenikanie)
  if (box.textContent === prevText) return;
  // zmiana wysokości: siatka pod spodem płynnie zjeżdża albo podjeżdża (easeInOutCubic, widać cały ruch);
  // przy rośnięciu nowa treść pojawia się, gdy miejsce już się otwiera, a nie zanim
  const resized = Math.abs(nextHeight - prevHeight) > 2;
  if (resized) {
    box.animate(
      [
        { height: prevHeight + 'px', overflow: 'hidden' },
        { height: nextHeight + 'px', overflow: 'hidden' },
      ],
      { duration: SWAP_RESIZE_MS, easing: EASE_IN_OUT_CUBIC },
    );
  }
  const enterDelay = resized && nextHeight > prevHeight ? SWAP_RESIZE_MS * 0.45 : SWAP_OUT_MS;
  // nowa treść wjeżdża element po elemencie; lista sal (.room-pick) zostaje nieruchoma
  for (const child of box.children) {
    if (child.classList.contains('room-pick')) continue;
    child.animate(
      [
        { opacity: 0, transform: 'translateY(5px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 240, delay: enterDelay, easing: EASE_OUT_QUINT, fill: 'backwards' },
    );
  }
  if (!ghost || box.offsetParent === null) return;
  ghost.removeAttribute('id');
  for (const node of ghost.querySelectorAll('[id]')) node.removeAttribute('id');
  for (const node of ghost.querySelectorAll('.room-pick')) node.remove();
  ghost.setAttribute('aria-hidden', 'true');
  ghost.inert = true;
  Object.assign(ghost.style, {
    position: 'absolute',
    left: box.offsetLeft + 'px',
    top: box.offsetTop + 'px',
    width: box.offsetWidth + 'px',
    margin: '0',
    pointerEvents: 'none',
  });
  box.after(ghost);
  swapGhosts.set(box, ghost);
  const out = ghost.animate(
    [
      { opacity: 1, transform: 'translateY(0)' },
      { opacity: 0, transform: 'translateY(-5px)' },
    ],
    { duration: SWAP_OUT_MS, easing: EASE_IN_CUBIC, fill: 'forwards' },
  );
  out.onfinish = () => {
    ghost.remove();
    if (swapGhosts.get(box) === ghost) swapGhosts.delete(box);
  };
}

const swapGhosts = new WeakMap();
// najpierw stara treść znika w całości (SWAP_OUT_MS), dopiero potem wjeżdża nowa — bez nakładania się
const SWAP_OUT_MS = 140;
