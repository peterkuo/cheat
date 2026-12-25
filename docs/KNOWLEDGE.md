# 吹牛撲克 (`cheat`)｜專案知識庫

> 最後更新：2026-12-25（v001 首版建置與 6 道驗收完成）
> 跨撲克家族共通經驗請見 `webapp-kit/docs/KNOWLEDGE-POKER.md`；本檔只記 `cheat` 獨有規則、博弈論發現與踩坑。

## 🎯 第一層：願景、憲法與真人原話

- 撲克牌類家族第二十七款作品：**吹牛（Cheat Bluff Poker / Bluff / I Doubt It）**，全球派對必玩 3～4 人心理博弈撲克。
- 嚴守 `POKER-GAME-SPEC.md` 10 項憲法核對清單：3～4 人動態座位（13×4 或 18/17/17＝52 張）、台灣自由喊牌與歐美順序 A→K（BS）一鍵切換、最後一手防偷溜檢驗、悔棋電腦隨時同意／真人同意制（「↶ 悔棋 │ ↷ 前進」）、257-bit SRA 蓋牌密文＋抓包單張解密＋終局 `verifyBluffIntegrity`、人類天花板博弈論 AI（L1–L6 Duplicate 校準）＋記牌矩陣（含已知吞牌座位徽章與 >4 紅燈警報）＋「◎ 評估」、桌機單頁雙欄＋手機 4 輕分頁＋防偷窺遮罩、純休閒零賭博。

## 💡 第二層：給人看的技術真相與決策依據

1. **吹牛的選擇偏誤修正（Selection Bias Correction）**：在自由喊牌開輪時，對手並非隨機抽點數，而是挑自己手牌裡**最多張的點數**出來喊；若直接套用單點超幾何先驗去算 2～3 張的吹牛率，AI 會把誠實開輪誤判為 60%+ 吹牛而狂抓自殺！導入有效試驗次數 `effectiveTrials` 修正開輪先驗後，假陽性暴降。
2. **為何 `L6` 精準單張偷渡門檻 `pileCount <= 3` 讓勝率從 55.3% 飆到 76.5%**：實證 400 pairs (800 rounds) 對戰 `L5` 時，單純「純誠實最大組 Monopoly Lead」僅贏 51.5%，而「先出小散牌留大組」反而輸到 45.5%！真正能鎮壓對手的關鍵在於：**典型開輪為 1～3 張真牌，因此 `pileCount <= 3` 是最黃金的低風險跟牌偷渡視窗**；一旦牌堆 ≥ 4 張或自身被抓頻率上升 (`selfCatchRate >= 0.50`) 立即切換回純誠實陷阱模式！同時要求 `knownBluffer` (`bluffsCaught > 0`) 才在非必謊下狙擊 (`pBluff >= 0.72`)，消除對誠實王的誤抓。
3. **SRA 單手揭露與終局防偷換 (`verifyBluffIntegrity`)**：對局中 `sanitizeFaceDownPlayEnvelope` 剝除未翻開的 `cards`；僅當喊抓吹牛時以 `releaseSlotBundle` / `verifyBluffChallengeReveal` 揭開該 1～4 槽位的單張金鑰驗證，絕不洩露其餘暗牌或手牌；局後再驗證全部 52 張無重複、無偷換。
4. **公平記憶不變量 (`playedSinceSeen`)**：只有某家**剛被翻開並吞進**該牌、且之後尚未蓋出任何未知牌（`playedSinceSeen[s] === 0`）時，才把該牌計入「確定在第三家手上」的 100% 數學矛盾計算（防假陽性必抓）。

## ⭐ 第三層：核心決策與踩坑解法

- **題庫補牌 bug 修復（`makePuzzleState`）**：`oppSizes: [6, 6, 0]` 原本仍被補牌迴圈塞進多餘牌，導致 `p3-last-card-small` 誠實抓錯時東家手牌不為 0 而未立即獲勝；被 Gate 4 Mutation 測試即時捕獲！修復為跳過 `targetOpp[i] === 0` 之座位。
- **跨 Realm Array 斷言**：`vm.runInNewContext` 中 `assert.deepEqual(g3.handCounts, [18, 17, 17])` 會因 Array prototype 不同報錯，改用 `Array.from(...).join(',')`。
- **統一 EV 估值尺度**：早期 `computeCallEV` 尺度過小，導致 `p1-math-over-4` 評估把「出 3 張真 A」排在「必抓 >4 張」前面；將 `guaranteed` 抓包估值統一拉齊至「淨牌差＋奪回自由領出權」後，10/10 題庫全部對齊。

## 📥 第四層：近期收件區

- **2026-12-25**：完成 `cheat` v001 全功能實作、`stability-lint` 0/0、`verify.mjs` 17/17、全 6 道品質驗收 PASS（2,000 局差分、10/10 題庫、2,500 局 L1–L6 強單調校準、12/12 突變體全殺、SRA/P2P 對抗、無頭 Edge 雙視窗 E2E 0 error）與本機 Git 初始提交（冷卻期暫不建倉 GH）。
