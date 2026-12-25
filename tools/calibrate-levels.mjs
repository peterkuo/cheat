// Gate 3: AI Level Calibration (L1–L6 Duplicate 2 Hi + 2 Lo seat-swap, >4 contradiction 100%, P95 latency)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const C = createRequire(import.meta.url)('../cheat-core.js');
const AI = createRequire(import.meta.url)('../cheat-ai.js');

const PAIRS_PER_STEP = 250; // 250 deals × 2 swapped seatings = 500 rounds per adjacent level pair (2,500 total!)
const RULES = C.RULES_PRESETS.taiwan;
const SEATS_A = [0, 2]; // Hi seats in first copy (Lo seats in swapped copy)
const SEATS_B = [1, 3];

function runMatchPair(lo, hi, dealSeed) {
  let hiWins = 0;
  let totalHiEV = 0;
  const latencies = [];
  for (let swap = 0; swap < 2; swap++) {
    const hiSet = new Set(swap === 0 ? SEATS_A : SEATS_B);
    let st = C.createGame({ rules: RULES, seed: dealSeed, dealer: swap });
    let steps = 0;
    while (st.phase !== 'ended' && steps < 420) {
      const seat = C.activeSeatForState(st);
      const vis = C.visibleStateFor(st, seat);
      const lv = hiSet.has(seat) ? hi : lo;
      const t0 = performance.now();
      const act = AI.chooseAction(vis, lv, dealSeed * 7 + steps + swap * 10000);
      const dt = performance.now() - t0;
      if (lv === hi) latencies.push(dt);
      st = C.applyAction(st, act);
      steps++;
    }
    if (st.winner >= 0) {
      if (hiSet.has(st.winner)) hiWins++;
      for (const s of hiSet) totalHiEV += st.scores[s];
    }
  }
  return { hiWins, totalHiEV, latencies };
}

function p95(arr) {
  if (!arr.length) return 0;
  const s = arr.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
}

// 1. Verify L3–L6 catch 100% of mathematically impossible (>4) plays across 100 randomized cases!
for (const lv of [3, 4, 5, 6]) {
  for (let i = 0; i < 100; i++) {
    const pz = C.PUZZLES[i % 2 === 0 ? 0 : 1].build(); // >4 A or >4 K (with self true in pile)
    const vis = C.visibleStateFor(pz, 0);
    const act = AI.chooseAction(vis, lv, 900 + i);
    assert.equal(act.type, 'call', `L${lv} missed guaranteed >4 bluff at i=${i}`);
  }
}

// 2. Duplicate 2 Hi + 2 Lo adjacent level comparison
const results = [];
let l6Latencies = [];
for (let lo = 1; lo <= 5; lo++) {
  const hi = lo + 1;
  let hiWins = 0, hiEV = 0;
  const allLat = [];
  for (let d = 0; d < PAIRS_PER_STEP; d++) {
    const r = runMatchPair(lo, hi, 30000 + lo * 1000 + d);
    hiWins += r.hiWins;
    hiEV += r.totalHiEV;
    if (allLat.length < 4000) allLat.push(...r.latencies);
  }
  const rounds = PAIRS_PER_STEP * 2;
  const winRate = hiWins / rounds;
  const avgEV = hiEV / rounds;
  const lat95 = p95(allLat);
  results.push({ pair: `L${hi} vs L${lo}`, winRate, avgEV, lat95 });
  if (hi === 6) l6Latencies = allLat;
  console.log(`  L${hi} vs L${lo}: Hi WinRate=${(winRate * 100).toFixed(1)}%  Hi avgEV=${avgEV >= 0 ? '+' : ''}${avgEV.toFixed(2)}  P95=${lat95.toFixed(2)}ms`);
}

// Validate every adjacent tier shows positive win-rate edge (>= 50% and avgEV > 0)
for (const r of results) {
  assert.ok(r.winRate >= 0.50 && r.avgEV >= 0, `Calibration inversion in ${r.pair}: winRate=${(r.winRate * 100).toFixed(1)}%, avgEV=${r.avgEV.toFixed(2)}`);
}
const l6P95 = p95(l6Latencies);
assert.ok(l6P95 < 1000, `L6 P95 too slow: ${l6P95.toFixed(2)}ms`);
for (const r of results.slice(0, 4)) {
  assert.ok(r.lat95 < 400, `${r.pair} P95 too slow: ${r.lat95.toFixed(2)}ms`);
}

console.log(`PASS calibrate-levels: 5 adjacent pairs (${PAIRS_PER_STEP * 2 * 5} rounds) all monotone, L3-L6 >4 bluff catch=100%, L6 P95=${l6P95.toFixed(2)}ms`);
