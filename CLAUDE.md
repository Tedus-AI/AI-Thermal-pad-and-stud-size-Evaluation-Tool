# Claude Code 啟動說明

## 共用資料庫（thermal_db.json）寫入規則 ⚠️

本工具與 `5G-RRU-Quick-Volume-Evaluation-Tool` **共用同一份 `thermal_db.json`**。多工具寫同一份 DB 時，**永遠不要假設自己擁有整顆 document**。

### Schema 概觀

頂層 collections（各工具會用到的 keys 用括號標註）：

```
{
  "rf_library":      { ... },   // 共用
  "digital_library": { ... },   // 共用
  "pwr_library":     { ... },   // 共用
  "projects": {
    "<project_id>": {
      // 5G-RRU 寫: meta, project_name, global_params（FR2 專案另寫 fr2_* 疊板／天線參數＋每片板子的熱往哪一面 fr2_rf_sink／fr2_dg_sink／fr2_pw_sink＋
      //            殼體 fr2_cav_r（後殼基座內面→後殼開口）／fr2_cav_f（前蓋開口→前蓋內面）＋板子的離基座高度 fr2_base_h（最底下那片板子離後殼基座，基準 0）＋整機架構 fr2_arch（雙面／單面散熱 × 疊板 RF 在上／疊板 Digital 在上／平對接）＋塑膠天線罩延伸 fr2_rad_ext_x／y＋前蓋材質 fr2_front_mat＋板子位置 fr2_dg_x…／fr2_pw_mode（分板／合板）…＋兩面各自的鰭片與安全係數 fr2_rear_*／fr2_front_*（tech、gap、fin_t、draft、margin、基座擴散 spread／kb）；
      //            h 公式 h_model（'emp' 經驗式／'plate' 平行板；沒有 key＝經驗式）、FR1 的基座擴散 base_spread／base_kb（沒有 key＝不計；本工具都不讀、updateDoc 原樣保留）；
      //            鰭片禁長區域 fin_ko／fin_ko_pct（FR1）、fr2_rear_ko／fr2_front_ko＋_pct（FR2）：I/O 處、手把、對鎖結構讓鰭片長不滿；
      //            FR2 天線陣列（天線禁置區）跟著 BF IC 推算：fr2_ant_pitch（單元間距）、fr2_ant_dummy（外圈 dummy 圈數）、fr2_ant_edge（板邊）、fr2_ant_manual（改手填才 true）；
      //            推算時 fr2_ant_L／W 是推導值；
      //            本工具不讀、updateDoc 原樣保留）, rf_data, digital_data, pwr_data,
      //            layout3d（5G-RRU 3D 頁的調整：元件橫向位置／轉向、I/O、天線座、屏蔽罩設定、FDD 通道配對開關 pair、
      //                      鰭片截斷 cut；元件的調整以元件 _cid 為 key，所以元件改名不影響。本工具不讀不寫、updateDoc 原樣保留）,
      //            layout3d_fr2（5G-RRU FR2 專案的 3D 頁調整：BF IC 排法設定 bf（分組：H／V 極化各一半，左右或上下；本體轉 90°、列距／行距、兩組中間多空幾排天線單元 gapK；edgeB／edgeL＝3D 填過的 BF IC 座標（陣列跟著 BF IC 推算時，天線陣列照它擺）；沒填＝置中＋天線陣列偏移 global_params.fr2_ant_dx／dz）、
      //                          BF IC 高度改成自己填 hgtFree、元件橫向位置 posW／轉向 turn（3D 頁拖曳）、一列多顆時每顆在 3D 的長度位置 posL（只改 3D）、元件改走另一面散熱器 sink（5G-RRU 元件表的「走哪一面」）、
      //                          3D 的圓角 r（鰭片兩端／天線罩／外殼四角／殼邊稜邊，只改 3D）；以元件 _cid 為 key。本工具不讀不寫、updateDoc 原樣保留）,
      //            rru_result（5G-RRU 存檔時的設計結果：鰭片高、片數（fin_count＝全寬排得下的片數、fin_count_real＝實際長得出來的）、外型、h、η、K_FIN、有效鰭片長涵蓋率 fin_cover、用哪個 h 公式 h_model、基座擴散 base_k／spread_dT（沒算＝null）；熱網路工具 06 唯讀。本工具不讀不寫、原樣保留；
      //                        FR2 專案是兩顆散熱器的形狀 { band:'FR2', ok:false, …, rear, front, radome_mm, stack_top, base_h_mm, rear_cav_mm, front_cav_mm, ant_front_mm }，兩面的鰭片規格（製程、air gap、厚度）、安全係數 margin、基座等效 K base_k 與擴散溫差 spread_dT 在 rear／front 裡）
      // AI-Thermal Tab2 寫: thermal_specs（含 Thermal Via 頁的 thermal_specs[元件].via）, hidden_components,
      //                     ⚠ 5G-RRU **唯讀** thermal_specs（3D 元件大小、Thermal Via 逐顆 K_eff：via、epadSize、TIM 厚度：icToHSK），永遠不寫
      //                     param_temp, param_temp_custom（⚠ 5G-RRU **唯讀**：跟它的環境溫度 T_amb 不同時提醒「套用」）,
      //                     param_backoff, param_backoff_rt,
      //                     param_duplex, param_duplex_rt,
      //                     tcPlacement,
      //                     band（專案頻段 'FR1'／'FR2'，Tab1 新增專案時選、條件表左邊可改；沒有 key＝FR1；
      //                           FR2 不寫 param_backoff*／param_duplex*，見「專案頻段 FR1／FR2」）
      //                           ⚠ 5G-RRU **讀**它來分路（'FR2' → 5G-RRU 切成 FR2 專用的參數控制台與計算：疊板＋雙面散熱）；
      //                           它一般存檔不寫，只有「複製專案」「匯出專案」原樣帶過去
      //                     pcb_thickness（PCB 板厚 mm：{ RF, Digital, PWR }，Tab1 三個分類標題列的下拉；沒有 key＝沒設定；
      //                           **PCB 板厚的主要來源**：Thermal Via 頁、5G-RRU 的 Thermal Via 元件板厚、熱網路工具匯入都讀它；
      //                           **5G-RRU 一律要在這裡設定**（FR1、FR2 都是；它已拿掉 t_PCB，沒設定就擋計算），見「PCB 板厚」）
      //                     thermal_specs[元件].path2（2R：另一面也散熱）＝'air'（經 via 到 PCB、散到空氣）｜'tim'（再接 TIM＋散熱器，
      //                           另有 path2Tim＝Grease／Pad／Putty、path2Model＝tim_library 型號名）；沒有 key＝單邊，
      //                     pcb_k（PCB 沿板面方向的等效 K：{ RF, Digital, PWR }，每個分類＝疊構 { n 層數, out／in 外層／內層銅厚 oz, cu 殘銅率 % }（K 照板厚當場算，ViaCalc.pcbKOf）或一個數字（直接填的 W/m·K）；沒有 key＝沒設定），
      // AI-Thermal Tab3 寫: validation_data, vd_hidden_components,
      //                    vd_ta（比對環溫 °C；只有手動指定才有值，null／沒有 key＝取專案環溫 param_temp）
      // global_params 兩邊都會碰（key set 幾乎重疊但不完全相同，例如 Draft_Angle 只有 RRU 有）
    }
  },
  "feedback_items":  { ... },   // AI-Thermal Tab5
  "tim_library":     { "<id>": { model, timType, k, thickness, gapThickness, gapUnlock,
                                 vendor, note, at, by, updatedAt, updatedBy,
                                 src?, srcId? } },   // src='tim-manager'＋srcId＝TIM 管理工具的材料 id（連結時才有）
                                // TIM 型號庫：全工具共用、不屬於任何專案（AI-Thermal Tab2 維護；
                                // 型號／k／廠商可參照 TIM 管理工具，見下方「TIM 型號目錄」）
  "login_history":   { "<id>": { name, email, at, tool } },  // 登入稽核：兩個工具都寫（tool: 'AI-Thermal'／'5G-RRU'），管理面板查詢用
  "lock":            { lockedBy, lockedByEmail, lockedAt, expiresAt,
                       holds?: { 'AI-Thermal'?: iso, '5G-RRU'?: iso },   // 同一個人兩個工具各自持有到什麼時候；expiresAt＝最晚的那個（規則 8）
                       evictRequested?, evictBy?, evictAt? },   // 共用 SharePoint 編輯鎖（兩個工具同一把）；請離旗標見規則 7
  "version":         <number>   // 每次寫入遞增（兩個工具都要）：讀到比手上舊的不採用＝防版本回退；本機檔模式靠它偵測別人寫過檔
}
```

> `login_history`：登入時節流逐筆 `setDoc` 一個唯一 id doc，超過上限（500）刪最舊；
> 系統管理員面板「🕘 使用者登入紀錄」讀出依時間列出，每列標出**哪個工具**（`.admin-lh-tool`：AI-Thermal 藍／5G-RRU 青綠）。
> 頂層 collection 天然與其他工具寫入隔離。**5G-RRU 也寫**（`tool: '5G-RRU'`，它的 header 也有同一套「🛡 管理」面板）→
> 節流（60 分鐘）**只看本工具的紀錄**（`(rec.tool || 'AI-Thermal') === 'AI-Thermal'`），否則剛在 5G-RRU 登入過就記不到本工具的登入；
> 沒有 `tool` 的舊紀錄＝本工具寫的（原本只有本工具會寫）。

> `tim_library`：TIM 型號庫（型號 → k 值 / 預設厚度 / 廠商）。**刻意放頂層 collection、
> 不掛在 `projects[id]` 底下**（共用 DB 規則第 3 條）：一顆 Pad 的 k 值只登錄一次，
> 所有專案（含之後新開的）都選用同一份，且天然與 5G-RRU 對 `projects` 的寫入隔離。
> 由 Tab2 匯出工具列的「🧪 TIM 型號庫」維護（`timLibOpen`）；未解鎖時可檢視不可編輯，
> 寫入前過 `_ensureLockBeforeWrite`。新增/修改用 `writeBatch`（單次 flush），刪除另走
> `deleteDoc`（`writeBatch` 不支援 delete）。驗證：型號必填、k 必須 > 0、同一 `timType`
> 下型號不可重複（跨工具是用**型號名字串**參照，不是 id）。`at`/`by` 是首次登錄、
> 重存不覆蓋；`updatedAt`/`updatedBy` 記錄最後修改。
> **已接上元件**：Tab2「TIM Type」底下的型號下拉會把型號名寫進 `comp.TIM_Model`
> （見下方「`TIM_Model`：Tab2 的 TIM 選型」）。
> **5G-RRU 端已接上**（其 PR #76）：`calcRow` 走 `resolveTim(row, g)` —— `TIM_Model` 在
> `tim_library` 查得到就用該型號的 `k`，否則 fallback 它自己 `global_params` 的 `K_<Type>`；
> 厚度優先用元件的「IC 距離 HSK」（見下方「兩個厚度不是同一件事」）；`Pad2` 已從它的 UI 移除（收斂成「`Pad` + 型號」）。
> ⚠ **5G-RRU 只讀不寫 `tim_library`**：新增／修改型號的入口只有本工具 Tab2 的型號庫視窗。
> 它的參數控制台已把 TIM 的六個 `K_`/`t_` 輸入欄換成一顆「🧪 TIM 型號庫」按鈕，開出來是
> **唯讀檢視**（列出型號／類型／k／填縫厚度／預設厚度／廠商／備註 ＋ 一個前往本工具的連結），
> 沒有任何可編輯欄位或新增／儲存／刪除鍵。**k 值屬於「材料」不屬於「專案」，編輯入口只留這一個。**
> 因此在本工具的型號庫改了 k 或填縫厚度，5G-RRU 端只要重讀型號庫（載入專案／開那顆按鈕）
> 就會即時反映到它的 `R_TIM`；反過來它改不動我們的型號庫。

##### TIM 型號目錄：型號庫參照「TIM 管理工具」（`src` / `srcId`）

TIM 材料由 **TIM 管理工具**（Tedus-AI/Project-TIM-management-tool）建立，它在同一個 SharePoint 文件庫自動產生
`TIM_Manager/Database/tim_catalog.json`（只有材料屬性：`{ format:'tim-catalog', version:1, db_rev, updated_at,
materials:[{ id, vendor, model, tim_type, type_label, family:'Pad'|'Putty'|'Grease', family_exact, k, k_method, … }] }`，
格式與 family 對照表在該 repo SPEC §5.3c）。本工具**只讀**這個檔（`graphDb.readTimCatalog` → `dbAdapter.readTimCatalog`，
本機／離線模式回 null）。

- 型號庫視窗「📥 從 TIM 管理工具帶入」（`timCatOpen`）：勾選材料 → 新增連結列（`src:'tim-manager'`、`srcId`＝材料 id、
  TIM 類型＝`family`）。型號庫已有**同名、同類型但沒連結**的列 → 改為連結那一列，不另外新增（也不會撞到同類型不可重名的驗證）。
  `family_exact:false`（Phase Change、石墨片、膠帶、其他）只是建議，畫面提示確認類型。
- 連結列：**型號、k、廠商**是白底黑字純文字＋「TIM 管理工具」標籤（UX 慣例 2），✂ = 解除連結（保留目前的值、改回自行維護）。
  **預設厚度、填縫厚度、備註**照舊在這裡填（填縫厚度是壓縮後的厚度，依設計而定，不屬於材料）。TIM 類型下拉仍可改。
- **跟隨**（`timLibFollow`）：開型號庫時（`timLibOpen` 同時讀目錄，最多等 `TIM_CAT_WAIT_MS`）把目錄的 **k、廠商**套進暫存列並提示，
  按「儲存型號庫」才寫入（走原本的鎖與 `writeBatch`）→ 5G-RRU 之後就用新 k。未解鎖時只說明「解鎖後儲存即可寫入」。
  **型號名稱、類型不自動改**：元件以型號名字串參照（`comp.TIM_Model`、5G-RRU 的 `resolveTim`），只在列上提示
  「已改名為…」「TIM 管理工具是 …」＋「套用」（click-to-apply，確認視窗說明已選用舊名稱的元件要重新選型號）。
  目錄沒有這筆（TIM 管理工具刪了）→ 保留值並提示。連結列在目錄沒有 k → 驗證訊息指向 TIM 管理工具補值。
- 工具列「🧪 TIM 型號庫」的 `↻n` 徽章（`timCatBadgeSync`）：已存的連結型號與目錄不一致的筆數；Tab2 載入專案時背景讀一次。
- 存檔：連結列寫 `src`/`srcId`，沒連結的列**不寫這兩個 key**（不寫 `''`）。5G-RRU 端只讀 `tim_library`，k 仍以這裡存的為準
  （所以要有人開型號庫並儲存，新 k 才會進到 5G-RRU）；它的唯讀檢視會標示哪些型號來自 TIM 管理工具。
- 契約測試：`tests/tim-catalog.test.js`（帶入、同名改連結、跟隨、改名／型態只提示、刪除、徽章、解除連結、唯讀、本機模式、驗證、逸出）。

##### ⚠ 兩個厚度不是同一件事（`thickness` vs `gapThickness`）

| 欄位 | UI 標題 | 意義 | 對應 5G-RRU |
|---|---|---|---|
| `thickness` | 預設厚度(mm) | 材料**原始片厚**（Pad 買來 2.5mm） | 無（僅供規格書參考）|
| `gapThickness` | 填縫厚度(mm) | **壓縮後實際填在縫隙裡**的厚度 | `t_Pad` / `t_Putty` / `t_Grease`（元件的「IC 距離 HSK」沒填數字時才用） |
| `k` | k (W/m·K) | 導熱係數 | `K_Pad` / `K_Putty` / `K_Grease` |

5G-RRU 的 `calcRow` 是 `rt = (ti.t / 1000) / (ti.k × ta)`。**`ti.t` 優先取 TH/ME 頁每顆元件的「IC 距離 HSK」**
（`thermal_specs[].icToHSK`，使用者決定 2026-12：同一款 Pad 用在不同元件間隙常常不一樣）；沒填、`直觸` 或不是大於 0 的數字
→ 型號的 `gapThickness`；沒選型號 → 該專案 `global_params` 的 `t_<Type>`（單位 mm）。`thickness`（片厚）與 TH/ME 頁的「TIM 厚度」都不用。
⚠ 所以**改「IC 距離 HSK」會改變 5G-RRU 的溫度與體積**（含選 TIM 類型時 `TIM_PRESETS` 自動帶入的 Pad 1.7／Putty 0.5）；
改這個 key 的格式要兩邊一起改（5G-RRU 的 `timGapOf`）。

> `K_<Type>`/`t_<Type>` 這六個 key 在 5G-RRU 端**仍存在於 `global_params`、仍是 fallback**，
> 只是它的參數控制台已經沒有輸入欄（改成上面那顆唯讀按鈕）→ 使用者實際看得到、改得動的
> k 與填縫厚度**只剩本工具的型號庫**。沒有型號可選的專案才會吃到那組 fallback 值。

佐證（兩邊預設值互相對照）：5G-RRU `t_Pad = 1.7` 等於本工具 Tab2 的「IC 距離 HSK = 1.7」，
而不是「TIM 厚度 = 2.5」→ 它要的就是壓縮後的縫隙厚度。Putty（0.5）與 Grease（0.05）
兩邊數字一致，因為這類材料填滿縫隙、沒有原始片厚的概念。

因此：**`timType` 為 `Grease`/`Putty` 時 `gapThickness` 自動同步為 `thickness`**
（`TIM_LIB_GAP_SYNCED`／`timLibApplyGapSync`），畫面上顯示為白底黑字純文字＋`✂` 解鎖口
（UX 慣例 2）；按 `✂` 後 `gapUnlock = true`，兩欄改為各自獨立。`Pad` 一律獨立輸入。
`gapThickness` **必填且須 > 0**（它是 R_TIM 的分子，留空會讓 5G-RRU 的 R_TIM 變 0 ＝ 低估熱阻）；
同步中的列若缺值，錯誤訊息與紅框會導向來源的「預設厚度」欄。

#### 元件物件（`rf_data` / `digital_data` / `pwr_data` 的每一筆）欄位歸屬

同一顆元件物件由兩個工具共寫，各自只畫得出自己那一半欄位：

