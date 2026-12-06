/* Wordzone v2.64 — a quiet winter snowfall (December – February).
   A fixed canvas over the page that never takes a click. Few, small, slow flakes; soft blue-grey on light themes,
   white on dark ones. It stays away where it could distract: during a training session, in the games and in the
   lexical test, with reduced motion, and while the tab is hidden. The «Снег» switch in Settings turns it off. */
(function () {
  'use strict';
  var KEY = 'vm.snow';
  // in season only: December, January, February
  function inSeason(d) { var m = (d || new Date()).getMonth(); return m === 11 || m === 0 || m === 1; }
  function wanted() { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } }
  function setWanted(on) { try { if (on) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch (e) {} }

  // pure helpers (tested in test/snow.js)
  function flakeCount(w, h) { return Math.max(10, Math.min(55, Math.round((w * h) / 26000))); }
  function makeFlake(w, h, rnd, top) {
    var r = 0.9 + rnd() * 2.1;
    return { x: rnd() * w, y: top ? -10 - rnd() * h * 0.3 : rnd() * h, r: r,
      vy: 10 + r * 7 + rnd() * 8,          // bigger flakes fall a little faster (12–35 px/s)
      sway: 6 + rnd() * 14, phase: rnd() * Math.PI * 2, freq: 0.3 + rnd() * 0.5,
      a: 0.35 + rnd() * 0.45 };
  }
  var api = { inSeason: inSeason, flakeCount: flakeCount, makeFlake: makeFlake };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.VMSnow = api;
  if (!inSeason()) return;

  var canvas, ctx, flakes = [], W = 0, H = 0, dpr = 1, raf = 0, last = 0, fade = 0, t = 0;
  // where snow would get in the way of learning
  var QUIET = '#screen-train.active, #screen-test.active, #soarStage:not([hidden]), #sliceStage:not([hidden]), .arcade-stage:not([hidden])';
  function calm() { return document.documentElement.dataset.motion === 'off'; }
  function quiet() { return Boolean(document.querySelector(QUIET)); }
  function dark() { return document.documentElement.dataset.theme === 'dark'; }

  function size() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = flakeCount(W, H);
    while (flakes.length < n) flakes.push(makeFlake(W, H, Math.random, false));
    flakes.length = n;
  }
  function frame(now) {
    raf = 0;
    if (!canvas) return;
    var dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; t += dt;
    // fade in and out instead of popping
    var show = wanted() && !calm() && !quiet() && !document.hidden;
    fade = Math.max(0, Math.min(1, fade + (show ? dt : -dt * 2)));
    ctx.clearRect(0, 0, W, H);
    if (fade > 0) {
      // a white flake reads as snow on dark surfaces; on light ones it gets a thin cool-blue rim so it still shows
      var light = !dark();
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = 'rgba(110,140,185,0.7)'; ctx.lineWidth = 0.9;
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy * dt;
        var x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;
        if (f.y - f.r > H) { flakes[i] = makeFlake(W, H, Math.random, true); continue; }
        ctx.globalAlpha = f.a * fade * (light ? 0.95 : 0.85);
        ctx.beginPath(); ctx.arc(x, f.y, f.r, 0, 6.2832); ctx.fill();
        if (light) ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    if (fade > 0 || show) raf = requestAnimationFrame(frame);
    else last = 0; // fully hidden: stop drawing until something changes
  }
  function wake() { if (!raf && canvas) raf = requestAnimationFrame(frame); }

  function mount() {
    canvas = document.createElement('canvas');
    canvas.className = 'snowfall'; canvas.setAttribute('aria-hidden', 'true');
    document.body.appendChild(canvas);
    ctx = canvas.getContext('2d');
    if (!ctx) { canvas.remove(); canvas = null; return; }
    size();
    window.addEventListener('resize', function () { size(); wake(); });
    document.addEventListener('visibilitychange', wake);
    document.addEventListener('click', function () { setTimeout(wake, 50); }, true); // screens change on clicks…
    document.addEventListener('keydown', function () { setTimeout(wake, 50); }, true);
    setInterval(wake, 2000);                                                           // …and on their own (a session ends)
    window.addEventListener('hashchange', wake);
    new MutationObserver(wake).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion', 'data-theme'] });
    wireSwitch();
    wake();
  }
  // Settings → «Снег»: shown in season only
  function wireSwitch() {
    var b = document.getElementById('btnSnow');
    if (!b) return;
    b.hidden = false;
    var sync = function () { b.setAttribute('aria-pressed', String(wanted())); b.classList.toggle('active', wanted()); };
    b.addEventListener('click', function () { setWanted(!wanted()); sync(); wake(); });
    sync();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
