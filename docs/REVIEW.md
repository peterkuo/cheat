# 產品評審團審查意見：`cheat`

> 修繕進度：已於 v002 完成 Top 3 與關鍵 Bug 修繕
> 審閱日期：2026-12-26｜審閱模式：多觀點產品評審團（唯讀審閱，未修改任何程式碼）
> 綜合評分：**76 / 100**（🟡 75-89 堪用待打磨）｜美學 82 · 介面合理性 66 · 極簡 68 · 傳播 78 · 護城河 84
> 一句總評：單機引擎、貝氏 L1–L6 AI 與 4×13 記牌矩陣是教科書級精品，但手機牌桌把「模式／新局／悔棋」整排藏死，且 P2P 訪客按「抓吹牛！」會直接噴錯送不出去。

---

## 1. 一句總評與五維短評

> **單機單人局是難得一見的「台灣吹牛數學教科書級精品」，但手機牌桌把「模式／新局／悔棋」全藏到別的分頁，加上 P2P 連線抓包與 SRA 驗證其實還只做了一半。**

| 審查維度 | 分數 | 一句短評 |
| --- | :---: | --- |
| 🎨 **美學與視覺** | **82** | 無印紙感底色搭 4 色牌桌與純 SVG 牌面極耐看，但出牌列同時擠進紅綠橘 3 顆實心彩鈕與 13 顆點數鈕，視覺焦點被打散。 |
| 🖐️ **互動／流程與介面合理性** | **66** | 單機出牌選卡會自動帶入點數很順手，但手機版 `table` 分頁直接隱藏整個 `.pane-side` 工具列，且 P2P 訪客按「抓吹牛！」會直接噴錯送不出去。 |
| ✂️ **80/20 極簡 KISS** | **68** | 非領出回合仍常駐 13 顆灰掉的選牌鈕佔掉一整排高度，「提示」「殘局提示」「◎ 評估」三套建議並存，外觀設定也在兩處重複出現。 |
| 🚀 **傳播與分享** | **78** | 獨立分享彈窗＋離線 QR＋帶規則參數網址＋`CHEAT-RECORD v1` 牌譜與 10 題殘局都有話題性，可惜無法直接把「這手神抓包」一鍵轉成可挑戰殘局連結。 |
| 🛡️ **差異化護城河** | **84** | 「台灣自由喊牌 vs 歐美順序 A→K」雙流派、4×13 吞牌記憶矩陣＋>4 紅燈警報、L1–L6 貝氏單調 AI，確實做出同類網頁吹牛沒有的戰術深度。 |

---

## 2. 七問直擊

### Q1. 賣點是什麼？誰在什麼情境下最受益？
- **核心賣點**：把台灣最熟悉的派對心機牌局「吹牛」，做成**零依賴可離線＋數學記牌輔助＋具台灣自由喊牌／歐美順序 A→K 雙流派**的練習與同桌對戰工具；加上 10 題「必抓／棄抓／底池賠率」經典殘局，讓玩家從憑感覺亂抓升級成會算機率與反抓的心理戰玩家。
- **最受益對象與情境**：
  1. **想練牌感與算牌的單人玩家**：透過 `4×13 記牌矩陣`（含對手被抓吞進的已知牌座位徽章）與 `◎ 評估` 貝氏吹牛機率，把「為什麼這手該抓／不該抓」具象化。
  2. **通勤無網路或朋友聚會臨時缺副牌**：單檔 `offline.html`（`Ctrl+S`）＋同機防偷窺遮罩（Pass & Play）即開即玩。
- **賣點模糊／過度承諾處**：目前把 **「Zero-trust Mental Poker (SRA)」** 寫進副標題與大廳文案，但實際 P2P 架構仍是房主中心制（見 Q2 核實），若主打密碼學防作弊反而容易被內行玩家戳破。

---

### Q2. 功能有達到宣稱嗎？（功能核實）

經逐條比對 `README.md`、`docs/HANDOFF.md`、`index.html` 與實際 JS（`app.js`、`cheat-core.js`、`cheat-ai.js`、`mental-poker.js`、`p2p-net.js`）：