| 欄位 | 誰有畫面可編輯 | 備註 |
|---|---|---|
| `Component` | 兩邊 | 名稱即 key |
| `Qty`、`Power(W)` | 兩邊 | |
| `Limit(C)` | 兩邊 | AI-Thermal 在 Tab1「限溫(°C)」欄（Qty 右側）|
| `Limit_Ref` | 兩邊 | **限溫對象** `'Tj'`／`'Tc'`：限溫欄底下的小下拉（兩個工具都有）。沒有 key＝自動判定，見下方「限溫對象」 |
| `Type`、`Power_RT(W)`、`TV_ID_mil`、`TV_Qty`、`Temp_Sensor`、`Local_Qty`、`Remote_Qty`、`note`、`Rth`、`SpecFile` | 只有 AI-Thermal | 5G-RRU 不顯示但會原樣保留 |
| `Board_Type`、`Pad_L`、`Pad_W` | AI-Thermal **推導**（Tab2）| 由 Tab2「主散熱路徑」＋元件大小／E-PAD 大小推導，見下節 |
| `TIM_Model` | AI-Thermal **推導**（Tab2）| 由 Tab2「TIM Type」底下的型號下拉推導；值是 `tim_library` 的**型號名** |
| `TIM_Type` | 兩邊（AI-Thermal Tab2 有選類型時覆寫）| 見下方「`TIM_Type` 也由 Tab2 推導」的兩個守則 |
| `R_jc` | AI-Thermal **推導**（Tab1）| 由熱阻表的 θJC 推導，見下節。⚠ 5G-RRU 端**已改成鎖定不可編輯**（有 `_rjc_from` 就顯示白底黑字純文字＋🔒，tooltip 指路回本工具的熱阻表）—— 熱阻是規格書的值，編輯入口只留這裡一個 |
| `Height(mm)`、`Thick(mm)` | **只有 5G-RRU** | ⚠ AI-Thermal **一律不寫這兩個 key**，見下方「不捏造」。`Thick(mm)` 在 5G-RRU 端已改為依 `Board_Type` 推導：Thermal Via ＝本工具 EE/RF/PWR 頁該分類的 PCB 板厚（`pcb_thickness`）、Copper Coin ＝它參數控制台的「銅塊厚度」(`Coin_T_Setting`)（`IC top`/`None` 則為 0），本工具更不該碰它 |

> ⚠ 上表**每一個** per-component 欄位都必須出現在 `SG_VARIANT_CARRY`（含推導出來的
> `Board_Type`/`Pad_L`/`Pad_W`/`R_jc`/`TIM_Model`/`TIM_Type`）。漏一個，快選複製元件時就會掉值。
> 目前應為 22 項，與上表一致（含 `Limit_Ref`）。
>
> 內部欄位（底線開頭，兩個工具都原樣保留、**不列入** carry 白名單）：`_cid`（元件 id，存檔三方合併配對用，
> 兩邊都會補發，見下方「存檔三方合併」）、`_defaults_ok`（5G-RRU 寫：使用者確認過這顆不是舊版罐頭預設值）、
> `_rjc_from`／`_bt_from`／`_pad_from`／`_tim_from`（本工具寫：推導來源）、`_excluded`（5G-RRU 的排除）、`_ref_*`（兩個工具的快選參照；
> 來源不存在時存檔會清掉，見「快選參照的來源專案名稱用 id 查」）、
> `_renamed_from`（5G-RRU 寫：改過名的元件，本工具以名稱當 key 的資料還掛在哪個名稱底下；本工具存檔搬完就清掉，
> 見下方「元件改名」）、`_limit_ok`（兩邊都會寫：使用者確認「限溫疑似範例值」其實是實際規格時，記下**確認的那個限溫數字**，
> 見下方「限溫對象」）、`_spec_link`（本工具寫：同一個專案內「規格書取自哪一顆」＝來源元件的 `_cid`，見下方「同料號共用規格書」；
> 5G-RRU 不必認得它，原樣保留即可）。

#### 限溫對象（`Limit_Ref`）與限溫疑似範例值（`_limit_ok`）⚠️ 兩個工具共用規則

「限溫」指的是 Tj（晶片接面）還是 Tc（外殼／本體）。原本只有 5G-RRU 用名稱猜（PWR 類或名稱含 ddr → Tc），
本工具看不到也改不了；而且 5G-RRU 的允許溫升一律扣 P×Rjc，Tc 類元件 Rjc > 0 時會低估允許溫升。

- **`Limit_Ref`**：`'Tj'`／`'Tc'`，沒有 key＝自動判定（選「自動」一律 `delete`，不寫 `''`）。Tab1 限溫欄底下的小下拉
  （`sgLimitExtraHtml`：`自動·Tc`／`Tj 接面`／`Tc 外殼`，「自動」直接寫出判定結果；值不認得時補「（未知值）」選項，
  不靜默改掉）。改限溫、類型、名稱時 `sgRefreshLimitCell` **就地**更新那一格與上方橫幅（不整表重繪，UX 慣例 1）。
- **單一事實來源 `CompMerge.limitRef(comp, cat)`**（兩邊逐字相同的 `compMerge.js`）：有填照填的；沒填 →
  先看本工具的元件類型（`DDR`／`eMMC`／`SFP`／`GPS module`／`Power Modules`／`filter`／`CR` → Tc；
  PA、毫米波的 BFIC／UDC／BFIC-Driver／Synthesizer、DC-DC、LDO、CPU 等 IC 類型 → Tj），沒有類型才用舊規則（PWR 類、名稱含 DDR 或 SFP → Tc，其餘 Tj）。
  ⚠ 所以**改元件類型會改變 5G-RRU 的判定溫度**（只在沒指定 `Limit_Ref` 時）。
- 5G-RRU 端：內部溫降＝從判定溫度的位置到散熱器，**Tc 不含 Rjc**；允許溫升、裕度、溫升組成因此一致。
  備份真實資料的體積與瓶頸完全不變（Tc 類元件 Rjc 都是 0）。
- **限溫疑似範例值 `CompMerge.limitSuspect`**（只提醒、不擋計算，琥珀色）：光模組 > 85 °C、DDR > 105 °C、
  功放以外 ≥ 200 °C（5G-RRU 內建範例的 SFP、Cavity Filter 都是 200，有專案原封不動沿用）。Tab1 限溫格虛線框＋
  「⚠ 疑似範例值 [確認]」、元件清單上方 `#sg-lim-sus-banner` 橫幅。按確認 → 寫 `_limit_ok` ＝ 當時的限溫；
  之後改成別的值會再提醒。未解鎖時下拉與確認鈕由 `applyReadonlyLock` 一起停用。
- 快選白名單 `SG_VARIANT_CARRY` 含 `Limit_Ref`（`_limit_ok` 不帶）；參照同步 `SG_REF_SPEC_FIELDS` 含 `Limit_Ref`
  （屬於這顆料本身）；Excel 匯出在限溫後面多一欄「限溫對象」。三方合併：`Limit(C)`＋`Limit_Ref` 綁成一組。
- 契約測試：`tests/limit-ref.test.js`；規則本身在共用的 `tests/comp-merge.unit.test.js` [M]／[N]。
  5G-RRU 端的計算與畫面見它的 CLAUDE.md「限溫對象」一節。

#### Tab1 Pd 欄的實測小標（`sgMeasHtml`）：套用後只留「✓ 已套用實測值」

Pd@55°C／Pd@25°C 底下的小標來自同專案「模擬與實測驗證」頁的實測 Pd（`validation_data[分類][].pd_meas`／`pd_source`），
不覆寫估值，只給一鍵套用（`sgApplyMeasured`）。2026-12 使用者要求：

- **套用過 → 只留短短的「✓ 已套用實測值」**（`.sg-meas-ref.is-applied`，tooltip 寫出實測值與來源）。判斷是**數值比對**
  （該欄估值＝實測值，`sgMeasApplied`），**不另存標記**（不新增元件欄位 → 不必動兩邊的 carry 白名單）。之後改成別的值 → 就地換回「↧ 套用」。
- `pd_source = 'both'`（常溫＝高溫）：兩欄都還沒套用 → 高溫欄一個合併的「↧ 套用(高溫+常溫)」；只套了其中一欄 → 另一欄各自的「↧ 套用」；
  兩欄都套用 → 兩格各一個標記。參照鎖定（`sgRefLocked`）的元件不給套用鈕。
- **版面：兩格不可再一高一低**。原本小標排在高溫欄輸入框下面，把那一格撐高，中間對齊後高溫、常溫兩個輸入框差 13px。
  現在有小標的列整列加 `tr.sg-has-meas`：**每一格底部保留同一條空間**（`padding-bottom: 24px`），小標絕對定位在那一條裡
  （`.sg-meas-slot`；放不下這一欄時往右伸到旁邊那一格的保留空間，不撐寬欄位）→ 同一列所有輸入框維持同一高度，列也比原本矮（約 55px，原本 58px）。
  沒有實測值的列照舊 36px。
- 改 Pd（含清空）、改名稱 → `sgOnCompEdit` 呼叫 `sgRefreshMeasCells` 就地更新同一列的兩個小標與 `sg-has-meas`（不整表重繪）。
- 契約測試：`tests/meas-applied.test.js`（含元件類型新增的 BFIC／UDC／BFIC-Driver／Synthesizer）。

##### ⚠ 不捏造 5G-RRU 專屬欄位（`sgMakeComp`）

AI-Thermal 原本有一份 `SG_DEFAULTS`，與 5G-RRU 的 `RF_DEFAULT`/`DIG_DEFAULT`/`PWR_DEFAULT`
**完全同值**，等於本工具先塞一份假資料、5G-RRU 端再也分不出「工程師真的填了 250」還是
「AI-Thermal 自動塞的 250」。已移除，新元件一律**不建立**這些 key。

**空值一定要「不寫 key」，不可寫 `''`**：`''` 在舊版 5G-RRU 的 `calcRow` 多半不會噴 NaN，而是靜默算成 0
（實測：`Thick` 空 → `R_int`=0、`Board_Type` 空 → `R_int`=0、`Pad_L/W` 空 → 面積用字串算出假值、
`Limit(C)` 空 → 裕度變超大負數），**方向是低估熱阻＝樂觀**，比 NaN 更危險。現在的 5G-RRU 載入時會把 `''`
刪掉並當成「沒填」擋下計算，但共用 DB 的規則不變：空值不寫 key。`sgCarrySrc` 會跳過 `undefined`，故快選不受影響。
- `sgMakeComp` **不建立 `Power(W)`**（原本寫 `''`）；使用者填了才有。
- 清空 Tab1 的共用數字欄（`SG_SHARED_NUM_FIELDS` = 限溫／瓦數／數量）時 `sgOnCompEdit` 一律 `delete` key。
- 存檔時元件清單經 `CompMerge.normalizeComp` 整理：共用數字欄轉成數字、`''`／非數字 → 不寫 key。

> ⚠ **這個「不捏造」在 5G-RRU 端的後果，已由它自己處理，不要為了消 NaN 而改成捏值**：
> 本工具建立的元件沒有 `Height(mm)`／`R_jc` 等 key，5G-RRU 載入後 `calcThermalResistance`
> 會拿 `undefined` 做算術 → Tj／裕度／允許溫升整列 NaN（而它的元件表 `value="(row[col]||0)"`
> 會把缺值顯示成 0，看起來跟正常元件一樣，使用者只會覺得「建法一樣為什麼只有這幾顆 NaN」）。
> 5G-RRU 端的處理（其 PR #87 起）：**元件欄位一律不補預設值**，缺必填（數量、瓦數；會發熱的另加高度、限溫、
> Rjc、導熱方式、介面材料、E-Pad 長寬）→ 紅框「必填」並**擋下計算**，直到使用者補齊或按 👁 排除。
> 另外 7 個欄位**全部**等於本工具舊版 `SG_DEFAULTS` 的元件（2026-09-18 以前建立的，例：Cygnus 40 顆）
> 會被標成「疑似舊版自動帶入的預設值」，一樣擋計算，使用者改成實際值或按「確認是實際值」（寫
> `_defaults_ok: true`）才解除。**本工具仍然不寫這些 key** —— 值要由擁有該欄位的工具給、而且要是實際值；
> 本工具能推導的（`Board_Type`／`Pad_L`／`Pad_W`／`R_jc`／`TIM_Type`）推導得越完整，使用者在 5G-RRU
> 要補的就越少。

⚠ **「從資料庫快選」的 carry 白名單兩邊都必須列全所有欄位**（AI-Thermal 的
`SG_VARIANT_CARRY` / 5G-RRU 的 `VARIANT_CARRY`）。漏列的 key 快選時就不會被帶過來（5G-RRU 已不套
分類預設 → 變成缺值被必填檢查擋下；本工具專屬欄位則整個掉失），複製完再存回共用 DB 就等於把對方工具填的真實值丟掉。新增任何每元件欄位時，
**同一個 commit 內要把它加進本工具的白名單，並在另一個 repo 同步補上**。
物件／陣列型欄位（`Rth`、`SpecFile`）carry 時必須深拷貝，否則新元件與來源共用參照。

> `SpecFile` 是檔案參照不是複本（實體檔在來源專案的 `SPEC/<專案名>/` 底下）。快選帶入時
> 會標 `SpecFile._from = <來源專案名>`，本專案刪除／換檔時只解除參照，不得刪來源檔。

#### ⚠ `SpecFile`：一顆元件可以有「多份」規格書（形狀會變，兩個 repo 都要照規矩讀）

同一顆料常常有 datasheet／application note／errata 好幾份 → 一顆元件可存多份規格書。
為了讓既有資料與 5G-RRU 端完全不受影響，**欄位仍叫 `SpecFile`，形狀隨份數變**：

| 份數 | `comp.SpecFile` |
|---|---|
| 0 | **key 不存在**（`delete`，不可寫 `''`／`[]`）|
| 1 | `{ path, name, at, by, _from? }` ← **與舊格式完全相同** |
| ≥2 | `[{ … }, { … }, …]`（陣列，每筆同上） |

- **讀一律 `sgSpecList(comp)`**（回陣列，吃得下單一物件）、**寫一律 `sgSpecStore(comp, list)`**
  （0 → delete key、1 → 寫回單一物件、≥2 → 陣列）。不要直接碰 `comp.SpecFile.path`。
- 之所以「1 份維持舊形狀」：既有專案在共用 DB 裡的內容一個位元都不用動（diff 最小），
  而且使用者瀏覽器若還快取著舊版前端，單份規格書照樣看得到（多份才會顯示成未上傳）。
- **`_from` 要逐份標**（`sgSpecMarkFrom(holder, projName)`）。漏標的那幾份會被當成本專案
  自己的檔案，刪除時就把來源專案的原始檔刪掉了。⚠ **5G-RRU 端同步實作** `specMarkFrom()`
  （其快選 `addFromVariant` 也會複製 `SpecFile`）—— 原本的 `if(src.SpecFile.path)` 只認單一
  物件，遇到陣列會整批漏標。
- UI（外層按鈕數量不變，仍是五顆）：`👁` 1 份直接看／多份在預覽視窗上方給**檔案切換列**
  並在按鈕上標數量徽章；`↑` 可一次選多檔並附加，**同檔名＝取代該筆**（同名上傳本來就會覆蓋
  SharePoint 上同一個路徑，若再新增一筆就會有兩筆指向同一個檔）；`↓`／`🗑` 多份時開
  **規格書清單**讓使用者挑；`🕘` 就是那個清單（逐份檢視／下載／🔄 取代／🗑 刪除＋上傳紀錄）。
- 取代（`🔄` 或同檔名上傳）：新檔上傳成功後才處理舊檔，且路徑相同（同名覆蓋）或舊檔是
  `_from` 參照時不刪。刪除一份只 `splice` 那一筆，其餘保留。
- ⚠ **實體檔一律等「儲存元件變更」成功後才刪**（`sgQueueSpecDelete` → `sgPendingSpecDeletes` →
  `saveAllTabs` 成功後 `sgFlushSpecDeletes`）。原本按 🗑 就立刻刪 SharePoint 上的檔，但移除參照要存檔才寫進
  資料庫 → 沒存就離開（換專案、放棄修改）時資料庫指著一個已經不存在的檔。換專案時待刪清單清空（沒存＝不刪）。
  真正刪之前再掃一次**所有專案**：還有任何元件指著同一個路徑（同名重新上傳、別的專案的快選參照）就不刪。
- 上限 `SG_SPEC_MAX = 20`。
- **TH/ME 頁（Tab2）只有 `👁`**：`th2SpecCell()` 讀的是 Tab2 自己的專案副本（`sgSpecView(cat, idx, k, 'tab2')`），
  因為兩頁各有獨立的專案選單。上傳／取代／刪除的入口**只留 Tab1**（UX 慣例 4：同一份檔案
  不開兩個寫入入口）；清單視窗從 Tab2 開啟時也只給檢視／下載。

> **快選面板可調整大小**：`.sg-picker-pop` 是 flex 直排（搜尋框與底部把手固定高、
> `.sg-picker-list` 用 `flex:1; min-height:0` 吃掉剩餘高度），所以拉高面板時變長的是
> 清單本身，而不是只把外框撐大。開啟時的 `display` 必須是 `flex` 不能是 `block`
> （否則清單吃不到剩餘高度）。⚠ 面板由 `sgRenderProjectComponents` 重繪時**重建**，
> 尺寸一定要記在 localStorage（`sgThermal.pickerSize`，三個分類共用）並在開啟時
> `sgPickerApplySize` 套回去，否則每次重繪就跳回預設；套回去時夾在 92vw／82vh 內
> （換小螢幕不會爆出畫面）。
>
> ⚠ **面板必須 `position: fixed`，不可用 `absolute`**：外層 `.sg-panel` 是 `overflow: hidden`，
> 元件表一長，動作列就落在 `.sg-panel` 底部，絕對定位的面板往下開出去的那一段
> **會被整片裁掉**（連把手一起），使用者只看到半截面板、也按不到任何地方調大小
> （實測 420px 高就被裁掉 78px、700px 高裁掉 358px；`elementFromPoint` 命中不到底部把手）。
> `fixed` 只受 transform／filter 類 containing block 影響（本頁祖先都沒有），不吃 overflow 裁切。
> 位置由 `sgPickerPlace()` 依觸發鈕算出並夾在視窗內（下方放不下就往上推、往左收，
> UX 慣例 6）；`fixed` 不跟著頁面走 → 開啟時掛 `scroll`／`resize` → `sgPickerReflow()`，
> 關閉時**必須移除**這兩個監聽。z-index 1200（在表格之上、各種 modal 1400+ 之下）。
>
> ⚠ **調整大小的把手要「看得見」，不要只靠 CSS `resize: both`**：原生把手只是右下角幾條
> 淡斜線、又疊在內容上，使用者回報「沒有可以手動調整視窗大小的地方」。現在是兩個明確的
> 把手：底部整列 `.sg-pk-footer`（`cursor: ns-resize` ＋文案＋`.sg-pk-grabber` 抓握紋路，
> 往下拖＝拉高，最常用）與右下角 `.sg-pk-grip`（18px 斜線格柵、`cursor: nwse-resize`，
> 寬高一起調），都走 `sgPickerDragStart(ev, cat, axis)`：拖曳中只改 inline style ＋
> `sgPickerPlace()` 重夾（底部不可掉出視窗，否則把手又抓不到），**放手才寫 localStorage**
> （不在 `mousemove` 裡碰 storage）。「重設大小」按鈕要 `onmousedown="event.stopPropagation()"`，
> 否則點它會先被當成一次拖曳。已不再使用 `ResizeObserver`（原本的兩個守衛連同它一起移除）。

