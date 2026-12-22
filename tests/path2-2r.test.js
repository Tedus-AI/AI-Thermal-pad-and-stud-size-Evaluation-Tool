/*
 * 2R：另一面也散熱（TH/ME 頁「主散熱路徑」旁的 2R 鈕）＋ PCB 等效 K（EE/RF/PWR 頁分類標題列）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 使用者決定（2026-12）：要不要分兩邊由使用者逐顆選，工具只提示、不自動套用；PCB 用等效 K（選層數 → 依銅厚、殘銅率、板厚自動算）。
 *   [A] 鈕的狀態：灰（單邊）、虛線（可以分兩邊的提示、資料不變）、沒有鈕（Metal Face／None）
 *   [B] 選「散到空氣」→ 寫 path2、缺的資料列出來（在哪一頁填）、E-PAD 欄出現、補齊後變實心
 *   [C] 選「再接 TIM＋散熱器」→ 類型＋型號；改回單邊 → 三個 key 都刪掉
 *   [D] PCB 等效 K 下拉：層數選項、自訂、未設定刪 key、不合理不寫、存檔欄位、Excel
 *   [E] 唯讀看得到、改不了；匯出文字；Thermal Via 頁說明；版面沒有橫向捲軸
 *   npx http-server . -p 8125 -c-1 &  ；  node tests/path2-2r.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8125/index.html', EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 900) : '')); } };
const rth = [{ type: 'JC_top', value: 6 }, { type: 'JC_bot', value: 0.5 }];
const PROJ = { project_name: '2R', band: 'FR2', global_params: {}, pcb_thickness: { RF: 2 },
  rf_data: [
    { Component: 'BF IC', Qty: 32, 'Power(W)': 2, Rth: rth, TV_Qty: 40, TV_ID_mil: 10 },
    { Component: 'UDC', Qty: 2, 'Power(W)': 4, Rth: rth },                                  // 兩面都有 θJC、沒打 via
    { Component: 'Filter', Qty: 1, 'Power(W)': 1 }],
  digital_data: [{ Component: 'CPU', Qty: 1, 'Power(W)': 30, Rth: rth, TV_Qty: 100, TV_ID_mil: 10 }], pwr_data: [],
  thermal_specs: { BF_IC: { heatSourceSize: '8*8', heatDirection: 'IC top', via: { fill: 'epoxy' } }, UDC: { heatSourceSize: '9*9', heatDirection: 'IC top' },
    Filter: { heatDirection: 'Metal Face' }, CPU: { heatSourceSize: '30*30', epadSize: '20*20', heatDirection: 'Thermal Via', via: { fill: 'epoxy' } } } };

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage({ viewport: { width: 1536, height: 860 } });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof renderAllCategories === 'function' && window.ViaCalc && typeof sgRenderProjectComponents === 'function');
  await page.evaluate((P) => {
    window.__db = { projects: { p: P }, tim_library: { t1: { model: 'PAD-X', timType: 'Pad', k: 8, thickness: 2, gapThickness: 1.5 } } };
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {}; dbAdapter.releaseLock = async () => {};
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, p]) => ({ id, project_name: p.project_name }));
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? JSON.parse(JSON.stringify(d)) : null; };
    dbAdapter.getCollection = async c => JSON.parse(JSON.stringify(window.__db[c] || {}));
    dbAdapter.writeBatch = async ops => ops.map(o => { const cur = (window.__db[o.col] || {})[o.id]; return { o, f: typeof o.fields === 'function' ? o.fields(cur ? JSON.parse(JSON.stringify(cur)) : null) : o.fields }; })
      .forEach(({ o, f }) => { window.__db[o.col][o.id] = Object.assign({}, window.__db[o.col][o.id] || {}, JSON.parse(JSON.stringify(f))); });
    window._ensureLockBeforeWrite = async () => true;
    _applyUnlockedUI();
  }, PROJ);
  await page.evaluate(async () => { await projLoadAll('p'); await timLibLoad(true); switchTab('complist'); renderAllCategories(); });
  await page.waitForTimeout(200);
  const btn = k => page.evaluate(k => { const b = document.querySelector('.p2-btn[data-comp="' + k + '"]'); return b && { cls: b.className.replace(/p2-btn|sg-spec-ro/g, '').trim(), tip: b.title }; }, k);
  const spec = k => page.evaluate(k => JSON.parse(JSON.stringify(thermalSpecs[k] || {})), k);

  console.log('\n[A] 鈕的狀態');
  const a = [await btn('BF_IC'), await btn('UDC'), await btn('Filter'), await btn('CPU')];
  ok('兩面都有 θJC＋有打 via → 虛線提示；沒打 via → 灰；Thermal Via 主路徑 → 灰；Metal Face → 沒有鈕', a[0].cls === 'is-sug' && /提示，沒有套用/.test(a[0].tip) && a[1].cls === '' && a[2] === null && a[3].cls === '', a);
  ok('只是提示：資料不變、不算未存變更', !('path2' in await spec('BF_IC')) && !(await page.evaluate(() => hasUnsavedEdits())));

  console.log('\n[B] 散到空氣');
  await page.click('.p2-btn[data-comp="BF_IC"]');
  ok('視窗：IC top 有三個選項、預設單邊、有提示', await page.evaluate(() => document.querySelectorAll('#p2-body input[name=p2-mode]').length === 3 && document.querySelector('#p2-body input:checked').value === '' && /可以分兩邊/.test(document.getElementById('p2-body').textContent)));
  await page.check('#p2-body input[value=air]');
  const miss = await page.evaluate(() => [...document.querySelectorAll('#p2-body .p2-chk .miss')].map(e => e.textContent));
  ok('缺的列出來並寫在哪裡填：via 設計／E-PAD／PCB 等效 K（板厚已設定）', miss.some(t => /E-PAD/.test(t)) && miss.some(t => /等效 K：到 EE/.test(t)) && !miss.some(t => /板厚/.test(t)), miss);
  await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/p2-modal.png' });
  ok('按確定之前不寫入', !('path2' in await spec('BF_IC')));
  await page.click('#p2-save');
  const b = await btn('BF_IC');
  ok('確定 → path2 = air、鈕變琥珀（還缺資料）、E-PAD 欄出現', (await spec('BF_IC')).path2 === 'air' && b.cls === 'is-warn' && /還缺/.test(b.tip) && await page.evaluate(() => !!document.querySelector('tr[data-speckey="BF_IC"] [data-field=epadSize]')), b);
  await page.evaluate(() => { const i = document.querySelector('tr[data-speckey="BF_IC"] [data-field=epadSize]'); i.value = '6*6'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.evaluate(() => { switchTab('specgen'); });
  await page.selectOption('#sg-pcbk-RF-sel', '12');
  await page.evaluate(() => { switchTab('complist'); });
  ok('補齊 E-PAD 與 PCB 等效 K → 實心藍', (await btn('BF_IC')).cls === 'is-on', await btn('BF_IC'));

  console.log('\n[C] 接 TIM＋散熱器');
  await page.click('.p2-btn[data-comp="CPU"]');
  ok('主路徑 Thermal Via：沒有「散到空氣」', await page.evaluate(() => [...document.querySelectorAll('#p2-body input[name=p2-mode]')].map(e => e.value).join() === ',tim'));
  await page.check('#p2-body input[value=tim]'); await page.selectOption('#p2-tim', 'Pad'); await page.selectOption('#p2-model', 'PAD-X'); await page.click('#p2-save');
  const c = await spec('CPU');
  ok('寫入 path2／path2Tim／path2Model、鈕實心', c.path2 === 'tim' && c.path2Tim === 'Pad' && c.path2Model === 'PAD-X' && (await btn('CPU')).cls === 'is-on', [c, await btn('CPU')]);
  ok('匯出：主散熱路徑帶「＋另一面…」', await page.evaluate(() => { const r = collectExportDataByCategory().flatMap(q => q.rows); return r.find(x => x.component === 'CPU').heatDirection === 'Thermal Via＋另一面 TIM PAD-X＋散熱器' && r.find(x => x.component === 'BF IC').heatDirection === 'IC top＋另一面經 PCB 散到空氣' && r.find(x => x.component === 'BF IC').epadSize === '6*6'; }));
  await page.click('.p2-btn[data-comp="CPU"]'); await page.check('#p2-body input[value=""]'); await page.click('#p2-save');
  ok('改回單邊 → 三個 key 都刪掉、其他資料留著', (s => !('path2' in s) && !('path2Tim' in s) && !('path2Model' in s) && s.epadSize === '20*20')(await spec('CPU')));

  console.log('\n[D] PCB 等效 K');
  await page.evaluate(() => switchTab('specgen'));
  ok('選項＝層數＋直接填', await page.evaluate(() => [...document.getElementById('sg-pcbk-Digital-sel').options].map(o => o.textContent).join('|') === '未設定|2 層|4 層|6 層|8 層|10 層|12 層|14 層|16 層|18 層|20 層|直接填 K…'));
  const kt = c => page.evaluate(c => (document.getElementById('sg-pcbk-' + c + '-k') || {}).textContent, c);
  const k20 = await kt('RF'); await page.selectOption('#sg-pcbt-RF-sel', '1.6'); const k16 = await kt('RF');
  ok('自動算：12 層 2.0 mm ＝ 28.6、板厚改 1.6 → 35.6（跟著變）；只存疊構、不存結果', /28\.6/.test(k20) && /35\.6/.test(k16) && await page.evaluate(() => JSON.stringify(sgProjectData.pcb_k.RF) === '{"n":12,"out":1,"in":0.5,"cu":60}'), [k20, k16]);
  await page.selectOption('#sg-pcbt-RF-sel', '2'); await page.selectOption('#sg-pcbk-Digital-sel', '8');
  ok('這個分類沒設板厚 → 寫出原因', /還沒設定 PCB 板厚/.test(await kt('Digital')), await kt('Digital'));
  await page.click('#sg-pcbk-RF-cu'); await page.selectOption('#pk-in', '1'); await page.fill('#pk-cu', '120');
  const pkBad = await page.evaluate(() => document.getElementById('pk-save').disabled);
  await page.fill('#pk-cu', '70'); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/pk-modal.png' }); await page.click('#pk-save');
  ok('銅厚／殘銅率：不合理不能按確定、改了 K 跟著變、換層數照舊', pkBad && /56\.9/.test(await kt('RF')) && await page.evaluate(() => { const s = document.getElementById('sg-pcbk-RF-sel'); s.value = '10'; s.onchange(); return JSON.stringify(sgProjectData.pcb_k.RF) === '{"n":10,"out":1,"in":1,"cu":70}'; }), await kt('RF'));
  await page.evaluate(() => { sgPcbKSet('RF', { n: 12, out: 1, in: 0.5, cu: 60 }); sgPcbKRefresh('RF'); });
  await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/p2-ee.png' });
  for (const w of [1366, 1200]) { await page.setViewportSize({ width: w, height: 860 }); ok(w + '：標題列放得下板厚＋等效 K', await page.evaluate(() => [...document.querySelectorAll('.sg-comp-category-header')].every(h => h.scrollWidth <= h.clientWidth && [...h.querySelectorAll('.sg-pcbt')].every(e => e.getBoundingClientRect().right <= h.getBoundingClientRect().right)))); }
  await page.setViewportSize({ width: 1536, height: 860 });
  await page.selectOption('#sg-pcbk-Digital-sel', 'custom'); await page.fill('#sg-pcbk-Digital-v', '900'); await page.dispatchEvent('#sg-pcbk-Digital-v', 'change');
  const bad = await page.evaluate(() => sgProjectData.pcb_k.Digital === 900);
  await page.fill('#sg-pcbk-Digital-v', '42'); await page.dispatchEvent('#sg-pcbk-Digital-v', 'change');
  ok('自訂：不合理不寫、合理才寫', !bad && await page.evaluate(() => sgProjectData.pcb_k.Digital === 42 && document.getElementById('sg-pcbk-Digital-v').value === '42'));
  ok('改了算未存變更', await page.evaluate(() => hasUnsavedEdits()));
  await page.evaluate(async () => { _ensureLockBeforeWrite = async () => true; await saveAllTabs(); });
  const db = await page.evaluate(() => window.__db.projects.p);
  ok('存檔：pcb_k 與 path2 寫進專案', JSON.stringify(db.pcb_k) === '{"Digital":42,"RF":{"cu":60,"in":0.5,"n":12,"out":1}}' && db.thermal_specs.BF_IC.path2 === 'air', [db.pcb_k, db.thermal_specs.BF_IC]);
  await page.selectOption('#sg-pcbk-Digital-sel', '');
  ok('未設定 → 刪 key', await page.evaluate(() => !('Digital' in sgProjectData.pcb_k)));

  console.log('\n[E] 唯讀、Thermal Via 頁、版面');
  await page.evaluate(() => { switchTab('complist'); isProtected = true; renderAllCategories(); applyReadonlyLock(); });
  await page.click('.p2-btn[data-comp="BF_IC"]');
  ok('未解鎖：看得到、選項停用、沒有確定鈕', await page.evaluate(() => document.getElementById('p2-modal').style.display === 'flex' && [...document.querySelectorAll('#p2-body input,#p2-body select')].every(e => e.disabled) && document.getElementById('p2-save').style.display === 'none'));
  await page.evaluate(() => { p2Close(); isProtected = false; applyReadonlyLock(); });
  ok('Thermal Via 頁說明：5G-RRU 另一面的穿板熱阻會用這個 K_eff', await page.evaluate(() => { const r = viaRowsAll().find(x => x.key === 'BF_IC'); r.ev = viaEval(r); return /2R.*另一面的穿板熱阻會用這個/.test(viaRruNoteHtml(r).replace(/<[^>]+>/g, '')); }));
  for (const w of [1920, 1536, 1519, 1440, 1366]) {
    await page.setViewportSize({ width: w, height: 860 }); await page.waitForTimeout(80);
    const m = await page.evaluate(() => { const t = [...document.querySelectorAll('#tab-complist .comp-table-wrap')].map(e => e.scrollWidth - e.clientWidth), s = document.querySelector('tr[data-speckey="CPU"] [data-field=heatDirection]');
      const cv = document.createElement('canvas').getContext('2d'); cv.font = getComputedStyle(s).font; const cs = getComputedStyle(s); return { t, need: cv.measureText('Copper Coin').width, have: s.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) }; });
    ok(w + '：沒有橫向捲軸、主散熱路徑的文字不截斷', m.t.every(x => x <= 0) && m.need <= m.have + 0.5, m);
    if (w === 1536) await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/p2-thme.png' });
  }
  ok('沒有未捕捉的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
