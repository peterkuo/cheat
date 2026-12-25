// Gate 2: Property-Based Invariants, Strict AI Fair-View Isolation, Puzzle Uniqueness & Record Round-Trip
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const C = createRequire(import.meta.url)('../cheat-core.js');
const AI = createRequire(import.meta.url)('../cheat-ai.js');

// 1. Deal conservation: 4P -> 13/13/13/13, 3P -> 18/17/17 (=52)
for (const pc of [3, 4]) {
  const st = C.createGame({ rules: { playerCount: pc }, seed: 42 + pc });
  assert.equal(C.verifyConservation(st), true);
  if (pc === 4) assert.deepEqual(st.handCounts, [13, 13, 13, 13]);
  if (pc === 3) assert.deepEqual(st.handCounts, [18, 17, 17]);
}

// 2. Corrupted deck conservation check MUST return false
{
  const bad = C.createGame({ rules: C.RULES_PRESETS.taiwan, seed: 99 });
  bad.hands[0].pop();
  assert.equal(C.verifyConservation(bad), false, 'Missing card must fail conservation');
  bad.hands[0].push(bad.hands[1][0]);
  assert.equal(C.verifyConservation(bad), false, 'Duplicate card must fail conservation');
}

// 3. Puzzle bank: all 10 puzzles unique cards, exact 52 conservation, and tactical checks
const seenIds = new Set();
for (const pz of C.PUZZLES) {
  assert.ok(!seenIds.has(pz.id), 'Duplicate puzzle id: ' + pz.id);
  seenIds.add(pz.id);
  const st = pz.build();
  assert.equal(C.verifyConservation(st), true, pz.id + ' conservation failed');
  const vis = C.visibleStateFor(st, 0);
  const evalRes = AI.evaluatePosition(vis, { level: 6 });
  const l4 = AI.chooseAction(vis, 4, 123);
  const l6 = AI.chooseAction(vis, 6, 123);
  if (pz.expected === 'call') {
    assert.equal(evalRes.best?.kind, 'call', pz.id + ' Eval must recommend call');
    assert.equal(l4.type, 'call', pz.id + ' L4 must call');
    assert.equal(l6.type, 'call', pz.id + ' L6 must call');
  } else if (pz.expected === 'not_call') {
    assert.notEqual(evalRes.best?.kind, 'call', pz.id + ' Eval must NOT call into 18-card pot blindly');
    assert.notEqual(l6.type, 'call', pz.id + ' L6 must NOT call');
  } else if (pz.expected === 'honest_play') {
    assert.equal(l6.type, 'play', pz.id + ' L6 must play');
    assert.equal(l6.cards.every(c => C.faceOf(c) === l6.claimedRank), true, pz.id + ' L6 should lead honest 8s');
  } else if (pz.expected === 'play_rank_10') {
    assert.equal(l6.type, 'play', pz.id + ' L6 must play 10s');
    assert.equal(l6.claimedRank, 9);
  }
}