> **快選是「一次性快照」，不是 live link**：`sgPickerAdd` 把來源元件的欄位整份抄進本專案，
> 之後兩邊各走各的（唯一真的連動的是 `SpecFile` 的路徑與 `tim_library` 的型號）。
> 來源後來補了熱阻，本專案不會自己變 → `sgRefSyncBadge` 每次重繪拿 `sgProjectTreeCache`
> （快選面板本來就讀好的全專案元件，不必多讀 DB）比對 `SG_REF_SPEC_FIELDS`
> （`Rth`／`SpecFile`／`Limit(C)`／`Limit_Ref`／`Type`／`Temp_Sensor`／`Local_Qty`／`Remote_Qty`
> —— 只有「屬於這顆料本身」的欄位），有差異就在元件名稱下方標「↻ 來源有更新 (n)」，
> 點開 `sgRefSyncOpen` 列出「目前 vs 來源」逐欄勾選套用。守則：
> **絕不自動覆蓋**（本專案可能刻意填不同值）；功耗／E-Pad 尺寸／導熱方式／TIM／備註
> **不在同步範圍**（跟著各專案自己的工況與散熱設計）；來源已清空的欄位**預設不勾**，
> 勾了是 `delete` key 而非寫 `''`；套用物件欄位要深拷貝（否則與 `sgProjectTreeCache` 共用參照）；
> `SpecFile` 套用後要重標 `_from`；改到 `Rth` 就呼叫 `sgSyncRjc(comp)` 讓 `R_jc` 跟著重算。
> 來源專案或同名元件不見了 → 參照已失效：整個參照標記不顯示、瓦數不鎖、不給更新鈕，存檔時清掉標記（見下一節）。

#### 快選參照的「來源專案名稱」用 id 查、來源不存在就清掉 ⚠️ 兩個工具共用規則

快選時元件上抄的是來源專案**當時的名稱**：`_ref_origin_project`、規格書每一份的 `SpecFile._from`、`_pd_meas_from`。
使用者回報兩件事：① 專案改名只動 `project_name`、id 不變（兩個工具都一樣）→「參照自 FDD 4T4R 60W」在來源改名後還是舊名稱；
② 來源已經不存在（專案被刪、或來源裡已經沒有同名元件 —— 多半是這顆快選後在本專案改了名、已經是另一顆料）
還寫著「曾參照自 X・來源已不存在」。

- **判斷在兩邊逐字相同的 `compMerge.js`**：`CompMerge.refOrigin(comp, projects)` → `{ id, name（目前名稱）, stored, gone }`，
  `gone` ＝ `'project'`（來源專案已刪除）／`'comp'`（來源專案三類都找過、沒有同名元件）／`false`；
  `CompMerge.refTidy(comp, projects)` 存檔時整理。`projects` 沒讀到就傳 `null` → **不判斷失效**（不在不確定時刪參照）。
- **顯示**：`sgRefInfo(comp)`（名單 `sgProjDocs`＝專案 id → document，只讀）／`sgRefOriginName`／`sgSpecFromName`／`sgRefLocked`。
  規格書的 `_from` 只存名稱、沒有 id → `_from` 等於元件存著的 `_ref_origin_project` 時換成目前名稱，否則照原字。
  所有顯示點（參照標記、`sgRefSyncOpen` 標題、規格書 👁／清單／預覽／刪除確認、TH/ME 頁的 👁）都走這幾個函式，
  **不要再直接印 `_ref_origin_project`／`s._from`、不要再直接讀 `_ref_locked`**。參照標記的 tooltip 另外寫出「快選當時名稱」。
  **參照失效 → 整個參照標記不顯示（不再有「來源已不存在」字樣）、瓦數不鎖**（`sgRefLocked`；`sgApplyMeasured` 也照它）、
  不給「↻ 來源有更新」。`sgRefSource` 先問 `refOrigin` 在不在，再到 `sgProjectTreeCache` 找來源（同類先找、再找其他類）比對差異。
- `sgProjDocs` 在 `sgLoadProjects`、`sgLoadVariantsCache`、存檔前（讀 `getCollection('projects')`）更新；
  本工具改名（`_sgApplyRenameToUI`）就地換掉它（**複本**，不改 DB 快取）、快選面板群組名稱（`sgProjectTreeCache`）與 `sgVariantsCache` 的來源名稱。
- **存檔時整理**（`sgRefTidyAll`，在 `saveAllTabs` 的 `mergeInto` **合併之後**、對要寫的那份複本做）：
  還在 → 換成目前名稱（`_ref_origin_project`；`_pd_meas_from`、`SpecFile._from` 等於舊名稱的一起換）；
  失效 → 拿掉 `_ref_origin_project`／`_ref_origin_id`／`_ref_locked`（瓦數照留）。合併後才做 → 不算「我改過」、不會跳衝突；
  5G-RRU 在我們載入後才改名／刪專案也跟得上。有清掉時狀態列附一句「清掉 N 顆元件的失效參照」。
  **規格書的 `_from` 不拿掉**（刪除時的保護標記：檔案在別的專案資料夾）、**路徑不動**（實體檔沒有搬，同下方「專案改名」）。
  只是載入、沒有存檔 → 資料不變、不算未存變更。
- 5G-RRU 同一套（`refInfoOf`／`refTidyFields`，見它的 CLAUDE.md「快選參照」）。
- 契約測試：`tests/ref-origin-name.test.js`、`tests/ref-sync.test.js` [E]；規則本身在共用的 `tests/comp-merge.unit.test.js` [O]。

#### ⚠ 參照也涵蓋 Tab2 的全部內容（含 Thermal Via 設計；值不在元件物件上）

使用者要求（2026-12）：快選別的專案的元件時，那顆在 TH/ME 頁填的內容與 Thermal Via 資料都要一起帶過來（原本只帶元件大小／高度）。
`sgPickSpec2` 取整筆 `thermal_specs`，`sgMergeSpec2(cur, vals, force)` 併入（直接套用與存檔併入共用同一個函式）：

- **尺寸**（`SG_REF_SPEC2_FIELDS`：元件大小／高度／E-PAD）逐欄只填空格，來源之後改了會列進「↻ 來源有更新」（E-PAD 來源沒填就不比對）。
- **散熱設計**（`SG_SPEC2_GROUPS`：TIM／凸台、主散熱路徑＋2R、`via` 整包、備註）**一組一組帶**：本專案這一組填過任何一格 → 整組不動
  （不可以把兩個專案的 TIM 類型、型號、凸台混在一起）。來源之後改了不提示；只有「本專案整組還空著」時才在 ↻ 清單列出來讓使用者補（備註不列）。
- **不帶** `via.pcbT`（來源專案的板厚，本專案用自己的 PCB 板厚）、`via.skip`／`skipNote`（要不要納入評估由本專案決定）。空值不帶、一律深拷貝。
- 元件大小與 TIM／凸台一起帶來 → 照抄、不重算；只帶到其中一邊 → 走 `applyHeatSourceSizeEffects`。
- **新增 `thermal_specs` 的欄位時**要決定它屬於哪一組，一併加進上面兩個常數之一，否則快選會漏帶。

⚠ 這些值存在 `thermal_specs[sgSpecKey(元件名)]`（Tab2 的資料），**不在元件物件上**，
而 Tab1/Tab2 各有獨立的專案選單 → 一律走 `sgApplySpec2(projId, compName, vals, force)`：

- **(a) Tab2 正好載入同一個專案** → 直接寫進記憶體的 `thermalSpecs`，畫面即時反映。
- **(b) 沒有** → 寫進 Tab2 的副本就是污染「別的專案」的資料 → 先存進 `sgPendingSpec2[projId]`，
  由 `saveAllTabs` 讀回該專案現有的 `thermal_specs`、**只填空格**後併進 **Tab1 的那一筆 op**
  （所以 Tab1 的存檔在這個情況下會寫 `thermal_specs`，是唯一的例外；讀-改-寫在持鎖狀態下進行）。
  Tab1 換專案時 `sgPendingSpec2 = {}` —— 未存檔的快選元件本來就會一起被丟掉。
- 快選帶入一律**只填空格**（本專案可能刻意量到不同尺寸）；`sgRefSyncApply` 是使用者逐欄勾選，
  才用 `force=true` 覆蓋（只有尺寸會覆蓋）。來源沒填 → 什麼都不做（不寫 `''`、不建立空的 spec 物件）。
- **差異比對只在「兩頁同專案」時進行**（`currentProjectId === sgProjectId`），否則本專案的現值
  根本不在記憶體裡，比了就是誤報 —— 這條與 `sgDeriveAllFromSpecs` 的「兩半都在記憶體裡才推導」
  是同一個道理。四頁同步開專案之後（見「四個功能頁同步開同一個專案」）兩頁平常一定同專案，這條守衛留給
  TH/ME 頁沒載入成功的情況；視窗說明文字寫的是「取自 TH/ME 頁、那一頁沒載入成功時不比對」，要與程式一致。
- 寫入 `heatSourceSize` 後要走 `applyHeatSourceSizeEffects(specKey)`（Pad → 重算凸台/TIM Size；
  Putty ＋「自動帶入」→ 凸台同步）。這段是從 `onCellChange` 抽出來共用的，
  **兩邊都要走同一個函式**，否則「手動改」與「參照帶入」的連動行為會分岔。

- 契約測試：`tests/ref-spec2.test.js`。

#### 切到 TH/ME 頁時同步 EE/RF/PWR 頁還沒存的元件清單（`clSyncFromTab1`）

TH/ME 頁的 `currentProjectData` 是載入時的副本 → `switchTab('complist')` 時（兩頁同專案、內容不同才做）換成 Tab1 目前三個陣列的**複本**並重繪：
剛快選／新增的元件、順序、瓦數、TH Via 內徑／Qty 不必先存檔就看得到。不影響存檔（元件清單由 Tab1 那一筆寫入）與未存變更判斷。

#### 同料號共用規格書（`_spec_link`）—— 同一個專案裡同一顆 IC、不同功能

同一顆 IC 負責不同功能 → 瓦數不同、分開建立，但規格書是同一份。每列右邊的 🔗（`sgLinkOpen`）：**「＋ 同一顆料再建一筆」**（`sgLinkDuplicate`），或**引用已建好的另一顆**（`sgLinkTo`）。

- ⚠ **只共用規格書檔案（`SpecFile`），不要再加欄位**（使用者 2026-12：「我要的只有 SPEC 就好」）。原本連類型、限溫、熱阻、TH/ME 頁三個尺寸一起共用 →
  引用 BF IC 的那顆類型被改成 `BFIC`，5G-RRU 用類型加總 BF IC 顆數、推算天線陣列，把它的數量也算進去，3D 排列整個亂掉。
- 引用端元件存 `_spec_link` ＝ 來源元件的 `_cid`（改名、拖曳順序都不斷）。`SpecFile` 照樣寫在每一筆自己身上，5G-RRU 不必改。引用端只有上傳／刪除停用，其他欄位都照常可改。
- 來源的規格書一改就 `sgLinkPush(comp)`（`sgSpecStore`、↻ 套用來源更新都會呼叫）。載入時不動資料；兩邊不同 → 標「↻ 規格書與來源不同」，按了、確認後才換。
- 建立引用時：規格書取聯集（不刪實體檔），同檔名以來源為準、先問；**其他欄位兩顆都不碰**。這顆原本的引用者改指到新來源（只有一層、不會循環）。
- 再建一筆：其他欄位照抄當起始值、之後各自獨立；名稱自動加 (2)；**類型、數量、瓦數、備註不照抄**。
- 刪除來源 → 第一個引用者接手。來源不存在（別的工具刪的）→ 當作沒有引用，存檔時 `sgLinkTidy` 清標記、值保留。
- `_spec_link` 不列入 `SG_VARIANT_CARRY`（本專案內的 id，快選到別的專案沒有意義）。
- 契約測試：`tests/spec-link.test.js`。

#### Tab1 元件排序：按住 ⠿ 上下拖曳（`sgDragStart`）

取代原本每列的 ▲▼。pointer 事件、插入線＋元件名稱標籤、靠近畫面上下緣自動捲動（往那個方向拖才捲）、Esc 取消；
把手有焦點時鍵盤 ↑／↓ 也能移動。只在同一個分類內移動；放開才改資料（`sgMoveCompTo`）。契約測試：`tests/drag-sort.test.js`。

#### TH/ME 頁 E-PAD 必填（`epadInfo`）

使用者要求：EE/RF/PWR 頁「TH Via內徑(mil)」「TH Via Qty」**任一欄是數字**（N/A、空白、0 不算，`ViaCalc.tvNum`）→ TH/ME 頁的 E-PAD 就必填；
主散熱路徑＝Thermal Via、IC top＋2R 也是。填的值存 `epadSize`，**Thermal Via 頁讀的就是同一欄**，不必再填一次。

- 沒填或看不懂 → 紅框「必填」＋分類標題列「⚠ E-PAD 未填 N 顆」（點了跳過去）＋存檔訊息提醒；**不擋存檔**。填值就地更新（`epadRefresh`，不整表重繪）。
- 焊盤在 Thermal Via 頁設成圓形 → 顯示那一頁的直徑「⌀n」（沒填 → 「填直徑」，點了過去填）。勾了「暫不納入熱流評估」→ 欄位在、不催填。
- 每一列只看自己（同料號共用的只有規格書，E-PAD 各填各的）。匯出與畫面同一個判斷。
- **每一列都有 E-PAD 的位置**（不需要的寫「E-PAD —」），窄版（< 1470px）表頭也有 E-PAD 欄名：使用者回報 17 吋畫面 E-PAD 欄位會消失
  （原本窄版把欄名整個收掉、沒選 Thermal Via 的列什麼都不顯示）。
- 契約測試：`tests/epad-required.test.js`、`tests/complist-layout.test.js` [A2]。

> **規格書線上預覽（Tab1 規格書欄的 👁）**：`sgSpecView` 用 `dbAdapter.getSpecMeta(path)`
> 取回 `downloadUrl`／`webUrl`，把 bytes 抓下來做成 blob URL 就地顯示 —— PDF 走 iframe
> （瀏覽器內建檢視器）、圖片走 `<img>`、純文字逸出後放 `<pre>`；Office 檔瀏覽器沒有檢視器，
> 改給 SharePoint `webUrl`（Office Online，一樣不必下載），其餘格式說明不能預覽並指向下載。
> ⚠ **blob 的 MIME 一律由副檔名決定，不可改用伺服器回的 content-type**：blob: URL 會繼承本頁
> origin，讓瀏覽器把某個上傳檔當成 HTML 解析，等於給它在本站 origin 執行腳本的機會。
> 預覽只讀不寫 → 按鈕標 `sg-spec-ro`，未解鎖（唯讀）時照樣能看；關閉時要 `revokeObjectURL`
> 並以序號讓仍在飛的非同步結果失效。`graphDb.getSpecSrc` 現在是 `getSpecMeta` 的薄包裝
> （單一事實來源）。

> **規格書預覽是「浮動視窗」，不是 modal**（`#sg-specview-modal` 容器 `pointer-events:none`、無遮罩，只有 `.sg-specview-box` 吃事件）：
> 開著規格書照樣能編輯底下的 Tab1／Tab2。標題列可拖曳移動、八個邊／角可縮放（`.sv-rz`，圓角會裁掉角落 → 角落把手 22px）、
> 雙擊標題列或 ⛶ 鈕切全螢幕（`sv-max`）再按縮回原位置大小；位置大小記在 localStorage `sgThermal.specViewGeom`（開啟時夾回畫面內）。
> 拖曳／縮放中加 `.sv-dragging` 關掉 iframe 的 pointer-events，並用 pointer capture。PDF 左側縮圖欄靠網址參數
> （`#navpanes=0|1&pagemode=none|thumbs`）控制，「☰ 縮圖」鈕切換時重建 iframe（回到第一頁），偏好記在 `sgThermal.specViewNav`；非 PDF 不顯示該鈕。
> Esc 只有焦點在視窗內才關閉（非 modal，不可攔截編輯頁面的 Esc），z-index 1300（在快選面板之上、各 modal 之下）。
> 測試：`tests/spec-viewer.test.js` [F]。

> `R_jc` 由 AI-Thermal 的熱阻表自動推導（見下節），不是使用者在 AI-Thermal 直接填的。

#### `R_jc` 的單一事實來源：AI-Thermal 的 `comp.Rth`

`comp.Rth = [{ type, value, cond, primary }]` 逐筆記錄 datasheet 的熱阻標法。
存檔時 `sgSyncRjcAll` 會把其中的 **θJC** 寫進 `comp.R_jc` 供 5G-RRU 算 Tj：

- **依主散熱路徑取用**（`sgHeatPathOf` → `sgRjcWantFor` → `sgRjcFromRth`）：熱從哪一面出去，就用那一面的 θJC。
  `IC top`（熱從封裝上表面經 TIM 出去、5G-RRU 端 `R_int = 0`）→ **θJC,top**；
  `Copper Coin`／`Thermal Via`（穿板、從底面出去）→ **θJC,bottom**；`Metal Face`（金屬散熱面，不分上下）→ 同沒選，
  維持原本順序、不標 fallback。同一種有多筆 → 標「主要」的優先。
  主散熱路徑取自 Tab2（兩頁同專案用 TH/ME 頁記憶體裡的最新值），沒有就看元件上的 `Board_Type`。
  ⚠ 原本一律優先取標「主要」／θJC,bottom：露銅焊墊封裝的 θJC,bottom 通常比 θJC,top 小很多 →
  IC top 元件的 Tj 被低估（偏樂觀）。