#### ✅ 貨真價實、完成度極高的部分
1. **規則引擎與公平視野隔離（`cheat-core.js`）**：自由喊牌／順序 A→K、3P(18/17/17)／4P(13×4)、上限 3/4 張、四張同點自動棄掉、最後一手強制可抓、暗／公開 Burn 皆真實可跑；`visibleStateFor()` 與 `playedSinceSeen` 嚴格防偷窺，且只有對手吞牌後未蓋出未知牌時才算 100% 數學矛盾。
2. **貝氏 AI 與 `◎ 評估`（`cheat-ai.js`）**：確實實作「自由領出選擇偏誤修正（`effectiveTrials`）」、Beta-Binomial 對手歷史吹牛追蹤、底池賠率 EV 與 L1–L6 階梯策略；10 題 `PUZZLES` 皆通過 52 張守恆。
3. **離線版、QR 分享、牌譜與 18 語系**：`download.js` 的 `Ctrl+S`/`⌘S`、`qr.js` 離線 `<svg>`、`CHEAT-RECORD v1` 匯入匯出均已完整接線。

#### ⚠️ 實作落差、半成品與嚴重 Bug（必看！）
1. **【P0 Bug】P2P 訪客按「抓吹牛！」會直接報錯失敗，完全無法向房主喊抓！**
   - `app.js` 中 `#callBluffBtn.onclick` 呼叫 `commitAction({ type: 'call', seat: vSeat }, false)`，先在本地執行 `C.applyAction(app.state, action)`，通過才送 `player_intent` 給房主。
   - 但房主透過 `syncP2PState()` 傳給訪客的是 `visibleStateFor(state, -1)`，其中未翻牌的 `lastPlay.cards` 為 `null`！
   - 訪客執行 `cheat-core.js` 的 `resolveChallenge()` 第 459 行 `const cards = lp.cards.slice()` 會直接拋出 `TypeError: Cannot read properties of null (reading 'slice')`，被 `commitAction` catch 後吐一條錯誤 toast 並 `return false`——**訪客在 P2P 永遠抓不了吹牛**。
2. **【P0 半成品】「Zero-trust Mental Poker (SRA)」在實戰 UI 中是房主單機演戲，單手解密函式完全沒接線！**
   - `README.md` 與 `#p2pLobbyBox` 宣稱「蓋牌出牌保持密文，僅於抓吹牛時揭露該手單張金鑰驗證」，`mental-poker.js` 也確實寫了 `releaseSlotBundle()` 與 `verifyBluffChallengeReveal()`。
   - 但在 `app.js`（`startP2PRoundWithSRA()`）裡，**房主自己單機跑完 `MP.runFullProtocol()`**、自己解開所有人的牌放進 `app.state.hands`、再用明文 `private_hand` 傳給各玩家；更關鍵的是：`app.revealSlotRecords` 在第 566 行初始化成 `[]` 後，**全檔沒有任何地方 `.push()` 進去**，`releaseSlotBundle` / `verifyBluffChallengeReveal` 在 `app.js` 中**一次都沒被呼叫**！終局 `verifyBluffIntegrity()` 只是拿空陣列跑個形式過場。
3. **【P1 斷鏈】P2P 下一局、悔棋同意制、90 秒斷線重連均未接通：**
   - **下一局斷鏈**：`#newRoundBtn` 與 `#resultNextBtn` 直接呼叫 `initRoundState()`，不會在 P2P 模式下重新發牌或呼叫 `syncP2PState()`，點「下一局」後房主與訪客各自脫節。
   - **P2P 悔棋無效**：`onMessage` 收到 `undo_request` 會打開 `#undoReqDialog`，但按下 `#undoAcceptBtn` 只在本地跑 `applyUndoNow()`（訪客 `app.history` 根本沒紀錄，直接無效），既沒回傳同意封包給房主，房主也沒廣播 `state_sync`。
   - **90 秒重連空轉**：`p2p-net.js` 定義了 `RECONNECT_WINDOW_MS = 90000` 並傳送 `reconnectToken`，但 `app.js` 的 `onPeerLeave` 一斷線就**立刻**把該座位交給 AI 接手，沒有緩衝重連機制；房主廣播的 `game_action` 在訪客端 `onMessage` 也完全沒被處理。

---

### Q3. 操作方式、任務流程與介面配置合理且最佳化了嗎？

