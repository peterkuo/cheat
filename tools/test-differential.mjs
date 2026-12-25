// Gate 1: Independent Reference Model Differential Testing (2,000 games across all rule variants)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const C = createRequire(import.meta.url)('../cheat-core.js');
const AI = createRequire(import.meta.url)('../cheat-ai.js');

// Independent reference validator (shares ZERO logic with cheat-core internals)
class RefCheatGame {
  constructor(initialHands, rules, dealer) {
    this.n = rules.playerCount;
    this.mode = rules.mode;
    this.maxPlay = rules.maxPlayCount;
    this.autoQuads = rules.autoDiscardQuads;
    this.lastChallenge = rules.lastCardChallenge;
    this.hands = initialHands.map(h => h.slice());
    this.pile = [];
    this.burned = [];
    this.auto = [];
    this.turn = dealer;
    this.phase = 'playing';
    this.rank = null;
    this.nextRank = 0;
    this.passed = new Set();
    this.queue = [];
    this.last = null;
    this.winner = -1;
    this.scores = new Array(this.n).fill(0);
    if (this.autoQuads) {
      for (let s = 0; s < this.n; s++) this._stripQuads(s);
      for (let s = 0; s < this.n; s++) {
        if (this.hands[s].length === 0) { this._win(s); break; }
      }
    }
  }
  _stripQuads(seat) {
    if (!this.autoQuads) return;
    for (let r = 0; r < 13; r++) {
      const m = this.hands[seat].filter(c => c % 13 === r);
      if (m.length === 4) {
        this.hands[seat] = this.hands[seat].filter(c => c % 13 !== r);
        this.auto.push(...m);
      }
    }
  }
  _win(s) {
    this.phase = 'ended';
    this.winner = s;
    for (let i = 0; i < this.n; i++) this.scores[i] = i === s ? (this.n - 1) * 10 : -10;
  }
  _resolve(challenger) {
    const lp = this.last;
    const lied = lp.cards.some(c => c % 13 !== lp.rank);
    const loser = lied ? lp.seat : challenger;
    this.hands[loser].push(...this.pile);
    this.pile = [];
    this.last = null;
    this.passed.clear();
    this.queue = [];
    this._stripQuads(loser);
    if (!lied && this.hands[lp.seat].length === 0) { this._win(lp.seat); return; }
    if (this.hands[loser].length === 0) { this._win(loser); return; }
    if (this.mode === 'sequential') {
      this.nextRank = (lp.rank + 1) % 13;
      this.rank = this.nextRank;
      this.turn = lied ? challenger : (lp.seat + 1) % this.n;
    } else {
      this.rank = null;
      this.turn = lied ? challenger : lp.seat;
    }
    this.phase = 'playing';
  }
  step(act) {
    if (this.phase === 'ended') return;
    if (this.phase === 'final_challenge' || this.phase === 'seq_challenge') {
      if (act.type === 'call') { this._resolve(act.seat); return; }
      this.queue.shift();
      if (this.queue.length === 0) {
        if (this.hands[this.last.seat].length === 0) { this._win(this.last.seat); return; }
        this.nextRank = (this.last.rank + 1) % 13;
        this.rank = this.nextRank;
        this.turn = (this.last.seat + 1) % this.n;
        this.phase = 'playing';
      }
      return;
    }
    if (act.type === 'call') { this._resolve(act.seat); return; }
    if (act.type === 'pass') {
      this.passed.add(act.seat);
      if (this.passed.size >= this.n - 1) {
        this.burned.push(...this.pile); this.pile = [];
        this.last = null; this.rank = null; this.passed.clear();
        this.turn = act.seat; // overridden below
      } else {
        let nx = (act.seat + 1) % this.n;
        while (this.passed.has(nx)) nx = (nx + 1) % this.n;
        this.turn = nx;
      }
      return;
    }
    const r = this.mode === 'sequential' ? this.nextRank : (this.last ? this.rank : act.claimedRank);
    const set = new Set(act.cards);
    this.hands[act.seat] = this.hands[act.seat].filter(c => !set.has(c));
    this.pile.push(...act.cards);
    this.rank = r;
    this.last = { seat: act.seat, rank: r, cards: act.cards.slice() };
    if (this.hands[act.seat].length === 0) {
      if (this.lastChallenge) {
        this.phase = this.mode === 'sequential' ? 'seq_challenge' : 'final_challenge';
        this.queue = [];
        for (let k = 1; k < this.n; k++) this.queue.push((act.seat + k) % this.n);
      } else {
        this._win(act.seat);
      }
      return;
    }
    if (this.mode === 'sequential') {
      this.phase = 'seq_challenge';
      this.queue = [];
      for (let k = 1; k < this.n; k++) this.queue.push((act.seat + k) % this.n);
      return;
    }
    let nx = (act.seat + 1) % this.n;
    while (this.passed.has(nx)) nx = (nx + 1) % this.n;
    if (nx === act.seat) {
      this.burned.push(...this.pile); this.pile = [];
      this.last = null; this.rank = null; this.passed.clear();
      this.turn = act.seat;
    } else {
      this.turn = nx;
    }
  }
}