- 熱阻表沒有對應的那一種 → 暫用另一種、回傳 `fallback: true`：熱阻視窗顯示琥珀色提醒（`.sg-rth-fallback`），
  Tab1 熱阻按鈕的 tooltip 也寫出來；5G-RRU 端看 `Board_Type` 與 `_rjc_from` 對不上時標 ⚠。
- 沒選主散熱路徑 → 維持原本順序（標「主要」的 → 第一筆 `JC_bot` → 第一筆 `JC_top`）。來源記在 `comp._rjc_from`。
- **只有 θJC 可以當 `R_jc`**。5G-RRU 的熱路徑是 `Tj = Tc + P×R_jc`、
  `Tc = T_hsk + P×(R_int + R_TIM)`；θJA 含到環境的整條路徑、θJB 到板子、Ψ 是特性參數，
  硬塞會讓 Tj 重複計算而失真。
- 沒有任何 θJC 時不動 `R_jc`（保留既有值），只清掉 `_rjc_from`。
  ⚠ 這也是 5G-RRU 端**唯一**還能自行輸入 Rjc 的情況：它以 `_rjc_from` 判斷要不要鎖欄位，
  沒有標記就當成「本工具沒推導過」而開放輸入。所以不要為了「清乾淨」而在沒有 θJC 時
  順手寫 `R_jc = 0` —— 那會把對方填的值洗掉，且方向是低估熱阻。

#### `Board_Type` / `Pad_L` / `Pad_W` 的單一事實來源：Tab2「主散熱路徑」

Tab2 原本的「散熱方向」（`IC top`/`IC bot`/`雙向`）改為 **「主散熱路徑」**，選項直接對應
5G-RRU 的導熱方式，並同時決定 `Pad_L`/`Pad_W` 取哪個尺寸（`HEAT_PATH_MAP`）：

| 主散熱路徑 | `Board_Type` | `Pad_L`/`Pad_W` 取自 |
|---|---|---|
| `Copper Coin` | `Copper Coin` | `heatSourceSize`（元件大小）|
| `Thermal Via` | `Thermal Via` | `epadSize`（**E-PAD 大小**，選此值才出現的分支欄）|
| `IC top` | `IC top` | `heatSourceSize`（不穿板：5G-RRU 端 `R_int = 0`、`R_TIM` 以元件上表面積 `Pad_L×Pad_W` 計算）|
| `Metal Face` | `Metal Face` | `heatSourceSize`（**金屬散熱面**：腔體濾波器本體、模組底板、法蘭直接貼散熱器，不穿板；5G-RRU 端算法同 `IC top`）|
| `None` | `None` | `0` |

> `Metal Face` 是使用者要求加的（2026-10）：熱網路工具有「金屬散熱面（底板・法蘭・模組面）」這條路徑，
> 原本這裡沒有對應的選項，腔體濾波器只能選 `None` → 熱網路工具當成「沒指定」、散熱路徑鎖不上。
> 熱網路工具把它讀成 `DirectMetal` 並鎖定；5G-RRU 的 `BOARD_TYPES` 同時加上同名選項（**三個 repo 一起改**）。
> 下拉的值照舊是英文（與 5G-RRU 的導熱方式同名），每個選項有中文說明（`HEAT_DIR_TIPS`，滑過去看得到）。

- `Pad_L`/`Pad_W` 是 **E-PAD（散熱焊墊）尺寸，不是 IC 外型尺寸**。Copper Coin 也需要它
  （5G-RRU 的 die-attach solder 項是 `t_Solder/(K_Solder × pa × Voiding)`，直接除以 `pa`），
  不能只靠它參數控制台的 coin L/W。
- 未選主散熱路徑，或尺寸解析不出來 → **不寫任何 key**（不寫半套、不寫 `''`）。
- 舊值 `IC bot`/`雙向` 在新選項無對應（資料裡看不出是 Coin 還是 Via）→ 載入時顯示空白＋
  琥珀色「需重選」提示（`HEAT_PATH_LEGACY`），匯出也不輸出該值。
- 寫 `Board_Type` 時一併寫 `comp._bt_from = 'heatDirection'`（Pad 則是既有的 `comp._pad_from`
  = `epadSize`／`heatSourceSize`／`none`，`R_jc` 是 `comp._rjc_from`）。這三個是**來源標記**，
  5G-RRU 端據此在元件清單把該欄標成「AI-Thermal 推導值」（欄位左側藍邊＋tooltip），
  提醒 RRU 端改了會被下次存檔覆寫。標記是內部欄位（底線開頭），不列入 carry 白名單。
- ⚠ `IC top` 原本壓成 `Board_Type='None'`，5G-RRU 因此分不出「不穿板但從上表面散熱」與
  「不計基板路徑」，且它的 `None` 會把接觸面積算成 `(Pad_L+Thick)×(Pad_W+Thick)`（高估面積
  ＝低估 `R_TIM`）。5G-RRU 已新增同名的 `IC top` 選項，此處才改為直接寫 `'IC top'`。
  既有以 `IC top` 推導出的元件在下次存檔時會由 `None` 變成 `IC top`，該元件的 `R_TIM`
  會**變大**（面積改回 `Pad_L×Pad_W`）——方向是保守的，屬修正。
- 推導時機在 `saveAllTabs`（`sgDeriveAllFromSpecs`）。⚠ `thermal_specs` 與 `rf_data` 同屬一個
  專案 document，但 Tab1/Tab2 各有獨立的專案選單且各持一份 `rf_data` 副本，所以只在
  「同一專案的兩半都在記憶體裡」時推導：兩頁同專案 → 推到 **Tab1 的副本**（否則 Tab1 的
  寫入會蓋回去）；Tab2 單獨載入別的專案 → 推到 Tab2 的副本並把三個陣列補進 Tab2 的寫入。

#### `TIM_Model`：Tab2 的 TIM 選型

Tab2「TIM Type」欄底下多一個**型號**下拉，只列出 `tim_library` 中 `timType` 相符的型號
（`timLibModelCell` / `onTimModelChange`），存 `thermal_specs[key].timModel`（型號名）。
存檔時 `sgDeriveFromSpec` 寫成 `comp.TIM_Model`；取消選型則 `delete` 該 key（不寫 `''`）。

- **選了型號 → Tab2 的「TIM 厚度」改由該型號的 `thickness`（預設厚度）帶入並鎖定**，
  優先於 `TIM_PRESETS` 的分類預設，且不再受 `TIM_THICKNESS_OPTIONS` 固定清單限制
  （型號可能是 1.2mm 這種清單裡沒有的值）。鎖定值顯示為純文字＋`✂`，tooltip 標明來源型號。
- 換型號會 `delete padUnlock.timThickness`，讓新型號的厚度生效（來源變動要跟隨）。
  換 TIM 類型會 `delete spec.timModel` —— 型號隸屬於某個類型。
- 型號庫裡沒有該類型的型號時，顯示「型號庫無 X 型號」並指路到工具列按鈕，不給空下拉。
- 型號在庫裡被刪掉時，下拉仍把舊值列出來並標「（已從型號庫移除）」＋琥珀色，
  **不靜默改掉使用者填的內容**。
- 型號庫是頂層 collection、與專案無關，但選型下拉需要它 → Tab2 載入專案後背景
  `timLibLoad()`，讀完再 `renderAllCategories()` 一次。

#### `TIM_Type` 也由 Tab2 推導（5G-RRU 移除 `Pad2` 之後才開的連動）

5G-RRU 的 TIM 類型已收斂成與本工具相同的 `Grease / Pad / Putty / None`（其 PR #76 移除
`Pad2`），因此 `sgDeriveFromSpec` 現在把 Tab2 的 `spec.timType` 一併寫成 `comp.TIM_Type`。
兩個守則不可拿掉：

1. **只有「Tab2 這一列有選 TIM 類型」時才管這顆元件的 TIM 欄位。** 沒選（顯示「—」）
   或 Tab2 根本沒有這一列 → `TIM_Type` 與 `TIM_Model` 兩個 key 都不動。
   5G-RRU 端也選得了型號，Tab2 沒填就清掉對方的 `TIM_Model`，等於靜默把它的 k/t
   換回 `K_<Type>`/`t_<Type>`，方向是低估熱阻。
2. **舊類型（`SG_TIM_LEGACY_TYPES` = `Pad2` / `Solder`）沒有「連型號一起寫」就不覆寫。**
   它們吃的是別組 global 參數（`Pad2` → `K_Pad2`/`t_Pad2`），只換類型不換 k/t 來源
   等於靜默改變計算結果。有選型號時才收斂成 `Pad` ＋型號（＝完成遷移）。

取消選型一律 `delete comp.TIM_Model`，不可寫 `''`。

**來源標記 `_tim_from = 'timType'`**（同 `_bt_from`／`_pad_from`）：Tab2 選了 TIM 類型、而且真的寫進元件 → 標；Tab2 改回「—」或舊類型沒被收斂
→ 拿掉標記（值不動）。5G-RRU 據此在「介面材料」欄標藍邊（AI-Thermal 自動帶入）。三方合併裡跟 `TIM_Type`／`TIM_Model` 綁成一組。
契約測試：`tests/tim-type-derive.test.js`。

#### TIM Type 選 `None` → 凸台大小／凸台表面處理／TIM 厚度／TIM Size 反灰「不適用」

使用者要求：不使用介面材料時這四欄沒有意義，直接屏蔽反灰（`timNaFor`／`timNaTd`，`td.tim-na-cell`）。

- 四格顯示灰底「不適用」，**沒有任何輸入框／下拉／✂**（參照文字，不是停用的輸入框；同 FR2 的「Backoff／Duplex 不適用」）。
  灰底要 `!important`：主題樣式的 `.comp-table tr:hover td` 帶 `!important`，否則滑過那一列就不灰了。
- **原值留在 `thermal_specs` 不刪**（選錯 None 不會把資料洗掉）；tooltip 寫出保留的原值。改選其他 TIM 類型時照
  `onTimTypeChange` 依該類型重新帶入（`None` 分支原本的行為不變：刪 `timSize`、凸台「自動帶入」→「自訂」）。
- 只有 `None` 才屏蔽；還沒選（「—」）照舊。**IC 距離 HSK 不在此列**（沒有 TIM 也仍有距離）。
- 匯出（Excel／PDF 共用 `collectExportDataByCategory`）這四欄寫「不適用」，與畫面一致、不輸出保留的舊值。
- 這四個值只有本工具在用（5G-RRU 3D 頁打包了 `bossSize` 但沒有使用），所以只改顯示、不改資料。
- 契約測試：`tests/tim-none-na.test.js`。

> 5G-RRU 端對舊資料仍保有讀取相容（`TIM_LEGACY_PARAM`）：`TIM_Type: 'Pad2'` 的元件繼續
> 以該專案殘留的 `K_Pad2`/`t_Pad2` 計算，並在畫面上提示改用「`Pad` ＋型號」；
> 它的參數控制台已不再有 `K_Pad2` / `t_Pad2` 欄位（也不再寫入這兩個 key，但既有專案的值保留）。

#### 專案「改名」只改 `project_name`，**絕不動 document id**

Tab1 的「✏️ 重新命名」（`sgAskRenameProject` / `sgConfirmRenameProject`）只寫
`updateDoc('projects', id, { project_name })`。

- **id 是所有東西的錨點**：三個頁籤的專案選單、標註圖片路徑（`tcp_images/<projectId>_…`）、
  跨頁載入都靠它。改 id 等於搬家，必須整批搬移參照 —— 所以不做。
- **不要順手更新 `meta`**：它是 nested object，shallow merge 會整顆換掉 5G-RRU 寫的內容。
- 改完**不可呼叫 `sgLoadProjects()`** 來刷新下拉 —— 它會 `dbAdapter.refresh()` 重讀磁碟，
  把使用者尚未儲存的元件編輯整個丟掉。改為 `_sgApplyRenameToUI()` 就地換掉三個下拉的
  `<option>` 文字，並同步三份已載入的 `*ProjectData.project_name`。
- 驗證：名稱不可空白；**不可與其他專案同名** —— 規格書路徑是 `SPEC/<專案名>/…`，
  撞名會讓兩個專案共用同一個資料夾。
- ⚠ **既有規格書檔案不會跟著搬**：每顆元件的 `SpecFile.path` 存的是完整路徑，所以下載
  照常；只有改名後「新上傳」的檔案會進新資料夾。這點在彈窗說明裡有明講，不要拿掉。
- 別的專案從這個專案快選過的元件：「參照自」用 id 查名稱，改名後立刻顯示新名稱；元件上存的名稱等那個專案下次存檔時更新
  （見上方「快選參照的來源專案名稱用 id 查」；5G-RRU 也一樣）。改名本身**不去寫別的專案**。

#### 元件改名 → 以元件名稱當 key 的資料一起搬（兩個工具都能改名）⚠️

本工具有好幾份資料用「元件名稱」當 key，改名時全部要跟著搬，否則變孤兒（TH/ME 頁那一列變空白、推導不出
導熱方式／E-Pad → 到 5G-RRU 變必填紅框；實測值掛在舊名稱底下、新名稱另外多一列空白的）：

| 資料 | 位置 | key |
|---|---|---|
| TH/ME 頁規格、隱藏清單 | `thermal_specs`、`hidden_components` | `sgSpecKey(名稱)`（不分分類）|
| Tab3 實測、要驗證清單 | `validation_data[分類][].component`、`vd_hidden_components` | 名稱、`分類\|名稱` |
| Tab1 標註 | `tcPlacement[分類].pages[].annotations[].componentRef` | 名稱 |

改名有兩個來源，最後都在**存檔時、寫入當下的最新內容上**統一搬（`sgCollectRenames` → `sgApplyRenames`）：

- **本工具 Tab1 改名**（`sgOnCompEdit` → `sgRenameSpecRefs`）：畫面上正好載入同一個專案的 TH/ME 頁／Tab3 當場搬
  （它們那份元件清單的名稱一起改），快選帶入還沒存的尺寸（`sgPendingSpec2`）也跟著走。沒載入的頁**不必記下來**
  （原本的 `sgPendingRenames` 已移除）：存檔時比對「資料庫裡這顆元件的名稱」與「要寫的名稱」就知道要搬。
- **5G-RRU 改名**：它不碰這些資料，存檔時在元件上標 **`_renamed_from` ＝ 資料庫裡這些資料掛在哪個名稱底下**
  （它寫入當下拿資料庫最新內容算：沒改名不標、改回原名不標、連改兩次仍指向最早的名稱）。本工具：
  - 載入各頁時（`sgLoadRenames`：Tab1 的標註與手上那份 `thermal_specs`、TH/ME 頁、Tab3）先照標記搬**記憶體**裡那一份，
    畫面才對得上，並提示「存檔後寫回資料庫」；Tab1 同專案有還沒存的改名時，也把該頁的元件清單副本換成 Tab1 的名稱。
  - 存檔時搬好**所有**以名稱當 key 的資料，才在同一次寫入裡清掉 `_renamed_from`（`sgClearRenameMarks`）。
- 存檔時每顆元件的「候選舊名」＝它的 `_renamed_from`＋資料庫最新／畫面／載入時快照裡的名稱（用 `_cid` 對；
  資料庫舊資料還沒有 id 時用快照裡的名稱對）。同一個專案在一批寫入裡可能有三筆（Tab1／TH/ME 頁／Tab3）：
  **寫元件清單的那一筆算出改名**，同批後面的寫入沿用（`writeBatch` 依序計算）、各自搬自己要寫的那份；
  沒有頁面載入的那份就在資料庫最新內容上搬（`moveDbStores`）。寫入時搬的是複本，成功後記憶體再套同一批改名。
- 守則：**新名稱已經有資料 → 不覆蓋**（兩份都保留、提示）；Tab3 新名稱只有自動產生的空白列（沒有任何量測值／備註）
  → 用舊名稱那一列取代。**舊名稱現在是另一顆元件的名稱 → 不搬**（那是它的資料）。
- 合併時不比對 `_renamed_from`（`SG_MERGE_DERIVED`；兩個工具寫入時都會重新決定它），不會為它跳衝突。
- 契約測試：`tests/merge-save.test.js` [E]／[J]／[K]；5G-RRU 端 `tests/merge-save.test.js` [I]。

#### 存檔三方合併（`compMerge.js`）⚠️ 兩個 repo 共用同一份

兩個工具存檔時都會把整份元件清單（`rf_data`／`digital_data`／`pwr_data`）用自己畫面上的副本寫回。
直接寫回 → 對方在我們**載入之後**存的修改被整批蓋掉（例：本工具開著專案 → 5G-RRU 補了元件高度存檔 →
回本工具改瓦數存檔 → 高度被蓋回沒有）。

- **`compMerge.js`（＋`tests/comp-merge.unit.test.js`）在兩個 repo 內容逐字相同**，改一邊就同步另一邊。
  它也放了幾個**共用元件語意**函式（`limitRef`／`limitSuspect`、快選參照的 `refOrigin`／`refTidy`）：兩個工具的畫面與計算必須判斷一致。
- 快照：`sgProjectBase`（Tab1 載入時）、`clProjectBase`（Tab2 載入時；TH/ME 頁單獨推導別的專案、把三個陣列
  補進 Tab2 的寫入時用）。載入時 `CompMerge.ensureProjectCids` 補發 `_cid`，快照與畫面同一份 id；
  `sgMakeComp`（含快選）一律給**新的** `_cid`。
- `saveAllTabs` 的 Tab1／Tab2 寫入改成 **fields 函式**：`dbAdapter.writeBatch` 在「寫入當下的最新內容」上呼叫
  （412 重讀後重算；本機檔模式的 `ConflictError` 由 `CompMerge.saveWithMerge` 重試），逐顆元件、逐欄比對：
  我沒改 → 用資料庫的；只有我改 → 用我的；**兩邊改得不一樣 → 存檔前跳衝突視窗**，每一列選「用我的／用資料庫的」，
  全部選完才能存；取消 → 什麼都不寫、狀態列說明。相依欄位整組比對（E-Pad 長寬＋`_pad_from`、`R_jc`＋`_rjc_from`、
  `Board_Type`＋`_bt_from`、`TIM_Type`＋`TIM_Model`＋`_tim_from`、`Limit(C)`＋`Limit_Ref`）。本工具自己推導的欄位（`sgSyncRjcAll`、`sgDeriveAllFromSpecs`
  在存檔前算好）屬於「我的修改」，照常寫入。
