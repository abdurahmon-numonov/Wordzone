/* Real-browser regression: npm run test:browser (npx playwright install chromium). */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const root = path.resolve(__dirname, '..');
const vercelHeaders = require('../tools/vercel-headers.js');
const output = process.env.VM_SCREENSHOTS || path.join(os.tmpdir(), 'opencode', 'wordzone-screenshots');
fs.mkdirSync(output, { recursive: true });
const mime = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.mp4':'video/mp4','.woff2':'font/woff2','.json':'application/json','.png':'image/png'};
const server = http.createServer((req,res) => {
  vercelHeaders.apply(res, req.url.split('?')[0]); // run under the production CSP
  if (req.url === '/api/ai') { res.setHeader('Content-Type','application/json'); res.end('{"status":"ok","serverKeyConfigured":false}'); return; }
  const file = path.resolve(root, '.' + decodeURIComponent(req.url === '/' ? '/index.html' : req.url.split('?')[0]));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err,data) => { if(err){res.writeHead(404);res.end();return;}res.setHeader('Content-Type',mime[path.extname(file)] || 'application/octet-stream');res.end(data); });
});
let browser;
const run = require('./harness.js')('test/browser.js', { deadlineMs: 240000 });
run.server(server);
// v2.47: some home controls sit behind "No words at hand?" or the Settings menu.
async function reveal(pg, sel) {
  await pg.evaluate(s => {
    const el = document.querySelector(s); if (!el) return;
    const det = el.closest('details'); if (det && !det.open) det.open = true;
    const menu = el.closest('#themeMenu'); if (menu && menu.hidden) document.getElementById('btnTheme').click();
  }, sel);
}

