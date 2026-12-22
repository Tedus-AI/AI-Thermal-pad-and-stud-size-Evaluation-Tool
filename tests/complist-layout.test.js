/*
 * TH/ME-專案元件清單（Tab2）版面與備註 icon —— headless 驗證
 * ---------------------------------------------------------------------------
 * 驗證情境：
 *   [A] 版面：22 吋（1920）、17 吋筆電（125% 縮放＝1536；1600）、1440、1366 都沒有橫向捲軸
 *       （整頁與每一張表），欄位順序不變，代表性的值沒有被截斷，鎖定值與 ✂ 同一行
 *   [B] 右側浮動工具列在預設位置時不蓋住最右邊的「備註」欄；工具列被拖走（.gm-moved）就不讓位
 *   [C] 備註欄是 📝 icon（與 EE/RF/PWR 頁、模擬與實測驗證頁同一套）：沒寫反灰、有寫上色；
 *       滑過顯示完整內容；點開視窗編輯 → 寫回 thermal_specs[key].note；清空 → 刪 key
 *       （spec 空了整個刪）；算未存變更；存檔寫進資料庫；重繪後展開中的「被隱藏的元件」維持展開、捲動位置不跳
 *   [D] 未解鎖：📝 仍可點開檢視（唯讀、沒有「確定」），不跳「唯讀狀態」提示
 *   [E] 匯出：Excel／PDF 的備註仍是文字，PDF 保留換行
 *
 * 執行：
 *   npx http-server . -p 8125 -c-1 &      # 於 repo 根目錄
 *   node tests/complist-layout.test.js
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

const NAMES = ['XCZU67DR-FFVE1156', 'U850-Si5518', '2GB_DDR', 'SFP', 'Q6505-PSMQC094N10NS2', 'U1451-LM706A0', 'U6300-LM706A0', 'L1452-TMPA1004S'];
const LONG_NOTE = 'FPGA 主晶片，熱點在右下角\n需確認 Coin 尺寸與 PCB 開孔是否一致';
const PROJ = () => ({
  project_name: 'Layout', global_params: {},
  rf_data: [{ Component: 'PA-BLM10D3438-50ABG', Qty: 2, 'Power(W)': 30.5 }, { Component: 'Driver', Qty: 4, 'Power(W)': 1.25 }],
  digital_data: NAMES.map((n, i) => ({ Component: n, Qty: 1, 'Power(W)': [25, 1.2, 0.8, 1.5, 3.2, 0.9, 0.9, 0.3][i] })),
  pwr_data: [{ Component: 'U1205-MPQ8785GMJT', Qty: 3, 'Power(W)': 2.1 }],
  thermal_specs: {
    'XCZU67DR-FFVE1156': { heatSourceSize: '35×35', heatSourceHeight: '3.2', timType: 'Pad', timModel: 'TG-A1250', padAuto: true, bossSizeType: '自動帶入', bossSize: '37×37', bossSurface: '表面刻花', timThickness: '1.5', timSize: '35×35', heatDirection: 'Copper Coin', icToHSK: '1.7', note: LONG_NOTE },
    'U850-Si5518': { heatSourceSize: '12.5×12.5', heatSourceHeight: '0.9', timType: 'Putty', padAuto: true, bossSizeType: '自訂', bossSize: '12.5×12.5', bossSurface: '表面光滑', timThickness: '0.5', timSize: '12.5×12.5', heatDirection: 'Thermal Via', epadSize: '4.6×4.6', icToHSK: '0.5' },
    '2GB_DDR': { heatSourceSize: '7.5×13.5', heatSourceHeight: '1.2', timType: 'Grease', bossSizeType: '無凸台，刻花定位', heatDirection: 'IC top', icToHSK: '直觸', note: '短備註' },
    'SFP': { heatSourceSize: '14×48', timType: 'Pad', bossSizeType: '自訂', bossSize: '12.5×12.5', icToHSK: '2.35', heatDirection: 'IC top', timThickness: '0.05mm以下' },
    'U1451-LM706A0': { heatDirection: 'IC bot' },
    'U1205-MPQ8785GMJT': { note: '只有備註' },
  },
  hidden_components: { 'L1452-TMPA1004S': true },
});
const TIM_LIB = { a: { model: 'TG-A1250', timType: 'Pad', k: 12.5, thickness: 1.5, gapThickness: 1.2 } };

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
    try { localStorage.clear(); } catch (e) {}
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof renderAllCategories === 'function' && typeof saveAllTabs === 'function' && window.CompMerge);

  const seed = (projects) => page.evaluate(([projects, timLib]) => {
    window.__db = { projects: JSON.parse(JSON.stringify(projects)), tim_library: timLib };
    isProtected = false;
    dbAdapter.isReady = () => true;
    dbAdapter.isSharePointMode = () => false;
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? JSON.parse(JSON.stringify(d)) : null; };
    dbAdapter.getCollection = async (c) => JSON.parse(JSON.stringify(window.__db[c] || {}));
    dbAdapter.releaseLock = async () => {};
    dbAdapter.writeBatch = async (ops) => {
      const plan = ops.map(o => { const cur = (window.__db[o.col] || {})[o.id];
        return { o, f: typeof o.fields === 'function' ? o.fields(cur ? JSON.parse(JSON.stringify(cur)) : null) : o.fields }; });
      plan.forEach(({ o, f }) => { window.__db[o.col][o.id] = Object.assign({}, window.__db[o.col][o.id] || {}, JSON.parse(JSON.stringify(f))); });
    };
    window._ensureLockBeforeWrite = async () => true;
    timLibrary = JSON.parse(JSON.stringify(timLib));
    sgProjectId = null; sgProjectData = null; currentProjectId = null; currentProjectData = null;
  }, [projects, TIM_LIB]);
  const loadTab2 = () => page.evaluate(async () => {
    const s = document.getElementById('project-select');
    s.innerHTML = '<option value="">--</option><option value="X">X</option>'; s.value = 'X';
    await onProjectChange(); switchTab('complist');
    await new Promise(r => setTimeout(r, 50));   // 型號庫背景載入完會再重繪一次
    document.querySelectorAll('#comp-container details.hidden-comp-zone').forEach(d => { d.open = true; });
  });

  await seed({ X: PROJ() });
  await loadTab2();

  console.log('\n[A] 版面：各種寬度都沒有橫向捲軸');
  const ths = await page.evaluate(() => [...document.querySelector('#comp-container table.comp-table thead tr').children].map(t => t.textContent.replace(/\s+/g, '')));
  ok('欄位順序不變（16 欄，備註在最後；元件大小｜E-PAD、TIM 類型｜型號、凸台模式｜大小各有兩個子欄名）', ths.join('|') === '隱藏|#|元件名稱|規格書|數量|發熱瓦數(W)|元件大小(mm)E-PAD(mm)|元件高度max(mm)|TIM類型TIM型號|凸台模式凸台大小(mm)|凸台表面處理|TIM厚度(mm)|TIMSize(mm)|主散熱路徑|IC距離HSK|備註', ths);
  const probe = () => page.evaluate(() => {
    const de = document.documentElement;
    const wraps = [...document.querySelectorAll('#comp-container .comp-table-wrap')].filter(w => w.offsetParent);
    const over = wraps.map(w => w.scrollWidth - w.clientWidth).filter(d => d > 0);
    // 代表性的值有沒有被截斷：輸入框看 scrollWidth；下拉看選到的文字＋箭頭是否放得下
    const cut = [];
    const ctx = document.createElement('canvas').getContext('2d');
    document.querySelectorAll('#comp-container .comp-table td.editable-cell').forEach(td => {
      td.querySelectorAll('input:not([disabled])').forEach(el => {
        if (el.offsetParent && el.value && el.scrollWidth > el.clientWidth + 1) cut.push(el.dataset.field + '=' + el.value);
      });
      td.querySelectorAll('select').forEach(sel => {
        if (!sel.offsetParent || sel.dataset.field === 'timModel') return;   // 型號名不限長度，下拉本來就可能截
        const t = sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].text : '';
        const cs = getComputedStyle(sel); ctx.font = cs.fontSize + ' ' + cs.fontFamily;
        const need = ctx.measureText(t).width + (cs.appearance === 'none' ? 0 : 18) +   /* 有 2R 鈕的下拉用自己的小箭頭，已含在右內距 */
           parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
        if (need > sel.clientWidth + 1) cut.push(sel.dataset.field + '=' + t + ' (' + Math.round(need) + '>' + sel.clientWidth + ')');
      });
    });
    // 鎖定值與 ✂ 要在同一行
    const split = [...document.querySelectorAll('#comp-container td.lock-cell')].filter(td => {
      const v = td.querySelector('.tim-locked-val'), b = td.querySelector('.tim-unlock-btn');
      return v && b && Math.abs(v.getBoundingClientRect().top - b.getBoundingClientRect().top) > 6;
    }).length;
    return { doc: de.scrollWidth - de.clientWidth, over, cut, split, tables: wraps.length };
  });
  for (const w of [1920, 1600, 1536, 1519, 1440, 1366]) {   // 1519＝17 吋筆電 125%（1536）扣掉 Windows 捲軸
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(80);
    const p = await probe();
    ok(`${w}px：整頁與 ${p.tables} 張表都沒有橫向捲軸`, p.doc <= 0 && p.over.length === 0, p);
    ok(`${w}px：值沒有被截斷（12.5×12.5、無凸台，刻花定位、0.05mm以下、Copper Coin…）、鎖定值與 ✂ 同一行`, p.cut.length === 0 && p.split === 0, p);
  }

  console.log('\n[A2] 一格兩個值的三欄：每個子欄名對齊在自己的值上方（使用者回報：並排後看不出哪個是哪個）');
  const pair = () => page.evaluate(() => {
    const cx = el => { const r = el.getBoundingClientRect(); return (r.left + r.right) / 2; };
    const vis = el => !!el && el.getClientRects().length > 0;
    const tr = [...document.querySelectorAll('#comp-container table.comp-table tbody tr')].find(r => r.offsetParent && r.querySelector('td.heat-source-col .epad-sub:not(.na)') && r.querySelector('td.tim-type-col .tim-model-sub') && r.querySelector('td.boss-size-col > .cell-select'));
    if (!tr) return null;
    const th = c => tr.closest('table').querySelector('thead th.' + c);
    const one = (c, a, b) => { const h = th(c), td = tr.querySelector('td.' + c), A = td.querySelector(a), B = td.querySelector(b), ha = h.querySelector('.th2-a'), hb = h.querySelector('.th2-b');
      const cy = el => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; }, RR = el => { const r = el.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; };
      return { side: Math.abs(cy(A) - cy(B)) < 8, hbVis: vis(hb), da: Math.round(Math.abs(cx(ha) - cx(A))), db: vis(hb) ? Math.round(Math.abs(cx(hb) - cx(B))) : null,
               stackedHead: hb && vis(hb) && hb.getBoundingClientRect().top > ha.getBoundingClientRect().top + 6, ta: ha.textContent.replace(/\s+/g, ''), tb: hb.innerText.replace(/\s+/g, '') }; };
    const plain = [...document.querySelectorAll('#comp-container table.comp-table tbody tr')].find(r => r.offsetParent && r.querySelector('td.heat-source-col .epad-sub.na'));
    const dash = plain ? [...plain.querySelectorAll('td.heat-source-col .epad-na')].filter(vis).map(e => e.textContent).join('') : '';
    const naLabel = !!plain && vis(plain.querySelector('.epad-sub.na .epad-label'));
    const hs = plain.querySelector('td.heat-source-col .cell-input'), hth = plain.closest('table').querySelector('thead th.heat-source-col .th2-a');
    return { size: one('heat-source-col', '.cell-input[data-field="heatSourceSize"]', '.epad-sub .cell-input'), tim: one('tim-type-col', '.cell-select[data-field="timType"]', '.tim-model-sub'),
             boss: one('boss-size-col', '.cell-select', '.cell-input, .tim-locked-val'), epadLabel: vis(tr.querySelector('.epad-label')), rowH: Math.round(tr.getBoundingClientRect().height),
             dash, naLabel, plainDa: Math.round(Math.abs(cx(hth) - cx(hs))) };
  });
  for (const w of [1920, 1536, 1519]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(450);   // 輸入框有寬度轉場，等它走完再量
    const q = await pair();
    ok(`${w}px：三欄都並排、列高 ≤ 46px（原本上下疊 72px 以上）`, q && q.size.side && q.tim.side && q.boss.side && q.rowH <= 46, q);
    ok(`${w}px：子欄名在自己的值正上方（中心差 ≤ 8px）：元件大小｜E-PAD、TIM 類型｜TIM 型號、凸台模式｜凸台大小`,
       q && [q.size, q.tim, q.boss].every(c => c.hbVis && c.da <= 8 && c.db <= 8) && q.size.tb === 'E-PAD(mm)' && q.tim.tb === 'TIM型號' && q.boss.tb === '凸台大小(mm)', q);
    ok(`${w}px：格子裡的「E-PAD」小標籤收掉（表頭已經寫了）；沒有 E-PAD 的列在那個位置畫「—」、元件大小留在自己的子欄`, q && !q.epadLabel && /—/.test(q.dash) && q.plainDa <= 8, q);
  }
  for (const w of [1440, 1366]) {
    await page.setViewportSize({ width: w, height: 900 }); await page.waitForTimeout(450);   // 輸入框有寬度轉場，等它走完再量
    const q = await pair();
    ok(`${w}px：放不下 → 照舊上下疊，表頭也上下疊（TIM 類型／型號、凸台模式／大小），元件大小／E-PAD 也是（使用者回報：17 吋 E-PAD 欄位消失），不需要 E-PAD 的列也看得到位置`,
       q && !q.size.side && !q.tim.side && !q.boss.side && q.tim.stackedHead && q.boss.stackedHead && q.tim.tb === '型號' && q.boss.tb === '大小(mm)' && q.size.hbVis && q.size.stackedHead && q.size.tb === 'E-PAD(mm)' && q.epadLabel && q.naLabel && /—/.test(q.dash), q);
  }

  console.log('\n[B] 右側浮動工具列已移除（解鎖／儲存在頂端固定工具列）→ 備註欄不會被蓋住、表格用滿寬度');
  const noteHit = () => page.evaluate(() => {
    const btns = [...document.querySelectorAll('#comp-container .comp-table .note-col .sg-note-btn')].filter(b => b.offsetParent);
    const b = btns[0]; b.scrollIntoView({ block: 'center' });
    const r = b.getBoundingClientRect(), e = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    return { rail: !!document.getElementById('gm-rail') || !!document.getElementById('tc-rail-wrapper'), hit: e === b || b.contains(e),
             pad: getComputedStyle(document.getElementById('tab-complist')).paddingRight };
  });
  for (const w of [1366, 1536, 1600, 1920]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(80);
    const g = await noteHit();
    ok(`${w}px：沒有浮動工具列、📝 點得到、頁面不必讓位（padding 0）`, !g.rail && g.hit && g.pad === '0px', g);
  }
  await page.setViewportSize({ width: 1536, height: 900 });

  console.log('\n[C] 備註 📝 icon');
  const sel = (n) => `#comp-container tr[data-speckey="${n}"] button.sg-note-btn`;
  const C1 = await page.evaluate(([a, b]) => {
    const x = document.querySelector(a), y = document.querySelector(b);
    return { has: x.classList.contains('has-note'), none: !y.classList.contains('has-note'), grey: getComputedStyle(y).filter, color: getComputedStyle(x).filter,
      input: !!document.querySelector('#comp-container input[data-field="note"]'), w: Math.round(x.closest('td').getBoundingClientRect().width) };
  }, [sel('XCZU67DR-FFVE1156'), sel('U6300-LM706A0')]);
  ok('有寫 → 上色、沒寫 → 反灰；表格裡不再有備註輸入框；欄寬 ≤ 50px', C1.has && C1.none && /grayscale/.test(C1.grey) && C1.color === 'none' && !C1.input && C1.w <= 50, C1);
  const hoverOn = async (s) => { await page.evaluate((s) => document.querySelector(s).scrollIntoView({ block: 'center' }), s);
    await page.waitForTimeout(400); await page.hover(s); await page.waitForTimeout(80); };
  await hoverOn(sel('XCZU67DR-FFVE1156'));
  const tip = await page.evaluate(() => { const t = document.querySelector('.note-tip'); return t && { h: t.querySelector('.note-tip-h').textContent, b: t.querySelector('.note-tip-b').textContent }; });
  ok('滑過顯示完整內容（含換行）與元件名稱', tip && tip.b === LONG_NOTE && /XCZU67DR-FFVE1156/.test(tip.h), tip);
  await hoverOn(sel('U6300-LM706A0'));
  ok('沒寫的滑過：提示「尚未填寫備註・點一下新增」', await page.evaluate(() => /尚未填寫備註/.test(document.querySelector('.note-tip')?.textContent || '')));

  const y0 = await page.evaluate(() => window.scrollY);
  await page.click(sel('U6300-LM706A0'));
  const M1 = await page.evaluate(() => ({ open: document.getElementById('sg-note-modal').style.display === 'flex', v: document.getElementById('sg-note-text').value, who: document.getElementById('sg-note-comp').textContent }));
  ok('點開編輯視窗：空白、標出元件名稱', M1.open && M1.v === '' && /U6300-LM706A0/.test(M1.who), M1);
  await page.fill('#sg-note-text', '  凸台需加高 0.2\n待 ME 確認  ');
  await page.click('#sg-note-save');
  const C2 = await page.evaluate(([s]) => {
    const b = document.querySelector(s);
    return { note: (thermalSpecs['U6300-LM706A0'] || {}).note, has: b.classList.contains('has-note'), data: b.dataset.note, dirty: hasUnsavedEdits(), y: window.scrollY,
      closed: document.getElementById('sg-note-modal').style.display === 'none',
      zoneOpen: !!document.querySelector('#comp-container details.hidden-comp-zone[data-cat="Digital"][open]') };
  }, [sel('U6300-LM706A0')]);
  ok('確定 → 寫進 thermal_specs[key].note（去頭尾空白）、icon 上色、算未存變更', C2.note === '凸台需加高 0.2\n待 ME 確認' && C2.has && C2.data === C2.note && C2.dirty && C2.closed, C2);
  ok('重繪後「被隱藏的元件」維持展開、捲動位置不跳', C2.zoneOpen && Math.abs(C2.y - y0) <= 2, { C2, y0 });
  await page.click(sel('2GB_DDR'));
  ok('點開已有的備註：帶入原文', await page.evaluate(() => document.getElementById('sg-note-text').value === '短備註'));
  await page.fill('#sg-note-text', '');
  await page.click('#sg-note-save');
  const C3 = await page.evaluate(() => ({ spec: thermalSpecs['2GB_DDR'] }));
  ok('清空 → 刪 note key、其他欄位保留', C3.spec && !('note' in C3.spec) && C3.spec.timType === 'Grease' && C3.spec.icToHSK === '直觸', C3);
  await page.click(sel('U1205-MPQ8785GMJT'));
  await page.fill('#sg-note-text', '   ');
  await page.click('#sg-note-save');
  ok('只有備註的 spec 清空 → 整個 spec 刪掉（不留空物件）', await page.evaluate(() => !('U1205-MPQ8785GMJT' in thermalSpecs)));
  await page.click(sel('XCZU67DR-FFVE1156'));
  await page.keyboard.press('Escape');
  ok('Esc 取消：不改內容', await page.evaluate((v) => thermalSpecs['XCZU67DR-FFVE1156'].note === v && document.getElementById('sg-note-modal').style.display === 'none', LONG_NOTE));
  await page.evaluate(() => saveAllTabs());
  const db = await page.evaluate(() => window.__db.projects.X.thermal_specs);
  ok('存檔：新備註寫進資料庫、清空的 key 不在了', db['U6300-LM706A0'].note === '凸台需加高 0.2\n待 ME 確認' && !('note' in db['2GB_DDR']) && !('U1205-MPQ8785GMJT' in db) && db['XCZU67DR-FFVE1156'].note === LONG_NOTE, db);

  console.log('\n[D] 未解鎖');
  await page.evaluate(() => { isProtected = true; renderAllCategories(); const t = document.getElementById('ro-toast'); if (t) t.classList.remove('show'); });
  const D1 = await page.evaluate(([s]) => ({ disabled: document.querySelector(s).disabled, sel: document.querySelector('#comp-container select[data-field="timType"]').disabled }), [sel('XCZU67DR-FFVE1156')]);
  ok('📝 仍可用（其他欄位照樣鎖住）', !D1.disabled && D1.sel, D1);
  await page.click(sel('XCZU67DR-FFVE1156'));
  const D2 = await page.evaluate(() => ({ ro: document.getElementById('sg-note-text').readOnly, save: document.getElementById('sg-note-save').style.display,
    toast: !!document.querySelector('#ro-toast.show') }));
  ok('點開是唯讀、沒有「確定」、不跳「唯讀狀態」提示', D2.ro && D2.save === 'none' && !D2.toast, D2);
  await page.keyboard.press('Escape');
  await page.evaluate(() => { isProtected = false; renderAllCategories(); });

  console.log('\n[E] 匯出');
  const E = await page.evaluate(() => {
    const cats = collectExportDataByCategory();
    const row = cats.flatMap(c => c.rows).find(r => r.name === 'XCZU67DR-FFVE1156' || r.component === 'XCZU67DR-FFVE1156');
    const html = buildPdfHtml(cats);
    return { note: row && row.note, pre: /white-space:pre-wrap;">FPGA 主晶片/.test(html) };
  });
  ok('Excel／PDF 的備註仍是文字；PDF 保留換行（pre-wrap）', E.note === LONG_NOTE && E.pre, E);

  ok('頁面無 JS 例外', errors.length === 0, errors);
  console.log(`\n通過 ${pass} 項，失敗 ${fail} 項`);
  await browser.close();
  process.exit(fail ? 1 : 0);
})();
