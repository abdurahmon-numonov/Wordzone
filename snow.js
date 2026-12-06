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
  // Real snow has depth: most flakes are far away (tiny, slow, faint), a few drift close (bigger, softer, faster).
  function flakeCount(w, h) { return Math.max(30, Math.min(140, Math.round((w * h) / 9000))); }
  function makeFlake(w, h, rnd, top) {
    var z = Math.pow(rnd(), 1.8);          // depth 0 (far) … 1 (near); far flakes are the many
    var r = 0.6 + z * z * 4.4;             // 0.6 … 5 px
    return { x: rnd() * w, y: top ? -12 - rnd() * h * 0.25 : rnd() * h, z: z, r: r,
      vy: 12 + z * 42 + rnd() * 6,         // 12 … 60 px/s: near flakes pass faster (parallax)
      sway: 6 + z * 18 + rnd() * 6, phase: rnd() * Math.PI * 2, freq: 0.25 + rnd() * 0.55,
      a: 0.45 + z * 0.5 };
  }
  var api = { inSeason: inSeason, flakeCount: flakeCount, makeFlake: makeFlake };
  if (typeof module !== 'undefined' && module.exports) { module.exports = api; return; }
  window.VMSnow = api;
  if (!inSeason()) return;

  var canvas, ctx, flakes = [], W = 0, H = 0, dpr = 1, raf = 0, last = 0, fade = 0, t = 0, sprites = {};
  // A soft round flake, drawn once per size and reused: bright core, feathered edge. On light themes a faint
  // cool shadow sits under it, the way snow shows against a pale sky.
  function sprite(r, light) {
    var key = (light ? 'l' : 'd') + Math.round(r * 2);
    if (sprites[key]) return sprites[key];
    var pad = light ? 3 : 1, R = Math.ceil((r + pad) * dpr), c = document.createElement('canvas');
    c.width = c.height = R * 2;
    var g = c.getContext('2d'), cx = R, rr = r * dpr;
    if (light) {
      var sh = g.createRadialGradient(cx, cx + 0.6 * dpr, 0, cx, cx + 0.6 * dpr, rr + pad * dpr);
      sh.addColorStop(0, 'rgba(70,95,130,0.42)'); sh.addColorStop(1, 'rgba(70,95,130,0)');
      g.fillStyle = sh; g.beginPath(); g.arc(cx, cx + 0.6 * dpr, rr + pad * dpr, 0, 6.2832); g.fill();
    }
    var fl = g.createRadialGradient(cx, cx, 0, cx, cx, rr);
    fl.addColorStop(0, 'rgba(255,255,255,1)'); fl.addColorStop(0.45, 'rgba(255,255,255,0.92)'); fl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fl; g.beginPath(); g.arc(cx, cx, rr, 0, 6.2832); g.fill();
    return (sprites[key] = { c: c, half: R / dpr });
  }
  // a slow breeze that changes direction now and then
  function wind(time) { return Math.sin(time * 0.07) * 14 + Math.sin(time * 0.23 + 1.3) * 7; }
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
    sprites = {};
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
      var light = !dark(), breeze = wind(t);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.vy * dt;
        f.x += breeze * (0.35 + f.z) * dt;                      // near flakes feel the wind more
        if (f.x < -20) f.x += W + 40; else if (f.x > W + 20) f.x -= W + 40;
        var x = f.x + Math.sin(t * f.freq + f.phase) * f.sway;  // the gentle side-to-side tumble
        if (f.y - f.r > H) { flakes[i] = makeFlake(W, H, Math.random, true); continue; }
        var sp = sprite(f.r, light);
        ctx.globalAlpha = f.a * fade;
        ctx.drawImage(sp.c, x - sp.half, f.y - sp.half, sp.half * 2, sp.half * 2);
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
