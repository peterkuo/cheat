/*
 * Cheat (Bluff / I Doubt It / 吹牛) — pure deterministic rule engine.
 * Works identically in Node.js (tests / calibration) and Browser (zero deps).
 * Card ID: 0..51 (suit = (id/13)|0, face = id%13, 0=A, 1=2, ..., 12=K).
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const SUIT_CODES = ['C', 'D', 'H', 'S'];
  const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'];
  const FACE_LABELS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const DECK_SIZE = 52;
  const MAX_ACTIONS_PER_ROUND = 600;

  function suitOf(id) { return (id / 13) | 0; }
  function faceOf(id) { return id % 13; }
  function makeCard(suit, face) { return suit * 13 + face; }
  function cleanZero(n) { return n === 0 ? 0 : n; }

  function cardCode(id) {
    if (id < 0 || id >= DECK_SIZE) return '??';
    return SUIT_CODES[suitOf(id)] + FACE_LABELS[faceOf(id)];
  }

  function cardLabel(id) {
    if (id < 0 || id >= DECK_SIZE) return '?';
    return SUIT_SYMBOLS[suitOf(id)] + FACE_LABELS[faceOf(id)];
  }

  function rankLabel(rank) {
    return FACE_LABELS[((rank % 13) + 13) % 13];
  }

  function parseCard(str) {
    if (typeof str !== 'string') return -1;
    const s = str.trim().toUpperCase().replace('♣', 'C').replace('♦', 'D').replace('♥', 'H').replace('♠', 'S');
    if (s.length < 2) return -1;
    const sc = SUIT_CODES.indexOf(s[0]);
    if (sc !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(1));
      if (f !== -1) return makeCard(sc, f);
    }
    const scEnd = SUIT_CODES.indexOf(s[s.length - 1]);
    if (scEnd !== -1) {
      const f = FACE_LABELS.indexOf(s.slice(0, -1));
      if (f !== -1) return makeCard(scEnd, f);
    }
    return -1;
  }

  const RULES_PRESETS = {
    taiwan: {
      preset: 'taiwan',
      playerCount: 4,
      mode: 'free',
      maxPlayCount: 4,
      autoDiscardQuads: false,
      lastCardChallenge: true,
      burnVisibility: 'secret'
    },
    sequential: {
      preset: 'sequential',
      playerCount: 4,
      mode: 'sequential',
      maxPlayCount: 4,
      autoDiscardQuads: false,
      lastCardChallenge: true,
      burnVisibility: 'secret'
    },
    three: {
      preset: 'three',
      playerCount: 3,
      mode: 'free',
      maxPlayCount: 4,
      autoDiscardQuads: false,
      lastCardChallenge: true,
      burnVisibility: 'secret'
    }
  };

  function normalizeRules(input) {
    const srcObj = input && typeof input === 'object' ? input : {};
    const basePreset = RULES_PRESETS[srcObj.preset] ? srcObj.preset : 'taiwan';
    const base = RULES_PRESETS[basePreset];
    const pc = Number(srcObj.playerCount) === 3 ? 3 : (Number(srcObj.playerCount) === 4 ? 4 : base.playerCount);
    const mode = srcObj.mode === 'sequential' ? 'sequential' : (srcObj.mode === 'free' ? 'free' : base.mode);
    const maxPlayCount = Number(srcObj.maxPlayCount) === 3 ? 3 : (Number(srcObj.maxPlayCount) === 4 ? 4 : base.maxPlayCount);
    const burnVisibility = srcObj.burnVisibility === 'public' ? 'public' : (srcObj.burnVisibility === 'secret' ? 'secret' : base.burnVisibility);
    const autoDiscardQuads = srcObj.autoDiscardQuads !== undefined ? Boolean(srcObj.autoDiscardQuads) : base.autoDiscardQuads;
    const lastCardChallenge = srcObj.lastCardChallenge !== undefined ? Boolean(srcObj.lastCardChallenge) : base.lastCardChallenge;
    return { preset: basePreset, playerCount: pc, mode, maxPlayCount, autoDiscardQuads, lastCardChallenge, burnVisibility };
  }

  function ruleSummaryTag(rules) {
    const r = normalizeRules(rules);
    const modeTxt = r.mode === 'sequential' ? 'A→K' : 'Free';
    const quadTxt = r.autoDiscardQuads ? ' · -4K' : '';
    const lcTxt = r.lastCardChallenge ? '' : ' · FastWin';
    return `${r.playerCount}P · ${modeTxt} · ≤${r.maxPlayCount}${quadTxt}${lcTxt}`;
  }

  function mulberry32(seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffleDeck(seed) {
    const rng = mulberry32(seed);
    const deck = new Array(DECK_SIZE);
    for (let i = 0; i < DECK_SIZE; i++) deck[i] = i;
    for (let i = DECK_SIZE - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0;
      const tmp = deck[i]; deck[i] = deck[j]; deck[j] = tmp;
    }
    return deck;
  }

  function sortHand(hand, bySuit) {
    const arr = hand.slice();
    arr.sort((a, b) => {
      if (bySuit) {
        const sd = suitOf(a) - suitOf(b);
        if (sd !== 0) return sd;
        return faceOf(a) - faceOf(b);
      }
      const fd = faceOf(a) - faceOf(b);
      if (fd !== 0) return fd;
      return suitOf(a) - suitOf(b);
    });
    return arr;
  }

  // Deal 52 cards evenly: 4P -> 13/13/13/13; 3P -> 18/17/17 starting from dealer
  function dealFromOrder(deck, playerCount, dealer) {
    const hands = Array.from({ length: playerCount }, () => []);
    for (let i = 0; i < DECK_SIZE; i++) {
      hands[(dealer + i) % playerCount].push(deck[i]);
    }
    for (let s = 0; s < playerCount; s++) hands[s] = sortHand(hands[s], false);
    return hands;
  }

  function handCountOf(state, seat) {
    if (Array.isArray(state.handCounts) && typeof state.handCounts[seat] === 'number') {
      return state.handCounts[seat];
    }
    return Array.isArray(state.hands && state.hands[seat]) ? state.hands[seat].length : 0;
  }

  function cloneState(st) {
    const n = st.rules.playerCount;
    const hands = new Array(n);
    const initialHands = new Array(n);
    const knownOpponentCards = new Array(n);
    const myTruePlayedBySeat = new Array(n);
    const bluffStats = new Array(n);
    for (let s = 0; s < n; s++) {
      hands[s] = st.hands[s].slice();
      initialHands[s] = st.initialHands[s].slice();
      knownOpponentCards[s] = st.knownOpponentCards[s].slice();
      myTruePlayedBySeat[s] = st.myTruePlayedBySeat[s].slice();
      const bs = st.bluffStats[s];
      bluffStats[s] = {
        callsMade: bs.callsMade,
        callsRight: bs.callsRight,
        playsRevealed: bs.playsRevealed,
        bluffsCaught: bs.bluffsCaught,
        honestCaught: bs.honestCaught
      };
    }
    const lastPlay = st.lastPlay ? {
      seat: st.lastPlay.seat,
      rank: st.lastPlay.rank,
      count: st.lastPlay.count,
      cards: Array.isArray(st.lastPlay.cards) ? st.lastPlay.cards.slice() : null,
      isLastCards: Boolean(st.lastPlay.isLastCards),
      turnNo: st.lastPlay.turnNo
    } : null;
    const lastReveal = st.lastReveal ? {
      challenger: st.lastReveal.challenger,
      target: st.lastReveal.target,
      rank: st.lastReveal.rank,
      count: st.lastReveal.count,
      cards: st.lastReveal.cards.slice(),
      isBluff: st.lastReveal.isBluff,
      loser: st.lastReveal.loser,
      pileSize: st.lastReveal.pileSize,
      wasFinal: Boolean(st.lastReveal.wasFinal),
      turnNo: st.lastReveal.turnNo
    } : null;
    const roundClaims = st.roundClaims.map(c => ({ seat: c.seat, rank: c.rank, count: c.count, turnNo: c.turnNo }));
    const autoDiscarded = st.autoDiscarded.map(q => ({ seat: q.seat, rank: q.rank, cards: q.cards.slice(), turnNo: q.turnNo }));
    const log = st.log.map(ev => {
      const copy = Object.assign({}, ev);
      if (Array.isArray(ev.cards)) copy.cards = ev.cards.slice();
      if (Array.isArray(ev.burnedCards)) copy.burnedCards = ev.burnedCards.slice();
      return copy;
    });
    return {
      rules: Object.assign({}, st.rules),
      seed: st.seed,
      dealer: st.dealer,
      turn: st.turn,
      phase: st.phase, // 'playing' | 'final_challenge' | 'seq_challenge' | 'ended'
      winner: st.winner,
      endReason: st.endReason,
      currentRank: st.currentRank, // null on free lead; 0..12 during round
      nextRank: st.nextRank,       // sequential mode pointer (0..12)
      turnNo: st.turnNo,
      hands,
      initialHands,
      handCounts: st.handCounts.slice(),
      pile: st.pile.slice(),
      burned: st.burned.slice(),
      burnedCount: st.burnedCount,
      autoDiscarded,
      autoDiscardedCards: st.autoDiscardedCards.slice(),
      passedSeats: st.passedSeats.slice(),
      challengeQueue: st.challengeQueue.slice(),
      lastPlay,
      lastReveal,
      roundClaims,
      knownOpponentCards,
      playedSinceSeen: st.playedSinceSeen.slice(),
      myTruePlayedBySeat,
      bluffStats,
      scores: st.scores.slice(),
      log,
      challengeReturnTurn: st.challengeReturnTurn,
      challengeReturnRank: st.challengeReturnRank,
      seq: Number.isInteger(st.seq) ? st.seq : 0,
      roundNo: Number.isInteger(st.roundNo) ? st.roundNo : 1,
      controllerEpoch: Number.isInteger(st.controllerEpoch) ? st.controllerEpoch : 0,
      processedReqIds: Array.isArray(st.processedReqIds) ? st.processedReqIds.slice() : []
    };
  }

  function makeEmptyBluffStats() {
    return { callsMade: 0, callsRight: 0, playsRevealed: 0, bluffsCaught: 0, honestCaught: 0 };
  }

  function removeKnownCard(st, seat, cardId) {
    const arr = st.knownOpponentCards[seat];
    const idx = arr.indexOf(cardId);
    if (idx !== -1) arr.splice(idx, 1);
  }

  function discardQuadsForSeat(st, seat) {
    if (!st.rules.autoDiscardQuads) return [];
    const removed = [];
    const counts = new Array(13).fill(0);
    for (const c of st.hands[seat]) counts[faceOf(c)]++;
    for (let r = 0; r < 13; r++) {
      if (counts[r] === 4) {
        const quad = st.hands[seat].filter(c => faceOf(c) === r);
        st.hands[seat] = st.hands[seat].filter(c => faceOf(c) !== r);
        st.handCounts[seat] = st.hands[seat].length;
        for (const c of quad) {
          st.autoDiscardedCards.push(c);
          removeKnownCard(st, seat, c);
        }
        st.autoDiscarded.push({ seat, rank: r, cards: quad, turnNo: st.turnNo });
        st.log.push({ type: 'quad_discard', seat, rank: r, cards: quad.slice(), turnNo: st.turnNo });
        removed.push(r);
      }
    }
    return removed;
  }

  function applyScoresForWinner(st, winner) {
    const n = st.rules.playerCount;
    st.scores = new Array(n).fill(0);
    if (winner < 0 || winner >= n) return;
    for (let s = 0; s < n; s++) {
      st.scores[s] = cleanZero(s === winner ? (n - 1) * 10 : -10);
    }
  }

  function createGame(opts) {
    const o = opts || {};
    const rules = normalizeRules(o.rules);
    const n = rules.playerCount;
    const seed = Number.isFinite(o.seed) ? (o.seed >>> 0) : 20261225;
    const dealer = Number.isInteger(o.dealer) ? ((o.dealer % n) + n) % n : 0;
    const hands = Array.isArray(o.initialHands)
      ? o.initialHands.map(h => sortHand(h, false))
      : dealFromOrder(shuffleDeck(seed), n, dealer);

    const st = {
      rules,
      seed,
      dealer,
      turn: Number.isInteger(o.firstTurn) ? ((o.firstTurn % n) + n) % n : dealer,
      phase: 'playing',
      winner: -1,
      endReason: '',
      currentRank: rules.mode === 'sequential' ? (Number.isInteger(o.currentRank) ? o.currentRank : 0) : (Number.isInteger(o.currentRank) ? o.currentRank : null),
      nextRank: Number.isInteger(o.nextRank) ? ((o.nextRank % 13) + 13) % 13 : 0,
      turnNo: 0,
      hands,
      initialHands: hands.map(h => h.slice()),
      handCounts: hands.map(h => h.length),
      pile: [],
      burned: [],
      burnedCount: 0,
      autoDiscarded: [],
      autoDiscardedCards: [],
      passedSeats: [],
      challengeQueue: [],
      lastPlay: null,
      lastReveal: null,
      roundClaims: [],
      knownOpponentCards: Array.from({ length: n }, () => []),
      playedSinceSeen: new Array(n).fill(0),
      myTruePlayedBySeat: Array.from({ length: n }, () => new Array(13).fill(0)),
      bluffStats: Array.from({ length: n }, makeEmptyBluffStats),
      scores: new Array(n).fill(0),
      log: [],
      challengeReturnTurn: 0,
      challengeReturnRank: null,
      seq: 0,
      roundNo: Number.isInteger(o.roundNo) ? o.roundNo : 1,
      controllerEpoch: Number.isInteger(o.controllerEpoch) ? o.controllerEpoch : 0,
      processedReqIds: []
    };

    if (rules.autoDiscardQuads) {
      for (let s = 0; s < n; s++) discardQuadsForSeat(st, s);
      // Check instant win if quad discard emptied a hand
      for (let s = 0; s < n; s++) {
        if (st.hands[s].length === 0) {
          st.phase = 'ended';
          st.winner = s;
          st.endReason = 'quad_empty';
          applyScoresForWinner(st, s);
          break;
        }
      }
    }
    return st;
  }

  function activeSeatForState(st) {
    if (st.phase === 'ended') return -1;
    if (st.phase === 'final_challenge' || st.phase === 'seq_challenge') {
      return st.challengeQueue.length ? st.challengeQueue[0] : -1;
    }
    return st.turn;
  }

  function nextUnpassedSeat(st, fromSeat) {
    const n = st.rules.playerCount;
    for (let step = 1; step <= n; step++) {
      const s = (fromSeat + step) % n;
      if (st.passedSeats.indexOf(s) === -1) return s;
    }
    return fromSeat;
  }

  function isPlayBluff(cards, claimedRank) {
    for (let i = 0; i < cards.length; i++) {
      if (faceOf(cards[i]) !== claimedRank) return true;
    }
    return false;
  }

  function buildChallengeQueue(n, actorSeat) {
    const q = [];
    for (let step = 1; step < n; step++) {
      q.push((actorSeat + step) % n);
    }
    return q;
  }

  function clearRoundCounters(st) {
    st.passedSeats = [];
    st.roundClaims = [];
    for (let s = 0; s < st.rules.playerCount; s++) {
      st.myTruePlayedBySeat[s].fill(0);
    }
  }

  function burnPile(st, leaderSeat) {
    const count = st.pile.length;
    const burnedCards = st.pile.slice();
    if (count > 0) {
      for (const c of burnedCards) st.burned.push(c);
      st.burnedCount += count;
      st.pile = [];
    }
    const ev = { type: 'burn', seat: leaderSeat, count, turnNo: st.turnNo };
    if (st.rules.burnVisibility === 'public') ev.burnedCards = burnedCards;
    st.log.push(ev);
    st.lastPlay = null;
    st.currentRank = null;
    clearRoundCounters(st);
    st.turn = leaderSeat;
    st.phase = 'playing';
  }

  function resolveChallenge(st, challengerSeat) {
    const lp = st.lastPlay;
    if (!lp || !Array.isArray(lp.cards)) throw new Error('No last play to challenge');
    const target = lp.seat;
    const cards = lp.cards.slice();
    const isBluff = isPlayBluff(cards, lp.rank);
    const pileSize = st.pile.length;
    const loser = isBluff ? target : challengerSeat;
    const wasFinal = Boolean(lp.isLastCards);

    // Update public bluff stats
    st.bluffStats[challengerSeat].callsMade++;
    st.bluffStats[target].playsRevealed++;
    if (isBluff) {
      st.bluffStats[challengerSeat].callsRight++;
      st.bluffStats[target].bluffsCaught++;
    } else {
      st.bluffStats[target].honestCaught++;
    }

    // Remove revealed cards from all seats' knownOpponentCards before re-adding to loser
    for (const c of cards) {
      for (let s = 0; s < st.rules.playerCount; s++) removeKnownCard(st, s, c);
    }

    // Transfer entire discard pile to loser
    const taken = st.pile.slice();
    st.pile = [];
    for (const c of taken) st.hands[loser].push(c);
    st.hands[loser] = sortHand(st.hands[loser], false);
    st.handCounts[loser] = st.hands[loser].length;

    // Fair public memory: ONLY the newly revealed cards are known to enter loser's hand!
    // Reset playedSinceSeen[loser] ONLY if loser had no prior unrevealed plays on top of prior known set:
    // Actually we replace stale known set with the exact freshly revealed cards when playedSinceSeen > 0
    // so certain-card logic never falsely accuses based on old played-away cards.
    if (st.playedSinceSeen[loser] > 0) {
      st.knownOpponentCards[loser] = [];
    }
    for (const c of cards) {
      if (st.knownOpponentCards[loser].indexOf(c) === -1) st.knownOpponentCards[loser].push(c);
    }
    st.playedSinceSeen[loser] = 0;

    st.lastReveal = {
      challenger: challengerSeat,
      target,
      rank: lp.rank,
      count: lp.count,
      cards: cards.slice(),
      isBluff,
      loser,
      pileSize,
      wasFinal,
      turnNo: st.turnNo
    };
    st.log.push({
      type: 'challenge',
      seat: challengerSeat,
      target,
      rank: lp.rank,
      count: lp.count,
      cards: cards.slice(),
      isBluff,
      loser,
      pileSize,
      wasFinal,
      turnNo: st.turnNo
    });

    st.lastPlay = null;
    st.challengeQueue = [];
    clearRoundCounters(st);

    // Optional auto-discard 4-of-a-kind after picking up pile
    discardQuadsForSeat(st, loser);

    // If honest last-card play was wrongly challenged -> target wins immediately!
    if (!isBluff && st.hands[target].length === 0) {
      st.phase = 'ended';
      st.winner = target;
      st.endReason = 'empty_after_verified_challenge';
      applyScoresForWinner(st, target);
      return;
    }

    // If auto-discard emptied loser's hand -> loser wins
    if (st.hands[loser].length === 0) {
      st.phase = 'ended';
      st.winner = loser;
      st.endReason = 'quad_empty';
      applyScoresForWinner(st, loser);
      return;
    }

    if (st.rules.mode === 'sequential') {
      const nextR = (lp.rank + 1) % 13;
      st.nextRank = nextR;
      st.currentRank = nextR;
      st.turn = isBluff ? challengerSeat : (target + 1) % st.rules.playerCount;
    } else {
      st.currentRank = null;
      st.turn = isBluff ? challengerSeat : target;
    }
    st.phase = 'playing';
  }

  function applyAction(state, action) {
    if (!action || typeof action !== 'object') throw new Error('Invalid action');

    // Idempotency, stale-seq, and controllerEpoch guards MUST run before phase==='ended'
    if (typeof action.reqId === 'string' && action.reqId.length > 0 &&
        Array.isArray(state.processedReqIds) && state.processedReqIds.indexOf(action.reqId) !== -1) {
      return cloneState(state);
    }
    if (typeof action.seq === 'number' && Number.isInteger(action.seq) && action.seq < (state.seq || 0)) {
      return cloneState(state);
    }
    if (typeof action.controllerEpoch === 'number' && Number.isInteger(action.controllerEpoch) &&
        action.controllerEpoch !== (state.controllerEpoch || 0)) {
      return cloneState(state);
    }

    const st = cloneState(state);
    if (st.phase === 'ended') throw new Error('Game already ended');

    const active = activeSeatForState(st);
    const seat = action.seat !== undefined ? action.seat : active;
    if (seat !== active) throw new Error('Not seat ' + seat + ' turn (expected ' + active + ')');

    st.seq = (st.seq || 0) + 1;
    if (typeof action.reqId === 'string' && action.reqId.length > 0) {
      st.processedReqIds.push(action.reqId);
      if (st.processedReqIds.length > 128) st.processedReqIds = st.processedReqIds.slice(-128);
    }

    st.turnNo++;
    if (st.turnNo > MAX_ACTIONS_PER_ROUND) {
      st.phase = 'ended';
      st.winner = -1;
      st.endReason = 'turn_limit';
      st.challengeQueue = [];
      applyScoresForWinner(st, -1);
      return st;
    }

    if (st.phase === 'final_challenge' || st.phase === 'seq_challenge') {
      if (action.type === 'call') {
        resolveChallenge(st, seat);
        return st;
      }
      if (action.type === 'no_call') {
        st.log.push({ type: 'no_call', seat, turnNo: st.turnNo });
        st.challengeQueue.shift();
        if (st.challengeQueue.length === 0) {
          const lp = st.lastPlay;
          if (st.hands[lp.seat].length === 0) {
            st.phase = 'ended';
            st.winner = lp.seat;
            st.endReason = 'empty_unchallenged';
            applyScoresForWinner(st, lp.seat);
          } else if (st.rules.mode === 'sequential') {
            const nextR = (lp.rank + 1) % 13;
            st.nextRank = nextR;
            st.currentRank = nextR;
            st.turn = (lp.seat + 1) % st.rules.playerCount;
            st.phase = 'playing';
          }
        }
        return st;
      }
      throw new Error('Expected call or no_call during ' + st.phase);
    }

    // Normal playing phase
    if (action.type === 'call') {
      if (st.rules.mode !== 'free' || !st.lastPlay) throw new Error('Cannot call bluff now');
      resolveChallenge(st, seat);
      return st;
    }

    if (action.type === 'pass') {
      if (st.rules.mode !== 'free' || !st.lastPlay) throw new Error('Cannot pass now');
      if (st.passedSeats.indexOf(seat) === -1) st.passedSeats.push(seat);
      st.log.push({ type: 'pass', seat, turnNo: st.turnNo });
      if (st.passedSeats.length >= st.rules.playerCount - 1) {
        burnPile(st, st.lastPlay.seat);
      } else {
        let nxt = nextUnpassedSeat(st, seat);
        if (nxt === st.lastPlay.seat) {
          burnPile(st, st.lastPlay.seat);
        } else {
          st.turn = nxt;
        }
      }
      return st;
    }

    if (action.type === 'play') {
      const cards = Array.isArray(action.cards) ? action.cards.slice() : [];
      const maxC = Math.min(st.rules.maxPlayCount, st.hands[seat].length);
      if (cards.length < 1 || cards.length > maxC) {
        throw new Error('Invalid play card count: ' + cards.length);
      }
      const uniq = new Set(cards);
      if (uniq.size !== cards.length) throw new Error('Duplicate cards in play');
      for (const c of cards) {
        if (st.hands[seat].indexOf(c) === -1) throw new Error('Card not in hand: ' + c);
      }

      let claimedRank;
      if (st.rules.mode === 'sequential') {
        claimedRank = st.nextRank;
      } else if (st.lastPlay !== null) {
        claimedRank = st.currentRank;
      } else {
        claimedRank = action.claimedRank;
        if (typeof claimedRank !== 'number' || !Number.isInteger(claimedRank) || claimedRank < 0 || claimedRank > 12) {
          throw new Error('Invalid claimed rank: ' + action.claimedRank);
        }
      }

      // Remove from hand, place onto discard pile face-down
      st.hands[seat] = st.hands[seat].filter(c => !uniq.has(c));
      st.handCounts[seat] = st.hands[seat].length;
      for (const c of cards) st.pile.push(c);

      // Record player's own true plays in current unburned pile (for fair self-counting only!)
      for (const c of cards) {
        if (faceOf(c) === claimedRank) st.myTruePlayedBySeat[seat][claimedRank]++;
      }
      st.playedSinceSeen[seat] += cards.length;
      if (st.handCounts[seat] === 0) {
        st.knownOpponentCards[seat] = [];
      }

      const isLastCards = st.handCounts[seat] === 0;
      const isLead = st.lastPlay === null;
      if (st.rules.mode === 'free') st.currentRank = claimedRank;
      else st.currentRank = claimedRank;

      st.lastPlay = {
        seat,
        rank: claimedRank,
        count: cards.length,
        cards: cards.slice(),
        isLastCards,
        turnNo: st.turnNo
      };
      st.lastReveal = null;
      st.roundClaims.push({ seat, rank: claimedRank, count: cards.length, turnNo: st.turnNo });
      st.log.push({
        type: 'play',
        seat,
        rank: claimedRank,
        count: cards.length,
        cards: cards.slice(), // kept ONLY in authoritative state / record export; stripped from visibleState & wire!
        isLead,
        isLastCards,
        turnNo: st.turnNo
      });

      if (isLastCards) {
        if (st.rules.lastCardChallenge) {
          st.phase = st.rules.mode === 'sequential' ? 'seq_challenge' : 'final_challenge';
          st.challengeQueue = buildChallengeQueue(st.rules.playerCount, seat);
        } else {
          st.phase = 'ended';
          st.winner = seat;
          st.endReason = 'empty_fast_win';
          applyScoresForWinner(st, seat);
        }
        return st;
      }

      if (st.rules.mode === 'sequential') {
        st.phase = 'seq_challenge';
        st.challengeQueue = buildChallengeQueue(st.rules.playerCount, seat);
        return st;
      }

      // Free mode advance to next unpassed seat
      let nxt = nextUnpassedSeat(st, seat);
      if (nxt === seat) {
        burnPile(st, seat);
      } else {
        st.turn = nxt;
      }
      return st;
    }

    throw new Error('Unknown action type: ' + action.type);
  }

  // Strictly filtered fair view for a single player (or spectator when seat === -1).
  // ZERO leakage of other players' hidden hands, unburned pile cards, or unchallenged lastPlay cards!
  function visibleStateFor(state, viewerSeat) {
    const n = state.rules.playerCount;
    const isViewer = Number.isInteger(viewerSeat) && viewerSeat >= 0 && viewerSeat < n;
    const isEnded = state.phase === 'ended';

    const hands = new Array(n);
    const handCounts = new Array(n);
    const knownOpponentCards = new Array(n);
    for (let s = 0; s < n; s++) {
      handCounts[s] = handCountOf(state, s);
      hands[s] = (isEnded || (isViewer && s === viewerSeat)) ? state.hands[s].slice() : [];
      knownOpponentCards[s] = (isViewer && s === viewerSeat) ? [] : state.knownOpponentCards[s].slice();
    }

    const lastPlay = state.lastPlay ? {
      seat: state.lastPlay.seat,
      rank: state.lastPlay.rank,
      count: state.lastPlay.count,
      cards: isEnded && state.lastPlay.cards ? state.lastPlay.cards.slice() : null,
      isLastCards: Boolean(state.lastPlay.isLastCards),
      turnNo: state.lastPlay.turnNo
    } : null;

    const myTruePlayedInPile = isViewer ? state.myTruePlayedBySeat[viewerSeat].slice() : new Array(13).fill(0);

    // Public claim count totals across the current unburned pile (by claimed rank)
    const claimedCountsByRank = new Array(13).fill(0);
    for (const c of state.roundClaims) claimedCountsByRank[c.rank] += c.count;

    // Public burned cards (ONLY revealed when burnVisibility === 'public' or round ended)
    const publicBurned = (state.rules.burnVisibility === 'public' || isEnded) ? state.burned.slice() : [];

    // Public log (strip face-down card IDs unless round ended!)
    const safeLog = state.log.map(ev => {
      if (ev.type === 'play' && !isEnded) {
        return {
          type: 'play',
          seat: ev.seat,
          rank: ev.rank,
          count: ev.count,
          isLead: Boolean(ev.isLead),
          isLastCards: Boolean(ev.isLastCards),
          turnNo: ev.turnNo
        };
      }
      if (ev.type === 'burn' && !isEnded && state.rules.burnVisibility !== 'public') {
        return { type: 'burn', seat: ev.seat, count: ev.count, turnNo: ev.turnNo };
      }
      const copy = Object.assign({}, ev);
      if (Array.isArray(ev.cards)) copy.cards = ev.cards.slice();
      if (Array.isArray(ev.burnedCards)) copy.burnedCards = ev.burnedCards.slice();
      return copy;
    });

    return {
      rules: Object.assign({}, state.rules),
      viewerSeat: isViewer ? viewerSeat : -1,
      activeSeat: activeSeatForState(state),
      turn: state.turn,
      phase: state.phase,
      winner: state.winner,
      endReason: state.endReason,
      currentRank: state.currentRank,
      nextRank: state.nextRank,
      turnNo: state.turnNo,
      hands,
      handCounts,
      pileCount: state.pile.length,
      burnedCount: state.burnedCount,
      publicBurned,
      autoDiscarded: state.autoDiscarded.map(q => ({ seat: q.seat, rank: q.rank, cards: q.cards.slice(), turnNo: q.turnNo })),
      autoDiscardedCards: state.autoDiscardedCards.slice(),
      passedSeats: state.passedSeats.slice(),
      challengeQueue: state.challengeQueue.slice(),
      lastPlay,
      lastReveal: state.lastReveal ? Object.assign({}, state.lastReveal, { cards: state.lastReveal.cards.slice() }) : null,
      roundClaims: state.roundClaims.map(c => ({ seat: c.seat, rank: c.rank, count: c.count, turnNo: c.turnNo })),
      claimedCountsByRank,
      knownOpponentCards,
      playedSinceSeen: state.playedSinceSeen.slice(),
      myTruePlayedInPile,
      bluffStats: state.bluffStats.map(b => Object.assign({}, b)),
      scores: state.scores.slice(),
      log: safeLog,
      seq: Number.isInteger(state.seq) ? state.seq : 0,
      roundNo: Number.isInteger(state.roundNo) ? state.roundNo : 1,
      controllerEpoch: Number.isInteger(state.controllerEpoch) ? state.controllerEpoch : 0
    };
  }

  // Returns exact guaranteed cards of `rank` that are NOT available to `targetSeat` in the challenged play.
  // 100% mathematically sound (ZERO false positives!).
  function countGuaranteedMissingForTarget(vis, targetSeat, rank) {
    const myHand = vis.viewerSeat >= 0 ? (vis.hands[vis.viewerSeat] || []) : [];
    let myCount = 0;
    for (let i = 0; i < myHand.length; i++) if (faceOf(myHand[i]) === rank) myCount++;

    let discarded = 0;
    const seenIds = new Set();
    for (const c of vis.autoDiscardedCards || []) {
      if (faceOf(c) === rank && !seenIds.has(c)) { discarded++; seenIds.add(c); }
    }
    for (const c of vis.publicBurned || []) {
      if (faceOf(c) === rank && !seenIds.has(c)) { discarded++; seenIds.add(c); }
    }

    // Own true cards currently sitting in the unburned pile (viewer !== targetSeat!)
    let myTrueInPile = 0;
    if (vis.viewerSeat !== targetSeat && Array.isArray(vis.myTruePlayedInPile)) {
      myTrueInPile = vis.myTruePlayedInPile[rank] || 0;
    }

    // Cards definitely sitting in a THIRD player's hand (playedSinceSeen === 0 since reveal!)
    let otherKnown = 0;
    const n = vis.rules.playerCount;
    for (let s = 0; s < n; s++) {
      if (s === vis.viewerSeat || s === targetSeat) continue;
      if ((vis.playedSinceSeen[s] || 0) === 0) {
        for (const c of vis.knownOpponentCards[s] || []) {
          if (faceOf(c) === rank && !seenIds.has(c)) { otherKnown++; seenIds.add(c); }
        }
      }
    }

    return {
      myCount,
      discarded,
      myTrueInPile,
      otherKnown,
      total: myCount + discarded + myTrueInPile + otherKnown
    };
  }

  // How many cards of `rank` are CERTAINLY held by `targetSeat` right now (or just played by them!)
  function countKnownTargetCardsOfRank(vis, targetSeat, rank) {
    if (!vis.knownOpponentCards || !Array.isArray(vis.knownOpponentCards[targetSeat])) return 0;
    // Note: if target played right after swallowing (playedSinceSeen === lastPlay.count),
    // those known cards are either in hand or inside lastPlay itself — valid evidence of honesty!
    const pss = vis.playedSinceSeen[targetSeat] || 0;
    const lastCount = (vis.lastPlay && vis.lastPlay.seat === targetSeat) ? vis.lastPlay.count : 0;
    if (pss <= lastCount) {
      let k = 0;
      for (const c of vis.knownOpponentCards[targetSeat]) if (faceOf(c) === rank) k++;
      return k;
    }
    return 0;
  }

  function isGuaranteedBluff(vis, lastPlay) {
    if (!lastPlay) return false;
    const miss = countGuaranteedMissingForTarget(vis, lastPlay.seat, lastPlay.rank);
    return miss.total + lastPlay.count > 4;
  }

  // Conservation invariant check (all 52 cards accounted for, zero duplicates)
  function verifyConservation(st) {
    const all = [];
    for (let s = 0; s < st.rules.playerCount; s++) {
      for (const c of st.hands[s]) all.push(c);
    }
    for (const c of st.pile) all.push(c);
    for (const c of st.burned) all.push(c);
    for (const c of st.autoDiscardedCards) all.push(c);
    if (all.length !== DECK_SIZE) return false;
    const set = new Set(all);
    if (set.size !== DECK_SIZE) return false;
    for (let c = 0; c < DECK_SIZE; c++) if (!set.has(c)) return false;
    return true;
  }

  // Legal action descriptors (high-level check for UI & tests)
  function canCallNow(vis) {
    if (vis.phase === 'final_challenge' || vis.phase === 'seq_challenge') {
      return vis.viewerSeat === vis.activeSeat && Boolean(vis.lastPlay);
    }
    return vis.phase === 'playing' && vis.rules.mode === 'free' && vis.viewerSeat === vis.activeSeat && Boolean(vis.lastPlay);
  }

  function canPassNow(vis) {
    return vis.phase === 'playing' && vis.rules.mode === 'free' && vis.viewerSeat === vis.activeSeat && Boolean(vis.lastPlay);
  }

  function canPlayNow(vis) {
    return vis.phase === 'playing' && vis.viewerSeat === vis.activeSeat && handCountOf(vis, vis.viewerSeat) > 0;
  }

  // ---- Record codec: CHEAT-RECORD v1 ----
  function encodeRecord(state, meta) {
    const m = meta || {};
    const payload = {
      v: 1,
      rules: normalizeRules(state.rules),
      seed: state.seed,
      dealer: state.dealer,
      firstTurn: m.firstTurn !== undefined ? m.firstTurn : state.dealer,
      initialMatchScores: Array.isArray(m.initialMatchScores)
        ? m.initialMatchScores.map(cleanZero)
        : new Array(state.rules.playerCount).fill(0),
      initialHands: state.initialHands.map(h => h.map(cardCode)),
      actions: state.log
        .filter(ev => ev.type === 'play' || ev.type === 'pass' || ev.type === 'challenge' || ev.type === 'no_call')
        .map(ev => {
          if (ev.type === 'play') {
            return { t: 'p', s: ev.seat, r: ev.rank, c: ev.cards.map(cardCode) };
          }
          if (ev.type === 'pass') return { t: 'x', s: ev.seat };
          if (ev.type === 'challenge') return { t: 'b', s: ev.seat };
          return { t: 'n', s: ev.seat };
        })
    };
    return 'CHEAT-RECORD v1\n' + JSON.stringify(payload);
  }

  function decodeRecord(text) {
    if (typeof text !== 'string') throw new Error('Empty record');
    const trimmed = text.trim();
    const lines = trimmed.split(/\r?\n/);
    if (lines[0].trim() !== 'CHEAT-RECORD v1') throw new Error('Invalid header (expected CHEAT-RECORD v1)');
    let raw;
    try {
      raw = JSON.parse(lines.slice(1).join('\n'));
    } catch {
      throw new Error('Malformed JSON payload in record');
    }
    if (!raw || raw.v !== 1) throw new Error('Unsupported record version');
    const rules = normalizeRules(raw.rules);
    if (!Array.isArray(raw.initialHands) || raw.initialHands.length !== rules.playerCount) {
      throw new Error('Player count mismatch in initialHands');
    }
    const initialHands = raw.initialHands.map(h => h.map(parseCard));
    const seen = new Set();
    for (const h of initialHands) {
      for (const c of h) {
        if (c < 0 || c >= DECK_SIZE || seen.has(c)) throw new Error('Invalid or duplicate card in record');
        seen.add(c);
      }
    }
    if (seen.size !== DECK_SIZE) throw new Error('Record deck must contain all 52 unique cards');

    let st = createGame({
      rules,
      seed: Number(raw.seed) || 1,
      dealer: Number(raw.dealer) || 0,
      firstTurn: raw.firstTurn !== undefined ? Number(raw.firstTurn) : (Number(raw.dealer) || 0),
      initialHands
    });

    for (const a of Array.isArray(raw.actions) ? raw.actions : []) {
      if (st.phase === 'ended') break;
      if (a.t === 'p') {
        st = applyAction(st, { type: 'play', seat: a.s, claimedRank: a.r, cards: a.c.map(parseCard) });
      } else if (a.t === 'x') {
        st = applyAction(st, { type: 'pass', seat: a.s });
      } else if (a.t === 'b') {
        st = applyAction(st, { type: 'call', seat: a.s });
      } else if (a.t === 'n') {
        st = applyAction(st, { type: 'no_call', seat: a.s });
      } else {
        throw new Error('Unknown record action code: ' + a.t);
      }
    }

    return {
      state: st,
      initialMatchScores: Array.isArray(raw.initialMatchScores)
        ? raw.initialMatchScores.map(cleanZero)
        : new Array(rules.playerCount).fill(0),
      rules
    };
  }

  // ---- Puzzle builder (guarantees exact 52-card conservation, zero duplicates!) ----
  function buildPuzzleHands(explicitHands, playerCount) {
    const used = new Set();
    const hands = Array.from({ length: playerCount }, (_, s) => {
      const list = (explicitHands[s] || []).map(parseCard);
      for (const c of list) {
        if (c < 0 || used.has(c)) throw new Error('Puzzle invalid/duplicate card: ' + c);
        used.add(c);
      }
      return list;
    });
    const rest = [];
    for (let c = 0; c < DECK_SIZE; c++) if (!used.has(c)) rest.push(c);
    // Distribute remaining cards evenly across opponents (preferring seats 1..n-1)
    let cursor = 0;
    for (let s = 1; s < playerCount; s++) {
      const target = Math.floor(DECK_SIZE / playerCount);
      while (hands[s].length < target && cursor < rest.length) hands[s].push(rest[cursor++]);
    }
    let idx = 1 % playerCount;
    while (cursor < rest.length) {
      if (idx === 0 && explicitHands[0]) { idx = (idx + 1) % playerCount; continue; }
      hands[idx].push(rest[cursor++]);
      idx = (idx + 1) % playerCount;
    }
    return hands.map(h => sortHand(h, false));
  }

  function makePuzzleState(cfg) {
    const rules = normalizeRules(cfg.rules);
    const n = rules.playerCount;
    const seat0 = (cfg.seat0 || []).map(parseCard);
    const pileExtra = (cfg.pileExtra || []).map(parseCard);
    const lastCards = (cfg.lastCards || []).map(parseCard);
    const autoCards = (cfg.autoCards || []).map(parseCard);
    const burnedCards = (cfg.burnedCards || []).map(parseCard);
    const used = new Set([...seat0, ...pileExtra, ...lastCards, ...autoCards, ...burnedCards]);
    if (used.size !== seat0.length + pileExtra.length + lastCards.length + autoCards.length + burnedCards.length) {
      throw new Error('Duplicate card inside puzzle ' + cfg.id);
    }
    const hands = Array.from({ length: n }, () => []);
    hands[0] = sortHand(seat0, false);
    const oppFixed = (cfg.oppFixed || []).map(arr => arr.map(parseCard));
    for (let s = 1; s < n; s++) {
      if (oppFixed[s - 1]) {
        for (const c of oppFixed[s - 1]) {
          if (used.has(c)) throw new Error('Duplicate opp card in puzzle ' + cfg.id);
          used.add(c);
          hands[s].push(c);
        }
      }
    }
    const pool = [];
    for (let c = 0; c < DECK_SIZE; c++) if (!used.has(c)) pool.push(c);
    // Keep opponent sizes realistic as requested
    const targetOpp = cfg.oppSizes || new Array(n - 1).fill(Math.floor(pool.length / (n - 1)));
    let cursor = 0;
    for (let s = 1; s < n; s++) {
      while (hands[s].length < (targetOpp[s - 1] || 0) && cursor < pool.length) hands[s].push(pool[cursor++]);
    }
    const allowFill = Array.from({ length: n - 1 }, (_, i) => targetOpp[i] !== 0);
    let fillSeat = 1;
    let guard = 0;
    while (cursor < pool.length && guard < 200) {
      guard++;
      if (allowFill[fillSeat - 1]) hands[fillSeat].push(pool[cursor++]);
      fillSeat = fillSeat === n - 1 ? 1 : fillSeat + 1;
    }
    for (let s = 1; s < n; s++) hands[s] = sortHand(hands[s], false);

    const pile = pileExtra.concat(lastCards);
    const st = createGame({
      rules,
      seed: cfg.seed || 7001,
      dealer: 0,
      firstTurn: 0,
      initialHands: hands.map(h => h.slice()) // placeholder
    });
    // Override exact mid-game state while strictly preserving 52-card conservation
    st.hands = hands;
    st.handCounts = hands.map(h => h.length);
    st.pile = pile;
    st.burned = burnedCards;
    st.burnedCount = burnedCards.length;
    st.autoDiscardedCards = autoCards;
    st.autoDiscarded = autoCards.length >= 4
      ? [{ seat: 2, rank: faceOf(autoCards[0]), cards: autoCards.slice(0, 4), turnNo: 1 }]
      : [];
    st.phase = cfg.phase || 'playing';
    st.turn = cfg.turn !== undefined ? cfg.turn : 0;
    st.currentRank = cfg.claimedRank !== undefined ? cfg.claimedRank : null;
    st.nextRank = cfg.nextRank !== undefined ? cfg.nextRank : (cfg.claimedRank !== undefined ? cfg.claimedRank : 0);
    st.turnNo = cfg.turnNo || 5;
    st.challengeQueue = cfg.challengeQueue ? cfg.challengeQueue.slice() : [];
    st.lastPlay = lastCards.length ? {
      seat: cfg.lastSeat !== undefined ? cfg.lastSeat : 3,
      rank: cfg.claimedRank,
      count: lastCards.length,
      cards: lastCards.slice(),
      isLastCards: Boolean(cfg.isLastCards),
      turnNo: st.turnNo
    } : null;
    st.roundClaims = cfg.roundClaims ? cfg.roundClaims.slice() : (st.lastPlay ? [{ seat: st.lastPlay.seat, rank: st.lastPlay.rank, count: st.lastPlay.count, turnNo: st.turnNo }] : []);
    if (cfg.myTruePlayedRank !== undefined && cfg.myTruePlayedCount) {
      st.myTruePlayedBySeat[0][cfg.myTruePlayedRank] = cfg.myTruePlayedCount;
    }
    if (cfg.knownOpp) {
      for (const [seatStr, list] of Object.entries(cfg.knownOpp)) {
        const s = Number(seatStr);
        st.knownOpponentCards[s] = list.map(parseCard);
        st.playedSinceSeen[s] = 0;
      }
    }
    // Reconstruct initialHands so conservation check of record holds
    st.initialHands = hands.map(h => h.slice());
    st.initialHands[cfg.lastSeat !== undefined ? cfg.lastSeat : 3].push(...lastCards);
    if (pileExtra.length) st.initialHands[1].push(...pileExtra);
    if (burnedCards.length) st.initialHands[2].push(...burnedCards);
    if (autoCards.length) st.initialHands[2].push(...autoCards);
    st.initialHands = st.initialHands.map(h => sortHand(h, false));
    if (!verifyConservation(st)) throw new Error('Puzzle conservation failed: ' + cfg.id);
    return st;
  }

  const PUZZLES = [
    {
      id: 'p1-math-over-4',
      titleKey: 'pz1Title',
      descKey: 'pz1Desc',
      hintKey: 'pz1Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p1-math-over-4',
        rules: RULES_PRESETS.taiwan,
        seat0: ['SA', 'HA', 'DA', 'C4', 'D7', 'H9', 'SJ'],
        lastSeat: 3, claimedRank: 0, lastCards: ['C2', 'D5'],
        pileExtra: ['C6', 'H8'],
        oppSizes: [7, 7, 5]
      })
    },
    {
      id: 'p2-math-plus-own',
      titleKey: 'pz2Title',
      descKey: 'pz2Desc',
      hintKey: 'pz2Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p2-math-plus-own',
        rules: RULES_PRESETS.taiwan,
        seat0: ['SK', 'HK', 'D3', 'C5', 'S8', 'H10'],
        lastSeat: 3, claimedRank: 12, lastCards: ['D4', 'C6'],
        pileExtra: ['CK', 'H2', 'S4'],
        myTruePlayedRank: 12, myTruePlayedCount: 1,
        roundClaims: [{ seat: 0, rank: 12, count: 1, turnNo: 2 }, { seat: 3, rank: 12, count: 2, turnNo: 5 }],
        oppSizes: [6, 6, 5]
      })
    },
    {
      id: 'p3-last-card-small',
      titleKey: 'pz3Title',
      descKey: 'pz3Desc',
      hintKey: 'pz3Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p3-last-card-small',
        rules: RULES_PRESETS.taiwan,
        phase: 'final_challenge',
        challengeQueue: [0, 1, 2],
        seat0: ['C2', 'D5', 'H8', 'S10', 'CQ'],
        lastSeat: 3, claimedRank: 6, lastCards: ['C3'], isLastCards: true,
        pileExtra: ['D4', 'H6', 'S9'],
        oppSizes: [6, 6, 0]
      })
    },
    {
      id: 'p4-last-card-huge-pot',
      titleKey: 'pz4Title',
      descKey: 'pz4Desc',
      hintKey: 'pz4Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p4-last-card-huge-pot',
        rules: RULES_PRESETS.taiwan,
        phase: 'final_challenge',
        challengeQueue: [0, 1, 2],
        seat0: ['S3', 'D6', 'H9', 'CJ'],
        lastSeat: 3, claimedRank: 11, lastCards: ['C2'], isLastCards: true,
        pileExtra: ['CA', 'DA', 'HA', 'SA', 'C4', 'D4', 'H4', 'S4', 'C5', 'D5', 'H5', 'S5', 'C7', 'D7', 'H7'],
        oppSizes: [8, 8, 0]
      })
    },
    {
      id: 'p5-pot-odds-fold',
      titleKey: 'pz5Title',
      descKey: 'pz5Desc',
      hintKey: 'pz5Hint',
      expected: 'not_call',
      build: () => makePuzzleState({
        id: 'p5-pot-odds-fold',
        rules: RULES_PRESETS.taiwan,
        seat0: ['C2', 'D3', 'H4', 'S5'],
        lastSeat: 3, claimedRank: 6, lastCards: ['S7'],
        pileExtra: ['CA', 'DA', 'HA', 'C8', 'D8', 'H8', 'S8', 'C9', 'D9', 'H9', 'S9', 'C10', 'D10', 'H10', 'S10', 'CJ', 'DJ'],
        oppSizes: [6, 6, 5]
      })
    },
    {
      id: 'p6-known-card-caught',
      titleKey: 'pz6Title',
      descKey: 'pz6Desc',
      hintKey: 'pz6Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p6-known-card-caught',
        rules: RULES_PRESETS.taiwan,
        seat0: ['S9', 'C2', 'D3', 'H5', 'SJ'],
        lastSeat: 3, claimedRank: 8, lastCards: ['C4', 'D6'],
        pileExtra: ['H2', 'S3'],
        oppFixed: [['C9', 'D9', 'H9']],
        knownOpp: { 1: ['C9', 'D9', 'H9'] },
        oppSizes: [5, 5, 4]
      })
    },
    {
      id: 'p7-seq-bs-trap',
      titleKey: 'pz7Title',
      descKey: 'pz7Desc',
      hintKey: 'pz7Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p7-seq-bs-trap',
        rules: RULES_PRESETS.sequential,
        phase: 'seq_challenge',
        challengeQueue: [0, 1, 2],
        seat0: ['SJ', 'HJ', 'C2', 'D4', 'H6'],
        lastSeat: 3, claimedRank: 10, nextRank: 10, lastCards: ['C3', 'D5', 'H7'],
        pileExtra: ['C8', 'D9'],
        oppSizes: [6, 6, 5]
      })
    },
    {
      id: 'p8-trap-honest-lead',
      titleKey: 'pz8Title',
      descKey: 'pz8Desc',
      hintKey: 'pz8Hint',
      expected: 'honest_play',
      build: () => makePuzzleState({
        id: 'p8-trap-honest-lead',
        rules: RULES_PRESETS.taiwan,
        seat0: ['C8', 'D8', 'H8', 'S3'],
        claimedRank: null, lastCards: [],
        pileExtra: [],
        oppSizes: [6, 6, 6]
      })
    },
    {
      id: 'p9-cover-bluff-1',
      titleKey: 'pz9Title',
      descKey: 'pz9Desc',
      hintKey: 'pz9Hint',
      expected: 'play_rank_10',
      build: () => makePuzzleState({
        id: 'p9-cover-bluff-1',
        rules: RULES_PRESETS.taiwan,
        seat0: ['S10', 'H10', 'C2'],
        lastSeat: 3, claimedRank: 9, lastCards: ['D10'],
        pileExtra: ['C3', 'D4'],
        oppSizes: [5, 5, 5]
      })
    },
    {
      id: 'p10-quad-discard-check',
      titleKey: 'pz10Title',
      descKey: 'pz10Desc',
      hintKey: 'pz10Hint',
      expected: 'call',
      build: () => makePuzzleState({
        id: 'p10-quad-discard-check',
        rules: Object.assign({}, RULES_PRESETS.taiwan, { autoDiscardQuads: true }),
        seat0: ['CA', 'D3', 'H7', 'S9', 'CQ'],
        lastSeat: 3, claimedRank: 4, lastCards: ['C6'],
        autoCards: ['C5', 'D5', 'H5', 'S5'],
        pileExtra: ['D2', 'H4'],
        oppSizes: [6, 6, 5]
      })
    }
  ];

  const api = {
    DECK_SIZE,
    SUIT_CODES,
    SUIT_SYMBOLS,
    FACE_LABELS,
    RULES_PRESETS,
    suitOf,
    faceOf,
    makeCard,
    cleanZero,
    cardCode,
    cardLabel,
    rankLabel,
    parseCard,
    normalizeRules,
    ruleSummaryTag,
    mulberry32,
    shuffleDeck,
    sortHand,
    dealFromOrder,
    handCountOf,
    cloneState,
    createGame,
    activeSeatForState,
    isPlayBluff,
    applyAction,
    visibleStateFor,
    countGuaranteedMissingForTarget,
    countKnownTargetCardsOfRank,
    isGuaranteedBluff,
    verifyConservation,
    canCallNow,
    canPassNow,
    canPlayNow,
    encodeRecord,
    decodeRecord,
    buildPuzzleHands,
    PUZZLES
  };

  root.CheatCore = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
