// Run before stylesheets so the first paint already uses the saved appearance.
(() => {
  const root = document.documentElement;
  const shared = 'schaltbase.ui.theme';
  let key = shared;
  try {
    const snapshot = document.getElementById('schaltbase-session');
    const id = snapshot && JSON.parse(snapshot.textContent).user.id;
    if (id) key += '.user.' + id;
  } catch { /* The account module handles invalid sessions. */ }
  const paperKey = key + '.paper';
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const read = name => {
    try { return localStorage.getItem(name); } catch { return null; }
  };
  const valid = (value, fallback) => ['light','dark'].includes(value) ? value : fallback;
  const savedTheme = () => valid(read(key) ?? read(shared), 'system');
  const savedPaper = () => valid(read(paperKey), 'auto');
  let mode = savedTheme(), paper = savedPaper();
  const triggers = [];
  const currentTheme = () => mode === 'system' ? (system.matches ? 'dark' : 'light') : mode;
  const currentPaper = theme => paper === 'auto' ? theme : paper;
  function apply() {
    const theme = currentTheme();
    const changed = root.dataset.theme !== theme;
    root.dataset.theme = theme;
    root.dataset.paper = currentPaper(theme);
    for (const button of triggers) button.dataset.mode = mode;
    if (changed) document.dispatchEvent(new CustomEvent('schaltbase-themechange', {detail:theme}));
  }
  // Paint the saved colours synchronously, including on back/forward navigation.
  apply();
  let activeFade;
  function changeAppearance() {
    const theme = currentTheme();
    const sheetOnly = theme === root.dataset.theme;
    const sheet = sheetOnly ? document.getElementById('paper') : null;
    if (document.visibilityState !== 'visible' ||
        (sheetOnly && (currentPaper(theme) === root.dataset.paper || !sheet?.getClientRects().length)) ||
        window.matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();

    // One crossfade also covers gradients, canvas rulers and large SVG plans.
    // Always read the latest selection in apply() if several changes overlap.
    let finished;
    if (document.startViewTransition) {
      root.dataset.themeMotion = 'fade';
      const fade = document.startViewTransition(apply);
      fade.ready.catch(() => {}); // A second selection can skip this transition.
      finished = fade.finished;
    } else {
      root.dataset.themeMotion = 'colors';
      apply();
      // Follow the actual CSS timing even when the first frame is slow.
      const animations = (sheet || root).getAnimations?.().filter(a => a.transitionProperty);
      finished = animations?.length ? Promise.allSettled(animations.map(a => a.finished))
                                    : new Promise(resolve => setTimeout(resolve, 300));
    }
    activeFade = finished;
    finished.then(() => {
      if (activeFade !== finished) return;
      activeFade = null;
      delete root.dataset.themeMotion;
    });
  }
  system.addEventListener('change', changeAppearance);
  function restore(render) {
    mode = savedTheme();
    paper = savedPaper();
    render();
    sync();
  }
  window.addEventListener('storage', e => {
    if ([null, shared, key, paperKey].includes(e.key)) restore(changeAppearance);
  });
  window.addEventListener('pageshow', e => { if (e.persisted) restore(apply); });

  const icons = {
    light:'<circle cx="12" cy="12" r="4"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2.3 2.3m11.4 11.4L20 20M4 20l2.3-2.3M17.7 6.3L20 4"/>',
    dark:'<path d="M21.2 14.1A9.5 9.5 0 0 1 9.9 2.8a9.5 9.5 0 1 0 11.3 11.3Z"/>',
    system:'<rect x="2" y="3.5" width="20" height="14" rx="2"/><path d="M12 18v3m-4 0h8"/>',
    auto:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/><path fill="currentColor" d="M12 4h7v16h-7z"/>'
  };
  const icon = name => `<svg aria-hidden="true" class="mode-${name}" viewBox="0 0 24 24">${icons[name]}</svg>`;
  // Same labels for the public header, the workspace and both CAD headers.
  const labels = {
    de:['Darstellung','Hell','Dunkel','Systemeinstellung','Zeichenfläche','Wie Oberfläche'],
    fr:['Apparence','Clair','Sombre','Selon le système','Zone de dessin','Comme l’interface'],
    it:['Aspetto','Chiaro','Scuro','Come il sistema','Area di disegno','Come l’interfaccia'],
    en:['Appearance','Light','Dark','System setting','Drawing area','Match interface']
  };
  let panel, opener;
  function sync() {
    if (!panel) return;
    const text = labels[root.lang.split('-')[0]] || labels.de;
    for (const button of triggers) {
      button.title = text[0];
      button.setAttribute('aria-label', text[0]);
    }
    panel.setAttribute('aria-label', text[0]);
    for (const el of panel.querySelectorAll('[data-label-index]')) el.textContent = text[el.dataset.labelIndex];
    for (const option of panel.querySelectorAll('input')) {
      option.checked = option.value === (option.name === 'sb-paper' ? paper : mode);
    }
  }
  function close(focus) {
    if (!opener) return;
    const previous = opener;
    opener = null;
    panel.hidden = true;
    previous.setAttribute('aria-expanded','false');
    if (focus) previous.focus({preventScroll:true});
  }
  function position() {
    if (!opener) return;
    if (!opener.getClientRects().length) return close(false);
    const box = opener.getBoundingClientRect();
    panel.style.left = Math.max(8, Math.min(innerWidth - panel.offsetWidth - 8, box.right - panel.offsetWidth)) + 'px';
    const below = box.bottom + 7;
    const above = box.top - panel.offsetHeight - 7;
    const top = below + panel.offsetHeight + 8 > innerHeight && above >= 8 ? above : below;
    panel.style.top = Math.max(8, Math.min(innerHeight - panel.offsetHeight - 8, top)) + 'px';
  }
  function show(button) {
    if (opener === button) return close(true);
    close(false);
    opener = button;
    button.setAttribute('aria-expanded','true');
    panel.hidden = false;
    position();
    panel.querySelector('input:checked').focus({preventScroll:true});
  }
  function group(name, title, last) {
    const options = [['light',1],['dark',2],last];
    return `<fieldset><legend data-label-index="${title}"></legend>${options.map(([value,index]) =>
      `<label><input type="radio" name="${name}" value="${value}">${icon(value)}<span data-label-index="${index}"></span></label>`
    ).join('')}</fieldset>`;
  }
  document.addEventListener('DOMContentLoaded', () => {
    panel = document.createElement('div');
    panel.id = 'sb-appearance';
    panel.setAttribute('role','dialog');
    panel.translate = false;
    panel.hidden = true;
    panel.innerHTML = group('sb-theme',0,['system',3]);
    if (document.body.classList.contains('suite-cad')) panel.innerHTML += group('sb-paper',4,['auto',5]);
    document.body.append(panel);
    for (const picker of document.querySelectorAll('.sb-language')) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'sb-theme';
      button.translate = false;
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-expanded','false');
      button.setAttribute('aria-controls',panel.id);
      button.innerHTML = ['light','dark','system'].map(icon).join('');
      button.dataset.mode = mode;
      button.addEventListener('click', () => show(button));
      picker.after(button);
      triggers.push(button);
    }
    sync();
    document.addEventListener('schaltbase-languagechange',sync);
    panel.addEventListener('change', e => {
      const input = e.target;
      const sheet = input.name === 'sb-paper';
      if (sheet) paper = input.value;
      else mode = input.value;
      try { localStorage.setItem(sheet ? paperKey : key, input.value); } catch { /* Session-only selection. */ }
      changeAppearance();
      sync();
    });
    panel.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); close(true); }
    });
    const outside = e => {
      if (opener && !panel.contains(e.target) && !opener.contains(e.target)) close(false);
    };
    document.addEventListener('pointerdown',outside,true);
    document.addEventListener('focusin',outside);
    window.addEventListener('resize',position);
    window.addEventListener('scroll',position,{passive:true});
  }, {once:true});
})();
