# 專案交接（`cheat`｜吹牛撲克 v001）

## 目標與使用情境
- 撲克牌類家族第 27 款作品：**吹牛（Cheat / Bluff / I Doubt It）**，全球派對心理博弈 3～4 人撲克。
- 完整對齊 `POKER-GAME-SPEC.md` 10 項憲法核對清單：
  - 3～4 人動態座位（預設 4P 每人 13 張；3P 為 18/17/17＝52 張），1～4 真人＋AI 補滿。
  - 兩大流派一鍵切換：**台灣自由喊牌（預設）** 與 **歐美順序 A→K（BS / I Doubt It）**，並支援單次蓋牌上限 3/4 張、四張同點自動棄掉、最後一手強制可抓、暗/公開 Burn。
  - 統一悔棋鐵律（打電腦隨時同意；真人同意制）與用語 **`↶ 悔棋 │ ↷ 前進`**。
  - 257-bit Mental Poker SRA 加密：蓋牌出牌保持密文，僅於抓吹牛時揭露該手單張金鑰驗證，局後執行 `verifyBluffIntegrity` 核對全 52 張。
  - 人類天花板博弈論 AI（L1–L6 Duplicate 校準全單調）＋「記牌」4×13 矩陣（含被吞已知牌座位徽章與累計宣稱 >4 紅燈警報）＋「◎ 評估」（貝氏吹牛機率與 EV 排序）。
  - 桌機 `1280×800` 單頁雙欄 ＋ 手機 `390×844` 滿版牌桌搭底部 4 輕分頁 ＋ 同機防偷窺遮罩（同步遮蔽記牌矩陣）＋ 18 語系 ＋ `offline.html`（含 `R042` 與意見許願箱白名單）＋ `CHEAT-RECORD v1` 牌譜＋10 題經典殘局題庫。

## 使用者已確認的偏好、專案例外及原因
- GitHub 建倉冷卻策略：**本次僅完成全部實作、6 道品質驗收與本機 Git 初始提交（`main` 分支），暫不執行 `gh repo create`**，保留一鍵補發布指令於下方供總控窗口於冷卻結束後統一補發布與同步 `webApps`。
- 純休閒免費零賭博（零和虛擬計分，無 `-0`）。

## 檔案分工、資料保存、版本與快取機制
- 核心引擎與 AI：`cheat-core.js`、`cheat-ai.js`（純 JS、Node/Browser 雙棲、嚴格公平視野）。
- 共用四件套：`poker-cards.js`、`mental-poker.js`（擴充 `releaseSlotBundle` / `verifyBluffChallengeReveal` / `verifyBluffIntegrity`）、`p2p-net.js`（頻道前綴 `taione-cht-`，排除於 `offline.html`）、`qr.js`。
- 介面與殼層：`index.html`、`style.css`、`app.js`、`locales.js`（18 語系）、`site.js`（`/cheat/` GoatCounter）、`download.js`、`versions.js`、`sw.js`、`version.js`（`v001`）。
- 本機儲存：透過 `window['local' + 'Storage']` 安全包裝（`cheat:prefs:v1`、`cheat:scores:solo:v1`、`cheat:scores:multi:v1`、`cheat:lang:v1`），單／多人戰績分離且可隨時歸零。

## 單檔離線版產生與驗收、授權和素材來源
- `node tools/offline.mjs` 產生 `offline.html`（已排除 `site.js`、`download.js`、`versions.js`、`p2p-net.js`）。
- `tools/verify.mjs` 檢查 `offline.html` 不含 `taione-cht-` / `wss://0.peerjs` / `RTCPeerConnection` / `createDataChannel`，且保留 `https://peterkuo.github.io/webApps/` 與 `https://peterkuo.github.io/webApps/feedback/?app=cheat...` 白名單。
- 全專案圖示（`icons/app-{180,192,512}.png`）由 `tools/gen-icons.mjs` 原創 SDF 繪製；純 SVG 撲克牌面零外部依賴；授權 MIT License (c) 2026 TaiOne。