- 本工具專屬、不與 5G-RRU 共寫的欄位（`param_*`、`tcPlacement`、`thermal_specs`、`validation_data`…）不做三方合併。
- 存檔成功 → 畫面換成實際寫入的內容（含併入的 5G-RRU 修改）並當作新快照；兩頁同專案時 TH/ME 頁那份元件清單
  也一起換；狀態列附一句「已合併：併入資料庫最新的 N 項修改…」。
- **`graphDb`／`fileDb` 的 `getDoc` 回複本、`setDoc`／`updateDoc`／`writeBatch` 存複本**：畫面不可再持有 DB 快取
  的活參照（原本 Tab1 還沒存的修改，可能在存 TIM 型號庫之類的其他寫檔動作時被一起寫進資料庫）。
  `writeBatch` **先把整批要寫的內容算完才動快取**：任何一筆丟例外（例如合併有未決定的衝突）→ 整批不寫。
  `getCollection` 仍回快取本身，呼叫端只能讀。
- 契約測試：`tests/merge-save.test.js`、`tests/comp-merge.unit.test.js`、`tests/optimistic-concurrency.test.js`（T12–T16）。

#### 元件位置標註（`tcPlacement`）頁面格式 v2 —— 只有本工具讀寫

編輯器（Tab1「📍 元件位置標註」，`tcpOpenModal`）是固定 **1280×800 的畫布**，整塊用 `transform: scale()` 貼合視窗、可再放大／平移；
座標全部存「相對圖」或「畫布 px」，換螢幕不會飄（UX 慣例 8）。互動與圖片工具參考 Report Builder 的標註頁。

```
tcPlacement[rf|digital|pwr].pages[] = {
  id, title, isCustomTitle, imageData('sp:<路徑>' 或 data URL), v: 2,
  imgBox {x,y,w,h}   畫布上看得到的圖框（裁切後）
  crop   {x,y,w,h}   裁切視窗（0~1，相對轉向後的整張圖；沒有 key＝整張）—— 非破壞，隨時可還原
  imgRot 0|90|180|270、imgFh   CSS 顯示（先鏡像再旋轉）—— 不重新壓縮、不重新上傳
  imgAdj {b,c,s}     亮度／對比／飽和度（%，CSS filter）—— 無損
  labelSize 'S'|'M'|'L'、showIdx
  annotations: [{ id, x, y（0~100，相對轉向後的整張圖）, componentRef, lx, ly（標籤左上，畫布 px）}]
}
```

- **舊資料（v1：`imgFrame` 工作區 px、`labelX/labelY`、`lc`）開啟時才轉換**（`tcpNormalizePage`），點的 `x/y` 意義不變；
  轉換走 `tcpQuiet`：原本沒有未存變更 → 轉完重設乾淨基準（唯讀檢視打開也不會變成「有未存變更」）。
  其他分類沒打開過的頁維持 v1，存檔原樣寫回，打開時再轉。⚠ 還停在舊版前端的使用者打開 v2 頁會看不到標籤
  （版本橫幅會提醒更新）；舊版若再「旋轉／翻轉」會把圖燒進點陣圖、卻不動 `imgRot` → 新版看起來轉兩次。
- **換圖／刪圖／刪頁都不再立刻刪 SharePoint 上的檔**（原本按了就刪，沒存檔就離開時資料庫指著已刪的檔）；
  存檔成功後由 `tcpAuditImages` 對帳清孤兒。`tcpCollectUsedImagePaths` 把這次開啟期間**復原紀錄**還指著的圖也算在用，
  否則存檔後 Ctrl+Z 會把參照還原到一個已被刪掉的檔。
- 復原／取消復原（`tcpPushHist`，每頁各一份、上限 60 步）只在記憶體，不寫進資料庫；連續方向鍵微調合併成一步。
- 放入的圖：長邊上限 2000 px、JPEG 0.82（原本 1000 px／0.72，PCB 細字放大後看不清）。
- 「💾 儲存」＝`saveAllTabs`（存全部分頁，UX 慣例 10）；開著時被上鎖 → `tcpSyncPlacementBtns` 立刻切成唯讀檢視。
- 契約測試：`tests/tcp-editor.test.js`。

#### 模擬與實驗驗證（Tab3）的誤差判定 —— 與 Report Builder 比對頁同一套規則 ⚠️

`VD_DEV = { goodPct: 10, warnPct: 20, goodC: 2, warnC: 4 }`（`vdJudge`／`vdRowCalc`），與
Thermal-Test-Report-Builder 比對頁的 `SIM_DEV_*` **數值一致，改門檻要兩個 repo 一起改**。

- **溫度以溫升為基準**：溫升誤差% = (模擬校正 − 實測) ÷ (實測 − Ta) × 100。不可再用 °C 溫度當分母
  （°C 沒有真正的零點；同樣誤差在 Ta 越高時 % 越小）。實測溫升 ≤ 0 或沒有 Ta → 不算 %，只看溫差。
  判定取「% 門檻」與「絕對溫差下限」較寬鬆者（下限＝熱電偶量測不確定度）；% 格與溫差格**同一個判定、同色**。
- **Pd**：Pd 誤差% = (估值 − 實測) ÷ 實測 × 100（正＝估值偏高、保守）。門檻同溫度（功耗誤差會等比例變成溫升誤差）；
  有實測溫升時另算「對溫度的影響」≈ Pd 誤差% × 實測溫升，影響 ≤ 2／4°C 也算 ✅／⚠（小功率元件不會因為 20% 判紅）。
  Pd 估值依該列選的來源（高溫／常溫）。
- **比對環溫 Ta**：預設取專案環溫（Tab1 `param_temp`，`custom` 取 `param_temp_custom`；Tab1 正好載入同專案時用它記憶體裡的值），
  鎖定顯示＋「✂ 手動指定」（UX 慣例 2）→ 存 `projects[id].vd_ta`；「↺ 取專案環溫」→ 存檔時寫 `null` 清掉（shallow merge 不寫 key 清不掉）。
- 判定規則（含可展開的「公式與依據」）放在 `#vd-container` 裡：未解鎖時 Ta 按鈕一起鎖、匯出 PDF 時展開一起印；
  匯出 Excel 帶計算欄與「判定規則」工作表（原本計算欄匯出是空白）。
- 備註欄是 📝 icon（與 Tab1 同一套：`.sg-note-btn`，沒寫反灰、有寫上色；`noteModalOpen` 共用編輯視窗；
  滑過 `noteTipShow` 顯示完整內容）。匯出 PDF 時暫時把 icon 換成備註文字再截圖。
- 契約測試：`tests/vd-judge.test.js`。

#### 四個功能頁頂部精簡：專案卡片＋工具列（EE/RF/PWR、TH/ME、模擬與實測驗證、Thermal Via）

使用者要求頂部資訊欄整體高度壓掉一半以上，四頁用同一套（實測 StarKcore-12L、1536、不含 4 秒自動收起的載入提示列）：

| 頁 | 原本（面板頂端 → 主要內容） | 現在 |
|---|---|---|
| EE/RF/PWR | 402px（含高溫／常溫條件）| 165px |
| TH/ME | 235px（卡片＋另一條匯出列）| 104px |
| 模擬與實測驗證 | 183px ＋ 判定規則框約 150px | 104px ＋ 判定規則 57px |
| Thermal Via | 183px | 104px |

- 卡片標題列縮薄、內距縮小（Tab1 `#tab-specgen > .sg-panel`；其他三頁 `.card.proj-card`）。
- 工具列四頁共用 `.sg-proj-toolbar`：`.sg-proj-field`（「選擇專案」在下拉左邊）、`.sg-proj-actions`（載入／儲存…，34px）、
  `.sg-proj-exports`（匯出鈕半高、靠右）。1281～1500px 下拉縮到 230px，1366 也排成一行；≤1280px 下拉獨佔一行。
- **TH/ME 頁原本卡片下面另一條匯出列**（PDF／Excel／🧪 TIM 型號庫／EE 匯出／EE 匯入）併進卡片工具列右側，
  容器仍是 `#export-toolbar`（沒選專案時整組隱藏，`renderAllCategories`／`onProjectChange` 照舊切 display）；
  「被勾選隱藏的元件不會出現在匯出表格中」改成 PDF／Excel 鈕的 tooltip。
- EE/RF/PWR 頁：高溫／常溫條件（環溫／Backoff／Duplex＋RF／Digital／PWR／Total Pd）合成**同一個 grid 的兩列**
  （`.sg-power-grid`；`.sg-power-group`／`.sg-power-row` 用 `display: contents` 攤平）→ 欄位上下對齊，chip 26px。
  `sgRenderProjectComponents` 仍往 `#sg-power-row-hot`／`#sg-power-row-rt` 填 7 個 chip，**加減 chip 要一起改
  `grid-template-columns` 的欄數**（第 1 欄是跨兩列的頻段 `#sg-band-cell`、第 2 欄是條件名稱，後面 7 格；
  FR2 時 Backoff＋Duplex 合成一格跨兩欄）；1250px 以下改回每個條件一行。拿掉「目前專案元件清單」小標題。
- 模擬與實測驗證頁：判定規則（`vdRulesHtml`）收成兩行 —— ① 標題＋「RF/EE/PWR 填寫…」＋比對環溫 Ta
  ② 溫度、Pd 兩組門檻（`.vd-rules-grp` 不換行，放不下整組換行）＋「公式與依據」（展開時 `flex-basis:100%` 自己佔一行）。
  PDF 匯出截的就是這個 DOM，螢幕與 PDF 一致。
- 右側浮動工具列讓位：模擬與實測驗證頁整頁讓（原本儲存鈕、比對環溫的 ✂ 被蓋住）；EE/RF/PWR 頁**只讓專案列**
  （原本匯出 PDF 被蓋住）—— 它的元件表很寬，整頁讓的話 1366 會被裁掉一截（Cygnus 實測 9px → 65px）。
- PDF 匯出：EE/RF/PWR 頁只截元件表本體（`#sg-project-components-body`），不受影響。
- 契約測試：`tests/sg-head-layout.test.js`（Tab1 高度 ≤ 200px、兩列對齊、環溫自訂、1920／1536／1366／1200；
  其他三頁卡片 ≤ 100px、工具列一行、不被右側工具列蓋住、TH/ME 匯出併入卡片、驗證頁規則兩行）。

#### Pd 加總（`sgPdSum`／`sgPdChipsHtml`）：改了立刻更新、沒填不當 0

高溫／常溫條件右邊的 RF／Digital／PWR／Total：
- 改瓦數、數量 → `sgRefreshPdTotals` 只換那八格（原本要重新載入或新增元件才會變；整頁不重繪，游標不跳）。
- **沒填的不可默默當 0 W**：整類沒填 → 「未填」、部分沒填 → 「216 W 缺3」、Total 標 ＊，琥珀虛線（`.is-miss`）＋tooltip 寫缺幾列、哪個條件。
  數量明確填 0 的不算（原本 `|| 1` 會把 0 顆算成 1 顆）。
- 驗證頁：估值沒填時 `pd_est` 存成 0 → `vdRowCalc` 不算誤差（原本判「偏低 100%」❌）。
- 契約測試：`tests/pd-total.test.js`（也含限溫疑似範例值橫幅與「確認」鈕的版面）。

#### 專案頻段 FR1／FR2（`projects[id].band`）—— Backoff／Duplex 只屬於 FR1

使用者要求：新增專案時選這案子是 FR1 還是 FR2，FR2 就不填 Backoff 與 Duplex Mode。

- 值 `'FR1'`／`'FR2'`，**沒有 key＝FR1**：這個選項加上去之前建的專案一律當 FR1（備份裡 8 個專案看起來都是 Sub-6 的案子，
  FDD 的更不可能是 FR2——FR2 只有 TDD），畫面與存檔行為和原本完全相同；只是載入再存檔**不寫** `band`（`_sgDirtyView` 用 `band || 'FR1'` 比，選回 FR1 也不算未存變更）。
  判斷一律走 `sgBandOf(p)`。
- 新增專案表單（`sgCreateProject`）：兩張選項卡，預設 FR1，建立時一律寫 `band`；建完選項回到 FR1。
  radio 不包在 `.field` 裡（`.field input` 會把它撐成 100% 寬）。
- 既有專案改頻段：高溫／常溫條件表最左邊跨兩列的「頻段」下拉（`#sg-band-cell`、`sgOnBandChange`），
  跟環溫一樣按「儲存元件變更」才寫回；未解鎖時由 `applyReadonlyLock` 停用。
- **FR2**：條件表的 Backoff＋Duplex 換成一格「Backoff／Duplex：FR2 不適用」（`sgNaChipHtml`，參照文字不是停用的欄位）；
  `saveAllTabs` **不寫** `param_backoff`／`param_duplex`／`param_backoff_rt`／`param_duplex_rt`（不捏造 `'TDD 75%'`）。
  原本填過的值**留在資料庫不刪** → 切回 FR1 會再顯示；「不適用」格的 tooltip 寫出保留的值。
- Backoff／Duplex 只是記錄的條件、**不參與 Pd 加總**（`catPower` 只看 `Power(W)`／`Power_RT(W)`），所以切換頻段不會改變任何數字。
  5G-RRU 不讀 `param_backoff*`／`param_duplex*`（它的 `updateDoc` merge 原樣保留）。
- ⚠ **5G-RRU 讀 `band` 來分路**（2026-12 使用者決定）：`'FR2'` → 5G-RRU 切成 FR2 專用的參數控制台與計算（實際疊構：上蓋＝前蓋 → RF 板 →
  Digital＋PWR 板（同一水平）→ 下方 heatsink＝後殼；也可以 Digital 疊在 RF 上面（Digital／PWR 在 RF 天線面前面，不可以蓋到天線陣列）、RF ↔ Digital 平對接、PWR 跟 Digital 合板（合板時 PWR 分類的元件放在 Digital 板上）；前蓋＋後殼雙面散熱
  （兩面各自的鰭片製程／air gap）或單面散熱（熱全部往後殼、前蓋是塑膠罩或不散熱的金屬蓋）、天線前方塑膠天線罩；每片板子的熱往哪一面在 5G-RRU 的參數控制台設定，
  個別元件在 5G-RRU 元件表的「走哪一面」改 —— **只存在 5G-RRU 的專案資料，不寫進本工具的元件規格**），其他值照 FR1。**所以在這裡改頻段會改變 5G-RRU 的計算方式**（它切回分頁就會重新載入／切換）。
  5G-RRU 一般存檔不寫 `band`；它的「複製專案」「匯出專案」把 `band` 原樣帶過去（複本保持同一個頻段）。細節見 5G-RRU 的 `docs/FR2-PLAN.md`。
- ⚠ **5G-RRU 讀元件類型 `BFIC`**（FR2 專案的 RF 類）：類型是 BFIC 的元件（一列、數量＝顆數）在 5G-RRU 跟著天線陣列排成格子
  （每顆在它負責的天線單元正後方；H／V 極化各一半＝左右或上下兩組，在 5G-RRU 的 3D 頁選，兩組之間是 HSK 分隔牆），元件相對高度自動帶「最上面那一列」。
  **類型選錯（例：選成 UDC）就不會這樣排**；`BFIC-Driver` 是另一顆料、不算 BF IC。排法設定存在 5G-RRU 的 `layout3d_fr2`（本工具原樣保留）。
  BF IC 分成兩列（H、V 各一列）時，5G-RRU **照元件清單的順序**分：第一列拿左／上那一組、第二列拿右／下那一組，高度各自算（名稱裡的 H／V 不影響；
  哪一半是 H 在 5G-RRU 不指定）。BF IC 的轉向、列距／行距、整組離 RF 板邊也在 5G-RRU 的 3D 頁調（整組位置＝BF IC 的座標：天線陣列照 BF IC 的位置推算、塑膠窗跟著移；改列距／行距時 BF IC 不會被拉回置中）。
  **一顆 BF IC 帶一塊子陣列**（2026-12）：5G-RRU 的天線陣列（天線禁置區）由 BF IC 的**數量**與排法推算（每顆的子陣列 × 天線單元間距＋H／V 兩組中間多空的排數＋外圈 dummy＋板邊），
  所以**這裡改 BF IC 的數量，5G-RRU 的天線陣列、前蓋塑膠窗、前蓋鰭片都會跟著變**（5G-RRU 參數控制台按 ✂ 才改回手填陣列）。
- ⚠ **一列多顆的元件（例：DDR 數量 2）的元件相對高度在 5G-RRU 只有一個**（溫度照它算，建議填最高那顆）；5G-RRU 的 3D 頁可以逐顆擺長度位置（`layout3d_fr2.posL`，只改 3D）。
- 不認得的值（例：手動寫進 `'FR3'`）→ 下拉補「FR3（未知值）」照原字顯示、行為照 FR1、存檔原樣寫回，不靜默改掉。
- 契約測試：`tests/fr-band.test.js`。

#### PCB 板厚（`projects[id].pcb_thickness`）—— Tab1 三個分類標題列的下拉

使用者要求：RF／Digital／PWR 三個分類的標題列各加一個 PCB 板厚下拉（常用三個＋自訂）。RRU 的 RF 板、數位板、電源板
通常是不同片板子，厚度各自記在自己的分類上。

- 值 `{ RF: 2.2, Digital: 2.4, PWR: 1.6 }`（mm，number）；key 與 `SG_CAT_MAP` 相同。**沒有 key（或那個分類沒有 key）＝沒設定**；
  選「未設定」一律 `delete`，不寫 `''`／`0`。選項：未設定／1.6／2.0／2.4 mm（`SG_PCB_T_PRESETS`）／自訂…。
- 自訂：選了先出現數字欄（聚焦、紅框「必填」），填了才寫入；> 0 且 ≤ `SG_PCB_T_MAX`（10 mm）才收，不合理的值留在欄位裡、
  紅框、不寫入；填的剛好是常用值 → 下拉直接顯示那一項。換值只換標題列那一小塊（`sgPcbTRefresh`，不整表重繪）。
- **位置緊接在標題文字後面，不放最右邊**：這頁的元件表很寬，右側浮動工具列在 1648px 以下會蓋住標題列的右端。
- 存檔：碰過才寫（`sgProjectData.pcb_thickness` 存在）→ 寫整個物件（key 排序，`sgPcbTNorm`）；全部改回未設定 → 寫 `{}`
  （shallow merge 才清得掉）。沒碰過的專案只是載入再存檔 → 不寫這個 key。未存變更比對同樣排序（改了又改回不算）。
