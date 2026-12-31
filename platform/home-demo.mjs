import {railLength, railQuantity, standardRails} from './workshop-model.mjs';

// Public, silent illustrative walkthroughs. No customer APIs or project writes.
const $ = id => document.getElementById(id);
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const clips = [...document.querySelectorAll('[data-clip]')].map(el => ({
  el, stepMs: Number(el.dataset.stepMs) || 4000, frames: [...el.querySelectorAll('[data-frame]')], elapsed: 0, index: -1, visible: false, paused: false,
}));
const tabs = [...document.querySelectorAll('[data-demo]')];
const animated = tabs.filter(tab => $('clip-' + tab.dataset.demo));
let selected = tabs.find(tab => tab.getAttribute('aria-selected') === 'true').dataset.demo, globalPaused = reducedMotion.matches, frameId = 0, lastTime = 0;
const active = () => clips.find(c => c.el.id === 'clip-' + selected);
const running = c => c.visible && c === active() && !c.paused && !globalPaused && !document.hidden;
const seconds = ms => '0:' + String(Math.floor(ms / 1000)).padStart(2, '0');
function draw(c) {
  const index = Math.min(c.frames.length - 1, Math.floor(c.elapsed / c.stepMs));
  if (c.index !== index) {
    c.index = index;
    c.frames.forEach((f, i) => {f.hidden = i !== index;});
    if (c === active()) for (const step of document.querySelectorAll('[data-step]')) {
      if (Number(step.dataset.step) === index) step.setAttribute('aria-current', 'step');
      else step.removeAttribute('aria-current');
    }
  }
  if (c === active()) {
    const duration = c.frames.length * c.stepMs;
    $('demo-progress').max = duration; $('demo-progress').value = c.elapsed;
    const time = `${seconds(c.elapsed)} / ${seconds(duration)}`;
    if ($('demo-time').textContent !== time) {
      $('demo-progress').setAttribute('aria-valuetext', `${Math.floor(c.elapsed / 1000)} von ${duration / 1000} Sekunden`);
      $('demo-time').textContent = time;
    }
  }
}
function sync() {
  for (const c of clips) {
    c.el.classList.toggle('is-playing', running(c));
    c.el.classList.toggle('is-still', !!c.still);
  }
  const paused = !active() || active().paused || globalPaused;
  $('demo-play').textContent = paused ? 'Abspielen' : 'Pause';
  $('demo-play').setAttribute('aria-label', paused ? 'Demo abspielen' : 'Demo pausieren');
  if (clips.some(running) && !frameId) {lastTime = performance.now(); frameId = requestAnimationFrame(tick);}
  else if (!clips.some(running) && frameId) {cancelAnimationFrame(frameId); frameId = 0;}
}
function tick(now) {
  frameId = 0;
  const delta = Math.max(0, Math.min(250, now - lastTime)); lastTime = now;
  let nextTour = false;
  for (const c of clips) if (running(c)) {
    const duration = c.frames.length * c.stepMs;
    c.elapsed += delta;
    if (c.elapsed >= duration) {
      c.elapsed %= duration;
      if (c === active() && $('demo-cycle').checked) nextTour = true;
    }
    draw(c);
  }
  if (nextTour) select(animated[(animated.findIndex(t => t.dataset.demo === selected) + 1) % animated.length].dataset.demo);
  if (!frameId && clips.some(running)) frameId = requestAnimationFrame(tick);
}
function updateLabel() {
  const label = tabs.find(t => t.dataset.demo === selected).textContent;
  $('demo-window-title').textContent = label;
  $('demo-kicker').textContent = label;
}
document.addEventListener('schaltbase-languagechange', updateLabel);
function select(name, manual = false) {
  selected = name;
  if (manual) $('demo-cycle').checked = false;
  for (const tab of tabs) {
    const chosen = tab.dataset.demo === name;
    tab.setAttribute('aria-selected', String(chosen)); tab.tabIndex = chosen ? 0 : -1;
    $('panel-' + tab.dataset.demo).hidden = !chosen;
  }
  const panel = $('panel-' + name), c = active();
  updateLabel();
  $('demo-title').textContent = panel.dataset.title;
  $('demo-description').textContent = panel.dataset.description;
  const slug = {planning:'einsatzplanung',orders:'auftraege',inventory:'lager',offers:'offerten',together:'dispo',pdf:'dispo',schema:'schema',dispo:'dispo',rails:'schienenrechner'}[name];
  $('demo-detail').href = '/produkte/' + slug + '.html';
  $('demo-detail').textContent = 'Funktionen entdecken';
  document.querySelector('[data-demo-controls]').hidden = !c;
  document.querySelector('.cycle-choice').hidden = !c;
  $('demo-steps').hidden = !c;
  $('sample-hint').hidden = !!c;
  if (!c) return sync();
  c.elapsed = 0;
  c.index = -1;
  $('demo-steps').replaceChildren(...c.frames.map((f, i) => {
    const li = document.createElement('li'), button = document.createElement('button'), number = document.createElement('span'), content = document.createElement('div'), title = document.createElement('strong'), detail = document.createElement('small');
    button.type = 'button'; button.dataset.step = i; number.textContent = String(i + 1).padStart(2, '0'); title.textContent = f.dataset.caption; detail.textContent = f.dataset.detail;
    content.append(title, detail); button.append(number, content); li.append(button);
    button.onclick = () => {
      showStep(c, i);
      if (matchMedia('(max-width:970px)').matches) $('demo-player').scrollIntoView({behavior:reducedMotion.matches?'auto':'smooth',block:'start'});
    };
    return li;
  }));
  draw(c); sync();
}
function showStep(clip, index) {
  clip.paused = true;
  clip.still = true;
  $('demo-cycle').checked = false;
  clip.elapsed = index * clip.stepMs;
  draw(clip);
  sync();
}
for (const button of document.querySelectorAll('[data-cad-next]')) {
  button.addEventListener('focus', () => {
    const clip = active();
    clip.paused = true;
    sync();
  });
  button.addEventListener('click', () => {
    const clip = active();
    showStep(clip, clip.index + 1);
    // Keep keyboard focus in the clip after its previous frame becomes hidden.
    const next = clip.frames[clip.index].querySelector('[data-cad-next]') || $('demo-play');
    next.focus({preventScroll: true});
  });
}
for (const link of document.querySelectorAll('[data-show-demo]')) {
  link.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    select(link.dataset.showDemo, true);
    if (link.dataset.showFrame) {
      const clip = active();
      const index = clip?.frames.findIndex(frame => frame.dataset.frame === link.dataset.showFrame);
      if (index >= 0) showStep(clip, index);
    }
  });
}
for (const tab of tabs) {
  tab.onclick = () => select(tab.dataset.demo, true);
  tab.onkeydown = e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    const i = tabs.indexOf(tab), next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1 : (i + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
    select(tabs[next].dataset.demo, true); tabs[next].focus();
  };
}
function toggle(c) {
  if (globalPaused || c.paused) {globalPaused = false; c.paused = false; c.still = false;} else c.paused = true;
  sync();
}
$('demo-play').onclick = () => toggle(active());
$('demo-restart').onclick = () => {const c = active(); c.elapsed = 0; c.index = -1; draw(c); sync();};
$('demo-progress').oninput = e => {const c = active(); c.paused = true; c.still = true; $('demo-cycle').checked = false; c.elapsed = Number(e.target.value); draw(c); sync();};
document.addEventListener('visibilitychange', sync);
reducedMotion.addEventListener('change', e => {globalPaused = e.matches; sync();});
const observer = new IntersectionObserver(entries => {
  for (const entry of entries) {const c = clips.find(c => c.el === entry.target); c.visible = entry.isIntersecting;}
  sync();
}, {threshold: 0});
for (const c of clips) observer.observe(c.el);
function followDemoLink() {
  if (location.hash !== '#schienen-demo') return;
  select('rails', true);
  $('demo').scrollIntoView();
}
select(selected);
followDemoLink();
window.addEventListener('hashchange', followDemoLink);

