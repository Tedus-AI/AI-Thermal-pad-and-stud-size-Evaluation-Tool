/*
 * TH/ME 頁 E-PAD：EE/RF/PWR 頁填了 TH Via 內徑或 Qty 就必填，填完 Thermal Via 頁直接套用 —— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 觸發條件：TH Via 內徑／Qty 任一欄是數字；N/A、空白、0 不算；主散熱路徑＝Thermal Via、IC top＋2R 也算
 *   [B] EE 頁剛改的 TH Via（還沒存檔）切到 TH/ME 頁就生效
 *   [C] 填值：紅框與「未填 N 顆」就地更新（不重繪）、看不懂的寫法仍提示、Thermal Via 頁立刻用這個值
 *   [D] 圓形焊盤用 Thermal Via 頁的直徑；暫不納入評估、隱藏的元件不催填
 *   [E] 存檔不擋、訊息提醒；只是載入不改資料；匯出與畫面一致；未解鎖只能看
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/epad-required.test.js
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

  const P = () => ({ P: { project_name: 'P', rf_data: [], pwr_data: [], digital_data: [
      { Component: 'D-dia', _cid: 'a', Qty: 1, 'Power(W)': 1, TV_ID_mil: 8, TV_Qty: 'N/A' }, { Component: 'D-qty', _cid: 'b', Qty: 1, TV_ID_mil: 'N/A', TV_Qty: 16 },
      { Component: 'D-na', _cid: 'c', Qty: 1, TV_ID_mil: 'N/A', TV_Qty: 'N/A' }, { Component: 'D-zero', _cid: 'd', Qty: 1, TV_ID_mil: 0, TV_Qty: '' },
      { Component: 'D-path', _cid: 'e', Qty: 1 }, { Component: 'D-2r', _cid: 'f', Qty: 1 }, { Component: 'D-circle', _cid: 'g', Qty: 1, TV_ID_mil: 8, TV_Qty: 9 },
      { Component: 'D-skip', _cid: 'h', Qty: 1, TV_ID_mil: 8, TV_Qty: 9 }, { Component: 'D-hid', _cid: 'i', Qty: 1, TV_ID_mil: 8, TV_Qty: 9 }],
    hidden_components: { 'D-hid': true },
    thermal_specs: { 'D-path': { heatDirection: 'Thermal Via' }, 'D-2r': { heatDirection: 'IC top', path2: 'air' }, 'D-circle': { via: { shape: 'circle' } }, 'D-skip': { via: { skip: true } } } } });
  const cell = n => page.evaluate(n => { const td = document.querySelector(`#comp-container tr[data-speckey="${n}"] td.heat-source-col`), i = td.querySelector('[data-field="epadSize"], .epad-circle');
    return { has: !!i, miss: !!td.querySelector('.epad-miss'), ph: i && i.placeholder, txt: i && (i.value !== undefined && i.tagName === 'INPUT' ? i.value : i.textContent), na: !!td.querySelector('.epad-sub.na') }; }, n);
  const chip = () => page.evaluate(() => { const e = document.querySelector('#epad-chip-Digital button'); return e ? +e.textContent.match(/\d+/)[0] : 0; });

  await load(P());
  const clean = await page.evaluate(() => { switchTab('complist'); return hasUnsavedEdits(); });
  console.log('\n[A] 觸發條件');
  for (const n of ['D-dia', 'D-qty', 'D-path', 'D-2r']) { const c = await cell(n); ok(`${n} → 必填（紅框＋「必填」）`, c.has && c.miss && c.ph === '必填', c); }
  for (const n of ['D-na', 'D-zero']) { const c = await cell(n); ok(`${n} → 不需要（顯示 E-PAD —）`, !c.has && !c.miss && c.na, c); }
  ok('載入、切換分頁不會變成有未存變更', clean === false);
  ok('分類標題列「E-PAD 未填 5 顆」（隱藏、暫不納入不算）', await chip() === 5, await chip());

  console.log('\n[B] EE 頁剛改、還沒存檔');
  await page.evaluate(() => { switchTab('specgen'); sgProjectData.digital_data[2].TV_Qty = 25; switchTab('complist'); });
  const b = await cell('D-na'); ok('切過去就變必填', b.miss && await chip() === 6, b);

  console.log('\n[C] 填值');
  const inp = page.locator('#comp-container tr[data-speckey="D-dia"] [data-field="epadSize"]');
  await page.evaluate(() => { document.querySelector('#comp-container tr[data-speckey="D-dia"]').__mark = 1; });
  await inp.fill('abc'); await inp.press('Tab');
  const c1 = await cell('D-dia'); ok('看不懂的寫法 → 仍是紅框、計數不減', c1.miss && c1.txt === 'abc' && await chip() === 6, c1);
  await inp.fill('4.6x4.2'); await inp.press('Tab');
  const c2 = await cell('D-dia'), mark = await page.evaluate(() => document.querySelector('#comp-container tr[data-speckey="D-dia"]').__mark === 1);
  ok('填好 → 紅框消失、計數 −1，表格沒有整區重繪', !c2.miss && await chip() === 5 && mark, { c2, mark });
  const via = await page.evaluate(() => { switchTab('via'); viaSelect('D-dia'); const r = viaResolve(viaRowsAll().find(x => x.key === 'D-dia')); const el = document.querySelector('#via-form input[oninput*="viaOnEpad"]');
    return { L: r.d.L, W: r.d.W, txt: el && el.value, src: r.padSrc }; });
  ok('Thermal Via 頁的焊盤就是這個值', via.L === 4.6 && via.W === 4.2 && /4\.6/.test(via.txt || ''), via);
  await page.evaluate(() => switchTab('complist'));
  await page.locator('#epad-chip-Digital button').click();
  const foc = await page.evaluate(() => document.activeElement.dataset.comp); ok('點「未填」→ 跳到第一顆還沒填的', foc === 'D-qty', foc);

  console.log('\n[D] 圓形、暫不納入');
  const d1 = await cell('D-circle'); ok('圓形焊盤還沒填直徑 → 「填直徑」（點了到 Thermal Via 頁）', d1.miss && d1.txt === '填直徑', d1);
  await page.evaluate(() => { thermalSpecs['D-circle'].via.padD = 5; renderAllCategories(); });
  const d2 = await cell('D-circle'); ok('有直徑 → 顯示 ⌀5、不再提醒', !d2.miss && d2.txt === '⌀5', d2);
  const d3 = await cell('D-skip'); ok('暫不納入熱流評估 → 欄位在、不催填', d3.has && !d3.miss && d3.ph === 'L×W', d3);

  console.log('\n[E] 存檔、匯出、唯讀');
  const e = await page.evaluate(async () => { const n = epadMissList().length; await saveAllTabs(); const x = collectExportDataByCategory();
    const rows = Object.values(x).flatMap(v => Array.isArray(v) ? v : (v.rows || [])); const f = k => { const r = rows.find(y => (y.compName || y.name || y.component) === k); return r && r.epadSize; };
    return { n, msg: document.body.textContent, saved: window.__db.projects.P.thermal_specs['D-dia'], qty: window.__db.projects.P.thermal_specs['D-qty'], a: f('D-dia'), c: f('D-circle'), z: f('D-zero') }; });
  ok('沒填完也能存檔、沒填的不寫 key', e.saved && e.saved.epadSize === '4.6x4.2' && !(e.qty && 'epadSize' in e.qty), e);
  ok(`存檔訊息提醒還有 ${e.n} 顆沒填`, new RegExp('還有 ' + e.n + ' 顆元件的 E-PAD 沒填').test(e.msg));
  ok('匯出：填的值、圓形直徑、不需要的寫「-」', e.a === '4.6x4.2' && e.c === '⌀5' && e.z === '-', e);
  await load(P(), true);
  const ro = await page.evaluate(() => { switchTab('complist'); applyReadonlyLock(); return { i: document.querySelector('[data-field="epadSize"]').disabled, chip: document.querySelector('#epad-chip-Digital button').disabled }; });
  ok('未解鎖：輸入停用，「未填」提示仍可點', ro.i && !ro.chip, ro);

  await done();
})().catch(e => { console.error(e); process.exit(1); });
