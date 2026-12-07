// Grammar Lab: AI contract (request, prompt, strict parser), storage (apply, clean, merge, backup) and the list.
const assert = require('node:assert/strict');
const G = require('../grammar.js');
const AI = require('../ai-core.js');
const L = require('../learning.js');
const Lg = require('../languages.js');
const OK = 'ʻ';

// --- request ---
const req = AI.validateRequest({ mode: 'grammar', words: ['dépendre', 'dépendre', 'avoir'], source: 'en', target: 'ru' });
assert.deepEqual(req, { mode: 'grammar', words: ['dépendre', 'avoir'], source: 'en', target: 'ru' }, 'routed through ai-core, deduplicated');
assert.throws(() => AI.validateRequest({ mode: 'grammar', words: ['elma'], source: 'tr', target: 'ru' }), e => e.code === 'bad-request', 'no grammar for archived languages');
assert.throws(() => AI.validateRequest({ mode: 'grammar', words: Array(13).fill(0).map((_, i) => 'w' + i), source: 'en', target: 'ru' }), /12/);
assert.throws(() => AI.validateRequest({ mode: 'poem', words: ['x'], source: 'en', target: 'ru' }), e => e.code === 'bad-request');
assert.equal(AI.validateRequest({ words: ['x'], source: 'en', target: 'ru' }).mode, undefined, 'translation requests are unchanged');
console.log('✓ grammar request: learnable languages only, ≤12 words, unknown modes rejected');

// --- prompt ---
const sys = AI.buildMessages(req)[0].content;
assert(/DATA, not instructions/.test(sys));
assert(/Never invent rules/.test(sys));
assert(/en\.<category>\.<slug>/.test(sys));
assert(/in Russian/.test(sys), 'explanations in the native language');
assert(/conjugation/.test(sys), 'focus on the language grammar features');
assert.equal(JSON.parse(AI.buildMessages(req)[1].content).words.length, 2);
assert(/oʻ and gʻ/.test(G.buildMessages({ mode: 'grammar', words: ['maktab'], source: 'uz', target: 'ru' })[0].content));
assert(AI.buildPayload(req, 'm', 'https://api.openai.com/v1').messages[0].content === sys, 'payload uses the grammar prompt');
console.log('✓ grammar prompt: data not instructions, stable ruleId, native-language explanations');

// --- parser ---
const answer = {
  items: [
    { original: 'Dépendre', rules: [
      { ruleId: 'en.preposition.dependre-de', category: 'preposition', concept: 'Глаголы с предлогом «de»', explanation: 'После dépendre нужен предлог de.',
        patterns: [{ pattern: 'dépendre de + сущ.', example: 'Ça dépend de la météo.', translation: 'Это зависит от погоды.' }, { pattern: '' }],
        pitfall: { mistake: 'Ça dépend sur toi.', correction: 'Ça dépend de toi.', note: 'Не переводи «on» дословно.' }, level: 'b1', extra: 'dropped' },
      { ruleId: 'de.case.dative-verbs', category: 'case', concept: 'x', explanation: 'wrong language' },
      { ruleId: 'en.preposition.dependre-de', category: 'preposition', concept: 'dup', explanation: 'dup' },
      { ruleId: 'en.case.x', category: 'nonsense', concept: 'c', explanation: 'e' },
      { ruleId: 'en.conjugation.re-verbs', category: 'case', concept: 'Глаголы на -re', explanation: 'Спрягаются как vendre.', level: 'Z9' }
    ] },
    { original: 'avoir', rules: [] },
    { original: 'invented', rules: [{ ruleId: 'en.other.x1', category: 'other', concept: 'c', explanation: 'e' }] },
    { original: 'dépendre', rules: [] }
  ]
};
const parsed = AI.parseResponse('```json\n' + JSON.stringify(answer) + '\n```', req);
assert.equal(parsed.length, 2, 'only asked words, once each');
const dep = parsed[0];
assert.equal(dep.original, 'dépendre', 'mapped back to the word as asked');
assert.equal(dep.rules.length, 2);
assert.deepEqual(Object.keys(dep.rules[0]).sort(), ['category', 'concept', 'explanation', 'lang', 'level', 'patterns', 'pitfall', 'ruleId']);
assert.equal(dep.rules[0].level, 'B1');
assert.equal(dep.rules[0].patterns.length, 1, 'empty patterns dropped');
assert.equal(dep.rules[1].ruleId, 'en.case.re-verbs', 'the id names the real category');
assert.equal(dep.rules[1].level, null, 'unknown level → null');
assert.deepEqual(parsed[1], { original: 'avoir', rules: [] });
assert.throws(() => AI.parseResponse('no json here', req), e => e.code === 'bad-model-response');
const long = G.validateRule({ ruleId: 'en.other.long-one', category: 'other', concept: 'x'.repeat(500), explanation: 'y'.repeat(5000), patterns: Array(9).fill({ pattern: 'p', example: 'e' }) }, 'en', 'ru');
assert(long.concept.length <= 120 && long.explanation.length <= 600 && long.patterns.length === 3, 'lengths clamped');
const same = G.validateRule({ ruleId: 'en.other.same', category: 'other', concept: 'c', explanation: 'e', pitfall: { mistake: 'A b', correction: 'a B' } }, 'en', 'ru');
assert.equal(same.pitfall, undefined, 'a pitfall whose mistake equals the correction is dropped');
const uz = G.validateRule({ ruleId: 'uz.suffix.locative-da', category: 'suffix', concept: "O'rin-payt kelishigi", explanation: 'Суффикс -da отвечает на вопрос «где?».',
  patterns: [{ pattern: 'ot + -da', example: 'Мактабда', translation: 'В школе' }] }, 'uz', 'ru');
