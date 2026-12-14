/* Validates rewritten TTS texts for Lida ru/en narration. */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA = path.join(ROOT, 'data');
const TEXTS = path.join(ROOT, 'tools', 'tts-texts');
let problems = 0;
const fail = (...args) => { problems++; console.log('PROBLEM', ...args); };

for (const lang of ['ru', 'en']) {
  for (const source of ['sights', 'enterprises', 'people']) {
    const items = JSON.parse(fs.readFileSync(path.join(DATA, `${source}.${lang}.json`), 'utf8'));
    for (const item of items) {
      const file = path.join(TEXTS, lang, `${item.id}.txt`);
      if (!fs.existsSync(file)) { fail(lang, item.id, 'missing text'); continue; }
      const text = fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
      if (!text.trim()) fail(lang, item.id, 'empty');
      if (/\d/.test(text)) fail(lang, item.id, 'contains digits', text.match(/\d+/g)?.slice(0, 5).join(','));
      if (/[ \t]{2,}/.test(text)) fail(lang, item.id, 'double spaces');
      if (lang === 'en' && /\b(?:St\.|USA|USSR|World War II)\b/.test(text)) fail(lang, item.id, 'unexpanded abbreviation');
    }
  }
}

console.log(problems ? problems + ' PROBLEMS' : 'TTS TEXTS NORMALIZED');
process.exit(problems ? 1 : 0);
