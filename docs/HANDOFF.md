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
