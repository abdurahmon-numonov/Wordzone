// v2.64 winter snowfall: only in season, few flakes, small and slow
const assert = require('assert');
const S = require('../snow.js');
assert(S.inSeason(new Date(2026, 11, 6)) && S.inSeason(new Date(2027, 0, 15)) && S.inSeason(new Date(2027, 1, 28)), 'December–February');
assert(!S.inSeason(new Date(2027, 2, 1)) && !S.inSeason(new Date(2026, 10, 30)) && !S.inSeason(new Date(2026, 6, 1)), 'not in spring, summer or autumn');
assert.equal(S.flakeCount(390, 844), 13, 'a phone gets a handful');
assert.equal(S.flakeCount(1440, 900), 50, 'a laptop gets more, still sparse');
assert.equal(S.flakeCount(5000, 3000), 55, 'never a blizzard');
assert.equal(S.flakeCount(200, 200), 10);
let r = 0; const rnd = () => (r = (r * 9301 + 49297) % 233280) / 233280;
for (let i = 0; i < 500; i++) {
  const f = S.makeFlake(390, 844, rnd, i % 2 === 0);
  assert(f.r >= 0.9 && f.r <= 3, 'small flakes');
  assert(f.vy >= 10 && f.vy <= 40, 'slow: ' + f.vy);
  assert(f.a >= 0.35 && f.a <= 0.8, 'soft');
  if (i % 2 === 0) assert(f.y < 0, 'new flakes start above the screen');
}
console.log('✓ Snow: December–February only, 10–55 small slow flakes');
