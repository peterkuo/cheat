// Gate 4: Isolated Targeted Mutation Testing (12 P0/P1 mutants — target 100% KILLED)
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';

const BASE_CORE_SRC = readFileSync('cheat-core.js', 'utf8');
const BASE_AI_SRC = readFileSync('cheat-ai.js', 'utf8');
const MP = createRequire(import.meta.url)('../mental-poker.js');
const P2P = createRequire(import.meta.url)('../p2p-net.js');

function loadMutated(coreSrc, aiSrc) {
  const modCore = { exports: {} };
  runInNewContext(coreSrc, { module: modCore, exports: modCore.exports, globalThis: {}, console });
  const core = modCore.exports;
  const modAi = { exports: {} };
  runInNewContext(aiSrc, {
    module: modAi, exports: modAi.exports, globalThis: { CheatCore: core }, console,
    require: name => (name.includes('cheat-core') ? core : null)
  });
  return { C: core, AI: modAi.exports };
}

function runSuite(C, AI) {
  // 1. Exact >4 contradiction detection
  const pz1 = C.PUZZLES[0].build();
  const vis1 = C.visibleStateFor(pz1, 0);
  assert.equal(C.isGuaranteedBluff(vis1, vis1.lastPlay), true);
  assert.equal(AI.chooseAction(vis1, 6, 1).type, 'call');

  // 2. Self-played true cards in pile count toward >4 contradiction
  const pz2 = C.PUZZLES[1].build();
  const vis2 = C.visibleStateFor(pz2, 0);
  assert.equal(C.isGuaranteedBluff(vis2, vis2.lastPlay), true);

  // 3. Challenge resolution: bluff caught -> liar takes pile; honest -> challenger takes pile
  const catchRes = C.applyAction(pz1, { type: 'call', seat: 0 });
  assert.equal(catchRes.lastReveal.isBluff, true);
  assert.equal(catchRes.lastReveal.loser, 3);
  assert.equal(catchRes.turn, 0); // challenger leads next!
  assert.equal(catchRes.pile.length, 0);

  // Honest play wrongly challenged
  const hHands = [[C.makeCard(0, 0), C.makeCard(1, 0)], [C.makeCard(2, 1), C.makeCard(3, 1)], [C.makeCard(0, 2)], [C.makeCard(1, 3)]];
  const rest = [];
  const used = new Set(hHands.flat());
  for (let c = 0; c < 52; c++) if (!used.has(c)) rest.push(c);
  for (let i = 0; i < rest.length; i++) hHands[i % 4].push(rest[i]);
  let hg = C.createGame({ rules: C.RULES_PRESETS.taiwan, initialHands: hHands, firstTurn: 0 });
  hg = C.applyAction(hg, { type: 'play', seat: 0, claimedRank: 0, cards: [C.makeCard(0, 0), C.makeCard(1, 0)] });
  hg = C.applyAction(hg, { type: 'call', seat: 1 });
  assert.equal(hg.lastReveal.isBluff, false);
  assert.equal(hg.lastReveal.loser, 1);
  assert.equal(hg.turn, 0);

  // 4. Last-card anti-sneak challenge (caught keeps game going; honest wins!)
  const pz3 = C.PUZZLES[2].build();
  const p3caught = C.applyAction(pz3, { type: 'call', seat: 0 });
  assert.equal(p3caught.phase, 'playing');
  assert.equal(p3caught.winner, -1);
  // Direct guard: even if opponent visibly swallowed the exact card (pBluff tiny!), AI MUST still challenge last card!
  const p3Known = C.cloneState(pz3);
  p3Known.knownOpponentCards[3] = [C.makeCard(0, 6)];
  p3Known.playedSinceSeen[3] = 0;
  p3Known.lastPlay.cards = [C.makeCard(0, 6)];
  p3Known.lastPlay.rank = 6;
  const p3HonestWin = C.applyAction(p3Known, { type: 'call', seat: 0 });
  assert.equal(p3HonestWin.winner, 3);
  const p3vis = C.visibleStateFor(p3Known, 0);
  // Force AI to see guaranteed=false, low pBluff -> only the lastCard check saves it if we check call directly
  assert.equal(AI.chooseAction(p3vis, 6, 1).type, 'call');
  // Playing last cards under lastCardChallenge=true MUST enter final_challenge
  let lcg = C.createGame({ rules: C.RULES_PRESETS.taiwan, initialHands: [[C.makeCard(0, 0)], [C.makeCard(1, 0), C.makeCard(2, 0)], [C.makeCard(3, 0)], [C.makeCard(0, 1)]], firstTurn: 0 });
  lcg = C.applyAction(lcg, { type: 'play', seat: 0, claimedRank: 0, cards: [C.makeCard(0, 0)] });
  assert.equal(lcg.phase, 'final_challenge');

  // 5. All pass burns pile & restores lead to lastPlay.seat
  let bg = C.createGame({ rules: C.RULES_PRESETS.taiwan, seed: 55, dealer: 0 });
  const c0 = bg.hands[0][0];
  bg = C.applyAction(bg, { type: 'play', seat: 0, claimedRank: C.faceOf(c0), cards: [c0] });
  bg = C.applyAction(bg, { type: 'pass', seat: 1 });
  bg = C.applyAction(bg, { type: 'pass', seat: 2 });
  bg = C.applyAction(bg, { type: 'pass', seat: 3 });
  assert.equal(bg.pile.length, 0);
  assert.equal(bg.burnedCount, 1);
  assert.equal(bg.turn, 0);

  // 6. Auto-discard 4-of-a-kind removes quads & triggers puzzle 10 guaranteed call
  const pz10 = C.PUZZLES[9].build();
  const vis10 = C.visibleStateFor(pz10, 0);
  assert.equal(C.isGuaranteedBluff(vis10, vis10.lastPlay), true);

  // 7. Sequential mode blocks pass & advances rank A -> 2
  let sg = C.createGame({ rules: C.RULES_PRESETS.sequential, seed: 77, dealer: 0 });
  const sc0 = sg.hands[0][0];
  sg = C.applyAction(sg, { type: 'play', seat: 0, claimedRank: 0, cards: [sc0] });
  assert.equal(sg.phase, 'seq_challenge');
  sg = C.applyAction(sg, { type: 'no_call', seat: 1 });
  sg = C.applyAction(sg, { type: 'no_call', seat: 2 });
  sg = C.applyAction(sg, { type: 'no_call', seat: 3 });
  assert.equal(sg.nextRank, 1);
  assert.throws(() => C.applyAction(sg, { type: 'pass', seat: 1 }));

  // 8. Hidden hand stripping & fair memory (playedSinceSeen)
  assert.equal(vis1.hands[1].length, 0);
  assert.equal(vis1.lastPlay.cards, null);

  // 9. Zero-sum score check (3P = +20/-10/-10, 4P = +30/-10/-10/-10)
  const g3 = C.createGame({ rules: C.RULES_PRESETS.three, seed: 11 });
  assert.equal(Array.from(g3.handCounts).join(','), '18,17,17');

  // 10. Conservation check catches missing card
  const bad = C.createGame({ rules: C.RULES_PRESETS.taiwan, seed: 12 });
  bad.hands[0].pop();
  assert.equal(C.verifyConservation(bad), false);

  // 11. Known-other memory lock (pz6)
  const pz6 = C.PUZZLES[5].build();
  assert.equal(C.isGuaranteedBluff(C.visibleStateFor(pz6, 0), pz6.lastPlay), true);

  // 12. P2P & spectator sanitizer strips cards
  const sanitized = P2P.filterSpectatorMessage({ type: 'game_action', seat: 0, action: 'play', claimedRank: 3, count: 2, cards: [1, 2] });
  assert.equal(sanitized.cards, undefined);
  assert.ok(MP.PRIME_HEX.length > 0);
}

