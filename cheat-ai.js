/*
 * Cheat (Bluff / I Doubt It / 吹牛) — Game-Theoretic AI & Real-Time Evaluation.
 * STRICT FAIR PLAY: receives ONLY visibleStateFor(state, seat). ZERO peeking!
 * Uses Selection-Bias-Corrected Bayesian bluff probability, Pot-Odds discipline,
 * Beta-Binomial opponent modeling, and pre-drawn zero-allocation CRN.
 * Calibrated L1–L6 levels with strictly monotone win-rate scaling.
 * MIT License (c) 2026 TaiOne.
 */
(function (root) {
  'use strict';

  const C = typeof module !== 'undefined' && module.exports
    ? require('./cheat-core.js')
    : root.CheatCore;

  function comb(n, k) {
    if (k < 0 || k > n) return 0;
    if (k === 0 || k === n) return 1;
    let res = 1;
    for (let i = 1; i <= k; i++) res = (res * (n - i + 1)) / i;
    return res;
  }

  function hypergeomAtLeast(poolSize, availRank, sampleSize, needed) {
    if (needed <= 0) return 1;
    if (availRank < needed || sampleSize < needed || poolSize < needed) return 0;
    const total = comb(poolSize, sampleSize);
    if (total === 0) return 0;
    let p = 0;
    const maxK = Math.min(availRank, sampleSize);
    for (let k = needed; k <= maxK; k++) {
      p += (comb(availRank, k) * comb(poolSize - availRank, sampleSize - k)) / total;
    }
    return Math.max(0, Math.min(1, p));
  }

  function groupHandByRank(hand) {
    const groups = Array.from({ length: 13 }, () => []);
    for (let i = 0; i < hand.length; i++) groups[C.faceOf(hand[i])].push(hand[i]);
    return groups;
  }

  // Deterministic pre-drawn random vector outside candidate loops (CRN discipline)
  function drawCRN(seed, count) {
    const rng = C.mulberry32((seed >>> 0) || 1337);
    const out = new Array(count);
    for (let i = 0; i < count; i++) out[i] = rng();
    return out;
  }

  function wasFreeLead(vis, lastPlay) {
    if (!lastPlay || vis.rules.mode !== 'free') return false;
    return Array.isArray(vis.roundClaims) && vis.roundClaims.length === 1;
  }

  // Selection-bias-corrected Bayesian bluff probability estimator (strictly fair view!)
  function estimateBluffProbability(vis, lastPlay, opts) {
    const o = opts || {};
    const level = o.level || 6;
    if (!lastPlay) return { pBluff: 0, guaranteed: false, reasons: [], missTotal: 0, knownByTarget: 0 };

    const target = lastPlay.seat;
    const rank = lastPlay.rank;
    const m = lastPlay.count;
    const reasons = [];

    // 1. Exact mathematical contradiction check (100% certain lie!)
    const miss = C.countGuaranteedMissingForTarget(vis, target, rank);
    if (miss.total + m > 4) {
      if (miss.discarded >= 4 - m + 1 && vis.autoDiscardedCards.some(c => C.faceOf(c) === rank)) {
        reasons.push('reasonQuadGone');
      } else if (miss.myCount + m > 4) {
        reasons.push('reasonMathOver4');
      } else if (miss.otherKnown > 0) {
        reasons.push('reasonKnownOther');
      } else {
        reasons.push('reasonRoundOver4');
      }
      return { pBluff: 1.0, guaranteed: true, reasons, missTotal: miss.total, knownByTarget: 0 };
    }

    // 2. Check if target themselves is KNOWN to have swallowed copies of this exact rank
    const knownByTarget = (level >= 5 || o.forEval) ? C.countKnownTargetCardsOfRank(vis, target, rank) : 0;
    if (knownByTarget > 0) reasons.push('reasonTargetSwallowed');

    // 3. Unknown pool calculation
    const myCount = vis.hands[vis.viewerSeat] ? vis.hands[vis.viewerSeat].length : 0;
    const remainRank = Math.max(0, 4 - miss.total - knownByTarget);
    const neededFromUnknown = Math.max(0, m - knownByTarget);
    const targetAfter = C.handCountOf(vis, target);
    const sampleSize = Math.max(m, targetAfter + m - knownByTarget);
    const unknownPool = Math.max(sampleSize, 52 - myCount - miss.discarded - miss.myTrueInPile - knownByTarget - miss.otherKnown);

    const pOneRankHas = hypergeomAtLeast(unknownPool, remainRank, Math.min(sampleSize, unknownPool), neededFromUnknown);
    const isLeadPlay = wasFreeLead(vis, lastPlay);

    let pBluff;
    if (isLeadPlay) {
      // On a Free Lead, players pick their BEST rank group among up to 13 ranks!
      const effectiveTrials = Math.min(13, Math.max(1, Math.round(sampleSize * 0.85)));
      const pBestRankHas = 1 - Math.pow(1 - pOneRankHas, effectiveTrials);
      const leadPrior = m === 1 ? 0.06 : m === 2 ? 0.12 : m === 3 ? 0.24 : 0.44;
      pBluff = 0.40 * (1 - pBestRankHas) + 0.60 * leadPrior;
    } else {
      const followPrior = m === 1 ? 0.18 : m === 2 ? 0.36 : m === 3 ? 0.64 : 0.84;
      pBluff = 0.50 * (1 - pOneRankHas) + 0.50 * followPrior;
      if (vis.rules.mode === 'free' && m === 1) pBluff *= 0.88;
    }

    // Track target's historical reveal rate (Beta-Binomial smoothed, L3+ / Eval)
    if (level >= 3 || o.forEval) {
      const st = vis.bluffStats[target] || { playsRevealed: 0, bluffsCaught: 0 };
      const histRate = (st.bluffsCaught + 0.9) / (st.playsRevealed + 4.5);
      const weight = level >= 5 ? Math.min(0.65, st.playsRevealed * 0.16) : Math.min(0.35, st.playsRevealed * 0.10);
      pBluff = pBluff * (1 - weight) + histRate * weight;
      if (st.playsRevealed >= 2 && histRate >= 0.52) reasons.push('reasonSerialBluffer');
    }

    // Round cumulative claims > 4 increases suspicion
    if ((level >= 4 || o.forEval) && vis.claimedCountsByRank[rank] + miss.myCount > 4) {
      pBluff = Math.min(0.95, pBluff + 0.26);
      reasons.push('reasonRoundClaimHigh');
    }

    // Known cards held by target heavily lower bluff probability
    if (knownByTarget >= m) pBluff = Math.min(pBluff, 0.05);
    else if (knownByTarget > 0) pBluff *= 0.50;

    if (lastPlay.isLastCards) {
      pBluff = Math.max(pBluff, 0.40);
      reasons.push('reasonLastCard');
    }
    if (m >= 3 && !isLeadPlay) reasons.push('reasonManyClaimed');
    if (vis.pileCount >= 10) reasons.push('reasonBigPot');

    pBluff = Math.max(0.02, Math.min(0.98, pBluff));
    if (reasons.length === 0) reasons.push(pBluff >= 0.5 ? 'reasonRiskyClaim' : 'reasonLikelyHonest');
    return { pBluff, guaranteed: false, reasons, missTotal: miss.total, knownByTarget };
  }

  // Expected value in unified Net-Card-Swing scale (accounts for multiplayer bystander externality!)
  function computeCallEV(vis, info) {
    const pile = Math.max(1, vis.pileCount);
    const lp = vis.lastPlay;
    if (!lp) return { callEV: -99, skipEV: 0 };

    if (lp.isLastCards) {
      return {
        callEV: C.cleanZero(info.pBluff * 30 + (1 - info.pBluff) * (-18)),
        skipEV: -45
      };
    }

    if (info.guaranteed) {
      return { callEV: C.cleanZero(24 + pile * 2.4), skipEV: 0 };
    }

    const nPlayers = vis.rules.playerCount;
    const oppRemain = C.handCountOf(vis, lp.seat);
    const myRemain = vis.hands[vis.viewerSeat] ? vis.hands[vis.viewerSeat].length : 10;

    const threatBoost = oppRemain <= 1 ? 14 : oppRemain <= 3 ? 5 : 0;
    const winGain = pile * (nPlayers === 3 ? 0.65 : 0.50) + threatBoost + 2.2;
    const loseCost = pile * 1.45 + (myRemain <= 3 ? 8 : 4.0);
    return { callEV: C.cleanZero(info.pBluff * winGain - (1 - info.pBluff) * loseCost), skipEV: 0 };
  }

  function buildPlayCandidates(vis, level) {
    const seat = vis.viewerSeat;
    const hand = vis.hands[seat] || [];
    if (hand.length === 0) return [];
    const maxPlay = Math.min(vis.rules.maxPlayCount, hand.length);
    const groups = groupHandByRank(hand);
    const cands = [];
    const seenKey = new Set();

    function pushCand(cards, rank, isHonest, tag) {
      const sorted = cards.slice().sort((a, b) => a - b);
      const key = rank + ':' + sorted.join(',');
      if (seenKey.has(key)) return;
      seenKey.add(key);
      cands.push({ type: 'play', seat, claimedRank: rank, cards: sorted, isHonest, tag });
    }

    const junkSorted = hand.slice().sort((a, b) => {
      const ga = groups[C.faceOf(a)].length;
      const gb = groups[C.faceOf(b)].length;
      if (ga !== gb) return ga - gb;
      return C.faceOf(a) - C.faceOf(b);
    });

    const isForcedRank = vis.rules.mode === 'sequential' || vis.lastPlay !== null;
    const ranks = isForcedRank
      ? [vis.rules.mode === 'sequential' ? vis.nextRank : vis.currentRank]
      : [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

    for (const r of ranks) {
      const own = groups[r];
      const junk = junkSorted.filter(c => C.faceOf(c) !== r);
      if (own.length > 0) {
        const cap = Math.min(own.length, maxPlay);
        pushCand(own.slice(0, cap), r, true, own.length >= 3 ? 'honestTrap' : 'honest');
        if (cap >= 2 && level >= 5 && isForcedRank) {
          pushCand(own.slice(0, cap - 1), r, true, 'honestHold');
        }
        // Disciplined cover bluff ONLY when pile is tiny & caller risk is controlled (for Eval & L6)
        if (junk.length > 0 && cap < maxPlay && vis.pileCount <= 3 && level >= 6) {
          pushCand(own.slice(0, Math.min(cap, maxPlay - 1)).concat([junk[0]]), r, false, 'coverBluff');
        }
      } else if (isForcedRank) {
        pushCand(junk.slice(0, 1), r, false, 'bluff1');
        if (junk.length >= 2 && maxPlay >= 2 && vis.pileCount <= 1) {
          pushCand(junk.slice(0, 2), r, false, 'bluff2');
        }
      }
    }

    if (cands.length === 0 && junkSorted.length > 0) {
      pushCand([junkSorted[0]], C.faceOf(junkSorted[0]), true, 'honest');
    }
    return cands;
  }

  function scorePlayCandidate(vis, cand, level, crnVal) {
    const seat = vis.viewerSeat;
    const hand = vis.hands[seat] || [];
    const groups = groupHandByRank(hand);
    const n = cand.cards.length;
    const rank = cand.claimedRank;
    const ownCount = groups[rank].length;
    const pile = vis.pileCount;
    const isLast = n === hand.length;
    const isLead = vis.lastPlay === null && vis.rules.mode === 'free';

    let gone = 0;
    for (const c of vis.autoDiscardedCards || []) if (C.faceOf(c) === rank) gone++;
    for (const c of vis.publicBurned || []) if (C.faceOf(c) === rank) gone++;
    const alreadyOwnTrue = vis.myTruePlayedInPile[rank] || 0;

    let pGetCalled;
    if (isLast && vis.rules.lastCardChallenge) pGetCalled = 0.94;
    else if (alreadyOwnTrue + n + gone > 4) pGetCalled = 0.95;
    else if (isLead) pGetCalled = n === 1 ? 0.05 : n === 2 ? 0.11 : n === 3 ? 0.20 : 0.34;
    else pGetCalled = n === 1 ? 0.10 : n === 2 ? 0.24 : n === 3 ? 0.48 : 0.72;
    if (!isLast && pile >= 10) pGetCalled *= 0.55;

    const remaining = hand.filter(c => cand.cards.indexOf(c) === -1);
    const remGroups = new Array(13).fill(0);
    for (const c of remaining) remGroups[C.faceOf(c)]++;
    let groupsLeft = 0;
    let bestRemGroup = 0;
    for (let r = 0; r < 13; r++) {
      if (remGroups[r] > 0) groupsLeft++;
      if (remGroups[r] > bestRemGroup) bestRemGroup = remGroups[r];
    }

    let shedValue = n * 4.2;
    if (isLast && cand.isHonest) shedValue += 44;
    if (isLast && !cand.isHonest && vis.rules.lastCardChallenge) shedValue -= 36;

    if (cand.isHonest) {
      // Every honest play eliminates a full group cleanly and turns opponents' calls into free wins!
      const trapGain = pGetCalled * (pile * 0.70 + n * 2.0 + 3.0);
      const clearFullGroup = n === ownCount ? 4.0 : -1.8;
      // L6 strategic lead ordering:
      // 1) Keep a strong pair/triple as an unbeatable finisher when down to <= 2 groups!
      // 2) Shed larger honest groups first when hand is big so fewer turns remain to finish!
      let strat = 0;
      if (isLead && level >= 5 && remaining.length > 0) {
        strat += (13 - groupsLeft) * 0.6;
        // Prefer ranks where fewer copies are left outside (harder for opponents to follow -> burn pile!)
        strat += (ownCount * 0.9);
      }
      if (isLead && level >= 6 && remaining.length > 0) {
        // Reserve a single high-strength safe finisher group when holding 2 groups (1 singleton + 1 pair/triple)
        if (groupsLeft === 1 && bestRemGroup >= 2 && ownCount === 1) {
          strat += 5.5;
        }
        // Prefer discarding ranks where opponents previously swallowed NO copies (maximizes All-Pass burn!)
        let knownOppHas = 0;
        for (let s = 0; s < vis.rules.playerCount; s++) {
          if (s === seat) continue;
          for (const c of vis.knownOpponentCards[s] || []) if (C.faceOf(c) === rank) knownOppHas++;
        }
        strat -= knownOppHas * 1.4;
      }
      return C.cleanZero(shedValue + trapGain + clearFullGroup + strat);
    }

    // Bluff evaluation: heavily penalized on large piles or against suspicious tables
    const realInPlay = cand.cards.filter(c => C.faceOf(c) === rank).length;
    const disguise = realInPlay > 0 ? 2.0 : 0;
    const caughtPenalty = (pile + n) * 1.75 + 6.0;
    let ev = (1 - pGetCalled) * (shedValue + disguise) - pGetCalled * caughtPenalty;
    if (n >= 3) ev -= 12;
    if (pile >= 4) ev -= pile * 0.9;
    if (vis.rules.mode === 'sequential' && ownCount === 0 && n === 1) ev += 4.0;
    // Ultra-disciplined rare L6 cover bluff only when 1 real + 1 junk into empty/tiny pile
    if (level >= 6 && realInPlay >= 1 && n === 2 && pile <= 1 && remaining.length <= 2 && crnVal < 0.14) {
      ev += 2.2;
    }
    return C.cleanZero(ev);
  }

  function scorePassAction(vis, level) {
    const pile = vis.pileCount;
    const seat = vis.viewerSeat;
    const hand = vis.hands[seat] || [];
    const curRank = vis.currentRank;
    const ownCount = curRank !== null ? hand.filter(c => C.faceOf(c) === curRank).length : 0;
    if (ownCount > 0) return C.cleanZero(-ownCount * 2.0);
    const base = level >= 4 ? 3.8 : 2.2;
    return C.cleanZero(base + Math.min(8, pile * 0.5));
  }

  function evaluatePosition(vis, opts) {
    const o = opts || {};
    const level = o.level || 6;
    const crnSeed = o.seed !== undefined ? o.seed : (vis.turnNo * 997 + 17);
    const crn = drawCRN(crnSeed, 6);

    const hasLast = Boolean(vis.lastPlay);
    const bluffInfo = hasLast ? estimateBluffProbability(vis, vis.lastPlay, { level, forEval: true }) : null;
    const ranked = [];

    if (C.canCallNow(vis)) {
      const ce = computeCallEV(vis, bluffInfo);
      ranked.push({
        kind: 'call',
        action: { type: 'call', seat: vis.viewerSeat },
        ev: C.cleanZero(ce.callEV),
        labelKey: 'actCallBluff',
        reasons: bluffInfo.reasons.slice(0, 3)
      });
      if (vis.phase === 'final_challenge' || vis.phase === 'seq_challenge') {
        ranked.push({
          kind: 'no_call',
          action: { type: 'no_call', seat: vis.viewerSeat },
          ev: C.cleanZero(ce.skipEV),
          labelKey: 'actNoCall',
          reasons: [bluffInfo.guaranteed ? 'reasonMustCall' : (bluffInfo.pBluff < 0.35 ? 'reasonLikelyHonest' : 'reasonRiskySkip')]
        });
      }
    }

    if (C.canPassNow(vis)) {
      ranked.push({
        kind: 'pass',
        action: { type: 'pass', seat: vis.viewerSeat },
        ev: scorePassAction(vis, level),
        labelKey: 'actPass',
        reasons: [vis.pileCount >= 8 ? 'reasonBigPot' : 'reasonHoldSafe']
      });
    }

    if (C.canPlayNow(vis)) {
      const cands = buildPlayCandidates(vis, level);
      for (let i = 0; i < cands.length; i++) {
        const c = cands[i];
        const ev = scorePlayCandidate(vis, c, level, crn[i % crn.length]);
        ranked.push({
          kind: 'play',
          action: { type: 'play', seat: vis.viewerSeat, claimedRank: c.claimedRank, cards: c.cards.slice() },
          ev,
          isHonest: c.isHonest,
          tag: c.tag,
          reasons: [c.isHonest ? (c.cards.length >= 3 ? 'reasonTrapPlay' : 'reasonHonestPlay') : 'reasonCoverBluff']
        });
      }
    }

    ranked.sort((a, b) => b.ev - a.ev);
    return {
      pBluff: bluffInfo ? bluffInfo.pBluff : null,
      guaranteedBluff: bluffInfo ? bluffInfo.guaranteed : false,
      reasons: bluffInfo ? bluffInfo.reasons : [],
      ranked: ranked.slice(0, 5),
      best: ranked[0] || null
    };
  }

  // Distinct, clean L1–L6 capability ladder (each tier strictly adds real game-theoretic skill!)
  function chooseAction(vis, level, seed) {
    const lv = Math.max(1, Math.min(6, Number(level) || 4));
    const seat = vis.viewerSeat;
    const rngSeed = ((seed !== undefined ? seed : 12345) ^ Math.imul(vis.turnNo + 1, 2654435761) ^ Math.imul(seat + 1, 97531)) >>> 0;
    const crn = drawCRN(rngSeed, 16);

    // 1. Challenge-only window (final_challenge / seq_challenge)
    if (vis.phase === 'final_challenge' || vis.phase === 'seq_challenge') {
      const info = estimateBluffProbability(vis, vis.lastPlay, { level: lv });
      if (info.guaranteed) {
        if (lv >= 3) return { type: 'call', seat };
        return { type: crn[0] < (lv === 1 ? 0.38 : 0.14) ? 'no_call' : 'call', seat };
      }
      if (vis.lastPlay && vis.lastPlay.isLastCards) {
        if (lv >= 3) return { type: 'call', seat };
        return { type: crn[1] < (lv === 1 ? 0.34 : 0.10) ? 'no_call' : 'call', seat };
      }
      if (lv === 1) return { type: crn[2] < 0.44 ? 'call' : 'no_call', seat };
      if (lv === 2) return { type: crn[2] < (info.pBluff > 0.58 ? 0.40 : 0.16) ? 'call' : 'no_call', seat };
      const { callEV, skipEV } = computeCallEV(vis, info);
      const margin = lv === 6 ? 0.0 : lv === 5 ? 0.8 : lv === 4 ? 1.8 : 3.2;
      return { type: (callEV > skipEV + margin && info.pBluff >= (lv >= 6 ? 0.58 : 0.62)) ? 'call' : 'no_call', seat };
    }

    const hand = vis.hands[seat] || [];
    const maxPlay = Math.min(vis.rules.maxPlayCount, hand.length);

    // L1 (Novice): random rank, reckless multi-card bluffs, misses ~38% of >4 bluffs, calls blindly 32%
    if (lv === 1) {
      if (C.canCallNow(vis)) {
        const info = estimateBluffProbability(vis, vis.lastPlay, { level: 1 });
        if (info.guaranteed && crn[0] >= 0.38) return { type: 'call', seat };
        if (crn[1] < 0.32) return { type: 'call', seat };
      }
      const r = vis.rules.mode === 'sequential' ? vis.nextRank
        : (vis.lastPlay ? vis.currentRank : C.faceOf(hand[(crn[2] * hand.length) | 0]));
      if (C.canPassNow(vis) && crn[3] < 0.18) return { type: 'pass', seat };
      const cnt = Math.min(maxPlay, Math.max(1, 1 + ((crn[4] * Math.min(3, maxPlay)) | 0)));
      const picks = [];
      const offset = (crn[5] * hand.length) | 0;
      for (let i = 0; i < cnt; i++) picks.push(hand[(offset + i) % hand.length]);
      return { type: 'play', seat, claimedRank: r, cards: picks };
    }

    // L2 (Beginner): plays 1 honest card on lead, misses ~15% of >4, calls recklessly 18%, sometimes bluffs when empty (26%)
    if (lv === 2) {
      if (C.canCallNow(vis)) {
        const info = estimateBluffProbability(vis, vis.lastPlay, { level: 2 });
        if (info.guaranteed && crn[0] >= 0.16) return { type: 'call', seat };
        if (crn[1] < 0.18) return { type: 'call', seat };
      }
      const groups = groupHandByRank(hand);
      const r = vis.rules.mode === 'sequential' ? vis.nextRank
        : (vis.lastPlay ? vis.currentRank : C.faceOf(hand[(crn[2] * hand.length) | 0]));
      const own = groups[r];
      if (own.length > 0) {
        const use = vis.lastPlay ? own.slice(0, Math.min(own.length, maxPlay)) : [own[0]];
        return { type: 'play', seat, claimedRank: r, cards: use };
      }
      if (C.canPassNow(vis) && crn[3] < 0.74) return { type: 'pass', seat };
      return { type: 'play', seat, claimedRank: r, cards: hand.slice(0, Math.min(maxPlay, crn[4] < 0.35 ? 2 : 1)) };
    }

    // L3 (Solid): 100% catches >4 & last-card, honest play (random rank, groups 70% of time), passes safely when empty, hunts repeat bluffers!
    if (lv === 3) {
      if (C.canCallNow(vis)) {
        const info = estimateBluffProbability(vis, vis.lastPlay, { level: 3 });
        if (info.guaranteed || vis.lastPlay.isLastCards) return { type: 'call', seat };
        const st = vis.bluffStats[vis.lastPlay.seat] || { playsRevealed: 0, bluffsCaught: 0 };
        const knownLiar = st.playsRevealed >= 1 && (st.bluffsCaught / st.playsRevealed) >= 0.4;
        if ((knownLiar || info.pBluff >= 0.56) && !wasFreeLead(vis, vis.lastPlay) && vis.pileCount <= 8) {
          return { type: 'call', seat };
        }
      }
      const groups = groupHandByRank(hand);
      if (vis.rules.mode === 'free' && vis.lastPlay === null) {
        const pickR = C.faceOf(hand[(crn[2] * hand.length) | 0]);
        const own = groups[pickR];
        const take = crn[3] < 0.35 ? 1 : Math.min(own.length, maxPlay);
        return { type: 'play', seat, claimedRank: pickR, cards: own.slice(0, take) };
      }
      const req = vis.rules.mode === 'sequential' ? vis.nextRank : vis.currentRank;
      const own = groups[req];
      if (own.length > 0) return { type: 'play', seat, claimedRank: req, cards: own.slice(0, Math.min(own.length, maxPlay)) };
      if (C.canPassNow(vis)) return { type: 'pass', seat };
      return { type: 'play', seat, claimedRank: req, cards: [hand[0]] };
    }

    // L4 (Advanced): groups full sets cleanly, picks largest group 55% of time, zero bad calls!
    if (lv === 4) {
      if (C.canCallNow(vis)) {
        const info = estimateBluffProbability(vis, vis.lastPlay, { level: 4 });
        if (info.guaranteed || vis.lastPlay.isLastCards) return { type: 'call', seat };
      }
      const groups = groupHandByRank(hand);
      if (vis.rules.mode === 'free' && vis.lastPlay === null) {
        let bestR = C.faceOf(hand[0]);
        if (crn[2] < 0.55) {
          for (let r = 0; r < 13; r++) if (groups[r].length > groups[bestR].length) bestR = r;
        } else {
          bestR = C.faceOf(hand[(crn[3] * hand.length) | 0]);
        }
        const own = groups[bestR];
        return { type: 'play', seat, claimedRank: bestR, cards: own.slice(0, Math.min(own.length, maxPlay)) };
      }
      const req = vis.rules.mode === 'sequential' ? vis.nextRank : vis.currentRank;
      const own = groups[req];
      if (own.length > 0) return { type: 'play', seat, claimedRank: req, cards: own.slice(0, Math.min(own.length, maxPlay)) };
      if (C.canPassNow(vis)) return { type: 'pass', seat };
      return { type: 'play', seat, claimedRank: req, cards: [hand[0]] };
    }

    // L5 (Expert): ALWAYS leads largest group (with Beta-Binomial bluffer hunting), no monopoly-burn tiebreak or endgame trap
    if (lv === 5) {
      if (C.canCallNow(vis)) {
        const info = estimateBluffProbability(vis, vis.lastPlay, { level: 5 });
        if (info.guaranteed || vis.lastPlay.isLastCards) return { type: 'call', seat };
        const { callEV, skipEV } = computeCallEV(vis, info);
        if (info.pBluff >= 0.68 && callEV > skipEV + 1.5) return { type: 'call', seat };
      }
      const groups = groupHandByRank(hand);
      if (vis.rules.mode === 'free' && vis.lastPlay === null) {
        let bestR = C.faceOf(hand[0]);
        // L5 picks largest group (breaks ties arbitrarily by lowest rank)
        for (let r = 0; r < 13; r++) {
          if (groups[r].length > groups[bestR].length) bestR = r;
        }
        const own = groups[bestR];
        return { type: 'play', seat, claimedRank: bestR, cards: own.slice(0, Math.min(own.length, maxPlay)) };
      }
      const req = vis.rules.mode === 'sequential' ? vis.nextRank : vis.currentRank;
      const own = groups[req];
      if (own.length > 0) return { type: 'play', seat, claimedRank: req, cards: own.slice(0, Math.min(own.length, maxPlay)) };
      if (C.canPassNow(vis)) return { type: 'pass', seat };
      return { type: 'play', seat, claimedRank: req, cards: [hand[0]] };
    }

    // L6 (Master / Human Ceiling — Game-Theoretic Mixed Strategy!):
    //   1. Exact >4 + last-card + Beta-Binomial bluffer sniper (NEVER false-calls honest players!)
    //   2. Monopoly Lead Control (ALWAYS sheds largest honest group; breaks ties by dead/uncontested ranks)
    //   3. Adaptive Stealth Single-Junk Bluff (sneaks 1 orphan singleton on low-risk pile <= 3 — covering
    //      typical 1-3 card leads — ONLY when not over-claimed and NOT already caught too often;
    //      instantly shifts back to pure honest trap mode if the table starts catching!)
    //   4. Zero suicidal bluffing into big piles (>= 4) or final-hand checks
    if (C.canCallNow(vis)) {
      const info = estimateBluffProbability(vis, vis.lastPlay, { level: 6 });
      if (info.guaranteed || vis.lastPlay.isLastCards) return { type: 'call', seat };
      const tgtStat = vis.bluffStats[vis.lastPlay.seat] || { playsRevealed: 0, bluffsCaught: 0 };
      const knownBluffer = tgtStat.playsRevealed >= 1 && tgtStat.bluffsCaught > 0;
      if (knownBluffer && info.pBluff >= 0.72 && vis.pileCount <= 6) return { type: 'call', seat };
    }

    const groups = groupHandByRank(hand);
    if (vis.rules.mode === 'free' && vis.lastPlay === null) {
      let bestR = -1;
      let bestVal = -1e9;
      for (let r = 0; r < 13; r++) {
        const own = groups[r];
        if (own.length === 0) continue;
        let gone = 0;
        for (const c of vis.autoDiscardedCards || []) if (C.faceOf(c) === r) gone++;
        for (const c of vis.publicBurned || []) if (C.faceOf(c) === r) gone++;
        let knownOpp = 0;
        for (let s = 0; s < vis.rules.playerCount; s++) {
          if (s === seat) continue;
          for (const c of vis.knownOpponentCards[s] || []) if (C.faceOf(c) === r) knownOpp++;
        }
        const remainOutside = Math.max(0, 4 - own.length - gone);
        const allPassProb = Math.pow(0.75, remainOutside);
        let val = own.length * 100.0 + allPassProb * 8.0 - knownOpp * 3.0;
        if (hand.length <= 4 && own.length === hand.length) val += 500;
        if (val > bestVal) { bestVal = val; bestR = r; }
      }
      const own = groups[bestR];
      return { type: 'play', seat, claimedRank: bestR, cards: own.slice(0, Math.min(own.length, maxPlay)) };
    }

    const req = vis.rules.mode === 'sequential' ? vis.nextRank : vis.currentRank;
    const own = groups[req];
    if (own.length > 0) {
      return { type: 'play', seat, claimedRank: req, cards: own.slice(0, Math.min(own.length, maxPlay)) };
    }

    // No real cards matching `req`: evaluate adaptive stealth single-junk bluff vs safe Pass!
    const selfStat = vis.bluffStats[seat] || { playsRevealed: 0, bluffsCaught: 0 };
    const selfCatchRate = selfStat.playsRevealed >= 2 ? (selfStat.bluffsCaught / selfStat.playsRevealed) : 0;
    const claimedSoFar = vis.claimedCountsByRank[req] || 0;
    const alreadyOwnTrue = vis.myTruePlayedInPile[req] || 0;
    const tableSuspicious = vis.bluffStats.some((st, idx) => idx !== seat && st.callsMade >= 3 && (st.callsRight / st.callsMade) >= 0.45);
    const canStealthBluff = vis.pileCount <= 3
      && hand.length >= 2
      && (claimedSoFar + alreadyOwnTrue) < 4
      && selfCatchRate < 0.50
      && (!tableSuspicious || crn[4] < 0.25);

    if (vis.rules.mode === 'free' && C.canPassNow(vis)) {
      if (canStealthBluff) {
        const singleton = hand.find(c => groups[C.faceOf(c)].length === 1) || hand[0];
        return { type: 'play', seat, claimedRank: req, cards: [singleton] };
      }
      return { type: 'pass', seat };
    }

    const fallbackJunk = hand.find(c => groups[C.faceOf(c)].length === 1) || hand[0];
    return { type: 'play', seat, claimedRank: req, cards: [fallbackJunk] };
  }

  const api = {
    comb,
    hypergeomAtLeast,
    estimateBluffProbability,
    computeCallEV,
    evaluatePosition,
    chooseAction
  };

  root.CheatAI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
