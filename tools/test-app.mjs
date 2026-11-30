/* Smoke test for the LidaGid SPA: DOM, routing, data and share modal.
   Run: node tools/smoke.mjs */
import fs from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';

const ROOT = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const noScripts = html
  .replace(/<script[\s\S]*?<\/script>/gi, '')
  .replace(/<link[^>]+>/gi, '');

const dom = new JSDOM(noScripts, {
  url: 'http://localhost/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});

const { window } = dom;
const { document } = window;

window.fetch = async (url) => {
  const file = String(url).replace(/^\.\//, '').replace(/^\/+/, '');
  const full = path.join(ROOT, file);
  try {
    const text = fs.readFileSync(full, 'utf8');
    return { ok: true, status: 200, json: async () => JSON.parse(text) };
  } catch (e) {
    return { ok: false, status: 404, json: async () => ({}) };
  }
};

window.IntersectionObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

function wait(ms = 40) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function go(hash) {
  window.location.hash = hash;
  await wait(60);
}

let failures = 0;
function check(name, condition, detail) {
  if (condition) {
    console.log('OK   ' + name);
  } else {
    failures++;
    console.log('FAIL ' + name + (detail ? '  [' + detail + ']' : ''));
  }
}

const vendor = fs.readFileSync(path.join(ROOT, 'js/vendor/qrcode.js'), 'utf8');
const i18n = fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
window.eval(vendor + '\n' + i18n + '\n' + app);
await wait(120);
if (!document.querySelector('.topbar')) {
  document.dispatchEvent(new window.Event('DOMContentLoaded'));
  await wait(120);
}

check('shell builds the top bar', !!document.querySelector('.topbar'));
check('shell builds the bottom navigation', document.querySelectorAll('.bottomnav__item').length === 5);
check('home has three category cards', document.querySelectorAll('.category-card').length === 3);
check('home counts sights', (document.querySelector('[data-count="sights"]') || {}).textContent?.includes('8'));
check('home counts enterprises', (document.querySelector('[data-count="enterprises"]') || {}).textContent?.includes('6'));
check('home counts people', (document.querySelector('[data-count="people"]') || {}).textContent?.includes('7'));
check('home hides the map without Leaflet', document.getElementById('homeMap')?.hidden === true);
check('home has a map CTA', !!document.querySelector('.home-map__cta'));

await go('#/sights');
check('sights section title', document.querySelector('.section-hero__title')?.textContent.includes('Славутасці'));
check('sights section has a feature card', document.querySelectorAll('.feature-card').length === 1);
check('sights section has seven cards', document.querySelectorAll('.sight-card').length === 7);
check('sights card links to the object', document.querySelector('.sight-card')?.getAttribute('href')?.startsWith('#/object/sights/'));
check('top bar marks sights active', document.getElementById('navSights')?.getAttribute('aria-current') === 'page');

await go('#/enterprises');
check('enterprises section title', document.querySelector('.section-hero__title')?.textContent.includes('Прадпрыемствы'));
check('enterprises section has five cards', document.querySelectorAll('.sight-card').length === 5);

await go('#/people');
check('people section title', document.querySelector('.section-hero__title')?.textContent.includes('Вядомыя людзі'));
check('people section has six cards', document.querySelectorAll('.sight-card').length === 6);

await go('#/object/people/hedymin');
check('object page title', document.querySelector('.hero__title')?.textContent === 'Гедымін');
check('object page has a source chip', document.querySelector('.hero__chip')?.textContent.includes('Чалавек'));
check('object page has an audio player', !!document.querySelector('.audio-player:not([hidden])'));
check('object page has an article', document.querySelector('.article')?.textContent.includes('Гедымін'));
check('object page has a quiz', !!document.querySelector('.quiz'));
check('object page has a mini map', !!document.getElementById('miniMap'));
check('share button appears on an object page', document.getElementById('shareButton')?.hidden === false);

document.getElementById('shareButton').click();
await wait(40);
check('share modal opens', document.getElementById('shareButton')?.getAttribute('aria-expanded') === 'true');
check('share modal has a QR code', !!document.querySelector('.share-modal__qr svg'));
check('share modal lists seven targets', document.querySelectorAll('.share-social').length === 7);
document.querySelector('.share-modal__close').click();
await wait(20);
check('share modal closes', document.getElementById('shareButton')?.getAttribute('aria-expanded') === 'false');

await go('#/map');
check('map degrades to a list without Leaflet', !!document.querySelector('.mapscreen__fallback'));
check('map fallback lists all objects', document.querySelectorAll('#mapFallbackList a').length === 21);

await go('#/object/sights/lidski-zamak');
check('sight object page works', document.querySelector('.hero__title')?.textContent === 'Лідскі замак');
check('sight page audio path is fixed', document.querySelector('audio source')?.getAttribute('src') === './assets/audio/be/lidski-zamak.be.mp3');

await go('#/unknown');
check('unknown route falls back home', document.querySelectorAll('.category-card').length === 3);

console.log(failures ? `\n${failures} FAILED` : '\nALL SMOKE CHECKS PASSED');
process.exit(failures ? 1 : 0);
