/*
 * 同一個人同時開著兩個工具：共用編輯鎖不可互踢（lock.holds）—— 純 Node（真的 graphDb＋假 Graph API）
 * ---------------------------------------------------------------------------
 * 鎖以帳號為準。原本任一個工具放鎖就把整把鎖刪掉（AI-Thermal 每次存檔後都會放鎖、5G-RRU 閒置 10 分鐘會放鎖）
 * → 同一個人在另一個工具被踢出編輯狀態、存檔被擋；續約也會互相縮短到期時間。
 * 這份測試兩個 repo 內容相同：拿自己的 graphDb.js 跑兩份，第二份把 LOCK_TOOL 換成另一個工具。
 *   node tests/lock-holds.test.js
 */
const fs = require('fs'), path = require('path'), vm = require('vm');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const SRC = fs.readFileSync(path.join(__dirname, '..', 'graphDb.js'), 'utf8');
const server = { etag: 1, content: '', tag() { return 'W/"' + this.etag + '"'; }, db() { return JSON.parse(this.content); },
  set(db) { this.content = JSON.stringify(db); this.etag++; } };
let clock = 0;   // 假時間（分鐘）：不用真的等
class FakeDate extends Date { constructor(...a) { if (a.length) super(...a); else super(Date.now() + clock * 60000); } static now() { return Date.now() + clock * 60000; } }

function make(tool, ttl, user) {
  const ok2 = (j, t) => ({ ok: true, status: 200, json: async () => j, text: async () => (t !== undefined ? t : JSON.stringify(j)) });
  const fetch = async (url, o = {}) => {
    if ((o.method || 'GET') === 'GET') {
      if (url.endsWith('/content')) return ok2(null, server.content);
      if (url.includes('$select=')) return ok2({ id: 'i', eTag: server.tag(), size: server.content.length });
      return ok2({ id: 'i' });
    }
    const im = o.headers['If-Match'];
    if (im && im !== server.tag()) return { ok: false, status: 412, json: async () => ({}), text: async () => '' };
    server.content = o.body; server.etag++;
    return ok2({ id: 'i', eTag: server.tag() });
  };
  const src = SRC.replace(/const LOCK_TOOL = '[^']+'/, "const LOCK_TOOL = '" + tool + "'");
  const w = {};
  vm.runInContext(src, vm.createContext({ window: w, console, setTimeout, clearTimeout, AbortController, Date: FakeDate, Promise, JSON, Blob, fetch, document: {},
    SHAREPOINT_CONFIG: { clientId: 'c', authority: 'a', redirectUri: 'r', scopes: ['x'], siteHostname: 'h', sitePath: '/s', filePath: '/S/d.json', lockTimeoutMinutes: ttl },
    msal: { PublicClientApplication: class { async initialize() {} async handleRedirectPromise() { return null; }
      getAllAccounts() { return [{ name: user, username: user + '@test.com' }]; } async acquireTokenSilent() { return { accessToken: 't' }; } } } }));
  return w.graphDb;
}
const left = (iso) => Math.round((Date.parse(iso) - FakeDate.now()) / 60000);

(async () => {
  const setup = async () => { clock = 0; server.set({ version: 1, projects: { p1: { a: 1 } } });
    const ai = make('AI-Thermal', 60, 'me'), rru = make('5G-RRU', 10, 'me'), other = make('5G-RRU', 10, 'you');
    for (const g of [ai, rru, other]) await g.initMsal();
    return { ai, rru, other }; };
  const L = () => server.db().lock;

  console.log('\n[1] 自己的 graphDb 有 LOCK_TOOL（兩個工具不同名）');
  const tool = (/const LOCK_TOOL = '([^']+)'/.exec(SRC) || [])[1];
  ok('LOCK_TOOL 是 AI-Thermal 或 5G-RRU', tool === 'AI-Thermal' || tool === '5G-RRU', tool);

  console.log('\n[2] 兩個工具都解鎖，其中一個放鎖');
  let { ai, rru, other } = await setup();
  await rru.acquireLock(); await ai.acquireLock();
  ok('鎖上記兩份持有，到期取晚的（60 分鐘）', Object.keys(L().holds).sort().join() === '5G-RRU,AI-Thermal' && left(L().expiresAt) === 60, L());
  await ai.releaseLock();
  ok('AI-Thermal 存完放鎖 → 鎖還在、是自己的、剩 5G-RRU 的 10 分鐘', L() && L().lockedByEmail === 'me@test.com' && left(L().expiresAt) === 10 && !L().holds['AI-Thermal'], L());
  let err = null; try { await other.acquireLock(); } catch (e) { err = e; }
  ok('這時別人仍拿不到鎖', !!err && err.name === 'LockError', err && err.name);
  await rru.releaseLock();
  ok('5G-RRU 也放鎖 → 整把刪掉', !L(), L());
  await other.acquireLock(); ok('別人可以拿到鎖', L().lockedByEmail === 'you@test.com');

  console.log('\n[3] 續約不互相縮短；另一個工具過期就不算');
  ({ ai, rru, other } = await setup());
  await ai.acquireLock(); await rru.acquireLock();
  ok('5G-RRU（10 分鐘）後取鎖 → 整把仍是 60 分鐘', left(L().expiresAt) === 60, left(L().expiresAt));
  clock = 30; await rru.acquireLock(); clock = 65;   // AI-Thermal 那份早就過期、5G-RRU 續約過也過期
  await other.acquireLock();
  ok('都過期 → 別人接手', L().lockedByEmail === 'you@test.com' && Object.keys(L().holds).length === 1, L());
  await rru.releaseLock();
  ok('原持有者放鎖 → 不動別人的鎖', L().lockedByEmail === 'you@test.com');
  ({ ai, rru } = await setup());
  await rru.acquireLock(); clock = 20; await ai.acquireLock();
  ok('另一個工具的持有已過期 → 不沿用', !L().holds['5G-RRU'], L().holds);
  await ai.releaseLock(); ok('→ 放鎖就整把刪掉', !L());

  console.log('\n[4] 系統管理員請離：兩個工具都要處理到');
  ({ ai, rru } = await setup());
  await ai.acquireLock(); await rru.acquireLock(); await ai.requestEvict('管理員');
  await rru.releaseLock();
  ok('一個工具處理完放鎖 → 請離旗標留給另一個', L() && L().evictRequested === true && !L().holds['5G-RRU'], L());
  await rru.acquireLock();
  ok('另一個還沒處理完時重新解鎖 → 旗標照樣留著', L().evictRequested === true, L());
  await ai.forceReleaseLock(); ok('強制清除 → 整把刪掉', !L());

  console.log('\n[5] 舊版前端寫的鎖（沒有 holds）');
  ({ rru } = await setup());
  const db = server.db(); db.lock = { lockedBy: 'me', lockedByEmail: 'me@test.com', lockedAt: new FakeDate().toISOString(), expiresAt: new FakeDate(FakeDate.now() + 60 * 60000).toISOString() }; server.set(db);
  await rru.acquireLock(); await rru.releaseLock();
  ok('同一個人取鎖、放鎖 → 跟原本一樣整把刪掉', !L(), L());

  console.log('\n通過 ' + pass + ' 項，失敗 ' + fail + ' 項');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