- 不認得的值（例：`'abc'`）→ 補「abc（未知值）」選項照原字顯示、存檔原樣寫回，不靜默改掉。未解鎖時由 `applyReadonlyLock` 停用。
- Excel 匯出：每個分類表格下面空一列寫「PCB 板厚(mm)」；PDF 是畫面截圖，標題列上就看得到。
- **PCB 板厚以這裡為主**（使用者決定，2026-10）：
  - Thermal Via 頁：`ViaCalc.resolve` 的板厚順序＝本頁指定（`via.pcbT`）→ **這裡該分類的板厚**（`ViaCalc.pcbOf(pcb_thickness, cat)`）
    → 舊專案殘留的 5G-RRU `t_PCB`（`srcTFrom` = `'pcb'`／`'rru'`，鎖定欄位、提示、Excel「板厚來源」照它寫；5G-RRU 已經不寫這個 key、它自己也不再用）。EE 頁正好載入同一個專案時
    讀它記憶體裡的值（還沒存的也算，`sgPcbTSet` 會 `viaRenderSoon`）。
  - **5G-RRU 一律用這裡的板厚**（使用者 2026-12：「以後會強制一定要在 AI-Thermal 填好板厚度再來計算」，FR1、FR2 都是；它的參數控制台已拿掉 `t_PCB`）：
    FR1 ＝ 有 Thermal Via 發熱元件的分類要設；FR2 ＝ RF、Digital 一律要設、PWR 是另一片板子（沒跟 Digital 合板）時也要。
    沒設定 → 5G-RRU 擋計算、指路回這一頁（唯讀參照，它不寫這個 key）。複製出來的專案也要在這裡替複本設定。
    本頁 Thermal Via 的 5G-RRU 說明（`viaRruNoteHtml`）與 Excel「5G-RRU 基板熱阻採用」在分類沒設定時寫「5G-RRU 會擋下計算」，不拿 `t_PCB` 算數字。
  - **熱網路工具**（RRU-Thermal-Network-Visualizer）02 匯入這個專案時，拿它當「板級導熱孔」元件的板厚。
- 契約測試：`tests/pcb-thickness.test.js`。

#### 2R：另一面也散熱（`thermal_specs[元件].path2`）＋ PCB 等效 K（`projects[id].pcb_k`）⚠️ 兩個工具共用規則

使用者定義（2026-12）：FR2 的 RF 板一面是天線，元件只能放另一面、熱從頂面走散熱器，但元件底下照樣打了 via 把熱帶到 PCB、從板子散到空氣
（模擬會建 2R model）；也要支援 via 過去之後再接 TIM＋散熱器。**要不要分兩邊由使用者逐顆選，工具只提示、不自動套用**（使用者決定；有時兩面都有 θJC 但沒打 via）。

- **TH/ME 頁主散熱路徑下拉右邊的「2R」小鈕**（`p2BtnHtml` → `p2Open` 視窗；主散熱路徑是 IC top／Thermal Via／Copper Coin 才有）：灰＝單邊、
  虛線藍＝可以分兩邊（上下兩面都有 θJC＋有打 via，只是提示、資料不變）、實心藍＝已選、琥珀＝已選但資料不夠（tooltip 列出缺什麼）。
  - `'air'` 只有主路徑 IC top 才有（另一面＝底面、經 via 到 PCB）；`'tim'`：IC top → 底面經 via 再接 TIM；Thermal Via／Copper Coin → 頂面接 TIM（接觸面積＝元件大小）。
  - 改回單邊 → 三個 key 都刪（不寫 `''`）。IC top＋另一面走 PCB → E-PAD 欄跟著出現（via 在 E-PAD 底下）。
  - 視窗裡的清單（`p2Checks`）寫出 θJC、via、E-PAD、板厚、等效 K 各自有沒有、在哪一頁填。缺資料照樣可以先選：**5G-RRU 在補齊之前照單邊算**（Tj 偏高、偏保守），不擋計算。
  - 有 2R 鈕的下拉用自己的小箭頭（原生箭頭 16px 會把「Thermal Via」截掉，17 吋）。唯讀時可以打開看、不能改。
- **判斷的單一事實來源 `ViaCalc.path2Of`**（兩邊逐字相同的 `viaCalc.js`）；5G-RRU 的計算（`twoR.js`、分流公式）見它的 CLAUDE.md「2R」一節。
- **PCB 等效 K**（使用者決定 2026-12：自動算）：EE/RF/PWR 頁分類標題列第二個下拉（`sgPcbKHtml`）選層數 → 存疊構 `{ n, out, in, cu }`，K 由 `ViaCalc.pcbKOf` 照同一列的
  PCB 板厚**當場算、不存結果**（板厚改了自動跟著變）；旁邊「1/0.5 oz · 60%」鈕開小視窗改銅厚與殘銅率（`sgPcbKOpen`，按確定才寫；換層數時照舊）；「直接填 K…」→ 存一個數字。
  K ＝ [385 × 殘銅率 × 銅總厚 ＋ 0.3 × 其餘] ÷ 板厚，銅總厚 ＝ 35 µm × (2 × 外層 oz ＋ (層數 − 2) × 內層 oz)；預設 1／0.5 oz、60%（1.6 mm 板跟使用者原本的層數對照表接近；
  **不要改回固定對照表**：12 層 2.4 mm 只有約 24，查表填 35 會高估攤熱）。沒設板厚 → 寫出原因、5G-RRU 照單邊算。
  其他規則跟 `pcb_thickness` 同一套（沒設定刪 key、不認得的值照原字顯示、碰過才寫、Excel 多一列）。只有選了 `'air'` 的元件會用到；是**沿板面方向**的值。
- 匯出：主散熱路徑後面加「＋另一面…」；Thermal Via 頁的說明與 Excel「5G-RRU 基板熱阻採用」寫另一面會用這個 K_eff。
- 契約測試：`tests/path2-2r.test.js`；規則本身在共用的 `viaCalc.js`（5G-RRU `tests/two-r.unit.test.js`）。

#### TH/ME-專案元件清單（Tab2）版面：22 吋與 17 吋筆電都不可有橫向捲軸 ⚠️

- 目標寬度：1920（22 吋）、1536（17 吋筆電 125% 縮放）、1600，並留餘裕到 1366。`.comp-table` **不設表格最小寬度**
  （原本 `min-width:1400px`＋各欄下限合計約 1600px，比 1480px 的內容區還寬）。
- **每一欄都要有 `min-width`（放得下內容的下限）＋`width`（建議寬度）**：`table-layout:auto` 會把多出來的寬度
  先全部塞給「沒寫 width」的欄。欄裡的 input/select 是 `width:100%`、對最小寬度貢獻 0，所以下限只由 `min-width`
  與表頭（nowrap）決定 —— **加欄位、改表頭、加長下拉選項時要一起調這組數字**，跑 `tests/complist-layout.test.js` 量。
- 元件名稱不再 `nowrap`（`overflow-wrap:anywhere`）：多的寬度依比例它分得最多，真的放不下才在 `-` 處換行。
  鎖定值＋✂ 的格子標 `lock-cell`（`nowrap`），✂ 不會掉到下一行。
- 右側浮動工具列（`#tc-rail-wrapper`，fixed、right:18px）在 1648px 以下會蓋住最右欄（備註 📝）：工具列在預設位置時
  `#tab-complist` 右側讓出 `clamp(0, (1648px − 100vw)/2, 56px)`；拖走（`.gm-moved`）就不讓。
- 備註欄是 📝 icon（與 Tab1／Tab3 同一套），值仍存 `thermal_specs[key].note`：`clNoteOpen` → `noteModalOpen`，
  清空 → 刪 key（spec 空了整個刪，與 `onCellChange` 同一套）。Excel／PDF 匯出照舊印文字，PDF 用 `pre-wrap` 保留換行。
- 重繪（`renderAllCategories`）時展開中的「被隱藏的元件」維持展開（`details[data-cat]`），否則頁面變短、捲動位置會跳。
- 唯讀時點 `.sg-spec-ro`（👁、📝 這類唯讀檢視鈕）不再跳「目前為唯讀狀態」提示（`bindReadonlyHints`）。
- 契約測試：`tests/complist-layout.test.js`。

#### 凸台&TIM尺寸速算（Tab4）：公式單一事實來源＋輸入檢查

- 低功率（P ≤ 5W）公式只有一份：`calcBossDims(L, W)`（`calcBossResult` 是它的字串包裝）。速算頁 `calc()` 與
  TH/ME 頁的 Pad 自動帶入（`applyPadAutoCalcData`）**都走它**，不可在 `calc()` 裡再寫一份。
- 最小加工尺寸 6 × 6 mm 是**每一邊**都 ≥ 6（`BOSS_MIN_MM`）：細長 IC 的短邊補到 6（8×3 → 8×6）。
  ⚠ 原本只看長邊，8×3 會給 8×3。TH/ME 頁既有的凸台值不會自己變，重新觸發自動帶入（改元件大小、重選 Pad）時才更新。
- 凸台高度 t 只在 > 5W 納入計算（45 度法則 (L+2t)×(W+2t)）：≤ 5W 欄位 `disabled`（值收進 `dataset.stash`、畫面清空），
  > 5W 自動打開且**必填**、再切回來會放回原值。L／W／P／t 空白不可當 0 算 → 紅框＋「必填／須大於 0」，結果顯示「—」。
- 高功率徽章是琥珀色（不是錯誤，紅色保留給 Fail）。
- 契約測試：`tests/calc-tab.test.js`。

#### Thermal Via 計算頁（原獨立工具 thermal-via-calculator 移植）⚠️

頁籤在「凸台&TIM尺寸速算」與「使用者建議與改善」之間（`switchTab('via')`，`tabMap.via = 4`、`feedback = 5`）。
計算核心是純函式檔 **`viaCalc.js`**（`ViaCalc`，畫面／匯出／測試共用），畫面與資料連動在 `index.html` 的 `via*` 函式。

- **專案選單與其他功能頁同步**（四頁同一個專案，見「四個功能頁同步開同一個專案」；`#via-project-select` 鏡像 `#project-select`）。
  via 設計存在 **`thermal_specs[sgSpecKey(元件名)].via`**，兩頁編輯的是記憶體裡同一份 `thermalSpecs` →
  存檔（TH/ME 頁那一筆寫入）、未存變更偵測（`_clDirtyView`）、元件改名搬資料（`sgApplyRenames`／`sgMoveKey` 整筆搬）
  全部沿用既有機制，**不要另開一個 `projects[id]` 的 key**。5G-RRU **唯讀** `thermal_specs`（用 via 設計算逐顆 K_eff，見下方
  「5G-RRU 逐顆 K_eff」）、從不寫它 → 改 `via` 物件的 key 或意義＝跨工具 schema 變更，兩邊 CLAUDE.md 與 `viaCalc.js` 要一起改。
- `via` 物件（**空值一律不寫 key**；空的 `via`／spec 物件要刪掉，否則「看一眼」就變成未存變更 → `viaCleanup`）：

  | key | 意義 |
  |---|---|
  | `shape` | `'circle'`（沒有 key＝矩形）|
  | `padD` | 圓形焊盤直徑 mm。**矩形的 L×W 就是 TH/ME 頁的 `epadSize`**（同一欄，不另存一份；本頁改的就是它）|
  | `pattern` | `'staggered'`（沒有 key＝矩陣）|
  | `qty`／`diaMil` | **有 key＝本頁的試算值**（✂ 解鎖後、或 EE 清單沒填時）；沒有 key＝取 EE 清單的 `TV_Qty`／`TV_ID_mil` |
  | `pitchMil` | 中心間距（mil；畫面可切 mm，存一律 mil）|
  | `pcbT` | 有 key＝本頁指定；沒有＝取 EE/RF/PWR 頁該分類的 PCB 板厚（`pcb_thickness`），也沒有才取 5G-RRU 專案參數 `global_params.t_PCB`（**唯讀參照，本工具不寫 global_params**）|
  | `plating` | 鍍銅厚度 mm（沒有 key＝預設 1 mil）。⚠ 是**孔壁電鍍銅**（barrel plating），不是表層銅箔；選項：20 µm（IPC-6012 Class 2 平均）／25.4 µm（≈ Class 3，預設）／35 µm（加厚孔銅）／自訂。舊工具的「1 oz」標籤已改（值 0.035 不變）|
  | `fill`／`fillK` | 塞孔材料（`ViaCalc.FILLS` 的 key，必填）／自訂 K |
  | `skip`／`skipNote` | `true`＝**暫不納入熱流評估**（例：規格溫度很高、不建模）／原因（選填）。取消勾選＝刪這兩個 key，其他 via 資料不動 |

  **計算結果（K_eff、R_th…）不存**，每次由輸入重算（單一事實來源）。
- **納入條件**（`viaReasons`）：EE 清單 `TV_ID_mil` 或 `TV_Qty` 填了數字（`'N/A'`／空白／0 不算），或 **TH/ME 頁的
  `heatDirection` 選了 Thermal Via**。⚠ **不看 5G-RRU 的導熱方式**（元件上的 `Board_Type`）——使用者決定：EE 清單標 N/A、
  TH/ME 頁也沒選的元件，不因為 5G-RRU 那邊設了 Thermal Via 就被拉進來（例：Cygnus 的元件 TV 都是 N/A 卻被納入）。
  `viaPathOf` 仍保留 `Board_Type` fallback，只用在「5G-RRU 會怎麼算」的說明與匯出欄（那是在描述 5G-RRU 的實際行為）。
  不再符合條件但有 `via` 資料 → 列在清單最下面「不在納入條件內（資料保留）」，**不刪**。
- **未完善提示**：頁首摘要＋「待完善清單」（缺哪些欄位、哪些有干涉，點一下跳過去）＋分頁按鈕上的數字徽章（`viaUpdateBadge`，
  未完善＋配置有問題的顆數）。EE 頁改 TH Via 內徑／Qty 時徽章就地更新（`sgOnCompEdit`／`sgOnTvChange` 呼叫）。
- **暫不納入熱流評估**（`viaToggleSkip`）：待完善清單每一列左邊、編輯區上方各有一個勾選。勾了 → `via.skip = true`，
  移出待完善清單、計數（「納入 N 顆」不含它）與分頁徽章，改列在「⏸ 暫不納入熱流評估」群組（可收合、顯示原因）與左側清單的同名群組；
  via 資料原樣保留、也可以繼續填；取消勾選即恢復。`viaPartition` 回 `{ inc, skip, orphan }`（`row.grp`）。
  ⚠ 列的結構是「`<label>` 勾選＋`<button class="via-todo-go">` 跳轉」並排 —— checkbox 不可包進 button（無效 HTML、點了會先觸發跳轉）；
  勾選是寫入（未解鎖時停用），跳轉鈕標 `sg-spec-ro`（唯讀也能看）。
- **有來源的欄位**（UX 慣例 2）：Via 數量／內徑鎖定顯示 EE 清單的值（白底黑字＋✂）；✂ → 本頁試算值（琥珀色提醒與 EE 清單不同）；
  「↺ 取 EE 清單值」刪掉試算值；「⇪ 寫回 EE 清單」**只在 EE/RF/PWR 頁載入同一個專案時可用**（寫進 `sgProjectData` 那顆元件、
  跟著 EE 頁的存檔與三方合併寫入），寫回後刪掉試算值。EE 頁沒載入同一個專案時停用並說明 —— 不可改寫 TH/ME 頁那份元件副本
  （兩頁各持一份元件清單，見「存檔三方合併」）。E-PAD：TH/ME 頁沒填時暫用 5G-RRU 的 `Pad_L`/`Pad_W`（`Board_Type` 是
  Thermal Via 或 `_pad_from === 'epadSize'` 才算數），鎖定＋✂（✂＝帶入成 `epadSize`）。
- **元件清單來源**：EE 頁正好載入同一個專案時用它記憶體裡的元件（含還沒存的 TH Via 內徑／Qty、新增的元件），否則用 TH/ME 頁的副本。
- **重繪**：打字（`input`）只換表單以外的部分（`viaRender({ keepForm: true })`，游標不跳）；提交（`change`）下一個 tick 整頁重繪並把焦點
  放回 `data-fid` 相同的那一格（`viaCommit`）。TH/ME 頁 `renderAllCategories` 結尾呼叫 **`viaRenderSoon`（下一個 tick）**——
  ⚠ 不可改成同步：EE 頁改名是「先搬 TH/ME 資料並重繪、再寫新名稱」，同步重繪會拿舊名稱對不上新 key，選取跳到別顆。
- **唯讀**：`via-container` 在 `RO_CONTAINER_BAR`；元件清單、待完善清單、mil/mm 切換、換算框標 `sg-spec-ro`（未解鎖照樣能看、能切換）。
- **計算模型與修正**（詳見 `viaCalc.js` 檔頭）：E-PAD 內穿板方向一維、面積加權並聯
  `K_eff = (N·A_cu·K_Cu + N·A_fill·K_fill + A_FR4·K_FR4) ÷ A_pad`、`R_th = t ÷ (K_eff·A_pad)`（°C/W），與舊工具逐字相同。
  **中心間距不影響 K_eff**，只用於排列／干涉檢查。相對舊工具修正：自動間距與畫圖改用同一個排列（`ViaCalc.grid`）、
  交錯排列納入 √3/2 列距、邊距以孔壁計（舊版只算中心）、單顆不需要間距、最後一列置中、via 總面積 > 焊盤判為不成立
  （舊版照算 → 高估）、圓形偶數顆不再「中心＋3」、干涉拆成「孔壁重疊＝錯誤／中心距 < 2 倍內徑＝提醒」、熱阻單位 °C/W、
  剖面圖厚度方向另外縮放（小焊盤原本畫出界）。
