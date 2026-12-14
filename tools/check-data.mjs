/* Temporary: cross-language consistency check of the data files. */
import fs from 'node:fs';
import path from 'node:path';

const DATA = path.resolve(import.meta.dirname, '..', 'data');
const load = (f) => JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8'));

let problems = 0;
const fail = (...args) => { problems++; console.log('PROBLEM', ...args); };

/* A recording lives in the folder of its own language and repeats that code
   in its name — "…/assets/audio/be/<id>.be.mp3" versus
   "…/assets/audio/ru/<id>.ru.mp3" — so a Belarusian file can never quietly
   serve the ru/en locales, and stays recognisable away from its folder. MP3 is
   the only shipped format, so an OGG reference would not play and is
   rejected. */
const audioPath = (lang, id) => `../assets/audio/${lang}/${id}.${lang}.mp3`;

for (const source of ['sights', 'enterprises', 'people']) {
  const be = load(source + '.json');
  for (const lang of ['ru', 'en']) {
    const other = load(source + '.' + lang + '.json');
    if (be.length !== other.length) fail(source, lang, 'length', be.length, other.length);
    be.forEach((o, i) => {
      const p = other[i];
      if (!p || p.id !== o.id) { fail(source, lang, o.id, 'id mismatch'); return; }
      /* "gallery" holds the extra carousel photos, so it has to stay
         identical across languages exactly like "image" does. */
      for (const key of ['image', 'gallery', 'lat', 'lng']) {
        if (JSON.stringify(o[key]) !== JSON.stringify(p[key])) fail(source, lang, o.id, key, o[key], p[key]);
      }
      /* Audio is locale-specific: each language may point at its own
         recording, and a language without a translated recording simply omits
         the field so the object page shows no player at all. The path is
         checked exactly — both folder and language code — because a copy-paste
         slip once handed one sight the narration of another and nothing caught
         it. */
      if (p.audio && p.audio !== audioPath(lang, p.id)) {
        fail(source, lang, o.id, 'audio path is not ' + audioPath(lang, p.id), p.audio);
      }
      if (!p.quiz) { fail(source, lang, o.id, 'quiz missing'); return; }
      if (o.quiz.correctIndex !== p.quiz.correctIndex) fail(source, lang, o.id, 'correctIndex');
      if (o.quiz.options.length !== p.quiz.options.length) fail(source, lang, o.id, 'option count');
      if (lang !== 'be' && o.quiz.question === p.quiz.question) fail(source, lang, o.id, 'question not translated');
      if (lang !== 'be' && o.quiz.explanation === p.quiz.explanation) fail(source, lang, o.id, 'explanation not translated');
      for (const opt of p.quiz.options) {
        if (typeof opt !== 'string' || !opt.trim()) fail(source, lang, o.id, 'empty option');
      }
    });
  }

  /* The Belarusian original is checked as well: it is the file the
     translations must not borrow, so a typo in its own path would otherwise
     never be noticed. */
  be.forEach((o) => {
    if (o.audio && o.audio !== audioPath('be', o.id)) {
      fail(source, 'be', o.id, 'audio path is not ' + audioPath('be', o.id), o.audio);
    }
  });

  /* extra carousel photos: checked once, they are language-independent */
  be.forEach((o) => {
    if (o.gallery === undefined) return;
    if (!Array.isArray(o.gallery) || !o.gallery.length) {
      fail(source, 'be', o.id, 'gallery must be a non-empty array');
      return;
    }
    o.gallery.forEach((g) => {
      if (typeof g !== 'string' || !g.trim()) fail(source, 'be', o.id, 'bad gallery path', g);
    });
  });
}

/* ── Routes: three languages, same geometry, valid stops, complete audio ── */
const routeFiles = { be: 'routes.json', ru: 'routes.ru.json', en: 'routes.en.json' };
const routeLangs = Object.fromEntries(Object.entries(routeFiles).map(([lang, file]) => [lang, load(file)]));
const sourceItems = Object.fromEntries(['sights', 'enterprises', 'people'].map((source) => [source, load(source + '.json')]));
routeLangs.be.forEach((route) => {
  const baseStops = route.stops || [];
  if (!route.id || !route.title || !baseStops.length) fail('route', route.id, 'empty route');
  if (!Array.isArray(baseStops) || baseStops.length < 2) fail('route', route.id, 'too few stops');
  let legSum = 0;
  for (const stop of baseStops) {
    if (!sourceItems[stop.source]) fail('route', route.id, 'unknown source', stop.source);
    else if (!sourceItems[stop.source].some((item) => item.id === stop.id)) {
      fail('route', route.id, 'unknown stop', stop.source + '/' + stop.id);
    }
    legSum += Number(stop.leg_m) || 0;
  }
  if (route.return_leg) legSum += Number(route.return_leg.leg_m) || 0;
  if (route.distance_m && legSum !== route.distance_m) {
    fail('route', route.id, 'legs do not add up to distance_m', legSum, route.distance_m);
  }
  for (const lang of ['ru', 'en']) {
    const other = (routeLangs[lang] || []).find((r) => r.id === route.id);
    if (!other) { fail('route', lang, route.id, 'missing'); continue; }
    if (other.stops.length !== baseStops.length) fail('route', lang, route.id, 'stop count');
    baseStops.forEach((stop, i) => {
      const s = other.stops[i];
      if (!s) { fail('route', lang, route.id, 'missing stop', i); return; }
      if (s.source !== stop.source || s.id !== stop.id || s.leg_m !== stop.leg_m || s.leg_min !== stop.leg_min) {
        fail('route', lang, route.id, 'stop geometry mismatch', i);
      }
      if (s.label === stop.label && lang !== 'be') fail('route', lang, route.id, 'stop label not translated', i);
      if (s.note && s.note === stop.note && lang !== 'be') fail('route', lang, route.id, 'stop note not translated', i);
    });
  }
  for (const lang of ['be', 'ru', 'en']) {
    const items = lang === 'be' ? null : load('routes.' + lang + '.json');
    const stops = lang === 'be' ? route.stops : ((items || []).find((r) => r.id === route.id) || {}).stops || [];
    stops.forEach((stop, i) => {
      const sourceName = stop.source === 'region' ? 'sights' : stop.source;
      const file = sourceName + (lang === 'be' ? '.json' : '.' + lang + '.json');
      const item = load(file).find((x) => x.id === stop.id);
      if (item && !item.audio) fail('route', lang, route.id, 'stop has no audio', stop.id);
    });
  }
});

console.log(problems ? problems + ' PROBLEMS' : 'CROSS-LANGUAGE DATA CONSISTENT');
process.exit(problems ? 1 : 0);