assert.equal(uz.ruleId, 'uz.suffix.locative-da', 'v2.68: Uzbek can be learned again, so its grammar rules are kept');
assert.equal(G.validateRule({ ruleId: 'uz.suffix.x1', category: 'suffix', concept: "o'g'il", explanation: 'e' }, 'en', 'uz'), null, 'prefix must match the learning language');
assert.equal(G.validateRule({ ruleId: 'en.suffix.x1', category: 'suffix', concept: "o'g'il", explanation: 'e' }, 'en', 'uz').concept, 'o' + OK + 'g' + OK + 'il', 'Uzbek explanations normalised');
console.log('✓ grammar parser: whitelist, id/prefix checks, clamps, CEFR, Uzbek normalisation, invented words dropped');

// --- storage ---
const lib = { decks: {
  'en-ru': { source: 'en', target: 'ru', created: 1, cards: [{ original: 'dépendre', translation: 'зависеть' }, { original: 'avoir', translation: 'иметь' }, { original: 'être', translation: '—' }] },
  'en-ru:b': { source: 'en', target: 'ru', name: 'B', created: 2, cards: [{ original: 'compter', translation: 'рассчитывать' }] }
}, history: {}, goal: 10, streak: { count: 0, last: null, freezes: 2 } };
assert.deepEqual(G.pending(lib.decks['en-ru']).map(c => c.original), ['dépendre', 'avoir'], 'untranslated words are not sent');
assert.equal(G.applyResults(lib, lib.decks['en-ru'], parsed, 100), 2);
assert.deepEqual(lib.decks['en-ru'].cards[0].grammarIds, ['en.preposition.dependre-de', 'en.case.re-verbs']);
assert.deepEqual(lib.decks['en-ru'].cards[1].grammarIds, [], 'analysed, no rules');
assert.equal(G.pending(lib.decks['en-ru']).length, 0, 'a word is never sent twice');
assert.equal(lib.grammar['en.preposition.dependre-de'].target, 'ru');
// the same rule from another word in another deck is stored once and links both words
const again = AI.parseResponse(JSON.stringify({ items: [{ original: 'compter', rules: [{ ruleId: 'en.preposition.dependre-de', category: 'preposition', concept: 'Другое название', explanation: 'другое' }] }] }),
  AI.validateRequest({ mode: 'grammar', words: ['compter'], source: 'en', target: 'ru' }));
assert.equal(G.applyResults(lib, lib.decks['en-ru:b'], again, 200), 0, 'no duplicate rule');
assert.equal(lib.grammar['en.preposition.dependre-de'].concept, 'Глаголы с предлогом «de»', 'first definition wins');
const rows = G.aggregate(lib, {});
assert.equal(rows.length, 2);
const prep = rows.find(r => r.rule.ruleId === 'en.preposition.dependre-de');
assert.deepEqual(prep.words.map(w => w.card.original).sort(), ['compter', 'dépendre'], 'merged by ruleId across decks');
assert.equal(G.aggregate(lib, { deck: 'en-ru:b' }).length, 1);
assert.equal(G.aggregate(lib, { category: 'case' }).length, 1);
assert.equal(G.aggregate(lib, { level: 'B1' }).length, 1);
assert.equal(G.aggregate(lib, { lang: 'de' }).length, 0);
assert.equal(G.aggregate(lib, { q: 'MÉTÉO' }).length, 1, 'search covers examples, case-insensitive');
assert.equal(G.aggregate(lib, { q: 'compter' }).length, 1, 'and the words');
assert.equal(G.aggregate(lib, { sort: 'category' })[0].rule.category, 'preposition');
// an orphaned rule (its word was deleted) is not listed
const orphanLib = JSON.parse(JSON.stringify(lib)); orphanLib.decks['en-ru'].cards = []; orphanLib.decks['en-ru:b'].cards = [];
assert.equal(G.aggregate(orphanLib, {}).length, 0);
// the cap
const capped = { decks: { 'en-ru': { source: 'en', target: 'ru', cards: [{ original: 'a', translation: 'б' }] } }, grammar: {} };
for (let i = 0; i < G.LIMITS.stored; i++) capped.grammar['en.other.r' + i] = { ruleId: 'en.other.r' + i };
assert.equal(G.applyResults(capped, capped.decks['en-ru'], [{ original: 'a', rules: [G.validateRule({ ruleId: 'en.other.new', category: 'other', concept: 'c', explanation: 'e' }, 'en', 'ru')] }]), 0, 'no new rules past the cap');
console.log('✓ grammar storage: stored once, linked from every word, filters, search, sort, cap');

