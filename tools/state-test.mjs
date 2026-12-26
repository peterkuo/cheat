// 1,000-game headless state-machine stress test for cheat (uses shared-invariants.mjs)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { Invariants, runStressTest } from '../../webapp-kit/tools/shared-invariants.mjs';

const require = createRequire(import.meta.url);
const C = require('../cheat-core.js');
const AI = require('../cheat-ai.js');
const P2P = require('../p2p-net.js');

const RULE_CONFIGS = [
  C.RULES_PRESETS.taiwan,
  C.RULES_PRESETS.sequential,
  C.RULES_PRESETS.three,
  {
    preset: 'taiwan',
    playerCount: 4,
    mode: 'free',
    maxPlayCount: 3,
    autoDiscardQuads: true,
    lastCardChallenge: true,
    burnVisibility: 'public'
  },
  {
    preset: 'sequential',
    playerCount: 3,
    mode: 'sequential',
    maxPlayCount: 4,
    autoDiscardQuads: true,
    lastCardChallenge: false,
    burnVisibility: 'secret'
  }
];

let lastCreatedState = null;

const adapter = {
  createGame(seed) {
    const rules = RULE_CONFIGS[Math.abs(seed) % RULE_CONFIGS.length];
    const dealer = Math.abs(seed) % rules.playerCount;
    const st = C.createGame({ rules, seed, dealer, roundNo: (seed % 10000) + 1 });
    lastCreatedState = st;
    return st;
  },

  isGameOver(state) {
    return state.phase === 'ended';
  },

  getCurrentActor(state) {
    return C.activeSeatForState(state);
  },

  getTotalResources(state) {
    let total = state.pile.length + state.burned.length + state.autoDiscardedCards.length;
    for (let s = 0; s < state.rules.playerCount; s++) {
      total += state.hands[s].length;
    }
    return total;
  },

  generateRandomAction(state, actorId, seed) {
    const vis = C.visibleStateFor(state, actorId);
    const level = 1 + (Math.abs(seed) % 6);
    const action = AI.chooseAction(vis, level, seed);
    return Object.assign({}, action, { controllerEpoch: state.controllerEpoch || 0 });
  },

  applyAction(state, action) {
    return C.applyAction(state, action);
  },

  simulateReconnectTakeover(state, actorId) {
    const prevEpoch = state.controllerEpoch || 0;
    const next = C.cloneState(state);
    next.controllerEpoch = prevEpoch + 1;
    // Verify stale AI action from previous epoch is safely discarded
    const vis = C.visibleStateFor(next, actorId);
    const staleAct = Object.assign({}, AI.chooseAction(vis, 4, next.seed + next.turnNo), {
      controllerEpoch: prevEpoch
    });
    const afterStale = C.applyAction(next, staleAct);
    assert.equal(JSON.stringify(afterStale), JSON.stringify(next), '[#3] Stale controllerEpoch action was not ignored');
    return next;
  },

  checkCustomInvariants(state) {
    // 1. Exact 52-card bijection (no duplicates, no missing cards)
    assert.equal(C.verifyConservation(state), true, '52-card bijection failed');

    // 2. Count field consistency & zero-sum scores (no -0)
    assert.equal(state.burnedCount, state.burned.length, 'burnedCount mismatch');
    const seenKnown = new Set();
    for (let s = 0; s < state.rules.playerCount; s++) {
      assert.equal(state.handCounts[s], state.hands[s].length, `handCounts[${s}] mismatch`);
      assert.equal(Object.is(state.scores[s], -0), false, `scores[${s}] is -0`);
      for (const c of state.knownOpponentCards[s]) {
        assert.equal(seenKnown.has(c), false, `Card ${c} listed in knownOpponentCards of multiple seats`);
        seenKnown.add(c);
      }
    }
    const scoreSum = state.scores.reduce((a, b) => a + b, 0);
    assert.equal(scoreSum, 0, `Zero-sum score invariant broken: ${scoreSum}`);
    assert.equal(state.processedReqIds.length <= 128, true, 'processedReqIds unbounded growth');
    assert.equal(Number.isInteger(state.seq) && state.seq >= 0, true, 'Invalid seq');

    // 3. When ended, challengeQueue must be empty (no lingering turn pointer)
    if (state.phase === 'ended') {
      assert.equal(state.challengeQueue.length, 0, 'challengeQueue not cleared at round end');
    }
  },

  serialize(state) {
    return JSON.stringify(state);
  },

  deserialize(raw) {
    return JSON.parse(raw);
  },

  sanitizeStateForPlayer(state, actorId) {
    const payload = C.visibleStateFor(state, actorId);
    const isEnded = state.phase === 'ended';
    // Strict side-channel assertions for Cheat
    assert.equal(payload.seed, undefined, '[#8] seed leaked');
    assert.equal(payload.initialHands, undefined, '[#8] initialHands leaked');
    assert.equal(payload.pile, undefined, '[#8] pile leaked');
    assert.equal(payload.burned, undefined, '[#8] burned leaked');
    assert.equal(payload.myTruePlayedBySeat, undefined, '[#8] myTruePlayedBySeat leaked');
    assert.equal(payload.processedReqIds, undefined, '[#8] processedReqIds leaked');
    if (!isEnded) {
      for (let s = 0; s < state.rules.playerCount; s++) {
        if (s !== actorId) {
          assert.equal(payload.hands[s].length, 0, `[#8] opponent seat ${s} hand leaked to ${actorId}`);
        }
      }
      if (payload.lastPlay) {
        assert.equal(payload.lastPlay.cards, null, '[#8] unchallenged lastPlay.cards leaked');
      }
      for (const ev of payload.log) {
        if (ev.type === 'play') assert.equal(ev.cards, undefined, '[#8] play log cards leaked');
        if (ev.type === 'burn' && state.rules.burnVisibility !== 'public') {
          assert.equal(ev.burnedCards, undefined, '[#8] secret burn cards leaked');
        }
      }
    }
    return payload;
  },

  deriveUIState(state, actorId) {
    const vis = C.visibleStateFor(state, actorId);
    C.canCallNow(vis);
    C.canPassNow(vis);
    C.canPlayNow(vis);
    if (vis.lastPlay) C.isGuaranteedBluff(vis, vis.lastPlay);
    return AI.evaluatePosition(vis, { level: 4, seed: state.seed + state.turnNo });
  },

  cleanup() {
    if (typeof global.gc === 'function') global.gc();
  }
};

