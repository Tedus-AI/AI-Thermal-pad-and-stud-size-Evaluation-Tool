(function () {
/* ---- LockError ---- */
class LockError extends Error {
  constructor(lockInfo) {
    super(`資料庫已被 ${lockInfo.lockedBy} 鎖定`);
    this.name = 'LockError';
    this.lockedBy = lockInfo.lockedBy;
    this.lockedByEmail = lockInfo.lockedByEmail;
    this.lockedAt = lockInfo.lockedAt;
    this.expiresAt = lockInfo.expiresAt;
  }
}
window.LockError = LockError;

/* ---- Module state (scoped to this IIFE) ---- */
let msalInstance = null;
let msalAccount = null;
let dbCache = {};
let driveItemId = null;
let _siteId = null;
let currentLock = null;
let currentVersion = null;
let dbCorrupted = false;     // 壞檔唯讀保護：JSON 解析失敗時禁止一切寫入
let lastReadProjects = 0;    // 上次成功讀檔時的 projects 筆數（歸零保險絲基準）
let sawRealData = false;     // 本 session 是否曾持有實際資料（區分「全新空庫」vs「截斷成空檔」）
let currentEtag = null;      // 最近一次讀檔的 DriveItem eTag（樂觀並發 If-Match 基準）

/* 讀寫一律用複本：getDoc 若回傳快取的活參照，呼叫端在畫面上的試改會直接改到快取，之後任何一次
   整檔寫入（例如存 TIM 型號庫、釋放編輯鎖）就會把沒按儲存的內容寫進共用 DB；寫入時同理。 */
function _clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
/* updateDoc／writeBatch 的 fields 可以是函式：在「寫入當下的最新內容」上計算要寫的欄位
   （412 重讀後會重算），給需要三方合併的呼叫端用（compMerge.js）。函式拿到的是複本；
   丟例外 → 不寫入、原樣往外丟。 */
function _resolveFields(fields, existing) {
  return typeof fields === 'function' ? fields(existing ? _clone(existing) : null) : fields;
}

/* 外部請求一律有逾時（網路卡住時不讓畫面一直轉圈）；讀取另外自動重試（UX 慣例 11） */
const GET_TIMEOUT_MS = 30000;
const PUT_TIMEOUT_MS = 90000;
async function _fetchT(url, init, ms) {
  if (!ms) ms = GET_TIMEOUT_MS;   // 沒指定 → 讀取類的逾時（圖片／規格書的 metadata、列舉、刪除）
  const ctl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), ms) : null;
  try {
    return await fetch(url, ctl ? Object.assign({}, init, { signal: ctl.signal }) : init);
  } catch (e) {
    const err = new Error((e && e.name === 'AbortError')
      ? ('連線逾時：SharePoint ' + Math.round(ms / 1000) + ' 秒沒有回應')
      : ('網路連線失敗：' + ((e && e.message) || e)));
    err.network = true;                 // 供重試判斷（逾時／斷線）
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/* 共用編輯鎖以帳號為準，兩個工具可以由同一個人同時開著 → lock.holds 記「哪個工具持有到什麼時候」。
   一個工具放鎖（存完自動放、閒置、關頁）只拿掉自己那一份，另一個還在編輯的話鎖要留著；
   原本整把刪掉 → 另一個工具被踢出編輯狀態、存檔被擋。兩個 repo 同一段，只有 LOCK_TOOL 不同。 */
const LOCK_TOOL = 'AI-Thermal';
function _otherHolds(lock) {   // 另一個工具（5G-RRU）還沒過期的持有；沒有 holds 的鎖＝舊版前端寫的 → 空
  const out = {}, now = Date.now(), h = (lock && lock.holds) || {};
  Object.keys(h).forEach(t => { if (t !== LOCK_TOOL && Date.parse(h[t]) > now) out[t] = h[t]; });
  return out;
}
function _latestHold(holds) {
  return Object.keys(holds).map(t => holds[t]).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
}

const graphDb = {
  /* ─── MSAL Initialization ─────────────────────────────── */
  async initMsal() {
    if (msalInstance) return;

    const msalConfig = {
      auth: {
        clientId: SHAREPOINT_CONFIG.clientId,
        authority: SHAREPOINT_CONFIG.authority,
        redirectUri: SHAREPOINT_CONFIG.redirectUri
      },
      cache: {
        cacheLocation: 'localStorage',
        storeAuthStateInCookie: false
      }
    };

    msalInstance = new msal.PublicClientApplication(msalConfig);
    await msalInstance.initialize();

    // Handle redirect response (if any)
    try {
      const response = await msalInstance.handleRedirectPromise();
      if (response) {
        msalAccount = response.account;
      }
    } catch (e) {
      console.warn('[graphDb] handleRedirectPromise failed:', e);
    }

    // Restore cached account
    if (!msalAccount) {
      const accounts = msalInstance.getAllAccounts();
      if (accounts.length > 0) msalAccount = accounts[0];
    }
  },

  /* ─── Authentication ──────────────────────────────────── */
  async signIn() {
    if (!msalInstance) await this.initMsal();
    try {
      const response = await msalInstance.loginPopup({
        scopes: SHAREPOINT_CONFIG.scopes,
        prompt: 'select_account'
      });
      msalAccount = response.account;
      return { success: true, account: msalAccount };
    } catch (e) {
      if (e.errorCode === 'user_cancelled' || e.errorCode === 'popup_window_error') {
        return { success: false, reason: 'cancelled' };
      }
      throw e;
    }
  },

  async signOut() {
    if (!msalInstance) return;
    try {
      await msalInstance.logoutPopup({ account: msalAccount });
    } catch (e) {
      console.warn('[graphDb] logout failed:', e);
    }
    msalAccount = null;
    dbCache = {};
    driveItemId = null;
    _siteId = null;
    currentLock = null;
    currentVersion = null;
    dbCorrupted = false;
    currentEtag = null;
    lastReadProjects = 0;
    sawRealData = false;
  },

  isSignedIn() {
    return msalAccount !== null;
  },

  getAccountInfo() {
    if (!msalAccount) return null;
    return { name: msalAccount.name, email: msalAccount.username };
  },

  async _getAccessToken(allowInteractive = true) {
    if (!msalAccount) throw new Error('尚未登入 SharePoint');
    try {
      const response = await msalInstance.acquireTokenSilent({
        scopes: SHAREPOINT_CONFIG.scopes,
        account: msalAccount
      });
      return response.accessToken;
    } catch (e) {
      if (!allowInteractive) throw e;
      // Silent token acquisition failed — fall back to interactive (requires user gesture)
      const response = await msalInstance.acquireTokenPopup({
        scopes: SHAREPOINT_CONFIG.scopes
      });
      msalAccount = response.account;
      return response.accessToken;
    }
  },

  /* ─── Graph API Helpers ───────────────────────────────── */
  async _graphGet(url, allowInteractive = true) {
    const token = await this._getAccessToken(allowInteractive);
    // cache:'no-store' + no-cache headers prevent the browser/proxy from
    // serving a stale copy, which would make the version check read an old
    // version and falsely report a conflict.
    // 逾時、斷線、429／5xx 自動重試 2 次；其他 4xx（權限、找不到檔）直接丟出。
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (attempt) await this._sleep(600 * attempt);
      let resp;
      try {
        resp = await _fetchT(url, {
          cache: 'no-store',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Cache-Control': 'no-cache',
            'Pragma': 'no-cache'
          }
        }, GET_TIMEOUT_MS);
      } catch (e) { lastErr = e; continue; }
      if (resp.ok) return resp;
      const errText = await resp.text().catch(() => '');
      lastErr = new Error(`Graph API GET failed: ${resp.status} ${resp.statusText} — ${errText}`);
      lastErr.status = resp.status;
      if (!(resp.status === 429 || resp.status >= 500)) break;
    }
    throw lastErr;
  },

  async _graphPut(url, body, contentType = 'application/json', extraHeaders = {}) {
    const token = await this._getAccessToken(true);
    const resp = await _fetchT(url, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': contentType,
        ...extraHeaders
      },
      body: body
    }, PUT_TIMEOUT_MS);
    if (!resp.ok) {
      const errText = await resp.text().catch(() => '');
      const err = new Error(`Graph API PUT failed: ${resp.status} ${resp.statusText} — ${errText}`);
      err.status = resp.status;   // 供 _withOptimisticWrite 偵測 412 Precondition Failed
      throw err;
    }
    return resp;
  },

  /* ─── Site/Drive Resolution & File I/O ────────────────── */
  async _resolveDriveItemId() {
    if (driveItemId && _siteId) return driveItemId;

    // Step 1: Get site ID
    const siteResp = await this._graphGet(
      `https://graph.microsoft.com/v1.0/sites/${SHAREPOINT_CONFIG.siteHostname}:${SHAREPOINT_CONFIG.sitePath}`
    );
    const site = await siteResp.json();
    _siteId = site.id;

    // Step 2: Get drive item by path
    const itemResp = await this._graphGet(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${SHAREPOINT_CONFIG.filePath}`
    );
    const item = await itemResp.json();
    driveItemId = item.id;

    return driveItemId;
  },

  async _readFile(opts) {
    await this._resolveDriveItemId();
    // 先取 metadata 拿 eTag 作為樂觀並發基準。content GET 會被 302 導到下載主機，
    // 其 ETag 是儲存層的、不可用於 Graph 的 If-Match，所以要單獨取 DriveItem 的 eTag。
    // ⚠ eTag 先暫存、等內容確定採用後才提交（見下方「防版本回退」）。
    let metaEtag = null;   // 拿不到 → 採用內容時退化為無 If-Match（不比現況差）
    let metaSize = null;   // 檔案實際大小（bytes）：判斷「讀到空內容」是全新空檔還是讀取異常
    try {
      const metaResp = await this._graphGet(
        `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/items/${driveItemId}?$select=id,eTag,cTag,size`
      );
      const meta = await metaResp.json();
      metaEtag = meta.eTag || meta.cTag || null;
      if (typeof meta.size === 'number') metaSize = meta.size;
    } catch (e) {
      metaEtag = null;
    }
    const resp = await this._graphGet(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/items/${driveItemId}/content`
    );
    const text = await resp.text();
    let parsed;
    if (text.trim() === '') {
      if (sawRealData) {
        // 先前已持有實際資料、現在卻讀到空檔 → 截斷異常，保留舊快取進唯讀，
        // 絕不可 bootstrap 空骨架後寫回（否則把整份共用 DB 抹掉）。
        dbCorrupted = true;
        console.error('[graphDb] 讀到空檔但先前已有資料 → 截斷疑慮，進入唯讀保護');
        return;
      }
      if (metaSize !== 0) {
        // 本 session 第一次讀檔就讀到空內容，但檔案大小不是 0（或拿不到大小）→ 讀取異常，不是全新空檔。
        // 若照舊 bootstrap 空骨架，下一次寫入就會把整份共用 DB 抹掉 → 進唯讀，請使用者重新整理。
        dbCorrupted = true;
        console.error('[graphDb] 讀到空內容但檔案大小為 ' + metaSize + ' bytes → 讀取異常，進入唯讀保護');
        return;
      }
      // 真正的全新空檔（首次建庫）→ bootstrap 空骨架
      parsed = { rf_library: {}, digital_library: {}, pwr_library: {}, projects: {} };
      dbCorrupted = false;
    } else {
      try { parsed = JSON.parse(text); } catch (e) { parsed = null; }
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        dbCorrupted = false;
      } else {
        // 壞檔（非法 JSON / 非物件）→ 保留舊快取、進入唯讀保護。
        // 絕不可 fallback 成空骨架，否則下一次寫入會把整份共用 DB 抹掉。
        dbCorrupted = true;
        console.error('[graphDb] thermal_db.json 解析失敗 → 唯讀保護模式（保留先前快取，禁止寫入）');
        return;
      }
    }
    if (!parsed.version) parsed.version = Date.now();
    // 防版本回退：SharePoint 在「剛寫入後立即重讀」偶爾會回傳寫入前的舊內容
    // (服務端 read-after-write 延遲)。若伺服器版本比我們手上的還舊，保留記憶體
    // 較新的 dbCache，避免剛存好的變更在重載時看起來「消失」。
    // 例外（force）：412 衝突後的重讀必須以磁碟現況為準——不遞增 version 的寫入者
    // （例：5G-RRU 改版前的舊前端）、版本歷史還原都會讓磁碟 version 變小，此時拒收會讓重試
    // 把過時快取寫回、回滾他人寫入。（5G-RRU 現在每次寫入也遞增 version，見其 graphDb.js。）
    if (!(opts && opts.force) && currentVersion && parsed.version < currentVersion &&
        dbCache && Object.keys(dbCache).length) {
      console.warn(`[graphDb] 忽略較舊的讀取結果 (server v${parsed.version} < local v${currentVersion})，保留本地較新版本`);
      // ⚠ 內容不採用 → eTag 也不可換成這次讀到的：否則下一次寫入的 If-Match 會對上現在的檔案，
      //   把這份（可能已過時的）快取整檔寫回，蓋掉磁碟上的內容（例：SharePoint「版本歷史」還原、
      //   或另一個工具的寫入）。保留舊 eTag → 下一次寫入得到 412 → 以磁碟為準重讀（force）再合併。
      return;
    }
    currentEtag = metaEtag;
    dbCache = parsed;
    currentVersion = dbCache.version;
    // 記錄這次讀到的 projects 筆數，作為「歸零保險絲」的比較基準（反映磁碟現況，
    // 而非 session 高水位）：唯有「讀檔時有資料、寫檔時卻歸零」才視為記憶體異常丟失。
    lastReadProjects = Object.keys((dbCache && dbCache.projects) || {}).length;
    if (lastReadProjects > 0) sawRealData = true;
  },

  /* 寫入前安全檢查：壞檔唯讀 + projects 突然歸零保險絲 */
  _assertWritable(allowEmptyProjects) {
    if (dbCorrupted) {
      throw new Error('資料庫檔案損毀（JSON 解析失敗），已進入唯讀保護模式，本次寫入已擋下以免覆蓋共用資料庫。請至 SharePoint 檢查 thermal_db.json（文件庫「版本歷史」可還原），修復後重新整理頁面。');
    }
    if (!allowEmptyProjects) {
      const n = Object.keys((dbCache && dbCache.projects) || {}).length;
      // 上次讀檔有 projects、現在卻要寫入 0 筆 → 記憶體裡的 projects 異常丟失，擋下。
      // （磁碟本來就是空的情況 lastReadProjects===0 → 不誤擋取鎖等正常寫入。）
      if (n === 0 && lastReadProjects > 0) {
        throw new Error('安全保護：projects 集合由 ' + lastReadProjects + ' 筆突然變成 0 筆，寫入已擋下以免抹除共用資料庫。請先至 SharePoint 檢查 thermal_db.json（可用版本歷史還原）；若確認為正常狀態，重新整理頁面即可解除。');
      }
    }
  },

  async _writeFile(opts) {
    this._assertWritable(!!(opts && opts.allowEmptyProjects));
    await this._resolveDriveItemId();

    // 版本戳記照舊遞增（_readFile 防回退判斷用），但 currentVersion 改在 PUT 成功後
    // 才提交：If-Match 412 後的重讀才不會把「最新內容」誤判成回退而拒收。
    // 真正的並發衝突偵測交給 If-Match（原本寫前 GET 比對版本的做法有 TOCTOU 空窗，
    // 且 sibling 工具不會遞增 version，偵測不到它的寫入）。
    const newVersion = Math.max(Date.now(), (currentVersion ?? 0) + 1);
    dbCache.version = newVersion;
    const body = JSON.stringify(dbCache, null, 2);
    const headers = {};
    if (currentEtag) headers['If-Match'] = currentEtag;   // 自我們上次讀檔後若有人改過 → 412
    const resp = await this._graphPut(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/items/${driveItemId}/content`,
      body,
      'application/json',
      headers
    );
    currentVersion = newVersion;
    // 寫入成功 → 從 PUT 回應更新 etag 供下一次 If-Match；解析失敗就保留舊 etag
    // （下一次寫入會 412 → 自動重讀修正，安全但多一趟）。
    try {
      const item = await resp.json();
      if (item && (item.eTag || item.cTag)) currentEtag = item.eTag || item.cTag;
    } catch (e) { /* 回應無 JSON body：靠下一次 412 自癒 */ }
    // 已成功持久化含 projects 的資料 → 標記本 session 曾有實際資料（截斷偵測用）
    if (Object.keys((dbCache && dbCache.projects) || {}).length > 0) sawRealData = true;
  },

  _sleep(ms) { return new Promise(r => setTimeout(r, ms)); },

  // 樂觀並發寫入：在「目前快取」上套用 mutateFn 後寫檔；若期間他人改過檔案（If-Match 412），
  // 重讀最新內容＋新 etag，再於最新狀態上重跑 mutateFn 後重試。最多 4 次。
  // mutateFn(cache) 可：(a) 直接改 cache 後 return（預設要寫）；(b) return {skipWrite:true} 不寫；
  // (c) return {value:x} 帶回傳值；(d) throw（如 LockError）→ 立即往外丟、不重試。
  async _withOptimisticWrite(mutateFn, opts) {
    const MAX = 4;
    for (let attempt = 0; ; attempt++) {
      // 在複本上套用、寫入成功才算數：寫入失敗（權限不足、重試用盡、唯讀保護…）時快取退回寫入前。
      // ⚠ 原本直接改 dbCache → 存檔失敗後那份「沒存成功」的修改留在快取裡，之後任何一次整檔寫入
      //   （釋放編輯鎖、登入紀錄、存 TIM 型號庫）會把它一起寫進共用 DB；重新載入專案也會讀到它。
      const base = dbCache;
      const draft = _clone(base) || {};
      const decision = mutateFn(draft) || {};
      if (decision.skipWrite) return decision.value;
      dbCache = draft;
      try {
        await this._writeFile(opts);
        return decision.value;
      } catch (e) {
        if (dbCache === draft) dbCache = base;   // 沒寫成功 → 退回（下面的重讀會再換成磁碟上的最新內容）
        // 412：別人改過 → 以磁碟為準重讀後在最新狀態上重算；逾時／斷線／429／5xx：不確定有沒有寫成功 →
        // 一樣重讀再試（帶 If-Match：若其實已寫成功會得到 412 再重讀，不會蓋掉任何人的寫入）
        const retryable = e && (e.status === 412 || e.network || e.status === 429 || e.status >= 500);
        if (retryable && attempt < MAX) {
          await this._sleep(120 * (attempt + 1));
          // 取得最新內容＋新 etag（force：衝突解決讀取一律以磁碟為準），
          // 下一圈在最新狀態上重跑 mutateFn
          await this._readFile({ force: true });
          continue;
        }
        throw e;
      }
    }
  },

  /* ─── Pessimistic Locking ─────────────────────────────── */
  async acquireLock() {
    if (!msalAccount) throw new Error('尚未登入 SharePoint');

    await this._readFile();   // 取最新狀態＋etag：明顯已被鎖時可即時丟 LockError

    // 取鎖檢查與寫入透過 If-Match 構成原子 check-and-set：
    // 若他人在我們讀檔後、寫入前搶先取鎖，PUT 會 412 → 重讀後重跑此函式，
    // 看到對方的有效鎖即丟 LockError，不會兩人同時取得鎖。
    const renewing = !!currentLock;   // 本 session 已持鎖 → 這次是續約
    const lock = await this._withOptimisticWrite((cache) => {
      const now = new Date();
      const existingLock = cache.lock;
      if (existingLock && existingLock.lockedByEmail && existingLock.lockedByEmail !== msalAccount.username) {
        const expiresAt = new Date(existingLock.expiresAt);
        if (expiresAt > now) throw new LockError(existingLock);
        // Lock expired — we can take it over
      }
      const expiresAt = new Date(now.getTime() + SHAREPOINT_CONFIG.lockTimeoutMinutes * 60 * 1000);
      const own = existingLock && existingLock.lockedByEmail === msalAccount.username;
      const others = own ? _otherHolds(existingLock) : {};   // 同一個人在另一個工具也解鎖著
      const holds = { ...others, [LOCK_TOOL]: expiresAt.toISOString() };
      const next = {
        lockedBy: msalAccount.name,
        lockedByEmail: msalAccount.username,
        lockedAt: now.toISOString(),
        expiresAt: _latestHold(holds),   // 兩個工具的逾時不同（10／60 分鐘）→ 取晚的，不可互相縮短
        holds
      };
      // 續約自己的鎖時，系統管理員的請離旗標要原樣帶著（不可續約一次就把請離要求洗掉）：
      // 輪詢先看旗標、再續約，但兩次讀檔之間（或 412 重讀後）旗標才出現的話，只有這裡留得住它。
      // 重新解鎖（不是續約）→ 新的編輯期間，不沿用上一次留下的旗標。與 5G-RRU 的 graphDb 同一段。
      // 例外：另一個工具還持有 → 請離要求是給這個人的，還沒處理完，照樣留著。
      if (own && (renewing || Object.keys(others).length) && existingLock.evictRequested) {
        next.evictRequested = true;
        next.evictBy = existingLock.evictBy;
        next.evictAt = existingLock.evictAt;
      }
      cache.lock = next;
      return { value: next };
    });
    currentLock = lock;   // 寫入成功才認定持鎖：LockError/412 失敗不殘留假鎖狀態
    return currentLock;
  },

  async releaseLock() {
    if (!currentLock || !msalAccount) {
      currentLock = null;
      return;
    }
    try {
      // 釋放前在最新狀態上判斷鎖是否仍屬於自己：若鎖已過期被他人接手，
      // skipWrite 不動別人的鎖與資料（避免用過期快取整檔回寫蓋掉對方）。
      await this._withOptimisticWrite((cache) => {
        if (cache.lock && cache.lock.lockedByEmail === msalAccount.username) {
          const others = _otherHolds(cache.lock);
          if (Object.keys(others).length) {   // 自己在另一個工具還在編輯 → 只放掉這個工具的
            cache.lock.holds = others;
            cache.lock.expiresAt = _latestHold(others);
          } else {
            delete cache.lock;
          }
          return {};
        }
        return { skipWrite: true };
      });
    } catch (e) {
      console.warn('[graphDb] releaseLock failed:', e);
    }
    currentLock = null;
  },

  /* 系統管理員：對「目前持鎖者」下請離旗標（不搶鎖）。持鎖者的輪詢偵測到
     evictRequested 後，會自動儲存並釋放鎖、退回上鎖。回傳被請離的鎖資訊或 null。
     旗標寫在 lock 物件上，透過樂觀寫入（If-Match）套用，不影響其他 doc/collection。 */
  async requestEvict(byName) {
    if (!msalAccount) throw new Error('尚未登入 SharePoint');
    return await this._withOptimisticWrite((cache) => {
      if (!cache.lock || !cache.lock.lockedByEmail) return { skipWrite: true, value: null };
      cache.lock.evictRequested = true;
      cache.lock.evictBy = byName || '系統管理員';
      cache.lock.evictAt = new Date().toISOString();
      return { value: { ...cache.lock } };
    });
  },

  /* 系統管理員最後手段：強制清除編輯鎖（不論持有者）。對方尚未儲存的變更會遺失，
     僅供對方已離線/無回應、無法自動儲存時使用。回傳被清除的鎖資訊或 null。 */
  async forceReleaseLock() {
    if (!msalAccount) throw new Error('尚未登入 SharePoint');
    return await this._withOptimisticWrite((cache) => {
      if (!cache.lock) return { skipWrite: true, value: null };
      const prev = { ...cache.lock };
      delete cache.lock;
      return { value: prev };
    });
  },

  hasLock() {
    return currentLock !== null;
  },

  getLockInfo() {
    return dbCache.lock || null;
  },

  async peekLock() {
    await this._readFile();
    return dbCache.lock || null;
  },

  /* ─── Collection/Document API (mirrors fileDb) ────────── */
  async openFile() {
    if (!msalInstance) await this.initMsal();
    if (!msalAccount) {
      const result = await this.signIn();
      if (!result.success) return result;
    }
    await this._readFile();
    return { success: true, filename: 'thermal_db.json (SharePoint)' };
  },

  async refresh() {
    await this._readFile();
  },

  isReady() {
    return msalAccount !== null && Object.keys(dbCache).length > 0;
  },

  /* 壞檔唯讀保護模式中？（UI 健康橫幅用） */
  isCorrupted() {
    return dbCorrupted;
  },

  getFilename() {
    return 'thermal_db.json (SharePoint)';
  },

  async getCollection(colName) {
    return dbCache[colName] ?? {};
  },

  async getDoc(colName, docId) {
    return _clone(dbCache[colName]?.[docId] ?? null);
  },

  async setDoc(colName, docId, data) {
    const copy = _clone(data);
    await this._withOptimisticWrite((cache) => {
      if (!cache[colName]) cache[colName] = {};
      cache[colName][docId] = copy;
    });
  },

  async updateDoc(colName, docId, fields) {
    // 衝突時於最新 doc 上重做 shallow merge：他人對其他 doc／collection 的寫入
    // 不會被我們的整檔 PUT 回滾。（同一 doc 內巢狀欄位如 global_params 的競態，
    // 仍依 CLAUDE.md 規則 2 由呼叫端先 getDoc 合併。）
    // fields 是函式時，每次都在最新 doc 上重算（三方合併）；先算完才動快取：算的途中丟例外 → 快取不變
    await this._withOptimisticWrite((cache) => {
      const existing = (cache[colName] || {})[docId];
      const f = _clone(_resolveFields(fields, existing));
      if (!cache[colName]) cache[colName] = {};
      cache[colName][docId] = { ...(existing ?? {}), ...f };
    });
  },

  /**
   * Apply multiple set/update mutations in memory, then write ONCE.
   * Collapses the N+1 write pattern into a single round-trip, which is the
   * main fix for single-user false version conflicts. 412 衝突時於最新狀態
   * 重放整批 ops（ops 為純資料，可安全重跑）。
   * ops: [{ type:'set'|'update', col, id, data?, fields? }]
   */
  async writeBatch(ops) {
    await this._withOptimisticWrite((cache) => {
      // 先把每一筆要寫的內容算好（fields 可以是函式：在最新 doc 上計算）；
      // 任何一筆算的途中丟例外（例如合併有未決定的衝突）→ 整批都不動快取、不寫入
      const plan = ops.map(op => {
        const existing = (cache[op.col] || {})[op.id];
        return { op, value: _clone(op.type === 'update' ? _resolveFields(op.fields, existing) : op.data) };
      });
      for (const { op, value } of plan) {
        if (!cache[op.col]) cache[op.col] = {};
        if (op.type === 'update') {
          const existing = cache[op.col][op.id] ?? {};
          cache[op.col][op.id] = { ...existing, ...value };
        } else {
          cache[op.col][op.id] = value;
        }
      }
    });
  },

  async deleteDoc(colName, docId) {
    // 使用者刻意刪除專案（含最後一筆）是合法操作 → 放行並同步保險絲基準
    await this._withOptimisticWrite((cache) => {
      if (cache[colName] && cache[colName][docId] !== undefined) {
        delete cache[colName][docId];
        return {};
      }
      return { skipWrite: true };   // 已不存在（可能他人先刪了）→ 不需寫
    }, { allowEmptyProjects: colName === 'projects' });
    if (colName === 'projects') {
      lastReadProjects = Object.keys(dbCache.projects || {}).length;   // 刪除後磁碟即此筆數
    }
  },

  async getProjectsSorted() {
    const projects = dbCache['projects'] ?? {};
    return Object.entries(projects)
      .map(([id, data]) => ({ id, ...data }))
      .sort((a, b) => {
        const ta = a.meta?.timestamp ?? '';
        const tb = b.meta?.timestamp ?? '';
        return tb.localeCompare(ta);
      });
  },

  /* ─── TCP Image File Storage ─────────────────────────── */
  async uploadTcpImage(projectId, catKey, jpegBlob) {
    if (!_siteId) await this._resolveDriveItemId();
    const folder = SHAREPOINT_CONFIG.filePath.replace(/[^/]+$/, '') + 'tcp_images';
    const filename = `${projectId}_${catKey}_${Date.now()}.jpg`;
    const token = await this._getAccessToken(true);
    const resp = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${folder}/${filename}:/content`,
      { method: 'PUT', headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'image/jpeg' }, body: jpegBlob }
    );
    if (!resp.ok) throw new Error('圖片上傳失敗 ' + resp.status);
    return `${folder}/${filename}`;
  },

  async getTcpImageSrc(spPath) {
    if (!_siteId) await this._resolveDriveItemId();
    const token = await this._getAccessToken(true);
    const resp = await _fetchT(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${spPath}`,
      { headers: { 'Authorization': `Bearer ${token}` } }
    );
    if (!resp.ok) throw new Error('圖片讀取失敗 ' + resp.status);
    const item = await resp.json();
    return item['@microsoft.graph.downloadUrl'] || null;
  },

  async deleteTcpImage(spPath) {
    if (!_siteId) await this._resolveDriveItemId();
    const token = await this._getAccessToken(false).catch(() => null);
    if (!token) return;
    await _fetchT(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${spPath}`,
      { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } }
    );
  },

  /* 列出某專案在 tcp_images 資料夾下實際存在的圖檔路徑（供對帳/垃圾回收用）。
     檔名格式為 `${projectId}_${catKey}_${ts}.jpg`。專案 id 本身可能含底線 → 從右邊拆出分類與時間戳，
     剩下的才是專案 id，必須「完全相等」。
     ⚠ 原本用 startsWith(projectId + '_')：專案 A 每次存檔清孤兒時，會把 id 以「A_」開頭的另一個專案
       （例：5G-RRU 複製出來的「FDD 4T4R 60W v2」→ id FDD_4T4R_60W_v2）的圖當成孤兒刪掉；刪專案時也一樣。
     檔名對不上格式的一律不列（不認得的檔案不刪）。 */
  async listTcpImages(projectId) {
    if (!_siteId) await this._resolveDriveItemId();
    const folder = SHAREPOINT_CONFIG.filePath.replace(/[^/]+$/, '') + 'tcp_images';
    const token = await this._getAccessToken(true);
    const out = [];
    let url = `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${folder}:/children?$select=name&$top=200`;
    while (url) {
      const resp = await _fetchT(url, { headers: { 'Authorization': `Bearer ${token}` } });
      if (!resp.ok) {
        if (resp.status === 404) return [];   // 資料夾尚未建立 → 視為無檔案
        throw new Error('圖片列舉失敗 ' + resp.status);
      }
      const data = await resp.json();
      for (const it of (data.value || [])) {
        if (it.folder) continue;
        const m = /^(.+)_([^_]+)_(\d+)\.[A-Za-z0-9]+$/.exec(it.name || '');
        if (!projectId || (m && m[1] === projectId)) out.push(`${folder}/${it.name}`);
      }
      url = data['@odata.nextLink'] || null;
    }
    return out;
  },

  /* ─── 元件規格書 (SPEC) 檔案儲存 ───────────────────────
     路徑：<ToolDatabase>/SPEC/<專案名稱>/<元件類別>/<元件名>__<原始檔名>
     例：/…/ToolDatabase/SPEC/StarKcore-12L/RF/GTRB384608FC-Final__datasheet.pdf
     與 tcp_images 一樣採 path-based addressing（不額外 encode，與既有實作一致），
     故使用者可控的專案名／元件名／檔名一律先過 _specSafe 去掉會壞掉的字元。 */
  _specSafe(s) {
    return String(s == null ? '' : s)
      .replace(/[\\/:*?"<>|#%]/g, '_')     // SharePoint 非法字元 + 會破壞 URL 的 # %
      .replace(/[\u0000-\u001f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 100) || '_';
  },

  async uploadSpec(projectName, catKey, componentName, file) {
    if (!_siteId) await this._resolveDriveItemId();
    const base = SHAREPOINT_CONFIG.filePath.replace(/[^/]+$/, '') + 'SPEC';
    const folder = `${base}/${this._specSafe(projectName)}/${this._specSafe(catKey)}`;
    const filename = `${this._specSafe(componentName)}__${this._specSafe(file.name)}`;
    const token = await this._getAccessToken(true);
    const resp = await fetch(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${folder}/${filename}:/content`,
      { method: 'PUT', headers: { 'Authorization': `Bearer ${token}` }, body: file }
    );
    if (!resp.ok) throw new Error('規格書上傳失敗 ' + resp.status);
    return `${folder}/${filename}`;
  },

  /* 線上預覽／下載都走這裡：一次取回下載連結（短效預簽章網址，瀏覽器可直接 fetch）
     ＋ SharePoint 的 webUrl（Office 檔案用 Office Online 開，不必下載）＋ 檔名/大小/MIME。 */
  async getSpecMeta(path) {
    if (!_siteId) await this._resolveDriveItemId();
    const token = await this._getAccessToken(true);
    const resp = await _fetchT(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${path}`,
      { headers: { 'Authorization': `Bearer ${token}` } }
    );
    if (!resp.ok) throw new Error('規格書讀取失敗 ' + resp.status);
    const item = await resp.json();
    return {
      downloadUrl: item['@microsoft.graph.downloadUrl'] || null,
      webUrl: item.webUrl || null,
      name: item.name || '',
      size: item.size || 0,
      mimeType: (item.file && item.file.mimeType) || '',
    };
  },

  /* TIM 管理工具的 TIM 型號目錄（唯讀）：同一個網站文件庫的 TIM_Manager/Database/tim_catalog.json，
     由 TIM 管理工具在材料變更後自動產生。背景讀取、不跳登入視窗；檔案不存在回 null。 */
  async readTimCatalog() {
    if (!_siteId) await this._resolveDriveItemId();
    const token = await this._getAccessToken(false);
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) await this._sleep(600);
      let resp;
      try {
        resp = await _fetchT(`https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:/TIM_Manager/Database/tim_catalog.json:/content`,
          { cache: 'no-store', headers: { 'Authorization': `Bearer ${token}`, 'Cache-Control': 'no-cache' } }, GET_TIMEOUT_MS);
      } catch (e) { lastErr = e; continue; }
      if (resp.status === 404) return null;
      if (resp.ok) return await resp.json();
      lastErr = new Error('TIM 型號目錄讀取失敗 ' + resp.status);
      if (!(resp.status === 429 || resp.status >= 500)) break;
    }
    throw lastErr;
  },

  async getSpecSrc(path) {
    const meta = await this.getSpecMeta(path);
    return (meta && meta.downloadUrl) || null;
  },

  async deleteSpec(path) {
    if (!_siteId) await this._resolveDriveItemId();
    const token = await this._getAccessToken(false).catch(() => null);
    if (!token) return;
    await _fetchT(
      `https://graph.microsoft.com/v1.0/sites/${_siteId}/drive/root:${path}`,
      { method: 'DELETE', headers: { 'Authorization': `Bearer ${token}` } }
    );
  },

  /* 自包含備份：把所有 sp: 圖檔(元件位置標註)抓下來嵌成 data URL 存進 JSON，
     使備份單一檔即含全部內容(含圖)，離線載入也能直接顯示。onProgress(done,total) 供 UI 顯示進度。
     深拷貝後處理，不動 live dbCache;個別圖片抓取失敗則保留 sp: 參照(不中斷整體備份)。 */
  async exportBackup(onProgress) {
    const clone = JSON.parse(JSON.stringify(dbCache));
    const spSet = new Set();
    (function collect(n) {
      if (Array.isArray(n)) { for (const v of n) collect(v); return; }
      if (n && typeof n === 'object') { for (const k in n) collect(n[k]); return; }
      if (typeof n === 'string' && n.startsWith('sp:')) spSet.add(n.slice(3));
    })(clone);
    const map = {};
    let done = 0, ok = 0;
    for (const path of spSet) {
      try {
        const url = await this.getTcpImageSrc(path);
        const blob = await _fetchT(url, {}, GET_TIMEOUT_MS).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); });
        map[path] = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); });
        ok++;
      } catch (e) { console.warn('[backup] 圖片嵌入失敗，保留 sp: 參照：', path, e); }
      done++; if (typeof onProgress === 'function') onProgress(done, spSet.size);
    }
    (function embed(n) {
      if (Array.isArray(n)) { for (let i = 0; i < n.length; i++) { const v = n[i]; if (typeof v === 'string' && v.startsWith('sp:') && map[v.slice(3)]) n[i] = map[v.slice(3)]; else if (v && typeof v === 'object') embed(v); } return; }
      if (n && typeof n === 'object') { for (const k in n) { const v = n[k]; if (typeof v === 'string' && v.startsWith('sp:') && map[v.slice(3)]) n[k] = map[v.slice(3)]; else if (v && typeof v === 'object') embed(v); } }
    })(clone);
    const blob = new Blob([JSON.stringify(clone, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `thermal_db_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    return { total: spSet.size, embedded: ok };
  }
};

window.graphDb = graphDb;
})();