1. **【P0 手機操作斷層】手機版（`<= 959px`）牌桌頁面找不到「模式」「新局」「悔棋」「評估」按鈕！**
   - 結構上，`#undoBtn`、`#redoBtn`、`#evalToggleBtn`、`#newRoundBtn`、`#modeBtn` 全放在 `<aside id="paneSide">` 的 `.side-toolbar` 裡，而 `#puzzleBtn` 與 `#ioBtn` 放在 `.panel-record` 裡。
   - `style.css` 第 557 行在手機版下寫死 `.workspace[data-tab="table"] .pane-side { display: none; }`——結果手機玩家打開遊戲後，**整個「牌桌」主畫面看不到任何開新局、切規則（3P／順序 A→K／同機對戰／P2P）、或悔棋的入口**！必須自己猜測點進底部的「記牌 / 牌譜 / 評估」分頁才會突然看見這排工具鈕。
   - 更尷尬的是：在手機點底部 `Eval` 分頁打開「◎ 評估」開關後，即時建議條 `#mobileEvalBar` 卻渲染在 `.pane-table`（`board-wrap`）裡面，玩家還得再切回 `Table` 分頁才看得到。
2. **【抓包翻牌體驗閃爍與紀錄缺漏】**
   - 抓吹牛後 `#revealStrip` 只顯示 2.6 秒（`showRevealUntil`），但 420ms 後下一家 AI 就已經出下一張牌了，現場同時出現舊翻牌與新出牌；2.6 秒後翻牌條消失，而 `renderLog()` 在渲染 `ev.type === 'challenge'` 時**沒把實際翻出的 `ev.cards`（例如 `♣3 ♦5`）印出來**，導致錯失那 2.6 秒後玩家再也查不到對方剛才到底偷蓋了哪幾張牌。
3. **【桌機／手機觸控與版面細節】**
   - 手機 `#rankPickerBar` 硬塞 13 欄，`390px` 寬度下每顆 `.rank-chip` 僅約 `25×28px`，遠低於 `44×44px` 拇指熱區規範。
   - `390px` 窄螢幕的 `.topbar` 右側放了 4 個元件（`#levelSelect` + `#language` + `#shareBtn` + `#help`），左側 `.brand-row { overflow: hidden }` 會把 `v001 by TaiOne` 或標題尾巴切掉；右上角兩顆 `.icon-btn` 只有 `34×34px` 也偏小。
   - `#roundResult` 按下「檢視牌譜（`#resultReplayBtn`）」把結算遮罩關掉後，畫面上沒有「重新打開結算」的鈕，只能看最後 40 筆文字紀錄，且單人模式點 `↶ 悔棋` 會一次跳回你上一次出牌前，無法一動一動倒帶檢視。

---

### Q4. KISS 了嗎？最簡了嗎？

主畫面目前的控件密度已經越過 80/20 克制線：
- **非必要常駐的 13 顆點數鈕（`#rankPickerBar`）**：有約 75% 的回合（跟牌階段與順序 A→K 模式）這 13 顆鈕**全部 disabled 呈半透明**，卻固定佔據手牌上方一整列黃金拇指區；就算輪到你自由領出，點第一張手牌時 `toggleCardSelection()` 已經自動把 `chosenRank` 對齊該牌點數——**只有你想「蓋假點數」時才需要改宣告點數**！
- **手牌動作列 `.hand-actions` 同時放 6 顆按鈕、3 種高飽和警示色**：`#callBluffBtn`（紅）＋`#playBtn`（綠）＋`#passBtn`（橘）＋`#hintBtn`＋`#sortBtn`＋`#clearSelBtn`。在自由領出回合，`#callBluffBtn` 與 `#passBtn` 雙雙不能按，卻仍用大面積紅／橘底色壓在 45% 透明度上搶走唯一主視覺焦點。
- **重複功能與設定**：
  1. 「提示建議」同時存在 `#hintBtn`（出牌列）、`#puzzleHintBtn`（殘局橫幅）、`#evalToggleBtn`（工具列）三個入口。
  2. 「桌面布色（`#feltSelect`）」與「四色花色（`#fourColorToggle`）」同時塞在 `☰ 模式` 彈窗與 `？說明` 彈窗兩處。
  3. 頂部 `#levelSelect`（`Lv.4`）在切換到 4 真人 `Pass & Play`（零 AI）時依然佔據頂欄，且若玩家在 `☰ 模式` 裡為東西北家設了不同 AI 等級，一動頂部 `#levelSelect` 就會全部覆蓋掉。

