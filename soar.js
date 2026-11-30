/* «Взлёт» (v2.53): one fast game over the learner's own words.
   A paper plane flies through walls with two gates. The top line names a meaning; one gate carries the word for it,
   the other a wrong one. Tap (or Space) to climb, fly through the right gate. The answer is the move itself, so
   there is no quiz screen between the playing and the learning. Three hearts, rising speed, a combo multiplier,
   a best score and a one-tap restart. A wrong gate costs a heart and shows the right pair for a moment; every
   answer goes to the learner's repetition schedule.
   The rules are pure and tested in Node (test/soar.js); mount() draws the flight on one canvas, with the prompt,
   HUD and panels as real DOM controls. No images, no libraries. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VMSoar = factory();
})(typeof window !== 'undefined' ? window : this, function () {
  'use strict';

  /* ---------------- pure rules ---------------- */
  var HEARTS = 3;
  // How fast and how tight the flight gets: by the number of right gates in this run (0…), eased, then capped.
  function tuning(passed, slow) {
    var t = Math.min(1, passed / 30) * (slow ? 0.7 : 1);
    return {
      speed: 0.19 + 0.13 * t,        // share of the field width per second
      gap: 0.25 - 0.06 * t,          // gate height, share of the field height
      spacing: 0.66 - 0.12 * t       // distance between walls, share of the field width
    };
  }
  // v2.59: a run moves through stages every STAGE_EVERY right answers; each stage looks and plays differently.
  // Soar: 1 meadow → 2 jungle (gates drift) → 3 desert at sunset (gates in pairs) → 4 night (a little faster);
  // after that the biomes go round again while the difficulty stays at stage 4.
  // Soar changes world every 7 right answers (the first change comes early, while a beginner is still flying);
  // Slice keeps 10. Difficulty stops growing at stage 5; the worlds go on round.
  var STAGE_EVERY = 10, SOAR_EVERY = 7, SOAR_STAGES = 5, BIOMES = 5;
  function level(right, every) { return 1 + Math.floor((right || 0) / (every || SOAR_EVERY)); }   // shown to the player: 1, 2, 3…
  function stage(right, max, every) { return Math.min(max || SOAR_STAGES, level(right, every)); }  // difficulty: capped
  function biome(right) { return (level(right) - 1) % BIOMES; }  // 0 meadow, 1 jungle, 2 desert, 3 snowy mountains, 4 night
  // stage 4: the gates get a little narrower; stage 5: a little faster. The calm pace halves both.
  function speedBoost(st, slow) { return 1 + [0, 0, 0.03, 0.06, 0.06, 0.12][Math.min(5, st || 1)] * (slow ? 0.5 : 1); }
  function gapFactor(st, slow) { return (st || 1) >= 4 ? (slow ? 0.96 : 0.92) : 1; }
  // How close the wrong options get to the right one: 0 at the start of a run, 1 after 30 right answers.
  function hardness(right) { return Math.min(1, (right || 0) / 30); }
  function multiplier(combo) { return combo >= 10 ? 4 : combo >= 6 ? 3 : combo >= 3 ? 2 : 1; }
  function points(combo) { return 10 * multiplier(combo); }

  // The short form shown on a gate: the first meaning, trimmed.
  function short(text, max) {
    var s = String(text || '').split(/[;,(]/)[0].replace(/\s+/g, ' ').trim();
    max = max || 24;
    return s.length > max ? s.slice(0, max - 1).trim() + '…' : s;
  }
  function usable(cards) {
    return (cards || []).filter(function (c) { return c && c.original && c.translation && short(c.original) && short(c.translation); });
  }
  // Picks the next word: hard and due words come up more often, the last few words not at all.
  function pickCard(cards, recent, rng, now) {
    rng = rng || Math.random; now = now || Date.now();
    var pool = cards.filter(function (c) { return recent.indexOf(c) < 0; });
    if (!pool.length) pool = cards.slice();
    var weights = pool.map(function (c) { return 1 + ((c.fails || 0) > 0 ? 2 : 0) + (c.due && c.due <= now ? 1 : 0); });
    var sum = weights.reduce(function (a, b) { return a + b; }, 0), r = rng() * sum;
    for (var i = 0; i < pool.length; i++) { r -= weights[i]; if (r <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  // How much two words look alike, 0…1: spelling distance, plus the same start or the same ending (abate / debate).
  function lev(a, b) {
    var m = a.length, n = b.length, prev = [], cur, i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur = [i];
      for (j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  function similarity(a, b) {
    a = String(a || '').toLowerCase(); b = String(b || '').toLowerCase();
    if (!a || !b) return 0;
    var s = 1 - lev(a, b) / Math.max(a.length, b.length);
    if (a.length > 3 && b.length > 3) {
      if (a.slice(0, 2) === b.slice(0, 2)) s += 0.15;
      if (a.slice(-3) === b.slice(-3)) s += 0.15;
    }
    s -= Math.min(0.2, Math.abs(a.length - b.length) * 0.03);
    return Math.max(0, Math.min(1, s));
  }
  // A wrong option. `level` 0…1: at 0 it looks nothing like the right word (easy), at 1 it looks most like it.
  // Never a word with the same meaning as the right one, so the answer is never ambiguous.
  function pickDistractor(cards, card, rng, level) {
    rng = rng || Math.random; level = Math.max(0, Math.min(1, level || 0));
    var right = short(card.original).toLowerCase(), meaning = short(card.translation).toLowerCase();
    var others = cards.filter(function (c) { return c !== card && short(c.original).toLowerCase() !== right && short(c.translation).toLowerCase() !== meaning; });
    if (!others.length) return null;
    var scored = others.map(function (c) { return { c: c, s: similarity(short(c.original), right) }; });
    scored.sort(function (a, b) { return b.s - a.s; }); // most alike first
    var n = scored.length, win = Math.max(3, Math.ceil(n / 8));
    var centre = Math.round((1 - level) * (n - 1)), from = Math.max(0, Math.min(n - win, centre - Math.floor(win / 2)));
    var band = scored.slice(from, from + win);
    return band[Math.floor(rng() * band.length)].c;
  }
  // One wall: the meaning to look for, two gates (top/bottom), which of them is right.
  function makeWall(cards, recent, rng, level) {
    rng = rng || Math.random;
    var card = pickCard(cards, recent, rng), wrong = pickDistractor(cards, card, rng, level);
    if (!wrong) return null;
    var rightTop = rng() < 0.5;
    return { card: card, prompt: short(card.translation, 40), top: short(rightTop ? card.original : wrong.original), bottom: short(rightTop ? wrong.original : card.original), right: rightTop ? 'top' : 'bottom', wrong: wrong };
  }
  // Where the two gates sit (shares of the field height): top gate centre, bottom gate centre, gate height.
  // `swing` (0…): how far the pair may drift up and down while it comes closer (stage 2+); kept inside the field.
  function gateLayout(gap, rng, swing) {
    rng = rng || Math.random;
    var divider = 0.14, margin = 0.07;
    var span = Math.max(0, 1 - 2 * margin - 2 * gap - divider); // free room to move the pair up and down
    var amp = Math.min(swing || 0, span / 2);
    var top = margin + gap / 2 + amp + rng() * (span - 2 * amp);
    return { top: top, bottom: top + gap + divider, gap: gap, amp: amp, phase: rng() * Math.PI * 2 };
  }
  // The pair at time t (seconds): a moving wall drifts by a sine; a still one stays where it is.
  function layoutAt(layout, t, speed) {
    if (!layout.amp) return layout;
    var d = layout.amp * Math.sin(layout.phase + t * (speed || 1.6));
    return { top: layout.top + d, bottom: layout.bottom + d, gap: layout.gap, amp: layout.amp, phase: layout.phase };
  }
  // Which gate a height (share of the field) is in, or null when it hits the wall.
  function gateAt(y, layout) {
    if (Math.abs(y - layout.top) <= layout.gap / 2) return 'top';
    if (Math.abs(y - layout.bottom) <= layout.gap / 2) return 'bottom';
    return null;
  }

  var rules = { HEARTS: HEARTS, STAGE_EVERY: STAGE_EVERY, tuning: tuning, level: level, stage: stage, biome: biome, speedBoost: speedBoost, gapFactor: gapFactor, hardness: hardness, multiplier: multiplier, points: points, short: short, usable: usable,
    pickCard: pickCard, similarity: similarity, pickDistractor: pickDistractor, makeWall: makeWall, gateLayout: gateLayout, layoutAt: layoutAt, gateAt: gateAt };

  /* ---------------- the game on the page ---------------- */
  function mount(api) {
    var host = document.getElementById('soarStage');
    if (!host) return null;
    var tr = api.tr;
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)');
    var motionOff = function () { return (reduced && reduced.matches) || document.documentElement.dataset.motion === 'off'; };
    var store = (function () { try { return JSON.parse(localStorage.getItem('vm.soar') || '{}') || {}; } catch (e) { return {}; } })();
    var saveStore = function () { try { localStorage.setItem('vm.soar', JSON.stringify(store)); } catch (e) {} };

    function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function btn(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }

    // ---- DOM: canvas, HUD, prompt, panels
    host.textContent = '';
    var canvas = el('canvas', 'so-canvas'); canvas.setAttribute('role', 'img');
    var hud = el('div', 'so-hud');
    var hearts = el('span', 'so-hearts'), scoreEl = el('strong', 'so-score', '0'), comboEl = el('span', 'so-combo');
    var pauseBtn = btn('so-icon so-pause', '❚❚');
    hud.append(hearts, el('span', 'so-score-wrap'), comboEl, pauseBtn);
    hud.children[1].append(scoreEl);
    var prompt = el('div', 'so-prompt'); prompt.setAttribute('aria-live', 'polite');
    var promptLabel = el('span', 'so-prompt-label'), promptWord = el('strong', 'so-prompt-word');
    prompt.append(promptLabel, promptWord);
    var banner = el('div', 'so-banner'); banner.setAttribute('aria-live', 'assertive'); banner.hidden = true;
    var panel = el('div', 'so-panel'); panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false');
    var hint = el('p', 'so-tap-hint'); hint.hidden = true;
    host.append(canvas, hud, prompt, banner, hint, panel);
    var ctx = canvas.getContext('2d');

    // ---- state
    var W = 0, H = 0, FT = 0, dpr = 1, raf = 0, last = 0, running = false, visible = false;
    var g; // the current run
    var parts = [], floats = [], clouds = [], hills = [], shake = 0;
    function resetRun() {
      var d = api.deck(), cards = usable(d && d.cards);
      g = { cards: cards, deckKey: d, mode: 'ready', plane: { y: 0.45, vy: 0, inv: 0, tilt: 0 }, walls: [], recent: [], hearts: HEARTS,
        score: 0, combo: 0, best: store.best || 0, passed: 0, right: 0, wrong: 0, missed: [], graded: [], t: 0, slow: 0, newBest: false, trail: [], stage: 1, level: 1, sky: 0 };
      parts = []; floats = []; shake = 0;
    }
    function size() {
      var r = host.getBoundingClientRect();
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = Math.max(280, Math.round(r.width)); H = Math.max(320, Math.round(r.height));
      FT = W < 600 ? 140 : 126; // the band under the prompt; the flight field starts below it so words never hide behind it
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (!clouds.length) for (var i = 0; i < 6; i++) clouds.push({ x: Math.random(), y: 0.08 + Math.random() * 0.5, s: 0.6 + Math.random() * 0.9, v: 0.012 + Math.random() * 0.02 });
      if (!hills.length) for (var j = 0; j < 7; j++) hills.push({ x: j / 6, h: 0.08 + Math.random() * 0.07 });
    }

    function fy(y) { return FT + y * (H - FT); } // a height in the field (0–1) to canvas pixels

    // ---- HUD and panels
    function renderHud() {
      hearts.textContent = '';
      for (var i = 0; i < HEARTS; i++) hearts.appendChild(el('i', i < g.hearts ? 'on' : ''));
      hearts.setAttribute('aria-label', tr('soar.hearts', { n: g.hearts }));
      scoreEl.textContent = String(g.score);
      var m = multiplier(g.combo);
      comboEl.textContent = m > 1 ? '×' + m : '';
      comboEl.classList.toggle('on', m > 1);
      pauseBtn.setAttribute('aria-label', tr(g.mode === 'paused' ? 'soar.resume' : 'soar.pause'));
      pauseBtn.title = pauseBtn.getAttribute('aria-label');
      hud.hidden = g.mode === 'ready' || g.mode === 'over';
      pauseBtn.hidden = !(g.mode === 'play' || g.mode === 'paused');
    }
    function setPrompt(wall) {
      promptLabel.textContent = tr('soar.find');
      promptWord.textContent = wall ? wall.prompt : '';
      prompt.hidden = !wall || g.mode === 'ready' || g.mode === 'over';
    }
    var bannerTimer = 0;
    var stageShownUntil = 0;
    function showBanner(text, kind, ms) {
      // a stage banner is not covered by a small streak banner that comes at the same moment
      if (kind === 'ok' && Date.now() < stageShownUntil) return;
      if (kind === 'stage') stageShownUntil = Date.now() + (ms || 2000);
      banner.textContent = text; banner.className = 'so-banner ' + (kind || ''); banner.hidden = false;
      clearTimeout(bannerTimer); bannerTimer = setTimeout(function () { banner.hidden = true; }, ms || (kind === 'bad' ? 1700 : 700));
    }
    // A new stage every 7 right answers: a new world, and (up to stage 5) a new twist.
    var BIOME_KEYS = ['soar.b1', 'soar.b2', 'soar.b3', 'soar.b4', 'soar.b5'], RULE_KEYS = ['', '', 'soar.rule2', 'soar.rule3', 'soar.rule4', 'soar.rule5'];
    function checkStage() {
      var n = level(g.right);
      if (n <= g.level) return;
      g.level = n; g.stage = stage(g.right);
      var text = tr('game.stage', { n: n }) + ' · ' + tr(BIOME_KEYS[biome(g.right)]);
      if (n <= SOAR_STAGES && RULE_KEYS[n]) text += ': ' + tr(RULE_KEYS[n]);
      showBanner(text, 'stage', 2000);
      if (api.fx) api.fx('crit');
    }
    function panelReady() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel ready';
      panel.setAttribute('aria-labelledby', 'soTitle');
      var h = el('h2', 'so-title', tr('soar.title')); h.id = 'soTitle';
      var how = el('p', 'so-how', tr('soar.how'));
      var stats = el('p', 'so-best');
      stats.textContent = g.best ? tr('soar.bestIs', { n: g.best }) : '';
      var play = btn('so-btn primary', tr('soar.play'));
      play.addEventListener('click', start);
      var row = el('div', 'so-row'); row.append(play);
      var slowWrap = el('label', 'so-slow');
      var slow = el('input'); slow.type = 'checkbox'; slow.checked = !!store.slow;
      slow.addEventListener('change', function () { store.slow = slow.checked; saveStore(); });
      slowWrap.append(slow, document.createTextNode(' ' + tr('soar.slow')));
      panel.append(h, how, el('p', 'so-stages', tr('soar.stagesHint')), row, slowWrap, stats);
      if (!g.cards || g.cards.length < 4) { play.disabled = true; how.textContent = tr('soar.need'); }
      return play;
    }
    function panelPaused() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel paused';
      var h = el('h2', 'so-title', tr('soar.paused')); h.id = 'soTitle'; panel.setAttribute('aria-labelledby', 'soTitle');
      var go = btn('so-btn primary', tr('soar.resume')); go.addEventListener('click', resume);
      var quit = btn('so-btn', tr('soar.end')); quit.addEventListener('click', function () { finish(); });
      var row = el('div', 'so-row'); row.append(go, quit);
      if (api.exit) { var out = btn('so-btn so-exit', tr('arcade.back')); out.addEventListener('click', api.exit); row.append(out); }
      panel.append(h, row);
      go.focus({ preventScroll: true });
    }
    function panelOver() {
      panel.textContent = ''; panel.hidden = false; panel.className = 'so-panel over' + (g.newBest ? ' record' : '');
      var h = el('h2', 'so-title', tr(g.newBest ? 'soar.newBest' : 'soar.over')); h.id = 'soTitle'; panel.setAttribute('aria-labelledby', 'soTitle');
      var big = el('p', 'so-final'); big.append(el('strong', '', String(g.score)), el('span', '', tr('soar.points')));
      var sub = el('p', 'so-sum', tr('soar.summary', { r: g.right, w: g.wrong, b: Math.max(g.best, g.score) }));
      panel.append(h, big, sub, el('p', 'so-stage-got', tr('game.reached', { n: g.level })));
      if (g.missed.length) {
        var list = el('ul', 'so-missed');
        list.setAttribute('aria-label', tr('soar.review'));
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
      hint.textContent = tr('soar.tap'); hint.hidden = false;
      g.waiting = true; // the plane hovers until the first tap
      g.walls = []; spawnWall(W + 30);
      renderHud(); setPrompt(nextWall());
      store.plays = (store.plays || 0) + 1; saveStore();
      host.focus({ preventScroll: true });
      setTimeout(function () { // bring the whole field on screen, under the top bar and above the phone nav (after the tap settles)
        var rect = host.getBoundingClientRect();
        if (visible && (rect.top < 70 || rect.bottom > window.innerHeight - 70)) host.scrollIntoView({ block: 'center', behavior: 'instant' });
      }, 80);
      loop();
    }
    function pause() { if (g.mode !== 'play') return; g.mode = 'paused'; renderHud(); panelPaused(); }
    function resume() { if (g.mode !== 'paused') return; g.mode = 'play'; panel.hidden = true; renderHud(); host.focus({ preventScroll: true }); last = 0; loop(); }
    function finish() {
      if (g.mode === 'over') return;
      g.mode = 'over'; g.overAt = Date.now();
      if (g.score > (store.best || 0)) { store.best = g.score; g.newBest = g.score > 0; }
      saveStore();
      if (g.right + g.wrong > 0 && api.complete) api.complete();
      if (api.fx) api.fx(g.newBest ? 'win' : 'lose');
      if (g.newBest) burst(W / 2, H * 0.3, 60, ['#ffd166', '#5ee6a8', '#ff8fab', '#8ecbff']);
      hint.hidden = true; setPrompt(null); renderHud(); panelOver();
    }
    function flap() {
      if (g.mode !== 'play') return;
      if (g.waiting) { g.waiting = false; hint.hidden = true; }
      g.plane.vy = -0.62;
      for (var i = 0; i < 4; i++) parts.push({ x: W * 0.28 - 14, y: fy(g.plane.y) + 4, vx: -60 - Math.random() * 60, vy: 30 + Math.random() * 40, life: 0.35, max: 0.35, c: '#ffffffaa', r: 2 });
    }

    // ---- walls
    function nextWall() { for (var i = 0; i < g.walls.length; i++) if (!g.walls[i].done) return g.walls[i]; return null; }
    function spawnWall(x) {
      var w = makeWall(g.cards, g.recent, Math.random, hardness(g.right));
      if (!w) return;
      var tune = tuning(g.passed, g.slow);
      // stage 2+: the gates drift up and down (gentler in the calm pace and with reduced motion)
      var swing = g.stage >= 2 ? (g.slow ? 0.035 : 0.06) * (motionOff() ? 0.5 : 1) : 0;
      w.x = x; w.layout = gateLayout(tune.gap * gapFactor(g.stage, g.slow), Math.random, swing); w.cur = layoutAt(w.layout, g.t); w.done = false; w.flash = 0; w.result = '';
      // stage 3: every other wall comes right behind the one before it
      var prev = g.walls[g.walls.length - 1];
      w.lead = g.stage >= 3 && !(prev && prev.lead);
      g.walls.push(w);
      g.recent.push(w.card); if (g.recent.length > Math.min(4, g.cards.length - 2)) g.recent.shift();
    }
    function wallWidth() { return Math.max(46, Math.min(70, W * 0.07)); }

    // ---- judging a wall
    function grade(card, ok) {
      if (!api.answer) return;
      var first = g.graded.indexOf(card) < 0;
      if (first) g.graded.push(card);
      api.answer(card, ok, first); // the schedule moves once per word per run; every answer counts for the day
    }
    function judge(w) {
      w.done = true;
      var y = g.plane.y, at = gateAt(y, w.cur);
      if (at === w.right) {
        g.combo++; g.passed++; g.right++;
        var pts = points(g.combo); g.score += pts;
        w.result = 'ok'; w.flash = 1;
        floats.push({ x: W * 0.28 + 24, y: fy(y) - 18, text: '+' + pts + (multiplier(g.combo) > 1 ? ' ×' + multiplier(g.combo) : ''), life: 0.9 });
        burst(w.x + wallWidth() / 2, fy(at === 'top' ? w.cur.top : w.cur.bottom), motionOff() ? 6 : 16, ['#5ee6a8', '#ffd166', '#ffffff']);
        if (api.fx) api.fx(g.combo > 0 && g.combo % 5 === 0 ? 'crit' : 'ok');
        if (g.combo % 5 === 0) showBanner(tr('soar.streak', { n: g.combo }), 'ok');
        grade(w.card, true);
        scoreEl.classList.remove('bump'); void scoreEl.offsetWidth; scoreEl.classList.add('bump');
        checkStage();
      } else {
        miss(w, at ? 'gate' : 'wall');
      }
      renderHud();
      setPrompt(nextWall());
    }
    function miss(w, how) {
      g.combo = 0; g.wrong++; g.hearts--;
      if (g.missed.indexOf(w.card) < 0) g.missed.push(w.card);
      w.result = 'bad'; w.flash = 1;
      g.passed = Math.max(0, g.passed - 3); // a mistake eases the pace a little
      g.plane.inv = 1.2;
      if (!motionOff()) shake = 0.35;
      if (navigator.vibrate && !motionOff()) { try { navigator.vibrate(40); } catch (e) {} }
      if (api.fx) api.fx('bad');
      showBanner(tr('soar.wrong', { a: w.prompt, b: short(w.card.original) }), 'bad');
      grade(w.card, false);
      if (g.hearts <= 0) setTimeout(finish, 450);
    }
    function crashGround() {
      if (g.plane.inv > 0) { g.plane.vy = -0.55; return; }
      g.combo = 0; g.hearts--; g.plane.inv = 1.2; g.plane.vy = -0.62;
      if (!motionOff()) shake = 0.3;
      if (api.fx) api.fx('hit');
      showBanner(tr('soar.ground'), 'bad');
      renderHud();
      if (g.hearts <= 0) setTimeout(finish, 450);
    }

    // ---- particles
    function burst(x, y, n, colors) {
      for (var i = 0; i < n; i++) {
        var a = Math.random() * Math.PI * 2, v = 80 + Math.random() * 220;
        parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0.7 + Math.random() * 0.5, max: 1.2, c: colors[i % colors.length], r: 2 + Math.random() * 3, g: 1 });
      }
    }

    // ---- simulation step (dt in seconds)
    function step(dt) {
      g.t += dt;
      var tune = tuning(g.passed, g.slow), speed = tune.speed * speedBoost(g.stage, g.slow) * W, ww = wallWidth(), px = W * 0.28;
      clouds.forEach(function (c) { c.x -= c.v * dt * (g.mode === 'play' ? 1.6 : 0.6); if (c.x < -0.2) { c.x = 1.15; c.y = 0.08 + Math.random() * 0.5; } });
      hills.forEach(function (h) { h.x -= dt * (g.mode === 'play' && !g.waiting ? tune.speed * 0.25 : 0.01); if (h.x < -0.2) h.x += 1.4; });
      if (g.mode !== 'play') { g.plane.y = 0.45 + Math.sin(g.t * 2) * 0.02; return; }
      var p = g.plane;
      if (g.waiting) { p.y = 0.45 + Math.sin(g.t * 3) * 0.02; p.vy = 0; }
      else {
        p.vy = Math.min(1.05, p.vy + 1.75 * dt); // gravity, in field heights per second²
        p.y += p.vy * dt;
        if (p.y < 0.04) { p.y = 0.04; p.vy = Math.max(0, p.vy); }
        if (p.y > 0.93) { p.y = 0.93; crashGround(); }
        g.walls.forEach(function (w) { w.x -= speed * dt; if (!w.done) w.cur = layoutAt(w.layout, g.t); });
        // the wall at the plane: judge it once the plane is half way through
        g.walls.forEach(function (w) {
          if (w.done || g.mode !== 'play') return;
          if (px + 10 >= w.x && px - 10 <= w.x + ww) {
            if (!gateAt(p.y, w.cur) && p.inv <= 0) { judge(w); return; } // hit the wall itself
          }
          if (px >= w.x + ww / 2) judge(w);
        });
        g.walls = g.walls.filter(function (w) { return w.x + ww > -40; });
        var lastWall = g.walls[g.walls.length - 1];
        var room = tune.spacing * W * (lastWall && lastWall.lead ? (g.slow ? 0.75 : 0.6) : 1);
        if (!lastWall || lastWall.x < W + 30 - room) spawnWall(W + 30);
      }
      p.inv = Math.max(0, p.inv - dt);
      g.sky += ((g.level - 1) - g.sky) * Math.min(1, dt * 0.7); // the scene turns slowly into the next biome
      p.tilt += ((g.waiting ? 0 : Math.max(-0.5, Math.min(0.9, p.vy * 1.1))) - p.tilt) * Math.min(1, dt * 10);
      g.trail.push({ x: px - 16, y: fy(p.y) + 3 }); if (g.trail.length > 14) g.trail.shift();
      g.trail.forEach(function (t) { t.x -= speed * dt; });
    }
    function stepFx(dt) {
      parts.forEach(function (q) { q.x += q.vx * dt; q.y += q.vy * dt; if (q.g) q.vy += 420 * dt; q.life -= dt; });
      parts = parts.filter(function (q) { return q.life > 0; });
      floats.forEach(function (f) { f.y -= 40 * dt; f.life -= dt; });
      floats = floats.filter(function (f) { return f.life > 0; });
      g.walls.forEach(function (w) { w.flash = Math.max(0, w.flash - dt * 2.2); });
      shake = Math.max(0, shake - dt);
    }

    // ---- drawing
    // Biomes, one per stage; the scene blends from one to the next while it turns.
    var BIO = [
      { sky: ['#bfe3ff', '#eaf6ff'], cloud: '#ffffff', ca: 0.8, hill: '#9fd3a8', ground: '#7cc08a', wall: '#4a5a8c', edge: '#6577b0' },   // meadow
      { sky: ['#a8e6cf', '#e6f8ee'], cloud: '#ffffff', ca: 0.6, hill: '#2f8a52', ground: '#1f6b3d', wall: '#6b4f2e', edge: '#8a6a3d' },   // jungle
      { sky: ['#ffb48a', '#ffe2c4'], cloud: '#fff0e0', ca: 0.5, hill: '#e9b46a', ground: '#cf9550', wall: '#a85d3a', edge: '#c97a50' },   // desert at sunset
      { sky: ['#b9cfe6', '#eef4fa'], cloud: '#ffffff', ca: 0.7, hill: '#dfe9f3', ground: '#f3f7fb', wall: '#5f7ea6', edge: '#ffffff' },   // snowy mountains
      { sky: ['#2b2d5c', '#5a4a8a'], cloud: '#ffffff', ca: 0.13, hill: '#1d2048', ground: '#151838', wall: '#3c3f7a', edge: '#585cb0' }   // night
    ];
    function mix(a, b, k) {
      var x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16), out = '#';
      [16, 8, 0].forEach(function (sh) { var c = Math.round(((x >> sh) & 255) * (1 - k) + ((y >> sh) & 255) * k); out += (c < 16 ? '0' : '') + c.toString(16); });
      return out;
    }
    // The blended palette now, and how much of each biome is showing (for its own details).
    function scene() {
      var f = Math.max(0, g.sky), i = Math.floor(f), k = f - i, A = BIO[i % BIOMES], B = BIO[(i + 1) % BIOMES], wt = [0, 0, 0, 0, 0];
      wt[i % BIOMES] += 1 - k; wt[(i + 1) % BIOMES] += k;
      return { sky: [mix(A.sky[0], B.sky[0], k), mix(A.sky[1], B.sky[1], k)], cloud: mix(A.cloud, B.cloud, k), ca: A.ca + (B.ca - A.ca) * k,
        hill: mix(A.hill, B.hill, k), ground: mix(A.ground, B.ground, k), wall: mix(A.wall, B.wall, k), edge: mix(A.edge, B.edge, k), wt: wt };
    }
    function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
    // details stand on the ground line, spread out like the hills behind them
    function hillTop(h) { return { x: h.x * W + W * 0.06, y: fy(0.955) + 1 }; }
    // jungle: a fern on a hill top; desert: a cactus
    function fern(x, y, a) {
      ctx.globalAlpha = a; ctx.fillStyle = '#1d6b3a';
      for (var i = -2; i <= 2; i++) { ctx.save(); ctx.translate(x, y); ctx.rotate(i * 0.42 - Math.PI / 2); ctx.beginPath(); ctx.ellipse(13, 0, 15, 4.5, 0, 0, 7); ctx.fill(); ctx.restore(); }
      ctx.globalAlpha = 1;
    }
    function cactus(x, y, a) {
      ctx.globalAlpha = a; ctx.fillStyle = '#6f8a45';
      roundRect(x - 4, y - 30, 8, 32, 4); ctx.fill();
      roundRect(x - 13, y - 20, 6, 12, 3); ctx.fill(); roundRect(x - 13, y - 12, 12, 5, 2.5); ctx.fill();
      roundRect(x + 7, y - 25, 6, 12, 3); ctx.fill(); roundRect(x + 1, y - 17, 12, 5, 2.5); ctx.fill();
      ctx.globalAlpha = 1;
    }
    // mountains: a snowy pine on the ground line
    function pine(x, y, a) {
      ctx.globalAlpha = a;
      ctx.fillStyle = '#2f5d4a';
      [[0, 30, 15], [-9, 22, 12], [-17, 15, 9]].forEach(function (t) { ctx.beginPath(); ctx.moveTo(x, y + t[0] - 34); ctx.lineTo(x - t[2], y + t[0] - 34 + t[1]); ctx.lineTo(x + t[2], y + t[0] - 34 + t[1]); ctx.closePath(); ctx.fill(); });
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(x, y - 34); ctx.lineTo(x - 5, y - 26); ctx.lineTo(x + 5, y - 26); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5a3d2b'; ctx.fillRect(x - 2, y - 5, 4, 6);
      ctx.globalAlpha = 1;
    }
    // mountains: far peaks with snow caps, behind the hills
    function peaks(a) {
      ctx.globalAlpha = a;
      var base = fy(0.95), list = [[0.08, 0.34, 0.2], [0.3, 0.46, 0.24], [0.55, 0.38, 0.2], [0.8, 0.5, 0.26], [1.02, 0.36, 0.2]];
      list.forEach(function (m) {
        var cx = m[0] * W, top = base - m[1] * Math.min(H - FT, W * 0.8), half = m[2] * Math.max(W, 520);
        ctx.fillStyle = '#93a9c4'; ctx.beginPath(); ctx.moveTo(cx - half, base); ctx.lineTo(cx, top); ctx.lineTo(cx + half, base); ctx.closePath(); ctx.fill();
        var cap = 0.28; ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.moveTo(cx, top); ctx.lineTo(cx - half * cap, top + (base - top) * cap); ctx.lineTo(cx - half * cap * 0.4, top + (base - top) * cap * 0.82);
        ctx.lineTo(cx, top + (base - top) * cap); ctx.lineTo(cx + half * cap * 0.45, top + (base - top) * cap * 0.8); ctx.lineTo(cx + half * cap, top + (base - top) * cap); ctx.closePath(); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    // mountains: slow snowfall (still flakes with reduced motion)
    function snow(a) {
      ctx.globalAlpha = a * 0.85; ctx.fillStyle = '#ffffff';
      var t = motionOff() ? 0 : g.t;
      for (var k = 0; k < 46; k++) {
        var x = ((k * 97.3 + t * (12 + k % 5 * 4)) % (W + 20)) - 10, y = ((k * 61.7 + t * (28 + k % 3 * 10)) % (H + 20)) - 10;
        ctx.beginPath(); ctx.arc(x, y, 1.2 + (k % 3) * 0.6, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    // jungle: vines hanging under the upper parts of a wall
    function vines(x, y, ww, a, seed) {
      ctx.globalAlpha = a; ctx.strokeStyle = '#3f8f45'; ctx.fillStyle = '#4fa955'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      [0.25, 0.7].forEach(function (f, i) {
        var len = 16 + ((seed * 7 + i * 5) % 14), vx = x + ww * f;
        ctx.beginPath(); ctx.moveTo(vx, y); ctx.quadraticCurveTo(vx + (i ? 5 : -5), y + len / 2, vx, y + len); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(vx + (i ? -3 : 3), y + len * 0.55, 4, 2.2, i ? -0.6 : 0.6, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.ellipse(vx, y + len + 2, 3.5, 2, 0, 0, 7); ctx.fill();
      });
      ctx.globalAlpha = 1;
    }
    var darkHud = false;
    function draw() {
      var sc = scene(), wt = sc.wt;
      // at night the score turns light so it stays readable
      if ((wt[4] > 0.5) !== darkHud) { darkHud = wt[4] > 0.5; host.classList.toggle('so-dark', darkHud); }
      ctx.save();
      if (shake > 0) ctx.translate((Math.random() - 0.5) * 10 * shake, (Math.random() - 0.5) * 10 * shake);
      var grd = ctx.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, sc.sky[0]); grd.addColorStop(1, sc.sky[1]);
      ctx.fillStyle = grd; ctx.fillRect(-10, -10, W + 20, H + 20);
      // night: stars and a moon
      if (wt[4] > 0.02) {
        ctx.globalAlpha = wt[4]; ctx.fillStyle = '#ffffffaa';
        for (var s = 0; s < 30; s++) ctx.fillRect((s * 97) % W, (s * 53) % (H * 0.6), 1.5, 1.5);
        var mx = W * 0.82, my = H * 0.2;
        ctx.fillStyle = '#f4f1ff'; ctx.beginPath(); ctx.arc(mx, my, 16, 0, 7); ctx.fill();
        ctx.fillStyle = mix(sc.sky[0], sc.sky[1], 0.2); ctx.beginPath(); ctx.arc(mx + 7, my - 4, 14, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
      // desert: a big low sun
      if (wt[2] > 0.02) {
        ctx.globalAlpha = wt[2];
        var sx = W * 0.72, sy = H * 0.66, glow = ctx.createRadialGradient(sx, sy, 10, sx, sy, 120);
        glow.addColorStop(0, 'rgba(255,240,200,0.9)'); glow.addColorStop(1, 'rgba(255,200,150,0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(sx, sy, 120, 0, 7); ctx.fill();
        ctx.fillStyle = '#fff3d6'; ctx.beginPath(); ctx.arc(sx, sy, 46, 0, 7); ctx.fill();
        ctx.globalAlpha = 1;
      }
      // clouds
      ctx.globalAlpha = sc.ca; ctx.fillStyle = sc.cloud;
      clouds.forEach(function (c) { var x = c.x * W, y = c.y * H, r = 18 * c.s; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.arc(x + r, y - r * 0.4, r * 1.2, 0, 7); ctx.arc(x + r * 2.1, y, r * 0.9, 0, 7); ctx.fill(); });
      ctx.globalAlpha = 1;
      if (wt[3] > 0.02) peaks(wt[3]);
      // hills (dunes in the desert, snow in the mountains) and what grows on them
      var sorted = hills.slice().sort(function (a, b) { return a.x - b.x; });
      ctx.fillStyle = sc.hill;
      ctx.beginPath(); ctx.moveTo(0, H);
      sorted.forEach(function (h) { ctx.quadraticCurveTo(h.x * W, H - h.h * H * 2.2, h.x * W + W * 0.12, H - h.h * H * 0.6); });
      ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
      if (wt[1] > 0.02 || wt[2] > 0.02 || wt[3] > 0.02) sorted.forEach(function (h, i) {
        var top = hillTop(h);
        if (wt[1] > 0.02) fern(top.x, top.y, wt[1]);
        if (wt[2] > 0.02 && i % 2 === 0) cactus(top.x, top.y + 4, wt[2]);
        if (wt[3] > 0.02 && i % 2 === 1) pine(top.x, top.y + 2, wt[3]);
      });
      ctx.fillStyle = sc.ground; ctx.fillRect(0, fy(0.955), W, H);
      if (wt[3] > 0.02) snow(wt[3]); // behind the walls, so the words stay clean
      // walls
      var ww = wallWidth();
      g.walls.forEach(function (w) {
        var L = w.cur, t1 = fy(L.top - L.gap / 2), b1 = fy(L.top + L.gap / 2), t2 = fy(L.bottom - L.gap / 2), b2 = fy(L.bottom + L.gap / 2);
        ctx.fillStyle = sc.wall;
        roundRect(w.x, -12, ww, t1 + 12, 10); ctx.fill();
        roundRect(w.x, b1, ww, t2 - b1, 10); ctx.fill();
        roundRect(w.x, b2, ww, H - b2 + 12, 10); ctx.fill();
        ctx.fillStyle = sc.edge;
        [t1 - 10, b1, t2 - 10, b2].forEach(function (yy) { roundRect(w.x - 4, yy, ww + 8, 10, 5); ctx.fill(); });
        if (wt[1] > 0.02) { vines(w.x, t1, ww, wt[1], Math.round(w.layout.phase * 10)); vines(w.x, t2, ww, wt[1], Math.round(w.layout.phase * 10) + 3); }
        // the result flash on the chosen gate
        if (w.flash > 0 && w.result) {
          ctx.fillStyle = (w.result === 'ok' ? 'rgba(94,230,168,' : 'rgba(255,107,107,') + (0.45 * w.flash) + ')';
          ctx.fillRect(w.x - 4, 0, ww + 8, H);
        }
        // the two words
        [['top', L.top], ['bottom', L.bottom]].forEach(function (pair) {
          var text = w[pair[0]], y = fy(pair[1]);
          ctx.font = '600 ' + Math.round(Math.max(13, Math.min(17, W / 46))) + 'px Inter, system-ui, sans-serif';
          var tw = ctx.measureText(text).width, bw = tw + 22, bh = 30, bx = w.x + ww / 2 - bw / 2, by = y - bh / 2;
          var reveal = w.done && w.result === 'bad' && pair[0] === w.right;
          ctx.fillStyle = reveal ? '#5ee6a8' : 'rgba(255,255,255,0.94)';
          roundRect(bx, by, bw, bh, 15); ctx.fill();
          ctx.strokeStyle = 'rgba(28,34,51,0.12)'; ctx.lineWidth = 1; ctx.stroke();
          ctx.fillStyle = '#1c2233'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(text, bx + bw / 2, by + bh / 2 + 1);
        });
      });
      // trail and plane
      var px = W * 0.28, py = fy(g.plane.y);
      g.trail.forEach(function (t, i) { ctx.fillStyle = 'rgba(255,255,255,' + (i / g.trail.length * 0.5) + ')'; ctx.beginPath(); ctx.arc(t.x, t.y, 2 + i / 6, 0, 7); ctx.fill(); });
      if (!(g.plane.inv > 0 && Math.floor(g.t * 12) % 2)) {
        ctx.save(); ctx.translate(px, py); ctx.rotate(g.plane.tilt * 0.6);
        ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#1c2233'; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-18, -13); ctx.lineTo(-10, 0); ctx.lineTo(-18, 13); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#dfe6f5'; ctx.beginPath(); ctx.moveTo(22, 0); ctx.lineTo(-10, 0); ctx.lineTo(-18, 13); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#e8b04b'; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(-16, -4); ctx.lineTo(-16, 4); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // particles and floating points
      parts.forEach(function (q) { ctx.globalAlpha = Math.max(0, q.life / q.max); ctx.fillStyle = q.c; ctx.fillRect(q.x, q.y, q.r, q.r); });
      ctx.globalAlpha = 1;
      floats.forEach(function (f) {
        ctx.globalAlpha = Math.min(1, f.life * 1.6); ctx.font = '800 18px Inter, system-ui, sans-serif'; ctx.textAlign = 'left';
        ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(28,34,51,0.55)'; ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = '#ffd166'; ctx.fillText(f.text, f.x, f.y);
      });
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    // ---- loop: runs only while the Games screen is visible and the tab is shown
    function frame(ts) {
      raf = 0;
      if (!visible || document.hidden) { running = false; return; }
      var dt = last ? Math.min(0.05, (ts - last) / 1000) : 0.016; last = ts;
      if (g.mode !== 'paused') { step(dt); stepFx(dt); }
      draw();
      running = true;
      raf = requestAnimationFrame(frame);
    }
    function loop() { if (!raf && visible) { last = 0; raf = requestAnimationFrame(frame); } }

    // ---- input
    host.tabIndex = -1;
    host.addEventListener('pointerdown', function (e) {
      if (e.target.closest('button, input, label, .so-panel')) return;
      if (g.mode === 'play') { e.preventDefault(); flap(); }
    });
    document.addEventListener('keydown', function (e) {
      if (!visible) return;
      var t = e.target, typing = t && (t.tagName === 'INPUT' && t.type !== 'checkbox' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
      if (typing) return;
      if (g.mode === 'play' && (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W')) { e.preventDefault(); flap(); return; }
      if (g.mode === 'over' && (e.key === ' ' || e.key === 'Enter') && !(t && t.closest && t.closest('.so-exit'))) { e.preventDefault(); if (Date.now() - (g.overAt || 0) > 500) start(); return; }
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (g.mode === 'play') { e.preventDefault(); e.stopPropagation(); pause(); }
        else if (g.mode === 'paused' && e.key !== 'Escape') { e.preventDefault(); resume(); }
      }
    });
    pauseBtn.addEventListener('click', function () { if (g.mode === 'play') pause(); else resume(); });
    document.addEventListener('visibilitychange', function () { if (document.hidden) pause(); else loop(); });
    window.addEventListener('blur', function () { pause(); });
    window.addEventListener('resize', function () { if (visible) size(); });

    resetRun(); size(); renderHud(); setPrompt(null); panelReady();
    canvas.setAttribute('aria-label', tr('soar.canvas'));

    return {
      // the Games screen opened or the deck changed
      show: function () {
        visible = true; size();
        if (g.mode === 'ready') { resetRun(); panelReady(); } // picks up a deck chosen meanwhile
        canvas.setAttribute('aria-label', tr('soar.canvas'));
        loop();
      },
      hide: function () { if (g.mode === 'play') pause(); visible = false; },
      refresh: function () { if (g.mode === 'ready') { resetRun(); panelReady(); } },
      start: start,
      // for tests: the run as plain data, and a way to answer the next wall
      _state: function () {
        var w = nextWall();
        return { mode: g.mode, score: g.score, hearts: g.hearts, combo: g.combo, right: g.right, wrong: g.wrong, prompt: w && w.prompt, rightGate: w && w.right,
          planeY: g.plane.y, targetY: w ? (w.right === 'top' ? w.cur.top : w.cur.bottom) : null, wallX: w ? w.x / W : null, stage: g.stage, level: g.level, biome: biome(g.right), speed: tuning(g.passed, g.slow).speed * speedBoost(g.stage, g.slow),
          walls: g.walls.map(function (x) { return { x: x.x / W, amp: x.layout.amp, lead: !!x.lead, done: x.done }; }), wrongWord: w && (w.right === 'top' ? w.bottom : w.top), rightWord: w && w[w.right] };
      },
      _answer: function (ok) {
        if (g.mode !== 'play') return false;
        var w = nextWall(); if (!w) { spawnWall(W * 0.3); w = nextWall(); } if (!w) return false;
        if (g.waiting) { g.waiting = false; hint.hidden = true; }
        var gate = ok ? w.right : (w.right === 'top' ? 'bottom' : 'top');
        g.plane.y = gate === 'top' ? w.cur.top : w.cur.bottom; g.plane.vy = 0; g.plane.inv = 0;
        judge(w); return true;
      }
    };
  }

  return { rules: rules, mount: mount };
});
