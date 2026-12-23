/*
 * EE/RF/PWR 頁上方的 Pd 加總（RF／Digital／PWR／Total）—— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 改瓦數、數量 → 加總立刻跟著變（原本要重新載入才會變）；正在輸入的那一格不重繪。
 *   [B] 沒填的不默默當 0 W：整類沒填 →「未填」、部分沒填 →「缺 N」、Total 標 ＊，tooltip 說明；數量 0 不算。
 *   [C] 驗證頁：估值沒填（存成 0）→ 不判「偏低 100%」。
 *   [D] 限溫疑似範例值：橫幅沒有清單符號、「確認」鈕整顆看得到（1366 寬原本被切掉）。
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/pd-total.test.js           # 可用 TEST_URL 指定網址、CHROMIUM_PATH 指定瀏覽器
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
  await page.setViewportSize({ width: 1366, height: 800 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof sgRenderProjectComponents === 'function' && typeof CompMerge === 'object');
  await page.evaluate(() => {
    isProtected = false; sgProjectId = 'P';
    sgVariantsCache = { RF: [], Digital: [], PWR: [] }; sgProjectTreeCache = { RF: [], Digital: [], PWR: [] };
    sgProjectData = { project_name: 'T', param_temp: '55',
      rf_data: [{ Component: 'PA', Type: 'Final PA', Qty: 4, 'Power(W)': 25, 'Power_RT(W)': 10, 'Limit(C)': 225 },
                { Component: 'Cavity', Type: 'filter', Qty: 1, 'Power(W)': 10, 'Limit(C)': 200 }],
      digital_data: [{ Component: 'CPU', Type: 'CPU', Qty: 1, 'Power(W)': 40, 'Limit(C)': 100 }],
      pwr_data: [{ Component: 'Spare', Type: 'LDO', Qty: 0, 'Limit(C)': 125 }] };
    sgRenderProjectComponents();
  });
  const chips = (rt) => page.evaluate((rt) => [...document.querySelectorAll((rt ? '#sg-power-row-rt' : '#sg-power-row-hot') + ' .sg-power-chip')]
    .map(e => ({ t: e.textContent.trim(), miss: e.classList.contains('is-miss'), tip: e.title })), !!rt);
  const txt = a => a.map(x => x.t).join(' | ');
  const type = (cat, field, v) => page.evaluate(([cat, field, v]) => {
    const e = document.querySelector(`input[data-cat="${cat}"][data-idx="0"][data-field="${field}"]`);
    e.focus(); e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); e.dispatchEvent(new Event('change', { bubbles: true }));
    return document.activeElement === e && e.isConnected;
  }, [cat, field, v]);

  console.log('\n[A] 改瓦數、數量 → 加總跟著變');
  let c = await chips();
  ok('一開始：RF 110、Digital 40、Total 150；數量 0 的不算缺', txt(c) === 'RF : 110 W | Digital : 40 W | PWR : 0 W | Total : 150 W' && c.every(x => !x.miss), c);
  const kept = await type('RF', 'Power(W)', '30.5');
  c = await chips();
  ok('PA 25 → 30.5 W（×4）→ RF 132、Total 172', txt(c) === 'RF : 132 W | Digital : 40 W | PWR : 0 W | Total : 172 W', txt(c));
  ok('正在輸入的那一格沒有被重繪（游標還在）', kept);
  await type('RF', 'Qty', '2'); c = await chips();
  ok('數量 4 → 2 → RF 71', c[0].t === 'RF : 71 W', txt(c));

  console.log('\n[B] 沒填的要看得出來');
  c = await chips(true);
  ok('常溫：RF 只填了 PA → 「缺1」；Digital 整類沒填 → 「未填」；Total 標 ＊', c[0].t === 'RF : 20 W 缺1' && c[1].t === 'Digital : 未填' && c[3].t === 'Total : 20 W ＊', txt(c));
  ok('用琥珀虛線標出來、tooltip 寫缺幾列與哪個條件', c[0].miss && c[1].miss && c[3].miss && /1 列/.test(c[0].tip) && /Pd@25°C/.test(c[0].tip), c[0]);
  await type('Digital', 'Power(W)', ''); c = await chips();
  ok('清空高溫瓦數 → 那一類變「未填」、不是 0 W；key 也刪掉', c[1].t === 'Digital : 未填' && /＊$/.test(c[3].t) && !(await page.evaluate(() => 'Power(W)' in sgProjectData.digital_data[0])), txt(c));

  console.log('\n[C] 驗證頁：估值沒填');
  const v = await page.evaluate(() => [0, 22].map(e => vdRowCalc({ pd_source: 'hot', pd_est: e, pd_meas: '20', temp_sim_cal: '', temp_meas: '' }, 25).pdErr));
  ok('估值 0（沒填）→ 不算誤差；有填照算 +10%', v[0] === null && Math.abs(v[1] - 10) < 1e-9, v);

  console.log('\n[D] 限溫疑似範例值的畫面（1366 寬）');
  const d = await page.evaluate(() => {
    const ul = document.querySelector('.sg-lim-sus-banner ul'), bn = document.querySelector('.sg-lim-sus-banner').getBoundingClientRect();
    const btn = document.querySelector('td .sg-lim-sus button'), r = btn.getBoundingClientRect(), td = btn.closest('td').getBoundingClientRect();
    return { ls: getComputedStyle(ul).listStyleType, inside: ul.getBoundingClientRect().left >= bn.left, btnIn: r.right <= td.right + 0.5 && r.left >= td.left - 0.5,
             hit: document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2) === btn, radius: parseFloat(getComputedStyle(btn).borderTopLeftRadius) };
  });
  ok('橫幅沒有跑到框外的清單符號', d.ls === 'none' && d.inside, d);
  ok('限溫格的「確認」鈕整顆在格子裡、按得到、跟其他按鈕同一套外觀', d.btnIn && d.hit && d.radius > 6, d);
  const w = await page.evaluate(() => { const g = document.querySelector('.sg-power-grid').getBoundingClientRect(), t = document.querySelector('#sg-power-row-rt .sg-power-chip.rt-total').getBoundingClientRect(); return { g: g.right, t: t.right }; });
  ok('加總那一排沒有超出卡片', w.t <= w.g + 0.5, w);

  ok('全程沒有未捕捉的例外', errors.length === 0, errors);
  await browser.close();
  console.log('\n通過 ' + pass + ' 項，失敗 ' + fail + ' 項');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