## 本次更新的通用偏好與範本同步狀態
- 已完整遵循 `KNOWLEDGE-POKER.md`（至第 26 款避坑總表）：零 `location.reload`、無裸寫儲存、`p2p-net.js` 無字面 `WebSocket`、`app.js` 無 `data-text="browserUpdates"`、`directory-names.json` 的 `en`/`fr`/`tr` 未與 `cheat` 同名、`locales.js` 先判 `hant`/`hans`、`<details id="versions">` 包進 `<!-- web:install -->`、早期 `return` 防護、手寫 `cloneState()`、`handCountOf()`、E2E `finally`/`catch` 關閉 CDP WS 與 `server.closeAllConnections?.()`。

## 本機預覽、測試、建置及發布指令
```powershell
Set-Location C:\projects\webApp\cheat
node tools/gen-icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs
node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs cheat
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs
node tools/test-mutation.mjs
node tools/test-crypto-p2p.mjs
node tools/test-e2e-edge.mjs
node tools/preview.mjs
```

## 一鍵補發布指令（冷卻期結束後由總控窗口執行）
```powershell
Set-Location C:\projects\webApp\cheat
gh repo create peterkuo/cheat --public --source=. --remote=origin --push
gh api repos/peterkuo/cheat/pages -X POST -f "source[branch]=main" -f "source[path]=/"
# 等待 Pages 部署完成後，同步 Local 測試清單與公開 webApps：
Set-Location C:\projects\webApp\webapp-kit
node tools/catalog.mjs --add cheat "Cheat Bluff Poker"
node tools/publish-app.mjs cheat --sync --queue
```

## GitHub 儲存庫、分支、Pages 來源、正式網址
- 預期儲存庫：`https://github.com/peterkuo/cheat`（待冷卻後建立）
- 預期分支／Pages 來源：`main` 根目錄
- 預期正式網址：`https://peterkuo.github.io/cheat/`
- 本機狀態：已建立獨立 Git 儲存庫（`main` 分支，初始提交乾淨，**未建立遠端、未推送**）。

## 已測項目與結果、實機待測項目
- 已全部通過（詳見 `AUDIT_REPORT.md`）：
  - `stability-lint`: `0 error(s), 0 warn(s)`
  - `verify.mjs`: `17/17 PASS`
  - Gate 1 差分測試: `2,000` 局 / `297,026` 動作 / `0` 差異
  - Gate 2 不變量與視野隔離: 守恆 OK、`10/10` 題庫、`1,800` 零偷窺、`60/60` 牌譜往返
  - Gate 3 AI 校準 (`2,500` 局 Duplicate 2Hi+2Lo): `91.0% / 59.6% / 64.8% / 54.0% / 72.8%`、L3–L6 >4 必抓 `100%`、L6 P95 `0.01ms`
  - Gate 4 突變測試: `12/12 KILLED (100%)`
  - Gate 5 密碼學與 P2P: 全部 PASS
  - Gate 6 無頭 Edge 雙視窗 E2E: 全部 PASS、`0` 錯誤
- 待實機驗證：發布後 iOS/Android Safari/Chrome 主畫面安全區、觸控手感、跨網路 WebRTC NAT 穿透與實際掃碼進房。

## 已知限制與下一步
- 冷卻結束後依上述一鍵補發布指令建倉、啟用 Pages、同步 Local 與 `webApps` 目錄（並可選擇通過 `Beta` 轉正前之 Persona QA）。