// Search only the sample projects and public product links on this page.
const search = $('example-search');
const results = document.querySelector('.preview-results');
function filterExamples() {
  const term = search.value.trim().toLocaleLowerCase();
  document.querySelector('.preview-body').hidden = !!term;
  results.hidden = !term;
  if (!term) return;
  for (const link of results.querySelectorAll('a')) link.hidden = !link.textContent.toLocaleLowerCase().includes(term);
  results.querySelector('[role=status]').hidden = !!results.querySelector('a:not([hidden])');
  results.scrollTop = 0;
}
search.addEventListener('input', filterExamples);
search.addEventListener('keydown', event => {
  if (event.key === 'Enter' && !results.hidden) results.querySelector('a:not([hidden])')?.click();
});
document.addEventListener('schaltbase-languagechange', filterExamples);
filterExamples();

// This uses the same standard profile, deductions and validation as the tool.
// No saved company settings or order data are read or written.
const defaults = {side:2, 'top-rail':1, 'bottom-rail':1, din:5, 'din-terminals':2};
const width = $('sample-width'), height = $('sample-height');
const labels = {side:'Seitenprofil', 'top-rail':'Schiene oben', 'bottom-rail':'Schiene unten', din:'DIN-Schiene', 'din-terminals':'DIN Klemmen'};
const rows = standardRails.filter(row => Object.hasOwn(defaults,row.id)).map(row => {
  const tr = $('sample-rows').insertRow();
  const name = document.createElement('th');
  name.scope = 'row';
  name.textContent = labels[row.id];
  tr.append(name);
  const qty = document.createElement('input');
  qty.inputMode = 'numeric';
  qty.maxLength = 5;
  qty.setAttribute('aria-label',name.textContent);
  tr.insertCell().append(qty);
  return {row,qty,length:tr.insertCell(),total:tr.insertCell()};
});
function calculate() {
  const dimensions = {w:railQuantity(width.value), h:railQuantity(height.value)};
  const validWidth = dimensions.w > 40, validHeight = dimensions.h > 40;
  width.setAttribute('aria-invalid', String(!validWidth));
  height.setAttribute('aria-invalid', String(!validHeight));
  let sum = 0, error = '';
  if (!validWidth || !validHeight) error = 'Breite und Höhe müssen ganze Millimeter über 40 sein.';
  const format = n => n.toLocaleString(document.documentElement.lang);
  for (const {row,qty,length,total} of rows) {
    const count = railQuantity(qty.value);
    const mm = railLength(row,dimensions);
    const valid = row.dimension === 'w' ? validWidth : validHeight;
    qty.setAttribute('aria-invalid', String(count === null));
    if (count === null) error = 'Stückzahlen müssen ganze Zahlen ab 0 sein.';
    length.textContent = valid ? format(mm) : '–';
    total.textContent = valid && count !== null ? format(count * mm) : '–';
    if (count) sum += count * mm;
  }
  $('sample-total').textContent = error ? '–' : format(sum / 1000) + ' m';
  $('sample-error').textContent = error;
}
function resetExample() {
  width.value = '800';
  height.value = '1200';
  for (const {row,qty} of rows) qty.value = defaults[row.id];
  calculate();
}
$('panel-rails').addEventListener('input',calculate);
$('sample-reset').onclick = resetExample;
document.addEventListener('schaltbase-languagechange',calculate);
resetExample();