---

### Q5. 有更好的做法嗎？

1. **把 `#rankPickerBar` 收斂成「單一可點擊的宣言膠囊（Declared Rank Pill）」＋彈出點數格**：
   - 平常手牌上方只顯示一顆清晰的當前宣言膠囊（例如：`將宣告：3張 K（誠實）` 或 `點此改喊假點數 ▾`），跟牌／順序模式時顯示鎖定狀態（`必須跟牌：K`）；只有自由領出且想吹牛改喊別的點數時才展開 13 點網格（每格做成 ≥44×40px 大按鈕），瞬間省出一整列呼吸感並把點數鈕放大到符合拇指觸控！
2. **「行動列」依情境精簡，手機版把 `☰ 模式` 與 `↶ 悔棋` 拉回頂欄或牌桌上方**：
   - 依 80/20 原則，出牌列平常只留核心 3 件事：`[抓吹牛！]` / `[蓋牌出牌]` / `[過]`（無法喊抓的領出回合改為淡化文字鈕或收窄），將 `理牌` 縮成手牌列右上角小字按鈕，`清除` 在未選牌時隱藏；移除重複的 `#hintBtn`，統一交給 `◎ 評估`（殘局專屬提示則保留在殘局橫幅）。
   - 手機版把 `☰ 模式`（含新局／殘局）與 `↶ 悔棋` 放進手機頂欄或牌桌次列，讓玩家不用切去別的分頁就能換規則、開同機防偷窺或悔棋。
3. **誠實對齊 P2P 定位，並把 `releaseSlotBundle` 或即時訊息補齊**：
   - 若考量房主還需託管 AI 補位（Host-authoritative 架構），建議文案不要過度宣稱「零信任全加密」，而是誠實寫為「房主託管公平洗牌＋SRA 隨機防篡改驗證」，同時立刻修好訪客 `Call Bluff!` 送出 `player_intent`、P2P 下一局同步與悔棋雙向確認。

---

## 3. 六大評審犀利點評

- 🎨 **美學與視覺總監**：Muji 紙質基底、Pine Green 牌桌與自繪純 SVG 撲克牌非常有質感，尤其 4×13 記牌矩陣搭數位等寬不抖動很像專業棋牌工具；但手牌上方 13 顆小膠囊加下方紅綠橘 3 顆實心大按鈕同時亮起，像把儀表板塞進了茶室。
- 🖐️ **互動／流程與介面合理性審查員**：手機版打開 `table` 分頁竟然完全找不到 `☰ 模式`、`↺ 新局` 跟 `↶ 悔棋`，這對第一次打開手機想跟朋友玩「Pass & Play 同機對戰」的使用者幾乎等同功能不存在；更別提 P2P 訪客按「抓吹牛！」會在本地 `lp.cards.slice()` 噴 `null` 錯誤而死在起跑線。
- ✂️ **80/20 減法極簡師**：`toggleCardSelection` 都已經聰明到「點牌自動幫你選該點數」了，為什麼還要在 75% 不能改點數的回合硬塞 13 顆 disabled 小按鈕？把外觀選項從 `#modeDialog` 撤掉只留進「？」、把 `#hintBtn` 整併進 `◎ 評估`，主畫面立刻清爽三成。
- 🚀 **病毒傳播與分享顧問**：有獨立 `Share`＋離線 QR SVG＋帶規則參數網址＋`CHEAT-RECORD v1` 已經贏過九成網頁撲克，但目前 `buildShareUrl()` 只能分享空局設定或殘局 ID——如果能把「剛打完的關鍵一手」編碼成輕量 URL（或文字戰報卡片），讓朋友掃碼直接挑戰「如果是你，這手抓不抓？」，擴散力會翻倍。
- 😈 **魔鬼代言人**：你拿 `257-bit SRA Mental Poker` 當作核心賣點和護城河宣傳，結果點進 `app.js` 一看：`startP2PRoundWithSRA()` 卻是房主一個人跑完整套協議、把 4 家明文抓在手裡用 `private_hand` 分發，連寫好的 `releaseSlotBundle()` 跟 `revealSlotRecords` 都忘記接上去，被懂密碼學的人翻原始碼會非常扣分！
- 🎯 **領域／目標族群專家（吹牛玩家）**：這套 AI 真的懂吹牛！修正領出選擇偏誤、用 `playedSinceSeen === 0` 追蹤吞牌後的確定張數、還知道 `pileCount <= 3` 時偷塞單張散牌掩護，比市面上只會亂喊或只會無腦誠實的吹牛 App 強太多了；唯一可惜是抓包翻牌紀錄在 `moveLog` 裡沒印出實際翻開的牌面，復盤少了一味。