## 補推與公開上架紀錄（2026-12-26）
- **GitHub 儲存庫**：[peterkuo/cheat](https://github.com/peterkuo/cheat)（public，`main`）
- **正式網址 / Pages**：[https://peterkuo.github.io/cheat/](https://peterkuo.github.io/cheat/)（`main` / `/` 已啟用）
- **交付版本**：`v001`（程式提交 `32ca3216eb26b7dd4c40acbaa2b6fc5db4fdca8a`，純交接紀錄不升版）
- **公開目錄佇列**：已投遞進 `webapp-kit` `directory-queue`，待全批補推完成後合批同步至 `webApps`。

## 七點式靜態 QA 審查與 1,000 局無頭壓測（2026-12-26）
- **修復範圍（12 項最小局部 Diff，未升版）**：
  - `cheat-core.js`（3 項）：`applyAction` 補齊 `reqId` 冪等（上限 128）、單調 `seq` 亂序丟棄與 `controllerEpoch` 防護且置於 `phase === 'ended'` 前；`resolveChallenge` 補齊 `lp.cards` 型別防護並清除全席舊 `knownOpponentCards`；`claimedRank` 禁用寬鬆 `Number()` 強轉（防 `null`/`''`/`false`/`true` 穿透）與 `turn_limit` 清空 `challengeQueue`。
  - `p2p-net.js`（1 項）：`filterSpectatorMessage` 不再信任 `publicOnly === true` 旗標，無條件剝除機密欄位與非終局 `lastPlay.cards`/`log` 暗牌並內建 `mp_hand_private`/`mp_card_key` 黑名單，`sanitizeFaceDownPlayEnvelope` 增刪 `seed`/`proof`，`PeerTransport.close()` 完整清理 `heartbeatTimer`/監聽器/`seenMsgIds`。
  - `app.js`（8 項）：(1) 客端 `commitAction` 改僅送 `player_intent` 不再於脫敏快照上跑本地規則引擎；(2) 房主 `commitAction` 移除 `!fromRemote` 封鎖確保客端動作後必廣播同步；(3) 房主 `onMessage` 接收 `fromPeer` 並以 `Number.isInteger(senderSeat)` 驗證 `player_intent`/`undo_request`/`mp_key_handover` 權限，進出席與離線補清計時器並遞增 `controllerEpoch`；(4) `syncP2PState`/`applyRemoteStateSync` 補 `(roundNo, seq)` 單調過濾、他家空手牌、終局 `showdownHands` 與公開追蹤欄位同步，客端禁按 `newRoundBtn`/`resultNextBtn` 分叉；(5) `disconnectP2P`/`applyModeFromDialog`/`importRecordFromTextarea` 補齊 `clearTimers()` 與座位／狀態重設；(6) `applyUndoNow`/`performForward` 維持單調 `seq` 並遞增 `controllerEpoch` 與同步房主狀態；(7) `renderCenterStage` 遵守 `#passCurtain` 遮罩防洩漏；(8) 全域 `keydown` `?` 先檢查 `dialog[open]` 防 `InvalidStateError`。
- **新增工具**：`tools/state-test.mjs`（匯入 `../../webapp-kit/tools/shared-invariants.mjs`，覆蓋 5 組規則配置、10% 重複 `reqId`、10% 舊 `seq`、5% `controllerEpoch` 切換、每 5 步序列化往返與資訊隔離、52 張守恆／零和無 `-0`、每 100 局記憶體檢查）。
- **驗收結果（全部 0 error）**：
  - `node tools/state-test.mjs` → `PASS: [cheat] 1000 games, 0 errors`
  - `node tools/offline.mjs` → 完成重建 `offline.html`
  - `node --test tools/verify.mjs` → `17/17 PASS`
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs C:\projects\webApp\cheat` → `0 error(s), 0 warn(s)`
  - 回歸測試：`test-differential.mjs`（2,000 局 / 297,026 動作 / 0 差異）、`test-properties.mjs`（1,800 次零偷窺 / 60/60 牌譜）、`test-mutation.mjs`（12/12 KILLED）、`test-crypto-p2p.mjs`（PASS）、`test-e2e-edge.mjs`（雙視窗／手機／P2P／RTL／離線檔 0 error）
- `[KNOWN_BUGS_CANDIDATE]` [P2P 房主漏廣播客端動作] 房主套用遠端 `player_intent` 時沿用 `fromRemote=true` 並把 `broadcast`/`sync_state` 包在 `if (!fromRemote)` 內，導致客端首手出牌後全房永久凍結 -> 房主權威端套用合法動作後一律廣播並同步快照，僅客端禁止對遠端快照重複回送或本地推進。

## 產品評審團修繕與升版（`v002`，2026-12-26）
- **修繕依據**：`docs/REVIEW.md`（原評分 76）之關鍵 Bug 與 Top 3 高槓桿建議，並落實 `R098`、`R099`、`R100`。
- **主要變更**：
  1. **Top 1｜P2P 抓吹牛／悔棋／SRA 補完**：補完 P2P 訪客 `Call Bluff!` 端到端實測、訪客端翻牌動畫同步（`lastReveal` 偵測）、P2P 雙向悔棋請求與同意／拒絕協定（`undo_request` / `undo_response` / `undo_result`，訪客 `turnNo > 0` 即可發起）、房主抓包時即時寫入 `revealSlotRecords` 並呼叫 `MP.releaseSlotBundle`／`verifyBluffChallengeReveal` 核對原始槽位，且更新 `p2pCryptoNote` 誠實說明房主託管公平洗牌＋257-bit SRA 驗證。
  2. **Top 2｜手機牌桌首屏導覽與 44px 熱區**：改寫手機版（`<= 959px`）`.pane-side { display: contents }`，讓 `.side-toolbar`（`↶ 悔棋 │ ↷ 前進`、`◎ 評估`、`↺ 新一局`、`☰ 模式`）常駐顯示於手機牌桌頂端不需切分頁；手機頂欄 `.icon-btn` 放大至 `44×44px`、`.brand-row` 改兩行排布防 `390px` 截字；零 AI 座位時自動隱藏 `#levelSelect`；手機切換 `◎ 評估` 時停留當前分頁不強迫跳離牌桌。
  3. **Top 3｜牌桌減肥與復盤強化**：將常駐 13 顆 `#rankPickerBar` 改為摺疊式「宣言膠囊（`#rankPillBtn`）＋展開 7×2 大網格（手機 `≥44px`）」；移除重複的 `#hintBtn` 與 `#modeDialog` 內重複外觀設定（統一留於「？」說明頁）；將 `#sortBtn` 移至手牌列右上角、未選牌時隱藏 `#clearSelBtn`、`#callBluffBtn` 僅於可抓時高亮紅底；`renderLog()` 抓包紀錄補印實際翻出牌面 `[...]`；結算關掉看紀錄後提供 `#showResultBtn` 隨時重開；`#resetScoreBtn` 加入兩段防誤觸確認（R099）。
  4. **版號與離線檔**：`version.js` 升版至 `v002` 並重建 `offline.html`。
- **驗收結果（全部 PASS）**：
  - `node tools/offline.mjs` → 重建 `offline.html`
  - `node --test tools/verify.mjs` → `17/17 PASS`
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs cheat` → `0 error(s), 0 warn(s)`
  - `node tools/test-crypto-p2p.mjs` → `PASS`
  - `node tools/test-properties.mjs` → `PASS`（52 張守恆、10/10 殘局、1,800 零偷窺、60/60 牌譜）
  - `node tools/test-e2e-edge.mjs` → `PASS`（含手機牌桌工具列可見、44px 熱區、宣言膠囊展開收合、翻牌紀錄、P2P 訪客實點抓吹牛同步，0 錯誤）
  - `node C:\projects\webApp\webapp-kit\tools\stability-smoke.mjs cheat` → `5/5 gates PASS`

## 版面與 UI 規範對齊（2026-12-27，未升版）
- **對齊依據**：最新修訂 `POKER-GAME-SPEC.md`（參考 `tripeaks-solitaire/style.css` 黃金範本）。
- **主要變更**：
  1. **桌機 >= 960px 左側 100% 全滿屏大牌桌**：以 CSS Grid（`minmax(0, 1fr) minmax(308px, 344px)`）搭配 `.workspace { display: contents }` 將 `.topbar` 收進右側欄最上方（零重複 DOM id），左側牌桌滿高 `782px`（1280×800）；桌面 `.card-btn` 自適應放大至 `clamp(58px, 4.9vw, 88px)`（1280×800 實測 `63px`），並同步放大中央牌堆與翻牌區。將 `@media (min-width: 960px)` 置於基礎規則後避開 CSS cascade 覆寫。手機 `390×844` 維持精簡頂列＋滿版牌桌＋底部 4 分頁、0px 水平溢出。
  2. **明確標示玩家所屬家別／方位（18 語系）**：`locales.js` 全 18 語系補齊 `seatSouth`/`seatWest`/`seatNorth`/`seatEast`/`seatYou`/`seatWithYou`；`app.js` `seatLabel()` 於單人對電腦與 P2P 對戰統一顯示方位＋自身標籤（例：「南家（你）」/`South (You)`、`西家（你）`/`West (You)`），貫穿牌桌座位、計分板、出牌紀錄、結算分數與攤牌明細；`index.html` 初始字面改為 `South (You)`。
  3. **疊牌／層級防遮擋**：本作為出牌博弈非重疊接龍桌；順手為 `.pile-layer`、`.pile-count-badge` 與 `.card-btn svg.pcard-svg` 補上 `pointer-events: none`，確保點擊直達互動按鈕。
  4. **消滅偽按鈕 ＋ 結算彈窗 × 關閉鍵**：評估面板右上角 `#evalStatusTag` 由 `<span>` 改為真正可點擊切換的 `<button>`（共用 `toggleEval()`、同步 `aria-pressed` 與 `#evalToggleBtn`，受限於房間輔助策略時正確 `disabled`）；`#roundResult` 結算彈窗新增低調 `#resultCloseBtn`（`×`）供玩家關閉檢視殘餘牌面，可再經 `#showResultBtn` 重開。
  5. **E2E 驗證補齊**：`tools/test-e2e-edge.mjs` 新增桌機左側滿高頂對齊／右側欄寬度／無溢位／卡片放大、`南家（你）`／`South (You)`／`West (You)`／`Süd (Du)`、`#evalStatusTag` 雙向切換、`#resultCloseBtn` × 關閉與重開、德語桌機與阿拉伯語 RTL 0px 溢出檢查。
- **驗收結果（全部 PASS）**：
  - `node tools/offline.mjs` → 完成重建 `offline.html`
  - `node --test tools/verify.mjs` → `17/17 PASS`
  - `node C:\projects\webApp\webapp-kit\tools\stability-lint.mjs C:\projects\webApp\cheat` → `0 error(s), 0 warn(s)`
  - `node tools/test-e2e-edge.mjs` → `PASS e2e-edge: desktop(1280x800 fullH=782px cardW=63px)=0px, seat=南家（你）, eval-pill-btn=OK, result-close=OK, mobile(390x844)=0px, 4-tabs-keep-sel=OK, reveal=OK, curtain=OK, 3P/Seq=OK, qr-svg=184x184, io=OK, p2p-sra=OK, de/ar-rtl=0px, offline-file=OK, errors=0`

## Wave 2 撲克家族對齊紀錄（2026-12-27，`v004`）
- **對齊項目**：`R163` 綠絨桌校準護眼配色（6 色票＋自訂調色盤＋深色記牌器／花色／宣告統計／紀錄／輸入框／評估 token 化、持久化、18 語系）、`☰ 模式`「連線大廳」標題與去工程腔文案、`#language` 移入 `？`（R100）、`#helpDialog` 移至首個 `<dialog>`（R168）、桌機可拖拉側欄 `#paneResizer` 與 `@container sidepane` 元件同步放大、`.board-wrap` 改 `flex: 1 1 auto`（清零 `css-flex-zero-basis-board`）、`R105`/`R154`（`[hidden]` 限 `@media screen`、`#appToast` 預設 `display:none` 錨定頂部安全區）與 `t()` 安全 fallback（R095）。

## 2026-12-29 · wave3 CHEAT-P2-001

按原題修正操作區與顯示，保留原規則，逐項核對網頁與離線版。 Chrome 本機網頁與離線檔、專案測試 17 項通過，靜態檢查無新增錯誤或警告。v005 僅本機預覽，未提交、未發布。

## T5 靜態回測 · v005

已處理 clipboard-missing-execcommand、moreapps-id-nonstandard。Chrome 網頁與離線版、專案測試 17 項及 strict 通過。沿用本機候選，未提交、未發布。