// Extra regression assertions for KNOWN_BUGS #15, #19, #20
{
  // #20: Non-numeric claimedRank must NOT coerce null/''/false/true to 0
  const st0 = C.createGame({ rules: C.RULES_PRESETS.taiwan, seed: 101 });
  const c0 = st0.hands[0][0];
  for (const badRank of [null, '', false, true, NaN, Infinity, -1, 13, '0']) {
    assert.throws(() => C.applyAction(st0, { type: 'play', seat: 0, claimedRank: badRank, cards: [c0] }));
  }

  // #15: Idempotent reqId replay after phase==='ended' must return equal state, not throw
  const fullHands = [[C.makeCard(0, 0)], [C.makeCard(1, 0)], [C.makeCard(2, 0)], [C.makeCard(3, 0)]];
  const used2 = new Set(fullHands.flat());
  for (let c = 0; c < 52; c++) if (!used2.has(c)) fullHands[1 + (c % 3)].push(c);
  let ended = C.createGame({
    rules: Object.assign({}, C.RULES_PRESETS.taiwan, { lastCardChallenge: false }),
    initialHands: fullHands,
    firstTurn: 0
  });
  const finalAction = { type: 'play', seat: 0, claimedRank: 0, cards: [C.makeCard(0, 0)], reqId: 'win_req_1' };
  ended = C.applyAction(ended, finalAction);
  assert.equal(ended.phase, 'ended');
  const dupEnded = C.applyAction(ended, finalAction);
  assert.equal(JSON.stringify(dupEnded), JSON.stringify(ended));
  assert.throws(() => C.applyAction(ended, { type: 'pass', seat: 1, reqId: 'other_req' }));

  // #19 / #13: P2P spectator filter strips secrets even when publicOnly===true & without globalThis.MentalPoker
  const leakedSync = {
    type: 'state_sync',
    publicOnly: true,
    phase: 'playing',
    rules: C.RULES_PRESETS.taiwan,
    seed: 999,
    hands: [[0, 1]],
    initialHands: [[0, 1]],
    pile: [2, 3],
    burned: [4],
    myTruePlayedBySeat: [[1]],
    processedReqIds: ['r1'],
    proof: { secret: true },
    lastPlay: { seat: 0, rank: 0, count: 1, cards: [0] },
    log: [
      { type: 'play', seat: 0, rank: 0, count: 1, cards: [0] },
      { type: 'burn', seat: 0, count: 1, burnedCards: [4] }
    ],
    handCounts: [1, 1, 1, 1],
    knownOpponentCards: [[], [], [], []]
  };
  const safeSync = P2P.filterSpectatorMessage(leakedSync);
  assert.equal(safeSync.seed, undefined);
  assert.equal(safeSync.hands, undefined);
  assert.equal(safeSync.initialHands, undefined);
  assert.equal(safeSync.pile, undefined);
  assert.equal(safeSync.burned, undefined);
  assert.equal(safeSync.myTruePlayedBySeat, undefined);
  assert.equal(safeSync.processedReqIds, undefined);
  assert.equal(safeSync.proof, undefined);
  assert.equal(safeSync.lastPlay.cards, null);
  assert.equal(safeSync.log[0].cards, undefined);
  assert.equal(safeSync.log[1].burnedCards, undefined);
  assert.equal(P2P.filterSpectatorMessage({ type: 'mp_hand_private', cards: [1] }), null);
  assert.equal(P2P.filterSpectatorMessage({ type: 'mp_card_key', scope: 'private', d: 'ab' }), null);

  // Quick serialization symmetry sanity on helper reference
  Invariants.checkSerializationSymmetry(ended, JSON.stringify, JSON.parse);
}

runStressTest(adapter, {
  games: 1000,
  maxActionsPerGame: 650,
  baseSeed: 20261226,
  allowedStates: ['playing', 'final_challenge', 'seq_challenge', 'ended'],
  allowNegativeChips: false,
  maxHeapGrowthMB: 50,
  secretKeys: ['holeCards', 'hand', 'hands', 'initialHands', 'seed', 'deck', 'wall', 'stock', 'pile', 'burned', 'myTruePlayedBySeat', 'processedReqIds', 'proof'],
  label: 'cheat'
});

void lastCreatedState;
