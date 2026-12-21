import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const script = source('ui/theme.js');
const shared = 'schaltbase.ui.theme';
const personal = shared + '.user.member';

// Run the synchronous initialisation before the DOM and the user menu are ready.
function start({user, saved = {}, dark = false, blocked = false} = {}) {
  const dataset = {}, listeners = {}, changes = [];
  const media = {matches:dark, addEventListener(type,fn) { listeners[type] = fn; }};
  runInNewContext(script, {
    document: {
      documentElement:{dataset},
      getElementById(id) {
        if (id === 'schaltbase-session' && user) return {textContent:JSON.stringify({user:{id:user}})};
        return null;
      },
      dispatchEvent(event) { changes.push(event.detail); },
      addEventListener() {}
    },
    window: {
      matchMedia(query) { assert.equal(query, '(prefers-color-scheme: dark)'); return media; },
      addEventListener(type,fn) { listeners[type] = fn; }
    },
    localStorage: {getItem(key) {
      if (blocked) throw Error('storage disabled');
      return saved[key] ?? null;
    }},
    CustomEvent: class {
      constructor(type, {detail}) { assert.equal(type, 'schaltbase-themechange'); this.detail = detail; }
    }
  });
  return {dataset, changes, listeners, system(value) { media.matches = value; listeners.change(); }};
}

test('the first paint follows the OS until a manual appearance is chosen', () => {
  const {dataset, system, changes} = start();
  assert.deepEqual(dataset, {theme:'light', paper:'light'});
  system(true);
  assert.deepEqual(dataset, {theme:'dark', paper:'dark'});
  system(true);
  assert.deepEqual(changes, ['light', 'dark']);
  const fixed = start({saved:{[shared]:'light'}, dark:true});
  fixed.system(false);
  fixed.system(true);
  assert.deepEqual(fixed.dataset, {theme:'light', paper:'light'});
});

test('personal preferences and drawing areas stay separate from the public setting and other accounts', () => {
  const saved = {[shared]:'dark', [personal]:'system', [personal + '.paper']:'dark'};
  const member = start({saved, user:'member'});
  assert.deepEqual(member.dataset, {theme:'light', paper:'dark'});
  assert.deepEqual(start({saved}).dataset, {theme:'dark', paper:'dark'});
  assert.deepEqual(start({saved, user:'other'}).dataset, {theme:'dark', paper:'dark'});
  saved[personal] = 'dark';
  saved[personal + '.paper'] = 'light';
  member.listeners.storage({key:personal});
  assert.deepEqual(member.dataset, {theme:'dark', paper:'light'});
  member.system(true);
  assert.equal(member.dataset.paper, 'light');
  saved[personal + '.paper'] = 'auto';
  member.listeners.storage({key:personal + '.paper'});
  assert.equal(member.dataset.paper, 'dark');
  saved[personal] = 'light';
  member.listeners.pageshow({persisted:true});
  assert.deepEqual(member.dataset, {theme:'light', paper:'light'});
});

test('blocked or invalid storage safely falls back to system colours', () => {
  for (const opts of [{blocked:true}, {saved:{[shared]:'unknown', [shared + '.paper']:'invalid'}}]) {
    const {dataset,system} = start({...opts, dark:true});
    assert.deepEqual(dataset, {theme:'dark', paper:'dark'});
    system(false);
    assert.deepEqual(dataset, {theme:'light', paper:'light'});
  }
});

test('all enabled pages load the appearance before their styles and both assets are cached', () => {
  for (const dir of ['', 'produkte/']) {
    for (const file of readdirSync(new URL('../' + dir, import.meta.url))) {
      if (!file.endsWith('.html') || file === 'waermeberechnung.html') continue;
      const html = source(dir + file);
      const prefix = dir ? '../' : '';
      const scriptIndex = html.indexOf('src="' + prefix + 'ui/theme.js"');
      const styleIndex = html.indexOf('href="' + prefix + 'ui/theme.css"');
      assert.ok(scriptIndex > 0 && scriptIndex < styleIndex && styleIndex < html.indexOf('</head>'), dir + file);
      assert.doesNotMatch(html.slice(0, scriptIndex), /<style\b|rel="stylesheet"/i, dir + file);
    }
  }
  const cache = source('sw.js');
  for (const ext of ['css', 'js']) assert.ok(cache.includes('./ui/theme.' + ext));
});
