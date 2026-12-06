// v2.64 winter snowfall: only in season, few flakes, small and slow
const assert = require('assert');
const S = require('../snow.js');
assert(S.inSeason(new Date(2026, 11, 6)) && S.inSeason(new Date(2027, 0, 15)) && S.inSeason(new Date(2027, 1, 28)), 'December–February');
assert(!S.inSeason(new Date(2027, 2, 1)) && !S.inSeason(new Date(2026, 10, 30)) && !S.inSeason(new Date(2026, 6, 1)), 'not in spring, summer or autumn');
assert.equal(S.flakeCount(390, 844), 37, 'a phone: mostly tiny far flakes');
assert.equal(S.flakeCount(1440, 900), 140, 'a laptop gets more');
assert.equal(S.flakeCount(5000, 3000), 140, 'never a blizzard');
assert.equal(S.flakeCount(200, 200), 30);
let r = 0; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
let far = 0;
for (let i = 0; i < 500; i++) {
  const f = S.makeFlake(390, 844, rnd, i % 2 === 0);
  assert(f.r >= 0.6 && f.r <= 5, 'flake size');
  assert(f.vy >= 12 && f.vy <= 60, 'slow: ' + f.vy);
  assert(f.a >= 0.45 && f.a <= 0.95, 'soft');
  if (i > 0 && f.z > 0) assert.equal(f.r > 2.5, f.z > Math.sqrt((2.5 - 0.6) / 4.4), 'nearer is bigger');
  if (f.z < 0.3) far++;
  if (i % 2 === 0) assert(f.y < 0, 'new flakes start above the screen');
}
assert(far > 200, 'about half of the flakes are far away (tiny): ' + far);
{ let n = 0, crystals = 0; for (let i = 0; i < 2000; i++) { const f = S.makeFlake(390, 844, Math.random, false); n++; if (f.crystal) { crystals++; assert(f.r >= 2.6 && [0, 1, 2].includes(f.kind)); } }
  assert(crystals > 0.1 * n && crystals < 0.3 * n, 'only near flakes show a crystal shape: ' + crystals); }
console.log('✓ Snow: December–February only, 30–140 flakes with depth (most far and tiny, a few near with a six-armed shape), slow');