(async () => {
  await new Promise(r => server.listen(0,'127.0.0.1',r));
  browser = run.browser(await chromium.launch({headless:true}));
  const page = await browser.newPage({viewport:{width:1440,height:1100},reducedMotion:'reduce',locale:'ru-RU'}); // the checks below read Russian texts
  const errors = []; page.on('pageerror',e=>errors.push(e.message));
  const csp = []; const watchCsp = pg => pg.on('console', m => { if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text().slice(0,200)); });
  watchCsp(page);
  await page.addInitScript(()=>{try{localStorage.setItem('vm.onboarded','1');sessionStorage.setItem('vm.deck-picked','1')}catch(e){}});
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.locator('#sourceLang option').first().waitFor({state:'attached'});
  assert.match(await page.title(), /^Wordzone — /, 'the title is set (its words follow the interface language)');
  assert.equal(await page.locator('.bg, canvas#fx, .spot').count(),0,'no ambient background layers');
  await page.screenshot({path:path.join(output,'01-desktop.png'),fullPage:true});
  await page.evaluate(()=>document.getElementById('btnDemo').click()); // v2.57.4: the demo button is hidden
  await page.locator('#screen-train.active').waitFor();
  await page.click('#btnReveal');
  assert(await page.locator('#card').evaluate(el=>el.classList.contains('flipped')));
  await page.click('#btnKnew2');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#stKnown').innerText(),'1');
  await page.click('#navLibrary');
  await page.locator('.deck-item').waitFor();
  assert.match(await page.locator('#streakCount').innerText(),/^1 /);
  await page.screenshot({path:path.join(output,'02-library.png'),fullPage:true});
  const downloadPromise = page.waitForEvent('download');
  await page.click('#btnExportLibrary');
  const download = await downloadPromise;
  const backup = JSON.parse(fs.readFileSync(await download.path(),'utf8'));
  assert.equal(backup.version,2);
  assert(!JSON.stringify(backup).includes('apiKey'));
  page.once('dialog',d=>d.accept());
  await page.locator('#importLibrary').setInputFiles({name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await page.waitForFunction(()=>document.querySelector('#toast').textContent.includes('Библиотека восстановлена'));
  assert.equal(await page.locator('.deck-item').count(),1);
  await page.click('#navStudy');
  await page.click('#btnTheme'); await page.click('#btnPrefsTraining'); // v2.57.4: Training mode lives in Settings
  await page.click('#modeSeg [data-mode="typing"]');
  await page.click('#dirSeg [data-dir="fwd"]');
  await page.click('#btnSessionClose');
  await page.click('#navLibrary');
  await page.click('[data-act="practice"]');
  await page.locator('#typedAnswer').waitFor({state:'visible'});
  await page.fill('#typedAnswer','точно неправильный ответ');
  await page.click('#typingForm button[type="submit"]');
  await page.locator('#answerFeedback').waitFor({state:'visible'});
  assert.match(await page.locator('#answerFeedbackText').innerText(),/Правильный ответ/);
  await page.click('#btnNextAnswer');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#stForgot').innerText(),'1');
  const expected = await page.locator('#cardTrans').innerText();
  await page.fill('#typedAnswer',expected);
  await page.click('#typingForm button[type="submit"]');
  assert.match(await page.locator('#answerFeedbackText').innerText(),/^Верно/);
  await page.click('#btnNextAnswer');
  await page.waitForTimeout(300);
  assert.equal(await page.locator('#stKnown').innerText(),'1');
  await page.click('#navTest');
  await page.click('[data-game="quiz"]'); // v2.57.5: the test is a tile
  for(let i=0;i<5;i++) {
    await page.locator('.quiz-option').first().click();
    assert.equal(await page.locator('.quiz-option.correct').count(),1);
    await page.click('#btnQuizNext');
  }
  assert.equal(await page.locator('#quizProgress').innerText(),'ТЕСТ ЗАВЕРШЁН');
  await page.reload();
  await page.click('#navLibrary');
  assert.equal(await page.locator('.deck-item').count(),1);
  assert.match(await page.locator('#streakCount').innerText(),/^1 /);
  await page.click('#btnTheme');
  await page.click('label:has(input[name="themePick"][value="dark"])');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
  await page.screenshot({path:path.join(output,'03-dark.png'),fullPage:true});
  await page.click('#btnTheme');
  await page.click('label:has(input[name="themePick"][value="light"])');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:390,height:844});
  await page.click('#tabMore'); await page.locator('body.side-open').waitFor(); await page.waitForTimeout(300); await page.click('#navStudy'); // phones: the sidebar is a drawer
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), 'mobile horizontal overflow');
  await page.screenshot({path:path.join(output,'04-mobile.png'),fullPage:true});
  // Motion is a real EffectCraft export, used in actual learning flows.
  const motionPage = await browser.newPage({viewport:{width:1100,height:900},reducedMotion:'no-preference',locale:'ru-RU'});
  motionPage.on('pageerror',e=>errors.push(e.message));
  watchCsp(motionPage);
  await motionPage.addInitScript(()=>{try{localStorage.setItem('vm.onboarded','1');sessionStorage.setItem('vm.deck-picked','1')}catch(e){}});
  await motionPage.goto('http://127.0.0.1:' + server.address().port);
  await motionPage.waitForFunction(()=>window.VMMotion);
  // lottie is lazy: not on the startup path, fetched once a session starts.
  assert.equal(await motionPage.evaluate(()=>!!window.lottie),false,'lottie must not load with the page');
  // Initial choreography must be finite and cancel cleanly during rapid navigation.
  assert(await motionPage.evaluate(()=>{window.VMMotion.screen('screen-setup'); return document.getAnimations().some(a=>a.effect.getTiming().duration > 0);}));
  // v2.57.3: the newcomer banner (and its card flip) is gone from the words screen
  await motionPage.evaluate(()=>{const i=document.getElementById('dailyGoal'); i.value='1'; i.dispatchEvent(new Event('input',{bubbles:true})); i.dispatchEvent(new Event('change',{bubbles:true}));}); // v2.57.1: the field is hidden, the goal still counts
  await motionPage.evaluate(()=>document.getElementById('btnDemo').click());
  await motionPage.waitForFunction(()=>window.lottie && window.VM_EDITORIAL_MOTION);
  assert.equal(await motionPage.evaluate(()=>window.VM_EDITORIAL_MOTION.nm),'EditorialAchievement');
  await motionPage.waitForTimeout(800);
  const cardBox = await motionPage.locator('#card').boundingBox();
  await motionPage.mouse.move(cardBox.x+cardBox.width*.85,cardBox.y+cardBox.height*.2);
  await motionPage.waitForTimeout(350);
  assert(await motionPage.locator('.card-tilt').evaluate(el=>Math.abs(new DOMMatrixReadOnly(getComputedStyle(el).transform).m13)>.03),'pointer must tilt the card');
  await motionPage.click('#btnReveal');
  await motionPage.waitForTimeout(180);
  assert(await motionPage.locator('#cardInner').evaluate(el=>Math.abs(new DOMMatrixReadOnly(getComputedStyle(el).transform).m13)>.2),'flashcard must have a real intermediate 3D turn');
  await motionPage.screenshot({path:path.join(output,'08-card-mid-flip.png'),fullPage:true});
  const departingWord = await motionPage.locator('#cardWord').innerText();
  const incomingWord = await motionPage.locator('#nextCardWord').innerText();
  await motionPage.click('#btnKnew2');
  await motionPage.waitForTimeout(240);
  assert.equal(await motionPage.locator('#cardWord').innerText(),departingWord,'answer may not be replaced before the flip/departure completes');
  assert(await motionPage.locator('#card').evaluate(el=>el.classList.contains('flipped')),'keep answer side during departure');
  await motionPage.waitForTimeout(550);
  await motionPage.screenshot({path:path.join(output,'09-card-departure.png'),fullPage:true});
  await motionPage.locator('#goalCelebration').waitFor({state:'visible'});
  await motionPage.locator('#goalMotion svg').waitFor({state:'attached'});
  await motionPage.waitForTimeout(1500);
  assert.equal(await motionPage.locator('#cardWord').innerText(),incomingWord,'the visible incoming face must become the actual next card');
  assert.equal(await motionPage.locator('#card').evaluate(el=>getComputedStyle(el).opacity),'1','handoff must not replay a fade-in');
  await motionPage.screenshot({path:path.join(output,'05-goal-motion.png'),fullPage:true});
  await motionPage.click('#closeGoalMotion');
  await motionPage.click('#btnExit');
  await motionPage.locator('#summaryMotion svg').waitFor({state:'attached'});
  await motionPage.waitForTimeout(1800);
  await motionPage.screenshot({path:path.join(output,'06-summary-motion.png'),fullPage:true});
  assert(await motionPage.locator('#summaryMotion path').count() > 0);
  await motionPage.click('#btnContinue');
  await motionPage.click('#btnReveal');
  await motionPage.waitForTimeout(1000);
  await motionPage.locator('#card').click();
  await motionPage.waitForTimeout(1000);
  assert.equal(await motionPage.locator('#card').evaluate(el=>el.classList.contains('flipped')),false,'click must also turn the card back');
  await motionPage.locator('#card').press('Space');
  await motionPage.waitForTimeout(1000);
  assert(await motionPage.locator('#card').evaluate(el=>el.classList.contains('flipped')),'Space turns to answer without grading it');
  assert.equal(await motionPage.locator('#stKnown').innerText(),'1');
  const repeatedWord = await motionPage.locator('#cardWord').innerText();
  const repeatNext = await motionPage.locator('#nextCardWord').innerText();
  const swipeBox = await motionPage.locator('#card').boundingBox();
  await motionPage.mouse.move(swipeBox.x+swipeBox.width*.5,swipeBox.y+swipeBox.height*.5);
  await motionPage.mouse.down();
  await motionPage.mouse.move(swipeBox.x+swipeBox.width*.5-180,swipeBox.y+swipeBox.height*.5,{steps:8});
  await motionPage.waitForTimeout(40);
  assert(await motionPage.locator('#card').evaluate(el=>new DOMMatrixReadOnly(getComputedStyle(el).transform).m41 < -100),'card follows the drag before release');
  await motionPage.screenshot({path:path.join(output,'11-live-swipe.png'),fullPage:true});
  await motionPage.mouse.up();
  await motionPage.waitForTimeout(160);
  assert.equal(await motionPage.locator('#cardWord').innerText(),repeatedWord);
  assert.equal(await motionPage.locator('#nextCardWord').innerText(),repeatNext);
  assert(await motionPage.locator('.sheet-near').evaluate(el=>el.getAnimations().some(a=>a.playState==='running')),'next face rises while the outgoing face is still moving');
  assert(await motionPage.locator('.sheet-near').evaluate(el=>el.getAnimations().every(a=>a.effect.getKeyframes().every(f=>Object.keys(f).every(k=>['offset','computedOffset','easing','composite','transform','opacity'].includes(k))))),'swap animates compositor properties only');
  await motionPage.screenshot({path:path.join(output,'10-card-return.png'),fullPage:true});
  await motionPage.waitForTimeout(550);
  assert.equal(await motionPage.locator('#cardWord').innerText(),repeatNext);
  assert.equal(await motionPage.locator('#stForgot').innerText(),'1','swipe grades exactly once');
  assert.equal(await motionPage.locator('.sparkle, .float-label').count(),0,'no hidden particles are allocated per answer');
  assert.equal(await motionPage.locator('.deck-stage.is-swapping').count(),0,'temporary compositor hint must be released');
  await motionPage.click('#btnReveal'); await motionPage.waitForTimeout(700);
  const rightBox = await motionPage.locator('#card').boundingBox();
  await motionPage.mouse.move(rightBox.x+rightBox.width*.5,rightBox.y+rightBox.height*.5);
  await motionPage.mouse.down();
  await motionPage.mouse.move(rightBox.x+rightBox.width*.5+180,rightBox.y+rightBox.height*.5,{steps:8});
  await motionPage.mouse.up();
  await motionPage.waitForTimeout(650);
  assert.equal(await motionPage.locator('#stKnown').innerText(),'2','right swipe learns exactly one card');
  await motionPage.click('#btnReveal'); await motionPage.waitForTimeout(700);
  const shortBox=await motionPage.locator('#card').boundingBox();
  await motionPage.mouse.move(shortBox.x+shortBox.width*.5,shortBox.y+shortBox.height*.5);
  await motionPage.mouse.down();
  await motionPage.mouse.move(shortBox.x+shortBox.width*.5+35,shortBox.y+shortBox.height*.5,{steps:4});
  await motionPage.mouse.up(); await motionPage.waitForTimeout(280);
  assert.equal(await motionPage.locator('#stKnown').innerText(),'2','short drag must not grade');
  assert(await motionPage.locator('#card').evaluate(el=>el.classList.contains('flipped')),'cancelled drag must not trigger a click/flip');
  await motionPage.click('#btnExit');
  await motionPage.emulateMedia({reducedMotion:'reduce'});
  await motionPage.click('#btnContinue');
  await motionPage.click('#btnExit');
  // Live preference changes settle the Lottie to a complete, static illustration.
  await motionPage.waitForTimeout(80);
  assert.equal(await motionPage.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
  await motionPage.click('#btnNewSet');
  assert.equal(await motionPage.locator('html').getAttribute('data-motion'),'off');
  await reveal(motionPage, '#btnMotion');
  await motionPage.click('#btnMotion');
  assert.equal(await motionPage.locator('html').getAttribute('data-motion'),'on');
  await reveal(motionPage, '#btnMotion');
  await motionPage.click('#btnMotion');
  assert.equal(await motionPage.locator('html').getAttribute('data-motion'),'off');
  assert.equal(await motionPage.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running').length),0);
  await motionPage.setViewportSize({width:390,height:844});
  assert(await motionPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await reveal(motionPage, '#btnMotion');
  await motionPage.click('#btnMotion');
  await motionPage.keyboard.press('Escape'); // close Settings
  await motionPage.evaluate(()=>document.getElementById('navStudy').click()); // a finished session leads Home now
  await motionPage.locator('#screen-setup.active').waitFor(); await motionPage.waitForTimeout(400);
  await motionPage.fill('#input','apple - яблоко\nbook - книга');
  await motionPage.click('#btnStart');
  await motionPage.locator('#screen-train.active').waitFor();
  await motionPage.waitForFunction(()=>document.querySelector('#topPill').textContent==='2 карточки');
  for (let i=0;i<2;i++) {
    const next = await motionPage.locator('#nextCardWord').innerText();
    await motionPage.click('#btnReveal'); await motionPage.waitForTimeout(700);
    await motionPage.click('#btnKnew2'); await motionPage.waitForTimeout(550);
    assert.equal(await motionPage.locator('#cardWord').innerText(),next,'preview identity persists across the round boundary');
    assert.equal(await motionPage.locator('#card').evaluate(el=>getComputedStyle(el).opacity),'1');
  }
  assert.equal(await motionPage.locator('#stRound').innerText(),'2');
  await motionPage.click('#btnReveal');
  await motionPage.waitForFunction(()=>{ const c=document.getElementById('card'); return c.dataset.revealed==='true' && c.dataset.phase==='ready'; });
  await motionPage.waitForTimeout(900); // let the flip and the previous answer settle
  await motionPage.locator('#card').scrollIntoViewIfNeeded();
  const touchBox=await motionPage.locator('#card').boundingBox();
  const cdp=await motionPage.context().newCDPSession(motionPage);
  await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
  // start on the card face, away from its buttons (touch adjustment snaps a nearby tap onto a button)
  const [tx,ty]=await motionPage.evaluate(b=>{ for(const fy of [.5,.4,.6,.3,.7,.2,.8]) for(const fx of [.6,.4,.7,.3]){ const x=b.x+b.width*fx,y=b.y+b.height*fy,el=document.elementFromPoint(x,y); const near=[...document.querySelectorAll('#card button,#card a')].some(n=>{const r=n.getBoundingClientRect(); return r.width&&x>r.left-32&&x<r.right+32&&y>r.top-32&&y<r.bottom+32;}); if(el&&el.closest('#card')&&!near) return [x,y]; } return [b.x+b.width*.6,b.y+b.height*.5]; },touchBox);
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:tx,y:ty}]});
  for(let i=1;i<=6;i++) await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:tx-i*20,y:ty}]});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await motionPage.waitForFunction(()=>document.getElementById('stForgot').textContent!=='0',null,{timeout:3000}).catch(()=>{});
  await motionPage.waitForTimeout(300);
  assert.equal(await motionPage.locator('#stForgot').innerText(),'1','real touch swipe grades once on mobile');
  assert(await motionPage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await cdp.detach();
  await motionPage.click('#btnReveal'); await motionPage.waitForTimeout(700);
  await motionPage.click('#btnKnew2');
  await motionPage.evaluate(()=>document.getElementById('navStudy').click()); // the phone tab bar is hidden during practice
  await motionPage.waitForTimeout(600);
  assert.equal(await motionPage.locator('#screen-setup.active').count(),1,'navigation cancels a pending handoff');
  assert.equal(await motionPage.locator('.deck-stage.is-swapping').count(),0);
  await motionPage.close();
  assert.deepEqual(errors,[],'uncaught browser errors');
  assert.deepEqual(csp,[],'no CSP violations with lottie, 3D motion and fonts');
  console.log('✓ Browser: learning, seamless simultaneous swap, preview identity/round boundary, mouse + mobile touch swipes, compositor-only frames, EffectCraft, reduced-motion');
  console.log('Screenshots: ' + output);
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>run.finish());