- **5G-RRU 逐顆 K_eff（`viaCalc.js` ⚠️ 兩個 repo 共用同一份）**：5G-RRU 算導熱方式＝Thermal Via 的元件時，這顆有完整的 via 設計
  就用它的 K_eff，抓不到才用 5G-RRU 參數控制台的通用值 `K_Via`。**共用「算法」、不共用「結果」**：兩邊各自從資料庫的原始輸入當場算
  （**不要**另存一個元件欄位給 5G-RRU 讀 —— 快選複製會帶出過期值、存檔推導只在兩頁同專案時才跑、還得加進兩邊的 carry 白名單）。
  - **`viaCalc.js` 與 `tests/via-calc.unit.test.js` 在兩個 repo 內容逐字相同**（同 `compMerge.js`），改一邊就同步另一邊（`diff` 無輸出）。
    熱網路工具也放了一份逐字相同的 `viaCalc.js`（`src/importers/component/viaCalc.js`，02 匯入時算 K_eff），改了要一起換。
  - 單一事實來源 `ViaCalc.keffForComp(comp, thermal_specs, global_params, pcbT?)` → `{ ok, keff, aPad, reason, missing, issues, src, t, tFrom, … }`
    （`pcbT`＝這顆所屬分類的 PCB 板厚，`ViaCalc.pcbOf`；只影響 `t`／`rth`，K_eff 與板厚無關）；
    輸入解析 `ViaCalc.resolve`（本頁的 `viaResolve` 就是它的薄包裝，`sgParseLW`／`sgSpecKey`／`viaTvNum` 的同等邏輯也在裡面，
    viaCalc.js 不依賴 index.html 的任何全域函式）。spec 先用 `specKey(元件名)` 找，找不到且元件有 `_renamed_from` → 用舊名稱。
  - K_eff 只需要焊盤、數量、內徑、鍍銅、塞孔材料（**與 PCB 厚度、中心間距無關**）。試算值（`via.qty`／`via.diaMil`）**照用**
    （與本頁看到的 K_eff 一致）。不 ok 的原因（`ViaCalc.reasonText`，兩邊同一套文字）：`nodata`（沒有 via 設計）、`skip`（暫不納入）、
    `missing`（缺 K_eff 需要的輸入）、`over`（via 面積超過焊盤）→ 5G-RRU 用通用值。配置有問題（孔壁超出／重疊、沒填中心間距）→ K_eff 照用、
    5G-RRU 標 ⚠（`issues`）。
  - 5G-RRU 的基板熱阻（使用者決定）：`R_int ＝ 板厚 ÷ (K_eff × A_pad)`（`ViaCalc.rint`；板厚＝EE 頁該分類的 PCB 板厚，沒設定 → 5G-RRU 擋下計算）＝ 本頁的 R_th（板厚相同時）：
    via 只在焊盤底下 → **不加擴散面積**；K_eff 已含銅壁／塞孔／FR4 → **不除 Via_Eff**。通用值那條路徑照舊（擴散面積、÷ Via_Eff）。
  - 本頁的說明（`viaRruNoteHtml`，主散熱路徑＝Thermal Via 時顯示）照 5G-RRU 的實際行為寫（UX 慣例 11）：ok →「5G-RRU 會用這個 K_eff…
    R_int = 板厚 ÷ (K_eff × 焊盤面積) ≈ X °C/W」（板厚與它實際用的同一個：分類 PCB 板厚；沒設定 → 寫「5G-RRU 會擋下計算」）；不 ok →「會用通用值 K_Via = 30（原因）」；
    路徑不是 Thermal Via → 「5G-RRU 不會用到」。
    匯出 Excel 最後一欄「5G-RRU 基板熱阻採用」同一套判斷。**本工具不寫回 5G-RRU 的任何欄位**。
  - 5G-RRU 讀的是存進資料庫的 `thermal_specs`：本頁存檔後，5G-RRU 切回分頁（`checkProjectFreshness`）就會換成最新的並重算。
  - 原始規格與決策過程見 `docs/5G-RRU-ThermalVia-K值-prompt.md`。
- 「使用者建議與改善」的「發生分頁」下拉（表單 `#fb-tab-sel` 與列表的分頁篩選）有「Thermal Via 計算」。⚠ 回饋的讀取來源是
  SharePoint List（`PRIMARY_FEEDBACK: 'list'`），它的 `Tab` 欄是固定選項的 choice 欄（`docs/lists-migration.md`）：
  選項不在 List 裡的值寫入會被拒（JSON 照寫、List 沒有 → 列表看不到那筆）。**新增分頁選項一律先在 List 加、再改兩個下拉**，文字逐字一致。
- 契約測試：`tests/via-calc.unit.test.js`（純 Node、兩個 repo 共用：公式與舊版對照、排列、自動間距、檢查、`keffForComp`）、
  `tests/via-tab.test.js`（headless；含 5G-RRU 說明照實際行為、Excel「5G-RRU 基板熱阻採用」欄）。5G-RRU 端：`tests/via-k.test.js`。

#### 標註圖片清孤兒：專案 id 要「完全相同」（`listTcpImages`）

檔名是 `${projectId}_${catKey}_${ts}.jpg`，專案 id 本身可能含底線 → 從右邊拆出分類與時間戳，剩下的才是專案 id，
必須完全相等。⚠ 原本用 `startsWith(projectId + '_')`：專案 `FDD_4T4R_60W` 每次存檔清孤兒時，會把
`FDD_4T4R_60W_v2`（5G-RRU「複製專案」取名「FDD 4T4R 60W v2」就會產生這種 id）的圖當成孤兒刪掉；刪專案時也一樣。
檔名對不上格式的一律不列（不認得的檔案不刪）。

#### SharePoint 讀寫防護（`graphDb.js`）

- `_graphGet`：`cache:'no-store'`＋no-cache；逾時 30 秒；逾時／斷線／429／5xx 自動重試 2 次，其他 4xx 直接丟出。
  `_graphPut` 逾時 90 秒；`_withOptimisticWrite` 除了 412，逾時／斷線／429／5xx 也重讀（force）後重試。
- **防版本回退時不可換 eTag**：`_readFile` 忽略「比手上舊」的內容時，eTag 也保留舊的。原本照樣換成新 eTag →
  下一次寫入的 If-Match 會對上，把這份過時的快取整檔寫回，蓋掉磁碟上的內容（例：SharePoint「版本歷史」還原、
  或不遞增 version 的另一個工具的寫入）。保留舊 eTag → 下一次寫入得到 412 → 以磁碟為準重讀再合併。
- **5G-RRU 已同步這一套**（版本遞增、防版本回退＋不換 eTag、412 重讀 force、取鎖寫入成功才認定持鎖）；
  它的本機檔模式（`fileDb.js`）也改成寫入前比對 `version`、每次寫入遞增 → 本工具本機檔模式的版本比對
  （`ConflictError`）現在看得出 5G-RRU 寫過檔（原本 5G-RRU 不遞增 version，比對不出來、會把它的修改蓋掉）。
- metadata 多取 `size`：**本 session 第一次讀檔就讀到空內容、但檔案大小不是 0（或拿不到大小）→ 唯讀保護**，
  不可 bootstrap 空骨架（否則下一次寫入就把整份共用 DB 抹掉）；真的是 0 bytes 才建立空骨架。

### 規則

1. **存 project 一律用 `updateDoc('projects', id, fields)`，不要用 `setDoc`。**
   `setDoc(col, id, data)` 是「整顆 document 替換」，會把其他工具寫進去但你不認識的欄位全部抹掉。
   `updateDoc` 在 `fileDb` / `graphDb` 都是 shallow merge，是安全做法。
2. **`global_params` 是 nested object，shallow merge 救不了它。** 寫之前要先 `getDoc` 把舊的 `global_params` 撈出來，把自己的 keys 蓋上去再寫回，否則對方工具獨有的 key（例如 `Draft_Angle`、`fin_tech_selector_v2`）會被吃掉。
3. **新加欄位前先想：這個欄位該掛在 `projects[id]` 底下，還是另開一個頂層 collection？**
   頂層 collection（像 `feedback_items`）天然就跟其他工具的寫入隔離；放進 `projects[id]` 就要遵守上面兩條。
4. **跨工具共用 schema 變更時，兩個 repo 的 CLAUDE.md 都要同步更新本段表格。**
5. **壞檔唯讀保護（兩個 repo 的 DB backend 都必須具備）**：`_readFile` 解析失敗時
   **絕不可** fallback 成空骨架（否則下一次寫入會把整份共用 DB 抹掉），必須保留舊快取、
   設 `dbCorrupted = true` 進入唯讀；`_writeFile` 開頭一律過 `_assertWritable`：
   (a) `dbCorrupted` → 拒寫；(b) `projects` 由「上次讀檔筆數」(`lastReadProjects`，反映磁碟現況、
   非 session 高水位) 非零突然歸零、且非刻意刪除（`deleteDoc('projects', …)` 例外放行並下修基準）→ 拒寫。
   **空檔判斷**：只有「從未持有過實際資料（`sawRealData=false`）的全新空檔」才允許 bootstrap 空骨架；
   若先前已有資料卻讀到 0-byte（截斷）→ 比照壞檔進唯讀。
   參考實作：本 repo 的 `fileDb.js` / `graphDb.js`（`_assertWritable`、`lastReadProjects`、`sawRealData`），
   對應 5G-RRU PR #64/#66。
6. **檔案級樂觀並發（SharePoint backend）**：整檔 PUT 必帶 `If-Match: <eTag>`；`_readFile` 取
   DriveItem metadata 的 `eTag` 為基準（content GET 經 302 轉址後的 ETag 不可靠），`_writeFile`
   成功後由 PUT 回應更新 `eTag`。寫入走 `_withOptimisticWrite(mutateFn)`：412 時重讀最新內容＋新
   eTag，於最新狀態上重跑 mutateFn 後重試（上限 4 次）。如此 (a) 取鎖 read-check-write 成為原子
   CAS（兩人不會同時取得鎖）、(b) 他人對其他 doc/collection 的寫入不會被我們的整檔 PUT 回滾、
   (c) releaseLock 衝突時只刪自己的鎖。**兩個 repo 要同步實作**（共用同一份檔案，並發保護取決於最弱的寫入者）。
   參考實作：本 repo 的 `graphDb.js`（`_withOptimisticWrite`、`currentEtag`），對應 5G-RRU PR #66。
7. **系統管理員強制請離（共用 `lock` 物件新增欄位）**：`cache.lock` 除 `lockedBy/lockedByEmail/
   lockedAt/expiresAt` 外，新增 `evictRequested`(bool)、`evictBy`(name)、`evictAt`(iso)。系統管理員
   （密碼 `0420`，頂部「🛡 管理」）以 `requestEvict(byName)` 在**目前持鎖者**的鎖上標記 `evictRequested`
   （不搶鎖，走樂觀寫入）；持鎖者的 60 秒輪詢 `_maintainLock` 偵測到「旗標在自己鎖上」→ `_handleEviction`：
   **先自動 `saveAllTabs`（此時仍持鎖、驗鎖通過）再 `releaseLock` + 退回上鎖**。離線/無回應時管理員可
   `forceReleaseLock()` 硬清鎖（對方未存變更會遺失，最後手段）。
   **續約自己的鎖要保留旗標**（`acquireLock`：本 session 已持鎖＝`renewing`、鎖是自己的且有旗標 → 新的鎖物件照帶
   `evictRequested/evictBy/evictAt`；重新解鎖不是續約 → 不沿用上次留下的旗標）。原本續約一律寫全新的鎖物件 →
   輪詢讀過之後、續約寫入之前才下的請離（或 412 重讀後）會被洗掉（`tests/lock-lifecycle.test.js` [L7]）。
   **5G-RRU 已同步實作**（其 `graphDb.js` 的 `requestEvict/forceReleaseLock`＋同一段續約保留、`index.html` 的
   `_handleEviction`）→ 管理面板也請得動 5G-RRU 端的持鎖者；5G-RRU 的 header 也有同一套「🛡 管理」面板（同密碼、同版面），
   兩邊操作的是同一把鎖與同一份 `login_history`。差別：5G-RRU 的自動儲存不跳任何對話框，
   遇到要使用者決定的情況（還沒存過的新專案、兩邊改到同一格…）不寫入、照樣放掉鎖，畫面上的修改留著等使用者
   重新解鎖再存（見其 CLAUDE.md「系統管理員請離」）。
   參考實作：本 repo `graphDb.js`（`requestEvict`/`forceReleaseLock`）＋ `index.html`（`_handleEviction`、
   `admin*` 面板）。

8. **同一個人同時開兩個工具：鎖不可互踢（`lock.holds`）**：鎖以帳號（email）為準，兩個工具可以由同一個人同時解鎖。
   `acquireLock` 記自己那一份 `holds[LOCK_TOOL]`、保留另一個工具還沒過期的那一份，`expiresAt` 取晚的（不互相縮短：5G-RRU 10 分鐘、AI-Thermal 60 分鐘）；
   `releaseLock` 只拿掉自己那一份，另一份還有效就留著鎖（連同請離旗標），都沒有了才刪掉整把。`_maintainLock` 續約看**自己那一份**的到期時間。
   原本放鎖就整把刪掉 → AI-Thermal 每次存檔（存完會放鎖）都把同一個人在 5G-RRU 的編輯狀態踢掉、存檔被擋，反過來 5G-RRU 閒置放鎖也一樣。
   沒有 `holds` 的鎖＝舊版前端寫的，照原本的行為。`graphDb.js` 兩個 repo 同一段，只有 `LOCK_TOOL` 不同；`tests/lock-holds.test.js` 兩邊逐字相同。

### 反例（造成 Bug 的寫法）

```js
// ❌ 會抹掉 thermal_specs / validation_data / tcPlacement / param_* / hidden_components 等
const d = { meta, project_name, global_params, rf_data, digital_data, pwr_data };
await dbAdapter.setDoc('projects', docId, d);
```

### 正確寫法

```js
// ✅ 保留 sibling tool 寫入的欄位
const existing = await dbAdapter.getDoc('projects', docId) || {};
const mergedGlobals = { ...(existing.global_params || {}), ...myGlobals };
await dbAdapter.updateDoc('projects', docId, {
  meta, project_name,
  global_params: mergedGlobals,
  rf_data, digital_data, pwr_data,
});
```

參考歷史 fix：5G-RRU PR #53（`claude/fix-database-overwrite-bug-W1bT1`）。

## 備份必須「自包含」＋離線模式不可回寫 SharePoint ⚠️

元件位置標註（Tab1 TC Placement）的圖檔**不在 `thermal_db.json` 裡**：SharePoint 模式下由
`uploadTcpImage` 存到同層的 `tcp_images/` 資料夾，JSON 內只留 `page.imageData = 'sp:<路徑>'` 參照。

1. **`exportBackup` 必須內嵌圖片**：`graphDb.exportBackup(onProgress)` 會深拷貝 `dbCache`、
   走訪整棵 JSON 找出所有 `sp:` 字串（schema-agnostic，含陣列），逐張 `getTcpImageSrc` → fetch →
   轉 data URL 回填，輸出**單一自包含 JSON**。個別圖片失敗時保留該筆 `sp:` 並回報
   `{ total, embedded }`，不中斷整體備份。**不要退回只 dump `dbCache`**，否則備份只有斷鏈參照。
   `fileDb.exportBackup` 簽章對齊（本機模式圖片本就是 data URL，回傳 `{total:0,embedded:0}`）。
2. **離線載入要切 `dbAdapter.setOfflineMode(true)`**（不要直接 monkey-patch `_backend`）。
   離線時 `isSharePointMode()` 必須回報 **false**，否則存檔時 `tcpNormalizeSPImages` 會把標註圖片
   上傳到 SharePoint、並把 `sp:` 參照寫進本地離線檔，離線檔就再也看不到圖。離線時圖片一律維持 data URL。

## 公司資料不進 repo ⚠️

repo 是公開的，而且 GitHub Pages 部署整個 repo（`path: .`）→ 放進 repo 的檔案任何人都下載得到。
**資料庫（`thermal_db*.json`，含備份與除錯用的複本）、規格書、機構圖不可以 commit**（`.gitignore` 已擋；
2026-12-02 使用者決定：repo 維持公開，把公司資料移出 repo —— 原本的 `thermal_db_backup_2026-09-21.json`、`DB_bug/` 已刪除）。
要用真實資料驗證時，請使用者提供備份檔、放在 repo 外面；測試一律用合成資料。移出 repo 不等於從 git 歷史消失。

## 軟體版本戳記是「自動」的，不要手改 ⚠️

本工具有一套「使用者載入到舊版會被醒目橫幅提醒更新」的機制，版本號**完全由 CI 自動產生**，
任何 session（包含未來的你）改 code 時**都不需要、也不應該手動更新版本號**。

### 運作方式

- 原始碼裡只放佔位符 `__APP_VERSION__`（出現在 `index.html` 的 `window.APP_VERSION`、
  8 支本地 JS（含兩個 repo 共用的 `compMerge.js`、Thermal Via 計算核心 `viaCalc.js`）的 `?v=__APP_VERSION__` 快取戳記、以及 `version.json`）。
- `.github/workflows/deploy-pages.yml` 在每次 push 到 `main` 時，用
  `TZ='Asia/Taipei' date +%Y.%m.%d.%H%M`＋短 SHA 算出版本號，`sed` 戳進上述佔位符，
  再部署到 GitHub Pages。**因此每次 push 都會自動戳新版本，不靠人記憶。**
- 前端（`index.html` 的 `setupUpdateChecker`）載入後延遲首檢、每 5 分鐘、切回分頁時，
  以 `cache:'no-store'` 抓 `version.json` 與烙印的 `APP_VERSION` 比對；不同才跳橫幅，
  相同則完全靜默。
- 版本徽章 `#version-badge` 在**分頁列右側、編輯鎖左邊**（`.tabnav-side` 一組，小字）：只顯示日期時間
  （`v2026.10.13.1557`，去掉 `-<短 SHA>`），完整版本號放 tooltip；與線上相同時加「✓ 最新」（tooltip 也補「已是最新版本」）。
  ⚠ 曾放在最上方標題列，但登入後標題列右側（SharePoint｜姓名、備份、登出、email、管理）約 680px，17 吋筆電整排換行 →
  移到分頁列。1536 以下放不進編輯鎖左邊 → 疊到編輯鎖上方（靠右），分頁列高度不變。標題列 1440px 以下收掉中文副標。

### 規則

1. **不要把 `__APP_VERSION__` 換成真實版本字串**，那是 CI 的工作。新增需要快取戳記的
   本地 JS 時，在 script 標籤後面加 `?v=__APP_VERSION__` 即可。
2. **停用偵測的守衛刻意寫成 `'__APP_' + 'VERSION__'`**（拆字串），這樣 CI 的
   `sed s/__APP_VERSION__/.../g` 不會把它換掉、導致 production 誤判為「未戳版本」而停用偵測。
   改這段時務必保持拆字串寫法。
3. **GitHub Pages 的 Source 必須設為「GitHub Actions」**（Settings → Pages），
   否則 workflow 戳的版本不會上線。
4. 參考 PR #140（`claude/version-conflict-single-user-IQ20W`）。

## 頁面外殼（V4）：頂端固定工具列＋底線式分頁列＋「儀表」視覺層 ⚠️ 改版面前先看這裡

2026-11 整體改版（使用者要求：介面／操作／視覺全面優化，不必被原本格局綁住）。**以下取代**本文件其他地方對
「各頁專案卡片」「右側浮動工具列（`#gm-rail`／`#tc-rail-wrapper`）」「編輯鎖在分頁列右邊」的描述 —— 那些段落保留作為歷史脈絡，
與本節衝突時以本節為準。

