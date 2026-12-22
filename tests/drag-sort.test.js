/*
 * Tab1 元件排序：按住 ⠿ 上下拖曳（取代 ▲▼ 箭頭）—— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 往下、往上拖都落在插入線的位置；其他分類不動；▲▼ 已拿掉
 *   [B] 只按一下、放回原位、Esc → 順序不變、也不算未存變更
 *   [C] 拖到畫面邊緣自動捲動（長清單）；拖曳中的線與標籤放開後清乾淨
 *   [D] 鍵盤 ↑／↓、焦點留在把手；未解鎖不能拖；存檔寫入新順序
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/drag-sort.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8125/index.html';
const EXEC = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1536, height: 800 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.__confirms = []; window.__yes = true;
    window.alert = m => { window.__alerts.push(String(m)); }; window.confirm = m => { window.__confirms.push(String(m)); return window.__yes; };
    try { localStorage.clear(); } catch (e) {}
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof projLoadAll === 'function' && typeof saveAllTabs === 'function' && document.getElementById('appbar'));
  const J = x => JSON.parse(JSON.stringify(x));
  const load = (projects, prot) => page.evaluate(async ([projects, prot]) => {
    window.__db = { projects, tim_library: {} };
    const J = x => JSON.parse(JSON.stringify(x));
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {};
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, p]) => ({ id, project_name: p.project_name }));
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? J(d) : null; };
    dbAdapter.getCollection = async c => J(window.__db[c] || {});
    dbAdapter.writeBatch = async ops => { ops.forEach(o => { const cur = window.__db[o.collection || o.col || 'projects'][o.id];
      const f = typeof o.fields === 'function' ? o.fields(cur ? J(cur) : null) : o.fields; window.__db.projects[o.id] = Object.assign({}, cur, J(f)); }); };
    window._ensureLockBeforeWrite = async () => true; window.tcpNormalizeSPImages = async () => {};
    isProtected = !!prot; window.__alerts.length = 0; window.__confirms.length = 0; window.__yes = true;
    await projLoadAll('P'); switchTab('specgen'); applyReadonlyLock();
  }, [projects, prot]);
  const done = async () => {
    ok('沒有未捕捉的例外', errors.length === 0, errors);
    await browser.close();
    console.log(`\n結果：${pass} 通過、${fail} 失敗`);
    process.exit(fail ? 1 : 0);
  };

  const N = 30;
  const P = () => ({ P: { project_name: 'P', rf_data: [{ Component: 'PA', _cid: 'r0', Qty: 1 }], pwr_data: [],
    digital_data: Array.from({ length: N }, (_, i) => ({ Component: 'U' + i, _cid: 'd' + i, Qty: 1, 'Power(W)': i })), thermal_specs: {} } });
  const order = () => page.evaluate(() => sgProjectData.digital_data.map(c => c.Component).join(','));
  const base = Array.from({ length: N }, (_, i) => 'U' + i);
  const moved = (from, to) => { const a = base.slice(); a.splice(to, 0, a.splice(from, 1)[0]); return a.join(','); };
  const box = i => page.locator(`.sg-drag-h[data-cat="Digital"][data-idx="${i}"]`).boundingBox();
  const drag = async (from, to, after, up = true) => {
    const a = await box(from), b = await box(to);
    await page.mouse.move(a.x + 8, a.y + a.height / 2); await page.mouse.down();
    await page.mouse.move(a.x + 20, (a.y + b.y) / 2, { steps: 4 });
    await page.mouse.move(a.x + 20, b.y + b.height / 2 + (after ? 9 : -9), { steps: 4 });
    const st = await page.evaluate(() => { const l = document.querySelector('.sg-drag-line'), t = document.querySelector('.sg-drag-tag'); return { line: l && l.style.display, tag: t && t.style.display !== 'none' && t.textContent }; });
    if (up) await page.mouse.up();
    return st;
  };

  console.log('\n[A] 拖曳');
  await load(P());
  const s1 = await drag(1, 4, true);
  ok('拖曳中有插入線與元件名稱標籤', s1.line === 'block' && s1.tag === 'U1', s1);
  ok('往下拖：U1 落在 U4 後面', await order() === moved(1, 4), await order());
  await load(P());
  await drag(7, 2, false);
  ok('往上拖：U7 落在 U2 前面', await order() === moved(7, 2), await order());
  const a = await page.evaluate(() => ({ arrows: document.querySelectorAll('.sg-move-btn').length, rf: sgProjectData.rf_data.length, names: [...document.querySelectorAll('#sg-project-components-body .sg-drag-h[data-cat="Digital"]')].map(h => h.parentElement.querySelector('input').value).slice(0, 4).join(), dirty: hasUnsavedEdits() }));
  ok('▲▼ 已拿掉、別的分類不動、畫面順序與資料一致、算未存變更', a.arrows === 0 && a.rf === 1 && a.names === 'U0,U1,U7,U2' && a.dirty, a);

  console.log('\n[B] 不該改順序的情況');
  await load(P());
  const b1 = await box(3); await page.mouse.move(b1.x + 8, b1.y + 10); await page.mouse.down(); await page.mouse.up();
  const s2 = await drag(3, 3, true);
  ok('放回原位 → 不畫插入線', s2.line === 'none', s2);
  await drag(2, 8, true, false); await page.keyboard.press('Escape'); await page.mouse.up();
  const b = await page.evaluate(() => ({ dirty: hasUnsavedEdits(), left: document.querySelectorAll('.sg-drag-line, .sg-drag-tag, .sg-dragging, body.sg-drag-on').length }));
  ok('按一下、放回原位、Esc 取消 → 順序不變、不算未存變更、沒有殘留', await order() === base.join(',') && !b.dirty && b.left === 0, b);

  console.log('\n[C] 自動捲動');
  const c0 = await box(2);
  await page.mouse.move(c0.x + 8, c0.y + 10); await page.mouse.down(); await page.mouse.move(c0.x + 20, 500, { steps: 3 }); await page.mouse.move(c0.x + 20, 795, { steps: 3 });
  const y0 = await page.evaluate(() => window.scrollY);
  await page.waitForFunction(() => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2, null, { timeout: 15000 }).catch(() => {});
  await page.mouse.move(c0.x + 20, 500); await page.mouse.up();
  const c = await page.evaluate(() => ({ y: window.scrollY, i: sgProjectData.digital_data.findIndex(x => x.Component === 'U2') }));
  ok('拖到畫面下緣 → 往下捲，放得到原本看不到的位置', c.y > y0 + 200 && c.i > 15, { y0, c });

  console.log('\n[D] 鍵盤、唯讀、存檔');
  await load(P());
  await page.locator('.sg-drag-h[data-cat="Digital"][data-idx="4"]').focus();
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowUp');
  const d = await page.evaluate(() => { const h = document.activeElement; return h && h.dataset ? h.dataset.cat + h.dataset.idx : ''; });
  ok('↓↓↑ → 往下一格，焦點跟著那顆', await order() === moved(4, 5) && d === 'Digital5', { d, o: await order() });
  await page.evaluate(() => saveAllTabs());
  const saved = await page.evaluate(() => window.__db.projects.P.digital_data.map(x => x.Component).join(','));
  ok('存檔寫入新順序', saved === moved(4, 5), saved);
  await load(P(), true);
  const dis = await page.evaluate(() => document.querySelector('.sg-drag-h').disabled);
  await drag(1, 5, true);
  ok('未解鎖：把手停用、拖不動', dis && await order() === base.join(','), dis);

  await done();
})().catch(e => { console.error(e); process.exit(1); });
