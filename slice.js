/* «Разрежь слово» (v2.54): the second fast game of the Games screen.
   The top line names a meaning. Word tiles are tossed up from below; swipe through the one that means it.
   A tap or a number key also cuts a tile, so it works with a mouse and a keyboard too. Cutting a wrong tile, or
   letting the right one fall, costs a heart and shows the right pair. Three hearts, a combo multiplier, a pace that
   grows with every right cut, a best score and a one-tap restart. Every answer goes to the repetition schedule.
   The rules are pure and tested in Node (test/slice.js); the shared word rules come from «Взлёт» (soar.js).
   One canvas for the tiles, real DOM for the prompt, HUD and panels. No images, no libraries. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./soar.js').rules);
  else root.VMSlice = factory(root.VMSoar && root.VMSoar.rules);
})(typeof window !== 'undefined' ? window : this, function (S) {
  'use strict';

  /* ---------------- pure rules ---------------- */
  var HEARTS = 3, short = S.short, usable = S.usable, multiplier = S.multiplier, points = S.points;
  // Stages, every 7 right cuts (v2.60, was 10): 1 — one by one; 2 — tiles fly in pairs; 3 — a misspelt copy of the
  // right word comes along (don't cut it); 4 — faster, shorter flights. Difficulty stops at 4; the worlds go on round:
  // kitchen → dojo at dusk → bamboo forest → night market → space → kitchen…
  var SLICE_STAGES = 4, SLICE_EVERY = 7, WORLDS = 5;
  function level(right) { return S.level(right, SLICE_EVERY); }
  function stage(right) { return S.stage(right, SLICE_STAGES, SLICE_EVERY); }
  function world(right) { return (level(right) - 1) % WORLDS; }
  // A golden toss: now and then every tile of a toss glows gold (so gold never gives the answer away), and a right
  // cut in it is worth double. Never in the first two tosses.
  var GOLD_CHANCE = 0.125;
  function isGolden(tossNo, rng) { return tossNo > 2 && (rng || Math.random)() < GOLD_CHANCE; }
  function goldPoints(pts, gold) { return gold ? pts * 2 : pts; }
  // Pace by the number of right cuts in this run: stronger gravity (a faster toss), a 4th tile later, tighter timing.
  function tuning(passed, slow, st) {
    var t = Math.min(1, passed / 25) * (slow ? 0.6 : 1);
    return {
      gravity: (1.15 + 0.75 * t) * ((st || 1) >= 4 ? (slow ? 1.15 : 1.3) : 1), // field heights per second²
      tiles: !slow && passed >= 8 ? 4 : 3, // tiles in one toss
      stagger: 0.42 - 0.2 * t,             // seconds between tiles of one toss
      pairs: (st || 1) >= 2,               // stage 2+: two tiles leave together
      decoy: (st || 1) >= 3                // stage 3+: a misspelt copy of the right word
    };
  }
  // A misspelling of a word: two inner letters swapped, a letter doubled, or one vowel changed.
  // Null when the word is too short, has spaces, or every try matches a real word in `avoid`.
  function typo(word, rng, avoid) {
    rng = rng || Math.random; word = String(word || '');
    if (word.length < 4 || /\s/.test(word)) return null;
    var low = word.toLowerCase(), taken = (avoid || []).map(function (w) { return String(w).toLowerCase(); });
    var vowels = { a: 'e', e: 'i', i: 'e', o: 'u', u: 'o' };
    for (var tries = 0; tries < 12; tries++) {
      var kind = Math.floor(rng() * 3), i = 1 + Math.floor(rng() * (word.length - 2)), out = null;
      if (kind === 0 && word[i] !== word[i + 1] && i + 1 < word.length - 0) out = word.slice(0, i) + word[i + 1] + word[i] + word.slice(i + 2);
      else if (kind === 1 && /[^aeiouy]/i.test(word[i]) && word[i] !== word[i - 1] && word[i] !== word[i + 1]) out = word.slice(0, i + 1) + word[i] + word.slice(i + 1);
      else if (kind === 2) {
        for (var k = 0; k < word.length; k++) {
          var j = (i + k) % word.length, v = vowels[word[j].toLowerCase()];
          if (j > 0 && v) { out = word.slice(0, j) + (word[j] === word[j].toUpperCase() ? v.toUpperCase() : v) + word.slice(j + 1); break; }
        }
      }
      if (out && out.toLowerCase() !== low && taken.indexOf(out.toLowerCase()) < 0) return out;
    }
    return null;
  }
  // One toss: the meaning to look for and the tiles (the right word plus different wrong ones), shuffled.
  // opts.level (0…1): how alike the wrong words look; opts.decoy: one tile is a misspelt copy of the right word.
  function makeVolley(cards, recent, count, rng, opts) {
    rng = rng || Math.random; opts = opts || {};
    var card = S.pickCard(cards, recent, rng), words = [short(card.original)], picked = [card];
    var fake = opts.decoy ? typo(words[0], rng, cards.map(function (c) { return short(c.original); })) : null;
    var want = fake ? count - 1 : count;
    for (var tries = 0; words.length < want && tries < 40; tries++) {
      var d = S.pickDistractor(cards, card, rng, opts.level);
      if (!d || picked.indexOf(d) >= 0) continue;
      var w = short(d.original);
      if (words.some(function (x) { return x.toLowerCase() === w.toLowerCase(); })) continue;
      picked.push(d); words.push(w);
    }
    if (words.length < 2) return null;
    var tiles = words.map(function (w, i) { return { word: w, right: i === 0 }; });
    if (fake) tiles.push({ word: fake, right: false, decoy: true });
    for (var i = tiles.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)), t = tiles[i]; tiles[i] = tiles[j]; tiles[j] = t; }
    tiles.forEach(function (t, k) { t.key = k + 1; });
    return { card: card, prompt: short(card.translation, 40), tiles: tiles };
  }
  // A launch from below the field: start x, horizontal and vertical speed so the top of the arc lands at `apex`.
  function launch(gravity, rng, slot, count) {
    rng = rng || Math.random;
    var lane = (slot + 0.5) / count, x = 0.12 + 0.76 * lane + (rng() - 0.5) * 0.08;
    var apex = 0.16 + (slot % 2 ? 0.2 : 0) + rng() * 0.08, y = 1.1; // neighbours top out at different heights
    var vy = -Math.sqrt(2 * gravity * (y - apex));
    var flight = 2 * -vy / gravity, drift = (0.5 - x) * 0.2 + (rng() - 0.5) * 0.1;
    return { x: x, y: y, vx: drift / flight, vy: vy, apex: apex };
  }
  // Does the blade segment (a→b) cross a box {x, y, w, h} (centre and size, pixels)? Sampled every few pixels.
  function segmentHits(a, b, box, pad) {
    pad = pad || 0;
    var dx = b.x - a.x, dy = b.y - a.y, n = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy) / 5));
    for (var i = 0; i <= n; i++) {
      var x = a.x + dx * i / n, y = a.y + dy * i / n;
      if (Math.abs(x - box.x) <= box.w / 2 + pad && Math.abs(y - box.y) <= box.h / 2 + pad) return true;
    }
    return false;
  }

  var rules = { HEARTS: HEARTS, SLICE_EVERY: SLICE_EVERY, tuning: tuning, level: level, stage: stage, world: world, isGolden: isGolden, goldPoints: goldPoints, typo: typo, makeVolley: makeVolley, launch: launch, segmentHits: segmentHits };

  /* ---------------- the game on the page ---------------- */
  function mount(api) {
    var host = document.getElementById('sliceStage');
    if (!host) return null;
    var tr = api.tr;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var motionOff = function () { return (reduced && reduced.matches) || document.documentElement.dataset.motion === 'off'; };
    var store = (function () { try { return JSON.parse(localStorage.getItem('vm.slice') || '{}') || {}; } catch (e) { return {}; } })();
    var saveStore = function () { try { localStorage.setItem('vm.slice', JSON.stringify(store)); } catch (e) {} };

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function btn(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }

    // ---- DOM (the HUD, prompt and panels share the look of «Взлёт»)
    host.textContent = '';
    var canvas = el('canvas', 'so-canvas sl-canvas'); canvas.setAttribute('role', 'img');
    var hud = el('div', 'so-hud');
    var hearts = el('span', 'so-hearts'), scoreEl = el('strong', 'so-score', '0'), comboEl = el('span', 'so-combo');
    var pauseBtn = btn('so-icon', '❚❚');
    var scoreWrap = el('span', 'so-score-wrap'); scoreWrap.append(scoreEl);
    hud.append(hearts, scoreWrap, comboEl, pauseBtn);
    var prompt = el('div', 'so-prompt'); prompt.setAttribute('aria-live', 'polite');
    var promptLabel = el('span', 'so-prompt-label'), promptWord = el('strong', 'so-prompt-word');
    prompt.append(promptLabel, promptWord);
    var banner = el('div', 'so-banner'); banner.setAttribute('aria-live', 'assertive'); banner.hidden = true;
    var hint = el('p', 'so-tap-hint'); hint.hidden = true;
    var keysLive = el('p', 'sl-sr'); keysLive.setAttribute('aria-live', 'polite'); // the words of a toss for screen readers
    var panel = el('div', 'so-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false');
    host.append(canvas, hud, prompt, banner, hint, keysLive, panel);
    var ctx = canvas.getContext('2d');

    // ---- state
    var W = 0, H = 0, FT = 0, dpr = 1, raf = 0, last = 0, visible = false;
    var g, parts = [], floats = [], halves = [], blade = [], shake = 0, dots = [];
    function resetRun() {
      var d = api.deck();
      g = { cards: usable(d && d.cards), mode: 'ready', hearts: HEARTS, score: 0, combo: 0, best: store.best || 0, passed: 0,
        right: 0, wrong: 0, missed: [], graded: [], recent: [], volley: null, tiles: [], queue: [], wait: 0, t: 0, slow: 0, newBest: false, stage: 1, level: 1, sky: 0, tosses: 0 };
      parts = []; floats = []; halves = []; blade = []; shake = 0;
    }
    function size() {
      var r = host.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(280, Math.round(r.width)); H = Math.max(320, Math.round(r.height));
      FT = W < 600 ? 140 : 126; // the band under the prompt
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!dots.length) for (var i = 0; i < 40; i++) dots.push({ x: Math.random(), y: Math.random(), r: 0.6 + Math.random() * 1.4, p: Math.random() * 6 });
    }
    function fx(x) { return x * W; }
    function fy(y) { return FT + y * (H - FT); }

    // ---- HUD and panels
    function renderHud() {
      hearts.textContent = '';
      for (var i = 0; i < HEARTS; i++) hearts.appendChild(el('i', i < g.hearts ? 'on' : ''));
      hearts.setAttribute('aria-label', tr('soar.hearts', { n: g.hearts }));
      scoreEl.textContent = String(g.score);
      var m = multiplier(g.combo);
      comboEl.textContent = m > 1 ? '×' + m : ''; comboEl.classList.toggle('on', m > 1);
      pauseBtn.setAttribute('aria-label', tr(g.mode === 'paused' ? 'soar.resume' : 'soar.pause'));
      pauseBtn.title = pauseBtn.getAttribute('aria-label');
      hud.hidden = g.mode === 'ready' || g.mode === 'over';
      pauseBtn.hidden = !(g.mode === 'play' || g.mode === 'paused');
    }
    function setPrompt() {
      var v = g.volley;
      promptLabel.textContent = tr('slice.find');
      promptWord.textContent = v ? v.prompt : '';
      prompt.hidden = !v || g.mode === 'ready' || g.mode === 'over';
    }
    var bannerTimer = 0;
    function showBanner(text, kind, ms) {
      if (kind === 'ok' && Date.now() < stageShownUntil) return; // a stage banner is not covered by a streak banner
      banner.textContent = text; banner.className = 'so-banner ' + (kind || ''); banner.hidden = false;
      clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { banner.hidden = true; }, ms || (kind === 'bad' ? 1700 : 700));
    }
    // A new stage every 7 right cuts: a new world, and (up to stage 4) a new twist.
    var WORLD_KEYS = ['slice.w1', 'slice.w2', 'slice.w3', 'slice.w4', 'slice.w5'], RULE_KEYS = ['', '', 'slice.stage2', 'slice.stage3', 'slice.stage4'];
    var stageShownUntil = 0;
    function checkStage() {
      var n = level(g.right);
      if (n <= g.level) return;
      g.level = n; g.stage = stage(g.right);
      var text = tr('game.stage', { n: n }) + ' · ' + tr(WORLD_KEYS[world(g.right)]);
      if (n <= SLICE_STAGES && RULE_KEYS[n]) text += ': ' + tr(RULE_KEYS[n]);
      showBanner(text, 'stage', 2000);
      stageShownUntil = Date.now() + 2000;
      if (api.fx) api.fx('crit');
    }
    function panelReady() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel ready';
      var h = el('h2', 'so-title', tr('slice.title')); h.id = 'slTitle'; panel.setAttribute('aria-labelledby', 'slTitle');
      var how = el('p', 'so-how', tr('slice.how'));
      var stats = el('p', 'so-best', g.best ? tr('soar.bestIs', { n: g.best }) : '');
      var play = btn('so-btn primary', tr('soar.play')); play.addEventListener('click', start);
      var row = el('div', 'so-row'); row.append(play);
      var slowWrap = el('label', 'so-slow'), slow = el('input'); slow.type = 'checkbox'; slow.checked = !!store.slow;
      slow.addEventListener('change', function () { store.slow = slow.checked; saveStore(); });
      slowWrap.append(slow, document.createTextNode(' ' + tr('soar.slow')));
      panel.append(h, how, el('p', 'so-stages', tr('slice.stagesHint')), row, slowWrap, stats);
      if (!g.cards || g.cards.length < 4) { play.disabled = true; how.textContent = tr('soar.need'); }
    }
    function panelPaused() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel paused';
      var h = el('h2', 'so-title', tr('soar.paused')); h.id = 'slTitle'; panel.setAttribute('aria-labelledby', 'slTitle');
      var go = btn('so-btn primary', tr('soar.resume')); go.addEventListener('click', resume);
      var quit = btn('so-btn', tr('slice.end')); quit.addEventListener('click', function () { finish(); });
      var row = el('div', 'so-row'); row.append(go, quit);
      if (api.exit) { var out = btn('so-btn so-exit', tr('arcade.back')); out.addEventListener('click', api.exit); row.append(out); }
      panel.append(h, row); go.focus({ preventScroll: true });
    }
    function panelOver() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel over' + (g.newBest ? ' record' : '');
      var h = el('h2', 'so-title', tr(g.newBest ? 'soar.newBest' : 'slice.over')); h.id = 'slTitle'; panel.setAttribute('aria-labelledby', 'slTitle');
      var big = el('p', 'so-final'); big.append(el('strong', '', String(g.score)), el('span', '', tr('soar.points')));
      panel.append(h, big, el('p', 'so-sum', tr('soar.summary', { r: g.right, w: g.wrong, b: Math.max(g.best, g.score) })), el('p', 'so-stage-got', tr('game.reached', { n: g.level })));
      if (g.missed.length) {
        var list = el('ul', 'so-missed'); list.setAttribute('aria-label', tr('soar.review'));
        g.missed.slice(-5).forEach(function (c) { var li = el('li'); li.append(el('strong', '', short(c.original)), el('span', '', ' — ' + short(c.translation, 40))); list.appendChild(li); });
        panel.append(el('p', 'so-review', tr('soar.review')), list);
      }
      var again = btn('so-btn primary', tr('soar.again')); again.addEventListener('click', start);
      var row = el('div', 'so-row'); row.append(again);
      if (api.exit) { var out = btn('so-btn so-exit', tr('arcade.back')); out.addEventListener('click', api.exit); row.append(out); } // back to the game cards
      panel.append(row, el('p', 'so-keys', tr('soar.keys')));
      again.focus({ preventScroll: true });
    }

    // ---- flow
    function start() {
      resetRun();
      if (g.cards.length < 4) { panelReady(); return; }
      g.slow = store.slow ? 1 : 0;
      g.mode = 'play'; panel.hidden = true; banner.hidden = true;
      hint.textContent = tr('slice.tap'); hint.hidden = false;
      g.wait = 0.9; // a breath before the first toss
      renderHud(); setPrompt();
      store.plays = (store.plays || 0) + 1; saveStore();
      host.focus({ preventScroll: true });
      setTimeout(function () { // the whole field on screen, under the top bar and above the phone nav
        var rect = host.getBoundingClientRect();
        if (visible && (rect.top < 70 || rect.bottom > window.innerHeight - 70)) host.scrollIntoView({ block: 'center', behavior: 'instant' });
      }, 80);
      loop();
    }
    function pause() { if (g.mode !== 'play') return; g.mode = 'paused'; blade = []; renderHud(); panelPaused(); }
    function resume() { if (g.mode !== 'paused') return; g.mode = 'play'; panel.hidden = true; renderHud(); host.focus({ preventScroll: true }); last = 0; loop(); }
    function finish() {
      if (g.mode === 'over') return;
      g.mode = 'over'; g.overAt = Date.now(); blade = [];
      if (g.score > (store.best || 0)) { store.best = g.score; g.newBest = g.score > 0; }
      saveStore();
      if (g.right + g.wrong > 0 && api.complete) api.complete();
      if (api.fx) api.fx(g.newBest ? 'win' : 'lose');
      if (g.newBest) burst(W / 2, H * 0.35, 60, ['#ffd166', '#5ee6a8', '#ff8fab', '#8ecbff']);
      hint.hidden = true; g.volley = null; g.tiles = []; g.queue = []; setPrompt(); renderHud(); panelOver();
    }

    // ---- tosses
    function nextVolley() {
      var tune = tuning(g.passed, g.slow, g.stage);
      var v = S && makeVolley(g.cards, g.recent, tune.tiles, Math.random, { level: S.hardness(g.right), decoy: tune.decoy });
      if (!v) { finish(); return; }
      g.tosses++;
      v.gold = isGolden(g.tosses, Math.random);
      if (v.gold) { v.tiles.forEach(function (t) { t.gold = true; }); showBanner(tr('slice.gold'), 'gold', 1300); }
      g.volley = v; g.resolved = false;
      g.recent.push(v.card); if (g.recent.length > Math.min(4, g.cards.length - 2)) g.recent.shift();
      g.queue = v.tiles.map(function (t, i) { return { tile: t, at: tune.pairs ? Math.floor(i / 2) * tune.stagger * 1.7 : i * tune.stagger }; });
      g.tiles = []; g.vt = 0;
      setPrompt();
      keysLive.textContent = v.tiles.map(function (t) { return t.key + ' ' + t.word; }).join(', ');
    }
    function tileBox(t) {
      var w = Math.max(96, t.tw + 52), h = 46;
      return { x: fx(t.x), y: fy(t.y), w: w, h: h };
    }
    function grade(card, ok) {
      if (!api.answer) return;
      var first = g.graded.indexOf(card) < 0;
      if (first) g.graded.push(card);
      api.answer(card, ok, first);
    }
    function cut(t, angle) {
      if (t.state !== 'fly' || g.mode !== 'play' || g.resolved) return;
      var v = g.volley, b = tileBox(t);
      t.state = 'cut';
      hint.hidden = true;
      halves.push({ word: t.word, x: b.x, y: b.y, w: b.w, h: b.h, vx: fx(t.vx), vy: (fy(t.y + t.vy * 0.1) - b.y) * 10, a: angle || 0, life: 1, ok: t.right, gold: t.gold });
      g.resolved = true;
      if (t.right) {
        g.combo++; g.passed++; g.right++;
        var pts = goldPoints(points(g.combo), t.gold); g.score += pts;
        floats.push({ x: b.x, y: b.y - 30, text: '+' + pts + (t.gold ? ' ★' : multiplier(g.combo) > 1 ? ' ×' + multiplier(g.combo) : ''), life: t.gold ? 1.2 : 0.9 });
        burst(b.x, b.y, motionOff() ? 8 : t.gold ? 34 : 22, t.gold ? ['#ffd166', '#ffe9a8', '#ffffff', '#f4b740'] : worldBurst());
        if (api.fx) api.fx(t.gold || g.combo % 5 === 0 ? 'crit' : 'ok');
        if (g.combo % 5 === 0) showBanner(tr('soar.streak', { n: g.combo }), 'ok');
        grade(v.card, true);
        scoreEl.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.classList.add('bump');
        checkStage();
      } else {
        miss(t);
      }
      g.tiles.forEach(function (o) { if (o.state === 'fly') o.state = o.right && !t.right ? 'reveal' : 'fade'; });
      g.queue = [];
      renderHud();
    }
    function miss(t) {
      var v = g.volley;
      g.combo = 0; g.wrong++; g.hearts--;
      if (g.missed.indexOf(v.card) < 0) g.missed.push(v.card);
      if (!motionOff()) shake = 0.35;
      if (navigator.vibrate && !motionOff()) { try { navigator.vibrate(40); } catch (e) {} }
      if (api.fx) api.fx('bad');
      showBanner(t && t.decoy ? tr('slice.typo', { a: t.word, b: short(v.card.original) }) : tr('soar.wrong', { a: v.prompt, b: short(v.card.original) }), 'bad');
      if (t) burst(fx(t.x), fy(t.y), motionOff() ? 6 : 14, ['#ff6b6b', '#ffd9de']);
      grade(v.card, false);
      if (g.hearts <= 0) setTimeout(finish, 450);
    }

    // ---- particles
    function burst(x, y, n, colors) {
      for (var i = 0; i < n; i++) {
        var a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 220;
        parts.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 60, life: 0.7, max: 0.7, c: colors[i % colors.length], r: 3 + Math.random() * 3, g: 1 });
      }
    }

    // ---- simulation
    function step(dt) {
      g.t += dt;
      if (g.mode !== 'play') return;
      if (!g.volley) { g.wait -= dt; if (g.wait <= 0) nextVolley(); return; }
      var tune = tuning(g.passed, g.slow, g.stage), grav = tune.gravity;
      g.vt += dt;
      while (g.queue.length && g.queue[0].at <= g.vt) {
        var q = g.queue.shift(), n = g.volley.tiles.length, k = g.tiles.length;
        // a pair leaves together from the two outer lanes, so the two tiles never cover each other on a phone
        var L = launch(grav, Math.random, tune.pairs ? (k % 2 ? n - 1 : 0) : k, n);
        ctx.font = fontFor();
        g.tiles.push({ word: q.tile.word, right: q.tile.right, decoy: q.tile.decoy, gold: q.tile.gold, key: q.tile.key, x: L.x, y: L.y, vx: L.vx, vy: L.vy, rot: (Math.random() - 0.5) * 0.2, spin: (Math.random() - 0.5) * 0.6, state: 'fly', alpha: 1, tw: ctx.measureText(q.tile.word).width });
      }
      g.tiles.forEach(function (t) {
        var k = t.state === 'fade' ? 1.6 : 1;
        t.vy += grav * k * dt; t.x += t.vx * dt; t.y += t.vy * dt; t.rot += t.spin * dt;
        if (t.state === 'fade' || t.state === 'reveal') t.alpha = Math.max(0, t.alpha - dt * (t.state === 'fade' ? 2.2 : 0.7));
        if (t.y > 1.15 && t.state === 'fly') { // fell back down uncut
          t.state = 'gone';
          if (t.right && !g.resolved) {
            g.resolved = true; miss(null);
            g.tiles.forEach(function (o) { if (o.state === 'fly') o.state = 'fade'; });
            g.queue = []; renderHud();
          }
        }
      });
      g.tiles = g.tiles.filter(function (t) { return t.state !== 'gone' && t.state !== 'cut' && t.alpha > 0.02 && t.y < 1.4; });
      if (!g.queue.length && !g.tiles.length && g.mode === 'play') { g.volley = null; g.wait = g.resolved ? 0.35 : 0.1; } // the prompt stays until the next toss
    }
    function stepFx(dt) {
      parts.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; if (q.g) q.vy += 520 * dt; q.life -= dt; });
      parts = parts.filter(function (q) { return q.life > 0; });
      floats.forEach(function (f) { f.y -= 40 * dt; f.life -= dt; });
      floats = floats.filter(function (f) { return f.life > 0; });
      halves.forEach(function (h) { h.life -= dt * 1.4; h.vy += 900 * dt; h.y += h.vy * dt; h.x += h.vx * dt; h.sep = (h.sep || 0) + dt * 140; });
      halves = halves.filter(function (h) { return h.life > 0; });
      g.sky += ((g.level - 1) - g.sky) * Math.min(1, dt * 0.7); // the scene turns slowly into the next world
      var now = performance.now();
      blade = blade.filter(function (p) { return now - p.t < 160; });
      shake = Math.max(0, shake - dt);
    }

    // ---- drawing
    function fontFor() { return '700 ' + Math.round(Math.max(15, Math.min(19, W / 40))) + 'px Inter, system-ui, sans-serif'; }
    function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    function drawTile(word, key, w, h, ok, alpha, gold) {
      ctx.globalAlpha = alpha;
      if (gold && ok == null) { // a golden tile: a soft halo, a gold face, a white shine
        ctx.save(); ctx.shadowColor = 'rgba(255,200,80,0.9)'; ctx.shadowBlur = 18 + (motionOff() ? 0 : 6 * Math.sin(g.t * 6));
        ctx.fillStyle = '#ffd166'; roundRect(-w / 2, -h / 2, w, h, h / 2); ctx.fill(); ctx.restore();
        var gg = ctx.createLinearGradient(0, -h / 2, 0, h / 2); gg.addColorStop(0, '#ffe9a8'); gg.addColorStop(1, '#f4b740');
        ctx.fillStyle = gg; roundRect(-w / 2, -h / 2, w, h, h / 2); ctx.fill();
        ctx.strokeStyle = '#fff6d6'; ctx.lineWidth = 2; ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; roundRect(-w / 2 + 2, -h / 2 + 5, w, h, h / 2); ctx.fill();
        ctx.fillStyle = ok === true ? '#5ee6a8' : ok === false ? '#ffb3bd' : '#fff8e7'; roundRect(-w / 2, -h / 2, w, h, h / 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,209,102,0.9)'; ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.fillStyle = '#1c2233'; ctx.font = fontFor(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(word, key ? 12 : 0, 1);
      if (key) { // the key badge, for the keyboard and for screen magnifier users
        ctx.fillStyle = '#1c2233'; ctx.beginPath(); ctx.arc(-w / 2 + 18, 0, 10, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffd166'; ctx.font = '800 12px Inter, system-ui, sans-serif'; ctx.fillText(String(key), -w / 2 + 18, 1);
      }
      ctx.globalAlpha = 1;
    }
    // ---- worlds: kitchen → dojo at dusk → bamboo forest → night market → space; the scene blends between them.
    // All stay dark enough for the white score and the cream tiles.
    var WORLD = [
      { sky: ['#2e2019', '#5a3c2a'], glow: '255,190,120', blade: '#fff4e0', burst: ['#5ee6a8', '#ffd166', '#fff4e0'] }, // kitchen
      { sky: ['#2a1d3d', '#8a4561'], glow: '255,150,110', blade: '#ffe3a3', burst: ['#ff8a7a', '#ffd166', '#fff1d6'] }, // dojo at dusk
      { sky: ['#10291f', '#2f6243'], glow: '200,255,170', blade: '#dcffc0', burst: ['#9be36b', '#e6ffb8', '#ffffff'] }, // bamboo forest
      { sky: ['#120d2a', '#2a1748'], glow: '255,90,200',  blade: '#8af4ff', burst: ['#ff5fd2', '#62f0ff', '#ffffff'] }, // night market
      { sky: ['#0b0f2a', '#231d52'], glow: '150,130,255', blade: '#d6c8ff', burst: ['#b49bff', '#ffd166', '#ffffff'] }  // space
    ];
    function mixHex(a, b, k) {
      var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = '#';
      [16, 8, 0].forEach(function (sh) { var c = Math.round(((x >> sh) & 255) * (1 - k) + ((y >> sh) & 255) * k); out += (c < 16 ? '0' : '') + c.toString(16); });
      return out;
    }
    function mixRgb(a, b, k) { var x = a.split(','), y = b.split(','); return x.map(function (v, i) { return Math.round(v * (1 - k) + y[i] * k); }).join(','); }
    function scene() {
      var f = Math.max(0, g ? g.sky : 0), i = Math.floor(f), k = f - i, A = WORLD[i % WORLDS], B = WORLD[(i + 1) % WORLDS], wt = [0, 0, 0, 0, 0];
      wt[i % WORLDS] += 1 - k; wt[(i + 1) % WORLDS] += k;
      return { sky: [mixHex(A.sky[0], B.sky[0], k), mixHex(A.sky[1], B.sky[1], k)], glow: mixRgb(A.glow, B.glow, k), blade: mixHex(A.blade, B.blade, k), wt: wt, main: k < 0.5 ? A : B };
    }
    function worldBurst() { return scene().main.burst; }
    // kitchen: tiled backsplash and a shelf line
    function kitchen(a) {
      ctx.globalAlpha = a * 0.07; ctx.strokeStyle = '#fff1dd'; ctx.lineWidth = 1;
      var cell = Math.max(34, W / 14);
      for (var x = 0; x < W; x += cell) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
      for (var y = 0; y < H; y += cell) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      ctx.globalAlpha = a * 0.5; ctx.fillStyle = '#3a271c'; ctx.fillRect(0, H * 0.9, W, H * 0.1);
      ctx.globalAlpha = a * 0.35; ctx.fillStyle = '#8a5a3a'; ctx.fillRect(0, H * 0.9, W, 3);
      ctx.globalAlpha = 1;
    }
    // dojo: shoji lattice and paper lanterns that sway a little
    function dojo(a) {
      ctx.globalAlpha = a * 0.08; ctx.strokeStyle = '#ffe8d0'; ctx.lineWidth = 2;
      var cw = Math.max(60, W / 8);
      for (var x = cw / 2; x < W; x += cw) { ctx.beginPath(); ctx.moveTo(x, FT); ctx.lineTo(x, H); ctx.stroke(); }
      for (var y = FT + cw; y < H; y += cw * 1.3) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      // lanterns hang at the sides, clear of the prompt in the middle
      var xs = W < 600 ? [0.1, 0.9] : [0.07, 0.19, 0.81, 0.93], sway = motionOff() ? 0 : Math.sin(g.t * 1.2) * 0.06;
      for (var i = 0; i < xs.length; i++) {
        var lx = W * xs[i], ly = FT * 0.62 + (i % 2) * 18;
        ctx.save(); ctx.translate(lx, 0); ctx.rotate(sway * (i % 2 ? -1 : 1));
        ctx.globalAlpha = a * 0.5; ctx.strokeStyle = '#3a2433'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, ly - 16); ctx.stroke();
        var lg = ctx.createRadialGradient(0, ly, 2, 0, ly, 46); lg.addColorStop(0, 'rgba(255,140,90,0.55)'); lg.addColorStop(1, 'rgba(255,140,90,0)');
        ctx.globalAlpha = a; ctx.fillStyle = lg; ctx.beginPath(); ctx.arc(0, ly, 46, 0, 7); ctx.fill();
        ctx.fillStyle = '#e8573f'; ctx.beginPath(); ctx.ellipse(0, ly, 13, 16, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#2a1d26'; ctx.fillRect(-7, ly - 18, 14, 4); ctx.fillRect(-7, ly + 14, 14, 4);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    // bamboo: stalks at the sides and a few drifting leaves
    function bamboo(a) {
      var stalks = W < 600 ? [0.04, 0.12, 0.9, 0.97] : [0.03, 0.09, 0.15, 0.86, 0.92, 0.97];
      stalks.forEach(function (sx, i) {
        var x = sx * W, w = 10 + (i % 3) * 3;
        ctx.globalAlpha = a * (0.55 + (i % 2) * 0.25); ctx.fillStyle = i % 2 ? '#3f8f4f' : '#2d6e3c'; ctx.fillRect(x - w / 2, 0, w, H);
        ctx.fillStyle = '#1f4f2c';
        for (var y = (i * 37) % 90; y < H; y += 90) ctx.fillRect(x - w / 2 - 1, y, w + 2, 3);
      });
      ctx.globalAlpha = a * 0.6; ctx.fillStyle = '#9be36b';
      var t = motionOff() ? 0 : g.t;
      for (var k = 0; k < 10; k++) {
        var lx = ((k * 113 + t * (14 + k % 3 * 6)) % (W + 40)) - 20, ly = ((k * 71 + t * (22 + k % 2 * 8)) % (H + 40)) - 20;
        ctx.save(); ctx.translate(lx, ly); ctx.rotate(k + t * 0.8); ctx.beginPath(); ctx.ellipse(0, 0, 7, 2.5, 0, 0, 7); ctx.fill(); ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    // night market: soft neon signs and bokeh
    function market(a) {
      var signs = [[0.12, 0.3, '#ff5fd2'], [0.78, 0.42, '#62f0ff'], [0.5, 0.78, '#ffd166']];
      var flick = motionOff() ? 1 : 0.85 + 0.15 * Math.sin(g.t * 9);
      signs.forEach(function (sg, i) {
        var x = sg[0] * W, y = FT + sg[1] * (H - FT), w = Math.min(140, W * 0.28), h = 34;
        ctx.save(); ctx.globalAlpha = a * 0.35 * (i === 1 ? flick : 1); ctx.strokeStyle = sg[2]; ctx.lineWidth = 3; ctx.shadowColor = sg[2]; ctx.shadowBlur = 16;
        roundRect(x - w / 2, y - h / 2, w, h, 10); ctx.stroke(); ctx.restore();
      });
      for (var k = 0; k < 14; k++) {
        ctx.globalAlpha = a * 0.12; ctx.fillStyle = ['#ff5fd2', '#62f0ff', '#ffd166'][k % 3];
        ctx.beginPath(); ctx.arc((k * 89) % W, FT + ((k * 53) % (H - FT)), 10 + (k % 4) * 6, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // space: twinkling stars and a ringed planet
    function space(a) {
      dots.forEach(function (d) { ctx.globalAlpha = a * (0.35 + 0.35 * Math.sin((motionOff() ? 0 : g.t) * 1.5 + d.p)); ctx.fillStyle = '#ffffff'; ctx.fillRect(d.x * W, d.y * H, d.r, d.r); });
      var px = W * 0.82, py = FT + (H - FT) * 0.25, r = Math.min(40, W * 0.09);
      ctx.globalAlpha = a; var pg = ctx.createLinearGradient(px - r, py - r, px + r, py + r); pg.addColorStop(0, '#b49bff'); pg.addColorStop(1, '#5a3fb0');
      ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(px, py, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(255,220,160,0.7)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(px, py, r * 1.7, r * 0.45, -0.35, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    }
    var DECOR = [kitchen, dojo, bamboo, market, space];
    function draw() {
      var sc = scene();
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
      var grd = ctx.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, sc.sky[0]); grd.addColorStop(1, sc.sky[1]);
      ctx.fillStyle = grd; ctx.fillRect(-10, -10, W + 20, H + 20);
      var glow = ctx.createRadialGradient(W / 2, H * 1.05, 10, W / 2, H * 1.05, H * 0.7);
      glow.addColorStop(0, 'rgba(' + sc.glow + ',0.32)'); glow.addColorStop(1, 'rgba(' + sc.glow + ',0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
      sc.wt.forEach(function (a, i) { if (a > 0.02) DECOR[i](a); });
      // tiles in the air
      g.tiles.forEach(function (t) {
        var b = tileBox(t);
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(t.rot);
        drawTile(t.word, t.state === 'fly' ? t.key : 0, b.w, b.h, t.state === 'reveal' ? true : null, t.alpha, t.gold);
        ctx.restore();
      });
      // cut halves: the tile splits along the blade and falls apart
      halves.forEach(function (h) {
        [-1, 1].forEach(function (side) {
          ctx.save(); ctx.translate(h.x + side * h.sep * 0.5, h.y + side * h.sep * 0.15); ctx.rotate(h.a + side * h.sep * 0.004);
          ctx.beginPath(); ctx.rect(side < 0 ? -h.w : 0, -h.h, h.w, h.h * 2); ctx.clip();
          drawTile(h.word, 0, h.w, h.h, h.ok, Math.max(0, h.life));
          ctx.restore();
        });
      });
      // the blade
      if (blade.length > 1) {
        ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        for (var i = 1; i < blade.length; i++) {
          var k = i / blade.length;
          ctx.globalAlpha = 0.25 + 0.7 * k; ctx.strokeStyle = sc.blade; ctx.lineWidth = 2 + 6 * k;
          ctx.beginPath(); ctx.moveTo(blade[i - 1].x, blade[i - 1].y); ctx.lineTo(blade[i].x, blade[i].y); ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      parts.forEach(function (q) { ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, q.r, q.r); });
      ctx.globalAlpha = 1;
      floats.forEach(function (f) {
        ctx.globalAlpha = Math.min(1, f.life * 1.6); ctx.font = '800 20px Inter, system-ui, sans-serif'; ctx.textAlign = 'center';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(28,34,51,0.6)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = '#ffd166'; ctx.fillText(f.text, f.x, f.y);
      });
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // ---- loop: only while the Games screen shows this game and the tab is visible
    function frame(ts) {
      raf = 0;
      if (!visible || document.hidden) return;
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
      if (g.mode !== 'paused') { step(dt); stepFx(dt); }
      draw();
      raf = requestAnimationFrame(frame);
    }
    function loop() { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } }

    // ---- input: a swipe cuts what it crosses; a tap cuts what it touches; keys 1–4 cut by the badge
    host.tabIndex = -1;
    var down = false;
    function at(e) { var r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now() }; }
    function sweep(a, b) {
      var hit = null;
      g.tiles.forEach(function (t) { if (!hit && t.state === 'fly' && segmentHits(a, b, tileBox(t), 6)) hit = t; });
      if (hit) cut(hit, Math.atan2(b.y - a.y, b.x - a.x) * 0.3);
    }
    host.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, input, label, .so-panel')) return;
      if (g.mode !== 'play') return;
      e.preventDefault(); down = true;
      try { host.setPointerCapture(e.pointerId); } catch (err) {}
      var p = at(e); blade = [p]; sweep(p, p);
    });
    host.addEventListener('pointermove', function (e) {
      if (!down || g.mode !== 'play') return;
      var p = at(e), prev = blade[blade.length - 1] || p;
      blade.push(p); if (blade.length > 14) blade.shift();
      sweep(prev, p);
    });
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (ev) { host.addEventListener(ev, function () { down = false; }); });
    document.addEventListener('keydown', function (e) {
      if (!visible) return;
      var t = e.target, typing = t && (t.tagName === 'INPUT' && t.type !== 'checkbox' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      if (typing) return;
      if (g.mode === 'over' && (e.key === ' ' || e.key === 'Enter') && !(t && t.closest && t.closest('.so-exit'))) { e.preventDefault(); if (Date.now() - (g.overAt || 0) > 500) start(); return; }
      if (g.mode === 'play' && /^[1-4]$/.test(e.key)) {
        var n = +e.key, tile = null;
        g.tiles.forEach(function (o) { if (o.state === 'fly' && o.key === n) tile = o; });
        e.preventDefault();
        if (tile) cut(tile, 0.2);
        return;
      }
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (g.mode === 'play') { e.preventDefault(); e.stopPropagation(); pause(); }
        else if (g.mode === 'paused' && e.key !== 'Escape') { e.preventDefault(); resume(); }
      }
    });
    pauseBtn.addEventListener('click', function () { if (g.mode === 'play') pause(); else resume(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); else loop(); });
    window.addEventListener('blur', function () { pause(); });
    window.addEventListener('resize', function () { if (visible) size(); });

    resetRun(); size(); renderHud(); setPrompt(); panelReady();

    return {
      show: function () {
        visible = true; size();
        if (g.mode === 'ready') { resetRun(); panelReady(); }
        canvas.setAttribute('aria-label', tr('slice.canvas'));
        loop();
      },
      hide: function () { if (g.mode === 'play') pause(); visible = false; },
      start: start,
      // for tests: the run as plain data, and a way to cut the right (or a wrong) tile of the current toss
      _state: function () {
        return { mode: g.mode, score: g.score, hearts: g.hearts, combo: g.combo, right: g.right, wrong: g.wrong,
          prompt: g.volley && g.volley.prompt, stage: g.stage, level: g.level, world: world(g.right), gold: !!(g.volley && g.volley.gold), words: g.volley ? g.volley.tiles.map(function (t) { return t.word + (t.right ? '*' : t.decoy ? '~' : ''); }) : [], inAir: g.tiles.filter(function (t) { return t.state === 'fly'; }).length,
          tiles: g.tiles.filter(function (t) { return t.state === 'fly'; }).map(function (t) { var b = tileBox(t); return { word: t.word, key: t.key, right: t.right, gold: !!t.gold, x: b.x, y: b.y }; }) };
      },
      _answer: function (ok) {
        if (g.mode !== 'play') return false;
        if (!g.volley || g.resolved) { g.tiles = []; g.queue = []; nextVolley(); } // a fresh toss
        var v = g.volley; if (!v) return false;
        while (g.queue.length) { // launch the rest of the toss at once
          var q = g.queue.shift(), L = launch(tuning(g.passed, g.slow, g.stage).gravity, Math.random, g.tiles.length, v.tiles.length);
          ctx.font = fontFor();
          g.tiles.push({ word: q.tile.word, right: q.tile.right, decoy: q.tile.decoy, gold: q.tile.gold, key: q.tile.key, x: L.x, y: 0.5, vx: 0, vy: 0, rot: 0, spin: 0, state: 'fly', alpha: 1, tw: ctx.measureText(q.tile.word).width });
        }
        var tile = null;
        g.tiles.forEach(function (t) { if (!tile && t.state === 'fly' && t.right === !!ok) tile = t; });
        if (!tile) return false;
        cut(tile, 0);
        g.volley = null; g.tiles = []; g.queue = []; g.wait = 0.35;
        return true;
      }
    };
  }

  return { rules: rules, mount: mount };
});