> ⚡ **評審團觀點衝突處**：**80/20 減法極簡師** 主張砍掉首頁部分提示與多餘點數列以保牌桌呼吸感；**領域專家** 則堅持 `4×13 記牌矩陣`、`>4 紅燈警報` 與 `10 題殘局` 是本案擊敗競品的核心靈魂絕對不能砍——共識是「保留專業工具在副欄／分頁，只為牌桌主舞台減肥」。

---

## 4. 🏆 Top 3 最該改的高槓桿升級建議

### 🥇 Top 1｜修復 P2P 訪客「抓吹牛！」閃退＋同步下一局與悔棋（投入小 × 體感救命）
- **位置與問題**：`app.js` 的 `#callBluffBtn.onclick` → `commitAction()` 與 `cheat-core.js` 的 `resolveChallenge()`（訪客 `lastPlay.cards` 為 `null` 導致 `lp.cards.slice()` 報錯送不出 `player_intent`）；`#newRoundBtn` / `#resultNextBtn` 在 P2P 沒觸發 `startP2PRoundWithSRA()`；`#undoAcceptBtn` 沒回傳同意封包與 `state_sync`。
- **改法**：在 P2P 訪客端執行 `play` / `call` / `pass` / `no_call` 時，若為遠端待房主仲裁的動作（特別是 `call` 需要房主拆盲盒），**直接送 `player_intent` 給房主由房主呼叫 `commitAction` 並 `syncP2PState()`**，不要在訪客本地硬跑會讀取 `lp.cards` 的 `resolveChallenge()`；同時讓 `newRoundBtn` / `resultNextBtn` 在 `app.playMode === 'p2p'` 且為房主時呼叫 `startP2PRoundWithSRA()`。
- **改了多爽**：多人連線版從「訪客永遠按不了抓吹牛的半成品」立刻變成能完整打完多局的真連線對戰。

### 🥈 Top 2｜讓手機版「牌桌」主畫面看得到 `☰ 模式`、`↺ 新局` 與 `↶ 悔棋`（投入極小 × 手機可用度暴增）
- **位置與問題**：`style.css` 第 557 行 `.workspace[data-tab="table"] .pane-side { display: none; }` 把整條 `.side-toolbar` 一起藏掉；`390px` 頂欄 `.icon-btn` 只有 `34px` 且 `.brand-row` 會裁切標題／版號。
- **改法**：將 `☰ 模式`、`↶ 悔棋 │ ↷ 前進` 與 `↺ 新局`（或精簡為「`☰ 模式`＋`↶ 悔棋`」放進牌桌 `.table-meta-bar` 右側／手牌上方微工具列，或只在手機版把 `.side-toolbar` 顯示於 `.table-felt` 頂端），同時讓手機 `.icon-btn` 補到 `44×44px` 並縮短手機標題／隱藏不必要的 `#levelSelect`（當零 AI 時）。
- **改了多爽**：手機玩家打開首頁 1 秒內就能切換「同機防偷窺（Pass & Play）／3人局／順序 A→K」與悔棋，不再迷路。

### 🥉 Top 3｜將 13 顆 `#rankPickerBar` 摺疊為「點數宣言膠囊」，並精簡動作列＋紀錄印出翻牌結果（投入中 × 介面高級感飆升）
- **位置與問題**：`#rankPickerBar` 在 75% 的回合全部 disabled 卻固定佔一排，手機每顆僅 `25×28px`；`.hand-actions` 擠 6 顆鈕＋3 種實心彩底；`renderLog()` 抓包記錄沒印出 `ev.cards`。
- **改法**：
  1. 取消常駐 13 顆小鈕，改為一顆清晰的 **宣言膠囊**（例如「宣告點數：`K`（點此改喊別張）」；跟牌／順序模式顯示「鎖定：`K`」），點擊後才彈出好按的 13 點網格。
  2. 動作列只留 1 個主強調色（`#playBtn`），`#callBluffBtn` 只在「可抓且非領出」時高亮為警示紅；移除 `#hintBtn` 整併進 `◎ 評估`；Appearance 設定只留「？」內，從 `#modeDialog` 移除。
  3. 在 `renderLog()` 的 `ev.type === 'challenge'` 補上實際翻開的牌（如 `[♣3 ♦5]`），讓 2.6 秒翻牌動畫結束後仍能復盤。
