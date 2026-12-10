/* Wordzone (formerly Wordex, Vocabulary Master AI, originally WordLoop). No build step. */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };
  var L = window.VMLearning;
  var I18N = window.VMI18n;
  function tr(key, vars) { return I18N ? I18N.t(key, vars) : key; }
  function trn(key, n, vars) { return I18N ? I18N.tn(key, n, vars) : String(n); }
  // v2.46: the version in this script's own URL (?v=…), reused for files loaded later (the arcade bundle)
  var ASSET_V = ((document.currentScript && /[?&]v=([\w.]+)/.exec(document.currentScript.src)) || [])[1] || '';

  // Languages come from languages.js (one list for the app, the AI contract, the server and the tests).
  var LANGUAGES = window.VMLanguages;
  var LANGS = LANGUAGES.LIST;

  var PRESETS = {
    verbs: [
      'to achieve', 'to explore', 'to overcome', 'to notice', 'to hesitate',
      'to encourage', 'to maintain', 'to struggle', 'to appreciate', 'to distinguish'
    ],
    travel: [
      'boarding pass', 'flight delay', 'customs declaration', 'luggage claim',
      'round-trip ticket', 'layover', 'seatbelt', 'emergency exit', 'currency exchange', 'shuttle bus'
    ],
    it: [
      'refactoring', 'pipeline', 'deployment', 'latency', 'concurrency',
      'deadlock', 'payload', 'dependency', 'throughput', 'endpoint'
    ],
    advanced: [
      'serendipity', 'ephemeral', 'ubiquitous', 'resilience', 'eloquent',
      'ambiguity', 'tenacious', 'profound', 'meticulous', 'pragmatic'
    ]
  };

  var BUILTIN_DICT = {
    // Presets - Verbs
    'to achieve': 'достигать', 'to explore': 'исследовать', 'to overcome': 'преодолевать',
    'to notice': 'замечать', 'to hesitate': 'колебаться', 'to encourage': 'поощрять',
    'to maintain': 'поддерживать', 'to struggle': 'бороться', 'to appreciate': 'ценить',
    'to distinguish': 'различать', 'to remember': 'помнить', 'to borrow': 'одалживать',
    'to explain': 'объяснять', 'to waste': 'тратить впустую', 'to discover': 'открывать для себя',
    'to improve': 'улучшать', 'to create': 'создавать', 'to develop': 'развивать',
    // Presets - Travel
    'boarding pass': 'посадочный талон', 'flight delay': 'задержка рейса',
    'customs declaration': 'таможенная декларация', 'luggage claim': 'выдача багажа',
    'round-trip ticket': 'билет туда и обратно', 'layover': 'пересадка',
    'seatbelt': 'ремень безопасности', 'emergency exit': 'аварийный выход',
    'currency exchange': 'обмен валюты', 'shuttle bus': 'трансферный автобус',
    // Presets - IT
    'refactoring': 'рефакторинг', 'pipeline': 'пайплайн / конвейер', 'deployment': 'развёртывание',
    'latency': 'задержка отклика', 'concurrency': 'параллелизм', 'deadlock': 'взаимная блокировка',
    'payload': 'полезная нагрузка', 'dependency': 'зависимость', 'throughput': 'пропускная способность',
    'endpoint': 'конечная точка API', 'cache': 'кэш', 'database': 'база данных',
    // Presets - Advanced
    'serendipity': 'счастливая случайность', 'ephemeral': 'мимолётный', 'ubiquitous': 'вездесущий',
    'resilience': 'стрессоустойчивость', 'eloquent': 'красноречивый', 'ambiguity': 'неоднозначность',
    'tenacious': 'упорный / цепкий', 'profound': 'глубокий / фундаментальный',
    'meticulous': 'скрупулёзный', 'pragmatic': 'прагматичный',
    // Everyday words & bidirectional
    'hello': 'привет', 'world': 'мир', 'sunshine': 'солнечный свет', 'weather': 'погода',
    'journey': 'путешествие', 'brave': 'храбрый', 'quiet': 'тихий', 'narrow': 'узкий',
    'advice': 'совет', 'deep': 'глубокий', 'apple': 'яблоко', 'house': 'дом',
    'cat': 'кошка', 'dog': 'собака', 'car': 'машина', 'book': 'книга', 'friend': 'друг',
    'water': 'вода', 'city': 'город', 'street': 'улица', 'time': 'время', 'life': 'жизнь',
    'work': 'работа', 'study': 'учёба', 'success': 'успех', 'dream': 'мечта', 'freedom': 'свобода',
    // Russian to English
    'привет': 'hello', 'мир': 'world', 'погода': 'weather', 'путешествие': 'journey',
    'храбрый': 'brave', 'тихий': 'quiet', 'достигать': 'to achieve', 'совет': 'advice',
    'яблоко': 'apple', 'дом': 'house', 'кошка': 'cat', 'собака': 'dog', 'машина': 'car',
    'книга': 'book', 'друг': 'friend', 'вода': 'water', 'город': 'city', 'успех': 'success'
  };

  var CFG_KEY = 'wordloop.cfg';
  var SESSION_KEY = 'wordloop.session';
  var SOUND_KEY = 'wordloop.sound';
  var CHUNK = 12; // small batches: faster answers, and one failure costs few words

  var state = {
    cfg: { baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini', apiKey: '', target: 'ru', source: 'en', dir: 'mixed', mode: 'flashcard', simple: false, deck: '' },
    serverAvailable: true,
    serverHasKey: false,
    soundEnabled: true,
    cancelled: false,
    cards: [],
    roundQueue: [],
    roundTotal: 0,
    current: null,
    curSide: 'fwd',
    revealed: false,
    round: 1,
    known: 0,
    forgot: 0,
    answers: 0,
    startedAt: 0,
    elapsed: 0,
    timer: null
  };

  /* ---------------- Sound & Speech Synthesis ---------------- */

  var audioCtx = null;
  function getAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      var AC = window.AudioContext || window.webkitAudioContext;
      audioCtx = new AC();
    }
    return audioCtx;
  }

  function playTone(freq, type, duration, gainVal) {
    if (!state.soundEnabled) return;
    try {
      var ctx = getAudioCtx();
      if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      var osc = ctx.createOscillator();
      var gain = ctx.createGain();
      osc.type = type || 'sine';
      osc.frequency.setValueAtTime(freq, ctx.currentTime);
      gain.gain.setValueAtTime(gainVal || 0.1, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch (e) {}
  }

  function playFlipSound() { playTone(340, 'sine', 0.1, 0.08); }
  function playSuccessSound() {
    playTone(523, 'triangle', 0.12, 0.12);
    setTimeout(function () { playTone(659, 'triangle', 0.2, 0.12); }, 80);
  }
  function playForgotSound() {
    playTone(240, 'sine', 0.14, 0.1);
    setTimeout(function () { playTone(180, 'sine', 0.22, 0.1); }, 70);
  }

  // Short arcade cues: the mini-games call these through VMGames.
  function playArcadeFx(kind) {
    if (kind === 'ok') return playSuccessSound();
    if (kind === 'bad') return playForgotSound();
    if (kind === 'tick') return playTone(880, 'square', 0.06, 0.05);
    if (kind === 'hit') return playTone(160, 'sawtooth', 0.12, 0.12);
    if (kind === 'crit') { [660, 880, 1320].forEach(function (f, i) { setTimeout(function () { playTone(f, 'square', 0.09, 0.1); }, i * 55); }); return; }
    if (kind === 'chest') { [523, 784, 1047, 1568].forEach(function (f, i) { setTimeout(function () { playTone(f, 'triangle', 0.14, 0.1); }, i * 70); }); return; }
    if (kind === 'win') { [523, 659, 784, 1047, 1319].forEach(function (f, i) { setTimeout(function () { playTone(f, 'triangle', 0.22, 0.12); }, i * 110); }); return; }
    if (kind === 'lose') { [330, 262, 196].forEach(function (f, i) { setTimeout(function () { playTone(f, 'sine', 0.3, 0.12); }, i * 160); }); return; }
    if (kind === 'cast') return playNoise(0.35, 900, 3200, 0.07);
    if (kind === 'splash') return playNoise(0.28, 400, 1600, 0.09);
    if (kind === 'bite') { playTone(740, 'triangle', 0.07, 0.09); setTimeout(function () { playTone(980, 'triangle', 0.09, 0.09); }, 90); return; }
    if (kind === 'reel') { [392, 494, 587, 784].forEach(function (f, i) { setTimeout(function () { playTone(f, 'square', 0.06, 0.05); }, i * 60); }); }
  }
  // Filtered white noise for water sounds: a sweep from `from` to `to` Hz over `dur` seconds.
  function playNoise(dur, from, to, gainVal) {
    if (!state.soundEnabled) return;
    try {
      var ctx = getAudioCtx(); if (!ctx) return;
      if (ctx.state === 'suspended') ctx.resume();
      var len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), data = buf.getChannelData(0);
      for (var i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      var src = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), gain = ctx.createGain();
      src.buffer = buf; bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(from, ctx.currentTime); bp.frequency.exponentialRampToValueAtTime(to, ctx.currentTime + dur);
      gain.gain.setValueAtTime(gainVal, ctx.currentTime); gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
      src.connect(bp); bp.connect(gain); gain.connect(ctx.destination); src.start(); src.stop(ctx.currentTime + dur);
    } catch (e) {}
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    try { localStorage.setItem(SOUND_KEY, state.soundEnabled ? '1' : '0'); } catch (e) {}
    updateSoundUI();
    toast(tr(state.soundEnabled ? 'toast.soundOn' : 'toast.soundOff'), 'ok', 1400);
    if (state.soundEnabled) playSuccessSound();
  }

  var ICON_SOUND_ON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.2a9 9 0 0 1 0 13.6"/></svg>';
  var ICON_SOUND_OFF = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/></svg>';

  function updateSoundUI() {
    var b = $('btnSound');
    if (b) {
      if (b.classList.contains('set-switch')) b.setAttribute('aria-pressed', String(state.soundEnabled));
      else b.innerHTML = state.soundEnabled ? ICON_SOUND_ON : ICON_SOUND_OFF;
      b.classList.toggle('active', state.soundEnabled);
      if (typeof b.setAttribute === 'function') {
        if (b.classList.contains('set-switch')) b.removeAttribute('aria-label'); // the visible label "Sound" + pressed state
        else b.setAttribute('aria-label', tr(state.soundEnabled ? 'top.soundOff' : 'top.soundOn'));
      }
    }
  }

  /* ---------------- speech: one voice picker for the card buttons, S, listening mode and examples ---------------- */
  var voiceList = [], voicesKnown = false;
  function hasSpeech() { return 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function'; }
  function loadVoices() {
    if (!hasSpeech() || typeof window.speechSynthesis.getVoices !== 'function') return;
    try { voiceList = window.speechSynthesis.getVoices() || []; } catch (e) { voiceList = []; }
    voicesKnown = voiceList.length > 0; // an empty list may only mean "not loaded yet"
    updateSpeakButtons();
    if ($('displayDialog') && !$('displayDialog').hidden) renderVoiceCheck();
  }
  function voiceTag(langCode) { var l = LANGUAGES.get(langCode); return (l && l.voice) || 'en-US'; }
  // false = this device certainly has no voice for the language (unknown counts as available).
  function canSpeak(langCode) {
    if (!hasSpeech()) return false;
    return !voicesKnown || Boolean(LANGUAGES.pickVoice(voiceList, voiceTag(langCode)));
  }
  function speakUnavailableText(langCode) {
    return hasSpeech() ? tr('speak.noVoice', { l: langByCode(langCode).label }) : tr('speak.noSpeech');
  }
  var speakingBtn = null;
  function markSpeaking(btn, on) {
    if (!btn || !btn.classList) return;
    btn.classList.toggle('is-speaking', on);
    if (btn.setAttribute) btn.setAttribute('aria-pressed', on ? 'true' : 'false');
  }
  // Speaks `text` in the language's voice. Returns false (and says why when `btn` was pressed) if it cannot.
  function speakText(text, langCode, btn) {
    if (!text) return false;
    if (!state.soundEnabled) { if (btn) toast(tr('speak.muted'), 'err', 2600); return false; }
    if (!canSpeak(langCode)) { if (btn) toast(speakUnavailableText(langCode), 'err', 4000); return false; }
    try {
      window.speechSynthesis.cancel();
      if (speakingBtn) { markSpeaking(speakingBtn, false); speakingBtn = null; }
      var ut = new SpeechSynthesisUtterance(text);
      ut.lang = voiceTag(langCode);
      var v = LANGUAGES.pickVoice(voiceList, ut.lang);
      if (v) ut.voice = v;
      ut.rate = 0.9;
      if (btn) {
        speakingBtn = btn; markSpeaking(btn, true);
        ut.onend = ut.onerror = function () { markSpeaking(btn, false); if (speakingBtn === btn) speakingBtn = null; };
      }
      window.speechSynthesis.speak(ut);
      return true;
    } catch (e) { if (btn) markSpeaking(btn, false); return false; }
  }
  // Language of what each card button would read right now.
  function frontLang() { return isListen() || state.curSide === 'fwd' ? state.cfg.source : state.cfg.target; }
  function backLang() { return isListen() || state.curSide !== 'fwd' ? state.cfg.source : state.cfg.target; }
  function setSpeakBtn(btn, langCode, titleKey) {
    if (!btn || !btn.setAttribute) return;
    var ok = canSpeak(langCode), label = ok ? tr(titleKey) : speakUnavailableText(langCode);
    btn.disabled = !ok;
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', ok ? tr('card.listen') : label);
  }
  function updateSpeakButtons() {
    if (!state.current) return;
    setSpeakBtn($('btnSpeakFront'), frontLang(), 'card.speakWord');
    setSpeakBtn($('btnSpeakBack'), backLang(), 'card.speakTrans');
    document.querySelectorAll('#cardContext .speak-btn').forEach(function (b) { setSpeakBtn(b, state.cfg.source, 'card.speakExample'); });
  }

  /* ---------------- utils ---------------- */

  var NAV_FOR = { 'screen-start': 'navHome', 'screen-review': 'navHome', 'screen-decks': 'navReady', 'screen-setup': 'navStudy', 'screen-library': 'navLibrary', 'screen-games': 'navGames', 'screen-test': 'navTest', 'screen-progress': 'navProgress', 'screen-grammar': 'navGrammar', 'screen-teacher': 'navTeacher' };
  var CRUMB_FOR = { 'screen-start': 'nav.home', 'screen-review': 'nav.home', 'screen-decks': 'ready.h1', 'screen-setup': 'nav.study', 'screen-library': 'nav.library', 'screen-games': 'nav.games', 'screen-test': 'nav.test', 'screen-progress': 'nav.progress', 'screen-grammar': 'nav.grammar', 'screen-teacher': 'nav.teacher', 'screen-train': 'crumb.train', 'screen-loading': 'crumb.loading' };
  function updateShell(id) {
    document.querySelectorAll('.nav-link').forEach(function (b) {
      var on = b.id === NAV_FOR[id];
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    document.querySelectorAll('#tabbar .tab[data-nav]').forEach(function (t) {
      var on = t.dataset.nav === NAV_FOR[id];
      t.classList.toggle('active', on);
      if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
    });
    var gamesTab = !!(window.matchMedia && window.matchMedia('(max-width:720px)').matches); // phones show Games as its own tab
    var more = $('tabMore'); if (more) more.classList.toggle('active', (gamesTab ? /^(navTest|navReady|navGrammar|navTeacher)$/ : /^(navGames|navTest|navReady|navGrammar|navTeacher)$/).test(NAV_FOR[id] || ''));
    if (document.body) document.body.dataset.screen = id;
    if (window.VMTips) window.VMTips.screen(id);
    var crumb = $('crumbHere');
    if (crumb && CRUMB_FOR[id]) crumb.textContent = tr(CRUMB_FOR[id]);
  }
  /* Desktop: hide / show the left menu; the choice is remembered (the phone keeps its drawer). */
  var SIDE_KEY = 'vm.side-collapsed';
  function desktopWide() { return window.matchMedia ? window.matchMedia('(min-width:1001px)').matches : true; }
  function setSideCollapsed(on, focus) {
    document.body.classList.toggle('side-collapsed', on);
    $('btnSideCollapse').setAttribute('aria-expanded', String(!on));
    if (desktopWide()) $('btnMenu').setAttribute('aria-expanded', String(!on));
    try { localStorage.setItem(SIDE_KEY, on ? '1' : '0'); } catch (e) {}
    if (focus) { var target = on ? $('btnMenu') : $('btnSideCollapse'); if (target && target.focus) target.focus(); }
  }
  var sideOpener = null;
  function setSidebar(open) {
    document.body.classList.toggle('side-open', open);
    $('sideBackdrop').hidden = !open;
    $('btnMenu').setAttribute('aria-expanded', String(open));
    if ($('tabMore')) $('tabMore').setAttribute('aria-expanded', String(open));
    if (open) sideOpener = document.activeElement;
    if (open) { var first = document.querySelector('#sidebar .nav-link'); if (first) first.focus(); }
  }
  function show(id) {
    updateShell(id);
    if (document.body && document.body.classList.contains('side-open')) setSidebar(false);
    var apply = function () {
      document.querySelectorAll('.screen').forEach(function (s) { s.classList.toggle('active', s.id === id); });
      window.scrollTo({ top: 0, behavior: 'smooth' });
      if (window.VMMotion) window.VMMotion.screen(id);
    };
    /* Прогрессивное улучшение: нативный cross-fade между экранами, где поддерживается */
    try {
      var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!window.VMMotion && !reduced && typeof document.startViewTransition === 'function') {
        document.startViewTransition(apply);
        return;
      }
    } catch (e) {}
    apply();
  }

  var toastTimer = null;
  var toastHideTimer = null;
  var importantUntil = 0;
  function toast(msg, type, ms, action) {
    var t = $('toast');
    if (!t) return;
    // A long error message (storage full, offline...) is not replaced by routine confirmations.
    if (type !== 'err' && Date.now() < importantUntil) return;
    importantUntil = type === 'err' && (ms || 0) >= 6000 ? Date.now() + ms : 0;
    t.textContent = msg;
    if (action) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'toast-action'; btn.textContent = action.label;
      btn.onclick = function () { clearTimeout(toastTimer); t.hidden = true; action.run(); };
      t.appendChild(btn);
    }
    t.className = 'toast ' + (type || '') + (action ? ' has-action' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    clearTimeout(toastHideTimer);
    toastTimer = setTimeout(function () {
      try { t.classList.add('out'); } catch (e) {}
      toastHideTimer = setTimeout(function () {
        t.hidden = true;
        try { t.classList.remove('out'); } catch (e) {}
      }, 280);
    }, ms || 3200);
  }

  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var x = a[i]; a[i] = a[j]; a[j] = x;
    }
    return a;
  }

  function langByCode(code) { return LANGUAGES.get(code) || LANGS[0]; }
  // A learnable language other than `code`, for "the two sides must differ" fixes.
  function otherLearnable(code) { return code === 'en' ? 'ru' : 'en'; }
  // Fills a language <select> with the allowed codes; a current value outside them (a legacy deck,
  // learning Russian) stays visible as one extra "archived" option so an existing deck keeps working.
  function fillLangSelect(sel, codes, current) {
    if (!sel) return;
    sel.innerHTML = '';
    codes.forEach(function (code) { var o = document.createElement('option'); o.value = code; o.textContent = langByCode(code).label; sel.appendChild(o); });
    if (current && codes.indexOf(current) < 0 && LANGUAGES.isKnown(current)) {
      var o = document.createElement('option'); o.value = current; o.textContent = langByCode(current).label + ' · ' + tr('lang.archived'); sel.appendChild(o);
    }
    if (current) sel.value = current;
  }
  function canSwapPair(source, target) { return LANGUAGES.canLearn(target) && LANGUAGES.canBeNative(source); }
  function syncLangSelects() {
    fillLangSelect($('sourceLang'), LANGUAGES.LEARN_CODES, state.cfg.source);
    fillLangSelect($('targetLang'), LANGUAGES.NATIVE_CODES, state.cfg.target);
    var b = $('btnSwapLang');
    if (b && b.setAttribute) {
      var ok = canSwapPair(state.cfg.source, state.cfg.target);
      b.disabled = !ok;
      b.setAttribute('title', ok ? tr('lang.swap') : tr('lang.swapOff', { l: langByCode(state.cfg.target).label }));
    }
    if (library && library.decks) renderDeckBars(); // the home bar names the deck the chosen pair will create
  }

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(state.cfg)); } catch (e) {}
    if (account) account.changed();
    updateApiStatus();
  }

  function loadCfg() {
    try {
      var raw = localStorage.getItem(CFG_KEY);
      if (raw) {
        var o = JSON.parse(raw);
        Object.keys(o || {}).forEach(function (k) { if (state.cfg[k] !== undefined) state.cfg[k] = o[k]; });
      }
      var s = localStorage.getItem(SOUND_KEY);
      if (s !== null) state.soundEnabled = s === '1';
    } catch (e) {}
  }

  function saveSession() {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify({
        cards: state.cards, dir: state.cfg.dir, source: state.cfg.source, target: state.cfg.target, round: state.round, at: Date.now(),
        repeat: !!state.repeat, paceDeck: state.paceDeck || null
      }));
      $('resumeBox').hidden = false;
    } catch (e) {}
  }

  /* ---------------- pre-filter & pair parser ---------------- */

  function detectScript(text) {
    if (!text) return null;
    var str = String(text);
    var cyr = (str.match(/[\u0400-\u04FF]/g) || []).length;
    var lat = (str.match(/[a-zA-Z]/g) || []).length;
    if (cyr > lat && cyr >= 2) return 'ru';
    if (lat > cyr && lat >= 2) return 'en';
    return null;
  }

  function parseInput(text) {
    var rawLines = String(text || '').split(/\r?\n/);
    var seen = Object.create(null);
    var items = [];
    var dropped = 0;

    for (var i = 0; i < rawLines.length; i++) {
      var raw = rawLines[i].replace(/^\s*(?:[-*•–—]|\d+[.)])+\s*/, '').trim();
      if (!raw) continue;
      if (/^https?:\/\//i.test(raw) || /[\w.]+@[\w.]+/.test(raw) || /^\d+$/.test(raw)) {
        dropped++;
        continue;
      }

      // Check if line contains multiple pairs separated by commas: e.g. "apple - яблоко, cat - кошка"
      var subPairs = raw.split(/,\s*(?=[^\s,]+(?:\s+[^\s,]+)*\s*(?:[:=]|\s+[-—–]\s+|\t+)\s*)/);

      for (var p = 0; p < subPairs.length; p++) {
        var chunk = subPairs[p].trim();
        if (!chunk) continue;

        // Check for single pair delimiter: - — – : = \t
        var pairMatch = chunk.match(/^([^\s:=].*?)\s*(?:[:=]|\s+[-—–]\s+|\t+)\s*(.+)$/);
        if (pairMatch && pairMatch[1].trim() && pairMatch[2].trim()) {
          var orig = pairMatch[1].trim();
          var trans = pairMatch[2].trim();
          if (!/[\p{L}]/u.test(orig) || /^https?:\/\//i.test(orig) || orig.length > 180) {
            dropped++;
            continue;
          }
          var k = orig.toLowerCase();
          if (seen[k]) { dropped++; continue; }
          seen[k] = 1;
          items.push({ original: orig, translation: trans, hint: '', pretranslated: true });
        } else {
          // Line without pair delimiter: split by commas / semicolons / bullets
          var parts = chunk.split(/[,;•]+/);
          for (var j = 0; j < parts.length; j++) {
            var single = parts[j].trim();
            if (!single) continue;
            if (!/[\p{L}]/u.test(single) || /^https?:\/\//i.test(single) || /[\w.]+@[\w.]+/.test(single) || single.length > 180) {
              dropped++;
              continue;
            }
            var k2 = single.toLowerCase();
            if (seen[k2]) { dropped++; continue; }
            seen[k2] = 1;
            items.push({ original: single, translation: '', hint: '', pretranslated: false });
          }
        }
      }
    }
    return { items: items, dropped: dropped };
  }

  /* ---------------- AI & Translation ---------------- */

  // Asks the server whether it has its own AI key. A slow cold start or a network blip used to switch the AI
  // off for the whole visit (every word then went to the free translator), so transient failures now retry,
  // and only a definite "there is no API here" (404 / 405 / 501) turns the server route off.
  var statusPending = null;
  function checkServerStatus(quick) {
    if (statusPending) return statusPending;
    statusPending = (async function () {
      var waits = quick ? [0] : [0, 1500, 4000];
      for (var i = 0; i < waits.length; i++) {
        if (waits[i]) await new Promise(function (r) { setTimeout(r, waits[i]); });
        try {
          var r = await fetch('/api/ai', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"status"}', signal: AbortSignal.timeout(10000) });
          if (r.ok) {
            var d = await r.json();
            state.serverHasKey = Boolean(d.serverKeyConfigured);
            state.serverProvider = d.provider || '';
            if (d.account && window.VMAccount && L && !account) mountAccount(d.account);
            if (document.body) document.body.classList.toggle('server-ai', state.serverHasKey); // the site's own key: nothing to connect
            state.serverAvailable = true;
            break;
          }
          if (r.status === 404 || r.status === 405 || r.status === 501) { state.serverAvailable = false; break; }
        } catch (e) { /* timeout or offline: try again */ }
      }
      updateApiStatus();
      if (state.serverHasKey || state.cfg.apiKey) healNoAI();
    })().finally(function () { statusPending = null; });
    return statusPending;
  }
  // Before giving up on the AI, ask the server once more (the first check may have failed on a blip).
  async function aiReady() {
    if (!state.serverHasKey && !state.cfg.apiKey && state.serverAvailable !== false && navigator.onLine !== false) await checkServerStatus(true);
    return state.serverHasKey || Boolean(state.cfg.apiKey);
  }

  var ownKeyOpen = false;
  function updateApiStatus() {
    var ind = $('statusIndicator');
    var summ = $('apiSummaryStatus');
    // With the site's own key there is nothing to set up; manual settings stay one click away.
    var siteAI = state.serverHasKey && !state.cfg.apiKey;
    var note = $('serverAiNote'), own = $('apiOwn');
    if (note && own) {
      note.hidden = !siteAI;
      $('serverAiText').textContent = tr('api.serverP', { p: state.serverProvider === 'gemini' ? 'Google Gemini' : tr('api.someAI') });
      own.hidden = siteAI && !ownKeyOpen;
      $('btnOwnKey').setAttribute('aria-expanded', String(!own.hidden));
      $('btnOwnKey').textContent = tr(own.hidden ? 'api.ownKey' : 'api.ownKeyHide');
    }
    if (state.serverHasKey) {
      if (ind) { ind.textContent = tr('status.server'); ind.className = 'status-indicator'; }
      if (summ) { summ.textContent = tr('summ.server'); summ.className = 'api-summary-status'; }
    } else if (state.cfg.apiKey) {
      if (ind) { ind.textContent = tr('status.browserKey'); ind.className = 'status-indicator'; }
      if (summ) { summ.textContent = tr('summ.browserKey'); summ.className = 'api-summary-status'; }
    } else {
      if (ind) { ind.textContent = tr('status.free'); ind.className = 'status-indicator warn'; }
      if (summ) { summ.textContent = tr('summ.free'); summ.className = 'api-summary-status'; }
    }
  }

  function syncProviderChip() {
    var base = String(state.cfg.baseUrl || ''), prov = !state.cfg.apiKey ? 'free'
      : window.VMAICore && window.VMAICore.isGemini(base) ? 'gemini' : /groq\.com/.test(base) ? 'groq' : /openrouter\.ai/.test(base) ? 'openrouter' : /api\.openai\.com/.test(base) ? 'openai' : '';
    document.querySelectorAll('.prov-chip').forEach(function (c) { c.classList.toggle('active', c.dataset.prov === prov); });
    var gem = Boolean(state.cfg.apiKey) && prov === 'gemini';
    if (document.body) document.body.classList.toggle('gemini-on', gem);
    var btn = $('btnSideGemini'); if (btn) btn.textContent = tr(gem ? 'side.cardOn' : 'side.cardBtn');
  }

  function aiError(code, message) { var e = new Error(message || code); e.code = code; return e; }

  // Translates up to 40 words through /api/ai (server key or the user's key) or,
  // without a server, directly with the user's key. Returns validated items.
  // opts (optional): { mode: 'grammar', source, target } — the Grammar Lab uses the same route and key handling.
  async function callAI(words, opts) {
    var AI = window.VMAICore, o = opts || {};
    var request = AI.validateRequest({ words: words, source: o.source || state.cfg.source, target: o.target || state.cfg.target, mode: o.mode });
    if (!request.mode && !AI.translatable(request.source, request.target)) throw aiError('no-key'); // v2.68: other languages are never translated

    if (state.serverAvailable) {
      try {
        var headers = { 'Content-Type': 'application/json' };
        if (state.cfg.apiKey) headers['Authorization'] = 'Bearer ' + state.cfg.apiKey;
        var r = await fetch('/api/ai', {
          method: 'POST',
          headers: headers,
          body: JSON.stringify(Object.assign({ words: request.words, source: request.source, target: request.target, model: state.cfg.model, baseUrl: state.cfg.baseUrl }, request.mode === 'grammar' ? { mode: 'grammar' } : {})),
          signal: AbortSignal.timeout(58000)
        });
        var j = {};
        try { j = await r.json(); } catch (e) {}
        if (r.ok && Array.isArray(j.items)) return j.items;
        if (r.status === 404 || r.status === 405 || r.status === 501 || j.code === 'no-key') state.serverAvailable = false;
        else throw aiError(j.code || 'provider-unavailable', j.error);
      } catch (e) {
        if (e && e.code) throw e;
        throw aiError(e && e.name === 'TimeoutError' ? 'provider-timeout' : 'provider-unavailable'); // retried by aiBatch
      }
    }

    var cfg = state.cfg;
    if (cfg.apiKey) {
      var url = String(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '') + '/chat/completions';
      var res;
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey },
          body: JSON.stringify(AI.buildPayload(request, cfg.model || 'gpt-4o-mini', url)),
          signal: AbortSignal.timeout(45000)
        });
      } catch (e) { throw aiError(e && e.name === 'TimeoutError' ? 'provider-timeout' : 'provider-unavailable'); }
      if (!res.ok) throw aiError(res.status === 401 || res.status === 403 ? 'provider-auth' : res.status === 429 ? 'provider-rate-limit' : 'provider-unavailable');
      var data = {};
      try { data = await res.json(); } catch (e) {}
      var content = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
      return AI.parseResponse(content, request); // throws code 'bad-model-response'
    }

    throw aiError('no-key');
  }

  // Grammar course: the learner's own sentences checked by the AI (mode "check", writing.js).
  // Same route and key handling as callAI; resolves to { verdict, corrected, notes, praise }.
  async function callCheck(payload) {
    var AI = window.VMAICore;
    var request = AI.validateRequest(Object.assign({ mode: 'check' }, payload));
    if (state.serverAvailable) {
      try {
        var headers = { 'Content-Type': 'application/json' };
        if (state.cfg.apiKey) headers['Authorization'] = 'Bearer ' + state.cfg.apiKey;
        var r = await fetch('/api/ai', { method: 'POST', headers: headers, signal: AbortSignal.timeout(45000),
          body: JSON.stringify({ mode: 'check', lang: request.lang, ui: request.ui, topic: request.topic, task: request.task, text: request.text, model: state.cfg.model, baseUrl: state.cfg.baseUrl }) });
        var j = {};
        try { j = await r.json(); } catch (e) {}
        if (r.ok && j.items && typeof j.items === 'object' && j.items.verdict) return j.items;
        if (r.status === 404 || r.status === 405 || r.status === 501 || j.code === 'no-key') state.serverAvailable = false;
        else throw aiError(j.code || 'provider-unavailable', j.error);
      } catch (e) {
        if (e instanceof TypeError) state.serverAvailable = false;
        else throw e;
      }
    }
    var cfg = state.cfg;
    if (cfg.apiKey) {
      var url = String(cfg.baseUrl || 'https://api.openai.com/v1').replace(/\/+$/, '') + '/chat/completions', res;
      try {
        res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.apiKey }, body: JSON.stringify(AI.buildPayload(request, cfg.model || 'gpt-4o-mini', url)), signal: AbortSignal.timeout(45000) });
      } catch (e) { throw aiError(e && e.name === 'TimeoutError' ? 'provider-timeout' : 'provider-unavailable'); }
      if (!res.ok) throw aiError(res.status === 401 || res.status === 403 ? 'provider-auth' : res.status === 429 ? 'provider-rate-limit' : 'provider-unavailable');
      var data = {};
      try { data = await res.json(); } catch (e) {}
      return AI.parseResponse(data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content, request);
    }
    throw aiError('no-key');
  }

  // Chunks that respect the /api/ai limits; over-long phrases go to the free translator.
  function aiChunks(items) {
    var LIM = window.VMAICore.LIMITS, out = [], cur = [], chars = 0;
    items.forEach(function (it) {
      var n = it.original.length;
      if (n > LIM.wordLength) return;
      if (cur.length >= Math.min(CHUNK, LIM.words) || chars + n > LIM.totalChars - 200) { out.push(cur); cur = []; chars = 0; }
      cur.push(it); chars += n;
    });
    if (cur.length) out.push(cur);
    return out;
  }

  /* Free translation fallback engine (MyMemory API + Local dictionary) */
  // After two failed requests in a row the free API is treated as down for the
  // rest of the batch, so an outage costs seconds, not a timeout per word.
  var apiFailures = 0;
  async function translateSingleFree(word, targetCode, sourceCode) {
    var source = sourceCode || state.cfg.source;
    var lower = word.toLowerCase().trim();
    var cached = readTranslationCache(lower, source, targetCode);
    if (cached) return cached;
    if (targetCode === 'ru' && source === 'en' && BUILTIN_DICT[lower]) {
      return BUILTIN_DICT[lower];
    }
    if (targetCode === 'en' && source === 'ru' && BUILTIN_DICT[lower]) {
      return BUILTIN_DICT[lower];
    }

    var isCyrillic = /[а-яё]/i.test(word);
    var srcCode = source || (isCyrillic ? 'ru' : 'en');
    var tgtCode = targetCode || (isCyrillic ? 'en' : 'ru');
    if (srcCode === tgtCode) {
      tgtCode = isCyrillic ? 'en' : 'ru';
    }

    var pairsToTry = [srcCode + '|' + tgtCode, 'autodetect|' + tgtCode];

    for (var i = 0; i < pairsToTry.length; i++) {
      if (apiFailures >= 2) break;
      try {
        var url = 'https://api.mymemory.translated.net/get?q=' + encodeURIComponent(word) + '&langpair=' + pairsToTry[i];
        var res = await fetch(url, { signal: AbortSignal.timeout(8000) });
        apiFailures = res.ok ? 0 : apiFailures + 1;
        if (res.ok) {
          var json = await res.json();
          if (json) {
            var candidates = [];
            if (json.responseData && json.responseData.translatedText) {
              candidates.push({ text: json.responseData.translatedText.trim(), quality: Number(json.responseData.match || 0) * 100 });
            }
            if (Array.isArray(json.matches)) {
              json.matches.forEach(function (m) {
                if (m && m.translation) candidates.push({ text: m.translation.trim(), quality: Number(m.quality || 0) });
              });
            }
            candidates.sort(function (a, b) { return b.quality - a.quality; });

            for (var c = 0; c < candidates.length; c++) {
              var t = candidates[c].text;
              if (!t) continue;
              if (t.toLowerCase() === lower) continue;
              if (/PLEASE SELECT TWO|MYMEMORY WARNING|NO QUERY SPECIFIED|HTML tags/i.test(t)) continue;
              writeTranslationCache(lower, srcCode, tgtCode, t);
              return t;
            }
          }
        }
      } catch (e) { apiFailures++; }
    }
    return '—';
  }

  async function translateBatchFree(items, targetCode) {
    var out = [];
    var total = items.length;
    for (var i = 0; i < total; i++) {
      if (state.cancelled) return null;
      var item = items[i];
      setLoad(
        Math.round(((i + 1) / total) * 100),
        tr('load.free', { i: i + 1, n: total }),
        tr('load.card', { w: item.original })
      );
      var translated = await translateSingleFree(item.original, targetCode);
      out.push({
        original: item.original,
        translation: translated,
        hint: '',
        noAI: true
      });
      // Small pause to be gentle on free API
      if (i < total - 1) await new Promise(function (r) { setTimeout(r, 70); });
    }
    return out;
  }

  function setLoad(pct, step, count) {
    $('loadBar').style.width = Math.max(4, Math.min(100, pct)) + '%';
    if (step) $('loadStep').textContent = step;
    $('loadCount').textContent = count || '';
  }

  // Uzbek side only: Cyrillic → Latin and canonical oʻ / gʻ. The other side (e.g. Russian) is never touched.
  function normalizeUzCards(cards, source, target) {
    (cards || []).forEach(function (c) {
      if (source === 'uz' && c.original) c.original = LANGUAGES.normalizeUz(c.original);
      if (target === 'uz' && c.translation && c.translation !== '—') c.translation = LANGUAGES.normalizeUz(c.translation);
    });
    return cards;
  }

  async function buildCards(parsedItems) {
    var readyCards = [];
    var needTranslation = [];

    parsedItems.forEach(function (it) {
      if (it.pretranslated) readyCards.push(it);
      else needTranslation.push(it);
    });

    if (!needTranslation.length) {
      setLoad(100, tr('load.allPaired'), tr('load.ready', { n: readyCards.length }));
      await new Promise(function (r) { setTimeout(r, 200); });
      return readyCards;
    }
    // v2.68: only English, Russian and Uzbek are translated automatically. An old deck in another language
    // (German, French, Korean…) keeps its words without a translation: the learner writes it in the deck editor.
    if (!autoTranslates(state.cfg.source, state.cfg.target)) { // the caller says why the words have no translation
      return readyCards.concat(needTranslation.map(function (it) { return { original: it.original, translation: '—', hint: '' }; }));
    }

    // AI first, batch by batch. A failed batch is retried, then split in halves, so one bad answer
    // never sends the whole list to the free translator. Words the AI still could not do are marked noAI
    // (badge on the card, "translate again" in the deck menu) instead of getting a fake hint.
    var canTryAI = await aiReady();
    var aiCards = [], left = needTranslation.slice(), lastErr = null;
    if (canTryAI) {
      var parts = aiChunks(needTranslation), done = 0;
      var queue = parts.slice();
      while (queue.length) {
        if (state.cancelled) return null;
        var part = queue.shift();
        setLoad(Math.round((done / needTranslation.length) * 90) + 5,
          parts.length > 1 ? tr('load.aiPart', { i: Math.min(parts.length, parts.length - queue.length), n: parts.length }) : tr('load.aiOne'),
          tr('load.processed', { a: done, b: needTranslation.length }));
        var res = await aiBatch(part.map(function (it) { return it.original; }));
        if (res.items) {
          res.items.forEach(function (c) { aiCards.push(c); });
          done += part.length;
          continue;
        }
        lastErr = res.code;
        if (res.fatal) break; // no key / bad key / rate limit: more requests would fail the same way
        if (part.length > 3) { var mid = Math.ceil(part.length / 2); queue.unshift(part.slice(0, mid), part.slice(mid)); }
        else done += part.length;
      }
      var got = Object.create(null);
      aiCards.forEach(function (c) { got[c.original.toLocaleLowerCase()] = true; });
      left = needTranslation.filter(function (it) { return !got[it.original.toLocaleLowerCase()]; });
      if (!left.length) return readyCards.concat(aiCards);
    }

    // The rest goes to the free translator, marked so it can be redone with the AI later.
    if (canTryAI && lastErr !== 'no-key') {
      var reason = lastErr ? tr('aiErr.' + lastErr) : '';
      if (reason === 'aiErr.' + lastErr) reason = '';
      toast(tr(aiCards.length ? 'toast.aiPartial' : 'toast.aiFailed', { n: left.length }) + (reason ? ' ' + reason : ''), 'err', 7000);
    } else toast(tr('toast.freeTr'), 'ok', 4000);
    var freeCards = await translateBatchFree(left, state.cfg.target);
    if (!freeCards) return null;
    return readyCards.concat(aiCards, freeCards);
  }

  // One AI request with a retry for transient errors. Resolves to { items } or { code, fatal }.
  var FATAL_AI = { 'no-key': 1, 'provider-auth': 1, 'rate-limited': 1, 'forbidden-origin': 1, 'provider-bad-request': 1 };
  var AI_WAITS = [900, 2500]; // pauses before the 2nd and 3rd try (tests may shorten them)
  async function aiBatch(words, opts) {
    var code = null;
    for (var attempt = 0; attempt <= AI_WAITS.length; attempt++) {
      try {
        var parsed = await callAI(words, opts);
        var items = (parsed || []).map(aiCard).filter(function (c) { return c.translation && c.translation !== '—'; });
        if (items.length) return { items: items };
        code = 'bad-model-response';
      } catch (err) {
        code = err.code || (err.message === 'no-key' ? 'no-key' : 'provider-unavailable');
        console.warn('AI batch failed:', code);
        if (FATAL_AI[code]) return { code: code, fatal: true };
      }
      if (state.cancelled || attempt === AI_WAITS.length) break;
      // Gemini's free tier answers 429 for a few seconds when busy: wait longer before the next try
      await new Promise(function (r) { setTimeout(r, code === 'provider-rate-limit' ? AI_WAITS[attempt] * 3 : AI_WAITS[attempt]); });
    }
    return { code: code, fatal: code === 'provider-rate-limit' };
  }
  function aiCard(p) {
    var c = { original: p.original, translation: p.translation || '—', hint: p.hint || '', definition: p.definition || '', examples: p.examples || [] };
    if (Array.isArray(p.meanings) && p.meanings.length > 1) c.meanings = p.meanings;
    if (p.reading) c.reading = p.reading;
    return c;
  }

  /* ---------------- demo ---------------- */

  var DEMO = [
    ['serendipity', 'счастливая случайность', 'нежданная удачная находка'],
    ['to remember', 'помнить', 're + member — «собрать в памяти»'],
    ['journey', 'путешествие', 'long trip, путь вперёд'],
    ['brave', 'храбрый', 'смелый перед опасностью'],
    ['quiet', 'тихий', 'полная тишина'],
    ['to achieve', 'достигать', 'цель + усилие = результат'],
    ['weather', 'погода', 'солнце, дождь, ветер'],
    ['to borrow', 'одалживать', 'взять взаймы и вернуть'],
    ['narrow', 'узкий', 'мало места по бокам'],
    ['to explain', 'объяснять', 'сделать кристально понятным'],
    ['resilience', 'стрессоустойчивость', 'умение держать удар и восстанавливаться'],
    ['to waste', 'тратить впустую', 'время или деньги на ветер'],
    ['deep', 'глубокий', 'дно океана или глубокая мысль'],
    ['to notice', 'замечать', 'взгляд зацепился за деталь']
  ];

  function demoCards() {
    return DEMO.map(function (d) { return { original: d[0], translation: d[1], hint: d[2] }; });
  }

  /* ---------------- training ---------------- */

  var nextCardTimer = null;

  function startTraining(cards, resume) {
    if (!cards || !cards.length) { toast(tr('toast.noWords'), 'err'); return; }

    state.cancelled = false;
    state.repeat = !!(resume && resume.repeat); state.paceDeck = resume && resume.paceDeck || null; state.planDone = false;
    clearTimeout(nextCardTimer);
    nextCardTimer = null;

    state.cards = cards.map(function (c, i) {
      return Object.assign({}, c, { id: i, hint: c.hint || '', streak: c.streak || 0, fails: c.fails || 0 });
    });
    state.roundQueue = shuffle(state.cards.map(function (c) { return c.id; }));
    state.roundTotal = state.cards.length;
    state.current = null;
    state.previewId = null; state.previewSide = null; state.nextRoundQueue = null;
    state.revealed = false;
    state.round = resume ? (resume.round || 1) : 1;
    state.known = 0; state.forgot = 0; state.answers = 0;
    state.startedAt = Date.now(); state.elapsed = 0;
    combo = 0; undoSnap = null;
    answerLocked = false; summaryRecorded = false;
    if (L) { enrichLocalContext(state.cards); archiveCards(); }

    try {
      window.history.pushState({ screen: 'train' }, '');
    } catch (e) {}

    show('screen-train');
    $('topPill').hidden = true; // v2.57.6: the "N cards" pill is no longer shown in the top bar (the count stays for the session)
    $('topPill').textContent = trn('pill.cards', state.cards.length);
    nextCard(true);
    startTimer();
    saveSession();
    updateUndo();
    if (isListen() && (!state.soundEnabled || !('speechSynthesis' in window))) toast(tr('listen.noSound'), 'err', 4000);
    else if (isListen() && !canSpeak(state.cfg.source)) toast(speakUnavailableText(state.cfg.source), 'err', 5000);
    else if (!resume) toast(trn('toast.deckReady', state.cards.length), 'ok');
  }

  function nextCard(first) {
    if (state.cancelled || !state.cards || !state.cards.length) return;
    var trainScreen = $('screen-train');
    if (trainScreen && !trainScreen.classList.contains('active')) return;

    if (!state.roundQueue.length) {
      // v2.66.1: a session of today's words ends after its first round with the summary, so it is clear the
      // portion is done; «Keep looping» goes on with round 2 as before.
      if (state.paceDeck && state.round === 1 && !state.planDone && state.answers) {
        state.planDone = true; state.current = null;
        showSummary(); return; // round 2 starts when the summary closes (hideSummary)
      }
      state.round++;
      // В новом раунде забытые/сложные слова идут первыми
      var sorted = state.cards.slice().sort(function (a, b) {
        return (b.fails - a.fails) || (Math.random() - 0.5);
      });
      state.roundQueue = state.nextRoundQueue || sorted.map(function (c) { return c.id; });
      state.nextRoundQueue = null;
      state.roundTotal = state.cards.length;
      toast(tr('toast.round', { n: state.round }), 'ok', 2600);
      playSuccessSound();
    }

    state.current = state.cards[state.roundQueue.shift()];
    state.revealed = false;
    answerLocked = false;

    if (isListen()) state.curSide = 'fwd';
    else if (state.cfg.dir === 'mixed') state.curSide = state.previewId === state.current.id && state.previewSide ? state.previewSide : (Math.random() < 0.5 ? 'fwd' : 'rev');
    else state.curSide = state.cfg.dir;

    renderCard();
    if (!first && !window.VMMotion) {
      var card = $('card');
      card.classList.remove('pop');
      void card.offsetWidth;
      card.classList.add('pop');
    }
    renderStats();
  }

  function renderCard() {
    var c = state.current;
    if (!c) return;
    var fwd = state.curSide === 'fwd';
    if (L) pendingTypedAnswer = null;
    state.hintLevel = 0;
    var target = langByCode(state.cfg.target);

    $('cardWord').textContent = fwd ? c.original : c.translation;
    // Several meanings: the main one is shown big, the numbered list under it has them all with grammar notes.
    $('cardTrans').textContent = fwd ? (Array.isArray(c.meanings) && c.meanings.length > 1 ? c.meanings[0].translation : c.translation) : c.original;
    // Pinyin (or another reading) sits under the word in the learning language, only when the card has one.
    setReading('cardReading', fwd && !isListen() ? c.reading : '');
    setReading('cardReadingBack', !fwd || isListen() ? c.reading : '');
    $('cardSub').textContent = tr(fwd ? 'card.subFwd' : 'card.subRev');
    $('cardHint').textContent = ''; // v2.44: the memory hook moved to the first press of "Hint", on the front
    if (L) {
      renderCardContext(c);
      $('sessionLanguage').textContent = langByCode(state.cfg.source).label + ' → ' + target.label;
      $('typedAnswer').value = '';
      $('answerFeedback').hidden = true;
    }
    $('cardBadge').textContent = fwd ? tr('card.original') : target.label;
    $('cardBadgeBack').textContent = fwd ? target.label : tr('card.original');
    if (isListen()) {
      $('cardWord').textContent = '🎧';
      $('cardTrans').textContent = c.original;
      $('cardSub').textContent = tr('listen.sub');
      $('cardHint').textContent = c.translation;
      $('cardBadge').textContent = tr('listen.badge');
      $('cardBadgeBack').textContent = tr('card.original');
      setTimeout(function () { if (state.current === c && !state.revealed) speakText(c.original, state.cfg.source); }, 380);
    }
    if (L) $('typedAnswer').placeholder = tr(isListen() ? 'listen.ph' : 'typing.ph');
    // Each face declares its language so long words hyphenate correctly instead of breaking anywhere.
    $('cardWord').lang = isListen() ? '' : (fwd ? state.cfg.source : state.cfg.target);
    $('cardTrans').lang = isListen() || !fwd ? state.cfg.source : state.cfg.target;
    if (L) { cardElLabel(); announce(''); }
    updateSpeakButtons();

    var cardEl = $('card');
    cardEl.classList.remove('flipped');
    cardEl.classList.remove('exit-ok', 'exit-no', 'pop');
    if (cardEl.style) cardEl.style.transform = ''; /* сброс наклона за курсором */
    updateRows();
    if (window.VMMotion) { cardEl.dataset.revealed = 'false'; cardEl.dataset.swipe = String(state.cfg.mode === 'flashcard'); updateNextPreview(); window.VMMotion.card(); }
  }

  // Definition, then each example with its own speaker button (examples are in the learning language).
  var SPEAK_ICON = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/></svg>';
  function renderCardContext(c) {
    var box = $('cardContext');
    if (!box) return;
    box.textContent = '';
    if (c.noAI && c.translation && c.translation !== '—') {
      var warn = h('span', { className: 'context-noai' }, [h('span', { text: tr('card.noAI') })]);
      var again = h('button', { className: 'context-noai-btn', type: 'button', text: tr('card.noAIBtn') });
      again.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); again.disabled = true; retranslateDeck(state.cfg.deck, [c.original]).then(function () { again.disabled = false; }); });
      if (autoTranslates(state.cfg.source, state.cfg.target)) warn.appendChild(again); // other languages: no AI to ask (v2.68)
      box.appendChild(warn);
    }
    if (Array.isArray(c.meanings) && c.meanings.length > 1) {
      var list = h('ol', { className: 'context-meanings' });
      list.setAttribute('aria-label', tr('card.meanings'));
      c.meanings.forEach(function (m) {
        var li = h('li', {}, [h('span', { className: 'meaning-t', text: m.translation })]);
        li.lang = state.cfg.target;
        if (m.note) li.appendChild(h('span', { className: 'meaning-note', text: m.note }));
        list.appendChild(li);
      });
      box.appendChild(list);
    }
    if (state.cfg.simple) return;
    var src = state.cfg.source, srcLabel = langByCode(src).label;
    if (c.definition) {
      var def = h('p', { className: 'ctx-text', text: c.definition }); def.lang = src;
      box.appendChild(h('div', { className: 'ctx-row' }, [h('span', { className: 'ctx-label', text: tr('card.defLabel', { l: srcLabel }) }), def]));
    }
    var exs = (c.examples || []).filter(Boolean);
    if (exs.length) {
      var row = h('div', { className: 'ctx-row' }, [h('span', { className: 'ctx-label', text: tr(exs.length > 1 ? 'card.exLabels' : 'card.exLabel') })]);
      exs.forEach(function (ex) {
        var line = h('p', { className: 'ctx-text ctx-example' });
        line.lang = src;
        var txt = h('span', {}); txt.appendChild(markWord(ex, c.original)); line.appendChild(txt); // one flex item, so no gaps around the mark
        var b = h('button', { className: 'speak-btn speak-mini', type: 'button', 'aria-label': tr('card.speakEx') });
        b.innerHTML = SPEAK_ICON;
        b.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); speakText(ex, src, b); });
        line.appendChild(b);
        row.appendChild(line);
      });
      box.appendChild(row);
    }
  }
  // The studied word inside its example sentence, highlighted. Finds inflected forms too ("rage" → "raged",
  // "boast" → "boasting") by matching the start of a word; phrases are matched as they are. Built from text nodes.
  function markWord(sentence, word) {
    var frag = document.createDocumentFragment();
    var w = String(word || '').replace(/^(to|the|a|an)\s+/i, '').trim(), lower = sentence.toLocaleLowerCase(), at = -1, len = 0;
    if (w && /\s/.test(w)) { at = lower.indexOf(w.toLocaleLowerCase()); len = w.length; }
    else if (w) {
      var stem = w.toLocaleLowerCase().slice(0, Math.max(3, w.length - (w.length > 5 ? 2 : 1)));
      var re = /[\p{L}\p{M}'’-]+/gu, m;
      while ((m = re.exec(sentence))) { if (m[0].toLocaleLowerCase().indexOf(stem) === 0) { at = m.index; len = m[0].length; break; } }
    }
    if (at < 0) { frag.appendChild(document.createTextNode(sentence)); return frag; }
    frag.appendChild(document.createTextNode(sentence.slice(0, at)));
    frag.appendChild(h('mark', { className: 'ctx-mark', text: sentence.slice(at, at + len) }));
    frag.appendChild(document.createTextNode(sentence.slice(at + len)));
    return frag;
  }

  function setReading(id, text) {
    var el = $(id);
    if (!el) return;
    el.textContent = text || '';
    el.hidden = !text;
    if (text) el.lang = state.cfg.source;
  }

  function updateNextPreview() {
    if (!window.VMMotion || !state.cards.length) return;
    var queue = state.roundQueue;
    if (!queue.length) {
      if (!state.nextRoundQueue) state.nextRoundQueue = state.cards.slice().sort(function (a,b) { return (b.fails-a.fails) || (Math.random()-.5); }).map(function (c) { return c.id; });
      queue = state.nextRoundQueue;
    } else state.nextRoundQueue = null;
    var id = queue[0], c = state.cards[id];
    if (!c) return;
    if (id !== state.previewId || !state.previewSide || state.cfg.dir !== 'mixed') state.previewSide = state.cfg.dir === 'mixed' ? (Math.random()<.5 ? 'fwd':'rev') : state.cfg.dir;
    state.previewId = id;
    var fwd = state.previewSide === 'fwd';
    $('nextCardWord').textContent = fwd ? c.original : c.translation;
    $('nextCardBadge').textContent = fwd ? tr('card.original') : langByCode(state.cfg.target).label;
    $('nextCardSub').textContent = tr(fwd ? 'card.subFwd' : 'card.subRev');
    if (isListen()) { $('nextCardWord').textContent = '🎧'; $('nextCardBadge').textContent = tr('listen.badge'); $('nextCardSub').textContent = tr('listen.sub'); }
  }

  function announce(text) { var el = $('srStatus'); if (el) el.textContent = text; }
  function cardElLabel() {
    var c = state.current, card = $('card');
    if (!c || !card.setAttribute) return;
    card.setAttribute('aria-label', state.revealed ? tr('a11y.cardBack', { w: $('cardWord').textContent, a: $('cardTrans').textContent }) : isListen() ? tr('a11y.cardListen') : tr('a11y.cardFront', { w: $('cardWord').textContent }));
  }
  function isListen() { return !!L && state.cfg.mode === 'listen'; }
  function isTyping() { return !!L && (state.cfg.mode === 'typing' || state.cfg.mode === 'listen'); }
  function expectedAnswer() {
    var c = state.current;
    return isListen() || state.curSide !== 'fwd' ? c.original : c.translation;
  }

  function updateRows() {
    var rowH = $('rowHidden');
    var rowS = $('rowShown');
    if (rowH) {
      rowH.hidden = state.revealed;
      rowH.style.display = state.revealed ? 'none' : '';
    }
    if (rowS) {
      rowS.hidden = !state.revealed;
      rowS.style.display = !state.revealed ? 'none' : '';
    }
    if (isTyping()) {
      rowH.hidden = true; rowS.hidden = true;
      $('typingForm').hidden = state.revealed;
      if (!state.revealed) setTimeout(function () { if ($('screen-train').classList.contains('active')) $('typedAnswer').focus(); }, 200);
    } else if (L) $('typingForm').hidden = true;
  }

  function reveal() {
    if (state.revealed || !state.current || answerLocked) return;
    state.revealed = true;
    $('card').classList.add('flipped');
    if (window.VMMotion) $('card').dataset.revealed = 'true';
    if (window.VMMotion) window.VMMotion.flip();
    playFlipSound();
    updateRows();
    if (L) { cardElLabel(); announce(tr('a11y.revealed', { a: $('cardTrans').textContent })); }
    if (isTyping()) {
      pendingTypedAnswer = false;
      showAnswerFeedback(tr('feedback.answer', { a: $('cardTrans').textContent }), true);
    }
  }

  // S and the toolbar button: read whichever side is showing, with the same feedback as the card buttons.
  function speakCurrent() {
    if (!state.current) return;
    if (isListen()) { speakText(state.current.original, state.cfg.source, $('btnSpeakFront')); return; }
    var fwd = state.curSide === 'fwd';
    if (!state.revealed) {
      speakText(fwd ? state.current.original : state.current.translation, fwd ? state.cfg.source : state.cfg.target, $('btnSpeakFront'));
    } else {
      speakText(fwd ? state.current.translation : state.current.original, fwd ? state.cfg.target : state.cfg.source, $('btnSpeakBack'));
    }
  }

  /* Искры при верном ответе — лёгкий акцент без оверкилла */
  function burstSparkles() {
    try {
      var card = $('card');
      if (!card || typeof document.createElement !== 'function') return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var count = 10;
      for (var i = 0; i < count; i++) {
        var s = document.createElement('span');
        s.className = 'sparkle';
        if (s.style && typeof s.style.setProperty === 'function') {
          var a = (Math.PI * 2 * i) / count + Math.random() * 0.4;
          var dist = 70 + Math.random() * 70;
          s.style.setProperty('--tx', (Math.cos(a) * dist).toFixed(1) + 'px');
          s.style.setProperty('--ty', (Math.sin(a) * dist * 0.8).toFixed(1) + 'px');
        }
        card.appendChild(s);
        (function (el) {
          setTimeout(function () { if (el && typeof el.remove === 'function') el.remove(); }, 820);
        })(s);
      }
    } catch (e) {}
  }

  /* Короткая вспышка на карточке: бирюзовая при «знал», розовая при «забыл» */
  function flashCard(cls) {
    try {
      var card = $('card');
      if (!card || !card.classList) return;
      card.classList.remove('flash-ok', 'flash-no');
      if (card.offsetWidth !== undefined) void card.offsetWidth; /* перезапуск анимации */
      card.classList.add(cls);
      setTimeout(function () {
        try { card.classList.remove(cls); } catch (e) {}
      }, 640);
    } catch (e) {}
  }

  /* Плашка, парящая над карточкой: «+1», «🔥 серия ×N» или «вернётся в цикл» */
  var combo = 0;

  function floatLabel(text, kind) {
    try {
      var card = $('card');
      if (!card || typeof document.createElement !== 'function') return;
      var el = document.createElement('span');
      el.className = 'float-label ' + kind;
      el.textContent = text;
      card.appendChild(el);
      setTimeout(function () { if (el && typeof el.remove === 'function') el.remove(); }, 960);
    } catch (e) {}
  }

  /* Кинематографичный выход карточки перед появлением следующей */
  function exitCard(cls) {
    try {
      var card = $('card');
      if (!card || !card.classList) return;
      card.classList.remove('exit-ok', 'exit-no');
      if (card.offsetWidth !== undefined) void card.offsetWidth; /* перезапуск анимации */
      card.classList.add(cls);
    } catch (e) {}
  }

  /* Confetti-финал для сильной сессии */
  function burstConfetti(n) {
    try {
      var summ = $('summary');
      if (!summ || typeof document.createElement !== 'function') return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      var colors = ['#ffc46b', '#ff8a72', '#a78bfa', '#5ee6a8', '#7dd3fc', '#f4f1ea'];
      var count = n || 46;
      for (var i = 0; i < count; i++) {
        var s = document.createElement('span');
        s.className = 'confetti';
        if (s.style && typeof s.style.setProperty === 'function') {
          s.style.setProperty('--l', (3 + Math.random() * 94).toFixed(1) + '%');
          s.style.setProperty('--cx', ((Math.random() - 0.5) * 280).toFixed(0) + 'px');
          s.style.setProperty('--cr', (360 + Math.random() * 720).toFixed(0) + 'deg');
          s.style.setProperty('--dl', (Math.random() * 0.75).toFixed(2) + 's');
          s.style.setProperty('--c', colors[i % colors.length]);
        }
        summ.appendChild(s);
        (function (el) {
          setTimeout(function () { if (el && typeof el.remove === 'function') el.remove(); }, 3800);
        })(s);
      }
    } catch (e) {}
  }

  /* Числа в сводке «набегают» счётчиком */
  function countUpGrid() {
    try {
      var grid = $('summaryGrid');
      if (!grid || typeof grid.querySelectorAll !== 'function') return;
      var cells = grid.querySelectorAll('b');
      if (!cells || !cells.length) return;
      if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      Array.prototype.forEach.call(cells, function (b) {
        var target = parseInt(b.textContent, 10);
        if (isNaN(target) || target <= 0) return; /* время («0:45») не трогаем */
        b.textContent = '0';
        var start = Date.now(), dur = 780;
        var step = function () {
          var p = Math.min(1, (Date.now() - start) / dur);
          var eased = 1 - Math.pow(1 - p, 3);
          b.textContent = String(Math.round(target * eased));
          if (p < 1) setTimeout(step, 16);
        };
        step();
      });
    } catch (e) {}
  }

  /* Короткая подсветка клавиши в подсказках при нажатии */
  function pulseHint(idx) {
    try {
      var keys = document.querySelectorAll('.hint-keys kbd');
      if (!keys || !keys[idx]) return;
      var kb = keys[idx];
      kb.classList.remove('pulse');
      if (kb.offsetWidth !== undefined) void kb.offsetWidth;
      kb.classList.add('pulse');
      setTimeout(function () { try { kb.classList.remove('pulse'); } catch (e) {} }, 460);
    } catch (e) {}
  }

  var answerLocked = false, summaryRecorded = false;
  // rating: 'again' | 'hard' | 'good' | 'easy' (SM-2); defaults from knew.
  function answer(knew, rating) {
    var c = state.current;
    if (!c || answerLocked) return;
    // Even self-assessment must show the correct answer before advancing.
    if (L && !state.revealed) {
      reveal();
      showAnswerFeedback(tr('feedback.answer', { a: $('cardTrans').textContent }), false);
      return;
    }
    answerLocked = true;
    // v2.56.9: a short buzz on phones (Android) — one tick for "knew", a double tap for "again"
    if (navigator.vibrate && window.matchMedia && window.matchMedia('(pointer:coarse)').matches && document.documentElement.dataset.motion !== 'off') { try { navigator.vibrate(knew ? 12 : [16, 60, 16]); } catch (e) {} }
    undoSnap = { card: c, fields: { streak: c.streak, fails: c.fails, box: c.box, due: c.due, ease: c.ease, interval: c.interval, reps: c.reps, lapses: c.lapses }, queue: state.roundQueue.slice(), side: state.curSide,
      known: state.known, forgot: state.forgot, answers: state.answers, combo: combo, round: state.round, roundTotal: state.roundTotal,
      nextRoundQueue: state.nextRoundQueue ? state.nextRoundQueue.slice() : null, day: L ? L.day() : null, knew: knew };

    state.answers++;
    if (knew) {
      combo++;
      state.known++;
      c.streak++;
      playSuccessSound();
      if (!window.VMMotion) {
        burstSparkles(); flashCard('flash-ok'); exitCard('exit-ok');
        floatLabel(combo >= 3 ? tr('float.combo', { n: combo }) : '+1', 'ok');
      }
      // Карточка успешно закреплена в этом раунде
    } else {
      combo = 0;
      state.forgot++;
      c.streak = 0;
      c.fails++;
      playForgotSound();
      if (!window.VMMotion) { flashCard('flash-no'); exitCard('exit-no'); floatLabel(tr('float.back'), 'no'); }
      // Повторяем забытое слово через 2-3 карточки в текущем раунде
      var insertPos = Math.min(state.roundQueue.length, 3);
      state.roundQueue.splice(insertPos, 0, c.id);
    }

    if (L) {
      // Repeating today's words is extra practice: a pass must not push the word days ahead, a miss still counts.
      if (!(state.repeat && knew)) L.schedule(c, knew ? (rating === 'hard' || rating === 'easy' ? rating : 'good') : 'again');
      recordAnswer(knew); hwTrack(knew); archiveCards(); saveSession();
    }
    state.revealed = false;
    // Keep the answer side visible throughout the departure. Reset only after
    // the card has left; otherwise the flip is cut off by the old 180ms timer.
    if (!window.VMMotion) $('card').classList.remove('flipped');
    if (window.VMMotion) updateNextPreview();
    var departureMs = window.VMMotion ? window.VMMotion.depart(knew) : 180;
    clearTimeout(nextCardTimer);
    nextCardTimer = setTimeout(function () {
      nextCardTimer = null;
      nextCard(false);
    }, departureMs);
    renderStats();
    updateUndo();
  }

  var undoSnap = null;
  function updateUndo() { var b = $('btnUndo'); if (b) b.disabled = !undoSnap; }
  function undoAnswer() {
    var s = undoSnap;
    if (!s || !L || !$('screen-train').classList.contains('active')) return;
    clearTimeout(nextCardTimer); nextCardTimer = null;
    Object.assign(s.card, s.fields);
    state.roundQueue = s.queue; state.nextRoundQueue = s.nextRoundQueue; state.round = s.round; state.roundTotal = s.roundTotal;
    state.known = s.known; state.forgot = s.forgot; state.answers = s.answers; combo = s.combo;
    state.current = s.card; state.curSide = s.side; state.revealed = false; answerLocked = false;
    var h = library.history[s.day];
    if (h) { h.answers = Math.max(0, h.answers - 1); if (s.knew) h.correct = Math.max(0, h.correct - 1); }
    undoSnap = null;
    archiveCards(); saveSession(); persistLibrary(); renderDaily();
    renderCard(); renderStats(); updateUndo();
    toast(tr('toast.undone'), 'ok', 1400);
  }

  var lastStats = {};

  /* Обновление ячейки статистики: значение меняется, ячейка коротко «подскакивает» */
  function setStat(id, val) {
    var el = $(id);
    if (!el) return;
    var s = String(val);
    if (el.textContent !== s) el.textContent = s;
    if (lastStats[id] !== undefined && lastStats[id] !== s && el.classList) {
      var host = el.parentNode || el;
      if (host.classList) {
        host.classList.remove('bump');
        if (host.offsetWidth !== undefined) void host.offsetWidth; /* перезапуск анимации */
        host.classList.add('bump');
      }
    }
    lastStats[id] = s;
  }

  // Cards still to go in this round. A forgotten card goes back into the queue while it is still the current one:
  // count it once, so «В очереди» and the bar stay put after «Не помню» (v2.57.8).
  function roundLeft() {
    var cur = state.current, back = cur && state.roundQueue.indexOf(cur.id) >= 0;
    return state.roundQueue.length + (cur && !back ? 1 : 0);
  }
  function renderStats() {
    setStat('stRound', state.round);
    setStat('stKnown', state.known);
    setStat('stForgot', state.forgot);
    setStat('stAcc', state.answers ? Math.round((state.known / state.answers) * 100) + '%' : '—');
    setStat('stLeft', roundLeft());

    /* Прогресс-бар раунда: сколько карточек уже закрыто в этом круге */
    var rb = $('roundBar');
    if (rb && rb.style) {
      var done = Math.max(0, state.roundTotal - roundLeft());
      rb.style.width = (state.roundTotal ? Math.round((done / state.roundTotal) * 100) : 0) + '%';
    }
  }

  function fmtTime(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }

  function startTimer() {
    clearInterval(state.timer);
    state.timer = setInterval(function () {
      if ($('summary').hidden === false) return;
      if (!$('screen-train').classList.contains('active')) return;
      state.elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
      $('stTime').textContent = fmtTime(state.elapsed);
    }, 1000);
  }

  /* ---------------- summary ---------------- */

  /* Плавная заливка кольца точности: --acc от 0 до итогового значения */
  function animateAccuracy(to) {
    var ring = $('sumRing');
    var accEl = $('sumAcc');
    var canSet = ring && ring.style && typeof ring.style.setProperty === 'function';
    if (!canSet && !accEl) return;

    var reduced = false;
    try { reduced = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) {}
    var dur = reduced ? 0 : 850;
    var start = Date.now();

    var step = function () {
      var p = dur ? Math.min(1, (Date.now() - start) / dur) : 1;
      var eased = 1 - Math.pow(1 - p, 3);
      var v = Math.round(to * eased);
      if (canSet) ring.style.setProperty('--acc', v + '%');
      if (accEl) accEl.textContent = v + '%';
      if (p < 1) { setTimeout(step, 16); return; }
      /* кольцо «довольно» — короткий пульс по завершении заливки */
      try {
        if (ring && ring.classList) {
          ring.classList.add('done');
          setTimeout(function () { try { ring.classList.remove('done'); } catch (e) {} }, 950);
        }
      } catch (e) {}
    };
    step();
  }

  function showSummary() {
    if (window.VMTips && state.answers > 0) window.VMTips.sessionDone(); // a practice with answers opens the next sections
    if (state.answers > 0) { var nd = nudgeState(); nd.n = (nd.n || 0) + 1; saveNudge(nd); }
    if (nextCardTimer) {
      clearTimeout(nextCardTimer);
      nextCardTimer = null;
      nextCard(false);
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    state.elapsed = Math.floor((Date.now() - state.startedAt) / 1000);
    if (L && state.answers > 0 && !summaryRecorded) { L.complete(library.streak, L.day()); summaryRecorded = true; persistLibrary(); renderDaily(); }
    hwFlush(); // the teacher's results of a homework deck
    var acc = state.answers ? Math.round((state.known / state.answers) * 100) : 0;
    var mastered = state.cards.filter(function (c) { return c.streak >= 2 && c.fails === 0; }).length;

    /* Кольцо точности заливается счётчиком */
    animateAccuracy(acc);

    $('summaryGrid').innerHTML =
      '<div><b>' + state.cards.length + '</b><span data-i18n="st.cards">' + tr('st.cards') + '</span></div>' +
      '<div><b>' + state.answers + '</b><span data-i18n="st.answers">' + tr('st.answers') + '</span></div>' +
      '<div><b>' + state.known + '</b><span data-i18n="st.known">' + tr('st.known') + '</span></div>' +
      '<div><b>' + state.forgot + '</b><span data-i18n="st.forgot">' + tr('st.forgot') + '</span></div>' +
      '<div><b>' + state.round + '</b><span data-i18n="st.round">' + tr('st.round') + '</span></div>' +
      '<div><b>' + fmtTime(state.elapsed) + '</b><span data-i18n="st.time">' + tr('st.time') + '</span></div>';

    var msg;
    state.summaryMsg = !state.answers ? ['sum.msg0'] : acc >= 90 && mastered ? ['sum.msg90', mastered] : acc >= 90 ? ['sum.msgClean'] : acc >= 65 ? ['sum.msg65'] : ['sum.msgLow'];
    msg = summaryMessage();
    $('summaryMsg').textContent = msg;
    paceNote();

    /* Кинематографичный финал: confetti для уверенной сессии */
    if (!window.VMMotion && state.answers >= 5 && acc >= 60) burstConfetti(acc >= 85 ? 70 : 46);
    countUpGrid();

    var summ = $('summary');
    if (summ) {
      summ.hidden = false;
      summ.style.display = '';
      if (window.VMMotion) window.VMMotion.summary(state.answers > 0);
    }
  }

  // v2.66: after a session of a big deck, say plainly where the day stands: today's new words done, or how many are left.
  function paceNote() {
    var el = $('summaryPace'), d = state.paceDeck && library.decks[state.paceDeck];
    el.hidden = true;
    $('btnNewSet').textContent = tr(d ? 'pace.home' : 'sum.newSet');
    $('btnNextBatch').hidden = true;
    if (!d || !L || !state.answers) return;
    var plan = todayPlan(d);
    // v2.72: words are left in the deck: offer the next portion right here, no trip to Home.
    if (!state.repeat && plan.unseen > 0) { $('btnNextBatch').hidden = false; $('btnNextBatch').textContent = tr('pace.next', { n: Math.min(pace(d).batch || plan.unseen, plan.unseen) }); }
    if (state.repeat) el.textContent = tr('pace.sumRepeat');
    else if (!plan.today && plan.studiedToday) el.textContent = tr('pace.sumDone', { n: plan.studiedToday });
    else if (plan.today) el.textContent = trn('pace.sumLeft', plan.today);
    else return;
    el.hidden = false;
  }
  function summaryMessage() {
    var m = state.summaryMsg || ['sum.msg0'];
    return m.length > 1 ? trn(m[0], m[1]) : tr(m[0]);
  }

  function hideSummary() {
    if (window.VMMotion) window.VMMotion.stop('summaryMotion');
    var summ = $('summary');
    if (summ) {
      summ.hidden = true;
      summ.style.display = 'none';
    }
    state.startedAt = Date.now() - state.elapsed * 1000;
    if (!state.current && state.cards && state.cards.length && !state.cancelled) nextCard(false); // after the end of today's portion
  }

  function startNewSet() {
    // 1. Остановка таймеров тренировки и перехода к следующей карточке
    clearInterval(state.timer);
    state.timer = null;
    clearTimeout(nextCardTimer);
    nextCardTimer = null;

    // 2. Закрытие оверлея сводки
    var summ = $('summary');
    if (summ) {
      summ.hidden = true;
      summ.style.display = 'none';
    }

    // 3. Сброс runtime состояния тренировки
    state.cards = [];
    state.roundQueue = [];
    state.roundTotal = 0;
    state.current = null;
    state.revealed = false;
    state.round = 1;
    state.known = 0;
    state.forgot = 0;
    state.answers = 0;
    state.startedAt = 0;
    state.elapsed = 0;
    state.cancelled = true;
    undoSnap = null;

    // 4. Остановка озвучки речи при смене набора
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }

    // 5. Сброс UI индикаторов и карточек тренировки
    var topPill = $('topPill');
    if (topPill) {
      topPill.hidden = true;
      topPill.textContent = '';
    }
    var card = $('card');
    if (card) {
      card.classList.remove('flipped', 'pop');
    }
    updateRows();
    if ($('cardWord')) $('cardWord').textContent = '—';
    if ($('cardTrans')) $('cardTrans').textContent = '—';
    if ($('cardHint')) $('cardHint').textContent = '';
    if ($('stRound')) $('stRound').textContent = '1';
    if ($('stKnown')) $('stKnown').textContent = '0';
    if ($('stForgot')) $('stForgot').textContent = '0';
    if ($('stAcc')) $('stAcc').textContent = '—';
    if ($('stTime')) $('stTime').textContent = '0:00';
    if ($('stLeft')) $('stLeft').textContent = '0';

    // 6. Очистка сохранённой сессии (так как пользователь начал новый набор)
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch (e) {}
    if ($('resumeBox')) $('resumeBox').hidden = true;

    // 7. v2.58.1: back Home (review for learners with words), the words screen without the learning layer
    if (L) goHome(); else show('screen-setup');

    // 8. Сброс истории браузера при необходимости
    try {
      if (window.history.state && window.history.state.screen === 'train') {
        window.history.replaceState({ screen: 'setup' }, '');
      }
    } catch (e) {}

    // 9. Фокус и выделение поля ввода для удобного ввода новых слов (кросс-браузерно для десктопа и мобильных)
    var input = !L && $('input'); // v2.58.1: Home has no words box — no focus jump, no "type new words" toast
    if (input) {
      input.focus();
      try {
        if (typeof input.setSelectionRange === 'function') {
          input.setSelectionRange(0, input.value.length);
        } else {
          input.select();
        }
      } catch (e) {
        try { input.select(); } catch (e2) {}
      }
    }
    updateInputStat(true);

    if (!L) toast(tr('toast.newSet'), 'ok', 2200);
  }

  function statsText() {
    var acc = state.answers ? Math.round((state.known / state.answers) * 100) : 0;
    return tr('sum.stats', { c: state.cards.length, a: state.answers, p: acc, r: state.round, t: fmtTime(state.elapsed) });
  }

  /* ---------------- pipeline ---------------- */

  async function start() {
    // Words always go into the working deck; without any deck the learner names one first (the typed words come along).
    if (L && !activeDeck()) {
      if (ensureActiveDeck()) onActiveDeckChange();
      else if (parseInput($('input').value).items.length) { openDeckDialog($('input').value); return; }
    }
    if (L && state.cfg.source === state.cfg.target) { toast(tr('toast.diffLangs'), 'err'); return; }
    // An archived pair can still grow an existing deck, but never start a new one.
    if (L && LANGUAGES.isArchivedPair(state.cfg.source, state.cfg.target) && !library.decks[activeDeckKey()]) { toast(tr('lang.archivedNew'), 'err', 5000); return; }
    var raw = $('input').value;
    var parsed = parseInput(raw);
    if (!parsed.items.length) {
      // Nothing typed but a deck with words is chosen: practise that deck (due words first, otherwise all of it).
      var chosen = L && activeDeck();
      if (chosen && chosen.cards.length) { practiceDeck(chosen, 'due'); return; }
      toast(tr('toast.pasteWords'), 'err');
      $('input').focus();
      return;
    }

    state.cancelled = false;
    apiFailures = 0;
    show('screen-loading');
    $('loadTitle').textContent = tr('load.processing');
    setLoad(8, tr('load.analyzing'), tr('load.selected', { n: parsed.items.length }) + (parsed.dropped ? tr('load.droppedN', { n: parsed.dropped }) : ''));

    try {
      var cards = await buildCards(parsed.items);
      if (state.cancelled) { show('screen-setup'); return; }
      if (!cards || !cards.length) throw new Error(tr('err.noCards'));
      normalizeUzCards(cards, state.cfg.source, state.cfg.target);
      var ready = cards.filter(function (c) { return c.translation && c.translation !== '—'; });
      var missing = cards.filter(function (c) { return ready.indexOf(c) < 0; });
      // Untranslated words go to the library and are retried when the network is back.
      if (L && missing.length) saveUntranslated(missing);
      if (L) clearDraft();
      if (L && !ready.length) {
        show('screen-setup');
        var other = !autoTranslates(state.cfg.source, state.cfg.target); // v2.68: not a failure — these languages are never translated
        toast(tr(other ? 'lang.noAutoTr' : navigator.onLine === false ? 'toast.allOffline' : 'toast.allFailed'), 'err', 8000);
        return;
      }
      setLoad(100, tr('load.done'), tr('load.cards', { n: ready.length }));
      await new Promise(function (r) { setTimeout(r, 350); });
      startTraining(L ? ready : cards);
      if (L && missing.length) toast(autoTranslates(state.cfg.source, state.cfg.target) ? trn('toast.someMissing', missing.length) : tr('lang.noAutoTr'), 'err', 6000);
      if (L) autoGrammar();
    } catch (e) {
      show('screen-setup');
      toast(e.message || tr('err.generic'), 'err', 5000);
      $('apiBox').open = true;
    }
  }

  /* ---------------- Library, daily practice and lexical resource ---------------- */
  var LIBRARY_KEY = 'vocabulary-master.library.v2';
  var library = { decks: {}, history: {}, goal: 10, streak: { count: 0, last: null, freezes: 2, enabled: true } };
  var pendingTypedAnswer = null, lexical = null, games = null, account = null;
  var CONTEXT = {
    serendipity: ['The chance occurrence of a happy discovery.', 'Finding this little bookshop was pure serendipity.'],
    'to remember': ['To keep something in your memory.', 'I try to remember one new word every day.'],
    journey: ['An act of travelling from one place to another.', 'Our journey across the country took three days.'],
    brave: ['Ready to face danger or difficulty.', 'It was brave of her to speak honestly.'],
    quiet: ['Making little or no noise.', 'We found a quiet place to read.'],
    'to achieve': ['To succeed in reaching a goal through effort.', 'Practice helps us achieve our goals.'],
    weather: ['The conditions of the atmosphere at a given time.', 'The weather changed during the afternoon.'],
    'to borrow': ['To take something with permission and return it later.', 'May I borrow your dictionary?'],
    narrow: ['Having a small distance between two sides.', 'A narrow path leads to the garden.'],
    'to explain': ['To make something clear or easy to understand.', 'Can you explain the rule again?'],
    resilience: ['The ability to recover after difficulties.', 'Her resilience helped her overcome the setback.'],
    'to waste': ['To use something carelessly or without purpose.', 'We should not waste clean water.'],
    deep: ['Extending a long way down from the surface.', 'The lake is surprisingly deep.'],
    'to notice': ['To become aware of something.', 'Did you notice the change in her voice?'],
    apple: ['A round fruit with crisp flesh.', 'She put an apple in her bag.'],
    house: ['A building in which people live.', 'Their house stands beside the river.'],
    water: ['A clear liquid essential for life.', 'Please bring a glass of water.'],
    book: ['Written pages bound together.', 'This book changed my perspective.'],
    cat: ['A small domesticated feline.', 'The cat slept beside the window.'],
    dog: ['A domesticated animal often kept as a companion.', 'The dog waited patiently by the door.']
  };
  function escapeHTML(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; });
  }

  // Destructive library actions (replace by import, delete deck, remove word, clear list)
  // are undoable for a few seconds: toast button or U.
  var libraryUndo = null, libraryUndoTimer = null;
  function offerUndo(message, restore) {
    libraryUndo = restore;
    clearTimeout(libraryUndoTimer);
    libraryUndoTimer = setTimeout(function () { libraryUndo = null; }, 10000);
    toast(message, 'ok', 8000, { label: tr('undo.action'), run: runLibraryUndo });
  }
  function runLibraryUndo() {
    var restore = libraryUndo;
    if (!restore) return false;
    libraryUndo = null; clearTimeout(libraryUndoTimer);
    restore();
    toast(tr('undo.done'), 'ok', 2200);
    return true;
  }
  function snapshotLibrary() { return JSON.parse(JSON.stringify(library)); }
  function restoreLibrary(previous) {
    return function () { library = previous; persistLibrary(); ensureActiveDeck(); renderLibrary(); renderDaily(); onActiveDeckChange(); };
  }

  function swapLanguages() {
    if (activeDeck()) { // the deck keeps its languages: only ready-made pairs in the box are turned around
      var box = $('input'), was = box.value, turned = L.swapPairs(was);
      if (turned !== was) { box.value = turned; updateInputStat(true); saveDraftSoon(); toast(tr('toast.swapPairs').replace(/^\s*[·,—-]?\s*/, ''), 'ok', 1800); }
      else toast(tr('decks.pairLocked') + ' ' + tr('decks.otherLangs'), 'ok', 3000);
      return;
    }
    if (!canSwapPair(state.cfg.source, state.cfg.target)) { toast(tr('lang.swapOff', { l: langByCode(state.cfg.target).label }), 'err'); return; }
    var s = state.cfg.source; state.cfg.source = state.cfg.target; state.cfg.target = s;
    syncLangSelects(); saveCfg();
    var input = $('input'), before = input.value, after = L.swapPairs(before);
    if (after !== before) { input.value = after; updateInputStat(true); }
    var b = $('btnSwapLang'); b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin');
    toast(langByCode(state.cfg.source).label + ' → ' + langByCode(state.cfg.target).label + (after !== before ? tr('toast.swapPairs') : ''), 'ok', 1800);
  }
  function showHint() {
    var c = state.current;
    if (!c || state.revealed || answerLocked) return;
    state.hintLevel = (state.hintLevel || 0) + 1;
    // v2.44: the AI's memory hook comes first (it used to sit on the back, next to the answer); then letters
    var hook = !state.cfg.simple && !isListen() && state.curSide === 'fwd' && c.hint ? c.hint : '';
    $('cardSub').textContent = '💡 ' + (hook && state.hintLevel === 1 ? hook : L.hint(expectedAnswer(), state.hintLevel - (hook ? 1 : 0)));
    if (isTyping()) $('typedAnswer').focus();
  }
  // v2.61 — big decks: a deck's pace is how many new words a day it brings in and how many cards one session holds.
  // 20 and 20 by default; 0 means no limit. Today's plan comes from L.session (reviews first, then new words).
  function pace(d) {
    if (d.cards.length < L.PACE_MIN) return { newPerDay: 0, batch: 0 }; // small decks: no limits
    return { newPerDay: d.newPerDay == null ? L.NEW_PER_DAY : d.newPerDay, batch: d.batch == null ? L.BATCH : d.batch };
  }
  function todayPlan(d) { return L.session(d.cards, pace(d)); }
  function todayCount(d) { return todayPlan(d).today; }
  function practiceDeck(d, mode) {
    setActiveDeck(keyOf(d), true);
    var p = pace(d), cards;
    if (mode === 'today') { // repeat the words met today: practice only, intervals don't grow (see answer())
      cards = L.todays(d.cards);
      if (p.batch && cards.length > p.batch) cards = cards.slice(0, p.batch);
      if (!cards.length) { toast(tr('toast.needTr'), 'err'); return; }
      startTraining(cards); state.repeat = true; state.paceDeck = keyOf(d); saveSession(); return;
    }
    if (mode === 'due' || mode === 'more') {
      var plan = L.session(d.cards, mode === 'more' ? { newPerDay: p.newPerDay, batch: p.batch, extra: true } : p);
      cards = plan.cards;
      if (!cards.length && mode === 'due' && plan.limitReached) { // today's new words are taken: say so, offer more on Home
        toast(tr('pace.doneToday', { n: plan.startedToday }), 'ok', 3200); goHome(); return;
      }
      if (!cards.length && mode === 'due') mode = 'all'; // nothing left to learn or review: go through the deck again
    }
    if (mode !== 'due' && mode !== 'more') {
      var all = mode === 'all';
      cards = L.pick(d.cards, mode);
      // A session takes the most overdue / hardest words, or a random slice of the whole deck.
      if (p.batch && cards.length > p.batch) cards = (all ? shuffle(cards.slice()) : cards).slice(0, p.batch);
    }
    if (!cards.length) { toast(tr(mode === 'hard' ? 'toast.noHard' : 'toast.needTr'), mode === 'hard' ? 'ok' : 'err'); return; }
    startTraining(cards);
    if (mode === 'due' || mode === 'more') state.paceDeck = keyOf(d);
  }
  function reverseDeck(d) {
    if (!canSwapPair(d.source, d.target)) { toast(tr('lang.swapOff', { l: langByCode(d.target).label }), 'err'); return; }
    var key = d.name ? Object.keys(library.decks).find(function (k) { var x = library.decks[k]; return x.source === d.target && x.target === d.source && x.name === d.name + ' ⇄'; }) || L.deckKey(d.target, d.source, L.deckId()) : L.deckKey(d.target, d.source);
    if (!library.decks[key] && !deckRoom()) { noRoom(); return; }
    var rev = library.decks[key] || { source: d.target, target: d.source, name: pairLabel({ source: d.target, target: d.source }), cards: [], created: Date.now() };
    if (d.name) rev.name = d.name + ' ⇄';
    var added = 0;
    L.reverseCards(d.cards).forEach(function (c) {
      if (rev.cards.some(function (x) { return x.original.toLowerCase() === c.original.toLowerCase(); })) return;
      c.added = Date.now(); rev.cards.push(c); added++;
    });
    library.decks[key] = rev; persistLibrary(); renderLibrary(); renderSideDecks();
    toast(added ? tr('toast.reversed', { p: langByCode(rev.source).label + ' → ' + langByCode(rev.target).label, n: trn('words.count', added) }) : tr('toast.reverseSame'), 'ok');
  }
  // v2.62: copy text that works where the Clipboard API is refused (embedded browsers, older Safari, no focus):
  // try the API, then the old copy command on a hidden text box. Resolves to true when the text was copied.
  async function copyText(text) {
    try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch (e) {}
    var ta = document.createElement('textarea'), active = document.activeElement, ok = false;
    ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;';
    document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta); if (active && active.focus) active.focus({ preventScroll: true });
    return ok;
  }
  async function copyDeck(d) {
    var text = d.cards.map(function (c) { return c.original + ' - ' + c.translation; }).join('\n');
    if (await copyText(text)) toast(tr('toast.copied'), 'ok');
    else {
      var link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      link.download = d.source + '-' + d.target + '.txt'; link.click();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    }
  }
  // Builds DOM nodes; user text always goes through textContent and is never parsed as HTML.
  function h(tag, props, children) {
    var node = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) {
      if (k === 'text') node.textContent = props[k];
      else if (k === 'className') node.className = props[k];
      else node.setAttribute(k, props[k]);
    });
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return node;
  }
  function highlighted(tag, text, q) {
    var s = String(text || ''), i = s.toLocaleLowerCase().indexOf(q);
    if (i < 0) return h(tag, { text: s });
    return h(tag, {}, [s.slice(0, i), h('mark', { text: s.slice(i, i + q.length) }), s.slice(i + q.length)]);
  }
  function renderSearch() {
    var box = $('searchResults'), q = $('librarySearch').value.toLocaleLowerCase().trim();
    $('libraryGrid').hidden = !!q; box.hidden = !q;
    box.textContent = '';
    if (!q) return;
    var hits = [];
    Object.keys(library.decks).forEach(function (key) {
      var d = library.decks[key];
      d.cards.forEach(function (c) { if ((c.original + '\n' + c.translation).toLocaleLowerCase().indexOf(q) >= 0) hits.push({ d: d, c: c }); });
    });
    box.appendChild(h('p', { className: 'search-head', text: hits.length ? tr('search.found', { n: hits.length }) : tr('search.none', { q: q }) }));
    hits.slice(0, 100).forEach(function (hit) {
      box.appendChild(h('div', { className: 'saved-word' }, [
        highlighted('strong', hit.c.original, q),
        highlighted('span', hit.c.translation, q),
        h('span', { className: 'deck-kicker', text: langByCode(hit.d.source).label + ' → ' + langByCode(hit.d.target).label + (hit.c.fails ? tr('search.mistakes', { n: hit.c.fails }) : '') })
      ]));
    });
  }
  function renderActivity() {
    var days = L.activity(library.history, 84, L.day());
    var p = days[0].date.split('-').map(Number);
    var pad = (new Date(p[0], p[1] - 1, p[2]).getDay() + 6) % 7; // first column starts on Monday
    var cells = [];
    for (var i = 0; i < pad; i++) cells.push('<i class="pad"></i>');
    days.forEach(function (d) {
      var lvl = !d.answers ? 0 : d.answers >= library.goal ? 4 : Math.min(3, 1 + Math.floor(d.answers * 3 / library.goal));
      cells.push('<i class="l' + lvl + '" title="' + d.date + ': ' + trn('act.answers', d.answers) + '"></i>');
    });
    $('activityMap').innerHTML = cells.join('');
    var active = days.filter(function (d) { return d.answers; }).length;
    var answers = days.reduce(function (n, d) { return n + d.answers; }, 0);
    var words = 0, mastered = 0;
    Object.keys(library.decks).forEach(function (k) { library.decks[k].cards.forEach(function (c) { words++; if (c.streak >= 2) mastered++; }); });
    $('activityStats').textContent = trn('act.days', active) + ' · ' + trn('act.answers', answers) + ' · ' + trn('words.count', words) + ' · ' + tr('act.mastered', { n: mastered });
  }

  function saveUntranslated(cards) {
    var d = targetDeck();
    cards.forEach(function (card) {
      var known = d.cards.some(function (c) { return c.original.toLowerCase() === card.original.toLowerCase(); });
      if (!known) d.cards.push({ original: card.original, translation: '—', hint: '', definition: '', examples: [], streak: 0, fails: 0, added: Date.now() });
    });
    persistLibrary();
  }

  function autoTranslates(source, target) { return window.VMAICore ? window.VMAICore.translatable(source, target) : !LANGUAGES.isArchivedPair(source, target); }
  // Words added offline end up as "—"; translate them once the network is back.
  var retrying = false, retried = Object.create(null);
  async function retryMissingTranslations() {
    if (retrying || navigator.onLine === false) return;
    retrying = true; apiFailures = 0;
    var fixed = 0, budget = 30;
    try {
      for (var key in library.decks) {
        var d = library.decks[key];
        if (!autoTranslates(d.source, d.target)) continue; // other languages are never translated automatically
        for (var i = 0; i < d.cards.length && budget > 0; i++) {
          var c = d.cards[i];
          if ((c.translation && c.translation !== '—') || retried[key + ':' + c.original]) continue;
          retried[key + ':' + c.original] = true; budget--;
          var text = await translateSingleFree(c.original, d.target, d.source);
          if (!text || text === '—') continue;
          c.translation = text; c.noAI = true; fixed++;
          state.cards.forEach(function (sc) { if (sc.original === c.original && (!sc.translation || sc.translation === '—')) sc.translation = text; });
        }
      }
    } finally { retrying = false; }
    if (!fixed) return;
    persistLibrary();
    if ($('screen-library').classList.contains('active')) renderLibrary();
    toast(trn('toast.retried', fixed), 'ok', 3000);
  }

  /* ---------------- Progress screen: SVG charts drawn from SM-2 data ---------------- */
  var progressDays = 7;
  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, children) {
    var node = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { node.setAttribute(k, attrs[k]); });
    (children || []).forEach(function (c) { node.appendChild(c); });
    return node;
  }
  // Day and month names come from the dictionary: Intl often has no Uzbek data and silently falls back to English.
  function parseDay(dateStr) { var p = dateStr.split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }
  function dayLabel(dateStr, offset, short) {
    var d = parseDay(dateStr);
    if (offset === 0) return tr('prog.today');
    return short ? String(d.getDate()) : tr('prog.weekdays').split(',')[d.getDay()];
  }
  function longDate(dateStr) {
    var d = parseDay(dateStr);
    return tr('prog.dateFormat', { d: d.getDate(), m: tr('prog.months').split(',')[d.getMonth()] });
  }
  function addDays(dateStr, n) { var p = dateStr.split('-').map(Number); return L.day(new Date(p[0], p[1] - 1, p[2] + n)); }
  // Bar chart (optionally stacked) + a screen-reader table with the same numbers. The SVG is decorative.
  function barChart(host, labels, series, opts) {
    host.textContent = '';
    // One SVG unit = one CSS pixel (viewBox follows the real width), so labels never stretch.
    var n = labels.length, W = Math.max(280, Math.round(host.clientWidth || 600)), H = 170, top = 18, bottom = 24, plotH = H - top - bottom;
    var totals = labels.map(function (_, i) { return series.reduce(function (s, se) { return s + se.values[i]; }, 0); });
    var dataMax = Math.max(1, Math.max.apply(null, totals));
    // A goal far above the data would flatten every bar: then the scale follows the data and the goal shows as "↑".
    var goalOff = opts.goal && opts.goal.value > dataMax * 2.5;
    var max = goalOff ? dataMax * 1.25 : Math.max(dataMax, opts.goal ? opts.goal.value * 1.08 : 0);
    var slot = W / n, bw = Math.max(3, Math.min(48, slot * 0.66));
    var chart = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'chart-svg', 'aria-hidden': 'true', focusable: 'false' });
    chart.appendChild(svg('line', { x1: 0, x2: W, y1: top + plotH, y2: top + plotH, class: 'chart-axis' }));
    labels.forEach(function (label, i) {
      var x = i * slot + (slot - bw) / 2, y = top + plotH;
      series.forEach(function (se) {
        var h = se.values[i] / max * plotH;
        if (h > 0) { y -= h; chart.appendChild(svg('rect', { x: x.toFixed(1), y: y.toFixed(1), width: bw.toFixed(1), height: Math.max(1, h).toFixed(1), rx: 2, class: se.cls })); }
      });
      if (n <= 7 && totals[i]) { var v = svg('text', { x: (x + bw / 2).toFixed(1), y: (y - 5).toFixed(1), 'text-anchor': 'middle', class: 'chart-value' }); v.textContent = totals[i]; chart.appendChild(v); }
      if (n <= 7 || i % 5 === 0 || i === n - 1) { var t = svg('text', { x: (x + bw / 2).toFixed(1), y: H - 6, 'text-anchor': 'middle', class: 'chart-label' }); t.textContent = label; chart.appendChild(t); }
    });
    if (opts.goal) {
      var gy = goalOff ? top - 4 : +(top + plotH - opts.goal.value / max * plotH).toFixed(1);
      if (!goalOff) chart.appendChild(svg('line', { x1: 0, x2: W, y1: gy, y2: gy, class: 'chart-goal' }));
      var gl = svg('text', { x: W - 4, y: goalOff ? 12 : gy - 5, 'text-anchor': 'end', class: 'chart-goal-label' }); gl.textContent = (goalOff ? '↑ ' : '') + opts.goal.label; chart.appendChild(gl);
    }
    host.appendChild(chart);
    if (opts.caption) host.appendChild(h('figcaption', { className: 'chart-caption', text: opts.caption }));
    if (opts.legend) host.appendChild(h('div', { className: 'chart-legend', 'aria-hidden': 'true' }, series.map(function (se) { return h('span', { className: 'legend-item ' + se.cls, text: se.name }); })));
    host.appendChild(h('table', { className: 'sr-only' }, [
      h('caption', { text: opts.tableCaption }),
      h('thead', {}, [h('tr', {}, [h('th', { scope: 'col', text: opts.columnLabel })].concat(series.map(function (se) { return h('th', { scope: 'col', text: se.name }); })))]),
      h('tbody', {}, labels.map(function (label, i) {
        return h('tr', {}, [h('th', { scope: 'row', text: opts.rowLabels ? opts.rowLabels[i] : label })].concat(series.map(function (se) { return h('td', { text: String(se.values[i]) }); })));
      }))
    ]));
  }
  function allCards() {
    var only = $('progDeck') && $('progDeck').value, out = [];
    Object.keys(library.decks).forEach(function (k) { if (!only || k === only) out = out.concat(library.decks[k].cards); });
    return out;
  }
  function tile(label, value, note) {
    return h('div', { className: 'prog-tile' }, [h('span', { className: 'prog-tile-label', text: label }), h('strong', { text: value }), note ? h('span', { className: 'prog-tile-note', text: note }) : null]);
  }
  function renderProgress() {
    fillDeckSelect($('progDeck'), tr('prog.allDecks'), hasDeck(state.cfg.deck) ? state.cfg.deck : '');
    var cards = allCards(), today = L.day(), now = Date.now();
    var translated = cards.filter(function (c) { return c.translation && c.translation !== '—'; });
    $('progEmpty').hidden = translated.length > 0;
    $('progBody').hidden = !translated.length;
    if (!translated.length) { $('progFresh').hidden = true; return; }
    var practised = Object.keys(library.history || {}).some(function (k) { return library.history[k] && library.history[k].answers > 0; });
    $('progFresh').hidden = practised; // words, but no practice yet: one friendly line instead of empty charts
    $('progBody').hidden = !practised;
    if (!practised) return;
    var fc = L.forecast(cards, progressDays, now), mat = L.maturity(cards), acc = L.accuracy(library.history, 30, today);
    var best = Math.max(L.longestStreak(library.history), library.streak.count);

    renderGoal($('goalStripProg'), true);
    $('progTiles').textContent = '';
    [tile(tr('prog.tileToday'), String(fc.days[0]), fc.fresh ? trn('prog.tileNew', fc.fresh) : ''),
     tile(tr('prog.tileStreak'), trn('streak.days', library.streak.count || 0), tr('prog.tileBest', { n: trn('streak.days', best) })),
     tile(tr('prog.tileAccuracy'), acc.pct == null ? '—' : acc.pct + '%', trn('act.answers', acc.answers)),
     tile(tr('prog.tileWords'), String(translated.length), tr('prog.tileMature', { n: mat.mature }))
    ].forEach(function (t) { $('progTiles').appendChild(t); });

    var fcLabels = fc.days.map(function (_, i) { return dayLabel(addDays(today, i), i, progressDays > 7); });
    var fcRows = fc.days.map(function (_, i) { return i === 0 ? tr('prog.today') : longDate(addDays(today, i)); });
    var fcTotal = fc.days.reduce(function (a, b) { return a + b; }, 0);
    barChart($('forecastChart'), fcLabels, [{ name: tr('prog.reviews'), values: fc.days, cls: 'bar-due' }],
      { caption: tr('prog.forecastCaption', { today: fc.days[0], total: fcTotal, days: progressDays }), tableCaption: tr('prog.forecast'), columnLabel: tr('prog.day'), rowLabels: fcRows });

    var ks = L.knownSeries(library.history, 30, today), learnedNow = L.learnedCount(library);
    ks[ks.length - 1].known = learnedNow; // today is always current
    var plan = library.target && L.planTarget(library.target, learnedNow, today);
    var growthCaption = tr('prog.growthCaption', { n: learnedNow }) + (plan ? ' ' + tr('prog.growthGoal', { t: plan.words, date: longDate(library.target.date) }) : '') +
      (ks.filter(function (d) { return d.known != null; }).length < 3 ? ' ' + tr('prog.growthSoon') : '');
    barChart($('growthChart'), ks.map(function (d, i) { return dayLabel(d.date, i === ks.length - 1 ? 0 : 1, true); }),
      [{ name: tr('prog.learned'), values: ks.map(function (d) { return d.known || 0; }), cls: 'bar-known' }],
      { caption: growthCaption, tableCaption: tr('prog.growth'), columnLabel: tr('prog.day'), rowLabels: ks.map(function (d) { return longDate(d.date); }),
        goal: plan ? { value: plan.words, label: tr('prog.goalLine', { t: plan.words }) } : null });

    var accRows = acc.days.map(function (d) { return longDate(d.date); });
    barChart($('accuracyChart'), acc.days.map(function (d, i) { return dayLabel(d.date, i === acc.days.length - 1 ? 0 : 1, true); }),
      [{ name: tr('prog.correct'), values: acc.days.map(function (d) { return d.correct; }), cls: 'bar-ok' },
       { name: tr('prog.wrong'), values: acc.days.map(function (d) { return d.answers - d.correct; }), cls: 'bar-no' }],
      { caption: acc.answers ? tr('prog.accuracyCaption', { pct: acc.pct, n: trn('act.answers', acc.answers), d: trn('act.days', acc.active) }) : tr('prog.noAnswers'),
        legend: true, tableCaption: tr('prog.accuracy'), columnLabel: tr('prog.day'), rowLabels: accRows });

    var host = $('maturityChart'); host.textContent = '';
    var parts = [{ key: 'fresh', cls: 'm-new', name: tr('prog.mNew') }, { key: 'learning', cls: 'm-learning', name: tr('prog.mLearning') }, { key: 'mature', cls: 'm-mature', name: tr('prog.mMature') }];
    var total = mat.fresh + mat.learning + mat.mature, x = 0;
    var bar = svg('svg', { viewBox: '0 0 600 28', class: 'maturity-svg', 'aria-hidden': 'true', focusable: 'false', preserveAspectRatio: 'none' });
    parts.forEach(function (p) { var w = mat[p.key] / total * 600; if (w > 0) bar.appendChild(svg('rect', { x: x.toFixed(1), y: 0, width: w.toFixed(1), height: 28, class: p.cls })); x += w; });
    host.appendChild(bar);
    host.appendChild(h('ul', { className: 'maturity-legend' }, parts.map(function (p) {
      return h('li', { className: p.cls }, [h('strong', { text: String(mat[p.key]) }), ' ' + p.name + ' · ' + Math.round(mat[p.key] / total * 100) + '%']);
    })));
    host.appendChild(h('figcaption', { className: 'chart-caption', text: (mat.avgEase == null ? '' : tr('prog.avgEase', { e: mat.avgEase.toFixed(2) }) + ' ') + tr('prog.matureHint') }));

    var list = $('weakList'); list.textContent = '';
    var any = false;
    Object.keys(library.decks).forEach(function (key) {
      var d = library.decks[key], weak = L.weakest(d.cards);
      if (!weak.length) return;
      any = true;
      var btn = h('button', { className: 'btn primary', type: 'button', text: tr('prog.practice', { n: weak.length }) });
      btn.onclick = function () { practiceDeck(d, 'weak'); };
      list.appendChild(h('div', { className: 'weak-deck' }, [
        h('div', { className: 'weak-head' }, [h('span', { className: 'deck-kicker', text: langByCode(d.source).label + ' → ' + langByCode(d.target).label }), btn]),
        h('ol', { className: 'weak-words' }, weak.slice(0, 5).map(function (c) {
          return h('li', {}, [h('strong', { text: c.original, lang: d.source }), h('span', { className: c.noAI ? 'tr-noai' : '', title: c.noAI ? tr('card.noAI') : '', text: c.translation, lang: d.target }),
            h('span', { className: 'weak-meta', text: tr('prog.weakMeta', { f: c.fails || 0, e: (c.ease || 2.5).toFixed(2) }) })]);
        }))
      ]));
    });
    if (!any) list.appendChild(h('p', { className: 'mini', text: tr('prog.noWeak') }));
    if (window.VMMotion) window.VMMotion.library();
  }

  /* ---------------- Display settings (theme, text size, contrast, spacing) ---------------- */
  // The inline script in <head> has already applied the saved settings before the first paint.
  var display = null, displayOpener = null;
  function prefersDark() { return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches); }
  function applyDisplay(settings, persist) {
    var D = window.VMDisplay;
    display = D.normalize(settings);
    D.apply(document.documentElement, D.resolve(display, prefersDark()));
    if (persist && !D.save(localStorage, display)) toast(tr('toast.saveFail'), 'err');
    syncDisplayForm();
    // Charts measure their container in CSS pixels, which change with the text size.
    if ($('screen-progress').classList.contains('active')) renderProgress();
    // The browser chrome (address bar, PWA title bar) takes the page colour of the chosen theme.
    var meta = document.querySelector('meta[name="theme-color"]'), bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
    if (meta && bg) meta.setAttribute('content', bg);
  }
  function syncDisplayForm() {
    document.querySelectorAll('input[name="themePick"]').forEach(function (r) { r.checked = r.value === display.theme; });
    document.querySelectorAll('input[name="dispSize"]').forEach(function (r) { r.checked = r.value === display.size; });
    $('dispContrast').checked = display.contrast; $('dispSpacing').checked = display.spacing;
  }
  function readDisplayForm() {
    var pick = function (name) { var c = document.querySelector('input[name="' + name + '"]:checked'); return c ? c.value : null; };
    return { theme: display.theme, size: pick('dispSize'), contrast: $('dispContrast').checked, spacing: $('dispSpacing').checked };
  }
  // Which of the learning languages this device can actually pronounce.
  function renderVoiceCheck() {
    var list = $('voiceList');
    if (!list) return;
    list.textContent = '';
    LANGUAGES.LEARN_CODES.forEach(function (code) {
      var l = langByCode(code), ok = canSpeak(code), known = voicesKnown || !hasSpeech();
      var li = h('li', { className: 'voice-item ' + (!known ? 'is-unknown' : ok ? 'is-ok' : 'is-none') }, [
        h('span', { text: l.flag + ' ' + l.label }),
        h('span', { className: 'voice-state', text: !known ? tr('voice.unknown') : ok ? '✓ ' + tr('voice.ok') : tr('voice.none') })
      ]);
      list.appendChild(li);
    });
  }
  function openDisplay() {
    renderVoiceCheck();
    closeThemeMenu(false);
    displayOpener = $('btnTheme'); // the link lives in the theme menu, which closes now
    syncDisplayForm();
    $('displayDialog').hidden = false;
    var current = document.querySelector('input[name="dispSize"]:checked');
    if (current) current.focus();
  }
  /* Theme menu: five looks plus "follow the system". Picking one applies it at once; Esc, a click
     outside or the button itself closes the menu and focus goes back to the button. */
  function placeThemeMenu() {
    var menu = $('themeMenu'), r = $('btnTheme').getBoundingClientRect();
    if (menu.hidden) return;
    var w = menu.offsetWidth, left = Math.min(Math.max(12, r.right - w), innerWidth - w - 12);
    menu.style.top = Math.round(r.bottom + 10) + 'px';
    menu.style.left = Math.round(left) + 'px';
    // The settings menu scrolls when it is taller than the window (large text sizes zoom the page, so measure).
    menu.style.maxHeight = '';
    var z = menu.getBoundingClientRect().width / (menu.offsetWidth || 1) || 1;
    menu.style.maxHeight = Math.max(220, (innerHeight - 20) / z - menu.offsetTop) + 'px';
  }
  function onThemeOutside(e) {
    if (!$('themeMenu').contains(e.target) && !$('btnTheme').contains(e.target)) closeThemeMenu(false);
  }
  function openThemeMenu() {
    var menu = $('themeMenu');
    syncDisplayForm();
    menu.hidden = false;
    $('btnTheme').setAttribute('aria-expanded', 'true');
    placeThemeMenu();
    var current = menu.querySelector('input[name="themePick"]:checked') || menu.querySelector('input[name="themePick"]');
    current.focus();
    setTimeout(function () { document.addEventListener('pointerdown', onThemeOutside, true); }, 0);
    window.addEventListener('resize', placeThemeMenu);
  }
  function closeThemeMenu(refocus) {
    var menu = $('themeMenu');
    if (menu.hidden) return;
    menu.hidden = true;
    $('btnTheme').setAttribute('aria-expanded', 'false');
    document.removeEventListener('pointerdown', onThemeOutside, true);
    window.removeEventListener('resize', placeThemeMenu);
    if (refocus) $('btnTheme').focus();
  }
  function closeDisplay() {
    $('displayDialog').hidden = true;
    if (displayOpener && displayOpener.focus) displayOpener.focus();
  }
  function initDisplay() {
    if (!window.VMDisplay) return;
    display = window.VMDisplay.load(localStorage);
    applyDisplay(display, false);
    $('btnDisplay').onclick = openDisplay;
    // v2.57.4: "Training mode" lives in Settings (⚙) now, not under the Start button
    $('btnPrefsTraining').onclick = function () { closeThemeMenu(false); $('btnTheme').focus(); openSessionSettings(false); };
    $('btnDisplayClose').onclick = closeDisplay;
    $('btnDisplayReset').onclick = function () { applyDisplay(window.VMDisplay.DEFAULTS, true); };
    $('displayDialog').addEventListener('change', function () { applyDisplay(readDisplayForm(), true); });
    $('btnTheme').onclick = function () { if ($('themeMenu').hidden) openThemeMenu(); else closeThemeMenu(true); };
    $('themeMenu').addEventListener('change', function (e) {
      if (e.target.name === 'themePick') applyDisplay(Object.assign({}, display, { theme: e.target.value }), true);
    });
    $('themeMenu').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeThemeMenu(true); }
      else if (e.key === 'Tab') trapIn(this, e); // keep Tab inside the settings menu
    });
    if (window.matchMedia) {
      var mq = window.matchMedia('(prefers-color-scheme: dark)');
      var follow = function () { if (display.theme === 'system') applyDisplay(display, false); };
      if (mq.addEventListener) mq.addEventListener('change', follow); else if (mq.addListener) mq.addListener(follow);
    }
  }

  /* ---------------- Sharing a deck by link (#deck=…, never sent to a server) ---------------- */
  var shareState = { deck: null, link: '', title: '', opener: null }, previewDeck = null, qrLoading = null;
  function langCodes() { return LANGUAGES.KNOWN_CODES; } // legacy codes too: old links keep opening
  function pairLabel(d) { return langByCode(d.source).label + ' → ' + langByCode(d.target).label; }
  /* ---------------- named decks: several per language pair, one of them "active" on the home screen ---------------- */
  function deckLabel(d) { return d.name || pairLabel(d); }
  function keyOf(d) { return Object.keys(library.decks).find(function (k) { return library.decks[k] === d; }) || null; }
  /* The working deck: the learner picks one (v2.22) and everything — new words, practice, test, games,
     grammar, progress — follows it. state.cfg.deck always names an existing deck while there are decks. */
  function hasDeck(key) { return !!(key && library.decks[key]); }
  function activeDeck() { return hasDeck(state.cfg.deck) ? library.decks[state.cfg.deck] : null; }
  function activeDeckKey() { return hasDeck(state.cfg.deck) ? state.cfg.deck : L.deckKey(state.cfg.source, state.cfg.target); }
  function targetDeck() {
    if (!activeDeck()) { // only reached without any deck: the words get a deck named after the pair
      var key = L.deckKey(state.cfg.source, state.cfg.target);
      library.decks[key] = library.decks[key] || { source: state.cfg.source, target: state.cfg.target, name: pairLabel(state.cfg), cards: [], created: Date.now() };
      state.cfg.deck = key; saveCfg();
      setTimeout(onActiveDeckChange, 0);
    }
    return library.decks[state.cfg.deck];
  }
  // Newest first, the working deck on top.
  function sortedDeckKeys() {
    return Object.keys(library.decks).sort(function (a, b) {
      if (a === state.cfg.deck) return -1; if (b === state.cfg.deck) return 1;
      return (library.decks[b].created || 0) - (library.decks[a].created || 0);
    });
  }
  // Keeps the working deck valid after a delete, an import or an old config: the deck of the current pair, else the newest.
  function ensureActiveDeck() {
    if (hasDeck(state.cfg.deck) || !Object.keys(library.decks).length) { if (!Object.keys(library.decks).length && state.cfg.deck) { state.cfg.deck = ''; saveCfg(); } return false; }
    var keys = Object.keys(library.decks);
    var pair = keys.filter(function (k) { var d = library.decks[k]; return d.source === state.cfg.source && d.target === state.cfg.target; });
    var plain = L.deckKey(state.cfg.source, state.cfg.target);
    var pick = pair.indexOf(plain) >= 0 ? plain : (pair.length ? pair : keys).sort(function (a, b) { return (library.decks[b].created || 0) - (library.decks[a].created || 0); })[0];
    var draft = '';
    try { draft = localStorage.getItem(DRAFT_KEY) || ''; } catch (e) {}
    state.cfg.deck = pick;
    var d = library.decks[pick]; state.cfg.source = d.source; state.cfg.target = d.target;
    saveCfg(); syncLangSelects();
    // v2.21 kept one draft for everyone: it now belongs to the deck chosen for it.
    if (draft) { try { localStorage.removeItem(DRAFT_KEY); if (!localStorage.getItem(draftKey(pick))) localStorage.setItem(draftKey(pick), draft); } catch (e) {} }
    return true;
  }
  function setActiveDeck(key, quiet) {
    if (!hasDeck(key)) return;
    var changed = key !== state.cfg.deck, hadDeck = hasDeck(state.cfg.deck);
    if (changed) saveDraft(); // the old deck keeps what was typed for it
    if (changed && !hadDeck) { // words typed before there was any deck move into the first one
      try { var loose = localStorage.getItem(DRAFT_KEY); localStorage.removeItem(DRAFT_KEY); if (loose && !localStorage.getItem(draftKey(key))) localStorage.setItem(draftKey(key), loose); } catch (e) {}
    }
    state.cfg.deck = key;
    var d = library.decks[key]; state.cfg.source = d.source; state.cfg.target = d.target;
    saveCfg(); syncLangSelects();
    markDeckPicked();
    if (changed) loadDraft();
    onActiveDeckChange();
    if (changed && !quiet) toast(tr('deck.chosen', { n: deckLabel(d) }), 'ok', 1800);
  }
  // Languages follow the working deck; another pair means a new deck (kept for the very first, deck-less visit).
  function releaseDeck() {}
  /* Deck limit (learning.js MAX_DECKS). Every path that would add a new key asks first. */
  function deckRoom() { return !L || L.canAddDeck(library); }
  function deckFullText() { return tr(L.deckCount(library) > L.MAX_DECKS ? 'decks.over' : 'decks.full', { n: L.deckCount(library), m: L.MAX_DECKS, lib: '\u0001' }); }
  function fillFullNote(el) {
    var parts = deckFullText().split('\u0001');
    el.textContent = '';
    el.appendChild(document.createTextNode(parts[0]));
    var a = h('button', { className: 'link', type: 'button', text: tr('decks.fullLib') });
    a.onclick = function () { closeDeckPicker(true); setSidebar(false); navigateLearning('screen-library'); };
    el.appendChild(a);
    el.appendChild(document.createTextNode(parts[1] || ''));
  }
  function noRoom() { toast(deckFullText().replace('\u0001', tr('decks.fullLib')), 'err', 6000); renderSideDecks(); return false; }
  function createDeck(name, source, target) {
    if (!deckRoom()) { noRoom(); return null; }
    // An unnamed first deck of a pair takes the pair's plain key (as before named decks); every other deck gets an id.
    var key = L.cleanName(name) || library.decks[L.deckKey(source, target)] ? L.deckKey(source, target, L.deckId()) : L.deckKey(source, target);
    library.decks[key] = { source: source, target: target, name: L.cleanName(name) || pairLabel({ source: source, target: target }), cards: [], created: Date.now() };
    persistLibrary();
    setActiveDeck(key, true);
    return key;
  }
  // A deck found by its name and pair, or a new one with that name (null when there is no room).
  function namedDeck(name, source, target) {
    var key = Object.keys(library.decks).find(function (k) { var d = library.decks[k]; return d.source === source && d.target === target && d.name === name; });
    return key || createDeck(name, source, target);
  }
  /* Drafts: what was typed but not added yet, one per deck. */
  var DRAFT_KEY = 'vm.draft';
  function draftKey(key) { return DRAFT_KEY + '.' + key; }
  var draftTimer = null;
  function saveDraft() {
    clearTimeout(draftTimer); draftTimer = null;
    if (!hasDeck(state.cfg.deck)) { try { if ($('input').value.trim()) localStorage.setItem(DRAFT_KEY, $('input').value); else localStorage.removeItem(DRAFT_KEY); } catch (e) {} return; }
    try { if ($('input').value.trim()) localStorage.setItem(draftKey(state.cfg.deck), $('input').value); else localStorage.removeItem(draftKey(state.cfg.deck)); } catch (e) {}
  }
  function saveDraftSoon() { clearTimeout(draftTimer); draftTimer = setTimeout(saveDraft, 400); }
  function clearDraft() { clearTimeout(draftTimer); draftTimer = null; try { localStorage.removeItem(hasDeck(state.cfg.deck) ? draftKey(state.cfg.deck) : DRAFT_KEY); } catch (e) {} }
  function loadDraft() {
    var v = '';
    try { v = localStorage.getItem(hasDeck(state.cfg.deck) ? draftKey(state.cfg.deck) : DRAFT_KEY) || ''; } catch (e) {}
    $('input').value = v; updateInputStat(true);
  }
  function restoreDraft() { if (!$('input').value.trim()) loadDraft(); }

  /* One place that redraws everything bound to the working deck. */
  function onActiveDeckChange() {
    renderSideDecks();
    renderHomeDeck();
    renderDeckBars();
    syncDeckSelects();
    var screen = document.querySelector('.screen.active'), id = screen && screen.id;
    if (id === 'screen-library') renderLibrary();
    else if (id === 'screen-review') renderReview();
    else if (id === 'screen-test') { resetTest(); if (games) games.refresh(); }
    else if (id === 'screen-games') renderArcade();
    else if (id === 'screen-progress') renderProgress();
    else if (id === 'screen-grammar') renderGrammar();
  }
  // The section selects stay in the page (hidden) and always hold the working deck.
  function syncDeckSelects() {
    var key = hasDeck(state.cfg.deck) ? state.cfg.deck : '';
    ['quizDeck', 'gameDeck', 'gramBuildDeck', 'gramDeck', 'progDeck', 'homeDeck'].forEach(function (id) {
      var sel = $(id); if (!sel) return;
      if (key && !sel.querySelector('option[value="' + key.replace(/"/g, '') + '"]')) {
        var d = library.decks[key]; sel.appendChild(h('option', { value: key, text: deckLabel(d) }));
      }
      sel.value = key;
    });
  }
  // The Games screen needs a working deck with at least 4 words; otherwise it offers the demo deck.
  /* v2.46: the three big games (Fishing, Café, Defense, ~200 KB) are not part of the first load. They arrive in
     arcade.min.js once the page is idle, or at once when the Games screen opens; a click on a game before then
     waits for the file and goes through. Everything else in the app starts without them. */
  var arcadeMounted = false, arcadeLoading = null, soar = null, slicer = null;
  // v2.54: the Games screen shows two game cards; a card opens its game, «← Все игры» goes back to the cards
  var arcadeOpen = null;
  function mountArcade() {
    if (arcadeMounted || !window.VMSoar) return;
    arcadeMounted = true;
    // v2.53: «Взлёт», the one fast game of the Games screen (replaces Fishing, Café and Defense)
    var gameApi = {
      deck: function () { return hasDeck(state.cfg.deck) ? library.decks[state.cfg.deck] : null; },
      tr: tr, fx: playArcadeFx,
      exit: function () { closeArcade(); }, // «← Все игры» inside a game's panels
      answer: function (card, ok, grade) { if (grade) L.grade(card, ok, null, true); recordAnswer(ok); },
      complete: function () { L.complete(library.streak, L.day()); persistLibrary(); renderDaily(); }
    };
    soar = window.VMSoar.mount(gameApi);
    $('soarStage').removeAttribute('aria-busy');
    // v2.54: «Разрежь слово», the second game
    if (window.VMSlice) {
      slicer = window.VMSlice.mount(gameApi);
      $('sliceStage').removeAttribute('aria-busy');
      window.sliceState = slicer && slicer._state; window.sliceAnswer = slicer && slicer._answer;
    }
    window.soarState = soar && soar._state; window.soarAnswer = soar && soar._answer; // test hooks, like the trainers'
    if ($('screen-games').classList.contains('active')) renderArcade();
  }
  function loadArcade() {
    if (window.VMSoar) { mountArcade(); return Promise.resolve(); }
    if (!arcadeLoading) {
      arcadeLoading = new Promise(function (ok, fail) {
        var s = document.createElement('script');
        s.src = 'arcade.min.js' + (ASSET_V ? '?v=' + ASSET_V : '');
        s.onload = ok; s.onerror = fail;
        document.head.appendChild(s);
      }).then(mountArcade, function () { arcadeLoading = null; toast(tr('toast.arcadeOffline'), 'err', 5000); });
    }
    return arcadeLoading;
  }
  function renderArcade() {
    var d = hasDeck(state.cfg.deck) ? library.decks[state.cfg.deck] : null, ready = !!(d && d.cards.length >= 4);
    if ($('arcadeEmpty')) $('arcadeEmpty').hidden = ready;
    var on = $('screen-games').classList.contains('active'), open = arcadeOpen === 'slice' && !slicer ? null : arcadeOpen;
    if (!soar) open = null;
    $('screen-games').classList.toggle('arcade-on', !!open);
    $('arcadeHub').hidden = !!open; $('arcadeBack').hidden = !open;
    [['soar', 'soarStage', soar], ['slice', 'sliceStage', slicer]].forEach(function (x) {
      var sel = x[0] === open;
      $(x[1]).hidden = !sel;
      if (x[2]) { if (on && sel) x[2].show(); else x[2].hide(); }
    });
    document.querySelectorAll('[data-arcade-meta]').forEach(function (m) { // each card shows its best score
      var best = 0;
      try { best = (JSON.parse(localStorage.getItem(m.dataset.arcadeMeta === 'slice' ? 'vm.slice' : 'vm.soar') || '{}') || {}).best || 0; } catch (e) {}
      m.textContent = best ? tr('arcade.best', { n: best }) : tr('arcade.fresh');
    });
    document.querySelectorAll('[data-arcade-open]').forEach(function (b) { b.disabled = !ready; });
  }
  function openArcade(id) {
    if (!ready4()) return;
    arcadeOpen = id;
    loadArcade().then(function () {
      renderArcade();
      var stage = $(id === 'slice' ? 'sliceStage' : 'soarStage'), play = stage.querySelector('.so-panel:not([hidden]) .so-btn.primary');
      if (play) play.focus({ preventScroll: true });
      $('btnArcadeBack').scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  }
  function closeArcade() {
    var was = arcadeOpen;
    arcadeOpen = null; renderArcade();
    var card = document.querySelector('[data-arcade-open="' + was + '"]');
    if (card) { card.focus({ preventScroll: true }); card.scrollIntoView({ block: 'nearest', behavior: 'instant' }); }
  }
  function ready4() { var d = hasDeck(state.cfg.deck) ? library.decks[state.cfg.deck] : null; return !!(d && d.cards.length >= 4); }
  function renderDeckBars() {
    var d = activeDeck();
    document.querySelectorAll('[data-deck-bar]').forEach(function (bar) {
      var home = bar.dataset.deckBar === 'home';
      bar.textContent = '';
      var info = h('span', { className: 'deck-bar-info' }, [
        h('span', { className: 'deck-bar-label', text: tr('decks.working') }),
        h('strong', { className: 'deck-bar-name', text: d ? deckLabel(d) : home ? tr('decks.autoName', { p: pairLabel(state.cfg) }) : tr('decks.noneYet') }),
        // The pair is shown once: a deck named after its pair gets only the word count underneath.
        h('span', { className: 'deck-bar-meta', text: d ? (deckLabel(d) === pairLabel(d) ? '' : pairLabel(d) + ' · ') + trn('words.count', d.cards.length) : home ? tr('decks.autoMeta') : '' })
      ]);
      var b = h('button', { className: 'chip-btn deck-bar-btn', type: 'button', text: d ? tr('decks.change') : home ? tr('decks.nameIt') : tr('decks.create') });
      if (d) b.setAttribute('aria-label', tr('decks.changeAria', { n: deckLabel(d) }));
      b.onclick = function () { if (d) openDeckPicker(this); else openDeckDialog(); };
      bar.appendChild(info); bar.appendChild(b);
    });
    var locked = !!d;
    ['sourceLang', 'targetLang'].forEach(function (id) { var s = $(id); if (s) s.disabled = locked; });
    if ($('pairLocked')) $('pairLocked').hidden = !locked;
    updatePairSummary();
  }
  /* Sidebar: "My decks". */
  function renderSideDecks() {
    var list = $('sideDecks'); if (!list) return;
    var keys = sortedDeckKeys(), n = keys.length, full = !deckRoom();
    list.textContent = '';
    keys.forEach(function (k) {
      var d = library.decks[k], due = todayCount(d), on = k === state.cfg.deck;
      var b = h('button', { className: 'side-deck' + (on ? ' active' : ''), type: 'button' }, [
        h('span', { className: 'side-deck-name', text: deckLabel(d) }),
        h('span', { className: 'side-deck-meta', text: d.source.toUpperCase() + ' → ' + d.target.toUpperCase() + ' · ' + trn('words.count', d.cards.length) })
      ]);
      if (due) { var badge = h('span', { className: 'side-deck-due', text: String(due) }); badge.setAttribute('title', tr('decks.due', { n: due })); b.appendChild(badge); }
      if (on) b.setAttribute('aria-current', 'true');
      b.title = deckLabel(d) + ' — ' + pairLabel(d);
      var more = h('button', { className: 'side-deck-more', type: 'button', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': tr('deck.menu', { n: deckLabel(d) }), title: tr('deck.menu', { n: deckLabel(d) }), text: '⋯' });
      more.onclick = function (e) {
        e.stopPropagation();
        openDeckMenu(this, [
          { label: tr('deck.edit'), icon: '✎', run: function () { setSidebar(false); openDeckEditor(k); } }
        ].concat(retranslateItem(k, function () { setSidebar(false); }), [
          { label: tr('deck.delete'), icon: '✕', danger: true, run: function () { setSidebar(false); confirmDeleteDeck(k); } }
        ]));
      };
      b.onclick = function () {
        setSidebar(false);
        if (k !== state.cfg.deck) {
          if ($('screen-train').classList.contains('active') || $('screen-loading').classList.contains('active')) navigateLearning('screen-setup');
          setActiveDeck(k);
        }
      };
      list.appendChild(h('li', { className: 'side-deck-row' }, [b, more]));
    });
    renderPhoneDecks(keys);
    $('sideDecksEmpty').hidden = n > 0;
    if ($('sideDecksBlock')) $('sideDecksBlock').hidden = n === 0; // no decks yet: the words box on the home screen makes the first
    var count = $('sideDeckCount');
    count.textContent = n + '/' + L.MAX_DECKS;
    count.setAttribute('aria-label', tr('decks.count', { n: n, m: L.MAX_DECKS }));
    count.classList.toggle('is-full', full);
    var plus = $('btnNewDeck');
    if (full) plus.setAttribute('aria-disabled', 'true'); else plus.removeAttribute('aria-disabled');
    $('sideDeckFull').hidden = !full;
    if (full) fillFullNote($('sideDeckFull'));
  }
  /* "Which deck are we working on?" — once per visit (per browser tab). */
  var PICKED_KEY = 'vm.deck-picked', pickerOpener = null, pickerWaiting = false;
  function markDeckPicked() { try { sessionStorage.setItem(PICKED_KEY, '1'); } catch (e) {} }
  function deckPicked() { try { return sessionStorage.getItem(PICKED_KEY) === '1'; } catch (e) { return true; } }
  function otherOverlayOpen() { return Array.prototype.some.call(document.querySelectorAll('.overlay'), function (o) { return !o.hidden && o.id !== 'deckPicker'; }); }
  function maybePickDeck() {
    if (deckPicked() || !Object.keys(library.decks).length) return;
    if (incomingLink() || otherOverlayOpen()) { pickerWaiting = true; return; }
    pickerWaiting = false;
    openDeckPicker(null);
  }
  function openDeckPicker(opener) {
    pickerOpener = opener || null;
    var list = $('pickerList'), keys = sortedDeckKeys();
    list.textContent = '';
    keys.forEach(function (k) {
      var d = library.decks[k], due = todayCount(d), on = k === state.cfg.deck;
      var b = h('button', { className: 'picker-deck' + (on ? ' selected' : ''), type: 'button', role: 'option', 'data-key': k }, [
        h('span', { className: 'picker-deck-langs', text: d.source.toUpperCase() + ' → ' + d.target.toUpperCase() }),
        h('strong', { className: 'picker-deck-name', text: deckLabel(d) }),
        h('span', { className: 'picker-deck-meta', text: trn('words.count', d.cards.length) + (due ? ' · ' + tr('decks.due', { n: due }) : '') })
      ]);
      b.setAttribute('aria-selected', String(on));
      b.onclick = function () { choosePickerDeck(k); };
      list.appendChild(b);
    });
    var full = !deckRoom();
    $('btnPickerNew').hidden = full;
    $('pickerFull').hidden = !full;
    if (full) fillFullNote($('pickerFull'));
    $('deckPicker').hidden = false;
    var sel = list.querySelector('.selected') || list.firstChild;
    (sel || $('btnPickerNew')).focus();
  }
  function pickerMove(step) {
    var items = Array.prototype.slice.call($('pickerList').querySelectorAll('.picker-deck'));
    if (!items.length) return;
    var i = items.indexOf(document.activeElement);
    if (i < 0) i = items.findIndex(function (b) { return b.classList.contains('selected'); });
    var next = items[(Math.max(0, i) + step + items.length) % items.length];
    items.forEach(function (b) { var on = b === next; b.classList.toggle('selected', on); b.setAttribute('aria-selected', String(on)); });
    next.focus();
  }
  function choosePickerDeck(key) {
    closeDeckPicker(false);
    if (hasDeck(key)) {
      if (key !== state.cfg.deck && ($('screen-train').classList.contains('active') || $('screen-loading').classList.contains('active'))) navigateLearning('screen-setup');
      setActiveDeck(key);
    }
    markDeckPicked();
    onActiveDeckChange();
  }
  function confirmPicker() {
    var sel = $('pickerList').querySelector('.picker-deck.selected') || $('pickerList').querySelector('.picker-deck');
    choosePickerDeck(sel ? sel.dataset.key : state.cfg.deck);
  }
  function closeDeckPicker(keepFocus) {
    if ($('deckPicker').hidden) return;
    $('deckPicker').hidden = true;
    markDeckPicked();
    if (keepFocus) return;
    var back = pickerOpener && document.contains(pickerOpener) ? pickerOpener : document.querySelector('.screen.active h1, .screen.active h2');
    if (back) { if (!back.hasAttribute('tabindex') && !/^(BUTTON|A|INPUT|SELECT|TEXTAREA)$/.test(back.tagName)) back.setAttribute('tabindex', '-1'); back.focus({ preventScroll: true }); }
  }
  function trapIn(container, e) {
    var f = Array.prototype.filter.call(container.querySelectorAll('button,select,input,textarea,a[href]'), function (el) { return !el.disabled && !el.closest('[hidden]') && el.getClientRects().length; });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }
  function fillDeckSelect(sel, firstLabel, keep) {
    sel.innerHTML = '';
    if (firstLabel !== null) sel.appendChild(h('option', { value: '', text: firstLabel }));
    Object.keys(library.decks).sort(function (a, b) { return (library.decks[b].created || 0) - (library.decks[a].created || 0); }).forEach(function (k) {
      var d = library.decks[k];
      sel.appendChild(h('option', { value: k, text: deckLabel(d) + ' · ' + trn('words.count', d.cards.length) }));
    });
    sel.value = keep && library.decks[keep] ? keep : '';
  }
  function renderHomeDeck() {
    var sel = $('homeDeck'); if (!sel) return;
    var has = Object.keys(library.decks).length > 0;
    var key = hasDeck(state.cfg.deck) ? state.cfg.deck : '';
    fillDeckSelect(sel, null, key);
    sel.disabled = !has;
    renderSideDecks(); renderDeckBars();
    var d = key ? library.decks[key] : null;
    $('homeDeckNote').hidden = !d;
    if (d) $('homeDeckNote').textContent = tr('deck.homeNote', { n: deckLabel(d), p: pairLabel(d) });
    renderToday();
    renderSaveNudge();
    updateStartLabel();
  }
  /* Home, top: newcomers (no words yet) see the welcome banner; everyone else sees one clear next step,
     "review the words that are due", or, when nothing is due, "add new words". */
  var todayKey = '';
  // v2.56.8, phones only (CSS shows it at ≤720px): the decks as cards right under "Today" — one tap starts a deck
  // v2.56.12: the library's line under the title is live numbers, not a slogan
  function renderLibStats() {
    var el = $('libStats'); if (!el) return;
    var keys = Object.keys(library.decks).filter(function (k) { return library.decks[k].cards.length; });
    var words = 0, due = 0;
    keys.forEach(function (k) { var c = library.decks[k].cards; words += c.length; due += L.pick(c, 'due').length; });
    el.textContent = keys.length ? tr('lib.stats', { d: trn('lib.decksN', keys.length), w: trn('words.count', words), n: due }) : tr('lib.statsEmpty');
  }
  function renderPhoneDecks(keys) {
    var box = $('phoneDecks'), list = $('phoneDeckList'); if (!box || !list) return;
    list.textContent = '';
    keys.forEach(function (k) {
      var d = library.decks[k], due = todayCount(d), on = k === state.cfg.deck;
      var b = h('button', { className: 'pd-card' + (on ? ' active' : '') + (due ? ' has-due' : ''), type: 'button', 'aria-label': tr('pd.go', { n: deckLabel(d) }) + ' · ' + trn('words.count', d.cards.length) + (due ? ' · ' + tr('decks.due', { n: due }) : '') }, [
        h('span', { className: 'pd-name', text: deckLabel(d) }),
        h('span', { className: 'pd-meta', text: d.source.toUpperCase() + ' → ' + d.target.toUpperCase() + ' · ' + trn('words.count', d.cards.length) }),
        h('span', { className: 'pd-due', text: due ? tr('decks.due', { n: due }) : '✓' })
      ]);
      b.onclick = function () {
        if (d.cards.length) { practiceDeck(d, 'due'); return; }
        setActiveDeck(k); $('input').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('input').focus({ preventScroll: true });
      };
      list.appendChild(h('li', {}, [b]));
    });
    if (deckRoom()) {
      var add = h('button', { className: 'pd-card pd-add', type: 'button' }, [h('span', { className: 'pd-plus', text: '+' }), h('span', { className: 'pd-name', text: tr('pd.new') })]);
      add.onclick = function () { $('btnAddDeck').click(); };
      list.appendChild(h('li', {}, [add]));
    }
    box.hidden = !keys.some(function (k) { return library.decks[k].cards.length; });
  }
  function renderToday() {
    var card = $('todayCard'), hero = $('heroBanner'); if (!card || !hero) return;
    var keys = Object.keys(library.decks).filter(function (k) { return library.decks[k].cards.length; });
    var fresh = !keys.length;
    card.hidden = true; hero.hidden = true; // v2.58.1: «Сегодня» lives on Home only; v2.57.3: no newcomer banner // v2.57.3: the newcomer banner is removed — Home welcomes newcomers now
    if ($('cMore') && $('cMore').dataset.touched !== '1') $('cMore').open = fresh; // "no words at hand?" is open for newcomers only, unless the learner toggled it
    var dueOf = function (k) { return todayCount(library.decks[k]); };
    var key = hasDeck(state.cfg.deck) && library.decks[state.cfg.deck].cards.length ? state.cfg.deck : '';
    if (!key || !dueOf(key)) { // the active deck has nothing due: the deck with the most due words, else stay
      var best = keys.slice().sort(function (a, b) { return dueOf(b) - dueOf(a); })[0];
      if (best && (dueOf(best) || !key)) key = best;
    }
    todayKey = key;
    var btn = $('btnHomePractice'), add = $('btnTodayAdd');
    if (fresh || !key) { btn.hidden = true; return; }
    var d = library.decks[key], due = dueOf(key), ready = L.pick(d.cards, 'all').length;
    $('todayTitle').textContent = due ? trn('today.words', due) : tr('today.clear');
    $('todaySub').textContent = tr(due ? 'today.dueSub' : 'today.clearSub', { n: deckLabel(d) });
    btn.hidden = !ready;
    btn.textContent = tr(due ? 'today.go' : 'deck.practiceAll');
    btn.className = 'btn ' + (due ? 'primary' : 'today-again'); // nothing due: adding words is the main step
    add.className = 'btn today-add' + (due ? '' : ' primary');
    card.classList.toggle('is-clear', !due);
  }
  /* v2.57 home. Newcomers (no words yet) choose: their own words or ready-made decks. Learners with words
     land on review: the cards that are due, the test and the games; adding words is one link away. */
  function hasWords() { return Object.keys(library.decks).some(function (k) { return library.decks[k].cards.length > 0; }); }
  function goHome() { navigateLearning(hasWords() ? 'screen-review' : 'screen-start'); }
  function renderReview() {
    renderToday(); // picks the deck to review (todayKey)
    var d = todayKey && library.decks[todayKey], plan = d ? todayPlan(d) : null, due = plan ? plan.today : 0, ready = d ? L.pick(d.cards, 'all').length : 0;
    var studied = !due && plan ? plan.studiedToday : 0, more = !due && plan && plan.limitReached, b = $('btnReviewCards'), b2 = $('btnReviewMore');
    // today's words (reviews + new) → start. Done for today → repeat today's words, or take more new ones. Else all caught up.
    var done = !due && (more || studied > 0);
    reviewMode = due ? 'due' : studied ? 'today' : more ? 'more' : 'all';
    $('reviewTitle').textContent = due ? trn('today.words', due) : done ? tr('pace.doneTitle') : tr('today.clear');
    $('reviewSub').textContent = !d ? '' : due ? planText(d, plan)
      : done ? (studied ? trn('pace.doneLearned', studied) + ' ' : '') + (more ? tr('pace.doneSub', { u: plan.unseen }) : tr('pace.doneSubAll'))
      : tr('today.clearSub', { n: deckLabel(d) });
    b.hidden = !ready;
    b.textContent = due ? (pace(d).batch && due > pace(d).batch ? tr('pace.goPart', { n: pace(d).batch }) : tr(plan.reviews ? 'today.go' : 'pace.go'))
      : studied ? tr('pace.repeat', { n: Math.min(studied, pace(d).batch || studied) })
      : more ? tr('pace.more', { n: Math.min(pace(d).batch || plan.unseen, plan.unseen) }) : tr('deck.practiceAll');
    // the second step: more new words (when the limit stopped them), else the whole deck once more
    b2.hidden = !(done && ready && studied);
    b2.textContent = more ? tr('pace.more', { n: Math.min(pace(d).batch || plan.unseen, plan.unseen) }) : tr('deck.practiceAll');
    b2.dataset.mode = more ? 'more' : 'all';
    $('reviewToday').classList.toggle('is-clear', !due);
  }
  var reviewMode = 'due';
  // "Deck «SAT»: 12 to review · 20 new" — only the parts that are there
  function planText(d, plan) {
    var parts = [];
    if (plan.reviews) parts.push(tr('pace.reviews', { n: plan.reviews }));
    if (plan.fresh) parts.push(tr('pace.fresh', { n: plan.fresh }));
    return tr('pace.deck', { n: deckLabel(d) }) + ' ' + parts.join(' · ');
  }
  function startOwnWords() {
    navigateLearning('screen-setup');
    maybeOnboard(); // a first visit asks the two language questions here, once
    if ($('onboarding').hidden) $('input').focus({ preventScroll: true });
  }
  function initHome() {
    $('navHome').onclick = goHome;
    $('btnStartOwn').onclick = startOwnWords;
    $('readyH1').tabIndex = -1;
    $('btnStartReady').onclick = function () { navigateLearning('screen-decks'); $('readyH1').focus({ preventScroll: true }); };
    $('btnReadyBack').onclick = goHome;
    // v2.58: ready-made decks. «Add to my decks» asks for the translation language, then copies the deck into the library.
    document.querySelectorAll('[data-ready]').forEach(function (card) {
      var add = card.querySelector('[data-ready-add]'), ask = card.querySelector('[data-ready-lang]'), other = card.querySelector('[data-ready-other]');
      function askLang() {
        add.hidden = true; other.hidden = true; ask.hidden = false;
        var first = ask.querySelector('[data-ready-target="' + (I18N && I18N.lang() === 'uz' ? 'uz' : 'ru') + '"]:not([hidden])') || ask.querySelector('[data-ready-target]:not([hidden])');
        if (first) first.focus();
      }
      add.onclick = function () {
        var have = readyHave(card.dataset.ready);
        if (have.length) { setActiveDeck(have[0], true); goHome(); return; } // already added: open it
        askLang();
      };
      other.onclick = askLang;
      card.querySelector('[data-ready-cancel]').onclick = function () { ask.hidden = true; renderReady(); add.focus(); };
      ask.querySelectorAll('[data-ready-target]').forEach(function (b) {
        b.onclick = function () { addReadyDeck(card.dataset.ready, b.dataset.readyTarget, card); };
      });
    });
    $('navReady').onclick = function () { navigateLearning('screen-decks'); $('readyH1').focus({ preventScroll: true }); }; // v2.57.2: ready decks are always one click away
    $('btnReviewCards').onclick = function () { var d = todayKey && library.decks[todayKey]; if (d) practiceDeck(d, reviewMode); };
    $('btnReviewMore').onclick = function () { var d = todayKey && library.decks[todayKey]; if (d) practiceDeck(d, this.dataset.mode || 'more'); };
    $('btnReviewTest').onclick = function () { $('navTest').click(); };
    $('btnReviewGames').onclick = function () { $('navGames').click(); };
    $('btnReviewAdd').onclick = function () { navigateLearning('screen-setup'); $('input').focus({ preventScroll: true }); };
  }
  var READY_NAMES = { 'sat-1': 'SAT Most Frequent Words — Ed. 1', 'sat-2': 'SAT Most Frequent Words — Ed. 2', 'ielts-t1': 'IELTS Writing Task 1 — Key Words', 'gp-1': 'Global Politics 1: Power, sovereignty, int. relations', 'gp-2': 'Global Politics 2: Human rights', 'gp-3': 'Global Politics 3: Development', 'gp-4': 'Global Politics 4: Peace and conflict', 'gp-5': 'Global Politics 5: HL extension, global challenges' };
  // Keys of the library decks made from a ready deck (one per translation language).
  function readyHave(id) {
    return Object.keys(library.decks).filter(function (k) { var d = library.decks[k]; return d.source === 'en' && d.name === READY_NAMES[id]; });
  }
  // v2.58.1: a ready deck already in the library says so, opens it, and can still be added with the other translation.
  function renderReady() {
    document.querySelectorAll('[data-ready]').forEach(function (card) {
      var have = readyHave(card.dataset.ready), targets = have.map(function (k) { return library.decks[k].target; });
      var line = card.querySelector('[data-ready-have]'), add = card.querySelector('[data-ready-add]'), other = card.querySelector('[data-ready-other]');
      if (!card.querySelector('[data-ready-lang]').hidden) return; // the language question is open: leave it
      line.hidden = !have.length;
      line.textContent = have.length ? tr('ready.have', { l: targets.map(function (t) { return langByCode(t).label; }).join(', ') }) : '';
      add.hidden = false;
      add.textContent = tr(have.length ? 'ready.open' : 'ready.add');
      other.hidden = !have.length || targets.length >= 2;
      card.querySelectorAll('[data-ready-target]').forEach(function (b) { b.hidden = targets.indexOf(b.dataset.readyTarget) >= 0; });
    });
  }
  function addReadyDeck(id, target, card) {
    var name = READY_NAMES[id], buttons = card.querySelectorAll('button');
    var have = Object.keys(library.decks).find(function (k) { var d = library.decks[k]; return d.source === 'en' && d.target === target && d.name === name; });
    if (have) { toast(tr('ready.exists'), 'ok', 3000); setActiveDeck(have, true); goHome(); return; }
    if (!deckRoom()) { noRoom(); return; }
    buttons.forEach(function (b) { b.disabled = true; });
    toast(tr('ready.loading'), 'ok', 1500);
    fetch('decks/' + id + '.json?v=' + ASSET_V).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (data) {
      var col = data.targets.indexOf(target) + 4; // word, pos, definition, example, ru, uz
      var key = createDeck(name, data.source, target);
      if (!key) return;
      var now = Date.now();
      library.decks[key].cards = data.words.map(function (w) {
        return { original: w[0], translation: w[col], hint: '', definition: w[2], examples: [w[3]], streak: 0, fails: 0, added: now };
      });
      persistLibrary(); renderSideDecks();
      toast(tr('ready.added', { n: name, c: data.words.length }), 'ok', 3500);
      card.querySelector('[data-ready-lang]').hidden = true; renderReady();
      goHome();
    }).catch(function () { toast(tr('ready.err'), 'err', 5000); })
      .then(function () { buttons.forEach(function (b) { b.disabled = false; }); });
  }
  // The first screen. A shared deck or a homework link keeps its own flow on the words screen.
  function land() {
    var linked = incomingLink() || !$('sharePreview').hidden || !$('hwInvite').hidden;
    if (linked) { show('screen-setup'); maybeOnboard(); }
    else if (hasWords()) navigateLearning('screen-review');
    else show('screen-start');
    document.documentElement.removeAttribute('data-land');
  }
  /* "Save your progress": after a few practices, someone without an account sees one calm card on the home screen.
     Never before learning, never for signed-in people, "Not now" hides it; it comes back once, 5 practices later. */
  var NUDGE_KEY = 'vm.save-nudge', NUDGE_AFTER = 3, NUDGE_AGAIN = 5;
  function nudgeState() { try { return JSON.parse(localStorage.getItem(NUDGE_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function saveNudge(v) { try { localStorage.setItem(NUDGE_KEY, JSON.stringify(v)); } catch (e) {} }
  function renderSaveNudge() {
    var box = $('saveNudge'); if (!box) return;
    var nd = nudgeState(), n = nd.n || 0, words = 0;
    Object.keys(library.decks).forEach(function (k) { words += library.decks[k].cards.length; });
    var due = n >= NUDGE_AFTER && (!nd.later || (nd.later < 2 && n >= nd.at + NUDGE_AGAIN));
    var show = Boolean(account && !account.user() && words > 0 && due);
    box.hidden = !show;
    if (show) $('saveNudgeText').textContent = trn('nudge.text', words);
  }
  // Step 1 shows the deck and language pair as one line; "Change" opens the full controls.
  function updatePairSummary() {
    var el = $('pairSummary'); if (!el) return;
    var d = activeDeck(), pair = pairLabel(d || { source: state.cfg.source, target: state.cfg.target });
    el.textContent = '';
    if (d && d.name && d.name !== pair) el.appendChild(h('strong', { text: d.name + ' · ' }));
    el.appendChild(h('span', { text: pair }));
  }
  function setPairPanel(open) {
    $('pairPanel').hidden = !open;
    $('btnPairEdit').setAttribute('aria-expanded', String(open));
    $('btnPairEdit').textContent = tr(open ? 'composer.done' : 'composer.change');
  }
  var deckOpener = null;
  function openDeckDialog(words) {
    if (!deckRoom()) { noRoom(); return; }
    closeDeckPicker(true);
    setSidebar(false);
    deckOpener = document.activeElement;
    var src = $('deckSource'), tgt = $('deckTarget');
    // New decks: only learnable languages on the left, native languages on the right (never an archived pair).
    var s0 = LANGUAGES.canLearn(state.cfg.source) ? state.cfg.source : 'en';
    var t0 = LANGUAGES.canBeNative(state.cfg.target) && state.cfg.target !== s0 ? state.cfg.target : (s0 === 'ru' ? 'en' : 'ru');
    fillLangSelect(src, LANGUAGES.LEARN_CODES, s0); fillLangSelect(tgt, LANGUAGES.NATIVE_CODES, t0);
    $('deckName').value = ''; $('deckWords').value = typeof words === 'string' ? words : ''; $('deckError').textContent = '';
    $('deckDialog').hidden = false;
    $('deckName').focus();
  }
  function closeDeckDialog() { $('deckDialog').hidden = true; if (deckOpener && deckOpener.focus && document.contains(deckOpener)) deckOpener.focus(); }
  function submitDeckDialog(e) {
    e.preventDefault();
    var source = $('deckSource').value, target = $('deckTarget').value, name = L.cleanName($('deckName').value), words = $('deckWords').value.trim();
    if (source === target) { $('deckError').textContent = tr('deck.sameLang'); $('deckSource').focus(); return; }
    if (LANGUAGES.isArchivedPair(source, target)) { $('deckError').textContent = tr('lang.archivedNew'); $('deckSource').focus(); return; }
    var key = createDeck(name, source, target);
    if (!key) { closeDeckDialog(); return; }
    closeDeckDialog();
    navigateLearning('screen-setup');
    toast(tr('deck.created', { n: deckLabel(library.decks[key]) }), 'ok', 3000);
    if (words) { $('input').value = words; updateInputStat(true); start(); }
    else { $('input').value = ''; updateInputStat(true); $('input').focus(); }
  }

  function loadQr() {
    if (window.qrcode) return Promise.resolve();
    if (!qrLoading) qrLoading = new Promise(function (ok, fail) {
      var s = document.createElement('script'); s.src = 'vendor/qrcode/qrcode.js'; s.onload = ok; s.onerror = function () { qrLoading = null; fail(); };
      document.head.appendChild(s);
    });
    return qrLoading;
  }
  // QR as SVG: dark modules on a white plate (scanners need contrast in the dark theme too), one path, no style attributes.
  function qrSvg(text) {
    var qr = window.qrcode(0, 'L');
    qr.addData(text, 'Byte'); qr.make();
    var n = qr.getModuleCount(), q = 4, d = '';
    for (var r = 0; r < n; r++) for (var c = 0; c < n; c++) if (qr.isDark(r, c)) d += 'M' + (c + q) + ' ' + (r + q) + 'h1v1h-1z';
    return svg('svg', { viewBox: '0 0 ' + (n + 2 * q) + ' ' + (n + 2 * q), class: 'qr-svg', role: 'img', 'aria-label': tr('share.qrLabel'), 'shape-rendering': 'crispEdges' },
      [svg('rect', { width: n + 2 * q, height: n + 2 * q, class: 'qr-plate' }), svg('path', { d: d, class: 'qr-dark' })]);
  }
  async function openShare(d, opener) {
    var code;
    try { code = await window.VMShare.encodeDeck(d); }
    catch (e) { toast(tr(e.code === 'empty' ? 'shareErr.empty' : 'shareErr.encode'), 'err', 5000); return; }
    var link = location.origin + location.pathname + '#deck=' + code;
    shareState = { deck: d, link: link, title: pairLabel(d), opener: opener || null };
    var words = window.VMShare.payloadOf(d).c.length, LIM = window.VMShare.LIMITS;
    $('shareDeckName').textContent = pairLabel(d);
    $('shareInfo').textContent = tr('share.info', { n: trn('words.count', words), k: Math.max(1, Math.round(link.length / 1024 * 10) / 10) });
    var tooBig = link.length > LIM.linkChars;
    $('shareReady').hidden = tooBig; $('shareTooBig').hidden = !tooBig;
    $('shareTooBigText').textContent = tr('share.tooBig', { k: Math.round(link.length / 1024), max: Math.round(LIM.linkChars / 1024) });
    $('shareLink').value = tooBig ? '' : link;
    $('btnShareNative').hidden = tooBig || typeof navigator.share !== 'function';
    var qrHost = $('shareQr'); qrHost.textContent = '';
    $('shareDialog').hidden = false;
    (tooBig ? $('btnShareFile') : $('btnShareCopy')).focus();
    if (tooBig) return;
    if (link.length > LIM.qrChars) { qrHost.appendChild(h('figcaption', { className: 'mini', text: tr('share.qrTooLong') })); return; }
    try { await loadQr(); qrHost.appendChild(qrSvg(link)); qrHost.appendChild(h('figcaption', { className: 'mini', text: tr('share.qrHint') })); }
    catch (e) { qrHost.appendChild(h('figcaption', { className: 'mini', text: tr('share.qrFailed') })); }
  }
  function closeShare() {
    $('shareDialog').hidden = true;
    if (shareState.opener && shareState.opener.focus) shareState.opener.focus();
  }
  async function copyShareLink() {
    if (await copyText(shareState.link)) toast(tr('share.copied'), 'ok', 2500);
    else { $('shareLink').select(); toast(tr('share.copyManual'), 'err', 4000); }
  }
  function downloadShareFile() {
    var data = { vmShare: 1, deck: window.VMShare.payloadOf(shareState.deck) };
    var link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    link.download = 'vocabulary-deck-' + shareState.deck.source + '-' + shareState.deck.target + '.json';
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
  }
  // v2.63 short links: /h/k3x9qa (Vercel sends it on as /?h=k3x9qa) or #h=k3x9qa. The code stands for the same
  // data a long #deck= link carries; it is kept in the database (supabase/shortlinks.sql).
  function shortCodeFromUrl() {
    var m = /[?&]h=([a-z0-9]{6,12})(?:&|$)/i.exec(location.search) || /^#h=([a-z0-9]{6,12})$/i.exec(location.hash);
    return m ? m[1].toLowerCase() : null;
  }
  function incomingLink() { return Boolean((window.VMShare && window.VMShare.codeFromHash(location.hash) != null) || shortCodeFromUrl()); }
  // The account client comes with the site's settings (/api/ai status); a short link waits for it a little.
  async function cloudClient(waitMs) {
    var until = Date.now() + (waitMs || 0);
    while (!account && Date.now() < until) { if (statusPending) { try { await statusPending; } catch (e) {} } if (!account) await new Promise(function (r) { setTimeout(r, 250); }); }
    return account && account.client ? account.client : null;
  }
  // A long link → a short one, or null (no database, the SQL not run yet, offline): then the long link is used.
  async function shortLinkFor(link) {
    var code = window.VMShare && window.VMShare.codeFromHash('#' + String(link || '').split('#')[1]);
    if (!code) return null;
    var c = await cloudClient(4000);
    if (!c || !c.shortCreate) return null;
    try { return location.origin + '/h/' + await c.shortCreate(code); } catch (e) { return null; }
  }
  // Reads #deck=… (or a short link), removes it from the address bar right away (not kept in history), then previews.
  async function openSharedLink() {
    var code = window.VMShare && window.VMShare.codeFromHash(location.hash), short = code == null ? shortCodeFromUrl() : null;
    if (code == null && !short) return;
    try { history.replaceState(history.state, '', location.pathname + (short ? location.search.replace(/([?&])h=[^&]*&?/i, '$1').replace(/[?&]$/, '') : location.search)); } catch (e) {}
    if (short) {
      var c = await cloudClient(12000), got = null;
      if (c && c.shortGet) { try { got = await c.shortGet(short); } catch (e) { got = null; } }
      if (!got) { toast(tr(c ? 'shareErr.short-missing' : 'shareErr.short-offline'), 'err', 7000); if (onboardWaiting) maybeOnboard(); else if (pickerWaiting) maybePickDeck(); return; }
      code = got;
    }
    var deck;
    try { deck = await window.VMShare.decodeDeck(code, langCodes()); }
    catch (e) { toast(tr('shareErr.' + (e.code || 'bad-link')), 'err', 7000); if (onboardWaiting) maybeOnboard(); else if (pickerWaiting) maybePickDeck(); return; }
    if (deck.hw) showHomework(deck); else showPreview(deck);
  }
  /* A homework link (made on the "For teachers" screen): who gave it, by when, the words, and one big "Start". */
  function showHomework(deck) {
    previewDeck = deck;
    var hw = deck.hw || {}, n = deck.cards.length, loc = I18N && I18N.lang() === 'uz' ? 'uz-Latn' : (I18N ? I18N.lang() : 'ru');
    $('hwTitle').textContent = deck.name || pairLabel(deck);
    $('hwFrom').textContent = hw.by ? tr('hw.from', { t: hw.by }) : tr('hw.fromAnon');
    $('hwNote').hidden = !hw.note; $('hwNote').textContent = hw.note || '';
    $('hwWords').textContent = trn('words.count', n);
    $('hwPair').textContent = pairLabel(deck);
    var left = window.VMTeacher ? window.VMTeacher.daysLeft(hw.due) : null;
    $('hwDue').hidden = !hw.due;
    $('hwDue').classList.toggle('past', left !== null && left < 0);
    if (hw.due) $('hwDue').textContent = left === 0 ? tr('teach.dueToday') : left === 1 ? tr('teach.dueTomorrow') : tr('hw.due', { d: window.VMTeacher.formatDay(hw.due, loc) });
    var list = $('hwList'); list.textContent = '';
    deck.cards.slice(0, 5).forEach(function (c) { list.appendChild(h('li', {}, [h('strong', { text: c.original, lang: deck.source }), h('span', { text: c.translation, lang: deck.target })])); });
    $('hwMore').textContent = n > 5 ? tr('share.more', { n: n - 5 }) : '';
    var tracked = Boolean(hw.id && window.VMTeacher); // a link from a teacher who is signed in: results go to them
    $('hwNameWrap').hidden = !tracked; $('hwNameError').textContent = '';
    if (tracked) $('hwName').value = hwRead(window.VMTeacher.STUDENT_KEY, window.VMTeacher.normalizeStudent).name;
    $('hwInvite').hidden = false;
    (tracked && !$('hwName').value ? $('hwName') : $('hwStart')).focus();
  }
  /* Results for the teacher (v2.56). A student who opened a tracked homework link gave a name; every answer in a practice
     of that deck is counted here and sent to the teacher when the practice ends, the page is hidden or the device is back
     online. What is not sent yet waits in localStorage. Nothing else about the student is sent. */
  function hwRead(key, norm) { try { return norm(JSON.parse(localStorage.getItem(key) || 'null')); } catch (e) { return norm(null); } }
  function hwWrite(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {} }
  function hwEnroll(deckKey, id, name) {
    var T = window.VMTeacher, stu = hwRead(T.STUDENT_KEY, T.normalizeStudent);
    if (!stu.key) { try { stu.key = T.newId(); } catch (e) { return; } } // no secure random numbers: no tracking, learning still works
    stu.name = name;
    hwWrite(T.STUDENT_KEY, stu);
    hwWrite(T.LINKS_KEY, T.rememberLink(hwRead(T.LINKS_KEY, T.normalizeLinks), deckKey, id));
  }
  function hwTrack(ok) {
    var T = window.VMTeacher;
    if (!T || !state.cfg.deck) return;
    var link = hwRead(T.LINKS_KEY, T.normalizeLinks)[state.cfg.deck];
    if (link) hwWrite(T.PENDING_KEY, T.addTally(hwRead(T.PENDING_KEY, T.normalizePending), link.id, ok, state.cards.length));
  }
  var hwFlushing = false;
  async function hwFlush(keepalive) {
    var T = window.VMTeacher;
    if (!T || !account || hwFlushing) return;
    var stu = hwRead(T.STUDENT_KEY, T.normalizeStudent), ids = Object.keys(hwRead(T.PENDING_KEY, T.normalizePending));
    if (!stu.key || !stu.name || !ids.length) return;
    hwFlushing = true;
    try {
      for (var i = 0; i < ids.length; i++) {
        for (;;) {
          var got = T.takeTally(hwRead(T.PENDING_KEY, T.normalizePending), ids[i]);
          if (!got.take) break;
          hwWrite(T.PENDING_KEY, got.rest);
          try { await account.client.submitResult({ homework: ids[i], student: stu.key, name: stu.name, answered: got.take.answered, correct: got.take.correct, words: got.take.words }, { keepalive: keepalive }); }
          catch (e) {
            if (e.code === 'unknown' || e.code === 'invalid' || e.code === 'full') { // never accepted (deleted homework, full class): drop what is left
              var rest = hwRead(T.PENDING_KEY, T.normalizePending); delete rest[ids[i]]; hwWrite(T.PENDING_KEY, rest);
              break;
            }
            hwWrite(T.PENDING_KEY, T.giveBack(hwRead(T.PENDING_KEY, T.normalizePending), ids[i], got.take)); // offline or busy: later
            return;
          }
        }
      }
    } finally { hwFlushing = false; }
  }
  function closeHomework() {
    $('hwInvite').hidden = true; previewDeck = null;
    if (onboardWaiting) setTimeout(maybeOnboard, 0);
    else if (pickerWaiting) setTimeout(maybePickDeck, 0);
  }
  function takeHomework(startNow) {
    var deck = previewDeck;
    if (!deck) return;
    var hw = deck.hw || {}, tracked = Boolean(hw.id && window.VMTeacher), name = '';
    if (tracked) {
      name = $('hwName').value.replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!name) { $('hwNameError').textContent = tr('hw.nameNeeded'); $('hwName').focus(); return; }
    }
    var got = mergeSharedDeck(deck);
    if (!got) return;
    if (tracked) hwEnroll(got.key, hw.id, name);
    $('hwInvite').hidden = true; previewDeck = null;
    var d = library.decks[got.key];
    if (startNow) { navigateLearning('screen-setup'); practiceDeck(d, 'all'); }
    else { navigateLearning('screen-library'); toast(tr('hw.saved', { n: deckLabel(d) }), 'ok', 4000); }
  }
  function showPreview(deck) {
    previewDeck = deck;
    $('previewTitle').textContent = deck.name ? deck.name + ' · ' + pairLabel(deck) : pairLabel(deck);
    var key = previewTargetKey(deck), known = Object.create(null);
    ((library.decks[key] || {}).cards || []).forEach(function (c) { known[c.original.toLowerCase()] = true; });
    var fresh = deck.cards.filter(function (c) { return !known[c.original.toLowerCase()]; }).length;
    $('previewCount').textContent = trn('words.count', deck.cards.length) + (fresh < deck.cards.length ? ' · ' + tr('share.alreadyHave', { n: deck.cards.length - fresh }) : '');
    var list = $('previewList'); list.textContent = '';
    deck.cards.slice(0, 5).forEach(function (c) {
      list.appendChild(h('li', {}, [h('strong', { text: c.original, lang: deck.source }), h('span', { text: c.translation, lang: deck.target })]));
    });
    $('previewMore').textContent = deck.cards.length > 5 ? tr('share.more', { n: deck.cards.length - 5 }) : '';
    $('btnPreviewAdd').disabled = !fresh;
    $('btnPreviewAdd').textContent = fresh ? tr('share.addN', { n: trn('words.count', fresh) }) : tr('share.nothingNew');
    $('sharePreview').hidden = false;
    (fresh ? $('btnPreviewAdd') : $('btnPreviewCancel')).focus();
  }
  function closePreview() {
    $('sharePreview').hidden = true; previewDeck = null;
    if (onboardWaiting) setTimeout(maybeOnboard, 0); // a newcomer who only looked at a shared deck still gets the tour
    else if (pickerWaiting) setTimeout(maybePickDeck, 0);
  }
  // A named shared deck lands in a deck of the same name (or a new one); an unnamed one in the pair's plain deck.
  function previewTargetKey(deck) {
    if (!deck.name) return L.deckKey(deck.source, deck.target);
    return Object.keys(library.decks).find(function (k) { var d = library.decks[k]; return d.source === deck.source && d.target === deck.target && d.name === deck.name; }) || L.deckKey(deck.source, deck.target, L.deckId());
  }
  function addPreviewDeck() {
    var deck = previewDeck;
    if (!deck) return;
    var got = mergeSharedDeck(deck);
    if (!got) return;
    closePreview();
    navigateLearning('screen-library');
    offerUndo(trn('share.added', got.added), restoreLibrary(got.previous));
  }
  // Adds the new words of a shared deck to the library (never its homework meta) and makes it the working deck.
  function mergeSharedDeck(deck) {
    var previous = snapshotLibrary(), key = previewTargetKey(deck);
    if (!library.decks[key] && !deckRoom()) { noRoom(); return null; }
    var d = library.decks[key] || { source: deck.source, target: deck.target, name: deck.name || pairLabel(deck), cards: [], created: Date.now() };
    if (deck.name && !d.name) d.name = deck.name;
    var known = Object.create(null), added = 0;
    d.cards.forEach(function (c) { known[c.original.toLowerCase()] = true; });
    deck.cards.forEach(function (c) {
      if (known[c.original.toLowerCase()]) return;
      known[c.original.toLowerCase()] = true; added++;
      d.cards.push(Object.assign({ original: c.original, translation: c.translation, hint: '', definition: '', examples: c.examples.slice(), streak: 0, fails: 0, added: Date.now() }, c.reading ? { reading: c.reading } : {}));
    });
    library.decks[key] = d;
    persistLibrary();
    pickerWaiting = false; setActiveDeck(key, true); // the shared deck becomes the working one
    return { key: key, added: added, previous: previous };
  }

  var match = null;
  function stopMatch() { if (match && match.timer) { clearInterval(match.timer); match.timer = null; } }
  function matchBest() { try { return JSON.parse(localStorage.getItem('vm.match-best') || '{}'); } catch (e) { return {}; } }
  function renderMatchStats() {
    if (!match) return;
    $('matchTime').textContent = '⏱ ' + fmtTime(Math.floor(((match.end || Date.now()) - match.start) / 1000));
    $('matchMistakes').textContent = trn('match.mistakes', match.mistakes);
    var best = matchBest()[match.key];
    $('matchBest').textContent = best ? tr('match.best', { t: fmtTime(Math.round(best / 1000)) }) : '';
  }
  function startMatch() {
    var key = $('quizDeck').value, d = library.decks[key];
    if (!d) { toast(tr('toast.createDeck'), 'err'); return; }
    var picked = L.pairs(d.cards, 6);
    if (picked.length < 3) { toast(tr('toast.needMatch'), 'err'); return; }
    stopMatch();
    var tiles = [];
    picked.forEach(function (c, i) { tiles.push({ i: i, side: 'a', text: c.original }, { i: i, side: 'b', text: c.translation }); });
    shuffle(tiles);
    match = { key: key, left: picked.length, mistakes: 0, start: Date.now(), end: 0, pick: null };
    var grid = $('matchGrid'); grid.innerHTML = '';
    tiles.forEach(function (tile) {
      var b = document.createElement('button'); b.type = 'button'; b.setAttribute('aria-pressed', 'false'); b.className = 'match-tile ' + tile.side; b.textContent = tile.text; b.lang = tile.side === 'a' ? d.source : d.target;
      b.onclick = function () { pickTile(tile, b); };
      grid.appendChild(b);
    });
    $('matchStats').hidden = false; $('btnMatchStart').textContent = tr('match.restart');
    match.timer = setInterval(renderMatchStats, 500); renderMatchStats();
  }
  function pickTile(tile, b) {
    if (!match || match.end || b.disabled) return;
    var p = match.pick;
    if (p) { p.b.classList.remove('sel'); p.b.setAttribute('aria-pressed', 'false'); }
    if (!p || p.tile.side === tile.side) { if (!p || p.b !== b) { match.pick = { tile: tile, b: b }; b.classList.add('sel'); b.setAttribute('aria-pressed', 'true'); } else match.pick = null; return; }
    match.pick = null;
    if (p.tile.i === tile.i) {
      p.b.classList.add('done'); b.classList.add('done'); p.b.disabled = b.disabled = true; playSuccessSound();
      if (--match.left === 0) finishMatch();
      return;
    }
    match.mistakes++; playForgotSound(); renderMatchStats();
    [p.b, b].forEach(function (el) { el.classList.remove('wrong'); void el.offsetWidth; el.classList.add('wrong'); setTimeout(function () { el.classList.remove('wrong'); }, 450); });
  }
  function finishMatch() {
    match.end = Date.now(); stopMatch();
    var ms = match.end - match.start, best = matchBest(), record = !best[match.key] || ms < best[match.key];
    if (record) { best[match.key] = ms; try { localStorage.setItem('vm.match-best', JSON.stringify(best)); } catch (e) {} }
    renderMatchStats();
    toast(tr(record ? 'match.record' : 'match.done', { t: fmtTime(Math.round(ms / 1000)) }), 'ok', 3200);
    L.complete(library.streak, L.day()); persistLibrary(); renderDaily();
  }

  function toggleCard() {
    if (answerLocked || !state.current) return;
    if (!state.revealed || isTyping()) { reveal(); return; }
    state.revealed = false;
    $('card').classList.remove('flipped');
    if (window.VMMotion) { $('card').dataset.revealed = 'false'; window.VMMotion.flip(false); }
    playFlipSound(); updateRows();
  }
  function readTranslationCache(word, source, target) {
    try { return JSON.parse(localStorage.getItem('vm.translation-cache') || '{}')[source + ':' + target + ':' + word] || null; } catch(e) { return null; }
  }
  function writeTranslationCache(word, source, target, text) {
    try {
      var cache = JSON.parse(localStorage.getItem('vm.translation-cache') || '{}');
      if (Object.keys(cache).length > 1000) cache = {};
      cache[source + ':' + target + ':' + word] = text;
      localStorage.setItem('vm.translation-cache', JSON.stringify(cache));
    } catch(e) {}
  }
  // The library always stays in memory; if storage is full we free the disposable
  // translation cache, retry once, and otherwise warn once (backup export still works).
  var storageWarned = false;
  function isQuotaError(e) { return !!e && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014); }
  function persistLibrary() {
    var json = JSON.stringify(library);
    try { localStorage.setItem(LIBRARY_KEY, json); storageWarned = false; if (account) account.changed(); return true; }
    catch (e) {
      try {
        if (localStorage.getItem('vm.translation-cache') === null) throw e;
        localStorage.removeItem('vm.translation-cache');
        localStorage.setItem(LIBRARY_KEY, json);
        toast(tr('toast.cacheFreed'), 'ok', 3500);
        return true;
      } catch (e2) {}
      if (!storageWarned) { storageWarned = true; toast(tr(isQuotaError(e) ? 'toast.quota' : 'toast.saveFail'), 'err', 8000); }
      return false;
    }
  }
  function enrichLocalContext(cards) {
    if (state.cfg.source !== 'en') return;
    cards.forEach(function (c) {
      var ctx = CONTEXT[c.original.toLowerCase()];
      if (ctx) { if (!c.definition) c.definition = ctx[0]; if (!(c.examples || []).length) c.examples = [ctx[1]]; }
    });
  }
  function pickKeys(o, keys) { var out = {}; keys.forEach(function (k) { if (o && o[k] !== undefined) out[k] = o[k]; }); return out; }
  function archiveCards() {
    var d = targetDeck();
    state.cards.forEach(function (card) {
      var idx = d.cards.findIndex(function (c) { return L.validate(c.original, card.original) && c.original.toLowerCase() === card.original.toLowerCase(); });
      if (idx < 0) d.cards.push(Object.assign({ added: Date.now() }, card));
      else d.cards[idx] = Object.assign({ added: d.cards[idx].added }, pickKeys(d.cards[idx], ['reading', 'grammarIds']), card); // grammar and reading survive a re-add
    });
    persistLibrary();
  }
  function recordAnswer(ok) {
    var key = L.day();
    var h = library.history[key] || { answers: 0, correct: 0 };
    h.answers++; if (ok) h.correct++;
    h.known = L.learnedCount(library); // a daily point for the "words learned" chart
    library.history[key] = h;
    if (h.answers >= library.goal && !h.celebrated) {
      h.celebrated = true;
      if (window.VMMotion) window.VMMotion.goal();
      else { burstConfetti(35); toast(tr('goal.text'), 'ok'); }
    }
    persistLibrary(); renderDaily();
  }
  function renderDaily() {
    renderLibStats();
    renderSteps();
    var h = library.history[L.day()] || { answers: 0 };
    $('streakCount').textContent = trn('streak.days', library.streak.count || 0);
    $('streakChip').hidden = !(library.streak.count > 0); // a streak shows up from its first day, not as "0 days"
    $('dailyTitle').textContent = h.answers >= library.goal ? tr('daily.done') : trn('daily.almost', library.goal - h.answers); // v2.56.12: a number, not a slogan
    $('dailyText').textContent = tr('daily.text', { a: h.answers, g: library.goal });
    $('dailyBar').style.width = Math.min(100, h.answers / library.goal * 100) + '%';
    $('freezeEnabled').checked = library.streak.enabled;
    $('freezeBalance').textContent = tr('freeze.left', { n: library.streak.freezes });
    $('dailyGoal').value = library.goal;
    $('batchSize').value = String(library.batch || 0);
    renderHomeDeck();
    // v2.56.3: the invitation to set a goal lives in the library; home shows the goal only once it is set
    renderGoal($('goalStrip'), !!library.target);
    renderGoal($('goalStripLib'), L.librarySize(library).words > 0 || !!library.target);
  }
  /* ===== personal goal with a deadline: days left, words learned, the daily pace that gets there ===== */
  function renderGoal(host, show) {
    if (!host) return;
    host.textContent = '';
    host.hidden = !show;
    if (!show) return;
    var plan = library.target && L.planTarget(library.target, L.learnedCount(library), L.day());
    host.classList.toggle('is-set', !!plan);
    if (!plan) {
      host.appendChild(h('p', { className: 'goal-ask' }, [h('strong', { text: tr('goal.ask') + ' ' }), tr('goal.askText')]));
      var set = h('button', { className: 'chip-btn goal-btn', type: 'button', text: tr('goal.set') });
      set.onclick = openGoalDialog;
      host.appendChild(set);
      return;
    }
    var t = library.target;
    var when = h('div', { className: 'goal-when goal-' + plan.state }, plan.state === 'active'
      ? [h('strong', { className: 'goal-days', text: String(plan.days) }), h('span', { className: 'goal-days-l', text: trn('goal.daysWord', plan.days) })]
      : [h('strong', { className: 'goal-days', 'aria-hidden': 'true', text: plan.state === 'done' ? '✓' : '—' })]);
    var bar = h('span', { className: 'goal-bar', role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': String(plan.words), 'aria-valuenow': String(Math.min(plan.learned, plan.words)),
      'aria-label': tr('goal.learned', { n: plan.learned, t: plan.words }) }, [h('i', {})]);
    bar.firstChild.style.width = plan.pct + '%';
    var meta = plan.state === 'done' ? tr('goal.done') : plan.state === 'past' ? tr('goal.past') : trn('goal.pace', plan.perDay);
    var main = h('div', { className: 'goal-main' }, [
      h('p', { className: 'goal-name', text: tr('goal.when', { name: t.name || tr('goal.default'), date: longDate(t.date) }) }),
      bar,
      h('p', { className: 'goal-meta' }, [h('span', { text: tr('goal.learned', { n: plan.learned, t: plan.words }) }), h('span', { className: 'goal-pace', text: meta })])
    ]);
    var edit = h('button', { className: 'chip-btn goal-btn', type: 'button', text: tr('goal.edit'), 'aria-label': tr('goal.editAria') });
    edit.onclick = openGoalDialog;
    [when, main, edit].forEach(function (n) { host.appendChild(n); });
  }
  var goalOpener = null, goalHost = null;
  function openGoalDialog() {
    goalOpener = document.activeElement;
    goalHost = goalOpener && goalOpener.closest ? (goalOpener.closest('.goal-strip') || {}).id : null;
    var t = library.target, tomorrow = addDays(L.day(), 1);
    $('goalName').value = t && t.name || '';
    $('goalDate').value = t ? t.date : addDays(L.day(), 60);
    $('goalDate').min = tomorrow;
    $('goalWords').value = t ? t.words : Math.max(100, Math.ceil((L.learnedCount(library) + 300) / 50) * 50);
    $('goalRemove').hidden = !t;
    $('goalErr').hidden = true;
    $('goalDialog').hidden = false;
    $(t ? 'goalDate' : 'goalName').focus();
  }
  function closeGoalDialog() {
    if ($('goalDialog').hidden) return;
    $('goalDialog').hidden = true;
    // the strip is redrawn after a save, so the opener may be gone: focus the same strip's new button
    var b = goalOpener && document.contains(goalOpener) ? goalOpener : goalHost && document.querySelector('#' + goalHost + ' .goal-btn');
    if (b) b.focus({ preventScroll: true });
  }
  function goalChanged(msg) {
    var key = L.day(), today = library.history[key] || { answers: 0, correct: 0 };
    today.known = L.learnedCount(library); library.history[key] = today;
    persistLibrary(); renderDaily();
    if ($('screen-progress').classList.contains('active')) renderProgress();
    toast(msg, 'ok');
  }
  function initGoalDialog() {
    $('goalForm').onsubmit = function (e) {
      e.preventDefault();
      var date = $('goalDate').value, words = Number($('goalWords').value), err = '';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date <= L.day()) err = 'goal.errDate';
      else if (!(words >= 10 && words <= L.TARGET_MAX_WORDS)) err = 'goal.errWords';
      if (err) {
        $('goalErr').textContent = tr(err); $('goalErr').hidden = false;
        $(err === 'goal.errDate' ? 'goalDate' : 'goalWords').focus();
        return;
      }
      library.target = L.cleanTarget({ name: $('goalName').value, date: date, words: words, set: Date.now() });
      goalChanged(tr('goal.saved'));
      closeGoalDialog();
    };
    $('goalCancel').onclick = closeGoalDialog;
    $('goalRemove').onclick = function () { delete library.target; goalChanged(tr('goal.removed')); closeGoalDialog(); };
    $('goalDialog').addEventListener('click', function (e) { if (e.target === this) closeGoalDialog(); });
    $('goalDialog').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeGoalDialog(); }
      else if (e.key === 'Tab') trapIn($('goalDialog'), e);
    });
  }
  function navigateLearning(id) {
    stopMatch();
    clearTimeout(nextCardTimer); nextCardTimer = null;
    clearInterval(state.timer);
    if (state.answers && !summaryRecorded) { L.complete(library.streak, L.day()); summaryRecorded = true; persistLibrary(); }
    hideSummary();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (games && id !== 'screen-test') games.leave();
    if (id !== 'screen-games') { if (soar) soar.hide(); if (slicer) slicer.hide(); if (arcadeOpen) { arcadeOpen = null; $('screen-games').classList.remove('arcade-on'); $('arcadeHub').hidden = false; $('arcadeBack').hidden = true; $('soarStage').hidden = true; $('sliceStage').hidden = true; } } // the flight pauses and stops drawing off its screen
    show(id); renderDaily();
    if (id === 'screen-games') { renderArcade(); loadArcade(); }
    if (id === 'screen-library') renderLibrary();
    if (id === 'screen-review') renderReview();
    if (id === 'screen-decks') renderReady();
    if (id === 'screen-test') { resetTest(); if (games) games.refresh(); }
    if (id === 'screen-progress') renderProgress();
    if (id === 'screen-grammar') { drill = null; renderGrammar(); if (grammarTab === 'course' && course) course.open(); }
    if (id === 'screen-teacher' && teacher) teacher.open();
  }
  /* For teachers (v2.55, teacher.js): homework decks handed out as a link / QR code. */
  var teacher = null;
  function initTeacher() {
    if (!window.VMTeacher || !$('screen-teacher')) return;
    teacher = window.VMTeacher.mount({
      tr: tr, trn: trn, h: h, toast: toast, LANGUAGES: LANGUAGES, share: window.VMShare, copyText: copyText, shorten: shortLinkFor,
      uiLang: function () { return I18N ? I18N.lang() : 'ru'; },
      langLabel: function (code) { return langByCode(code).label; },
      fillLangSelect: fillLangSelect,
      defaultSource: function () { var d = activeDeck(); return d ? d.source : state.cfg.source; },
      defaultTarget: function () { var d = activeDeck(); return d ? d.target : state.cfg.target; },
      parse: parseInput,
      translate: teacherTranslate,
      linkBase: function () { return location.origin + location.pathname; },
      preview: function (deck) { showHomework(deck); },
      // The account (homework kept in it, the students' results). Null until the site's Supabase is known.
      cloud: function () { return account ? { client: account.client, signedIn: function () { return Boolean(account.user()); }, signIn: function () { account.open('in'); } } : null; }
    });
    if (I18N && I18N.onChange) I18N.onChange(function () { if (teacher) teacher.relabel(); });
  }
  // Translates a teacher's words for the check table: the AI in batches, the free translator for the rest.
  // onBatch gets [{ original, translation, examples }] as soon as each part is ready.
  async function teacherTranslate(words, source, target, onBatch) {
    if (!autoTranslates(source, target)) return;
    var left = words.slice();
    apiFailures = 0;
    if (await aiReady()) {
      var parts = aiChunks(words.map(function (w) { return { original: w }; }));
      for (var i = 0; i < parts.length; i++) {
        var res = await aiBatch(parts[i].map(function (it) { return it.original; }), { source: source, target: target });
        if (res.items) {
          var got = normalizeUzCards(res.items.map(aiCard), source, target), have = Object.create(null);
          got.forEach(function (c) { if (c.translation && c.translation !== '—') have[String(c.original).toLocaleLowerCase()] = true; });
          left = left.filter(function (w) { return !have[w.toLocaleLowerCase()]; });
          onBatch(got);
        } else if (res.fatal) break;
      }
    }
    for (var j = 0; j < left.length; j++) {
      var t = await translateSingleFree(left[j], target, source);
      if (t && t !== '—') onBatch(normalizeUzCards([{ original: left[j], translation: t, examples: [] }], source, target));
    }
  }
  /* Grammar screen: the course (ready-made lessons by language) and "From my words" (rules found in the decks). */
  var course = null, grammarTab = 'course';
  function setGrammarTab(tab, focus) {
    grammarTab = tab;
    var isCourse = tab === 'course';
    [['tabCourse', isCourse], ['tabWords', !isCourse]].forEach(function (t) {
      var b = $(t[0]); b.classList.toggle('on', t[1]); b.setAttribute('aria-selected', String(t[1])); b.tabIndex = t[1] ? 0 : -1;
    });
    $('courseView').hidden = !isCourse;
    $('wordsGrammar').hidden = isCourse;
    try { localStorage.setItem('vm.grammar-tab', tab); } catch (e) {}
    if (isCourse && course) course.open(); else renderGrammar();
    if (focus) $(isCourse ? 'tabCourse' : 'tabWords').focus();
  }
  function initCourse() {
    if (!window.VMCourse || !$('courseView')) return;
    course = window.VMCourse.mount({
      tr: tr,
      uiLang: function () { return I18N ? I18N.lang() : 'ru'; },
      progress: function () { return library.course || {}; },
      saveProgress: function (key, rec) { library.course = library.course || {}; library.course[key] = rec; persistLibrary(); },
      preferredLang: function () { var d = activeDeck(); return d ? d.source : state.cfg.source; },
      speak: function (text, lang, btn) { speakText(text, lang, btn); },
      answer: function (ok) { recordAnswer(ok); renderDaily(); },
      sound: function (ok) { if (ok) playSuccessSound(); else playForgotSound(); },
      complete: function () { L.complete(library.streak, L.day()); persistLibrary(); renderDaily(); },
      check: function (payload) { return callCheck(payload); },
      canSpeak: function () { return 'speechSynthesis' in window; },
      celebrate: function () { burstConfetti(40); }
    });
    try { grammarTab = localStorage.getItem('vm.grammar-tab') === 'words' ? 'words' : 'course'; } catch (e) {}
    document.querySelectorAll('[data-arcade-open]').forEach(function (b) { b.onclick = function () { openArcade(b.dataset.arcadeOpen); }; });
    $('btnArcadeBack').onclick = closeArcade;
    $('tabCourse').onclick = function () { setGrammarTab('course'); };
    $('tabWords').onclick = function () { setGrammarTab('words'); };
    $('tabCourse').parentNode.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault(); setGrammarTab(grammarTab === 'course' ? 'words' : 'course', true);
    });
    setGrammarTabQuiet(grammarTab);
    if (I18N && I18N.onChange) I18N.onChange(function () { if (course) course.relabel(); });
  }
  function setGrammarTabQuiet(tab) {
    var isCourse = tab === 'course';
    [['tabCourse', isCourse], ['tabWords', !isCourse]].forEach(function (t) { var b = $(t[0]); b.classList.toggle('on', t[1]); b.setAttribute('aria-selected', String(t[1])); b.tabIndex = t[1] ? 0 : -1; });
    $('courseView').hidden = !isCourse; $('wordsGrammar').hidden = isCourse;
  }
  function deckMatches(d, lang, status) {
    if (lang && d.source !== lang && d.target !== lang) return false;
    if (status === 'due') return todayCount(d) > 0;
    if (status === 'hard') return L.pick(d.cards, 'hard').length > 0;
    if (status === 'mastered') return d.cards.length > 0 && d.cards.filter(function (c) { return c.streak >= 2; }).length / d.cards.length >= 0.7;
    return true;
  }
  function fillLangFilter(keys) {
    var sel = $('filterLang'), keep = sel.value, seen = Object.create(null);
    keys.forEach(function (k) { seen[library.decks[k].source] = true; seen[library.decks[k].target] = true; });
    while (sel.options.length > 1) sel.remove(1);
    Object.keys(seen).forEach(function (code) { sel.appendChild(h('option', { value: code, text: langByCode(code).label })); });
    sel.value = seen[keep] ? keep : '';
  }
  /* ---------------- word vault: every saved word in one table ---------------- */
  var VAULT_PAGE = 200, vaultShown = VAULT_PAGE;
  var STATUS_ORDER = { due: 0, pending: 1, new: 2, learning: 3, mastered: 4 };
  function vaultRows() {
    var rows = [], now = Date.now();
    Object.keys(library.decks).forEach(function (key) {
      var d = library.decks[key];
      d.cards.forEach(function (c) { rows.push({ c: c, d: d, status: L.status(c, now), added: c.added || 0 }); });
    });
    var sort = $('vaultSort').value;
    rows.sort(function (a, b) {
      if (sort === 'az') return a.c.original.localeCompare(b.c.original);
      if (sort === 'old') return a.added - b.added;
      if (sort === 'status') return STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || b.added - a.added;
      return b.added - a.added;
    });
    return rows;
  }
  function renderVault() {
    var rows = vaultRows(), body = $('vaultBody'), fmt;
    try { fmt = new Intl.DateTimeFormat(I18N ? I18N.lang() : 'ru', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { fmt = null; }
    body.innerHTML = '';
    $('vaultCount').textContent = trn('words.count', rows.length);
    rows.slice(0, vaultShown).forEach(function (r) {
      body.appendChild(h('tr', {}, [
        h('th', { scope: 'row', lang: r.d.source, text: r.c.original }),
        h('td', { lang: r.d.target, text: r.c.translation }),
        h('td', { className: 'vault-deck', text: r.d.name ? r.d.name : r.d.source.toUpperCase() + ' → ' + r.d.target.toUpperCase() }),
        h('td', { className: 'vault-date', text: r.added && fmt ? fmt.format(new Date(r.added)) : '—' }),
        h('td', {}, [h('span', { className: 'status-pill st-' + r.status, text: tr('vault.st.' + r.status) })])
      ]));
    });
    if (!rows.length) body.appendChild(h('tr', {}, [h('td', { colspan: '5', className: 'vault-empty', text: tr('vault.empty') })]));
    $('btnVaultMore').hidden = rows.length <= vaultShown;
  }
  function showLibraryTab(vault) {
    $('tabDecks').setAttribute('aria-selected', String(!vault)); $('tabVault').setAttribute('aria-selected', String(vault));
    $('tabDecks').tabIndex = vault ? -1 : 0; $('tabVault').tabIndex = vault ? 0 : -1;
    $('decksPanel').hidden = vault; $('vaultPanel').hidden = !vault;
    $('libraryFilters').classList.toggle('is-off', vault);
    if (vault) renderVault();
  }

  function renderLibrary() {
    var host = $('libraryGrid'); host.innerHTML = '';
    // v2.69.1: a side block that fails (activity map, search, filters) must never take the deck list down with it.
    safely('activity', renderActivity); safely('search', renderSearch);
    var allKeys = Object.keys(library.decks);
    safely('filters', function () { fillLangFilter(allKeys); });
    // A quiet, one-time note when some decks use a language that is no longer offered.
    var noteSeen = false;
    try { noteSeen = localStorage.getItem('vm.legacy-notice') === '1'; } catch (e) {}
    $('archivedNote').hidden = noteSeen || !allKeys.some(function (k) { return LANGUAGES.isArchivedPair(library.decks[k].source, library.decks[k].target); });
    $('btnArchivedOk').onclick = function () { try { localStorage.setItem('vm.legacy-notice', '1'); } catch (e) {} $('archivedNote').hidden = true; };
    var lang = '', status = ''; // v2.57: a simpler library — no language / status filters (all decks are shown)
    var keys = allKeys.filter(function (k) { return deckMatches(library.decks[k], lang, status); });
    $('libraryFilters').hidden = true;
    $('btnClearFilters').hidden = !lang && !status;
    $('filterEmpty').hidden = !allKeys.length || keys.length > 0;
    $('deckCount').textContent = allKeys.length ? trn('lib.decks', keys.length) : '';
    if (!allKeys.length) {
      host.innerHTML = '<div class="empty-library"><h2>' + tr('lib.emptyH') + '</h2><p>' + tr('lib.emptyP') + '</p>' +
        '<ol class="empty-steps"><li>' + tr('lib.empty1') + '</li><li>' + tr('lib.empty2') + '</li><li>' + tr('lib.empty3') + '</li></ol>' +
        '<div class="actions"><button class="btn primary" type="button" data-action="new">' + tr('lib.emptyBtn') + '</button>' +
        '<button class="btn" type="button" data-action="demo">' + tr('setup.demo') + '</button>' +
        '<label class="btn" for="importLibrary">' + tr('lib.import') + '</label></div></div>';
      host.querySelector('[data-action="demo"]').onclick = function () { $('btnDemo').click(); };
      host.querySelector('button').onclick = function () { navigateLearning('screen-setup'); };
      return;
    }
    keys.forEach(function (key) { safely('deck ' + key, function () { renderDeckCard(host, key); }, function () { host.appendChild(brokenDeckCard(key)); }); });
    if (!$('vaultPanel').hidden) safely('vault', renderVault);
    if (window.VMMotion) safely('motion', function () { window.VMMotion.library(); });
  }
  // Runs one part of a screen; an error is logged and, if given, a fallback is shown instead of a blank page.
  function safely(what, fn, fallback) {
    try { fn(); } catch (e) { try { console.error('[Wordzone] ' + what + ':', e); } catch (x) {} if (fallback) { try { fallback(e); } catch (x) {} } }
  }
  // A deck whose card could not be drawn still shows up: its name, its size, and the way to practise or open it.
  function brokenDeckCard(key) {
    var d = library.decks[key] || {}, n = Array.isArray(d.cards) ? d.cards.length : 0;
    var go = h('button', { className: 'btn primary', type: 'button', text: tr('deck.practiceAll') });
    var edit = h('button', { className: 'btn', type: 'button', text: tr('deck.edit') });
    go.onclick = function () { if (n) practiceDeck(d, 'all'); };
    edit.onclick = function () { openDeckEditor(key); };
    return h('article', { className: 'deck-item deck-broken' }, [
      h('h2', { className: 'deck-name', text: d.name || key }), h('p', { text: trn('words.count', n) }), h('div', { className: 'actions' }, [go, edit])
    ]);
  }
  function renderDeckCard(host, key) {
      var d = library.decks[key];
      var mastered = d.cards.filter(function (c) { return c.streak >= 2; }).length;
      var due = todayCount(d), hard = L.pick(d.cards, 'hard').length;
      var panel = document.createElement('article'); panel.className = 'deck-item';
      var cover = h('div', { className: 'deck-cover cover-' + ((d.source.charCodeAt(0) + d.target.charCodeAt(1)) % 4) }, [
        h('span', { className: 'cover-langs', text: d.source.toUpperCase() + ' → ' + d.target.toUpperCase() }),
        h('button', { className: 'cover-play', type: 'button', 'aria-label': tr('deck.play') + ': ' + deckLabel(d) }),
        h('span', { className: 'cover-badge', text: tr('deck.minutes', { n: Math.max(1, Math.round(Math.max(due, Math.min(d.cards.length, 20)) * 0.25)) }) }),
        h('button', { className: 'deck-menu-btn', type: 'button', 'data-act': 'menu', 'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-label': tr('deck.menu', { n: deckLabel(d) }), text: '⋯' })
      ]);
      panel.innerHTML = '<span class="deck-kicker">' + escapeHTML(d.name ? pairLabel(d) : '→ ' + langByCode(d.target).label) + ' / ' + trn('words.count', d.cards.length) + (LANGUAGES.isArchivedPair(d.source, d.target) ? ' <span class="archived-badge" title="' + escapeHTML(tr('lang.archivedTitle')) + '">' + tr('lang.archived') + '</span>' : '') + '</span><h2 class="deck-name">' + escapeHTML(d.name || langByCode(d.source).label) + '</h2><p>' + tr('deck.stats', { m: mastered, d: due, h: trn('deck.hard', hard) }) + '</p><div class="daily-track deck-progress"><i></i></div>' +
        '<p class="deck-working">' + (key === state.cfg.deck ? '<span class="deck-working-on">● ' + tr('decks.workingNow') + '</span>' : '<button class="link" type="button" data-act="work">' + tr('decks.workHere') + '</button>') + '</p>' +
        '<div class="actions"><button class="btn primary" type="button" data-act="practice" title="' + tr('deck.practiceTitle') + '">' + (due ? tr('deck.practiceDue', { n: due }) : tr('deck.practiceAll')) + '</button>' + (hard ? '<button class="btn" type="button" data-act="hard" title="' + tr('deck.hardTitle') + '">' + tr('deck.hardBtn', { n: hard }) + '</button>' : '') + '<button class="btn" type="button" data-act="add">' + tr('deck.add') + '</button></div>' +
        '';
      panel.insertBefore(cover, panel.firstChild);
      if (d.cards.length >= L.PACE_MIN) panel.querySelector('.actions').after(paceRow(d));
      cover.querySelector('.cover-play').onclick = function () {
        if (!d.cards.length) { toast(tr('toast.addWords'), 'err'); return; }
        practiceDeck(d, 'due');
      };
      panel.querySelector('.deck-progress i').style.width = Math.round(mastered / Math.max(1, d.cards.length) * 100) + '%';
      panel.querySelector('[data-act="practice"]').onclick = function () {
        if (!d.cards.length) { toast(tr('toast.addWords'), 'err'); return; }
        practiceDeck(d, 'due');
      };
      var hardBtn = panel.querySelector('[data-act="hard"]'); if (hardBtn) hardBtn.onclick = function () { practiceDeck(d, 'hard'); };
      var work = panel.querySelector('[data-act="work"]');
      if (work) work.onclick = function () { setActiveDeck(key); };
      if (key === state.cfg.deck) panel.classList.add('is-working');
      panel.querySelector('[data-act="add"]').onclick = function () {
        setActiveDeck(keyOf(d), true);
        navigateLearning('screen-setup'); $('input').focus(); updateInputStat(true);
      };
      panel.querySelector('[data-act="menu"]').onclick = function (e) {
        e.stopPropagation();
        var opener = this, canRev = canSwapPair(d.source, d.target);
        openDeckMenu(this, [
          { label: tr('deck.edit'), icon: '✎', run: function () { openDeckEditor(key); } },
          { label: tr('share.button'), icon: '↗', act: 'share', run: function () { openShare(d, opener); } },
          { label: tr('deck.copy'), icon: '⧉', act: 'copy', run: function () { copyDeck(d); } },
          { label: tr('deck.reverse').replace(/^⇄\s*/, ''), icon: '⇄', act: 'reverse', disabled: !canRev, title: canRev ? tr('deck.reverseTitle', { p: langByCode(d.target).label + ' → ' + langByCode(d.source).label }) : tr('lang.swapOff', { l: langByCode(d.target).label }), run: function () { reverseDeck(d); } }
        ].concat(retranslateItem(key), [{ label: tr('deck.delete'), icon: '✕', danger: true, run: deleteThisDeck }]));
      };
      function deleteThisDeck() { confirmDeleteDeck(key); }
      host.appendChild(panel);
  }
  // v2.61: a big deck's pace — new words a day and cards per session — right on its card.
  function paceRow(d) {
    var p = pace(d), row = h('div', { className: 'deck-pace' });
    [['newPerDay', 'pace.perDay', [10, 20, 30, 50, 0]], ['batch', 'pace.perSession', [10, 20, 30, 0]]].forEach(function (f) {
      var sel = h('select', { className: 'mini-select' });
      f[2].forEach(function (v) { var o = h('option', { value: String(v), text: v ? String(v) : tr('daily.batchAll') }); if (v === p[f[0]]) o.selected = true; sel.appendChild(o); });
      sel.onchange = function () { d[f[0]] = Number(sel.value); persistLibrary(); renderLibrary(); renderReview(); renderSideDecks(); };
      row.appendChild(h('label', {}, [h('span', { text: tr(f[1]) }), sel]));
    });
    return row;
  }
  // Deleting a deck (from the library card or the sidebar): confirm in the page, undo from the toast.
  function confirmDeleteDeck(key) {
    var d = library.decks[key]; if (!d) return;
    var name = deckLabel(d);
    askDialog({ title: tr('deck.delete'), text: tr('confirm.deleteDeckDetail', { name: name, w: d.cards.length }), ok: tr('ask.delete'), danger: true }, function () {
      var previous = snapshotLibrary();
      var wasWorking = key === state.cfg.deck;
      try { localStorage.removeItem(draftKey(key)); } catch (e) {}
      delete library.decks[key]; persistLibrary();
      if (wasWorking) { ensureActiveDeck(); loadDraft(); }
      renderLibrary(); onActiveDeckChange();
      offerUndo(tr('undo.deckDeleted', { name: name }), restoreLibrary(previous));
    });
  }
  /* Deck "⋯" menu: Edit / Delete. */
  var deckMenuEl = null;
  function closeDeckMenu(refocus) {
    if (!deckMenuEl) return;
    var btn = deckMenuEl._opener;
    deckMenuEl.remove(); deckMenuEl = null;
    document.removeEventListener('click', onMenuOutside, true);
    window.removeEventListener('resize', placeDeckMenu);
    document.removeEventListener('scroll', placeDeckMenu, true);
    if (btn) { btn.setAttribute('aria-expanded', 'false'); if (refocus) btn.focus(); }
  }
  // Keeps the floating menu next to its button while the page or a list scrolls; closes it if the button is gone.
  function placeDeckMenu() {
    var menu = deckMenuEl; if (!menu) return;
    var btn = menu._opener;
    if (!btn || !document.contains(btn)) { closeDeckMenu(false); return; }
    var r = btn.getBoundingClientRect(), mh = menu.offsetHeight, mw = menu.offsetWidth;
    var top = r.bottom + 6 + mh > window.innerHeight - 8 ? Math.max(8, r.top - 6 - mh) : r.bottom + 6;
    menu.style.top = top + 'px';
    menu.style.left = Math.max(8, Math.min(window.innerWidth - mw - 8, r.right - mw)) + 'px';
  }
  function onMenuOutside(e) { if (deckMenuEl && !deckMenuEl.contains(e.target) && e.target !== deckMenuEl._opener) closeDeckMenu(false); }
  function openDeckMenu(btn, items) {
    var again = deckMenuEl && deckMenuEl._opener === btn;
    closeDeckMenu(false);
    if (again) return;
    var menu = h('div', { className: 'deck-menu', role: 'menu' });
    items.forEach(function (it) {
      var b = h('button', { className: 'deck-menu-item' + (it.danger ? ' danger' : ''), type: 'button', role: 'menuitem' }, [h('span', { className: 'deck-menu-icon', text: it.icon, 'aria-hidden': 'true' }), h('span', { text: it.label })]);
      if (it.act) b.dataset.act = it.act;
      if (it.title) b.title = it.title;
      if (it.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
      b.onclick = function () { closeDeckMenu(false); it.run(); };
      menu.appendChild(b);
    });
    menu.addEventListener('keydown', function (e) {
      var all = Array.prototype.slice.call(menu.querySelectorAll('.deck-menu-item:not(:disabled)')), i = all.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeDeckMenu(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus(); }
      else if (e.key === 'Tab') closeDeckMenu(false);
    });
    menu._opener = btn;
    // Fixed to the viewport next to its button, so a scrolling list or a rounded card never clips it.
    document.body.appendChild(menu);
    btn.setAttribute('aria-expanded', 'true');
    deckMenuEl = menu;
    placeDeckMenu();
    setTimeout(function () { document.addEventListener('click', onMenuOutside, true); }, 0);
    window.addEventListener('resize', placeDeckMenu);
    document.addEventListener('scroll', placeDeckMenu, true);
    menu.querySelector('.deck-menu-item:not(:disabled)').focus();
  }

  /* Words the AI could not translate (free translator or "—") can be sent to the AI again, deck by deck. */
  function needsAI(c) { return Boolean(c.noAI) || !c.translation || c.translation === '—'; }
  // Words that fell back to the free translator (AI busy, offline, a blip) are redone quietly once the AI answers
  // again: at most 40 words per visit, a few seconds after loading, never while a deck is being built.
  var healed = false;
  function healNoAI() {
    if (healed) return;
    healed = true;
    setTimeout(async function () {
      var budget = 40, fixed = 0;
      var keys = Object.keys(library.decks).filter(function (k) { var d = library.decks[k]; return autoTranslates(d.source, d.target) && d.cards.some(function (c) { return c.noAI && c.translation && c.translation !== '—'; }); });
      for (var i = 0; i < keys.length && budget > 0; i++) {
        if ($('screen-loading').classList.contains('active') || retranslating || navigator.onLine === false) return;
        var n = library.decks[keys[i]].cards.filter(function (c) { return c.noAI; }).length;
        fixed += await retranslateDeck(keys[i], null, Math.min(budget, n));
        budget -= n;
      }
      if (fixed) toast(trn('toast.healed', fixed), 'ok', 5000);
    }, 4000);
  }
  function retranslateItem(key, before) {
    var d = library.decks[key], n = d && autoTranslates(d.source, d.target) ? d.cards.filter(needsAI).length : 0;
    if (!n) return []; // nothing to redo, or a deck in another language: the AI never translates it (v2.68)
    return [{ label: tr('deck.retranslate', { n: n }), icon: '✦', run: function () { if (before) before(); retranslateDeck(key); } }];
  }
  var retranslating = false;
  async function retranslateDeck(key, only, silent) {
    var d = library.decks[key];
    if (!d || retranslating) return 0;
    if (!autoTranslates(d.source, d.target)) { if (!silent) toast(tr('lang.noAutoTrDeck'), 'err', 6000); return 0; }
    if (!(await aiReady())) { if (!silent) toast(tr('aiErr.no-key'), 'err', 6000); return 0; }
    // "only": one card from the training screen, which may not be in the library yet.
    var todo = only ? only.map(function (w) { return { original: w }; }) : d.cards.filter(needsAI);
    if (!todo.length) return 0;
    retranslating = true;
    var fixed = 0, err = null, LIM = window.VMAICore.LIMITS;
    var words = todo.map(function (c) { return c.original; }).filter(function (w) { return w.length <= LIM.wordLength; });
    if (silent) words = words.slice(0, silent);
    if (!silent) toast(tr('toast.retranslating', { n: words.length }), 'ok', 3000);
    try {
      var queue = [];
      for (var i = 0; i < words.length; i += CHUNK) queue.push(words.slice(i, i + CHUNK));
      while (queue.length) {
        var part = queue.shift();
        var res = await aiBatch(part, { source: d.source, target: d.target });
        if (!res.items) { err = res.code; if (res.fatal) break; if (part.length > 3) { var mid = Math.ceil(part.length / 2); queue.unshift(part.slice(0, mid), part.slice(mid)); } continue; }
        res.items.forEach(function (it) {
          if (d.target === 'uz') it.translation = LANGUAGES.normalizeUz(it.translation);
          var k = it.original.toLocaleLowerCase(), hit = false;
          [d.cards, state.cards].forEach(function (list) {
            list.forEach(function (c) {
              if (c.original.toLocaleLowerCase() !== k || !needsAI(c)) return;
              c.translation = it.translation; c.hint = it.hint || c.hint || ''; c.definition = it.definition || c.definition || '';
              if ((it.examples || []).length) c.examples = it.examples;
              if (it.meanings) c.meanings = it.meanings; else delete c.meanings;
              if (it.reading) c.reading = it.reading;
              delete c.noAI;
              hit = true;
            });
          });
          if (hit) fixed++;
        });
      }
    } finally { retranslating = false; }
    if (fixed) {
      persistLibrary();
      if ($('screen-library').classList.contains('active')) renderLibrary();
      if (state.current && $('screen-train').classList.contains('active') && !state.revealed) renderCard();
      else if (state.current) renderCardContext(state.current);
    }
    if (silent) return fixed;
    var reason = err ? tr('aiErr.' + err) : '';
    if (reason === 'aiErr.' + err) reason = '';
    if (fixed === todo.length) toast(trn('toast.retranslated', fixed), 'ok', 4000);
    else toast(tr('toast.retranslatePart', { a: fixed, b: todo.length }) + (reason ? ' ' + reason : ''), fixed ? 'ok' : 'err', 7000);
    return fixed;
  }

  /* Deck editor: every word of a deck in one place — rename the deck, change words and translations,
     remove or add words. Changes are kept aside and applied together on "Save". */
  var editor = null;
  function openDeckEditor(key) {
    var d = library.decks[key]; if (!d) return;
    editor = { key: key, opener: document.activeElement, rows: d.cards.map(function (c, i) { return { i: i, o: c.original, t: c.translation, removed: false }; }), added: [] };
    $('editorName').value = d.name || '';
    $('editorName').placeholder = pairLabel(d);
    $('editorPair').textContent = pairLabel(d);
    $('editorSearch').value = '';
    $('editorNewO').value = ''; $('editorNewT').value = '';
    $('editorNewO').lang = d.source; $('editorNewT').lang = d.target;
    $('editorError').textContent = '';
    renderEditorRows();
    $('deckEditor').hidden = false;
    $('editorName').focus();
  }
  function editorDirty() {
    if (!editor) return false;
    var d = library.decks[editor.key]; if (!d) return false;
    if ((L.cleanName($('editorName').value) || '') !== (d.name || '')) return true;
    if (editor.added.length || $('editorNewO').value.trim()) return true;
    return editor.rows.some(function (r) { var c = d.cards[r.i]; return r.removed || r.o.trim() !== c.original || r.t.trim() !== c.translation; });
  }
  function renderEditorRows() {
    var d = library.decks[editor.key], q = $('editorSearch').value.trim().toLowerCase();
    var list = $('editorList'); list.textContent = '';
    var all = editor.rows.concat(editor.added);
    var shown = all.filter(function (r) { return !q || r.o.toLowerCase().indexOf(q) >= 0 || r.t.toLowerCase().indexOf(q) >= 0; });
    shown.forEach(function (r) {
      var o = h('input', { className: 'editor-in', type: 'text', value: r.o, lang: d.source, maxlength: '200', 'aria-label': tr('editor.word') });
      var t = h('input', { className: 'editor-in', type: 'text', value: r.t, lang: d.target, maxlength: '300', 'aria-label': tr('editor.translation') + ': ' + r.o });
      o.value = r.o; t.value = r.t;
      o.oninput = function () { r.o = o.value; }; t.oninput = function () { r.t = t.value; };
      var del = h('button', { className: 'editor-del', type: 'button', 'aria-label': (r.removed ? tr('editor.restore') : tr('word.remove')) + ': ' + r.o, title: r.removed ? tr('editor.restore') : tr('word.remove'), text: r.removed ? '↺' : '✕' });
      del.onclick = function () {
        if (r.i === undefined) editor.added.splice(editor.added.indexOf(r), 1); else r.removed = !r.removed;
        renderEditorRows();
        var again = Array.prototype.find.call($('editorList').querySelectorAll('.editor-del'), function (b) { return b.getAttribute('aria-label').indexOf(r.o) >= 0; });
        (again || $('editorNewO')).focus();
      };
      if (r.removed) { o.disabled = true; t.disabled = true; }
      var row = h('li', { className: 'editor-row' + (r.removed ? ' removed' : '') + (r.i === undefined ? ' added' : '') }, [o, h('span', { className: 'editor-arrow', 'aria-hidden': 'true', text: '→' }), t, del]);
      if (r.i !== undefined && d.cards[r.i]) {
        var c = d.cards[r.i];
        row.appendChild(h('span', { className: 'editor-state' + (c.streak >= 2 ? ' known' : ''), title: c.streak >= 2 ? tr('editor.known') : tr('editor.learning'), 'aria-hidden': 'true' }));
      }
      list.appendChild(row);
    });
    var removed = editor.rows.filter(function (r) { return r.removed; }).length;
    $('editorCount').textContent = trn('words.count', all.length - removed) + (removed ? ' · ' + tr('editor.removedN', { n: removed }) : '') + (editor.added.length ? ' · ' + tr('editor.addedN', { n: editor.added.length }) : '');
    $('editorEmpty').hidden = shown.length > 0;
    $('editorEmpty').textContent = all.length ? tr('editor.noMatch') : tr('editor.noWords');
  }
  function editorAddRow() {
    var o = $('editorNewO').value.trim(), t = $('editorNewT').value.trim();
    if (!o) { $('editorNewO').focus(); return; }
    if (!t) { $('editorError').textContent = tr('editor.needT'); $('editorNewT').focus(); return; }
    var exists = editor.rows.concat(editor.added).some(function (r) { return !r.removed && r.o.trim().toLowerCase() === o.toLowerCase(); });
    if (exists) { $('editorError').textContent = tr('editor.dup', { w: o }); $('editorNewO').focus(); return; }
    $('editorError').textContent = '';
    editor.added.push({ o: o, t: t, removed: false });
    $('editorNewO').value = ''; $('editorNewT').value = '';
    $('editorSearch').value = '';
    renderEditorRows();
    $('editorList').lastChild && $('editorList').lastChild.scrollIntoView({ block: 'nearest' });
    $('editorNewO').focus();
  }
  function saveDeckEditor() {
    var d = library.decks[editor.key]; if (!d) { closeDeckEditor(); return; }
    if ($('editorNewO').value.trim()) { editorAddRow(); if ($('editorNewO').value.trim()) return; }
    var bad = editor.rows.concat(editor.added).find(function (r) { return !r.removed && (!r.o.trim() || !r.t.trim()); });
    if (bad) { $('editorError').textContent = tr('editor.empty'); return; }
    var seen = {}, dup = null;
    editor.rows.concat(editor.added).forEach(function (r) { if (r.removed) return; var k = r.o.trim().toLowerCase(); if (seen[k]) dup = r.o.trim(); seen[k] = true; });
    if (dup) { $('editorError').textContent = tr('editor.dup', { w: dup }); return; }
    var previous = snapshotLibrary();
    var cards = [];
    editor.rows.forEach(function (r) {
      if (r.removed) return;
      var c = d.cards[r.i];
      // A changed word keeps its learning progress; the translation simply follows.
      if (c.translation !== r.t.trim()) { delete c.meanings; delete c.noAI; } // the learner's own translation replaces the AI senses
      c.original = r.o.trim(); c.translation = r.t.trim();
      cards.push(c);
    });
    editor.added.forEach(function (r) { cards.push({ original: r.o.trim(), translation: r.t.trim(), hint: '', definition: '', examples: [], streak: 0, fails: 0, added: Date.now() }); });
    d.cards = cards;
    var name = L.cleanName($('editorName').value);
    if (name) d.name = name; else delete d.name;
    persistLibrary();
    closeDeckEditor();
    renderLibrary(); renderHomeDeck(); onActiveDeckChange();
    offerUndo(tr('editor.saved', { n: deckLabel(d) }), restoreLibrary(previous));
  }
  function closeDeckEditor() {
    if (!editor) return;
    var back = editor.opener; editor = null;
    $('deckEditor').hidden = true;
    var btn = back && document.contains(back) ? back : document.querySelector('.deck-item .deck-menu-btn');
    if (btn) btn.focus({ preventScroll: true });
  }
  function cancelDeckEditor() {
    if (!editorDirty()) { closeDeckEditor(); return; }
    askDialog({ title: tr('editor.discardH'), text: tr('editor.discardP'), ok: tr('editor.discard'), danger: true }, closeDeckEditor);
  }
  function initDeckEditor() {
    $('editorForm').onsubmit = function (e) { e.preventDefault(); saveDeckEditor(); };
    $('editorCancel').onclick = cancelDeckEditor;
    $('editorClose').onclick = cancelDeckEditor;
    $('editorAdd').onclick = editorAddRow;
    $('editorSearch').oninput = renderEditorRows;
    [$('editorNewO'), $('editorNewT')].forEach(function (inp) {
      inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); if (inp === $('editorNewO') && !$('editorNewT').value.trim()) $('editorNewT').focus(); else editorAddRow(); } });
    });
    $('editorSearch').addEventListener('keydown', function (e) { if (e.key === 'Enter') e.preventDefault(); });
    $('deckEditor').addEventListener('click', function (e) { if (e.target === this) cancelDeckEditor(); });
    $('deckEditor').addEventListener('keydown', function (e) {
      if (!$('askDialog').hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelDeckEditor(); }
      else if (e.key === 'Tab') trapIn($('deckEditor'), e);
    });
  }

  /* In-page replacement for window.prompt / window.confirm: some browsers (in-app browsers, or a site whose
     dialogs were blocked once) silently refuse native dialogs, which made rename / edit / delete do nothing. */
  var askDone = null, askOpener = null;
  function askDialog(o, onOk) {
    askOpener = document.activeElement;
    askDone = onOk;
    $('askTitle').textContent = o.title || '';
    $('askText').hidden = !o.text; $('askText').textContent = o.text || '';
    var withInput = o.value !== undefined;
    $('askField').hidden = !withInput;
    $('askLabel').textContent = o.label || '';
    $('askInput').value = withInput ? o.value : '';
    $('askForm').dataset.allowEmpty = o.allowEmpty ? '1' : '';
    $('askOk').textContent = o.ok || tr('ask.save');
    $('askOk').classList.toggle('danger', !!o.danger);
    $('askDialog').hidden = false;
    if (withInput) { $('askInput').focus(); $('askInput').select(); } else $('askCancel').focus();
  }
  function closeAsk(confirmed) {
    if ($('askDialog').hidden) return;
    var cb = askDone, value = $('askInput').value;
    $('askDialog').hidden = true; askDone = null;
    if (askOpener && document.contains(askOpener)) askOpener.focus({ preventScroll: true });
    if (confirmed && cb) cb(value);
  }
  function initAskDialog() {
    $('askForm').onsubmit = function (e) {
      e.preventDefault();
      if (!$('askField').hidden && !$('askInput').value.trim() && !this.dataset.allowEmpty) { $('askInput').focus(); return; }
      closeAsk(true);
    };
    $('askCancel').onclick = function () { closeAsk(false); };
    $('askDialog').addEventListener('click', function (e) { if (e.target === this) closeAsk(false); });
    $('askDialog').addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAsk(false); }
      else if (e.key === 'Tab') trapIn($('askDialog'), e);
    });
  }
  function showAnswerFeedback(text, wrong) {
    $('answerFeedbackText').textContent = text;
    $('answerFeedback').classList.toggle('wrong', !!wrong);
    $('answerFeedback').hidden = false;
    $('rowHidden').hidden = true; $('rowShown').hidden = true;
    if (window.VMMotion) window.VMMotion.feedback(!wrong);
  }
  function checkTypedAnswer(e) {
    e.preventDefault();
    if (!state.current || state.revealed || answerLocked) return;
    var text = $('typedAnswer').value.trim();
    if (!text) { $('typedAnswer').focus(); return; }
    var expected = expectedAnswer();
    var ok = L.validate(text, expected);
    reveal(); pendingTypedAnswer = ok;
    showAnswerFeedback(tr(ok ? 'feedback.right' : 'feedback.almost', { a: expected }), !ok);
    $('btnNextAnswer').focus();
  }
  // v2.57.5: the Lexical test screen shows tiles; the test and «Find the pair» open from their tiles and step back to them
  function testMode(mode) {
    var scr = $('screen-test');
    scr.classList.toggle('quiz-on', mode === 'quiz'); scr.classList.toggle('match-on', mode === 'match');
    var panel = mode && scr.querySelector(mode === 'quiz' ? '.quiz-panel' : '.match-panel');
    if (panel) panel.scrollIntoView({ block: 'start' });
  }
  function resetTest() { testMode(''); stopMatch(); fillQuizDecks(); } // back to the tiles
  function fillQuizDecks() {
    lexical = null; $('quizBody').hidden = true; $('btnQuizStart').hidden = false;
    var sel = $('quizDeck'); sel.innerHTML = '';
    var d0 = activeDeck(), empty = !Object.keys(library.decks).length || !!(d0 && d0.cards.length < 4);
    $('quizEmpty').hidden = !empty;
    sel.disabled = $('btnQuizStart').disabled = $('btnMatchStart').disabled = empty;
    Object.keys(library.decks).forEach(function (key) {
      var d = library.decks[key]; var opt = document.createElement('option');
      opt.value = key; opt.textContent = deckLabel(d) + ' · ' + d.cards.length;
      sel.appendChild(opt);
    });
    if (hasDeck(state.cfg.deck)) sel.value = state.cfg.deck; // tests and games use the working deck
    renderDeckBars();
  }
  function renderQuiz() {
    var q = lexical.questions[lexical.index];
    $('quizProgress').textContent = tr('quiz.progress', { i: lexical.index + 1, n: lexical.questions.length });
    $('quizQuestion').textContent = q.sentence || tr('quiz.meaning', { w: q.card.translation });
    $('quizAnswer').textContent = ''; $('btnQuizNext').hidden = true;
    var host = $('quizOptions'); host.innerHTML = '';
    q.options.forEach(function (opt, i) {
      var button = document.createElement('button'); button.className = 'quiz-option';
      button.textContent = 'ABCD'[i] + '.  ' + opt;
      button.onclick = function () {
        if (lexical.answered) return;
        lexical.answered = true;
        var ok = opt === q.card.original;
        if (ok) lexical.correct++;
        host.querySelectorAll('button').forEach(function (b, idx) { b.disabled = true; if (q.options[idx] === q.card.original) b.classList.add('correct'); });
        if (!ok) button.classList.add('wrong');
        L.grade(q.card, ok); recordAnswer(ok);
        $('quizAnswer').textContent = tr(ok ? 'quiz.correct' : 'quiz.answerWas') + q.card.original + ' — ' + q.card.translation + (q.card.definition ? '. ' + q.card.definition : '');
        $('btnQuizNext').hidden = false; persistLibrary();
      };
      host.appendChild(button);
    });
    if (window.VMMotion) window.VMMotion.quiz();
  }
  function initLearningUI() {
    try {
      var raw = JSON.parse(localStorage.getItem(LIBRARY_KEY) || 'null');
      if (raw && raw.decks) { // v2.69.1: repaired, not thrown away: a damaged record must not hide the decks
        var repaired = L.repairLibrary(raw);
        if (repaired) try { console.warn('[Wordzone] repaired ' + repaired + ' damaged records in the library'); } catch (x) {}
        library = raw;
      }
    } catch(e) {}
    // The daily aggregate stays compact: two years are plenty for the progress screen.
    library.history = L.trimHistory(library.history, 730, L.day());
    ensureActiveDeck();
    L.reconcile(library.streak, L.day()); persistLibrary(); renderDaily();
    syncLangSelects();
    $('sourceLang').onchange = function () {
      releaseDeck();
      var prev = state.cfg.source; state.cfg.source = this.value;
      // Picking the same language on both sides means "swap them" (when the old one can be a native language).
      if (state.cfg.target === this.value) state.cfg.target = LANGUAGES.canBeNative(prev) ? prev : (this.value === 'ru' ? 'en' : 'ru');
      syncLangSelects(); saveCfg();
    };
    $('btnSwapLang').onclick = swapLanguages;
    $('simpleMode').checked = state.cfg.simple;
    $('simpleMode').onchange = function () { state.cfg.simple = this.checked; saveCfg(); };
    document.querySelectorAll('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === state.cfg.mode); b.onclick = function () {
      state.cfg.mode = b.dataset.mode; saveCfg(); document.querySelectorAll('#modeSeg button').forEach(function (btn) { btn.classList.toggle('on', btn === b); });
    }; });
    initDisplay();
    $('navStudy').onclick = function () { navigateLearning('screen-setup'); };
    $('navLibrary').onclick = function () { navigateLearning('screen-library'); };
    $('navTest').onclick = function () { navigateLearning('screen-test'); };
    // v2.57: the Progress section is switched off (no menu item, no tab); its code stays for later
    var PROGRESS_OFF = true;
    $('navProgress').onclick = function () { if (!PROGRESS_OFF) navigateLearning('screen-progress'); };
    $('navGrammar').onclick = function () { if (!GRAMMAR_OFF) navigateLearning('screen-grammar'); };
    initGrammar();
    $('navGames').onclick = function () { navigateLearning('screen-games'); };
    $('navTeacher').onclick = function () { navigateLearning('screen-teacher'); };
    initTeacher();
    $('homeDeck').onchange = function () { setActiveDeck(this.value); };
    $('btnOtherLangs').onclick = function () { openDeckDialog(); };
    $('btnPickerGo').onclick = confirmPicker;
    $('btnPickerNew').onclick = function () { openDeckDialog(); };
    $('deckPicker').addEventListener('click', function (e) { if (e.target === this) confirmPicker(); });
    $('btnHomePractice').onclick = function () { var d = library.decks[todayKey]; if (d) practiceDeck(d, 'due'); };
    $('btnPairEdit').onclick = function () { setPairPanel($('pairPanel').hidden); };
    ['sourceLang', 'targetLang'].forEach(function (id) { $(id).addEventListener('change', updatePairSummary); });
    $('cMore').querySelector('summary').addEventListener('click', function () { $('cMore').dataset.touched = '1'; });
    $('btnNewDeck').onclick = function () { openDeckDialog(); };
    $('btnHomeNewDeck').onclick = function () { openDeckDialog(); };
    $('deckCancel').onclick = closeDeckDialog;
    $('deckForm').onsubmit = submitDeckDialog;
    $('deckDialog').addEventListener('click', function (e) { if (e.target === this) closeDeckDialog(); });
    $('progDeck').onchange = renderProgress;
    $('tabDecks').onclick = function () { showLibraryTab(false); };
    $('tabVault').onclick = function () { vaultShown = VAULT_PAGE; showLibraryTab(true); };
    [$('tabDecks'), $('tabVault')].forEach(function (t) {
      t.onkeydown = function (e) {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault(); var other = t.id === 'tabDecks' ? $('tabVault') : $('tabDecks'); other.click(); other.focus();
      };
    });
    $('vaultSort').onchange = renderVault;
    $('btnVaultMore').onclick = function () { vaultShown += VAULT_PAGE; renderVault(); };
    $('btnGamesDemo').onclick = function () { if (!addDemoDeck()) return; renderArcade(); toast(tr('toast.demoAdded'), 'ok'); };
    if (window.VMGames) games = window.VMGames.mount({
      decks: function () { return library.decks; },
      activeKey: function () { return hasDeck(state.cfg.deck) ? state.cfg.deck : ''; },
      langLabel: function (code) { return langByCode(code).label; }, deckLabel: deckLabel,
      tr: tr, trn: trn, toast: toast,
      answer: function (card, ok, grade) { if (grade) L.grade(card, ok, null, true); recordAnswer(ok); },
      sound: function (ok) { if (ok) playSuccessSound(); else playForgotSound(); }, fx: playArcadeFx,
      complete: function () { L.complete(library.streak, L.day()); persistLibrary(); renderDaily(); },
      moreSentences: function (d) { return function (c) { var ctx = d.source === 'en' && CONTEXT[c.original.toLowerCase()]; return ctx ? [ctx[1]] : []; }; },
      openMatch: function (key) { if (library.decks[key]) $('quizDeck').value = key; testMode('match'); $('btnMatchStart').click(); },
      openQuiz: function (key) { if (library.decks[key]) $('quizDeck').value = key; testMode('quiz'); $('btnQuizStart').click(); }
    });
    // v2.53: the Games screen holds «Взлёт»; the quick trainers live on the Lexical test screen.
    mountArcade(); // in a full bundle the game is already here; otherwise it arrives with loadArcade()
    // fetch the game quietly once the page has settled, so it opens instantly later
    (window.requestIdleCallback || function (f) { return setTimeout(f, 1) })(function () { setTimeout(loadArcade, 2500); });
    $('btnProgEmpty').onclick = function () { navigateLearning('screen-setup'); $('input').focus(); };
    $('btnProgFresh').onclick = function () { var d = activeDeck(); if (d) practiceDeck(d, 'due'); else { navigateLearning('screen-setup'); $('input').focus(); } };
    var progressResize = null;
    window.addEventListener('resize', function () { clearTimeout(progressResize); progressResize = setTimeout(function () { if ($('screen-progress').classList.contains('active')) renderProgress(); }, 150); });
    $('progRange').onclick = function (e) {
      var b = e.target.closest('button[data-days]'); if (!b) return;
      progressDays = Number(b.dataset.days);
      this.querySelectorAll('button').forEach(function (x) { x.classList.toggle('on', x === b); });
      renderProgress();
    };
    $('btnAddDeck').onclick = function () { navigateLearning('screen-setup'); $('input').focus(); };
    $('filterLang').onchange = renderLibrary;
    $('filterStatus').onchange = renderLibrary;
    $('btnClearFilters').onclick = function () { $('filterLang').value = ''; $('filterStatus').value = ''; renderLibrary(); $('filterLang').focus(); };
    $('librarySearch').oninput = renderSearch;
    $('batchSize').onchange = function () { library.batch = Number(this.value) || 0; persistLibrary(); };
    $('btnUndo').onclick = undoAnswer;
    $('btnShareClose').onclick = closeShare;
    $('btnShareCopy').onclick = copyShareLink;
    $('btnShareNative').onclick = function () { navigator.share({ title: 'Wordzone', text: shareState.title, url: shareState.link }).catch(function () {}); };
    $('btnShareFile').onclick = downloadShareFile;
    $('btnPreviewAdd').onclick = addPreviewDeck;
    $('btnPreviewCancel').onclick = closePreview;
    $('hwStart').onclick = function () { takeHomework(true); };
    $('hwLater').onclick = function () { takeHomework(false); };
    $('hwClose').onclick = closeHomework;
    $('hwName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); takeHomework(true); } });
    window.addEventListener('hashchange', openSharedLink);
    setTimeout(openSharedLink, 0);
    $('btnMatchStart').onclick = startMatch;
    document.querySelectorAll('[data-test-back]').forEach(function (b) { b.onclick = function () { resetTest(); var t = document.querySelector('#gamesHub [data-game="quiz"]'); if (t) t.focus({ preventScroll: true }); }; });
    $('btnQuizEmpty').onclick = function () { navigateLearning('screen-setup'); $('input').focus(); };
    $('btnHint').onclick = showHint;
    $('btnHintTyping').onclick = showHint;
    $('freezeEnabled').onchange =function () { library.streak.enabled = this.checked; persistLibrary(); renderDaily(); };
    $('dailyGoal').onchange = function () { library.goal = Math.max(1, Math.min(200, Number(this.value) || 10)); persistLibrary(); renderDaily(); };
    $('btnExportLibrary').onclick = function () {
      // Library exports never include API keys or provider configuration.
      var blob = new Blob([JSON.stringify(L.backupFile(library), null, 2)], { type: 'application/json' });
      var link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = 'wordzone-' + L.day() + '.json'; // the name is cosmetic: restore reads the content
      link.click();
      setTimeout(function () { URL.revokeObjectURL(link.href); }, 1000);
    };
    $('importLibrary').onchange = async function () {
      // Reset the picker first, so choosing the same file again (e.g. after Cancel) still fires.
      var file = this.files[0]; this.value = '';
      if (!file) return;
      try {
        if (file.size > 5000000) throw new Error(tr('err.fileBig'));
        var data;
        try { data = JSON.parse(await file.text()); } catch (parseErr) { throw new Error(tr('err.badJson')); }
        if (data && data.vmShare === 1) {
          var shared;
          try { shared = window.VMShare.validatePayload(data.deck, langCodes()); } catch (e) { throw new Error(tr('shareErr.' + (e.code || 'bad-deck'))); }
          showPreview(shared);
          return;
        }
        var restored;
        try { restored = L.restoreBackup(data, LANGUAGES.KNOWN_CODES, grammarCleaner()); }
        catch (e) { throw new Error(tr({ 'not-backup': 'err.notBackup', 'bad-deck': 'err.badDeck', 'bad-word': 'err.badWord' }[e.code] || 'err.readFile')); }
        var now = L.librarySize(library), next = L.librarySize(restored);
        // Nothing to lose in an empty library; otherwise say exactly what is replaced.
        if (now.words && !window.confirm(tr('confirm.replaceDetail', { d: now.decks, w: now.words, d2: next.decks, w2: next.words }))) return;
        var previous = snapshotLibrary();
        library = restored;
        L.reconcile(library.streak, L.day()); persistLibrary(); ensureActiveDeck(); renderLibrary(); renderDaily(); onActiveDeckChange();
        offerUndo(tr('toast.restored'), restoreLibrary(previous));
      } catch(err) { toast(err.message || tr('err.readFile'), 'err'); }
    };
    $('typingForm').onsubmit = checkTypedAnswer;
    $('btnNextAnswer').onclick = function () {
      $('answerFeedback').hidden = true;
      // A correct typed answer after a hint is scheduled as "hard".
      if (pendingTypedAnswer !== null) { var ok = pendingTypedAnswer; pendingTypedAnswer = null; answer(ok, ok && state.hintLevel ? 'hard' : null); }
      else { updateRows(); }
    };
    $('btnQuizStart').onclick = function () {
      var d = library.decks[$('quizDeck').value];
      if (!d) { toast(tr('toast.createDeck'), 'err'); return; }
      var questions = L.quiz(d.cards, 5);
      if (!questions.length) { toast(tr('toast.need4'), 'err'); return; }
      lexical = { questions: questions, index: 0, correct: 0, answered: false };
      $('quizBody').hidden = false; $('btnQuizStart').hidden = true; renderQuiz();
    };
    $('btnQuizNext').onclick = function () {
      if (!lexical || !lexical.answered) return;
      lexical.index++; lexical.answered = false;
      if (lexical.index < lexical.questions.length) { renderQuiz(); return; }
      L.complete(library.streak, L.day()); persistLibrary(); renderDaily();
      $('quizProgress').textContent = tr('quiz.done');
      $('quizQuestion').textContent = tr('quiz.score', { c: lexical.correct, n: lexical.questions.length });
      $('quizOptions').innerHTML = ''; $('quizAnswer').textContent = tr('quiz.saved');
      $('btnQuizNext').hidden = true; $('btnQuizStart').hidden = false;
    };
  }

  /* ---------------- init ---------------- */


  // The demo words go straight into the library so games and tests can be tried at once.
  function addDemoDeck() {
    var cards = demoCards();
    var src = state.cfg.source, tgt = state.cfg.target;
    state.cfg.source = 'en'; state.cfg.target = 'ru';
    enrichLocalContext(cards);
    state.cfg.source = src; state.cfg.target = tgt;
    if (!library.decks['en-ru'] && !deckRoom()) { noRoom(); return null; }
    var d = library.decks['en-ru'] || { source: 'en', target: 'ru', name: tr('decks.demoName'), cards: [], created: Date.now() };
    cards.forEach(function (c) {
      if (d.cards.some(function (x) { return x.original.toLowerCase() === c.original.toLowerCase(); })) return;
      d.cards.push({ original: c.original, translation: c.translation, hint: c.hint || '', definition: c.definition || '', examples: c.examples || [], streak: 0, fails: 0, added: Date.now() });
    });
    library.decks['en-ru'] = d; persistLibrary();
    setActiveDeck('en-ru', true);
    return 'en-ru';
  }

  var sessionOpener = null;
  function openSessionSettings(api) {
    sessionOpener = document.activeElement;
    $('sessionDialog').hidden = false;
    if (api) { $('apiBox').open = true; }
    var focus = api ? $('apiBox').querySelector('summary') : $('dirSeg').querySelector('button.on') || $('btnSessionClose');
    if (focus) focus.focus();
  }
  function closeSessionSettings() {
    $('sessionDialog').hidden = true;
    if (sessionOpener && sessionOpener.focus && document.contains(sessionOpener)) sessionOpener.focus();
  }

  // First visit: ask which language the learner speaks and which one they learn. Asked once.
  var ONBOARD_KEY = 'vm.onboarded';
  function onboardingDone() { try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {} }
  var onboardWaiting = false; // a shared-deck preview goes first; the tour starts when it closes
  function maybeOnboard() {
    var seen = null;
    try { seen = localStorage.getItem(ONBOARD_KEY); } catch (e) { return; }
    if (seen) return;
    if (Object.keys(library.decks).length || localStorage.getItem(SESSION_KEY)) { onboardingDone(); return; } // existing learners
    if (incomingLink() || !$('sharePreview').hidden || !$('hwInvite').hidden) { onboardWaiting = true; return; }
    onboardWaiting = false;
    var nat = $('onbNative'), learn = $('onbLearn');
    var ui = I18N ? I18N.lang() : 'ru';
    fillLangSelect(nat, LANGUAGES.NATIVE_CODES, ui);
    fillLangSelect(learn, LANGUAGES.LEARN_CODES, otherLearnable(ui));
    var note = function () {
      var supported = ['ru', 'en', 'uz'].indexOf(nat.value) >= 0;
      $('onbUiNote').hidden = supported;
      if (!supported) $('onbUiNote').textContent = tr('onb.uiNote');
    };
    nat.onchange = function () {
      if (learn.value === nat.value) learn.value = otherLearnable(nat.value);
      if (I18N && ['ru', 'en', 'uz'].indexOf(nat.value) >= 0) I18N.set(nat.value);
      note();
    };
    // "Try it with 5 words" exists only where the built-in 5-word deck fits: learning English, native ru/uz.
    var try5 = function () {
      var fits = learn.value === 'en' && !!QUICK5[nat.value];
      $('btnTourTry5').hidden = !fits;
      $('btnOnboardGo').classList.toggle('primary', !fits);
      $('btnOnboardGo').classList.toggle('ghost', fits);
    };
    var note = function () {
      var supported = ['ru', 'en', 'uz'].indexOf(nat.value) >= 0;
      $('onbUiNote').hidden = supported;
      if (!supported) $('onbUiNote').textContent = tr('onb.uiNote');
      try5();
    };
    nat.onchange = function () {
      if (learn.value === nat.value) learn.value = otherLearnable(nat.value);
      if (I18N && ['ru', 'en', 'uz'].indexOf(nat.value) >= 0) I18N.set(nat.value);
      note();
    };
    learn.onchange = function () { if (learn.value === nat.value) nat.value = learn.value === 'en' ? 'ru' : 'en'; note(); };
    note();
    var finish = function () {
      state.cfg.target = nat.value; state.cfg.source = learn.value; saveCfg();
      syncLangSelects();
      onboardingDone();
      tour.close();
    };
    $('onboardForm').onsubmit = function (e) {
      e.preventDefault();
      finish();
      ensureFirstDeck();
      toast(tr('onb.done', { l: langByCode(learn.value).label }), 'ok', 3000);
      $('input').focus({ preventScroll: true });
    };
    $('btnTourTeacher').onclick = function () { finish(); navigateLearning('screen-teacher'); }; // teachers go straight to their section
    $('btnTourTry5').onclick = function () {
      if (!(learn.value === 'en' && QUICK5[nat.value])) { $('onboardForm').requestSubmit ? $('onboardForm').requestSubmit() : $('onboardForm').onsubmit(new Event('submit')); return; }
      finish();
      quickStart();
    };
    tour.open();
  }
  // New learners always leave the first run with a deck to work in (named after the language pair).
  function ensureFirstDeck() {
    if (Object.keys(library.decks).length) return;
    createDeck('', state.cfg.source, state.cfg.target);
  }

  /* First-run welcome: two short screens. 1 — flip one real card and grade it (that is the whole method);
     2 — the two language questions. Moving on slides the next screen in. */
  var tour = (function () {
    // v2.57: the window opens straight on the language questions; the flip-card screen (step 1) is skipped
    var TOTAL = 2, FIRST = 2, step = 1, running = [], swipeX = null, swipeY = null;
    function card() { return $('tourCard'); }
    function steps() { return Array.prototype.slice.call(card().querySelectorAll('.tour-step')); }
    function stepEl(n) { return card().querySelector('.tour-step[data-step="' + n + '"]'); }
    function still() { return document.documentElement.dataset.motion === 'off' || !Element.prototype.animate; }
    function finishRunning() { running.splice(0).forEach(function (a) { try { a.finish(); } catch (e) {} }); }
    function play(el, frames, opts) {
      if (!el.animate) return null;
      var a = el.animate(frames, Object.assign({ duration: 620, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'both' }, opts));
      running.push(a);
      a.finished.then(function () { a.cancel(); }, function () {});
      return a;
    }
    function heading(n) { return stepEl(n).querySelector('.tour-h'); }
    function sync() {
      var c = card();
      c.dataset.step = String(step);
      $('tourCount').textContent = step + ' / ' + TOTAL;
      $('btnTourBack').hidden = step === 1;
      $('btnTourNext').hidden = step === TOTAL;
      $('btnTourSkip').hidden = step === TOTAL;
      $('onboarding').setAttribute('aria-labelledby', heading(step).id);
      $('tourLive').textContent = tr('tour.stepOf', { n: step, t: TOTAL });
    }
    function show(n, dir) {
      if (n < 1 || n > TOTAL || n === step) return;
      finishRunning();
      var from = stepEl(step), to = stepEl(n);
      step = n;
      to.hidden = false;
      to.classList.add('is-current'); from.classList.remove('is-current');
      from.inert = true; to.inert = false;
      sync();
      var done = function () { from.hidden = true; from.inert = false; heading(n).focus({ preventScroll: true }); };
      if (still()) { done(); return; }
      var d = dir > 0 ? 1 : -1;
      from.classList.add('is-leaving');
      var out = play(from, [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(' + (-24 * d) + 'px)' }], { duration: 200, easing: 'ease-in' });
      play(to, [{ opacity: 0, transform: 'translateX(' + (32 * d) + 'px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 380, delay: 140 });
      var clean = function () { from.classList.remove('is-leaving'); done(); };
      if (out) out.finished.then(clean, clean); else clean();
    }
    function next() { show(step + 1, 1); }
    function back() { if (step - 1 >= FIRST) show(step - 1, -1); }
    function onKey(e) {
      if ($('onboarding').hidden) return;
      if (e.key === 'Escape') { e.preventDefault(); return; } // the first-run questions cannot be skipped
      if (e.key === 'Tab') { trap(e); return; }
      if (e.target.matches && e.target.matches('select,input,textarea')) return;
      if (e.key === 'ArrowRight' || (e.key === 'Enter' && step < TOTAL && !(e.target.closest && e.target.closest('button,a')))) { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); back(); }
    }
    function trap(e) {
      var f = Array.prototype.filter.call(card().querySelectorAll('button,select,input,[tabindex="-1"].tour-h'), function (el) {
        return !el.hidden && !el.disabled && !el.closest('[hidden]') && el.getClientRects().length && el.tabIndex >= 0;
      });
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && (document.activeElement === first || !card().contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
    function down(e) {
      if (e.pointerType === 'mouse' || (e.target.closest && e.target.closest('select,input,button,.tour-stage'))) return;
      swipeX = e.clientX; swipeY = e.clientY;
    }
    function up(e) {
      if (swipeX === null) return;
      var dx = e.clientX - swipeX, dy = e.clientY - swipeY;
      swipeX = swipeY = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      if (dx < 0) next(); else back();
    }
    /* The one thing to try: recall, flip, grade, and see when the card comes back. */
    var demo = { flipped: false, grade: '' };
    function renderDemo() {
      var c = card(), flip = $('tourFlip');
      flip.setAttribute('aria-pressed', String(demo.flipped)); flip.classList.toggle('is-flipped', demo.flipped);
      flip.querySelector('.tour-front').setAttribute('aria-hidden', String(demo.flipped));
      flip.querySelector('.tour-back').setAttribute('aria-hidden', String(!demo.flipped));
      $('tourGrade').hidden = !demo.flipped;
      c.querySelectorAll('.tour-grade-btn').forEach(function (b) { b.setAttribute('aria-pressed', String(demo.grade === b.dataset.g)); });
      c.dataset.grade = demo.grade;
      $('tourCurveNote').textContent = tr(demo.grade === 'known' ? 'tour.s2.noteKnown' : demo.grade === 'again' ? 'tour.s2.noteAgain' : demo.flipped ? 'tour.s2.noteFlip' : 'tour.s2.noteIdle');
    }
    var wired = false;
    function open() {
      if (!wired) {
        wired = true;
        $('tourFlip').onclick = function () { demo.flipped = !demo.flipped; if (!demo.flipped) demo.grade = ''; renderDemo(); };
        card().querySelectorAll('.tour-grade-btn').forEach(function (b) { b.onclick = function () { demo.grade = b.dataset.g; renderDemo(); }; });
        if (I18N && I18N.onChange) I18N.onChange(function () { if (!$('onboarding').hidden) renderDemo(); });
        $('btnTourNext').onclick = next;
        $('btnTourBack').onclick = back;
        $('btnTourSkip').onclick = function () { show(TOTAL, 1); };
        card().addEventListener('pointerdown', down);
        card().addEventListener('pointerup', up);
        card().addEventListener('pointercancel', function () { swipeX = swipeY = null; });
      }
      document.addEventListener('keydown', onKey, true);
      step = FIRST;
      demo = { flipped: false, grade: '' };
      renderDemo();
      steps().forEach(function (s) { var n = Number(s.dataset.step); s.hidden = n !== FIRST; s.classList.toggle('is-current', n === FIRST); s.inert = false; });
      sync();
      if (FIRST === TOTAL) { card().querySelector('.tour-top').hidden = true; $('tourNav').hidden = true; } // one screen: no counter, no skip, no way back to the card
      $('onboarding').hidden = false;
      heading(FIRST).focus({ preventScroll: true });
    }
    function close() { finishRunning(); $('onboarding').hidden = true; document.removeEventListener('keydown', onKey, true); }
    return { open: open, close: close, next: next, back: back, show: show };
  })();



  /* ---------------- landing: 5-word quick start and the 3-step tracker ---------------- */
  // One English deck with built-in translations: starts at once, offline and without AI.
  var QUICK5 = {
    ru: ['depend on — зависеть от', 'give up — бросать, сдаваться', 'although — хотя', 'children — дети', 'resilient — стойкий, жизнестойкий'],
    uz: ['depend on — bogʻliq boʻlmoq', 'give up — voz kechmoq', 'although — garchi', 'children — bolalar', 'resilient — chidamli']
  };
  function quickStart() {
    var ui = I18N ? I18N.lang() : 'ru';
    var target = QUICK5[ui] ? ui : (QUICK5[state.cfg.target] ? state.cfg.target : 'ru');
    var key = namedDeck(tr('decks.quickName'), 'en', target);
    if (!key) return;
    setActiveDeck(key, true);
    $('input').value = QUICK5[target].join('\n');
    updateInputStat(true);
    start();
  }
  // ① paste → ② cards made → ③ practising. Collapses to a slim line once a first session is done.
  function renderSteps() {
    var list = $('howSteps');
    if (!list || !list.querySelectorAll || !list.classList) return;
    var decks = Object.keys(library.decks).filter(function (k) { return library.decks[k].cards.length; });
    var practised = Object.keys(library.history || {}).some(function (d) { return (library.history[d].answers || 0) > 0; });
    var step = practised || $('screen-train').classList.contains('active') ? 3 : decks.length ? 2 : 1;
    var slim = false;
    try { slim = localStorage.getItem('vm.onboard-steps') === 'done'; } catch (e) {}
    if (practised && !slim) { try { localStorage.setItem('vm.onboard-steps', 'done'); } catch (e) {} slim = true; }
    list.classList.toggle('is-slim', slim);
    list.querySelectorAll('li').forEach(function (li) {
      var n = Number(li.getAttribute('data-step'));
      li.classList.toggle('done', n < step);
      if (n === step) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  /* ---------------- Grammar Lab: rules extracted from the learner's own words (grammar.js) ---------------- */
  var GR = window.VMGrammar, grammarBusy = false, GRAM_AUTO_KEY = 'vm.grammar-auto';
  function aiAvailable() { return Boolean(state.serverHasKey || state.cfg.apiKey); }
  // v2.56.14: the Grammar section is switched off (no menu item, no background analysis); the code stays for later.
  var GRAMMAR_OFF = true;
  function gramAutoOn() { try { return localStorage.getItem(GRAM_AUTO_KEY) !== '0'; } catch (e) { return true; } }
  function catLabel(c) { return tr('gcat.' + String(c).replace(/-(\w)/g, function (m, x) { return x.toUpperCase(); })); }
  function gramStatus(text, retryKey) {
    var el = $('gramStatus');
    if (!el) return;
    el.textContent = text || '';
    if (retryKey) {
      var b = h('button', { className: 'link', type: 'button', text: tr('gram.retry') });
      b.onclick = function () { buildGrammarFor(retryKey); };
      el.appendChild(document.createTextNode(' ')); el.appendChild(b);
    }
  }
  // Sends the deck's not-yet-analysed words in batches of 12; every word is sent once.
  async function buildGrammarFor(key, quiet) {
    var d = library.decks[key];
    if (!d || grammarBusy || !GR) return;
    if (!LANGUAGES.canLearn(d.source)) { if (!quiet) gramStatus(tr('gram.unsupported', { l: langByCode(d.source).label })); return; }
    if (!aiAvailable()) { if (!quiet) renderGrammar(); return; }
    var todo = GR.pending(d);
    if (!todo.length) { if (!quiet) gramStatus(tr('gram.allDone')); return; }
    grammarBusy = true;
    var btn = $('btnGramBuild'); if (btn) btn.disabled = true;
    var size = GR.LIMITS.words, done = 0, added = 0;
    try {
      for (var i = 0; i < todo.length; i += size) {
        var batch = todo.slice(i, i + size);
        gramStatus(tr('gram.progress', { a: done, b: todo.length }));
        var items = await callAI(batch.map(function (c) { return c.original; }), { mode: 'grammar', source: d.source, target: d.target });
        if (!library.decks[key]) break; // the deck was deleted meanwhile
        added += GR.applyResults(library, d, items, Date.now());
        // Words the model skipped count as analysed: a word is never sent twice.
        batch.forEach(function (c) { if (!GR.isAnalysed(c)) c.grammarIds = []; });
        done += batch.length;
        persistLibrary();
        if ($('screen-grammar').classList.contains('active')) renderGrammarList();
      }
      gramStatus(tr('gram.done', { n: added }));
    } catch (e) {
      var reason = e && e.code ? tr('aiErr.' + e.code) : '';
      if (reason === 'aiErr.' + (e && e.code)) reason = '';
      gramStatus(tr('gram.error', { e: reason }), key);
    } finally {
      grammarBusy = false;
      if (btn) btn.disabled = false;
      if ($('screen-grammar').classList.contains('active')) renderGrammarList();
    }
  }
  // After a new session: analyse the active deck quietly in the background (setting, on by default).
  function autoGrammar() {
    if (GRAMMAR_OFF || !GR || !gramAutoOn() || !aiAvailable() || !LANGUAGES.canLearn(state.cfg.source)) return;
    var key = activeDeckKey();
    setTimeout(function () { buildGrammarFor(key, true); }, 1500);
  }
  function grammarFilters() {
    return { lang: $('gramLang').value, deck: $('gramDeck').value, category: $('gramCategory').value, level: $('gramLevel').value, q: $('gramSearch').value, sort: $('gramSort').value };
  }
  function renderGrammar() {
    if (!GR || !$('screen-grammar')) return;
    var keys = Object.keys(library.decks);
    // Build controls: decks in a learnable language.
    var bsel = $('gramBuildDeck'), keepB = hasDeck(state.cfg.deck) ? state.cfg.deck : bsel.value;
    fillDeckSelect(bsel, null, keepB);
    if (!bsel.value && bsel.options.length) bsel.value = bsel.options[0].value;
    $('gramAuto').checked = gramAutoOn();
    $('btnGramBuild').disabled = grammarBusy || !keys.length || !aiAvailable();
    // Empty / unavailable states.
    var empty = $('gramEmpty'), btn = $('btnGramEmpty');
    if (!keys.length) { empty.hidden = false; $('gramEmptyText').textContent = tr('gram.noDecks'); btn.textContent = tr('gram.addWords'); btn.onclick = function () { navigateLearning('screen-setup'); }; }
    else if (!aiAvailable()) { empty.hidden = false; $('gramEmptyText').textContent = tr('gram.noAi'); btn.textContent = tr('gram.connect'); btn.onclick = function () { $('btnSideGemini').click(); }; }
    else empty.hidden = true;
    // Filters: languages that have rules, every deck, categories and levels.
    var langSel = $('gramLang'), keepL = langSel.value, seen = Object.create(null);
    Object.keys(library.grammar || {}).forEach(function (id) { seen[library.grammar[id].lang] = true; });
    while (langSel.options.length > 1) langSel.remove(1);
    LANGUAGES.LEARN_CODES.filter(function (c) { return seen[c]; }).forEach(function (c) { langSel.appendChild(h('option', { value: c, text: langByCode(c).flag + ' ' + langByCode(c).label })); });
    var libLang = $('filterLang') && $('filterLang').value; // the library's language filter carries over
    langSel.value = seen[keepL] ? keepL : (seen[libLang] ? libLang : '');
    fillDeckSelect($('gramDeck'), tr('filter.any'), hasDeck(state.cfg.deck) ? state.cfg.deck : '');
    var cat = $('gramCategory'), keepC = cat.value;
    while (cat.options.length > 1) cat.remove(1);
    GR.CATEGORIES.forEach(function (c) { cat.appendChild(h('option', { value: c, text: catLabel(c) })); });
    cat.value = keepC;
    var lvl = $('gramLevel'), keepV = lvl.value;
    while (lvl.options.length > 1) lvl.remove(1);
    GR.LEVELS.forEach(function (v) { lvl.appendChild(h('option', { value: v, text: v })); });
    lvl.value = keepV;
    renderGrammarList();
  }
  function renderGrammarList() {
    var host = $('gramList');
    if (!host || !GR) return;
    var total = GR.aggregate(library, {}).length, rows = GR.aggregate(library, grammarFilters());
    host.textContent = '';
    $('gramFilters').hidden = !total;
    $('gramCount').textContent = total ? tr('gram.count', { n: rows.length }) : '';
    $('gramNone').hidden = !total || rows.length > 0;
    if (!total) {
      renderDrillPanel([]);
      if (Object.keys(library.decks).length && aiAvailable()) host.appendChild(h('p', { className: 'quiz-empty', text: tr('gram.empty') }));
      return;
    }
    rows.forEach(function (row) { host.appendChild(ruleCard(row)); });
    renderDrillPanel(rows);
  }
  function ruleCard(row) {
    var r = row.rule, lang = langByCode(r.lang);
    var card = h('article', { className: 'panel gram-card' });
    var head = h('div', { className: 'gram-head' }, [
      h('span', { className: 'gram-lang', text: lang.flag + ' ' + lang.label }),
      h('span', { className: 'gram-badge', text: catLabel(r.category) }),
      r.level ? h('span', { className: 'gram-badge gram-level', text: r.level }) : null
    ]);
    card.appendChild(head);
    card.appendChild(h('h3', { className: 'gram-title', text: r.concept }));
    card.appendChild(h('p', { className: 'gram-expl', text: r.explanation }));
    if (r.patterns.length) {
      card.appendChild(h('p', { className: 'gram-label', text: tr('gram.patterns') }));
      var ul = h('ul', { className: 'gram-patterns' });
      r.patterns.forEach(function (p) {
        var li = h('li');
        var code = h('code', { className: 'gram-pattern', text: p.pattern }); code.lang = r.lang;
        li.appendChild(code);
        if (p.example) {
          var ex = h('span', { className: 'gram-example' });
          var t = h('span', { text: p.example }); t.lang = r.lang;
          var b = h('button', { className: 'speak-btn speak-mini', type: 'button' });
          b.innerHTML = SPEAK_ICON;
          setSpeakBtn(b, r.lang, 'card.speakExample');
          b.onclick = function () { speakText(p.example, r.lang, b); };
          ex.appendChild(t); ex.appendChild(b);
          li.appendChild(ex);
        }
        if (p.translation) li.appendChild(h('span', { className: 'gram-trans', text: p.translation }));
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    if (r.pitfall) {
      var pf = h('div', { className: 'gram-pitfall' });
      pf.appendChild(h('p', { className: 'gram-label', text: tr('gram.pitfall') }));
      var wrong = h('s', { className: 'gram-wrong', text: r.pitfall.mistake }); wrong.lang = r.lang;
      var right = h('mark', { className: 'gram-right', text: r.pitfall.correction }); right.lang = r.lang;
      pf.appendChild(h('p', { className: 'gram-fix' }, [wrong, h('span', { className: 'gram-arrow', 'aria-hidden': 'true', text: '→' }), right]));
      if (r.pitfall.note) pf.appendChild(h('p', { className: 'gram-note', text: r.pitfall.note }));
      card.appendChild(pf);
    }
    var words = h('div', { className: 'gram-words' }, [h('span', { className: 'gram-label', text: tr('gram.words') })]);
    row.words.slice(0, 12).forEach(function (w) {
      var chip = h('button', { className: 'chip-btn gram-word', type: 'button', title: tr('gram.wordOpen', { w: w.card.original }), text: w.card.original });
      chip.onclick = function () { openWordInLibrary(w.card.original); };
      words.appendChild(chip);
    });
    card.appendChild(words);
    var practice = h('button', { className: 'btn gram-practice', type: 'button', text: tr('gram.practice') });
    practice.onclick = function () { practiceRule(row); };
    card.appendChild(h('div', { className: 'actions' }, [practice]));
    return card;
  }

  // "Find the mistake": up to 8 pitfalls from the rules on screen; pick the correct sentence.
  var drill = null;
  function renderDrillPanel(rows) {
    var panel = $('gramDrill');
    if (!panel) return;
    var withPitfall = rows.filter(function (r) { return r.rule.pitfall; });
    panel.hidden = !withPitfall.length && !drill;
    if (!drill) { $('gramDrillBody').textContent = ''; $('gramDrillScore').textContent = ''; $('btnDrillStart').textContent = tr('drill.start'); $('btnDrillStart').hidden = false; }
  }
  function startDrill() {
    var rows = GR.aggregate(library, grammarFilters());
    var qs = shuffle(GR.pitfallDrill(rows.map(function (r) { return r.rule; }))).slice(0, 8);
    if (!qs.length) return;
    drill = { qs: qs, i: 0, right: 0, answered: false };
    $('btnDrillStart').hidden = true;
    renderDrillQuestion();
  }
  function renderDrillQuestion() {
    var body = $('gramDrillBody'), q = drill.qs[drill.i];
    body.textContent = '';
    $('gramDrillScore').textContent = tr('drill.score', { a: drill.right, n: drill.qs.length });
    body.appendChild(h('p', { className: 'gram-label', text: tr('drill.q', { i: drill.i + 1, n: drill.qs.length }) + ' · ' + q.rule.concept }));
    var opts = h('div', { className: 'gram-drill-options', role: 'group', 'aria-label': tr('drill.title') });
    var feedback = h('p', { className: 'gram-drill-feedback', role: 'status', 'aria-live': 'polite' });
    q.options.forEach(function (o) {
      var b = h('button', { className: 'btn gram-drill-opt', type: 'button', text: o.text });
      b.lang = q.rule.lang;
      b.onclick = function () {
        if (drill.answered) return;
        drill.answered = true;
        if (o.correct) drill.right++;
        opts.querySelectorAll('button').forEach(function (x, idx) { x.disabled = true; x.classList.add(q.options[idx].correct ? 'is-right' : 'is-wrong'); });
        feedback.textContent = o.correct ? tr('drill.right') : tr('drill.wrong', { c: q.rule.pitfall.correction });
        if (q.rule.pitfall.note) feedback.appendChild(h('span', { className: 'gram-note', text: ' ' + q.rule.pitfall.note }));
        $('gramDrillScore').textContent = tr('drill.score', { a: drill.right, n: drill.qs.length });
        var last = drill.i >= drill.qs.length - 1;
        var next = h('button', { className: 'btn primary', type: 'button', text: last ? tr('drill.again') : tr('drill.next') });
        next.onclick = function () {
          if (last) { drill = null; startDrill(); return; }
          drill.i++; drill.answered = false; renderDrillQuestion();
        };
        body.appendChild(h('div', { className: 'actions' }, [next]));
        if (last) feedback.textContent = tr('drill.done', { a: drill.right, n: drill.qs.length }) + ' ' + feedback.textContent;
        next.focus();
      };
      opts.appendChild(b);
    });
    body.appendChild(opts);
    body.appendChild(feedback);
    var first = opts.querySelector('button'); if (first) first.focus();
  }

  function openWordInLibrary(word) {
    navigateLearning('screen-library');
    var s = $('librarySearch');
    s.value = word; renderSearch();
    var res = $('searchResults'); if (res && res.scrollIntoView) res.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // A short session from the rule's words, in the deck that holds most of them.
  function practiceRule(row) {
    var by = Object.create(null);
    row.words.forEach(function (w) { (by[w.deckKey] = by[w.deckKey] || []).push(w.card); });
    var key = Object.keys(by).sort(function (a, b) { return by[b].length - by[a].length; })[0];
    if (!key) return;
    setActiveDeck(key, true);
    startTraining(by[key].filter(function (c) { return c.translation && c.translation !== '—'; }));
  }
  function initGrammar() {
    if (!GR || !$('screen-grammar')) return;
    $('btnGramBuild').onclick = function () { buildGrammarFor($('gramBuildDeck').value); };
    $('gramAuto').onchange = function () { try { localStorage.setItem(GRAM_AUTO_KEY, this.checked ? '1' : '0'); } catch (e) {} };
    ['gramDeck', 'gramCategory', 'gramLevel', 'gramSort'].forEach(function (id) { $(id).onchange = renderGrammarList; });
    $('gramLang').onchange = function () {
      // Keep the library's language filter in step.
      var f = $('filterLang');
      if (f && Array.prototype.some.call(f.options, function (o) { return o.value === $('gramLang').value; })) f.value = $('gramLang').value;
      renderGrammarList();
    };
    $('gramSearch').oninput = renderGrammarList;
    $('btnDrillStart').onclick = function () { drill = null; startDrill(); };
  }

  /* ---------------- account: the library and language choice follow the learner across devices ---------------- */
  var CODES = LANGUAGES.KNOWN_CODES; // every known code, so archived decks survive cloud sync
  function syncData() {
    var c = state.cfg;
    return { v: 1, library: library, cfg: { source: c.source, target: c.target, dir: c.dir, mode: c.mode, simple: c.simple, deck: c.deck } }; // never the API key
  }
  function cleanLibrary(lib) { try { lib = JSON.parse(JSON.stringify(lib)); L.repairLibrary(lib); return L.restoreBackup(L.backupFile(lib), CODES, grammarCleaner()); } catch (e) { return null; } } // v2.69.1: repair first, so one bad record never discards the whole cloud copy
  function grammarCleaner() { return window.VMGrammar ? window.VMGrammar.cleanStore : null; }
  function applySyncData(data) {
    var lib = data && cleanLibrary(data.library);
    if (!lib) return false;
    library = lib;
    L.reconcile(library.streak, L.day()); persistLibrary();
    var c = data.cfg || {};
    if (CODES.indexOf(c.source) >= 0 && CODES.indexOf(c.target) >= 0 && c.source !== c.target) {
      state.cfg.source = c.source; state.cfg.target = c.target;
      syncLangSelects();
    }
    if (typeof c.deck === 'string' && library.decks[c.deck]) state.cfg.deck = c.deck;
    ensureActiveDeck(); setTimeout(onActiveDeckChange, 0);
    if (/^(mixed|fwd|rev)$/.test(c.dir)) setDir(c.dir);
    if (/^(flashcard|typing|listen)$/.test(c.mode)) { state.cfg.mode = c.mode; document.querySelectorAll('#modeSeg button').forEach(function (b) { b.classList.toggle('on', b.dataset.mode === c.mode); }); }
    if (typeof c.simple === 'boolean') { state.cfg.simple = c.simple; $('simpleMode').checked = c.simple; }
    saveCfg();
    try { localStorage.setItem(ONBOARD_KEY, '1'); } catch (e) {}
    renderDaily();
    if ($('screen-library').classList.contains('active')) renderLibrary();
    if ($('screen-progress').classList.contains('active')) renderProgress();
    if ($('screen-test').classList.contains('active') && !lexical) fillQuizDecks();
    if (games) games.refresh();
    return true;
  }
  function mountAccount(cfg) {
    account = window.VMAccount.mount(cfg, {
      tr: tr, toast: toast, lang: function () { return I18N ? I18N.lang() : 'ru'; },
      getData: syncData, setData: applySyncData,
      merge: function (local, remote) {
        var other = remote && cleanLibrary(remote.library);
        return other ? { v: 1, library: L.mergeLibrary(local.library, other), cfg: local.cfg } : local;
      }
    });
    renderSaveNudge(); // the first account render happens inside mount(), before `account` is set
    hwFlush(); // results that could not be sent last time
  }

  function refreshLanguage() {
    updateSoundUI(); updateApiStatus(); updateInputStat(true); syncLangSelects(); updateSpeakButtons();
    var active = document.querySelector('.screen.active');
    if (active) updateShell(active.id);
    if (!L) return;
    renderDaily();
    if ($('screen-library').classList.contains('active')) renderLibrary();
    if ($('screen-review').classList.contains('active')) renderReview(); // v2.57.9: the review banner follows the interface language
    if ($('screen-decks').classList.contains('active')) renderReady();
    if ($('screen-test').classList.contains('active') && !lexical) fillQuizDecks();
    if ($('screen-progress').classList.contains('active')) renderProgress();
    if ($('screen-grammar').classList.contains('active')) renderGrammar();
    if (games) games.refresh();
    if (account) account.refresh();
    if (state.cards.length) $('topPill').textContent = trn('pill.cards', state.cards.length);
    if (state.summaryMsg) $('summaryMsg').textContent = summaryMessage();
    if (state.current && $('screen-train').classList.contains('active') && !state.revealed && !answerLocked) renderCard();
    toast(tr('toast.uiLang'), 'ok', 1400);
  }

  function init() {
    loadCfg();
    if (L) {
      // Offline support and "install app"; plain http (except localhost) cannot register workers.
      // The worker saves the whole site for offline use (several MB on first install). It starts only after the page
      // has fully loaded and settled, so on a slow connection it never takes bandwidth from what the learner sees.
      if ('serviceWorker' in navigator && window.isSecureContext) {
        var regWorker = function () { setTimeout(function () { navigator.serviceWorker.register('sw.js').catch(function () {}); }, 3000); };
        if (document.readyState === 'complete') regWorker(); else window.addEventListener('load', regWorker, { once: true });
      }
      var installEvt = null;
      window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); installEvt = e; $('btnInstall').hidden = false; });
      window.addEventListener('appinstalled', function () { $('btnInstall').hidden = true; });
      window.addEventListener('offline', function () { toast(tr('toast.offline'), 'err', 4000); });
      window.addEventListener('online', function () { importantUntil = 0; toast(tr('toast.online'), 'ok', 2000); retryMissingTranslations(); });
      setTimeout(retryMissingTranslations, 4000);
      $('btnInstall').addEventListener('click', async function () {
        if (!installEvt) return;
        installEvt.prompt();
        try { await installEvt.userChoice; } catch (e) {}
        installEvt = null; $('btnInstall').hidden = true;
      });
    }
    if (I18N) {
      I18N.apply();
      var pills = function () {
        document.querySelectorAll('[data-ui-lang] [data-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.lang === I18N.lang())); });
      };
      pills();
      var current = document.querySelector('.screen.active'); if (current) updateShell(current.id);
      document.querySelectorAll('[data-ui-lang]').forEach(function (group) { // the top bar and the settings window
        group.addEventListener('click', function (e) {
          var b = e.target.closest('[data-lang]');
          if (b && b.dataset.lang !== I18N.lang()) I18N.set(b.dataset.lang);
        });
      });
      I18N.onChange(function () { pills(); refreshLanguage(); });
    }
    updateSoundUI();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') hwFlush(true); });
    window.addEventListener('online', function () { hwFlush(); });
    checkServerStatus();
    if (L) initLearningUI();
    initAskDialog();
    initGoalDialog();
    initDeckEditor();
    if (L) initCourse();
    if (L) { initHome(); land(); }
    if (L) { onActiveDeckChange(); maybePickDeck(); }

    var sel = $('targetLang');
    syncLangSelects();
    $('cfgBaseUrl').value = state.cfg.baseUrl;
    $('cfgModel').value = state.cfg.model;
    $('cfgKey').value = state.cfg.apiKey;
    syncProviderChip();
    setDir(state.cfg.dir);

    try {
      var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
      if (s && s.cards && s.cards.length) $('resumeBox').hidden = false;
    } catch (e) {}

    updateInputStat(true);

    /* setup events */
    $('input').addEventListener('input', updateInputStat);
    $('input').addEventListener('input', saveDraftSoon);
    window.addEventListener('pagehide', function () { if (draftTimer) saveDraft(); });
    if (L) restoreDraft();
    $('btnClear').addEventListener('click', function () {
      var previous = $('input').value;
      $('input').value = '';
      updateInputStat();
      $('input').focus();
      if (L && previous.trim()) offerUndo(tr('undo.cleared'), function () { $('input').value = previous; updateInputStat(true); $('input').focus(); });
    });

    $('btnPaste').addEventListener('click', async function () {
      try {
        var clip = await navigator.clipboard.readText();
        if (!clip) return toast(tr('toast.clipEmpty'), 'err');
        $('input').value = ($('input').value ? $('input').value.replace(/\s*$/, '\n') : '') + clip;
        updateInputStat();
        toast(tr('toast.pasted'), 'ok', 1400);
      } catch (e) {
        toast(tr('toast.clipBlocked'), 'err', 4000);
      }
    });

    /* Preset chips */
    document.querySelectorAll('.preset-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.dataset.preset;
        if (PRESETS[key]) {
          $('input').value = PRESETS[key].join('\n');
          updateInputStat(true);
          toast(tr('toast.preset', { n: btn.textContent }), 'ok', 1800);
        }
      });
    });

    /* Provider chips */
    document.querySelectorAll('.prov-chip').forEach(function (btn) {
      btn.addEventListener('click', function () {
        document.querySelectorAll('.prov-chip').forEach(function (c) { c.classList.remove('active'); });
        btn.classList.add('active');
        var p = btn.dataset.prov;
        if (p === 'free') {
          $('cfgKey').value = '';
          state.cfg.apiKey = '';
          toast(tr('toast.provFree'), 'ok');
        } else if (p === 'openai') {
          $('cfgBaseUrl').value = 'https://api.openai.com/v1';
          $('cfgModel').value = 'gpt-4o-mini';
          $('cfgKey').focus();
          toast(tr('toast.provOpenai'), 'ok');
        } else if (p === 'gemini') {
          $('cfgBaseUrl').value = window.VMAICore.GEMINI.baseUrl;
          $('cfgModel').value = window.VMAICore.GEMINI.model;
          $('cfgKey').focus();
          toast(tr('toast.provGemini'), 'ok', 4000);
        } else if (p === 'groq') {
          $('cfgBaseUrl').value = 'https://api.groq.com/openai/v1';
          $('cfgModel').value = 'llama-3.3-70b-versatile';
          $('cfgKey').focus();
          toast(tr('toast.provGroq'), 'ok');
        } else if (p === 'openrouter') {
          $('cfgBaseUrl').value = 'https://openrouter.ai/api/v1';
          $('cfgModel').value = 'google/gemini-2.5-flash';
          $('cfgKey').focus();
          toast(tr('toast.provOpenrouter'), 'ok');
        }
      });
    });

    sel.addEventListener('change', function () {
      if (L) releaseDeck();
      var prev = state.cfg.target; state.cfg.target = sel.value;
      if (L && state.cfg.source === sel.value) state.cfg.source = LANGUAGES.canLearn(prev) ? prev : otherLearnable(sel.value);
      syncLangSelects(); saveCfg();
    });
    $('dirSeg').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-dir]');
      if (b) setDir(b.dataset.dir);
    });

    $('btnSaveCfg').addEventListener('click', function () {
      state.cfg.baseUrl = $('cfgBaseUrl').value.trim() || 'https://api.openai.com/v1';
      state.cfg.model = $('cfgModel').value.trim() || 'gpt-4o-mini';
      state.cfg.apiKey = $('cfgKey').value.trim();
      saveCfg(); syncProviderChip();
      toast(tr('toast.cfgSaved'), 'ok');
    });

    $('btnResetCfg').addEventListener('click', function () {
      state.cfg.baseUrl = 'https://api.openai.com/v1';
      state.cfg.model = 'gpt-4o-mini';
      state.cfg.apiKey = '';
      $('cfgBaseUrl').value = state.cfg.baseUrl;
      $('cfgModel').value = state.cfg.model;
      $('cfgKey').value = '';
      saveCfg(); syncProviderChip();
      toast(tr('toast.cfgReset'), 'ok');
    });

    $('btnStart').addEventListener('click', start);
    $('btnQuick5').addEventListener('click', quickStart);
    $('btnDemo').addEventListener('click', function () {
      if (L && !addDemoDeck()) return; // the demo words get their own deck, which becomes the working one
      if (!L) { state.cfg.target = 'ru'; state.cfg.source = 'en'; syncLangSelects(); saveCfg(); }
      toast(tr('toast.demo'), 'ok');
      startTraining(demoCards());
    });

    $('btnResume').addEventListener('click', function () {
      try {
        var s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
        if (s && s.cards && s.cards.length) {
          if (s.source) state.cfg.source = s.source;
          if (s.target) state.cfg.target = s.target;
          syncLangSelects();
          if (s.dir) setDir(s.dir);
          startTraining(s.cards, s);
        }
      } catch (e) { toast(tr('toast.resumeFail'), 'err'); }
    });

    $('btnCancel').addEventListener('click', function () {
      state.cancelled = true;
      show('screen-setup');
    });

    $('btnSound').addEventListener('click', toggleSound);

    $('btnSessionSettings').addEventListener('click', function () { openSessionSettings(false); });
    $('btnSessionClose').addEventListener('click', closeSessionSettings);
    $('sessionDialog').addEventListener('click', function (e) { if (e.target === this) closeSessionSettings(); });
    $('btnNudgeSignUp').addEventListener('click', function () { if (account) account.open('up'); });
    $('btnNudgeSignIn').addEventListener('click', function () { if (account) account.open('in'); });
    $('btnNudgeLater').addEventListener('click', function () {
      var nd = nudgeState(); nd.later = (nd.later || 0) + 1; nd.at = nd.n || 0; saveNudge(nd);
      $('saveNudge').hidden = true;
      var next = $('btnHomePractice'); if (next && !next.hidden) next.focus(); else $('btnTodayAdd').focus();
    });
    document.addEventListener('vm-account', renderSaveNudge);
    $('btnHeroWrite').addEventListener('click', function () { $('input').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('input').focus({ preventScroll: true }); });
    $('btnHeroDemo').addEventListener('click', function () { $('btnDemo').click(); });
    $('btnTodayAdd').addEventListener('click', function () { $('input').scrollIntoView({ behavior: 'smooth', block: 'center' }); $('input').focus({ preventScroll: true }); });

    $('btnOwnKey').addEventListener('click', function () { ownKeyOpen = !ownKeyOpen; updateApiStatus(); if (ownKeyOpen) $('cfgKey').focus(); });
    $('btnMenu').addEventListener('click', function () {
      if (desktopWide()) setSideCollapsed(!document.body.classList.contains('side-collapsed'), true); // wide screen: show / hide the menu
      else setSidebar(!document.body.classList.contains('side-open'));
    });
    $('btnSideCollapse').addEventListener('click', function () { setSideCollapsed(true, true); });
    try { if (localStorage.getItem(SIDE_KEY) === '1') setSideCollapsed(true, false); } catch (e) {}
    var backToOpener = function () { var o = sideOpener && sideOpener.getClientRects().length ? sideOpener : $('btnMenu'); if (o && o.focus) o.focus(); };
    $('sideBackdrop').addEventListener('click', function () { setSidebar(false); backToOpener(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.body.classList.contains('side-open')) { setSidebar(false); backToOpener(); }
    });
    document.querySelectorAll('#tabbar .tab[data-nav]').forEach(function (t) { t.addEventListener('click', function () { $(t.dataset.nav).click(); }); });
    $('tabMore').addEventListener('click', function () { setSidebar(!document.body.classList.contains('side-open')); });
    $('btnSideGemini').addEventListener('click', function () {
      closeThemeMenu(false);
      openSessionSettings(true);
      var chip = document.querySelector('.prov-chip[data-prov="gemini"]');
      if (chip && !window.VMAICore.isGemini(state.cfg.baseUrl)) chip.click();
      setTimeout(function () { $('cfgKey').focus({ preventScroll: true }); }, 400);
    });

    $('logoHome').addEventListener('click', function (e) {
      e.preventDefault();
      if ($('screen-train').classList.contains('active')) {
        showSummary();
      } else {
        state.cancelled = true;
        if (L) goHome(); else show('screen-setup'); // v2.57: the logo leads home
      }
    });

    /* Card face speak buttons */
    // The speaker buttons sit on the card: they must never flip it.
    $('btnSpeakFront').addEventListener('click', function (e) {
      e.stopPropagation(); e.preventDefault();
      if (!state.current) return;
      if (isListen()) speakText(state.current.original, state.cfg.source, this);
      else speakText($('cardWord').textContent, frontLang(), this);
    });
    $('btnSpeakBack').addEventListener('click', function (e) {
      e.stopPropagation(); e.preventDefault();
      if (state.current) speakText($('cardTrans').textContent, backLang(), this);
    });
    if (hasSpeech()) {
      loadVoices();
      var synth = window.speechSynthesis;
      if (typeof synth.addEventListener === 'function') synth.addEventListener('voiceschanged', loadVoices);
      else if ('onvoiceschanged' in synth) synth.onvoiceschanged = loadVoices;
    }
    $('btnSpeakCur').addEventListener('click', speakCurrent);

    /* Training buttons */
    $('btnReveal').addEventListener('click', reveal);
    $('btnKnew').addEventListener('click', function () { answer(true); });
    $('btnForgot').addEventListener('click', function () { answer(false); });
    $('btnKnew2').addEventListener('click', function () { answer(true); });
    $('btnHard').addEventListener('click', function () { answer(true, 'hard'); });
    $('btnEasy').addEventListener('click', function () { answer(true, 'easy'); });
    $('card').addEventListener('click', toggleCard);
    $('card').addEventListener('vm-swipe', function (e) { if (state.cfg.mode === 'flashcard' && state.revealed && !answerLocked) answer(e.detail.known); });

    /* Мягкий 3D-наклон карточки за курсором (только мышь + если нет reduced-motion) */
    try {
      var canTilt = !L && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches &&
        !(window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (canTilt) {
        var cardEl = $('card');
        cardEl.addEventListener('pointermove', function (e) {
          var r = cardEl.getBoundingClientRect();
          if (!r.width || !r.height) return;
          var px = (e.clientX - r.left) / r.width - 0.5;
          var py = (e.clientY - r.top) / r.height - 0.5;
          cardEl.style.transform = 'perspective(1200px) rotateX(' + (-py * 6).toFixed(2) +
            'deg) rotateY(' + (px * 7).toFixed(2) + 'deg)';
        });
        cardEl.addEventListener('pointerleave', function () { cardEl.style.transform = ''; });
      }
    } catch (e) {}
    $('btnExit').addEventListener('click', function () { if (state.answers > 0) showSummary(); else startNewSet(); }); // no answers: just leave, no empty "0%" summary

    /* Practice tools: Undo, Hint and Exit stay in sight; the rarer ones live under "More". */
    var toolsMenu = $('toolsMenu'), toolsBtn = $('btnToolsMore');
    var setToolsMenu = function (open, focusBtn) {
      toolsMenu.hidden = !open; toolsBtn.setAttribute('aria-expanded', String(open));
      if (open) { var first = toolsMenu.querySelector('button:not([hidden]):not(:disabled)'); if (first) first.focus(); }
      else if (focusBtn) toolsBtn.focus();
    };
    toolsBtn.addEventListener('click', function () { setToolsMenu(toolsMenu.hidden); });
    toolsMenu.addEventListener('click', function (e) { if (e.target.closest('button')) setToolsMenu(false); });
    document.addEventListener('pointerdown', function (e) { if (!toolsMenu.hidden && !e.target.closest('.tools-more')) setToolsMenu(false); }, true);
    document.addEventListener('keydown', function (e) { // Escape closes the menu first, not the practice
      if (e.key === 'Escape' && !toolsMenu.hidden) { e.preventDefault(); e.stopPropagation(); setToolsMenu(false, true); }
    }, true);
    toolsMenu.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var items = [].slice.call(toolsMenu.querySelectorAll('button')).filter(function (b) { return b.offsetParent && !b.disabled; });
      var i = items.indexOf(document.activeElement); e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length].focus();
    });
    // The keyboard shortcuts row is hidden by default; "Keyboard shortcuts" in "More" shows it (remembered).
    var keysOn = false; try { keysOn = localStorage.getItem('vm.keys-row') === '1'; } catch (e) {}
    var applyKeys = function () { $('hintKeys').hidden = !keysOn; $('btnKeys').setAttribute('aria-pressed', String(keysOn)); };
    applyKeys();
    $('btnKeys').addEventListener('click', function () { keysOn = !keysOn; try { localStorage.setItem('vm.keys-row', keysOn ? '1' : '0'); } catch (e) {} applyKeys(); });

    $('btnShuffle').addEventListener('click', function () {
      shuffle(state.roundQueue);
      if (window.VMMotion) updateNextPreview();
      toast(tr('toast.shuffled'), 'ok', 1400);
      renderStats();
    });

    $('btnDirCycle').addEventListener('click', function () {
      var order = ['mixed', 'fwd', 'rev'];
      var next = order[(order.indexOf(state.cfg.dir) + 1) % order.length];
      setDir(next); saveCfg();
      if (window.VMMotion) { state.previewId = null; updateNextPreview(); }
      toast(tr('toast.dir', { d: tr('dir.' + next) }), 'ok', 1800);
    });

    /* Summary and tools buttons */
    $('btnContinue').addEventListener('click', hideSummary);
    $('btnNewSet').addEventListener('click', startNewSet);
    $('btnNextBatch').addEventListener('click', function () { var d = state.paceDeck && library.decks[state.paceDeck]; startNewSet(); if (d) practiceDeck(d, 'more'); });
    var btnNewSetTrain = $('btnNewSetTrain');
    if (btnNewSetTrain) {
      btnNewSetTrain.addEventListener('click', startNewSet);
    }
    $('btnCopyStats').addEventListener('click', async function () {
      if (await copyText(statsText())) toast(tr('toast.statsCopied'), 'ok');
      else toast(tr('toast.copyFail'), 'err');
    });

    /* Global keyboard shortcuts */
    document.addEventListener('keydown', function (e) {
      // Alt+X swaps languages on the setup screen, even while typing the word list.
      if (L && e.altKey && e.code === 'KeyX' && $('screen-setup').classList.contains('active')) { e.preventDefault(); swapLanguages(); return; }
      if (!$('onboarding').hidden || !$('accountDialog').hidden) return;
      if (!$('deckPicker').hidden) {
        if (e.key === 'Escape') { e.preventDefault(); confirmPicker(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); pickerMove(1); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); pickerMove(-1); }
        else if (e.key === 'Tab') trapIn($('deckPicker'), e);
        return;
      }
      if (!$('deckDialog').hidden) { if (e.key === 'Escape') { e.preventDefault(); closeDeckDialog(); } return; }
      if (!$('sessionDialog').hidden) { if (e.key === 'Escape') { e.preventDefault(); closeSessionSettings(); } return; }
      if (!$('hwInvite').hidden) { if (e.key === 'Escape') { e.preventDefault(); closeHomework(); } else if (e.key === 'Tab') trapIn($('hwInvite'), e); return; }
      if (!$('shareDialog').hidden || !$('sharePreview').hidden || !$('displayDialog').hidden) {
        if (e.key === 'Escape') { e.preventDefault(); if (!$('displayDialog').hidden) closeDisplay(); else if (!$('shareDialog').hidden) closeShare(); else closePreview(); }
        return;
      }
      if (games && games.active()) return;
      if (e.target.matches('input,textarea,select')) return;
      var k = e.key;
      // Space / Enter on a focused speaker button presses that button, not the card.
      if ((k === ' ' || k === 'Enter') && e.target.closest && e.target.closest('.speak-btn')) return;
      if (L && answerLocked) return;
      if (L && !$('answerFeedback').hidden && k === 'Enter') { e.preventDefault(); $('btnNextAnswer').click(); return; }
      if (isTyping() && $('screen-train').classList.contains('active') && $('summary').hidden) {
        if (k === 'Escape') showSummary();
        else if (k === 'u' || k === 'U' || k === 'г' || k === 'Г') undoAnswer();
        return;
      }

      if ($('screen-train').classList.contains('active') && $('summary').hidden) {
        if (k === ' ' || k === 'Enter' || k === 'ArrowDown') {
          e.preventDefault();
          pulseHint(0);
          if (k === ' ') toggleCard();
          else state.revealed ? answer(true) : reveal();
        } else if (k === '1' || k === 'ArrowLeft') {
          e.preventDefault();
          pulseHint(1);
          state.revealed ? answer(false) : reveal();
        } else if (k === '2' || k === 'ArrowRight') {
          e.preventDefault();
          pulseHint(2);
          answer(true);
        } else if (L && (k === '3' || k === '4')) {
          e.preventDefault();
          if (state.revealed) answer(true, k === '3' ? 'hard' : 'easy'); else reveal();
        } else if (k === 's' || k === 'S' || k === 'ы' || k === 'Ы') {
          e.preventDefault();
          pulseHint(3);
          speakCurrent();
        } else if (L && (k === 'h' || k === 'H' || k === 'р' || k === 'Р')) {
          e.preventDefault();
          pulseHint(5);
          showHint();
        } else if (L && (k === 'u' || k === 'U' || k === 'г' || k === 'Г' || ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ'))) {
          e.preventDefault();
          pulseHint(6);
          undoAnswer();
        } else if (k === 'm' || k === 'M' || k === 'ь' || k === 'Ь') {
          e.preventDefault();
          toggleSound();
        } else if (k === 'Escape') {
          e.preventDefault();
          pulseHint(4);
          showSummary();
        }
      } else if (!$('summary').hidden && k === 'Escape') {
        hideSummary();
      } else if (L && (k === 'u' || k === 'U' || k === 'г' || k === 'Г') && runLibraryUndo()) {
        e.preventDefault();
      }
    });

    window.addEventListener('popstate', function () {
      if ($('screen-train').classList.contains('active')) {
        showSummary();
      }
    });

    // Step-by-step introduction: someone who has practised before starts with every section open.
    if (window.VMTips) {
      var practised = Object.keys(library.decks).some(function (k) { return library.decks[k].cards.some(function (c) { return c.reps > 0 || c.due; }); });
      window.VMTips.init({ experienced: practised });
      if (I18N && I18N.onChange) I18N.onChange(function () { window.VMTips.refresh(); });
    }
  }

  function setDir(dir) {
    state.cfg.dir = dir;
    document.querySelectorAll('#dirSeg button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.dir === dir);
    });
    saveCfg();
  }

  var statTimer = null;
  // The main button says what it will do: practise the chosen deck when the box is empty, build cards when it is not.
  function updateStartLabel() {
    var label = $('btnStartLabel'); if (!label) return;
    var d = L && activeDeck(), empty = !parseInput($('input').value).items.length;
    var deckMode = Boolean(empty && d && d.cards.length);
    label.textContent = tr(deckMode ? 'setup.startDeck' : 'setup.start');
    $('btnStart').classList.toggle('is-deck', deckMode);
    var note = $('startDeckNote');
    if (note) { note.hidden = !deckMode; if (deckMode) note.textContent = tr('setup.startDeckNote', { n: deckLabel(d) }); }
  }
  function updateInputStat(silent) {
    updateStartLabel();
    clearTimeout(statTimer);
    var applyStats = function () {
      var val = $('input').value;
      var p = parseInput(val);
      $('inputStat').textContent = trn('words.count', p.items.length) + (p.dropped ? tr('words.dropped', { n: p.dropped }) : '');

      // Legacy auto-detection is retained for old embeds, not explicit language selectors.
      if (L) return;
      // Smart target language switch on Cyrillic/Latin script detection
      var scr = detectScript(val);
      var sel = $('targetLang');
      if (scr === 'ru' && state.cfg.target === 'ru') {
        state.cfg.target = 'en';
        if (sel) sel.value = 'en';
        saveCfg();
        if (!silent) toast('Обнаружен русский текст → переводим на English', 'ok', 1800);
      } else if (scr === 'en' && state.cfg.target === 'en') {
        state.cfg.target = 'ru';
        if (sel) sel.value = 'ru';
        saveCfg();
        if (!silent) toast('Обнаружен английский текст → переводим на Русский', 'ok', 1800);
      }
    };
    if (silent) {
      applyStats();
    } else {
      statTimer = setTimeout(applyStats, 180);
    }
  }


  // v2.46: data-ready ends the loading bar and unlocks the page (set even if start-up hit an error)
  document.addEventListener('DOMContentLoaded', function () { try { init(); } finally { if (document.documentElement) document.documentElement.dataset.ready = '1'; } });
})();
