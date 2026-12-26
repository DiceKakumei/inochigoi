// 20人（ホスト1+参加者19）が本物のFirebaseに同時につなぎ、1ラウンドを通す
import { chromium } from 'playwright'; import assert from 'node:assert/strict'; import { createServer } from 'node:http'; import { readFileSync } from 'node:fs';
const srv = createServer((q, s) => { s.setHeader('content-type', 'text/html; charset=utf-8'); s.end(readFileSync('index.html')); }).listen(8000);
const URL_ = 'http://localhost:8000/', N = 19, code = 'L' + Math.random().toString(36).slice(2, 10).toUpperCase(), T = { timeout: 30000 }, errs = [], ms = [];
const b = await chromium.launch(), ok = (t) => console.log('OK', t);
const page = async () => { const p = await (await b.newContext({ viewport: { width: 1000, height: 800 } })).newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(() => { window.rx = 0; const A = EventSource.prototype.addEventListener; EventSource.prototype.addEventListener = function (t, f) { A.call(this, t, (e) => { window.rx += (e.data || '').length; f(e); }); }; }); await p.goto(URL_); return p; };
const all = []; let h; const everyone = (f) => Promise.all(all.map(f));
const timed = async (t, go, seen) => { const s = Date.now(); await go(); await everyone(seen); const d = Date.now() - s; ms.push(d); return d; };
try {
  h = await page(); all.push(h); all.push(...await Promise.all(Array.from({ length: N }, page)));
  await h.fill('#hostCode', code); await h.fill('#hostName', 'ホスト'); await h.click('#hostForm .go'); await h.locator('#v-rule').waitFor(T);
  let s = Date.now(); await Promise.all(all.slice(1).map(async (p, i) => { await p.fill('#joinCode', code); await p.fill('#joinName', '参加' + (i + 1)); await p.click('#joinForm .go'); await p.locator('#v-rule').waitFor(T); })); ok(`19人が同時に入室: ${((Date.now() - s) / 1000).toFixed(1)}秒`);
  await everyone((p) => p.click('a[href="#pick"]')); await everyone((p) => p.locator('#count', { hasText: '20人' }).waitFor(T)); ok('20人全員の画面に20人と出る');
  const x = await page(); await x.fill('#joinCode', code); await x.fill('#joinName', '21人目'); await x.click('#joinForm .go'); await x.locator('#joinErr', { hasText: '満員' }).waitFor(T); await x.close(); ok('21人目は満員で断る');
  s = Date.now(); await everyone(async (p) => { await p.click('a[href="#hand"]'); await p.fill('#skill', '特技'); await p.click('#skillForm .go'); await p.click('.neta .back'); await p.click('.shibari .back'); await p.locator('.shibari .face').waitFor(T); }); 
  for (const k of ['neta', 'shibari']) { const c = await everyone((p) => p.locator(`.${k} .say`).textContent()); assert.equal(new Set(c).size, k === 'neta' ? 20 : 18); } ok(`20人が同時に引いて、かぶるのは縛りの2枚だけ: ${((Date.now() - s) / 1000).toFixed(1)}秒`);
  await h.click('#decideBtn'); await h.click('#pickBtn'); await everyone((p) => p.locator('#now', { hasText: /ボスは|あなたがボス/ }).waitFor(T));
  const who = await h.locator('#who').innerText(), bi = who === 'ホスト' ? 0 : +who.replace('参加', ''), boss = all[bi], talk = all.filter((p) => p !== boss); ok('くじの結果が全員に出る: ' + who); await h.click('a[href="#hand"]');
  await boss.click('a[href="#boss"]'); await boss.click('#needBtn'); await everyone((p) => p.locator('#needs p').first().waitFor({ state: 'attached', timeout: 30000 }));
  await h.click('a[href="#pick"]'); await h.selectOption('#thinkMin', '0'); await h.selectOption('#thinkSec', '0'); await h.click('a[href="#hand"]');
  let cost = 0, sync = 0; const shut = async (p) => { if (await p.locator('#call[open]').count()) await p.click('#callBtn', { timeout: 1500 }).catch(() => {}); };
  for (let i = 0; i < N; i++) {
    const name = (await boss.locator('#turn option:checked').textContent()).replace(/（.*/, ''), p = name === 'ホスト' ? h : all[+name.replace('参加', '')], said = await p.locator('.neta .say').textContent();
    if (i === 1) { const t = Date.now(); await everyone((q) => q.locator('#call[open]').waitFor(T)); ok(`判定のあと、次の人が全員に自動で出る: ${((Date.now() - t) / 1000).toFixed(1)}秒`); }
    else { await boss.click('#startBtn'); await everyone((q) => q.locator('#call[open]').waitFor(T)); }
    const c = (await everyone((q) => q.locator('#clock').textContent())).map((t) => { const [m, x] = t.split(':'); return m * 60 + +x; }); sync = Math.max(sync, Math.max(...c) - Math.min(...c));
    await Promise.all([shut(p), shut(boss)]);
    cost += await timed('使う', () => p.click('.neta [data-use]'), (q) => q.locator('#played .neta', { hasText: said }).waitFor(T));
    await p.click('.shibari [data-use]'); await everyone((q) => q.locator('#played .shibari').waitFor(T));
    await boss.locator('#endBtn:enabled').click(); await boss.locator(`#decide[open] .${i % 3 ? 'ok' : 'sashimi'}`).click(); if (i % 3) await boss.locator('#decide[open] .needpick .choice').nth(i % 3).click();
    await everyone((q) => q.locator('#now', { hasText: name + 'は' }).waitFor(T));
  }
  assert.ok(sync <= 2, 'ずれ' + sync); ok('タイマーのずれ: 最大' + sync + '秒');
  ok(`19人が順にカードを使い、全員の画面に毎回出る。平均${(cost / N / 1000).toFixed(2)}秒、最大${(Math.max(...ms) / 1000).toFixed(2)}秒`);
  await boss.locator('#decide[open] .choice').nth(1).click(); await everyone((p) => p.locator('#now', { hasText: 'MVPは' }).waitFor(T)); ok('MVPが全員に出る');
  await everyone((p) => p.locator('#now', { hasText: /ボスは|あなたがボス/ }).waitFor(T)); const pts = await everyone((p) => p.locator('#names').textContent()); assert.equal(new Set(pts.map((t) => t.replace('（自分）', '').replaceAll('外す', ''))).size, 1); ok('次のボスが自動で決まり、全員の点数表が同じ');
  const rx = async () => (await everyone((p) => p.evaluate(() => window.rx))).reduce((a, c) => a + c, 0) / 1e6, r1 = await rx(); await h.waitForTimeout(65000); const r2 = await rx(); assert.ok((await everyone((p) => p.locator('#lost').isHidden())).every(Boolean)); ok(`何もしない65秒間も全員つながったまま`);
  console.log(`受信量: 1ラウンド ${r1.toFixed(1)}MB、放置中 ${(r2 - r1).toFixed(2)}MB/65秒`); assert.deepEqual(errs, []); ok('画面のエラー0件');
} catch (e) { console.log('NG', e.message.slice(0, 600), errs.slice(0, 3)); process.exitCode = 1; }
finally { await h?.click('#leaveBtn').then(() => h.click('#askYes')).catch(() => {}); await h?.waitForTimeout(1500); await b.close(); srv.close(); }
