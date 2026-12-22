/*
 * 同料號共用規格書：同一個專案裡同一顆 IC 不同功能 → 只共用規格書檔案，其他欄位一律不碰 —— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 「同一顆料再建一筆」：規格書共用；類型／數量／瓦數／備註不照抄；其他當起始值、名稱唯一、焦點在名稱
 *   [B] 引用端：只有規格書上傳／刪除停用，類型／限溫／熱阻、TH/ME 頁尺寸、Thermal Via 的 E-PAD 都可以改
 *   [C] 改來源 → 只有規格書跟著換，其他欄位都不動
 *   [D] 引用已建好的另一顆：規格書合併；兩顆的其他欄位完全不變（BF IC 顆數不會變）；同檔名先問
 *   [E] 兩邊規格書不同 → 只提示，載入不動資料；按了才換
 *   [F] 解除共用、刪除來源（第一個引用者接手）、來源不存在（當沒引用，存檔清標記）、不會循環
 *   [G] 存檔、快選不帶 _spec_link、E-PAD 必填各看各的、未解鎖只能看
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

  const strip = x => { const y = J(x); delete y.SpecFile; delete y._spec_link; return JSON.stringify(y); };

  console.log('\n[A] 同一顆料再建一筆');
  await load(P());
  await page.locator('#sg-project-components-body .sg-link-btn').first().click();
  ok('🔗 視窗打開、寫明只共用規格書，候選清單把名稱相近的排第一', await ev(() => { const m = document.getElementById('sg-link-modal'); return m.style.display === 'flex' && /只共用規格書檔案/.test(m.textContent) && /LM706-1V8/.test(document.querySelector('.sg-link-row').textContent); }));
  await page.locator('#sg-link-dup button').click();
  let c = await comps(), s = await specs();
  const foc = await ev(() => document.activeElement.value);
  ok('插在原本那列下面、名稱唯一、焦點在名稱', c[1].Component === 'LM706-3V3 (2)' && foc === 'LM706-3V3 (2)' && c.length === 4, { c: c[1], foc });
  ok('規格書共用；類型、瓦數、備註不帶，數量 1', c[1]._spec_link === 'a' && c[1]._cid !== 'a' && c[1].SpecFile.name === 'LM706.pdf' && !c[1].Type && !('Power(W)' in c[1]) && !('note' in c[1]) && c[1].Qty === 1, c[1]);
  ok('限溫、TH/ME 頁內容照抄當起始值，備註不帶', c[1]['Limit(C)'] === 125 && s['LM706-3V3_(2)'].epadSize === '4×4' && s['LM706-3V3_(2)'].via.fill === 'epoxy' && !s['LM706-3V3_(2)'].note, s);
  await page.keyboard.type('LM706-5V'); await page.keyboard.press('Tab');
  c = await comps(); s = await specs();
  ok('改名 → 共用關係與 TH/ME 頁資料都跟著', c[1].Component === 'LM706-5V' && c[1]._spec_link === 'a' && s['LM706-5V'] && !s['LM706-3V3_(2)'], c[1]);

  console.log('\n[B] 引用端只有規格書跟著來源');
  const b = await ev(() => { sgRenderProjectComponents(); const row = i => document.querySelector(`.sg-drag-h[data-cat="Digital"][data-idx="${i}"]`).closest('tr'), tr = row(1);
    const r = { badge: /規格書同「LM706-3V3」/.test(tr.textContent), type: !!tr.children[1].querySelector('select:not([disabled])'), lim: !!tr.querySelector('td.sg-limit-col input:not([disabled])') && !!tr.querySelector('td.sg-limit-col select:not([disabled])'),
      up: tr.querySelector('.sg-spec-up').disabled, upM: row(0).querySelector('.sg-spec-up').disabled, tip: tr.querySelector('.sg-spec-up').title, master: /另有 1 顆共用/.test(row(0).textContent) };
    sgRthOpen('Digital', 1); r.rth = document.getElementById('sg-rth-save').style.display !== 'none'; sgRthClose();
    switchTab('complist'); const t = document.querySelector('#comp-container tr[data-speckey="LM706-5V"]');
    thermalSpecs['LM706-5V'].heatDirection = 'Thermal Via'; renderAllCategories(); const t2 = document.querySelector('#comp-container tr[data-speckey="LM706-5V"]');
    r.me = ['heatSourceSize', 'heatSourceHeight', 'epadSize'].map(f => !!t2.querySelector(`input[data-field="${f}"]`)).join();
    switchTab('via'); viaSelect('LM706-5V'); r.via = !!document.querySelector('#via-form input[data-fid="epad"]'); switchTab('specgen'); return r; });
  ok('Tab1：標出規格書來源；類型、限溫、限溫對象、熱阻都可改', b.badge && b.type && b.lim && b.rth && b.master, b);
  ok('規格書的上傳鈕只在來源那列可用，提示指路', b.up && !b.upM && /LM706-3V3/.test(b.tip), b);
  ok('TH/ME 頁三個尺寸、Thermal Via 頁 E-PAD 都可以改', b.me === 'true,true,true' && b.via, b);

  console.log('\n[C] 改來源');
  const c0 = strip((await comps())[1]), s0 = JSON.stringify((await specs())['LM706-5V']);
  const lim = page.locator('.sg-drag-h[data-cat="Digital"][data-idx="0"]').locator('xpath=ancestor::tr').locator('td.sg-limit-col input').first();
  await lim.fill('110'); await lim.press('Tab');
  await ev(() => { const sp = sgProjectData.digital_data[0]; sp.Type = 'BFIC'; sp.Qty = 24; sgSpecStore(sp, sgSpecList(sp).concat({ path: 'SPEC/P/an.pdf', name: 'an.pdf' }));
    switchTab('complist'); const q = (f, v) => { const i = document.querySelector(`#comp-container tr[data-speckey="LM706-3V3"] [data-field="${f}"]`); i.value = v; i.onchange(); }; q('heatSourceSize', '12×11'); q('epadSize', '7×7'); switchTab('specgen'); });
  await page.waitForTimeout(50);
  c = await comps(); s = await specs();
  ok('加規格書 → 引用端一起換，深拷貝', c[1].SpecFile.length === 2 && await ev(() => sgProjectData.digital_data[0].SpecFile[0] !== sgProjectData.digital_data[1].SpecFile[0]), c[1]);
  ok('來源改限溫、類型、數量、尺寸、E-PAD → 引用端完全不動', c[0]['Limit(C)'] === 110 && s['LM706-3V3'].epadSize === '7×7' && strip(c[1]) === c0 && JSON.stringify(s['LM706-5V']) === s0, { c: c[1], s });

  console.log('\n[D] 引用已建好的另一顆（BF IC 同一顆料、另一個功能）');
  const PB = () => { const p = P(); Object.assign(p.P.digital_data[0], { Type: 'BFIC', Qty: 24 }); Object.assign(p.P.digital_data[1], { Type: 'BFIC-Driver', Qty: 4, 'Limit(C)': 105, Limit_Ref: 'Tc', R_jc: 9, SpecFile: sf('extra.pdf') });
    p.P.thermal_specs['LM706-1V8'] = { heatSourceSize: '3×3', heatSourceHeight: '9' }; delete p.P.thermal_specs['LM706-3V3'].heatSourceHeight; return p; };
  await load(PB());
  const d0 = (await comps()).map(strip), t0 = JSON.stringify(await specs());
  await ev(() => sgLinkTo('Digital', 1, 'a'));
  c = await comps();
  ok('規格書合併成兩份、兩邊相同', c[1]._spec_link === 'a' && c[0].SpecFile.length === 2 && JSON.stringify(c[0].SpecFile) === JSON.stringify(c[1].SpecFile), c);
  ok('兩顆的其他欄位、TH/ME 頁內容完全不變，也不必問', JSON.stringify(c.map(strip)) === JSON.stringify(d0) && JSON.stringify(await specs()) === t0 && await ev(() => window.__confirms.length === 0), c);
  ok('BF IC 顆數（類型 BFIC 的數量加總）仍是 24', c.filter(x => x.Type === 'BFIC').reduce((n, x) => n + x.Qty, 0) === 24);
  const pd = PB(); pd.P.digital_data[1].SpecFile = { path: 'SPEC/Q/LM706.pdf', name: 'LM706.pdf' }; await load(pd);
  await ev(() => { window.__yes = false; sgLinkTo('Digital', 1, 'a'); }); c = await comps();
  ok('同檔名、不同檔 → 先問；取消什麼都不改', await ev(() => /LM706\.pdf/.test(window.__confirms.join())) && !c[1]._spec_link && c[1].SpecFile.path === 'SPEC/Q/LM706.pdf', c[1]);
  await ev(() => { window.__yes = true; sgLinkTo('Digital', 1, 'a'); }); c = await comps();
  ok('確定 → 用來源那一份', c[1].SpecFile.path === 'SPEC/P/LM706.pdf', c[1]);

  console.log('\n[E] 兩邊規格書不同');
  const p2 = P(); Object.assign(p2.P.digital_data[1], { _spec_link: 'a', Type: 'LDO', 'Limit(C)': 95, SpecFile: sf('old.pdf') });
  await load(p2);
  const e1 = await ev(() => ({ t: document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr').textContent, f: sgProjectData.digital_data[1].SpecFile.name, d: hasUnsavedEdits() }));
  ok('標「↻ 規格書與來源不同」、載入不動資料、不算未存變更', /規格書與來源不同/.test(e1.t) && e1.f === 'old.pdf' && !e1.d, e1);
  await ev(() => sgLinkPull('Digital', 1)); c = await comps();
  ok('按了 → 只換規格書', c[1].SpecFile.name === 'LM706.pdf' && c[1].Type === 'LDO' && c[1]['Limit(C)'] === 95, c[1]);

  console.log('\n[F] 解除、刪除來源、來源不存在、循環');
  await ev(() => { sgLinkTo('Digital', 2, 'a'); }); c = await comps();
  ok('第三顆也引用同一個來源', c[2]._spec_link === 'a');
  const loop = await ev(() => { const r = sgLinkTo('Digital', 0, 'b'); return { r, l: sgProjectData.digital_data[0]._spec_link }; });
  ok('來源不能反過來引用自己的引用者', loop.r === false && !loop.l, loop);
  await ev(() => sgDeleteComp('Digital', 0)); c = await comps();
  ok('刪除來源 → 第一個引用者接手、規格書都還在', c.length === 2 && !c[0]._spec_link && c[1]._spec_link === 'b' && c[0]['Limit(C)'] === 95 && c[0].SpecFile, c);
  await ev(() => sgLinkDetach('Digital', 1)); c = await comps();
  ok('解除共用 → 規格書保留、可以各自上傳', !c[1]._spec_link && !!c[1].SpecFile && c[1]['Limit(C)'] === 100 && await ev(() => !document.querySelector('.sg-drag-h[data-cat="Digital"][data-idx="1"]').closest('tr').querySelector('.sg-spec-up').disabled), c[1]);
  const p3 = P(); p3.P.digital_data[1]._spec_link = 'zzz'; await load(p3);
  const f = await ev(async () => { const r = { m: sgLinkMaster(sgProjectData.digital_data[1]), d: hasUnsavedEdits() }; sgProjectData.digital_data[1].Qty = 5; await saveAllTabs(); r.s = window.__db.projects.P.digital_data[1]; return r; });
  ok('來源不存在 → 當作沒有引用；存檔時清掉標記', f.m === null && !f.d && f.s.Qty === 5 && !('_spec_link' in f.s), f);

  console.log('\n[G] 存檔、快選、必填、唯讀');
  await load(P());
  const g = await ev(async () => { sgLinkTo('Digital', 1, 'a'); await saveAllTabs(); const d = window.__db.projects.P; const tree = sgBuildProjectTree(window.__db.projects, 'Digital');
    return { c: d.digital_data[1], t: d.thermal_specs['LM706-1V8'], carry: '_spec_link' in sgCarrySrc(d.digital_data[1]), ok: Array.isArray(tree) }; });
  ok('存檔：引用端只多了規格書與標記', g.c._spec_link === 'a' && g.c.SpecFile.name === 'LM706.pdf' && !('Limit(C)' in g.c) && !g.c.Type && !g.c.Rth && !(g.t && g.t.epadSize), g);
  ok('快選到別的專案不帶 _spec_link', g.carry === false);
  const p4 = P(); p4.P.digital_data[0].TV_ID_mil = p4.P.digital_data[0].TV_Qty = 'N/A'; p4.P.digital_data[1].TV_Qty = 9; p4.P.digital_data[1]._spec_link = 'a'; p4.P.thermal_specs = {};
  await load(p4);
  const h = await ev(() => { switchTab('complist'); return ['LM706-3V3', 'LM706-1V8'].map(n => !!document.querySelector(`#comp-container tr[data-speckey="${n}"] input.epad-miss[data-field="epadSize"]`)); });
  ok('E-PAD 必填各看各的：只有填了 TH Via 的那一列要填', !h[0] && h[1], h);
  await load(P(), true);
  const ro = await ev(() => { const btn = document.querySelector('.sg-link-btn'); btn.click(); return { dis: btn.disabled, open: document.getElementById('sg-link-modal').style.display, dup: document.getElementById('sg-link-dup').style.display, act: document.querySelectorAll('#sg-link-list button').length, r: sgLinkTo('Digital', 1, 'a') }; });
  ok('未解鎖：視窗可以看，沒有引用／再建一筆', !ro.dis && ro.open === 'flex' && ro.dup === 'none' && ro.act === 0 && ro.r === false, ro);
  await page.keyboard.press('Escape');
  ok('Esc 關閉視窗', await ev(() => document.getElementById('sg-link-modal').style.display === 'none'));

  await done();
})().catch(e => { console.error(e); process.exit(1); });
