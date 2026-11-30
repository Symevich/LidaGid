import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const app = fs.readFileSync(path.join(ROOT, 'js/app.js'), 'utf8');
const i18n = fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8');

const keys = [...new Set([...app.matchAll(/I18N\.t\('([^']+)'/g)].map(m => m[1]))];
const missing = keys.filter(k => !new RegExp('\\b' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':').test(i18n));
console.log('keys used:', keys.length);
console.log('missing:', missing);

const declared = [...new Set([...i18n.matchAll(/^\s{6}([a-zA-Z0-9_]+):/gm)].map(m => m[1]))];
const counts = {};
for (const k of declared) {
  counts[k] = (i18n.match(new RegExp('^\\s{6}' + k + ':', 'gm')) || []).length;
}
const bad = Object.entries(counts).filter(([, n]) => n !== 3);
console.log('declared keys:', declared.length);
console.log('not three times:', bad);
