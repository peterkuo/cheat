# Audit Report — Cheat Bluff Poker (`cheat` v001)

- **Date**: 2026-12-25
- **Scope**: Initial release candidate (`v001`, local Git commit only; GitHub repo creation deferred due to cooldown strategy)
- **Constitution Alignment**: `POKER-GAME-SPEC.md` 10/10 checklist items implemented

## Static & Kit Verification

| Check | Result |
| --- | --- |
| `webapp-kit/tools/stability-lint.mjs cheat` | **PASS** — `0 error(s), 0 warn(s)` |
| `node --test tools/verify.mjs` | **PASS** — `17 / 17` passed |
| 18-language completeness & `hant`/`hans` detection | **PASS** — 18 locales complete, `directory-names.json` validated |
| Offline single HTML (`offline.html`) | **PASS** — excludes `site.js`, `download.js`, `versions.js`, `p2p-net.js`; keeps R042 + feedback whitelist link |
| Forbidden patterns | **PASS** — no `location.reload`, no bare storage accessor, no literal `WebSocket`, no `重做`/`讓子`, zero external CDN |

## 6-Gate Quality Assurance Summary

| Gate | Command | Result |
| --- | --- | --- |
| **1. Differential Testing** | `node tools/test-differential.mjs` | **PASS** — `2,000` games, `297,026` actions across 5 rule configs, `0` mismatches |
| **2. Property-Based & Fair-View** | `node tools/test-properties.mjs` | **PASS** — 52-card conservation OK, `10/10` puzzles unique & solved, `1,800` fair-view checks (`0` leaks), `60/60` `CHEAT-RECORD v1` round-trips |
| **3. AI L1–L6 Calibration** | `node tools/calibrate-levels.mjs` | **PASS** — `2,500` Duplicate rounds (2 Hi + 2 Lo seat-swap): `L2>L1 91.0% (+16.40)`, `L3>L2 59.6% (+3.84)`, `L4>L3 64.8% (+5.92)`, `L5>L4 54.0% (+1.60)`, `L6>L5 72.8% (+9.12)`; L3–L6 >4 bluff catch `100%`; L6 P95 `0.01ms` |
| **4. Mutation Testing** | `node tools/test-mutation.mjs` | **PASS** — `12 / 12` P0/P1 mutants **KILLED (100%)** |
| **5. Crypto & P2P Adversarial** | `node tools/test-crypto-p2p.mjs` | **PASS** — 4P/3P 257-bit SRA OK, single-hand bluff reveal OK, tamper/swap rejection OK, key handover OK, zero-leak wire & spectator OK |
| **6. Headless Edge E2E** | `node tools/test-e2e-edge.mjs` | **PASS** — desktop `1280×800` `0px` overflow, mobile `390×844` `0px` overflow, 4 tabs keep selection, reveal flip OK, anti-peek curtain hides hand & tracker OK, 3P & Sequential A→K OK, QR `<svg>` `184×184` visible, `#ioDialog` restore OK, dual-tab P2P SRA OK, `ar` RTL `0px` overflow, `file://` `offline.html` OK, `0` console/page errors |

## Known Limitations / Pending Physical Device Checks

- Real WebRTC connectivity across NAT/firewalls (PeerJS Cloud signaling) and physical iOS/Android home-screen safe-area / keyboard feel remain pending on-device validation after GitHub Pages deployment.
- GitHub repository creation and `webApps` directory sync are intentionally deferred per cooldown policy; see `docs/HANDOFF.md` for the one-shot publish command.
