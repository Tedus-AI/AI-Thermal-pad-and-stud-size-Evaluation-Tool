/*
 * EE/RF/PWR 頁：Pd 欄底下的實測小標（套用後改成「✓ 已套用實測值」、兩欄不再一高一低）＋元件類型新增 4 項 —— headless 驗證
 * ---------------------------------------------------------------------------
 * 使用者回報（2026-12）：
 *   ① 按「↧ 套用」把實測值帶進 Pd 之後，底下那串綠色的「🎯 實測 … ↧ 套用(高溫+常溫)」還在 → 改成短短的「已套用實測值」標記；
 *   ② 那串字排在高溫欄的輸入框下面，把高溫欄撐高 → 高溫、常溫兩格一高一低；
 *   ③ 元件類型下拉新增 BFIC／UDC／BFIC-Driver／Synthesizer。
 *
 * 驗證情境：
 *   [A] 還沒套用：高溫／常溫／兩欄（常溫＝高溫）的小標與套用鈕；同一列所有輸入框同一高度
 *   [B] 套用（兩欄）→ 兩格各一個「✓ 已套用實測值」、沒有套用鈕；輸入框仍同一高度；列不比原本高
 *   [C] 改 Pd → 就地換回「↧ 套用」（只套那一欄）；改回實測值 → 再變回標記；清空高溫 → 換回套用鈕；不整表重繪
 *   [D] 改名成沒有實測值的名稱 → 小標消失、整列恢復原本高度；改回來 → 小標回來
 *   [E] 參照鎖定的元件：沒有套用鈕；估值＝實測值時照樣標「已套用實測值」
 *   [F] 沒有實測值的列：版面不變（沒有保留空間）
 *   [G] 元件類型下拉：BFIC／UDC／BFIC-Driver／Synthesizer 接在 filter 後面；選了寫進 Type、限溫自動判定 Tj；
 *       原本用「其他」自訂成這幾個名稱的元件，改顯示成清單裡的選項
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/meas-applied.test.js       # 可用 TEST_URL 指定網址、CHROMIUM_PATH 指定瀏覽器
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
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.route('**', r => {
    const u = r.request().url();
    if (u.startsWith(BASE.replace(/index\.html$/, ''))) return r.continue();
    return r.abort();
  });
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m));
    window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof sgRenderProjectComponents === 'function' && typeof CompMerge === 'object');

  const setup = () => {
    isProtected = false;
    sgVariantsCache = { RF: [], Digital: [], PWR: [] };
    sgProjectTreeCache = { RF: [], Digital: [], PWR: [] };
    sgProjectId = 'P';
    sgProjectData = { project_name: '測試專案',
      rf_data: [{ Component: 'Final PA', Type: 'Final PA', Qty: 1, 'Power(W)': 25, 'Power_RT(W)': 20, 'Limit(C)': 225 },
                { Component: 'Driver', Type: 'Driver', Qty: 1, 'Power(W)': 5, 'Power_RT(W)': 4, 'Limit(C)': 200 },
                { Component: 'LNA', Type: 'Driver', Qty: 1, 'Power(W)': 1, 'Power_RT(W)': 0.9, 'Limit(C)': 150 },
                { Component: 'Circulator', Type: 'CR', Qty: 1, 'Power(W)': 2, 'Limit(C)': 125 },
                { Component: 'Ref PA', Type: 'Final PA', Qty: 1, 'Power(W)': '7.5', 'Power_RT(W)': '6', 'Limit(C)': 225,
                  _ref_locked: true, _ref_origin_project: '來源專案' },
                { Component: 'LO', Type: 'Synthesizer', Qty: 1, 'Power(W)': 0.6, 'Limit(C)': 125 }],
      digital_data: [], pwr_data: [],
      validation_data: { rf: [{ component: 'Final PA', pd_meas: '23.8', pd_source: 'both' },
                              { component: 'Driver', pd_meas: '5.5', pd_source: 'hot' },
                              { component: 'LNA', pd_meas: '0.8', pd_source: 'rt' },
                              { component: 'Ref PA', pd_meas: '7.5', pd_source: 'hot' }] } };
    sgRenderProjectComponents();
  };
  await page.evaluate(setup);

  // 一列的量測：各欄第一個輸入框（或參照鎖定的數值）的垂直中心、兩個實測小標的文字與按鈕、列高
  const rowInfo = (name) => page.evaluate((name) => {
    const inp = document.querySelector(`#sg-project-components-body input[data-field="Component"][data-cat="RF"][value="${name}"]`)
      || Array.from(document.querySelectorAll('#sg-project-components-body input[data-field="Component"][data-cat="RF"]')).find(e => e.value === name);
    const tr = inp.closest('tr');
    const tds = Array.from(tr.children);
    const mid = el => { const r = el.getBoundingClientRect(); return Math.round((r.top + r.bottom) / 2 * 10) / 10; };
    const pd = tr.querySelectorAll('td.sg-pd-cell');
    const first = td => td.querySelector('input:not(.sg-type-custom), select, .sg-locked-val');
    const slot = td => { const s = td.querySelector('.sg-meas-slot'); return s ? { text: s.textContent.trim(), btn: (s.querySelector('button') || {}).textContent || '',
      applied: !!s.querySelector('.is-applied'), r: s.innerHTML ? s.getBoundingClientRect().toJSON() : null } : null; };
    const fieldMid = {};
    tds.forEach((td, k) => { const f = first(td); if (f) fieldMid[k] = mid(f); });
    const pdIn = td => first(td).getBoundingClientRect().toJSON();
    return { cls: tr.className, h: Math.round(tr.getBoundingClientRect().height), fieldMid,
             hot: slot(pd[0]), rt: slot(pd[1]), hotIn: pdIn(pd[0]), rtIn: pdIn(pd[1]),
             hotMid: mid(first(pd[0])), rtMid: mid(first(pd[1])), nameMid: mid(inp) };
  }, name);
  const aligned = r => Object.values(r.fieldMid).every(m => Math.abs(m - r.nameMid) <= 1);

  console.log('\n[A] 還沒套用：小標與套用鈕、同一列輸入框同一高度');
  const a = { both: await rowInfo('Final PA'), hot: await rowInfo('Driver'), rt: await rowInfo('LNA'), none: await rowInfo('Circulator') };
  ok('常溫＝高溫：高溫欄一個合併小標「🎯 實測 23.8 W ↧ 套用(高溫+常溫)」，常溫欄沒有',
     a.both.hot.text.startsWith('🎯 實測 23.8 W') && a.both.hot.btn === '↧ 套用(高溫+常溫)' && a.both.rt.text === '' && !a.both.hot.applied, a.both);
  ok('只有高溫：高溫欄「↧ 套用」；只有常溫：常溫欄「↧ 套用」',
     a.hot.hot.btn === '↧ 套用' && a.hot.rt.text === '' && a.rt.rt.btn === '↧ 套用' && a.rt.hot.text === '', { hot: a.hot, rt: a.rt });
  ok('高溫、常溫兩格不再一高一低（輸入框中心同一高度）',
     a.both.hotMid === a.both.rtMid && a.hot.hotMid === a.hot.rtMid && a.rt.hotMid === a.rt.rtMid,
     [a.both.hotMid, a.both.rtMid, a.hot.hotMid, a.hot.rtMid, a.rt.hotMid, a.rt.rtMid]);
  ok('也跟同一列其他欄（名稱、類型、數量、限溫…）對齊', aligned(a.both) && aligned(a.hot) && aligned(a.rt), [a.both.fieldMid, a.both.nameMid]);
  ok('小標在輸入框下面、不重疊', a.both.hot.r.top >= a.both.hotIn.bottom && a.rt.rt.r.top >= a.rt.rtIn.bottom, { s: a.both.hot.r, i: a.both.hotIn });
  ok('有小標的列比原本矮（原本 58px）', a.both.h < 58 && a.hot.h < 58 && a.rt.h < 58, [a.both.h, a.hot.h, a.rt.h]);

  console.log('\n[B] 套用（兩欄）→ 兩格各一個「✓ 已套用實測值」');
  await page.evaluate(() => {
    const tr = Array.from(document.querySelectorAll('#sg-project-components-body input[data-field="Component"]')).find(e => e.value === 'Final PA').closest('tr');
    tr.querySelector('.sg-meas-apply').click();
  });
  const b = await rowInfo('Final PA');
  const bData = await page.evaluate(() => [sgProjectData.rf_data[0]['Power(W)'], sgProjectData.rf_data[0]['Power_RT(W)']]);
  ok('兩欄的估值都換成實測值', bData[0] == 23.8 && bData[1] == 23.8, bData);
  ok('兩格都只剩「✓ 已套用實測值」、沒有套用鈕', b.hot.text === '✓ 已套用實測值' && b.rt.text === '✓ 已套用實測值' &&
     b.hot.applied && b.rt.applied && !b.hot.btn && !b.rt.btn, b);
  ok('兩個標記各自放得下、不互相重疊', b.hot.r.right <= b.rt.r.left, { hot: b.hot.r, rt: b.rt.r });
  ok('輸入框仍同一高度、跟其他欄對齊', b.hotMid === b.rtMid && aligned(b), b.fieldMid);
  const tip = await page.evaluate(() => document.querySelector('.sg-meas-ref.is-applied').title);
  ok('標記的 tooltip 寫出實測值與來源', tip.includes('實測 23.8 W') && tip.includes('模擬與實測驗證'), tip);

  console.log('\n[C] 改 Pd → 就地換回「↧ 套用」');
  const c = await page.evaluate(() => {
    const body = document.getElementById('sg-project-components-body');
    const marker = body.querySelector('table');
    const tr = Array.from(body.querySelectorAll('input[data-field="Component"]')).find(e => e.value === 'Final PA').closest('tr');
    const slots = () => Array.from(tr.querySelectorAll('.sg-meas-slot')).map(s => ({ t: s.textContent.trim(), b: (s.querySelector('button') || {}).textContent || '' }));
    const rt = tr.querySelector('input[data-field="Power_RT(W)"]');
    rt.value = '21'; rt.dispatchEvent(new Event('change'));
    const r = { s1: slots() };
    tr.querySelector('.sg-meas-slot[data-cond="rt"] button').click();           // 只套常溫那一欄
    const tr2 = Array.from(document.querySelectorAll('#sg-project-components-body input[data-field="Component"]')).find(e => e.value === 'Final PA').closest('tr');
    r.afterRt = Array.from(tr2.querySelectorAll('.sg-meas-slot')).map(s => s.textContent.trim());
    r.rtVal = sgProjectData.rf_data[0]['Power_RT(W)'];
    const hot = tr2.querySelector('input[data-field="Power(W)"]');
    const marker2 = document.querySelector('#sg-project-components-body table');
    hot.value = ''; hot.dispatchEvent(new Event('change'));
    r.cleared = { has: 'Power(W)' in sgProjectData.rf_data[0], s: Array.from(tr2.querySelectorAll('.sg-meas-slot')).map(s => ({ t: s.textContent.trim(), b: (s.querySelector('button') || {}).textContent || '' })) };
    hot.value = '23.80'; hot.dispatchEvent(new Event('change'));
    r.back = Array.from(tr2.querySelectorAll('.sg-meas-slot')).map(s => s.textContent.trim());
    r.same = document.querySelector('#sg-project-components-body table') === marker2;
    return r;
  });
  ok('常溫改成 21 → 常溫欄換回「🎯 實測 23.8 W ↧ 套用」（只套常溫），高溫欄仍是標記',
     c.s1[0].t === '✓ 已套用實測值' && c.s1[1].t.startsWith('🎯 實測 23.8 W') && c.s1[1].b === '↧ 套用', c.s1);
  ok('按常溫欄的「↧ 套用」→ 只改常溫、兩格都變回標記', c.rtVal == 23.8 && c.afterRt.every(t => t === '✓ 已套用實測值'), c);
  ok('清空高溫（刪 key）→ 高溫欄換回「↧ 套用」', c.cleared.has === false && c.cleared.s[0].b === '↧ 套用' && c.cleared.s[1].t === '✓ 已套用實測值', c.cleared);
  ok('填 23.80（數值相同）→ 算已套用', c.back.every(t => t === '✓ 已套用實測值'), c.back);
  ok('就地更新，不整表重繪（UX 慣例 1）', c.same === true);

  console.log('\n[D] 改名 → 小標跟著名稱走');
  const d = await page.evaluate(() => {
    const inp = Array.from(document.querySelectorAll('#sg-project-components-body input[data-field="Component"]')).find(e => e.value === 'Driver');
    const tr = inp.closest('tr');
    const h0 = tr.getBoundingClientRect().height;
    inp.value = 'Driver-B1'; inp.dispatchEvent(new Event('change'));
    const r = { h0, cls: tr.className, h1: tr.getBoundingClientRect().height, s: tr.querySelector('.sg-meas-slot').textContent };
    inp.value = 'Driver'; inp.dispatchEvent(new Event('change'));
    r.cls2 = tr.className; r.s2 = tr.querySelector('.sg-meas-slot').textContent.trim();
    return r;
  });
  ok('改成沒有實測值的名稱 → 小標消失、列恢復原本高度', d.s === '' && !d.cls.includes('sg-has-meas') && d.h1 < d.h0, d);
  ok('改回來 → 小標回來', d.cls2.includes('sg-has-meas') && d.s2.startsWith('🎯 實測 5.5 W'), d);

  console.log('\n[E] 參照鎖定的元件');
  const e = await rowInfo('Ref PA');
  ok('估值＝實測值 → 照樣標「已套用實測值」；沒有套用鈕', e.hot.text === '✓ 已套用實測值' && !e.hot.btn && e.hotMid === e.rtMid, e);
  const e2 = await page.evaluate(() => {
    sgProjectData.validation_data.rf[3].pd_meas = '8.1'; sgRenderProjectComponents();
    const tr = Array.from(document.querySelectorAll('#sg-project-components-body input[data-field="Component"]')).find(e => e.value === 'Ref PA').closest('tr');
    const s = tr.querySelector('.sg-meas-slot[data-cond="hot"]');
    return { t: s.textContent.trim(), btn: !!s.querySelector('button') };
  });
  ok('估值≠實測值 → 只顯示實測值、不給套用鈕（瓦數要先解除參照）', e2.t === '🎯 實測 8.1 W' && e2.btn === false, e2);

  console.log('\n[F] 沒有實測值的列');
  const f = await rowInfo('Circulator');
  ok('不保留空間：沒有 sg-has-meas、列高跟原本一樣（≤ 40px）', !f.cls.includes('sg-has-meas') && f.h <= 40 && f.hot.text === '' && f.rt.text === '', f);

  console.log('\n[G] 元件類型：BFIC／UDC／BFIC-Driver／Synthesizer');
  const g = await page.evaluate(() => {
    const sel = document.querySelector('#sg-project-components-body select[data-field="Type"][data-cat="RF"][data-idx="3"]');
    const opts = Array.from(sel.options).map(o => o.value);
    const k = opts.indexOf('filter');
    const r = { after: opts.slice(k + 1, k + 5), count: ['BFIC', 'UDC', 'BFIC-Driver', 'Synthesizer'].map(t => opts.filter(o => o === t).length) };
    sel.value = 'BFIC'; sgOnTypeChange(sel);
    r.type = sgProjectData.rf_data[3].Type;
    r.auto = sel.closest('tr').querySelector('.sg-lim-ref select').options[0].textContent;
    const lo = document.querySelector('#sg-project-components-body select[data-field="Type"][data-cat="RF"][data-idx="5"]');
    r.lo = { val: lo.value, custom: lo.parentElement.querySelector('.sg-type-custom').classList.contains('visible') };
    r.ref = ['BFIC', 'UDC', 'BFIC-Driver', 'Synthesizer'].map(t => CompMerge.limitRef({ Component: 'X', Type: t }, 'pwr').ref);
    return r;
  });
  ok('四個新類型接在 filter 後面（RF 那一組），各出現一次', JSON.stringify(g.after) === JSON.stringify(['BFIC', 'UDC', 'BFIC-Driver', 'Synthesizer']) &&
     g.count.every(n => n === 1), g);
  ok('選 BFIC → 寫進 Type、限溫自動判定 Tj', g.type === 'BFIC' && g.auto === '自動·Tj', g);
  ok('原本 Type＝Synthesizer 的元件顯示成清單選項（不再落到「其他」自訂框）', g.lo.val === 'Synthesizer' && g.lo.custom === false, g.lo);
  ok('共用的限溫對象判定：四個新類型都是 Tj（放在 PWR 類也一樣）', g.ref.every(x => x === 'Tj'), g.ref);

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  console.log(`\n通過 ${pass} 項，失敗 ${fail} 項`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