- **改了多爽**：牌桌多出整排留白呼吸感，手機再也不用用指甲戳 `25px` 的點數鈕，復盤也不再漏看關鍵暗牌。

---

## 5. 💎 最值得保留、千萬別改壞的原亮點

1. **公平視野與 `playedSinceSeen` 邏輯（`cheat-core.js`）**：AI 與 `◎ 評估` 嚴格透過 `visibleStateFor()` 隔離資訊，只有剛被翻開吞牌且尚未出未知牌時才視為必有手牌，徹底杜絕「作弊偷看牌」或「假陽性必抓」。
2. **選牌即自動帶入點數（`app.js` `toggleCardSelection`）**：自由領出選第一張牌時自動對齊宣告點數，直覺度滿分。
3. **4×13 記憶矩陣＋被吞牌座位徽章＋累計宣稱 >4 紅燈警報**：把吹牛最燒腦的算牌記憶做成一眼看懂的視覺戰術板，是本案最具殺傷力的差異化資產。
4. **Selection-Bias-Corrected L1–L6 貝氏 AI 與 10 題經典殘局**：歷經 2,500 局 Duplicate 校準的單調階梯與 `p1`～`p10` 教學關卡，這套數學底盤千萬別改壞。
5. **同機防偷窺全螢幕遮罩（`#passCurtain`）與純 SVG 四色可切換撲克牌面**：聚會Pass & Play 直接遮住手牌、記牌矩陣與評估欄，兼顧隱私與無障礙色弱友善。

---

## 6. 📋 給開發窗口的討論起手式（精準改版指令）

> 我們剛完成 `cheat` v001 的跨觀點審查，核心引擎、貝氏 L1–L6 AI、4×13 記牌矩陣與 10 題殘局評價非常高，但在跨入公開宣傳前，請優先針對以下 4 項具體缺口排程修補（建議先一起討論方案再動工）：
> 1. **【P0 P2P 修復】** 修掉 `app.js` 訪客按 `#callBluffBtn` 時因 `lastPlay.cards === null` 在本地 `resolveChallenge()` 噴錯中斷的 Bug（訪客應直接送 `player_intent` 由房主仲裁並 `syncP2PState()`）；同步補齊 P2P 下一局（`startP2PRoundWithSRA()`）、`undo_request` 雙向確認與 `state_sync` 同步，並決定是要把 `mental-poker.js` 的 `releaseSlotBundle`／`revealSlotRecords` 真正接入抓包驗證，還是把 `#p2pLobbyBox` 文案誠實調整為「房主託管公平洗牌＋SRA 驗證」。
> 2. **【P0 手機導覽修復】** 解除手機版 `.workspace[data-tab="table"] .pane-side { display: none; }` 連帶藏死 `☰ 模式`、`↺ 新局`、`↶ 悔棋 │ ↷ 前進` 的問題，讓手機首屏牌桌直接看得到模式切換與悔棋，並確保 `#mobileEvalBar` 在 `Eval` 分頁也可見。
> 3. **【P1 牌桌減肥】** 把常駐但 75% 時間 disabled 的 13 顆 `#rankPickerBar` 改為「可點擊宣言膠囊（點開才選點數）」，簡化 `.hand-actions` 同時 3 顆高飽和實心彩鈕並整併重複的 `#hintBtn`／Appearance 設定。
> 4. **【P2 復盤強化】** 在 `renderLog()` 的 `challenge` 項目補印實際翻出的 `ev.cards`，解決 `#revealStrip` 2.6 秒自動關閉後查無證據的問題。
> 
> 請評估這 4 項的改動影響範圍與實作順序（特別是 P2P `revealSlotRecords` 與手機頂部／牌桌按鈕佈局），確認後我們即可立案重跑 6 道驗收並發版 `v002`。
