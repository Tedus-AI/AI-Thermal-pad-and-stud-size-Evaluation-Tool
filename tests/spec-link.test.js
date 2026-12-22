/*
 * 同料號共用規格：同一個專案裡同一顆 IC 不同功能、瓦數不同 → 規格只維護一份 —— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 「同一顆料再建一筆」：規格共用、瓦數與備註留空、TH/ME 頁內容當起始值、名稱唯一、焦點在名稱
 *   [B] 引用端鎖定顯示（Tab1 類型／限溫／熱阻／規格書、TH/ME 頁三個尺寸、Thermal Via 的 E-PAD）
 *   [C] 改來源 → 引用端一起改；瓦數、數量、TIM、路徑各自獨立；R_jc 依各自的主散熱路徑
 *   [D] 引用已建好的另一顆：來源空的由這顆補、規格書合併、不同的先列出來問（取消＝什麼都不改）
 *   [E] 5G-RRU 改了引用端的限溫 → 只提示「與來源不同」，載入不動資料；按了才拿來源的值
 *   [F] 解除共用、刪除來源（第一個引用者接手）、來源不存在（當沒引用，存檔清標記）、改名、不會循環
 *   [G] 存檔：值寫在每一筆自己身上；快選到別的專案不帶 _spec_link；E-PAD 必填看所有引用者；未解鎖只能看
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/spec-link.test.js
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

  const sf = n => ({ path: 'SPEC/P/' + n, name: n, at: '2026-01-01', by: 'x' });
  const RTH = [{ type: 'JC_top', value: 2, primary: false }, { type: 'JC_bot', value: 0.5, primary: false }];
  const P = () => ({ P: { project_name: 'P', rf_data: [], pwr_data: [], digital_data: [
      { Component: 'LM706-3V3', _cid: 'a', Type: 'DC-DC', Qty: 2, 'Power(W)': 3, 'Limit(C)': 125, Limit_Ref: 'Tj', Rth: RTH, SpecFile: sf('LM706.pdf'), TV_ID_mil: 8, TV_Qty: 9, note: '主電源' },
      { Component: 'LM706-1V8', _cid: 'b', Qty: 1, 'Power(W)': 1.2 }, { Component: 'FPGA', _cid: 'c', Qty: 1, 'Power(W)': 30, 'Limit(C)': 100, Type: 'FPGA', SpecFile: sf('fpga.pdf') }],
    thermal_specs: { 'LM706-3V3': { heatSourceSize: '10×10', heatSourceHeight: '3', epadSize: '4×4', timType: 'Pad', bossSize: '16×16', bossSizeType: '自訂', heatDirection: 'Thermal Via', note: 'n', via: { fill: 'epoxy' } } } } });
  const comps = () => page.evaluate(() => JSON.parse(JSON.stringify(sgProjectData.digital_data)));
  const specs = () => page.evaluate(() => JSON.parse(JSON.stringify(thermalSpecs)));
  const ev = f => page.evaluate(f);

  console.log('\n[A] 同一顆料再建一筆');
  await load(P());
  await page.locator('#sg-project-components-body .sg-link-btn').first().click();
  ok('🔗 視窗打開，候選清單把名稱相近的排第一', await ev(() => document.getElementById('sg-link-modal').style.display === 'flex' && /LM706-1V8/.test(document.querySelector('.sg-link-row').textContent)));
  await page.locator('#sg-link-dup button').click();
  let c = await comps(), s = await specs();
  const foc = await ev(() => document.activeElement.value);
  ok('插在原本那列下面、名稱唯一、焦點在名稱', c[1].Component === 'LM706-3V3 (2)' && foc === 'LM706-3V3 (2)' && c.length === 4, { c: c[1], foc });
  ok('規格共用、瓦數與備註不帶、數量 1', c[1]._spec_link === 'a' && c[1]._cid !== 'a' && c[1]['Limit(C)'] === 125 && c[1].SpecFile.name === 'LM706.pdf' && !('Power(W)' in c[1]) && !('note' in c[1]) && c[1].Qty === 1, c[1]);
  ok('TH/ME 頁內容當起始值（尺寸、TIM、via），備註不帶', s['LM706-3V3_(2)'].epadSize === '4×4' && s['LM706-3V3_(2)'].timType === 'Pad' && s['LM706-3V3_(2)'].via.fill === 'epoxy' && !s['LM706-3V3_(2)'].note, s);
  await page.keyboard.type('LM706-5V'); await page.keyboard.press('Tab');
  c = await comps(); s = await specs();
  ok('改名 → 共用關係與 TH/ME 頁資料都跟著', c[1].Component === 'LM706-5V' && c[1]._spec_link === 'a' && s['LM706-5V'] && !s['LM706-3V3_(2)'], c[1]);

  console.log('\n[B] 引用端鎖定顯示');
  const b = await ev(() => { sgRenderProjectComponents(); const tr = document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr');
    const r = { badge: /規格同「LM706-3V3」/.test(tr.textContent), type: !tr.children[1].querySelector('select'), lim: !tr.querySelector('td.sg-limit-col input, td.sg-limit-col select'), pw: [...tr.querySelectorAll('input')].some(i => !i.disabled && /Power\(W\)/.test(i.outerHTML)) };
    const m = document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="0"]').closest('tr'); r.master = /另有 1 顆共用/.test(m.textContent);
    switchTab('complist'); const t = document.querySelector('#comp-container tr[data-speckey="LM706-5V"]');
    r.me = ['heatSourceSize', 'heatSourceHeight', 'epadSize'].map(f => !!t.querySelector(`[data-field="${f}"]`)).join(); r.txt = t.querySelector('td.heat-source-col').textContent.replace(/\s+/g, ''); r.tim = !!t.querySelector('select[data-field="timType"]');
    switchTab('via'); viaSelect('LM706-5V'); r.via = /同料號「LM706-3V3」/.test(document.getElementById('via-form').textContent); switchTab('specgen'); return r; });
  ok('Tab1：來源標記、類型與限溫是純文字、瓦數可改；來源那列標「另有 1 顆共用」', b.badge && b.type && b.lim && b.pw && b.master, b);
  ok('TH/ME 頁三個尺寸是純文字（看得到值），TIM 可改；Thermal Via 頁 E-PAD 標示來源', b.me === 'false,false,false' && /10×10/.test(b.txt) && /4×4/.test(b.txt) && b.tim && b.via, b);

  console.log('\n[C] 改來源');
  const lim = page.locator('.sg-drag-h[data-cat="Digital"][data-idx="0"]').locator('xpath=ancestor::tr').locator('td.sg-limit-col input').first();
  await lim.fill('110');
  await ev(() => { document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="0"]').__mark = 1; });
  await lim.press('Tab'); c = await comps();
  const live = await ev(() => document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr').querySelector('td.sg-limit-col .sg-locked-val').textContent);
  const keep = await ev(() => [document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="0"]').__mark, document.activeElement.outerHTML.slice(0, 90)]);
  ok('改限溫 → 引用端資料與畫面當場跟著（不整表重繪）', c[1]['Limit(C)'] === 110 && live === '110' && keep[0] === 1, { live, keep });
  await ev(() => { const sp = sgProjectData.digital_data[0]; sgSpecStore(sp, sgSpecList(sp).concat({ path: 'SPEC/P/an.pdf', name: 'an.pdf' })); thermalSpecs['LM706-5V'].heatDirection = 'IC top';
    sp.Rth = [{ type: 'JC_top', value: 3 }, { type: 'JC_bot', value: 0.7 }]; sgSyncRjc(sp); sgLinkPush(sp, ['Rth']);
    switchTab('complist'); const i = document.querySelector('#comp-container tr[data-speckey="LM706-3V3"] [data-field="heatSourceSize"]'); i.value = '12×11'; i.onchange(); });
  await page.waitForTimeout(50);
  c = await comps(); s = await specs();
  ok('加規格書、改熱阻、改元件大小 → 引用端一起改', c[1].SpecFile.length === 2 && c[1].Rth[0].value === 3 && s['LM706-5V'].heatSourceSize === '12×11', { c: c[1], s });
  ok('R_jc 依各自的主散熱路徑（底面 0.7／頂面 3）', c[0].R_jc === 0.7 && c[1].R_jc === 3, [c[0].R_jc, c[1].R_jc]);
  ok('深拷貝，不共用同一份物件', await ev(() => sgProjectData.digital_data[0].Rth !== sgProjectData.digital_data[1].Rth));
  ok('數量、瓦數、TIM、主散熱路徑各自獨立', c[0].Qty === 2 && c[1].Qty === 1 && c[0]['Power(W)'] === 3 && !('Power(W)' in c[1]) && s['LM706-3V3'].heatDirection === 'Thermal Via' && s['LM706-5V'].heatDirection === 'IC top');

  console.log('\n[D] 引用已建好的另一顆');
  await load(P());
  await ev(() => { const x = sgProjectData.digital_data[1]; x['Limit(C)'] = 105; x.SpecFile = { path: 'SPEC/P/extra.pdf', name: 'extra.pdf' }; thermalSpecs['LM706-1V8'] = { heatSourceHeight: '9' }; delete thermalSpecs['LM706-3V3'].heatSourceHeight; window.__yes = false; sgLinkTo('Digital', 1, 'a'); });
  c = await comps();
  const cf = await ev(() => window.__confirms.join('|'));
  ok('不同的欄位先列出來問；取消 → 什麼都不改', /限溫/.test(cf) && /105/.test(cf) && !c[1]._spec_link && c[1]['Limit(C)'] === 105 && c[0].SpecFile.name === 'LM706.pdf', cf);
  await ev(() => { window.__yes = true; sgLinkTo('Digital', 1, 'a'); });
  c = await comps(); s = await specs();
  ok('確定 → 用來源的限溫；規格書合併成兩份、兩邊相同；來源空的高度由這顆補', c[1]._spec_link === 'a' && c[1]['Limit(C)'] === 125 && c[0].SpecFile.length === 2 && c[1].SpecFile.length === 2 && s['LM706-3V3'].heatSourceHeight === '9' && s['LM706-1V8'].epadSize === '4×4', { c, s });
  ok('瓦數不動', c[1]['Power(W)'] === 1.2);

  console.log('\n[E] 引用端被別的工具改過');
  const p2 = P(); Object.assign(p2.P.digital_data[1], { _spec_link: 'a', Type: 'DC-DC', 'Limit(C)': 95, Limit_Ref: 'Tj', Rth: RTH, SpecFile: sf('LM706.pdf') }); p2.P.thermal_specs['LM706-1V8'] = { heatSourceSize: '10×10', heatSourceHeight: '3', epadSize: '4×4' };
  await load(p2);
  const e1 = await ev(() => ({ t: document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr').textContent, l: sgProjectData.digital_data[1]['Limit(C)'], d: hasUnsavedEdits() }));
  ok('標「↻ 與來源不同 (1)」、載入不動資料、不算未存變更', /與來源不同 \(1\)/.test(e1.t) && e1.l === 95 && !e1.d, e1);
  await ev(() => sgLinkPull('Digital', 1)); c = await comps();
  ok('按了 → 拿來源的值', c[1]['Limit(C)'] === 125 && await ev(() => sgLinkDiff(sgProjectData.digital_data[1], sgProjectData.digital_data[0]).length) === 0);

  console.log('\n[F] 解除、刪除來源、來源不存在、循環');
  await ev(() => { sgLinkTo('Digital', 2, 'a'); }); c = await comps();
  ok('第三顆也引用同一個來源', c[2]._spec_link === 'a');
  const loop = await ev(() => { const r = sgLinkTo('Digital', 0, 'b'); return { r, l: sgProjectData.digital_data[0]._spec_link }; });
  ok('來源不能反過來引用自己的引用者', loop.r === false && !loop.l, loop);
  await ev(() => sgDeleteComp('Digital', 0)); c = await comps();
  ok('刪除來源 → 第一個引用者接手、規格都還在', c.length === 2 && !c[0]._spec_link && c[1]._spec_link === 'b' && c[0]['Limit(C)'] === 125 && c[0].SpecFile, c);
  await ev(() => sgLinkDetach('Digital', 1)); c = await comps();
  ok('解除共用 → 值保留、可以各自改', !c[1]._spec_link && c[1]['Limit(C)'] === 125 && await ev(() => !!document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr').querySelector('td.sg-limit-col input')));
  const p3 = P(); p3.P.digital_data[1]._spec_link = 'zzz'; await load(p3);
  const f = await ev(async () => { const r = { m: sgLinkMaster(sgProjectData.digital_data[1]), d: hasUnsavedEdits() }; sgProjectData.digital_data[1].Qty = 5; await saveAllTabs(); r.s = window.__db.projects.P.digital_data[1]; return r; });
  ok('來源不存在 → 當作沒有引用；存檔時清掉標記', f.m === null && !f.d && f.s.Qty === 5 && !('_spec_link' in f.s), f);

  console.log('\n[G] 存檔、快選、必填、唯讀');
  await load(P());
  const g = await ev(async () => { sgLinkTo('Digital', 1, 'a'); await saveAllTabs(); const d = window.__db.projects.P; const tree = sgBuildProjectTree(window.__db.projects, 'Digital');
    return { c: d.digital_data[1], t: d.thermal_specs['LM706-1V8'], carry: '_spec_link' in sgCarrySrc(d.digital_data[1]), ok: Array.isArray(tree) }; });
  ok('存檔：引用端自己身上就有完整的值（5G-RRU 直接讀得到）', g.c._spec_link === 'a' && g.c['Limit(C)'] === 125 && g.c.SpecFile && g.c.R_jc !== undefined && g.t.epadSize === '4×4', g);
  ok('快選到別的專案不帶 _spec_link', g.carry === false);
  const p4 = P(); p4.P.digital_data[0].TV_ID_mil = p4.P.digital_data[0].TV_Qty = 'N/A'; p4.P.digital_data[1].TV_Qty = 9; p4.P.digital_data[1]._spec_link = 'a'; p4.P.thermal_specs = {};
  await load(p4);
  const h = await ev(() => { switchTab('complist'); const q = n => { const t = document.querySelector(`#comp-container tr[data-speckey="${n}"] td.heat-source-col`); return [!!t.querySelector('input[data-field="epadSize"]'), !!t.querySelector('.epad-miss')].join(); }; const i0 = [q('LM706-3V3'), q('LM706-1V8')];
    const i = document.querySelector('#comp-container tr[data-speckey="LM706-3V3"] input[data-field="epadSize"]'); if (i) { i.value = '5×5'; i.onchange(); } return i0; });
  await page.waitForTimeout(50);
  ok('只有引用端有 Thermal Via → 來源那列也出現必填欄；填了兩列都解除', h[0] === 'true,true' && h[1] === 'false,true' && await ev(() => epadMissList().length) === 0, h);
  await load(P(), true);
  const ro = await ev(() => { const btn = document.querySelector('.sg-link-btn'); btn.click(); return { dis: btn.disabled, open: document.getElementById('sg-link-modal').style.display, dup: document.getElementById('sg-link-dup').style.display, act: document.querySelectorAll('#sg-link-list button').length, r: sgLinkTo('Digital', 1, 'a') }; });
  ok('未解鎖：視窗可以看，沒有引用／再建一筆', !ro.dis && ro.open === 'flex' && ro.dup === 'none' && ro.act === 0 && ro.r === false, ro);
  await page.keyboard.press('Escape');
  ok('Esc 關閉視窗', await ev(() => document.getElementById('sg-link-modal').style.display === 'none'));

  await done();
})().catch(e => { console.error(e); process.exit(1); });