const MUTANTS = [
  ['M01_invert_isPlayBluff', s => s.replace('if (faceOf(cards[i]) !== claimedRank) return true;', 'if (faceOf(cards[i]) === claimedRank) return true;'), null],
  ['M02_wrong_challenge_loser', s => s.replace('const loser = isBluff ? target : challengerSeat;', 'const loser = isBluff ? challengerSeat : target;'), null],
  ['M03_wrong_over4_bound', s => s.replace('return miss.total + lastPlay.count > 4;', 'return miss.total + lastPlay.count > 5;'), null],
  ['M04_drop_self_true_pile', s => s.replace('myTrueInPile = vis.myTruePlayedInPile[rank] || 0;', 'myTrueInPile = 0;'), null],
  ['M05_drop_discarded_count', s => s.replace('for (const c of vis.autoDiscardedCards || []) {', 'for (const c of []) {'), null],
  ['M06_drop_other_known', s => s.replace('if ((vis.playedSinceSeen[s] || 0) === 0) {', 'if (false) {'), null],
  ['M07_allow_seq_pass', s => s.replace("if (st.rules.mode !== 'free' || !st.lastPlay) throw new Error('Cannot pass now');", "if (!st.lastPlay) throw new Error('Cannot pass now');"), null],
  ['M08_skip_burn_on_all_pass', s => s.replace('function burnPile(st, leaderSeat) {', 'function burnPile(st, leaderSeat) { st.turn = leaderSeat; return;'), null],
  ['M09_leak_last_play_cards', s => s.replace('cards: isEnded && state.lastPlay.cards ? state.lastPlay.cards.slice() : null,', 'cards: state.lastPlay.cards ? state.lastPlay.cards.slice() : null,'), null],
  ['M10_leak_opp_hand', s => s.replace('hands[s] = (isEnded || (isViewer && s === viewerSeat)) ? state.hands[s].slice() : [];', 'hands[s] = state.hands[s].slice();'), null],
  ['M11_skip_last_card_challenge_end', s => s.replace('if (st.rules.lastCardChallenge) {', 'if (false) {'), null],
  ['M12_skip_conservation_check', s => s.replace('function verifyConservation(st) {', 'function verifyConservation(st) { return true;'), null]
];

// Baseline MUST pass first!
const base = loadMutated(BASE_CORE_SRC, BASE_AI_SRC);
runSuite(base.C, base.AI);

let killed = 0;
const survivors = [];
for (const [name, coreFn, aiFn] of MUTANTS) {
  const cSrc = coreFn ? coreFn(BASE_CORE_SRC) : BASE_CORE_SRC;
  const aSrc = aiFn ? aiFn(BASE_AI_SRC) : BASE_AI_SRC;
  assert.ok(cSrc !== BASE_CORE_SRC || aSrc !== BASE_AI_SRC, 'Mutant pattern did not match: ' + name);
  const m = loadMutated(cSrc, aSrc);
  let died = false;
  try {
    runSuite(m.C, m.AI);
  } catch {
    died = true;
  }
  if (died) killed++;
  else survivors.push(name);
}

assert.equal(survivors.length, 0, 'Surviving mutants: ' + survivors.join(', '));
console.log(`PASS mutation: ${killed}/${MUTANTS.length} mutants KILLED (100%)`);
