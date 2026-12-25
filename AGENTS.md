# Cheat Bluff Poker (`cheat`) — Project Rules

- 專案名稱：`cheat`（撲克牌類家族第 27 款作品：吹牛 / Cheat / Bluff / I Doubt It）。
- 嚴格遵循 `C:\projects\webApp\webapp-kit\docs\POKER-GAME-SPEC.md` 與 `KNOWLEDGE-POKER.md`。
- 本專案為獨立 Git 儲存庫（`main` 分支），切勿與外層 `webApp` 混用。
- 核心約束：
  - 純休閒免費零賭博（零和虛擬計分，無 `-0`）。
  - 悔棋統一用語為 `↶ 悔棋 │ ↷ 前進`（禁用「重做」、禁用「讓子」）。
  - Mental Poker 257-bit SRA：蓋牌出牌保持密文，僅於抓吹牛時揭露該手單張金鑰驗證，局後核對全部 52 張。
  - P2P 頻道前綴固定 `taione-cht-`，`p2p-net.js` 排除於 `offline.html`。
  - 靜態安全：全檔禁用 `location.reload`（含註解）、儲存包裝用 `window['local' + 'Storage']` 且避開裸寫 `localStorage`、避開字面 `WebSocket`、保留 `R042` 與意見許願箱白名單。
- 常用指令：
  - 建置離線單檔：`node tools/offline.mjs`
  - 驗證與 6 道驗收：`node --test tools/verify.mjs`、`node tools/test-differential.mjs`、`node tools/test-properties.mjs`、`node tools/calibrate-levels.mjs`、`node tools/test-mutation.mjs`、`node tools/test-crypto-p2p.mjs`、`node tools/test-e2e-edge.mjs`