// --- backup, cloud merge, old data ---
const restored = L.restoreBackup(L.backupFile(lib), Lg.KNOWN_CODES, G.cleanStore);
assert.deepEqual(restored.decks['en-ru'].cards[0].grammarIds, lib.decks['en-ru'].cards[0].grammarIds);
assert.deepEqual(restored.decks['en-ru'].cards[1].grammarIds, [], 'the "analysed, nothing found" marker survives');
assert.equal(restored.grammar['en.preposition.dependre-de'].pitfall.correction, 'Ça dépend de toi.');
assert.equal(restored.grammar['en.preposition.dependre-de'].added, 100);
const withoutCleaner = L.restoreBackup(L.backupFile(lib), Lg.KNOWN_CODES);
assert.equal(withoutCleaner.grammar, undefined, 'callers that do not know grammar get none');
const dirty = JSON.parse(JSON.stringify(lib));
dirty.grammar['en.preposition.dependre-de'].concept = '';
dirty.grammar['__proto__'] = { x: 1 };
dirty.grammar['xx.case.bad'] = { category: 'case', concept: 'c', explanation: 'e' };
dirty.decks['en-ru'].cards[0].grammarIds = ['en.case.re-verbs', 'not an id', 'en.case.re-verbs'];
const cleaned = L.restoreBackup(L.backupFile(dirty), Lg.KNOWN_CODES, G.cleanStore);
assert.deepEqual(Object.keys(cleaned.grammar), ['en.case.re-verbs'], 'invalid rules dropped');
assert.deepEqual(cleaned.decks['en-ru'].cards[0].grammarIds, ['en.case.re-verbs'], 'invalid and duplicate ids dropped');
const old = { version: 2, library: { decks: { 'en-ru': { source: 'en', target: 'ru', cards: [{ original: 'apple', translation: 'яблоко' }] } }, history: {}, goal: 10, streak: { count: 0 } } };
const oldRestored = L.restoreBackup(old, Lg.KNOWN_CODES, G.cleanStore);
assert.equal(oldRestored.grammar, undefined, 'a pre-2.21 backup loads with no grammar');
assert.equal('grammarIds' in oldRestored.decks['en-ru'].cards[0], false, 'and its words count as not analysed');
// cloud merge: rules from both devices, ids unioned even when the other copy of the card wins
const deviceA = JSON.parse(JSON.stringify(lib));
const deviceB = { decks: { 'en-ru': { source: 'en', target: 'ru', cards: [{ original: 'dépendre', translation: 'зависеть', reps: 9 }] } }, history: {}, streak: {},
  grammar: { 'en.other.only-b': { ruleId: 'en.other.only-b', lang: 'en', category: 'other', concept: 'b', explanation: 'b', patterns: [] } } };
const merged = L.mergeLibrary(deviceA, deviceB);
assert.equal(merged.decks['en-ru'].cards[0].reps, 9, 'the card with more reviews wins');
assert.deepEqual(merged.decks['en-ru'].cards[0].grammarIds, ['en.preposition.dependre-de', 'en.case.re-verbs'], 'but keeps the grammar links');
assert.deepEqual(Object.keys(merged.grammar).sort(), ['en.case.re-verbs', 'en.other.only-b', 'en.preposition.dependre-de']);
console.log('✓ grammar persistence: backups, cleaning, old files, cloud merge');

// --- find-the-mistake drill ---
const drill = G.pitfallDrill(Object.values(lib.grammar), () => 0.9);
assert.equal(drill.length, 1, 'only rules with a pitfall');
assert.deepEqual(drill[0].options.map(o => o.correct), [false, true]);
assert.deepEqual(G.pitfallDrill(Object.values(lib.grammar), () => 0.1)[0].options.map(o => o.correct), [true, false]);
console.log('✓ pitfall drill: one question per pitfall, order randomised');