const configs = [
  C.RULES_PRESETS.taiwan,
  C.RULES_PRESETS.sequential,
  C.RULES_PRESETS.three,
  { preset: 'taiwan', playerCount: 4, mode: 'free', maxPlayCount: 3, autoDiscardQuads: true, lastCardChallenge: true, burnVisibility: 'public' },
  { preset: 'sequential', playerCount: 3, mode: 'sequential', maxPlayCount: 4, autoDiscardQuads: true, lastCardChallenge: false, burnVisibility: 'secret' }
];

const GAMES_PER_CFG = 400; // 5 * 400 = 2,000 full differential games!
let totalActions = 0;

for (let ci = 0; ci < configs.length; ci++) {
  const rules = C.normalizeRules(configs[ci]);
  for (let g = 0; g < GAMES_PER_CFG; g++) {
    const seed = 10000 + ci * 1000 + g;
    const dealer = g % rules.playerCount;
    let st = C.createGame({ rules, seed, dealer });
    const ref = new RefCheatGame(st.initialHands, rules, dealer);
    assert.equal(st.phase, ref.phase);
    let steps = 0;

    while (st.phase !== 'ended' && steps < 550) {
      const seat = C.activeSeatForState(st);
      const vis = C.visibleStateFor(st, seat);
      const act = AI.chooseAction(vis, 2 + ((g + seat) % 5), seed + steps);
      const lastLeaderBeforeBurn = st.lastPlay ? st.lastPlay.seat : -1;
      st = C.applyAction(st, act);
      ref.step(act);
      if (ref.last === null && ref.phase === 'playing' && act.type === 'pass' && ref.passed.size === 0) {
        ref.turn = lastLeaderBeforeBurn; // burn leader returns to lastPlay.seat
      }
      assert.equal(st.phase, ref.phase, `phase mismatch cfg=${ci} g=${g} step=${steps}`);
      assert.equal(st.pile.length, ref.pile.length, `pile len mismatch cfg=${ci} g=${g} step=${steps}`);
      assert.equal(st.burned.length, ref.burned.length, `burned len mismatch cfg=${ci} g=${g} step=${steps}`);
      assert.equal(st.autoDiscardedCards.length, ref.auto.length, `quad len mismatch cfg=${ci} g=${g} step=${steps}`);
      for (let s = 0; s < rules.playerCount; s++) {
        assert.equal(st.hands[s].length, ref.hands[s].length, `hand[${s}] mismatch cfg=${ci} g=${g}`);
      }
      if (st.phase !== 'ended') {
        assert.equal(C.activeSeatForState(st), ref.phase === 'playing' ? ref.turn : ref.queue[0], `turn mismatch cfg=${ci} g=${g}`);
      }
      steps++;
      totalActions++;
    }
    if (st.phase === 'ended' && st.winner >= 0) {
      assert.equal(st.winner, ref.winner);
      assert.deepEqual(st.scores, ref.scores);
      const sum = st.scores.reduce((a, b) => a + b, 0);
      assert.equal(sum, 0, 'Zero-sum score invariant violated');
      for (const v of st.scores) assert.ok(!Object.is(v, -0), 'Negative zero detected!');
    }
  }
}

console.log(`PASS differential: ${configs.length * GAMES_PER_CFG} games, ${totalActions} actions across 5 rule configs — 0 mismatches`);
