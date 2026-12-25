// Gate 5: Mental Poker 257-bit SRA + Face-Down Bluff Verification + P2P Security Adversarial Tests
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const MP = createRequire(import.meta.url)('../mental-poker.js');
const P2P = createRequire(import.meta.url)('../p2p-net.js');
const C = createRequire(import.meta.url)('../cheat-core.js');

// 1. Prefix check (unique channel for Cheat)
assert.equal(P2P.PEER_PREFIX, 'taione-cht-');
assert.equal(P2P.MAX_SPECTATORS, 8);
assert.equal(P2P.RECONNECT_WINDOW_MS, 90000);

// 2. Full 4-player SRA round (13 each = 52 unique cards) & 3-player SRA round (18/17/17 = 52 unique)
for (const pids of [['S0', 'S1', 'S2', 'S3'], ['S0', 'S1', 'S2']]) {
  const proto = MP.runFullProtocol(pids, { deckSize: 52 });
  const dealt = proto.dealHands();
  const seen = new Set();
  const seatSlots = {};
  for (const pid of pids) {
    seatSlots[pid] = proto.plan.hands[pid].slice();
    for (const c of dealt[pid]) {
      assert.ok(!seen.has(c), 'Duplicate card dealt');
      seen.add(c);
    }
  }
  assert.equal(seen.size, 52);
  if (pids.length === 4) assert.deepEqual(pids.map(p => dealt[p].length), [13, 13, 13, 13]);
  if (pids.length === 3) assert.deepEqual(pids.map(p => dealt[p].length), [18, 17, 17]);

  // 3. Challenge reveal: release keys ONLY for 2 played slots -> verify without leaking other 50 slots!
  const challengedSlots = seatSlots['S0'].slice(0, 2);
  const rev = proto.revealChallengedSlots(challengedSlots);
  assert.deepEqual(rev.cards, dealt['S0'].slice(0, 2));
  const okRev = MP.verifyBluffChallengeReveal(proto.relockedDeck, rev.slots, rev.cards, rev.keysBySlot, pids);
  assert.equal(okRev.ok, true);

  // Tampered claimed card MUST fail challenge reveal verification!
  const forgedCards = [(rev.cards[0] + 1) % 52, rev.cards[1]];
  const badRev = MP.verifyBluffChallengeReveal(proto.relockedDeck, rev.slots, forgedCards, rev.keysBySlot, pids);
  assert.equal(badRev.ok, false, 'Forged challenge card must be rejected!');

  // Missing peer key MUST fail challenge reveal!
  const missingKey = structuredClone(rev.keysBySlot);
  delete missingKey[challengedSlots[0]][pids[1]];
  assert.equal(MP.verifyBluffChallengeReveal(proto.relockedDeck, rev.slots, rev.cards, missingKey, pids).ok, false);

  // 4. End-of-round full verifyBluffIntegrity (detects swapped card in reveal history!)
  const proof = proto.buildProofBundle();
  const fullCards = pids.flatMap(p => dealt[p]);
  assert.equal(MP.verifyBluffIntegrity(proof, seatSlots, [{ slots: rev.slots, cards: rev.cards }], fullCards).ok, true);
  assert.equal(MP.verifyBluffIntegrity(proof, seatSlots, [{ slots: rev.slots, cards: forgedCards }], fullCards).ok, false);
  // Tamper final deck partition (duplicate card)
  const dupDeck = fullCards.slice();
  dupDeck[0] = dupDeck[1];
  assert.equal(MP.verifyBluffIntegrity(proof, seatSlots, [], dupDeck).ok, false);
  // Tamper shuffle transcript
  const badProof = structuredClone(proof);
  const tmp = badProof.relockTranscript[1][0];
  badProof.relockTranscript[1][0] = badProof.relockTranscript[1][1];
  badProof.relockTranscript[1][1] = tmp;
  assert.equal(MP.verifyProofBundle(badProof).ok, false);
}

// 5. Key handover bundle on voluntary leave (valid range & rejects forged hex)
{
  const proto = MP.runFullProtocol(['S0', 'S1', 'S2', 'S3'], { deckSize: 52 });
  const slots = proto.plan.hands['S1'].slice(0, 4);
  const bundle = MP.exportRemainingKeys(proto.participants[1], slots);
  const cloneTarget = { deckSize: 52, cardKeys: proto.participants[1].cardKeys.map(() => ({ e: null, d: null })) };
  MP.importSeatKeys(cloneTarget, bundle);
  for (const s of slots) assert.equal(cloneTarget.cardKeys[s].d, proto.participants[1].cardKeys[s].d);
  assert.throws(() => MP.importSeatKeys(cloneTarget, { keys: { 0: 'ZZZZ' } }));
  assert.throws(() => MP.importSeatKeys(cloneTarget, { keys: { 99: 'abc123' } }));
}

// 6. Wire & spectator sanitization: NEVER leak hidden hands, keys, or unchallenged play cards!
{
  const playWire = P2P.sanitizeFaceDownPlayEnvelope({ type: 'game_action', seat: 1, action: 'play', claimedRank: 7, count: 2, cards: [10, 22] });
  assert.equal(playWire.cards, undefined, 'Unchallenged face-down play must strip cards on wire!');
  assert.equal(playWire.count, 2);
  assert.equal(playWire.claimedRank, 7);

  assert.equal(P2P.filterSpectatorMessage({ type: 'private_hand', cards: [1, 2] }), null);
  assert.equal(P2P.filterSpectatorMessage({ type: 'bluff_secret_cards', cards: [1, 2] }), null);
  assert.equal(P2P.filterSpectatorMessage({ type: 'mp_key_handover', keys: {} }), null);
  assert.equal(P2P.filterSpectatorMessage({ type: 'mp_card_key', scope: 'private', d: '123' }), null);
  assert.ok(P2P.filterSpectatorMessage({ type: 'mp_card_key', scope: 'public', d: '123' }) !== null);

  const specSync = P2P.filterSpectatorMessage({
    type: 'state_sync', publicOnly: false,
    hands: [[1]], pile: [2], myHand: [3], secretCards: [4], burned: [5],
    handCounts: 'corrupt', knownOpponentCards: null
  });
  assert.equal(specSync.hands, undefined);
  assert.equal(specSync.pile, undefined);
  assert.equal(specSync.secretCards, undefined);
  assert.equal(specSync.burned, undefined);
  assert.deepEqual(specSync.handCounts, []);
  assert.deepEqual(specSync.knownOpponentCards, []);
}

// 7. Quick core gameplay smoke under SRA hands
{
  const proto = MP.runFullProtocol(['S0', 'S1', 'S2', 'S3'], { deckSize: 52 });
  const dealt = proto.dealHands();
  const st = C.createGame({ rules: C.RULES_PRESETS.taiwan, initialHands: ['S0', 'S1', 'S2', 'S3'].map(p => dealt[p]) });
  assert.equal(C.verifyConservation(st), true);
}

console.log('PASS crypto-p2p: 4P/3P SRA=OK, single-hand bluff reveal=OK, tamper/swap rejection=OK, key handover=OK, zero-leak wire & spectator=OK');