### 結構

```
<header class="appbar" id="appbar">   ← position:sticky; top:0; 高 58px（--ab-h）
  品牌 ｜ 專案 [#sg-project-select] [重新載入 #sg-load-btn] ｜ [＋新增][✎改名][🗑刪除]   …   [存檔訊息] [儲存 #sg-comp-save-btn] [#lock-pill] [Teams #tc-fab] [登入][帳號選單 ▾]
<div class="tabnav-row">               ← 底線式分頁，右邊是版本徽章（不固定，會捲走）
<div id="tab-…">                       ← 各頁只剩「頁名＋匯出鈕」一列（.page-bar／.card.proj-card 被 CSS 攤平）
```

- **專案選單、重新載入、儲存、編輯鎖只有頂端這一組**，任何分頁、捲到哪裡都按得到。四頁同步開同一個專案的機制不變
  （`PROJ_SELECTS`）：`#sg-project-select` 是使用者操作的那一個（整顆元素搬進頂端工具列，id 與 `onchange` 不變）；
  `#project-select`／`#vd-project-select`／`#via-project-select` 與各頁的載入／儲存鈕**仍在 DOM 裡當鏡像**（CSS 隱藏
  `.sg-proj-toolbar .sg-proj-field, .sg-proj-actions`），JS 照舊同步它們 —— 不要刪，很多函式用 id 取值。
- **右側浮動工具列整個移除**（它會蓋住表格右緣的刪除鈕／備註欄；功能全部重複）：備份、載入離線資料庫、系統管理、登出收進
  帳號選單（`#ab-acct-pop`，`abMenuToggle`／`abMenuClose`）；切換分頁的捷徑、關於視窗、工具列密碼框（`#rail-lock-popover`）拿掉。
  `railIsFeedbackActive`／`railCurrentLocked`／`railSyncLockIcon`（＝`lockPillSync`）／`railSave` 名稱沿用，呼叫端不必改。
  原本為了讓出工具列而加的右側 padding 一律歸零。
- **儲存鈕是整個工具唯一的實心主要按鈕**（文字「儲存」，原「儲存元件變更」；訊息裡一律寫「儲存」）。有未儲存的修改 → 右上角琥珀色圓點
  （`.ab-dirty`，`abDirtySync`：input／change／click／keyup 後合併 250ms 比對 `hasUnsavedEdits()`；只是提示，不改存檔流程）。
- 新增專案表單（`#sg-new-project-form.active`）是頂端工具列下方的浮動面板（fixed），不再把整頁往下推。
- 狀態訊息（`.comp-status`：「成功載入 N 個專案」等）是畫面下方置中的浮動提示（fixed），不佔版面；只顯示作用中分頁的那一則。
- **窄螢幕的讓位順序**（1366 已登入＋長姓名＋存檔訊息也要一行）：存檔訊息先縮 → 帳號名稱截斷 → 品牌副標收掉 → 「專案」標籤收掉；
  專案下拉至少 160px。新增頂端工具列的按鈕前先跑 `tests/sg-head-layout.test.js`（[E] 最後一段）與 `tests/lock-pill.test.js` [G]。

### 視覺層（`index.html` 的 `/* ▣V4-BEGIN */ … /* ▣V4-END */`，最後一層）

**風格＝方案 C「Thermal Spectrum」**（使用者看過三個方案的預覽後選定：A 台達藍圖斜切風／B 深色機房風／C；
第一版的中性灰藍被評為「跟一般 AI 基本款很像」）。區塊前半是 V4 基礎規則，後半「使用者選定的風格：方案 C」蓋過它，色票在後半的 `:root`。

- **識別**：頁面最上方一條 4px 的**熱影像色帶**（`--heat`：深藍→台達藍→青→綠→黃→橘→紅，`body::before`，固定）；品牌方塊與 Total 功耗讀值用同一條漸層。
  主色台達藍 `#0079c8`（近似值，不是官方色號；使用者提供標準色號時換 `--gm-primary*`）。不放台達商標圖形。
- **造型**：膠囊形按鈕與下拉（999px）、卡片圓角 12px＋柔和陰影、**作用中的分頁是實心藍色膠囊**（使用者要求：分頁標題像以前一樣整顆上色）、
  儲存鈕是深色實心膠囊。頂端工具列 58px（`--ab-h`）。
- **分類色**：RF 藍 `#0f6fc6`／Digital 紫 `#5b3fc4`／PWR 橘 `#c05a12`（白字對比 ≥ 4.5:1；**不用紅色**，紅色只給錯誤／刪除）。
  分類標題列**整條塗滿分類色＋白字**（使用者要求），右端有「散熱鰭片」直紋。PDF 匯出的 `CAT_COLORS` 用同一組值（三方同步）。
- **分類圖示是同一套線條 SVG**（`CAT_ICONS`）：RF＝天線訊號、Digital＝**晶片**（使用者指出原本的 💲 是錢的符號）、PWR＝閃電。不要換回 emoji。
- **Teams 鈕**（`#tc-fab`，頂端工具列）：Teams 紫色方塊＋白色 T 與人像（使用者要求：要一眼認得出是 Teams）。
- **數字用等寬字** JetBrains Mono（Google Fonts，載不到退回 Cascadia Mono／Consolas）；下拉與文字欄照 UI 字型（等寬字較寬，下拉用了會被截斷）。
- **表頭與資料同一個對齊方式**（使用者回報沒對齊）：EE 頁文字欄（Component、Type）靠左、數字欄置中，表頭跟著。
- **24 吋用滿畫面**（使用者常用 17 吋與 24 吋）：`.container` 沒有寬度上限。
- **TH/ME 頁一格兩個值的三欄**（元件大小｜E-PAD、TIM 類型｜型號、凸台模式｜大小）：
  - 表頭拆成**兩個子欄名**（`th .th2 > .th2-a ＋ .th2-b`），寬度與下面兩個輸入格用同一組比例（各欄的 `--a`／`--b`）→ 每個欄名正好在自己的值上方
    （使用者回報：24 吋並排後欄名只有一個、Putty 與 T-Putty 910 離很遠，看不出哪個是哪個）。
  - **表格寬 ≥ 1470px 就並排**（17 吋筆電 125%＝1536，扣掉 Windows 捲軸仍成立；列高 72 → 約 36px，StarKcore 整個專案一屏看完），
    ≥ 1660px（24 吋）用較寬的比例。判斷用**容器查詢**（`.comp-table-wrap` → `@container cl`），不用視窗寬：捲軸佔 17px，用視窗寬判斷會剛好差那一點而擠出橫向捲軸。
    並排時格子裡的「E-PAD」小標籤收掉（表頭已經寫了）；這一列沒有第二個值（不需要 E-PAD、沒有型號可選）→ 那個位置畫「—」，第一個值留在自己的子欄。
  - 較窄（1440、1366）照舊上下疊，表頭也上下疊成兩行（元件大小／E-PAD、TIM 類型／型號、凸台模式／大小）。
  - 17 吋的寬度是算過的（三欄 164／192／218px、規格書與備註欄各縮 6px、這三欄的字 12px）：**改這三欄的內容、選項長度或欄寬要跑
    `tests/complist-layout.test.js`**（[A] 1920／1600／1536／1519／1440／1366 量有沒有橫向捲軸與截斷；[A2] 量子欄名與值的中心差 ≤ 8px）。
- **提示框不畫左側色條**（使用者：太像 AI 的樣板）：`.sg-lim-sus-banner`、`.sg-rth-fallback`、`.lock-modal-info` 一律四邊同粗細的框線＋淡底色。
- **表格密度**：EE 頁列高約 35px（原 55px）—— 限溫＋限溫對象並排、TH Via 的下拉＋數字並排（選了「自行輸入」後下拉縮成一顆小箭頭）、
  Temp Sensor 的 Local／Remote 並排；`.sg-comp-list-table` 是 `table-layout:fixed`，欄寬寫死（`th:nth-child(n)`）
  → 三個分類的欄位上下對齊，多出來的寬度全部給元件名稱（1520px 以下另有一組較窄的欄寬，名稱欄才不會被擠到看不見）。**加欄位／改欄寬要一起改那組 nth-child**。
- **唯讀（未解鎖）時輸入框顯示成純文字**（透明底、無框線、無下拉箭頭），解鎖後才出現底色（UX 慣例 2）。
- 匯出／次要工具鈕統一成外框膠囊鈕（原本每顆一個顏色、半高）。
- **舊樣式清理**（分兩種，風險不同）：
  1. **已經沒有對應元素的規則**（右側浮動工具列 `#tc-rail-wrapper`／`.gm-rail-*`／`.gm-moved`、各頁的 `.protect-bar`、`#rail-lock-popover`）——
     2026-11 已清掉：55 個選擇器、39 條整條刪除、9 條從選擇器清單裡拿掉那一段，CSS 少約 150 行。驗證方式：這些名稱在 HTML／JS 完全沒有出現；
     用瀏覽器解析清理前後的樣式表逐條比對（1901 條規則完全相同）；每個分頁 × 鎖定／解鎖都確認這些選擇器選不到任何元素。
  2. **被後面的層蓋過的規則**（Gamma 層、Claude 暖色層 → V4／方案 C）：還留在檔案裡。例：`.tab-btn.active` 寫了 5 次，只有最後一次生效。
     這種不能只看選擇器就刪（前面的層可能還有某個屬性沒被後面蓋到），要逐條比對「每個元素最後算出來的樣式」並逐頁截圖比對；
     很多舊規則帶 `!important`，V4 因此也得帶。**不要再往上疊一層**；要換風格就改 V4 區塊。
- 5G-RRU 用同一套風格（同色票、同分類色、同熱影像色帶）。

## 四個功能頁同步開同一個專案（`projSelectChange` / `projOpenAll` / `projLoadAll`）⚠️

EE/RF/PWR（Tab1）、TH/ME（Tab2）、模擬與實測驗證（Tab3）、Thermal Via 四頁**永遠開同一個專案**：任何一頁的專案下拉
（`PROJ_SELECTS`）或「載入專案」鈕都走同一個入口，四頁一起切換／重新載入。

- 下拉 `onchange="projSelectChange(this)"`；「載入專案」鈕 `projLoadClick()`（只 `dbAdapter.refresh()` 一次，再用
  `*LoadProjects({ noRefresh: true, want })` 更新四頁的列表並重開 `want`）。程式內部要重載（解鎖取鎖後、放棄變更、登入、
  換資料庫、新增／刪除專案）一律 `projLoadAll(want?)`，**不要再三頁各自呼叫 `loadProjects`／`sgLoadProjects`／`vdLoadProjects`**。
- 載入順序固定 Tab1 → TH/ME → Tab3（`projOpenAll`）：後兩頁會讀 Tab1 記憶體裡的值（還沒存的改名、專案環溫）。
- **切換或重新載入前，任何一頁有未存變更 → 先問一次**（`projGuardUnsaved`，沿用未存變更對話框、文字說明四頁會一起換）：
  取消 → 四個下拉還原；放棄 → 照樣切換；儲存 → `saveAllTabs`，沒存成（未解鎖／衝突取消／失敗）就不切換。
  新增專案：有未存變更直接擋下（SharePoint 模式建立後會先放鎖，不能「先存再建」）。刪除目前的專案 → 四頁一起清空。
- 選「-- 請選擇專案 --」→ 四頁一起清空；TH/ME 頁 `onProjectChange('')` 會一併清掉 `currentProjectId` 等狀態
  （原本只清畫面，存檔仍會寫那個專案）。清空的頁要 `snap*Clean()`，否則殘留上一個專案的快照會被誤判成有未存變更。
- 各頁原本的載入函式（`sgOnProjectChange`／`onProjectChange`／`vdOnProjectChange`）仍是單頁載入、保留給程式與測試；
  文件其他地方「兩頁同專案才推導／比對」的守衛**不要拿掉** —— 平常一定同專案，但某一頁載入失敗時仍可能不同。
- 契約測試：`tests/project-sync.test.js`（四頁一起切換、載入鈕只重讀一次、未存變更的取消／放棄／儲存／存不成、清空、
  刪除／新增專案、頂端固定工具列在每一頁捲到最底都按得到、儲存鈕的未儲存圓點）。

## 編輯鎖：分頁列右邊一顆膠囊（`#lock-pill`），取代各頁的「密碼保護」橫幅 ⚠️

原本 EE/RF/PWR、TH/ME、模擬與實測驗證、Thermal Via、使用者建議與改善五頁頂端各有一條約 100px 高的
密碼保護橫幅（`.protect-bar`），已全部拿掉，收成分頁列右邊（原本版本徽章的位置）一顆膠囊，內容整體上移約 100px。

- **範圍跟著目前分頁**（`railIsFeedbackActive`）：「使用者建議與改善」→ 開發者密碼（`fbToggleProtection`，0420）、
  其他分頁 → 資料庫密碼（`toggleProtection`，0000）。與右側工具列的 🔒 是**同一個狀態**：`railSyncLockIcon()` 開頭呼叫
  `lockPillSync()`，`switchTab` 也會經它更新；兩個密碼框不同時開。
- 狀態：鎖定（琥珀）「🔒 唯讀 ⓘ [解鎖編輯]」→ 按下才展開「密碼框＋[解鎖]＋✕」與提示文字（Enter 送出；Esc／✕／點外面收起；
  空白不送）；已解鎖（綠）「🔓 編輯中（可儲存） [鎖定]」；回饋頁是「回饋管理唯讀」／「開發者模式」；SharePoint 取鎖中
  「取得鎖定中…」＋按鈕停用、點外面不收起。展開中換分頁＝換範圍 → 自動收起（不會把資料庫密碼送到開發者鎖）。
- 「若僅載入資料閱讀，請勿解鎖資料庫…」提示：鎖定時在 ⓘ 的 tooltip，展開密碼框時直接顯示在膠囊下方。
- 右側浮動工具列**收起時**只剩展開鈕＋**解鎖、儲存**兩顆常駐（`.gm-rail-pinned`，不在 `.gm-rail-body` 裡、不跟著收）；
  收起時整條可拖曳，移動 4px 以上才算拖曳，點按鈕照常。
- `toggleProtection(pwd)`／`fbToggleProtection(pwd)` 的密碼一律**由參數傳入**（膠囊、工具列都一樣），不再讀各頁的隱藏欄位；
  不帶參數＝讀膠囊的密碼框。上鎖（已解鎖時再按）不需密碼，有未儲存變更時照舊先問 儲存／放棄／取消。
- 唯讀時點編輯區（`RO_CONTAINER_BAR` 的四個容器）→ toast 指路到「解鎖編輯」＋膠囊閃動（`ro-flash`，琥珀）；膠囊在螢幕外才捲過去。
- 版面：分頁列右側是「版本徽章＋編輯鎖」一組（`.tabnav-side`），讓出右側浮動工具列（與 TH/ME 頁同一條
  `clamp((1648px − 100vw)/2)` 規則）。**分頁列不可換行**（內容整片往下跳），空間要以最擠的實際情況算：
  版本號＋「✓ 最新」、Windows 捲軸（約 17px）、Thermal Via 分頁掛著兩位數徽章（約 30px）。因此：
  - 展開密碼框時（任何寬度）收掉狀態字與徽章的「最新」字樣；
  - 1600px 以下分頁按鈕左右留白 20→16px、密碼框縮窄、「編輯中（可儲存）」收成「編輯中」；
  - 1535px 以下徽章疊到編輯鎖上方。
  加分頁、改分頁名稱、加長膠囊文字前先跑 `tests/lock-pill.test.js` 的 [G]（它就是用上面那個最擠的情況量）。
- `.protect-bar` 的 CSS 已清掉（見「視覺層」一節的「舊樣式清理」）。
- 契約測試：`tests/lock-pill.test.js`（1920／1600／1536／1440／1366 × 鎖定／展開／已解鎖／回饋頁展開：分頁列不換行、
  不被工具列蓋住、標題列一行、切換狀態時分頁列高度不變；≥1536 徽章在編輯鎖左邊）。

## 使用者體驗（UX）慣例 ⚠️ — 動任何 UI 前必讀

開發或修改任何 UI 前，先讀 `docs/UX-KNOWLEDGE-BASE.md`。那是從五個 repo 約 300 個
commit 的修 bug 歷史提煉出的慣例；**使用者不會每次重新描述這些需求，預設你已遵守。**

最核心的十二條（完整版與踩坑出處見文件）：

1. **輸入中絕不整區重繪**（游標會跳開）；重繪後還原捲動位置；表格支援 Excel 貼上。
2. **自動帶入欄位一律「鎖定＋✂ 解鎖逃生口」**；純參照值顯示白底黑字純文字，
   不用反灰 disabled input。
3. **能自動判定就不讓使用者手選**（如 Verdict 由 Margin 推導）；自動帶入要有
   fallback，不能只認 happy path。
4. **單一事實來源**：改名連動更新所有參照；鏡像欄位做成唯讀；重複輸入用
   「一鍵帶入」消滅；建議值 click-to-apply 不直接改使用者輸入。
5. **螢幕／預覽／PDF 三方永遠同步**：改編輯器就同一 commit 同步 PDF builder；
   色值字級抽共用常數；PDF 分頁門檻用實測座標校準（CJK 字型量測會低估）。
6. **小螢幕（17 吋筆電）策略是加寬整頁**回收留白，不是硬塞 A4；header 元素
   流動排列防重疊；浮動框 clamp 在 viewport 內。
7. **紅色保留給 Fail/錯誤**；分類色彼此區隔；圖表疊加元素要與「所有可能的
   底色」都有對比；深淺主題都要檢查。
8. **標註/畫布座標一律存相對座標（0~1）**防重開飄移；跨螢幕等比縮放；
   編輯模式與標註模式互斥；存檔時對帳清理孤兒附件。
9. **鎖定/唯讀狀態要全面**：所有寫入入口反灰＋給唯讀檢視；切換前攔截未儲存
   變更（儲存/放棄/取消）；顯示誰持有鎖。
10. **按任一儲存鍵＝存全部分頁**；破壞性操作要確認關卡＋連帶清理關聯資料，
    且刪除入口要可見。
11. **外部 fetch 一律 timeout＋retry**；UI 每個數字標註來源與取樣範圍；
    文案（含中英雙語、methodology、PDF）必須與程式實際行為一致；溫差用 °C。
12. **每個 UI 改動 headless 驗證後才交付**；改共用元件檢查所有呼叫端。
