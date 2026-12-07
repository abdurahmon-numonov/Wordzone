/* Ready-made decks (decks/*.json, v2.58+): every file is well-formed, every card on the «Готовые колоды» screen
   has its file and its name in app.js, and the numbers shown on the card match the file. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const I18N = require('../i18n.js');

const names = {};
const m = /var READY_NAMES = (\{[^}]*\});/.exec(app);
assert(m, 'READY_NAMES in app.js');
for (const [, id, name] of m[1].matchAll(/'([a-z0-9-]+)':\s*'([^']+)'/g)) names[id] = name;

const cards = [...html.matchAll(/<article class="ready-deck" data-ready="([a-z0-9-]+)"[\s\S]*?<\/article>/g)].map(x => ({ id: x[1], html: x[0] }));
const files = fs.readdirSync(path.join(root, 'decks')).filter(f => f.endsWith('.json')).map(f => f.slice(0, -5));
assert.deepEqual(cards.map(c => c.id).sort(), files.slice().sort(), 'every card has a deck file and every file has a card');
assert.deepEqual(Object.keys(names).sort(), files.slice().sort(), 'every deck has a name in READY_NAMES');

const ids = new Set();
for (const card of cards) {
  const d = JSON.parse(fs.readFileSync(path.join(root, 'decks', card.id + '.json'), 'utf8'));
  assert.equal(d.id, card.id, card.id + ': id');
  assert.equal(d.source, 'en', card.id + ': source');
  assert.deepEqual(d.targets, ['ru', 'uz'], card.id + ': targets (app.js reads column 4 + index)');
  assert.deepEqual(d.fields, ['word', 'pos', 'definition', 'example', 'ru', 'uz'], card.id + ': fields');
  assert(Array.isArray(d.words) && d.words.length >= 20, card.id + ': words');
  const seen = new Set();
  d.words.forEach((w, i) => {
    const at = card.id + ' #' + (i + 1) + ' ' + JSON.stringify(w[0]);
    assert(Array.isArray(w) && w.length === 6, at + ': six fields');
    w.forEach(x => assert(typeof x === 'string' && x.trim() === x && x.length > 0, at + ': empty or untrimmed field'));
    assert(!/[\u0000-\u001f]/.test(w.join('')), at + ': control character');
    assert(!seen.has(w[0].toLowerCase()), at + ': the same word twice in one deck');
    seen.add(w[0].toLowerCase());
    assert(/[а-яё]/i.test(w[4]) && !/[a-z]{3}/i.test(w[4].replace(/\(.*?\)/g, '')), at + ': Russian column');
    assert(/^[A-Za-z'.,;()\s-]+$/.test(w[5].replace(/\.\.\./g, '')), at + ': Uzbek column is Latin, plain apostrophe');
    assert(w[0].length <= 40 && w[2].length <= 120 && w[3].length <= 140, at + ': lengths');
    assert(/[.!?]$/.test(w[3]), at + ': the example is a sentence');
  });
  const meta = /<p class="ready-meta">[^<]*?(\d+)[^<]*<\/p>/.exec(card.html);
  assert(meta && +meta[1] === d.words.length, card.id + ': the word count on the card matches the file');
  const descKey = /class="ready-d" data-i18n="([^"]+)"/.exec(card.html)[1];
  const desc = I18N.dict[descKey];
  assert(desc && desc.length === 3, card.id + ': description in RU/EN/UZ');
  desc.forEach(t => { const n = /\d+/.exec(t); if (n) assert.equal(+n[0], d.words.length, card.id + ': the number in the description'); });
  for (const [, idv] of card.html.matchAll(/ id="([^"]+)"/g)) { assert(!ids.has(idv), 'duplicate id ' + idv); ids.add(idv); }
  assert(names[card.id].length <= 60, card.id + ': deck name fits NAME_MAX');
}
console.log('✓ Ready decks: ' + cards.map(c => c.id).join(', ') + ' — files, cards, names and counts line up; every word row is complete');

// v2.69: SAT Edition 2 never repeats a word from Edition 1
{
  const words = id => new Set(JSON.parse(fs.readFileSync(path.join(root, 'decks', id + '.json'), 'utf8')).words.map(w => w[0].toLowerCase()));
  const one = words('sat-1'), two = words('sat-2');
  assert.deepEqual([...two].filter(w => one.has(w)), [], 'SAT Ed. 2 shares no word with Ed. 1');
  assert.equal(two.size, 500, 'SAT Ed. 2 has 500 different words');
  console.log('✓ SAT Ed. 1 + Ed. 2: 1000 different words');
}