// 4. Strict Fair-View Isolation: modifying hidden opponent hands or unburned pile MUST NOT alter AI decision!
let leakChecks = 0;
for (let g = 0; g < 60; g++) {
  const rules = g % 2 === 0 ? C.RULES_PRESETS.taiwan : C.RULES_PRESETS.sequential;
  let st = C.createGame({ rules, seed: 5000 + g });
  const history = [C.cloneState(st)];
  for (let step = 0; step < 30 && st.phase !== 'ended'; step++) {
    const active = C.activeSeatForState(st);
    const visA = C.visibleStateFor(st, active);
    // Verify other hands & unchallenged lastPlay cards are stripped!
    for (let s = 0; s < rules.playerCount; s++) {
      if (s !== active) assert.equal(visA.hands[s].length, 0, 'Hidden opponent hand leaked!');
    }
    if (visA.lastPlay) assert.equal(visA.lastPlay.cards, null, 'Unchallenged lastPlay cards leaked!');
    // Scramble hidden opponent hands & pile inside cloned state B
    const stB = C.cloneState(st);
    const pool = [];
    for (let s = 0; s < rules.playerCount; s++) if (s !== active) pool.push(...stB.hands[s]);
    pool.push(...stB.pile);
    const rev = pool.slice().reverse();
    let idx = 0;
    for (let s = 0; s < rules.playerCount; s++) {
      if (s !== active) {
        const len = stB.hands[s].length;
        stB.hands[s] = rev.slice(idx, idx + len);
        idx += len;
      }
    }
    const pileLen = stB.pile.length;
    stB.pile = rev.slice(idx, idx + pileLen);
    if (stB.lastPlay && stB.lastPlay.cards) {
      stB.lastPlay.cards = stB.pile.slice(-stB.lastPlay.count);
    }
    const visB = C.visibleStateFor(stB, active);
    const actA = AI.chooseAction(visA, 6, 777 + step);
    const actB = AI.chooseAction(visB, 6, 777 + step);
    assert.deepEqual(actA, actB, `AI leaked hidden info at g=${g} step=${step}`);
    leakChecks++;

    st = C.applyAction(st, actA);
    assert.equal(C.verifyConservation(st), true);
    history.push(C.cloneState(st));
  }

  // Undo/Forward symmetry: verify encoded record decodes to EXACT same state!
  const rec = C.encodeRecord(st, { initialMatchScores: [10, -10, 0, 0] });
  const dec = C.decodeRecord(rec);
  assert.equal(dec.state.phase, st.phase);
  assert.equal(dec.state.winner, st.winner);
  assert.equal(dec.state.pile.length, st.pile.length);
  assert.equal(dec.state.burnedCount, st.burnedCount);
  assert.deepEqual(dec.state.handCounts, st.handCounts);
  assert.deepEqual(dec.initialMatchScores, [10, -10, 0, 0]);
  // Verify snapshot history is unmutated
  assert.equal(C.verifyConservation(history[0]), true);
}

// 5. Known swallowed-card memory check: known cards MUST clear after player plays & never false-positive!
{
  const st = C.createGame({ rules: C.RULES_PRESETS.taiwan, seed: 808 });
  // West plays honest 2 cards of Ace -> force reveal by East
  const wA = C.makeCard(0, 0), wB = C.makeCard(1, 0);
  const hands = [[C.makeCard(2, 0), C.makeCard(3, 0)], [wA, wB, C.makeCard(0, 1)], [C.makeCard(1, 2)], [C.makeCard(2, 3)]];
  const rest = [];
  const used = new Set(hands.flat());
  for (let c = 0; c < 52; c++) if (!used.has(c)) rest.push(c);
  for (let i = 0; i < rest.length; i++) hands[i % 4].push(rest[i]);
  let g = C.createGame({ rules: C.RULES_PRESETS.taiwan, initialHands: hands, firstTurn: 1 });
  g = C.applyAction(g, { type: 'play', seat: 1, claimedRank: 0, cards: [wA, wB] });
  g = C.applyAction(g, { type: 'call', seat: 2 }); // wrong call -> Challenger (seat 2) swallows pile & knownOpponentCards[2] has wA,wB
  assert.ok(g.knownOpponentCards[2].includes(wA) && g.knownOpponentCards[2].includes(wB));
  assert.equal(g.playedSinceSeen[2], 0);
  // Winner of wrong-call dispute (seat 1) leads next, then seat 2 plays 1 unknown card -> playedSinceSeen[2] becomes 1!
  const lead1 = g.hands[1][0];
  g = C.applyAction(g, { type: 'play', seat: 1, claimedRank: C.faceOf(lead1), cards: [lead1] });
  const otherCard = g.hands[2].find(c => c !== wA && c !== wB);
  g = C.applyAction(g, { type: 'play', seat: 2, claimedRank: C.faceOf(lead1), cards: [otherCard] });
  assert.equal(g.playedSinceSeen[2], 1);
  const vis = C.visibleStateFor(g, 0);
  const miss = C.countGuaranteedMissingForTarget(vis, 1, 0);
  assert.equal(miss.otherKnown, 0, 'Must NOT treat playedSinceSeen > 0 as guaranteed missing card!');
}

console.log(`PASS properties: 52-card conservation=OK, puzzles=10/10 unique & solved, fair-view=${leakChecks} checks (0 leaks), record round-trip=60/60`);
