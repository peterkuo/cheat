# Cheat Bluff Poker

Play online (once published): `https://peterkuo.github.io/cheat/`

A minimalist, zero-dependency, offline-capable web edition of **Cheat** (**Bluff / I Doubt It / 吹牛**) for 3–4 players with 1–4 humans plus AI seats.

## Features

- **Two classic rule styles**:
  - **Free Declare** (Taiwan / Asian default): Lead with any rank A–K; others follow, pass, or shout **Call Bluff!**. When all others pass, the pile is burned.
  - **Sequential A→K (BS / I Doubt It)**: Must declare A→2→…→K in strict order with no passing; opponents may challenge every play.
- **Anti-sneak final hand check** (optional toggle): Clearing your last cards triggers one final bluff-challenge opportunity.
- **Optional variants**: 3- or 4-player table (18/17/17 or 13×4 = 52 cards), max 3 or 4 cards per play, auto-discard 4-of-a-kind, hidden vs. public burned pile.
- **Game-theoretic AI (Lv.1–Lv.6)** & live **◎ Eval**: Strict fair-view isolation (no peeking at opponents' hidden cards), exact >4 contradiction detection, Bayesian hypergeometric bluff probability, pile pot-odds EV, and mixed-strategy cover bluffs.
- **4×13 Card Tracker & Round Claim Counter**: Tracks your hand, publicly removed cards, and previously revealed cards swallowed by opponents (with seat badges), plus a red alert whenever cumulative rank claims exceed 4.
- **Undo / Forward rule**: Always accepted against AI; consent dialog between humans (Pass & Play / P2P).
- **Online P2P & Mental Poker (SRA)**: 4-character room code + QR code + up to 8 read-only spectators. Uses 257-bit commutative SRA encryption; played cards stay ciphertext until someone calls Bluff!
- **Record & 10 Classic Puzzles**: Export/import `CHEAT-RECORD v1` (with paste-to-restore) and practice 10 curated bluff/pot-odds/memory puzzles.
- **18 Languages & Offline Single HTML**: Includes Traditional/Simplified Chinese, English, Japanese, Korean, Arabic (RTL), and more. Press `Ctrl+S` / `⌘S` anywhere to save a portable `offline.html`.

## Add to Home Screen

- **iPhone / iPad (Safari)**: Tap Share → Add to Home Screen, and enable "Open as Web App" if shown.
- **Android (Chrome)**: Tap More → Install app / Add to Home screen.

## Privacy & Updates

- Casual, free entertainment only — virtual zero-sum scoring with zero real money or gambling.
- Online page views (official GitHub Pages URL only) are counted via GoatCounter without sending private parameters, records, or room codes.
- In a browser tab or from the `webApps` list, updates check automatically. Installed copies update manually from Help (`?`). Downloaded `offline.html` copies stay pinned to the version downloaded.

## Local Development & Verification

```sh
node tools/gen-icons.mjs
node tools/offline.mjs
node --test tools/verify.mjs
node tools/test-differential.mjs
node tools/test-properties.mjs
node tools/calibrate-levels.mjs
node tools/test-mutation.mjs
node tools/test-crypto-p2p.mjs
node tools/test-e2e-edge.mjs
node tools/preview.mjs
```

## License

I write under the pen name **TaiOne**, which sounds like Taiwan. Released under the [MIT License](./LICENSE).
