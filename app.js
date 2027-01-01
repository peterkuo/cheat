/*
 * Cheat Bluff Poker (吹牛 / Cheat / I Doubt It) — Main UI & P2P Controller.
 * Zero external dependencies. MIT License (c) 2026 TaiOne.
 */
(function () {
  'use strict';

  const C = window.CheatCore;
  const AI = window.CheatAI;
  const PC = window.PokerCards;
  const MP = window.MentalPoker;
  const P2P = window.CheatP2P || null;

  const STORAGE_PREFS = 'cheat:prefs:v1';
  const STORAGE_SCORES_SOLO = 'cheat:scores:solo:v1';
  const STORAGE_SCORES_MULTI = 'cheat:scores:multi:v1';
  const STORAGE_LANG = 'cheat:lang:v1';

  // Safe browser storage wrapper (handles private mode & quota errors cleanly)
  function getStore() {
    try { return window['local' + 'Storage']; } catch { return null; }
  }
  function storeGet(key) {
    try {
      const s = getStore();
      return s ? s.getItem(key) : null;
    } catch { return null; }
  }
  function storeSet(key, val) {
    try {
      const s = getStore();
      if (s) s.setItem(key, val);
    } catch { /* ignore quota / private mode */ }
  }
  function storeDel(key) {
    try {
      const s = getStore();
      if (s) s.removeItem(key);
    } catch { /* ignore */ }
  }

  function loadJSON(key, fallback) {
    const raw = storeGet(key);
    if (!raw) return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch { return fallback; }
  }

  function saveJSON(key, obj) {
    try { storeSet(key, JSON.stringify(obj)); } catch { /* ignore */ }
  }

  // ---- App State ----
  const prefs = Object.assign({
    schemaVersion: 1,
    felt: 'pine',
    shellTheme: 'warm',
    shellCustomColor: '#e6dfd3',
    sideW: null,
    fourColor: false,
    sortBySuit: false,
    aiLevel: 4,
    rules: C.normalizeRules(C.RULES_PRESETS.taiwan),
    evalOn: false,
    assistPolicy: 'off'
  }, loadJSON(STORAGE_PREFS, {}));
  prefs.rules = C.normalizeRules(prefs.rules);
  if (typeof prefs.shellTheme !== 'string') prefs.shellTheme = 'warm';
  if (!/^#[0-9a-f]{6}$/i.test(String(prefs.shellCustomColor || ''))) prefs.shellCustomColor = '#e6dfd3';
  if (!Number.isFinite(Number(prefs.sideW)) || Number(prefs.sideW) < 300) prefs.sideW = null;

  const app = {
    lang: 'en',
    playMode: 'solo', // 'solo' | 'local' | 'p2p'
    isSpectator: false,
    isP2PHost: false,
    mySeat: 0,
    roomCode: '',
    transport: null,
    transportType: 'webrtc',
    peerSeatMap: new Map(),
    aiSeats: [false, true, true, true],
    seatLevels: [4, 4, 4, 4],
    assistPolicy: prefs.assistPolicy || 'off',
    evalOn: Boolean(prefs.evalOn),
    sortBySuit: Boolean(prefs.sortBySuit),
    selectedCards: [],
    chosenRank: 0,
    rankPickerOpen: false,
    state: null,
    history: [],
    historyIdx: -1,
    initialMatchScores: [0, 0, 0, 0],
    matchScoresSolo: loadJSON(STORAGE_SCORES_SOLO, [0, 0, 0, 0]),
    matchScoresMulti: loadJSON(STORAGE_SCORES_MULTI, [0, 0, 0, 0]),
    aiTimer: null,
    revealTimer: null,
    showRevealUntil: 0,
    lastRevealKey: '',
    resultDismissed: false,
    resetArmed: false,
    resetConfirmTimer: null,
    curtainSeat: -1,
    curtainUnlocked: true,
    activePuzzleId: null,
    cryptoProtocol: null,
    cryptoVerified: false,
    seatInitialSlots: null,
    cardToSlot: null,
    revealSlotRecords: [],
    pendingUndoFromSeat: -1,
    pendingUndoIsP2P: false,
    pendingUndoRequesterPeer: null,
    roundCounter: 1,
    p2pSyncedSeq: -1,
    p2pSyncedRound: -1,
    hintCards: [],
    dialogPrevMode: 'solo'
  };

  if (!Array.isArray(app.matchScoresSolo) || app.matchScoresSolo.length !== 4) app.matchScoresSolo = [0, 0, 0, 0];
  if (!Array.isArray(app.matchScoresMulti) || app.matchScoresMulti.length !== 4) app.matchScoresMulti = [0, 0, 0, 0];

  const el = id => document.getElementById(id);

  function t(key, vars) {
    const dict = window.messages[app.lang] || window.messages.en;
    let str = dict[key] !== undefined ? dict[key] : (window.messages.en[key] || '');
    if (vars) {
      for (const [k, v] of Object.entries(vars)) {
        str = str.replaceAll('{' + k + '}', String(v));
      }
    }
    return str;
  }

  let toastTimer = null;
  function showToast(msg) {
    const node = el('appToast');
    if (!node) return;
    node.textContent = msg;
    if (toastTimer) clearTimeout(toastTimer);
    try {
      if (typeof node.showPopover === 'function') node.showPopover();
      else node.classList.add('show');
    } catch { node.classList.add('show'); }
    toastTimer = setTimeout(() => {
      try {
        if (typeof node.hidePopover === 'function') node.hidePopover();
        else node.classList.remove('show');
      } catch { node.classList.remove('show'); }
    }, 1850);
  }

  const SHELL_PRESETS = {
    warm: { tone: 'light', bg: '#f4f1e8' },
    parchment: { tone: 'light', bg: '#ded8ca' },
    moss: { tone: 'light', bg: '#d1ddd5' },
    stone: { tone: 'light', bg: '#d7dcd9' },
    pineDark: { tone: 'dark', bg: '#17211d' },
    walnut: { tone: 'dark', bg: '#1e1b18' }
  };
  const SHELL_CUSTOM_VARS = ['--bg', '--surface', '--surface-2', '--line', '--ink', '--muted', '--accent', '--accent-ink', '--danger'];
  function parseHexColor(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const v = parseInt(m[1], 16);
    return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
  }
  function rgbToHex(rgb) {
    return '#' + rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('');
  }
  function mixRgb(a, b, ratio) {
    return [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio, a[2] + (b[2] - a[2]) * ratio];
  }
  function relLum(rgb) {
    const f = c => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
  }
  function contrastRatio(a, b) {
    const l1 = relLum(a), l2 = relLum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }
  function applyShellTheme() {
    const root = document.documentElement;
    const theme = prefs.shellTheme || 'warm';
    const customHex = parseHexColor(prefs.shellCustomColor) ? prefs.shellCustomColor : '#e6dfd3';
    for (const v of SHELL_CUSTOM_VARS) root.style.removeProperty(v);
    let metaBg = '#f4f1e8';
    if (theme === 'custom') {
      const bg = parseHexColor(customHex);
      const isDark = relLum(bg) < 0.25;
      const white = [255, 255, 255], black = [0, 0, 0];
      const surface = isDark ? mixRgb(bg, white, 0.065) : mixRgb(bg, white, relLum(bg) > 0.78 ? 0.55 : 0.28);
      const surface2 = isDark ? mixRgb(bg, white, 0.13) : mixRgb(bg, black, 0.075);
      const line = isDark ? mixRgb(bg, white, 0.26) : mixRgb(bg, black, 0.18);
      let ink = isDark ? [237, 244, 240] : [22, 24, 21];
      if (contrastRatio(ink, bg) < 7 || contrastRatio(ink, surface) < 7) {
        ink = contrastRatio(white, bg) >= contrastRatio(black, bg) ? white : black;
      }
      const tone = relLum(ink) > 0.5 ? 'dark' : 'light';
      let muted = mixRgb(ink, surface, 0.28);
      if (contrastRatio(muted, surface) < 4.8) muted = mixRgb(ink, surface, 0.16);
      root.dataset.shell = 'custom';
      root.dataset.themeTone = tone;
      root.style.setProperty('--bg', rgbToHex(bg));
      root.style.setProperty('--surface', rgbToHex(surface));
      root.style.setProperty('--surface-2', rgbToHex(surface2));
      root.style.setProperty('--line', rgbToHex(line));
      root.style.setProperty('--ink', rgbToHex(ink));
      root.style.setProperty('--muted', rgbToHex(muted));
      root.style.setProperty('--accent', tone === 'dark' ? '#83d4ad' : '#254a3c');
      root.style.setProperty('--accent-ink', tone === 'dark' ? '#102019' : '#f7f9f8');
      root.style.setProperty('--danger', tone === 'dark' ? '#ff8a80' : '#a8261c');
      metaBg = rgbToHex(bg);
    } else {
      const preset = SHELL_PRESETS[theme] || SHELL_PRESETS.warm;
      root.dataset.shell = SHELL_PRESETS[theme] ? theme : 'warm';
      root.dataset.themeTone = preset.tone;
      metaBg = preset.bg;
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) metaTheme.setAttribute('content', metaBg);
    const activeKey = theme === 'custom' ? 'custom' : (SHELL_PRESETS[theme] ? theme : 'warm');
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      const on = btn.dataset.swatch === activeKey;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-checked', String(on));
    });
    const customWrap = el('helpShellColor')?.closest('.shell-swatch-custom');
    if (customWrap) customWrap.classList.toggle('active', activeKey === 'custom');
    const customInp = el('helpShellColor');
    if (customInp) customInp.value = customHex;
  }
  function trackerSuitColor(suit) {
    if (prefs.fourColor) {
      return ['var(--suit-club)', 'var(--suit-diamond)', 'var(--suit-red)', 'var(--suit-black)'][suit];
    }
    return suit === 1 || suit === 2 ? 'var(--suit-red)' : 'var(--suit-black)';
  }
  function maxSideW() {
    return Math.max(300, Math.min(640, Math.floor(window.innerWidth * 0.5)));
  }
  function applySideW() {
    const shell = document.querySelector('.app-shell');
    const resizer = el('paneResizer');
    if (!shell) return;
    if (prefs.sideW == null) {
      shell.style.removeProperty('--side-w');
      if (resizer) { resizer.setAttribute('aria-valuenow', '336'); resizer.setAttribute('aria-valuemax', String(maxSideW())); }
      return;
    }
    const w = Math.max(300, Math.min(maxSideW(), Math.round(prefs.sideW)));
    shell.style.setProperty('--side-w', w + 'px');
    if (resizer) { resizer.setAttribute('aria-valuenow', String(w)); resizer.setAttribute('aria-valuemax', String(maxSideW())); }
  }
  function initPaneResizer() {
    const resizer = el('paneResizer');
    if (!resizer) return;
    let dragging = false;
    resizer.addEventListener('pointerdown', e => {
      if (window.innerWidth < 960) return;
      dragging = true;
      resizer.classList.add('dragging');
      try { resizer.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      e.preventDefault();
    });
    resizer.addEventListener('pointermove', e => {
      if (!dragging) return;
      prefs.sideW = Math.max(300, Math.min(maxSideW(), Math.round(window.innerWidth - e.clientX - 12)));
      applySideW();
    });
    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('dragging');
      savePrefs();
    };
    resizer.addEventListener('pointerup', stopDrag);
    resizer.addEventListener('pointercancel', stopDrag);
    resizer.addEventListener('dblclick', () => { prefs.sideW = null; applySideW(); savePrefs(); });
    resizer.addEventListener('keydown', e => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        const cur = prefs.sideW != null ? prefs.sideW : 336;
        prefs.sideW = Math.max(300, Math.min(maxSideW(), cur + (e.key === 'ArrowLeft' ? 16 : -16)));
        applySideW(); savePrefs(); e.preventDefault();
      } else if (e.key === 'Home') {
        prefs.sideW = null; applySideW(); savePrefs(); e.preventDefault();
      }
    });
    window.addEventListener('resize', applySideW);
    applySideW();
  }

  function seatLabel(seat) {
    const n = app.state ? app.state.rules.playerCount : prefs.rules.playerCount;
    const base = n === 3
      ? ([t('seatSouth'), t('seatWest'), t('seatEast')][seat] || ('P' + (seat + 1)))
      : ([t('seatSouth'), t('seatWest'), t('seatNorth'), t('seatEast')][seat] || ('P' + (seat + 1)));
    if (app.playMode === 'solo' && seat === 0) return t('seatWithYou', { seat: base });
    if (app.playMode === 'p2p' && !app.isSpectator && seat === app.mySeat) return t('seatWithYou', { seat: base });
    return base;
  }

  function savePrefs() {
    prefs.felt = document.documentElement.dataset.felt || 'pine';
    prefs.fourColor = Boolean(el('helpFourColor')?.checked);
    prefs.sortBySuit = app.sortBySuit;
    prefs.aiLevel = Number(el('levelSelect')?.value) || 4;
    prefs.evalOn = app.evalOn;
    prefs.assistPolicy = app.assistPolicy;
    saveJSON(STORAGE_PREFS, prefs);
  }

  function activeMatchScores() {
    return app.playMode === 'solo' ? app.matchScoresSolo : app.matchScoresMulti;
  }
  function persistMatchScores() {
    if (app.playMode === 'solo') saveJSON(STORAGE_SCORES_SOLO, app.matchScoresSolo);
    else saveJSON(STORAGE_SCORES_MULTI, app.matchScoresMulti);
  }

  // ---- Language & Metadata ----
  function resolveInitialLang() {
    const qsLang = new URLSearchParams(location.search).get('lang');
    if (qsLang && window.messages[qsLang]) return qsLang;
    const saved = storeGet(STORAGE_LANG);
    if (saved && window.messages[saved]) return saved;
    return window.detectLanguage(navigator.languages, navigator.language);
  }

  function updateFeedbackLink() {
    const link = el('feedbackLink');
    if (!link) return;
    const ver = typeof RELEASE === 'string' ? RELEASE : 'v001';
    link.setAttribute(
      'href',
      'https://peterkuo.github.io/webApps/feedback/?app=cheat&v=' +
      encodeURIComponent(ver) + '&lang=' + encodeURIComponent(app.lang)
    );
  }

  function applyRichText(node, rawText) {
    // Minimal safe **bold** renderer (zero innerHTML risk!)
    node.textContent = '';
    const parts = String(rawText).split(/(\*\*[^*]+\*\*)/g);
    for (const part of parts) {
      if (part.startsWith('**') && part.endsWith('**')) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        node.append(strong);
      } else if (part) {
        node.append(document.createTextNode(part));
      }
    }
  }

  function applyLanguage(lang) {
    app.lang = window.messages[lang] ? lang : 'en';
    document.documentElement.lang = app.lang;
    document.documentElement.dir = app.lang === 'ar' ? 'rtl' : 'ltr';
    document.title = t('appTitle');

    for (const node of document.querySelectorAll('[data-text]')) {
      const key = node.dataset.text;
      if (key.startsWith('help') && key !== 'help') {
        applyRichText(node, t(key));
      } else {
        node.textContent = t(key);
      }
    }
    const verEl = el('version');
    if (verEl) {
      const rel = typeof RELEASE === 'string' ? RELEASE : 'v001';
      verEl.textContent = rel + ' by TaiOne';
    }
    const langSel = el('language');
    if (langSel) {
      const cur = storeGet(STORAGE_LANG) ? app.lang : 'auto';
      if (langSel.value !== cur) langSel.value = cur;
      const autoOpt = langSel.querySelector('option[value="auto"]');
      if (autoOpt) autoOpt.textContent = t('autoLang');
    }
    const swatchKeys = { warm: 'shellWarm', parchment: 'shellParchment', moss: 'shellMoss', stone: 'shellStone', pineDark: 'shellPineDark', walnut: 'shellWalnut' };
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      const label = t(swatchKeys[btn.dataset.swatch] || 'shellWarm');
      if (label) { btn.setAttribute('aria-label', label); btn.title = label; }
    });
    const shellGrp = el('helpShellSwatches');
    if (shellGrp && t('shellTheme')) shellGrp.setAttribute('aria-label', t('shellTheme'));
    const customLabel = el('helpShellColor')?.closest('.shell-swatch-custom');
    if (customLabel && t('shellCustom')) customLabel.title = t('shellCustom');
    const customInp = el('helpShellColor');
    if (customInp && t('shellCustom')) customInp.setAttribute('aria-label', t('shellCustom'));
    const resizer = el('paneResizer');
    if (resizer && t('resizerLabel')) { resizer.setAttribute('aria-label', t('resizerLabel')); resizer.title = t('resizerLabel'); }
    applyShellTheme();
    updateFeedbackLink();
    renderAll();
  }

  function populateSelects() {
    const langSel = el('language');
    langSel.textContent = '';
    const autoOpt = document.createElement('option');
    autoOpt.value = 'auto';
    autoOpt.textContent = t('autoLang');
    langSel.append(autoOpt);
    for (const [code, label] of Object.entries(window.LANG_NAMES)) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = label;
      langSel.append(opt);
    }

    const lvSel = el('levelSelect');
    lvSel.textContent = '';
    for (let lv = 1; lv <= 6; lv++) {
      const opt = document.createElement('option');
      opt.value = String(lv);
      opt.textContent = 'Lv.' + lv;
      lvSel.append(opt);
    }
    lvSel.value = String(prefs.aiLevel || 4);
  }

  function applyFelt(felt) {
    const ok = ['pine', 'linen', 'navy', 'dark'].includes(felt) ? felt : 'pine';
    document.documentElement.dataset.felt = ok;
    if (el('helpFeltSelect')) el('helpFeltSelect').value = ok;
    if (el('helpAiSpeedSelect')) el('helpAiSpeedSelect').value = prefs.aiSpeed || 'normal';
  }

  function syncFourColor(on) {
    if (el('helpFourColor')) el('helpFourColor').checked = Boolean(on);
    prefs.fourColor = Boolean(on);
    savePrefs();
    renderAll();
  }

  const AI_SPEED_MS = {
    slow:   { play: 1400, check: 950 },
    normal: { play: 900,  check: 650 },
    fast:   { play: 450,  check: 320 }
  };
  function currentSpeedTiming() {
    return AI_SPEED_MS[prefs.aiSpeed] || AI_SPEED_MS.normal;
  }
  function setAiWaitingFlag(waiting) {
    const felt = document.querySelector('.table-felt');
    if (!felt) return;
    if (waiting) felt.dataset.aiWaiting = '1';
    else delete felt.dataset.aiWaiting;
  }
  function flushPendingPacing() {
    if (app.aiTimer && app.aiPendingRun) {
      const fn = app.aiPendingRun;
      clearTimeout(app.aiTimer);
      app.aiTimer = null;
      app.aiPendingRun = null;
      setAiWaitingFlag(false);
      fn();
      return true;
    }
    return false;
  }

  // ---- Game Lifecycle ----
  function clearTimers() {
    if (app.aiTimer) { clearTimeout(app.aiTimer); app.aiTimer = null; }
    app.aiPendingRun = null;
    setAiWaitingFlag(false);
    if (app.revealTimer) { clearTimeout(app.revealTimer); app.revealTimer = null; }
  }

  function viewerSeatNow() {
    if (app.isSpectator) return -1;
    if (app.playMode === 'p2p') return app.mySeat;
    if (app.playMode === 'local') {
      const act = C.activeSeatForState(app.state);
      return (act >= 0 && !app.aiSeats[act]) ? act : app.mySeat;
    }
    return 0;
  }

  function canUseEvalByPolicy(seat) {
    if (app.playMode === 'solo') return true;
    if (app.assistPolicy === 'off') return false;
    if (app.assistPolicy === 'all') return true;
    if (app.assistPolicy === 'seat0') return seat === 0;
    return false;
  }

  function isEvalAllowedForSeat(seat) {
    return canUseEvalByPolicy(seat) && app.evalOn;
  }

  function toggleEval(fromHeaderToggle) {
    const vSeat = viewerSeatNow();
    if (!canUseEvalByPolicy(vSeat)) {
      showToast(t('assistPolicy') + ': ' + t('assistOff'));
      return;
    }
    app.evalOn = !app.evalOn;
    savePrefs();
    renderActionButtons();
    renderEval();
    if (fromHeaderToggle && app.evalOn && window.innerWidth > 959) {
      switchSideTab('eval');
    }
  }

  function pushSnapshot(st) {
    if (app.historyIdx < app.history.length - 1) {
      app.history = app.history.slice(0, app.historyIdx + 1);
    }
    app.history.push(C.cloneState(st));
    app.historyIdx = app.history.length - 1;
  }

  function initRoundState(opts) {
    clearTimers();
    const o = opts || {};
    app.selectedCards = [];
    app.hintCards = [];
    app.rankPickerOpen = false;
    app.resultDismissed = false;
    app.lastRevealKey = '';
    app.activePuzzleId = o.puzzleId || null;
    app.cryptoVerified = false;
    app.revealSlotRecords = [];
    const rules = C.normalizeRules(o.rules || prefs.rules);
    prefs.rules = rules;
    app.initialMatchScores = activeMatchScores().slice(0, rules.playerCount);

    const roundNo = ++app.roundCounter;
    app.p2pSyncedSeq = -1;
    app.p2pSyncedRound = -1;
    const seed = o.seed !== undefined ? o.seed : ((Date.now() ^ (roundNo * 2654435761)) >>> 0);
    app.state = o.customState ? C.cloneState(o.customState) : C.createGame({
      rules,
      seed,
      roundNo,
      dealer: o.dealer !== undefined ? o.dealer : 0,
      initialHands: o.initialHands
    });
    if (o.customState) {
      app.state.roundNo = roundNo;
      app.state.seq = 0;
      app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
    }

    // Resize AI seat flags safely to match playerCount
    const n = rules.playerCount;
    for (let s = 0; s < n; s++) {
      if (app.seatLevels[s] === undefined) app.seatLevels[s] = Number(el('levelSelect')?.value) || 4;
    }
    if (app.playMode === 'solo') {
      app.mySeat = 0;
      app.aiSeats = Array.from({ length: n }, (_, s) => s !== 0);
    }

    // Default declared rank to the rank viewer holds most of
    const vSeat = viewerSeatNow();
    if (vSeat >= 0 && app.state.hands[vSeat]?.length) {
      app.chosenRank = bestAutoRank(app.state.hands[vSeat]);
    } else {
      app.chosenRank = 0;
    }

    app.history = [C.cloneState(app.state)];
    app.historyIdx = 0;
    app.curtainSeat = -1;
    app.curtainUnlocked = true;
    maybeActivateCurtain();
    renderAll();
    scheduleNextAutoStep();
  }

  function bestAutoRank(hand) {
    const cnt = new Array(13).fill(0);
    for (const c of hand) cnt[C.faceOf(c)]++;
    let best = 0;
    for (let r = 1; r < 13; r++) if (cnt[r] > cnt[best]) best = r;
    return best;
  }

  function maybeActivateCurtain() {
    if (app.playMode !== 'local' || !app.state || app.state.phase === 'ended') {
      app.curtainUnlocked = true;
      app.curtainSeat = -1;
      return;
    }
    const humanCount = app.aiSeats.slice(0, app.state.rules.playerCount).filter(a => !a).length;
    if (humanCount < 2) {
      app.curtainUnlocked = true;
      app.curtainSeat = -1;
      return;
    }
    const active = C.activeSeatForState(app.state);
    if (active >= 0 && !app.aiSeats[active] && active !== app.curtainSeat) {
      app.curtainSeat = active;
      app.curtainUnlocked = false;
    }
  }

  function applyScoresIfEnded(prevPhase, nextState) {
    if (prevPhase !== 'ended' && nextState.phase === 'ended' && !app.activePuzzleId) {
      const n = nextState.rules.playerCount;
      const scores = activeMatchScores();
      for (let s = 0; s < n; s++) {
        scores[s] = C.cleanZero((scores[s] || 0) + (nextState.scores[s] || 0));
      }
      persistMatchScores();
    }
  }

  function verifyCryptoAtRoundEnd() {
    if (app.cryptoProtocol && app.state.phase === 'ended' && app.seatInitialSlots) {
      const proof = app.cryptoProtocol.buildProofBundle();
      const allCards = [];
      for (let s = 0; s < app.state.rules.playerCount; s++) allCards.push(...app.state.hands[s]);
      allCards.push(...app.state.pile, ...app.state.burned, ...app.state.autoDiscardedCards);
      const res = MP.verifyBluffIntegrity(proof, app.seatInitialSlots, app.revealSlotRecords, allCards);
      app.cryptoVerified = Boolean(res.ok);
    }
  }

  function commitAction(action, fromRemote) {
    if (!app.state || app.state.phase === 'ended') return false;
    // P2P guests NEVER run local rule engine on sanitized snapshots; send intent to host!
    if (app.playMode === 'p2p' && !app.isP2PHost && !fromRemote) {
      if (!app.transport || app.isSpectator) return false;
      const reqId = 'p2p_' + app.mySeat + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      app.transport.sendTo(app.transport.hostPeerId, {
        type: 'player_intent',
        seat: app.mySeat,
        action: Object.assign({}, action, {
          seat: app.mySeat,
          reqId,
          seq: app.state.seq || 0,
          controllerEpoch: app.state.controllerEpoch || 0
        })
      });
      app.selectedCards = [];
      app.hintCards = [];
      renderHand();
      renderActionButtons();
      return true;
    }

    const prevPhase = app.state.phase;
    let next;
    try {
      next = C.applyAction(app.state, action);
    } catch (err) {
      showToast(err.message);
      return false;
    }

    app.state = next;
    pushSnapshot(next);
    app.selectedCards = [];
    app.hintCards = [];
    app.rankPickerOpen = false;
    if (next.phase !== 'ended') app.resultDismissed = false;

    if (action.type === 'call' && next.lastReveal) {
      if (app.cryptoProtocol && app.cardToSlot && Array.isArray(next.lastReveal.cards)) {
        const slots = next.lastReveal.cards.map(c => app.cardToSlot.get(c)).filter(Number.isInteger);
        if (slots.length === next.lastReveal.cards.length) {
          app.revealSlotRecords.push({ slots, cards: next.lastReveal.cards.slice() });
          try {
            const proof = app.cryptoProtocol.buildProofBundle();
            const bundles = app.cryptoProtocol.participants.map(p => MP.releaseSlotBundle(p, slots));
            const check = MP.verifyBluffChallengeReveal(proof.relockedDeck, slots, bundles, proof.playerIds, next.lastReveal.cards);
            if (!check.ok) app.cryptoVerified = false;
          } catch { /* fallback to end-of-round check */ }
        }
      }
      app.showRevealUntil = Date.now() + 2600;
      if (app.revealTimer) clearTimeout(app.revealTimer);
      app.revealTimer = setTimeout(() => { renderCenterStage(); }, 2700);
    }

    if (next.phase === 'ended') {
      applyScoresIfEnded(prevPhase, next);
      verifyCryptoAtRoundEnd();
    }

    // Update default declared rank for next free lead
    const vSeat = viewerSeatNow();
    if (vSeat >= 0 && next.lastPlay === null && next.rules.mode === 'free' && next.hands[vSeat]?.length) {
      app.chosenRank = bestAutoRank(next.hands[vSeat]);
    }

    // P2P host ALWAYS broadcasts & syncs authoritative state (including after guest intent!)
    if (app.playMode === 'p2p' && app.isP2PHost && app.transport) {
      app.transport.broadcast({
        type: 'game_action',
        seat: action.seat,
        action: action.type,
        claimedRank: action.claimedRank,
        count: Array.isArray(action.cards) ? action.cards.length : undefined,
        turnNo: next.turnNo
      });
      syncP2PState();
    }

    maybeActivateCurtain();
    renderAll();
    scheduleNextAutoStep();
    return true;
  }

  function scheduleNextAutoStep() {
    if (app.aiTimer) { clearTimeout(app.aiTimer); app.aiTimer = null; }
    app.aiPendingRun = null;
    setAiWaitingFlag(false);
    if (!app.state || app.state.phase === 'ended') return;
    if (app.playMode === 'p2p' && !app.isP2PHost) return;

    const active = C.activeSeatForState(app.state);
    if (active < 0) return;
    if (app.aiSeats[active]) {
      const timing = currentSpeedTiming();
      const delay = app.state.phase === 'playing' ? timing.play : timing.check;
      const expectedEpoch = app.state.controllerEpoch || 0;
      const expectedTurnNo = app.state.turnNo;
      const runMove = () => {
        app.aiTimer = null;
        app.aiPendingRun = null;
        setAiWaitingFlag(false);
        if (!app.state || app.state.phase === 'ended') return;
        if ((app.state.controllerEpoch || 0) !== expectedEpoch || app.state.turnNo !== expectedTurnNo) return;
        const curActive = C.activeSeatForState(app.state);
        if (curActive < 0 || !app.aiSeats[curActive]) return;
        const vis = C.visibleStateFor(app.state, curActive);
        const lv = app.seatLevels[curActive] || Number(el('levelSelect')?.value) || 4;
        const act = AI.chooseAction(vis, lv, app.state.seed + app.state.turnNo * 31);
        act.controllerEpoch = expectedEpoch;
        commitAction(act, false);
      };
      app.aiPendingRun = runMove;
      setAiWaitingFlag(true);
      app.aiTimer = setTimeout(runMove, delay);
    }
  }

  // ---- Undo / Forward (Strict Computer Consent vs Human Consent Rule) ----
  function performUndo() {
    if (app.playMode === 'p2p') {
      if (app.isSpectator) return;
      if (app.isP2PHost) {
        if (app.historyIdx <= 0) { showToast(t('disabledHintNoLast')); return; }
        if (app.peerSeatMap.size === 0) { applyUndoNow(); return; }
        if (app.transport) {
          app.transport.broadcast({ type: 'undo_request', fromSeat: app.mySeat });
          showToast(t('waitingPeer', { name: seatLabel((app.mySeat + 1) % app.state.rules.playerCount) }));
        }
      } else {
        if (!app.state || app.state.turnNo <= 0) { showToast(t('disabledHintNoLast')); return; }
        if (app.transport) {
          app.transport.sendTo(app.transport.hostPeerId, { type: 'undo_request', fromSeat: app.mySeat });
          showToast(t('waitingPeer', { name: seatLabel(0) }));
        }
      }
      return;
    }
    if (app.historyIdx <= 0) { showToast(t('disabledHintNoLast')); return; }
    const humanCount = app.aiSeats.slice(0, app.state.rules.playerCount).filter(a => !a).length;
    if (app.playMode === 'local' && humanCount >= 2) {
      app.pendingUndoIsP2P = false;
      app.pendingUndoRequesterPeer = null;
      app.pendingUndoFromSeat = viewerSeatNow();
      el('undoReqDesc').textContent = t('undoRequestDesc', { name: seatLabel(app.pendingUndoFromSeat) });
      el('undoReqDialog').showModal();
      return;
    }
    applyUndoNow();
  }

  function applyUndoNow() {
    clearTimers();
    if (app.historyIdx <= 0) return;
    // In Solo mode step back to the player's previous turn so they can immediately retry
    let target = app.historyIdx - 1;
    if (app.playMode === 'solo') {
      while (target > 0 && C.activeSeatForState(app.history[target]) !== 0) target--;
    }
    const nextSeq = (app.state ? (app.state.seq || 0) : 0) + 1;
    const nextEpoch = (app.state ? (app.state.controllerEpoch || 0) : 0) + 1;
    app.historyIdx = Math.max(0, target);
    app.state = C.cloneState(app.history[app.historyIdx]);
    app.state.seq = nextSeq;
    app.state.controllerEpoch = nextEpoch;
    app.selectedCards = [];
    app.hintCards = [];
    app.showRevealUntil = 0;
    if (app.playMode === 'p2p' && app.isP2PHost && app.transport) syncP2PState();
    renderAll();
    showToast(t('undoAccepted'));
  }

  function performForward() {
    if (app.historyIdx >= app.history.length - 1) return;
    clearTimers();
    const nextSeq = (app.state ? (app.state.seq || 0) : 0) + 1;
    const nextEpoch = (app.state ? (app.state.controllerEpoch || 0) : 0) + 1;
    app.historyIdx++;
    app.state = C.cloneState(app.history[app.historyIdx]);
    app.state.seq = nextSeq;
    app.state.controllerEpoch = nextEpoch;
    app.selectedCards = [];
    app.hintCards = [];
    if (app.playMode === 'p2p' && app.isP2PHost && app.transport) syncP2PState();
    renderAll();
    scheduleNextAutoStep();
  }

  // ---- Rendering ----
  function renderTopMeta() {
    const badge = el('modeBadge');
    if (badge) {
      badge.textContent = app.activePuzzleId ? t('modePuzzle')
        : app.isSpectator ? t('modeSpectate')
        : app.playMode === 'local' ? t('modeLocal')
        : app.playMode === 'p2p' ? t('modeP2P')
        : t('modeSolo');
    }
    if (el('ruleTag')) el('ruleTag').textContent = C.ruleSummaryTag(app.state.rules);
    if (el('pileTag')) el('pileTag').textContent = t('pileStatus', { p: app.state.pile.length, b: app.state.burnedCount });
    const cBadge = el('cryptoBadge');
    if (cBadge) {
      cBadge.hidden = !(app.playMode === 'p2p' || app.cryptoVerified);
      cBadge.textContent = t('cryptoVerifiedBadge');
    }
    const hBadge = el('hostAiBadge');
    const hasAi = app.aiSeats.slice(0, app.state.rules.playerCount).some(Boolean);
    if (hBadge) {
      hBadge.hidden = !(app.playMode === 'p2p' && hasAi);
      hBadge.textContent = t('cryptoHostAiNote');
    }
    const lvSel = el('levelSelect');
    if (lvSel) lvSel.hidden = !hasAi;
  }

  function renderOpponents() {
    const n = app.state.rules.playerCount;
    const active = C.activeSeatForState(app.state);
    const lastSeat = app.state.lastPlay ? app.state.lastPlay.seat : -1;
    const vSeat = viewerSeatNow();
    const order = n === 3 ? [1, 2] : [1, 2, 3];

    for (let slot = 1; slot <= 3; slot++) {
      const box = el('seat' + slot);
      if (!box) continue;
      if (slot > n - 1) {
        box.hidden = true;
        continue;
      }
      box.hidden = false;
      const seat = app.playMode === 'p2p' && vSeat >= 0 ? (vSeat + slot) % n : order[slot - 1];
      const cnt = C.handCountOf(app.state, seat);
      box.classList.toggle('active', active === seat);
      box.classList.toggle('target-last', lastSeat === seat && app.state.phase !== 'ended');

      el('seat' + slot + 'Name').textContent = seatLabel(seat);
      el('seat' + slot + 'Role').textContent = app.aiSeats[seat] ? (t('roleAI') + ' ' + (app.seatLevels[seat] || 4)) : t('roleHuman');
      const cntEl = el('seat' + slot + 'Count');
      cntEl.textContent = String(cnt);
      cntEl.classList.toggle('urgent', cnt <= 2 && cnt > 0);

      const flag = el('seat' + slot + 'Flag');
      if (app.state.lastPlay && app.state.lastPlay.seat === seat && app.state.lastPlay.isLastCards) {
        flag.hidden = false;
        flag.textContent = t('flagLast');
      } else if (app.state.passedSeats.includes(seat)) {
        flag.hidden = false;
        flag.textContent = t('flagPassed');
      } else {
        flag.hidden = true;
      }

      const backs = el('seat' + slot + 'Backs');
      backs.textContent = '';
      const show = Math.min(cnt, 10);
      for (let i = 0; i < show; i++) {
        const sp = document.createElement('span');
        sp.className = 'pcard-mini-back';
        backs.append(sp);
      }
    }
    // Suppress unused warning
    void order;
  }

  function renderCenterStage() {
    const st = app.state;
    const maskPrivate = app.playMode === 'local' && !app.curtainUnlocked;
    const vSeat = viewerSeatNow();
    const active = C.activeSeatForState(st);
    const vis = C.visibleStateFor(st, maskPrivate ? -1 : vSeat);

    // Discard pile visual stack depth
    const pCount = st.pile.length;
    const pileEl = el('discardPile');
    const depth = pCount === 0 ? 0 : pCount <= 4 ? 1 : pCount <= 12 ? 2 : 3;
    pileEl.dataset.depth = String(depth);
    pileEl.textContent = '';
    const layerCount = depth;
    for (let i = 0; i < layerCount; i++) {
      const layer = document.createElement('div');
      layer.className = 'pile-layer' + (i === layerCount - 1 ? ' top' : '');
      const off = (i - (layerCount - 1)) * 4;
      layer.style.transform = `translate(${off}px, ${off}px) rotate(${off * 0.6}deg)`;
      pileEl.append(layer);
    }
    const badge = el('pileCountBadge');
    badge.textContent = String(pCount);
    badge.classList.toggle('huge', pCount >= 12);

    // Current claim badge
    const claimLabel = el('claimLabel');
    const claimBig = el('claimBig');
    const claimBy = el('claimBy');
    const claimAlert = el('claimAlert');

    if (st.lastPlay) {
      claimLabel.textContent = t('currentClaim');
      claimBig.textContent = t('claimSummary', { n: st.lastPlay.count, r: C.rankLabel(st.lastPlay.rank) });
      claimBy.textContent = t('claimedBy', { name: seatLabel(st.lastPlay.seat) });
      const guaranteed = !maskPrivate && vSeat >= 0 && C.isGuaranteedBluff(vis, st.lastPlay);
      claimAlert.hidden = !guaranteed;
      if (guaranteed) claimAlert.textContent = t('mustBeBluff');
    } else if (st.rules.mode === 'sequential') {
      claimLabel.textContent = t('requiredRank');
      claimBig.textContent = C.rankLabel(st.nextRank);
      claimBy.textContent = '';
      claimAlert.hidden = true;
    } else {
      claimLabel.textContent = t('currentClaim');
      claimBig.textContent = t('leadFree');
      claimBy.textContent = '';
      claimAlert.hidden = true;
    }

    const recentBox = el('recentSeatPlays');
    if (recentBox) {
      recentBox.replaceChildren();
      const lastBySeat = new Map();
      let latestSeat = -1;
      const logItems = Array.isArray(vis.log) ? vis.log : [];
      for (let i = logItems.length - 1; i >= 0; i--) {
        const ev = logItems[i];
        if (!ev) continue;
        if (ev.type === 'challenge' || ev.type === 'burn') break;
        if (ev.type === 'play' || ev.type === 'pass') {
          if (!lastBySeat.has(ev.seat)) lastBySeat.set(ev.seat, ev);
          if (latestSeat === -1 && ev.type === 'play') latestSeat = ev.seat;
        }
      }
      if (lastBySeat.size > 0) {
        const pc = st.rules.playerCount || 4;
        for (let s = 0; s < pc; s++) {
          const ev = lastBySeat.get(s);
          if (!ev) continue;
          const cell = document.createElement('div');
          cell.className = 'rsp-item ' + (s === latestSeat ? 'is-latest' : 'is-older');
          const lbl = document.createElement('span');
          lbl.className = 'rsp-name';
          lbl.textContent = seatLabel(s);
          cell.append(lbl);
          if (ev.type === 'play') {
            const backs = document.createElement('span');
            backs.className = 'rsp-backs';
            const n = Math.min(ev.count || 1, 4);
            for (let k = 0; k < n; k++) {
              const b = document.createElement('span');
              b.className = 'pcard-mini-back';
              backs.append(b);
            }
            const tag = document.createElement('span');
            tag.className = 'rsp-claim';
            tag.textContent = t('claimSummary', { n: ev.count, r: C.rankLabel(ev.rank) });
            cell.append(backs, tag);
          } else {
            const tag = document.createElement('span');
            tag.className = 'rsp-tag';
            tag.textContent = t('actPass');
            cell.append(tag);
          }
          recentBox.append(cell);
        }
      }
    }

    // Turn banner
    const tb = el('turnBanner');
    tb.className = 'turn-banner';
    if (st.phase === 'ended') {
      tb.textContent = st.winner >= 0 ? t('roundWinSub', { name: seatLabel(st.winner) }) : t('roundDraw');
    } else if ((st.phase === 'final_challenge' || st.phase === 'seq_challenge') && active === vSeat) {
      tb.classList.add(st.phase === 'final_challenge' ? 'alert' : 'warn');
      const key = st.phase === 'final_challenge' ? 'yourFinalChallenge' : 'yourChallenge';
      tb.textContent = t(key, { name: seatLabel(st.lastPlay.seat), n: st.lastPlay.count, r: C.rankLabel(st.lastPlay.rank) });
    } else if (active === vSeat) {
      if (st.rules.mode === 'sequential') {
        tb.textContent = t('yourTurnSeq', { r: C.rankLabel(st.nextRank) });
      } else if (st.lastPlay === null) {
        tb.textContent = t('yourTurnLead');
      } else {
        tb.textContent = t('yourTurn');
      }
    } else if (active >= 0) {
      tb.textContent = app.aiSeats[active] ? t('aiTurn', { name: seatLabel(active) }) : t('waitingPeer', { name: seatLabel(active) });
    }

    // Challenge reveal flip strip
    const revStrip = el('revealStrip');
    const showRev = st.lastReveal && (Date.now() < app.showRevealUntil || st.phase === 'ended');
    revStrip.hidden = !showRev;
    if (showRev) {
      const r = st.lastReveal;
      revStrip.className = 'reveal-strip ' + (r.isBluff ? 'caught' : 'honest');
      el('revealHeadline').textContent = r.isBluff
        ? t('revealCaught', { target: seatLabel(r.target), p: r.pileSize })
        : t('revealHonest', { challenger: seatLabel(r.challenger), p: r.pileSize });
      const cardsBox = el('revealCards');
      cardsBox.textContent = '';
      for (const c of r.cards) {
        const isTrue = C.faceOf(c) === r.rank;
        const item = document.createElement('div');
        item.className = 'rev-card-item';
        item.innerHTML = PC.renderCardSVG(c, { fourColor: prefs.fourColor });
        const tag = document.createElement('span');
        tag.className = 'rev-tag ' + (isTrue ? 'ok' : 'lie');
        tag.textContent = isTrue ? ('✓ ' + t('tagTrue')) : ('✗ ' + t('tagLie'));
        item.append(tag);
        cardsBox.append(item);
      }
      el('revealSub').textContent = t('revealCardsNote', { n: r.count, r: C.rankLabel(r.rank) });
    }

    // Auto-discarded quads banner
    const qStrip = el('autoQuadStrip');
    if (st.autoDiscarded.length > 0) {
      const latest = st.autoDiscarded[st.autoDiscarded.length - 1];
      qStrip.hidden = false;
      qStrip.textContent = t('quadAutoMsg', { name: seatLabel(latest.seat), r: C.rankLabel(latest.rank) });
    } else {
      qStrip.hidden = true;
    }

    // Puzzle banner
    const pzBanner = el('puzzleBanner');
    if (app.activePuzzleId) {
      const pz = C.PUZZLES.find(p => p.id === app.activePuzzleId);
      pzBanner.hidden = !pz;
      if (pz) el('puzzleTitle').textContent = t(pz.titleKey) + ' — ' + t(pz.descKey);
    } else {
      pzBanner.hidden = true;
    }
  }

  function renderRankPicker() {
    const bar = el('rankPickerBar');
    const pill = el('rankPillBtn');
    bar.textContent = '';
    const st = app.state;
    const vSeat = viewerSeatNow();
    const isFreeLead = st.phase === 'playing' && st.rules.mode === 'free' && st.lastPlay === null && C.activeSeatForState(st) === vSeat;
    const forcedRank = st.rules.mode === 'sequential' ? st.nextRank : st.currentRank;
    const displayRank = isFreeLead ? app.chosenRank : (forcedRank !== null && forcedRank !== undefined ? forcedRank : app.chosenRank);

    if (!isFreeLead) app.rankPickerOpen = false;
    if (pill) {
      pill.disabled = !isFreeLead;
      pill.setAttribute('aria-expanded', app.rankPickerOpen ? 'true' : 'false');
      pill.textContent = isFreeLead
        ? t('declarePillFree', { r: C.rankLabel(displayRank) })
        : t('declarePillLocked', { r: C.rankLabel(displayRank) });
    }
    bar.hidden = !(isFreeLead && app.rankPickerOpen);
    if (bar.hidden) return;

    const hand = vSeat >= 0 && app.curtainUnlocked ? (st.hands[vSeat] || []) : [];
    const ownSet = new Set(hand.map(c => C.faceOf(c)));

    for (let r = 0; r < 13; r++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rank-chip';
      btn.textContent = C.rankLabel(r);
      btn.dataset.rank = String(r);
      if (app.chosenRank === r) btn.classList.add('selected');
      if (ownSet.has(r)) btn.classList.add('has-own');
      btn.onclick = () => {
        app.chosenRank = r;
        app.rankPickerOpen = false;
        renderRankPicker();
        renderSelectionPreview();
      };
      bar.append(btn);
    }
  }

  function renderSelectionPreview() {
    const prev = el('selectionPreview');
    const maxPlay = Math.min(app.state.rules.maxPlayCount, (app.state.hands[viewerSeatNow()] || []).length || app.state.rules.maxPlayCount);
    if (!app.selectedCards.length) {
      prev.textContent = t('selNone', { max: maxPlay });
      return;
    }
    const r = targetClaimRank();
    const honest = app.selectedCards.every(c => C.faceOf(c) === r);
    prev.textContent = t(honest ? 'selPreviewHonest' : 'selPreviewBluff', {
      n: app.selectedCards.length,
      r: C.rankLabel(r)
    });
  }

  function targetClaimRank() {
    if (app.state.rules.mode === 'sequential') return app.state.nextRank;
    if (app.state.lastPlay !== null) return app.state.currentRank;
    return app.chosenRank;
  }

  function renderHand() {
    const curtain = el('passCurtain');
    const shouldHideHand = app.playMode === 'local' && !app.curtainUnlocked;
    // Sync #passCurtain.hidden BEFORE any early return!
    if (curtain) {
      curtain.hidden = !shouldHideHand;
      if (shouldHideHand && app.curtainSeat >= 0) {
        el('curtainTitle').textContent = t('passTitle');
        el('curtainDesc').textContent = t('passDesc', { name: seatLabel(app.curtainSeat) });
      }
    }

    const box = el('playerHand');
    box.textContent = '';
    const vSeat = viewerSeatNow();
    if (shouldHideHand || vSeat < 0) {
      el('seat0Count').textContent = vSeat >= 0 ? String(C.handCountOf(app.state, vSeat)) : '0';
      return;
    }

    el('seat0Name').textContent = seatLabel(vSeat);
    el('seat0Role').textContent = app.isSpectator ? t('modeSpectate') : t('roleHuman');
    const hand = C.sortHand(app.state.hands[vSeat] || [], app.sortBySuit);
    el('seat0Count').textContent = String(hand.length);
    const canInteract = app.state.phase === 'playing' && C.activeSeatForState(app.state) === vSeat;

    for (const c of hand) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'card-btn';
      btn.dataset.card = String(c);
      const isSel = app.selectedCards.includes(c);
      const isHint = app.hintCards.includes(c);
      if (isSel) btn.classList.add('selected');
      if (isHint) btn.classList.add('hinted');
      btn.setAttribute('aria-label', C.cardLabel(c));
      btn.setAttribute('aria-pressed', isSel ? 'true' : 'false');
      btn.disabled = !canInteract;
      btn.innerHTML = PC.renderCardSVG(c, { selected: isSel, hinted: isHint, fourColor: prefs.fourColor });
      btn.onclick = () => toggleCardSelection(c);
      box.append(btn);
    }
    renderSelectionPreview();
  }

  function toggleCardSelection(cardId) {
    const idx = app.selectedCards.indexOf(cardId);
    if (idx !== -1) {
      app.selectedCards.splice(idx, 1);
    } else {
      const maxC = app.state.rules.maxPlayCount;
      if (app.selectedCards.length >= maxC) {
        showToast(t('selNone', { max: maxC }));
        return;
      }
      app.selectedCards.push(cardId);
      // Convenience: on Free Lead auto-match declared rank to first selected card
      if (app.state.rules.mode === 'free' && app.state.lastPlay === null && app.selectedCards.length === 1) {
        app.chosenRank = C.faceOf(cardId);
      }
    }
    renderHand();
    renderRankPicker();
    renderActionButtons();
  }

  function renderActionButtons() {
    // ALWAYS update shared toolbar buttons BEFORE any early return!
    const undoBtn = el('undoBtn');
    const redoBtn = el('redoBtn');
    const evalBtn = el('evalToggleBtn');
    const isP2PGuest = app.playMode === 'p2p' && !app.isP2PHost;
    if (undoBtn) {
      undoBtn.disabled = app.isSpectator || (isP2PGuest ? (!app.state || app.state.turnNo <= 0) : app.historyIdx <= 0);
    }
    if (redoBtn) {
      redoBtn.disabled = app.isSpectator || isP2PGuest || app.historyIdx >= app.history.length - 1;
    }
    if (evalBtn) evalBtn.setAttribute('aria-pressed', app.evalOn ? 'true' : 'false');
    if (el('sortBtn')) el('sortBtn').textContent = t(app.sortBySuit ? 'sortRank' : 'sortSuit');

    const callBtn = el('callBluffBtn');
    const playBtn = el('playBtn');
    const passBtn = el('passBtn');
    const clearBtn = el('clearSelBtn');

    if (!app.state || app.isSpectator) {
      callBtn.disabled = playBtn.disabled = passBtn.disabled = clearBtn.disabled = true;
      callBtn.classList.remove('danger');
      clearBtn.hidden = true;
      return;
    }

    const vSeat = viewerSeatNow();
    const vis = C.visibleStateFor(app.state, vSeat);
    const isChallengeWindow = vis.phase === 'final_challenge' || vis.phase === 'seq_challenge';
    const canCall = C.canCallNow(vis);

    callBtn.disabled = !canCall;
    callBtn.classList.toggle('danger', canCall);
    playBtn.disabled = !(C.canPlayNow(vis) && app.selectedCards.length >= 1);
    clearBtn.disabled = app.selectedCards.length === 0;
    clearBtn.hidden = app.selectedCards.length === 0;

    if (isChallengeWindow && C.activeSeatForState(app.state) === vSeat) {
      passBtn.textContent = t('actNoCall');
      passBtn.disabled = false;
    } else {
      passBtn.textContent = t('actPass');
      passBtn.disabled = !C.canPassNow(vis);
    }
  }

  function renderScoreboard() {
    const grid = el('scoreboardGrid');
    grid.textContent = '';
    const n = app.state.rules.playerCount;
    const scores = activeMatchScores();
    for (let s = 0; s < n; s++) {
      const cell = document.createElement('div');
      cell.className = 'sb-cell';
      const nm = document.createElement('span');
      nm.className = 'sb-name';
      nm.textContent = seatLabel(s);
      nm.title = seatLabel(s);
      const val = document.createElement('span');
      const v = C.cleanZero(scores[s] || 0);
      val.className = 'sb-val ' + (v > 0 ? 'pos' : v < 0 ? 'neg' : '');
      val.textContent = (v > 0 ? '+' : '') + v;
      cell.append(nm, val);
      grid.append(cell);
    }
    el('scoreScopeNote').textContent = app.playMode === 'solo' ? t('scoreScopeSolo') : t('scoreScopeMulti');
  }

  function renderTracker() {
    const st = app.state;
    const vSeat = viewerSeatNow();
    const maskPrivate = app.playMode === 'local' && !app.curtainUnlocked;
    const vis = C.visibleStateFor(st, maskPrivate ? -1 : vSeat);
    const matrix = el('deckMatrix');
    matrix.textContent = '';

    const mineSet = new Set(!maskPrivate && vSeat >= 0 ? (vis.hands[vSeat] || []) : []);
    const goneSet = new Set([...(vis.autoDiscardedCards || []), ...(vis.publicBurned || [])]);
    const knownOwner = new Map();
    if (!maskPrivate) {
      for (let s = 0; s < st.rules.playerCount; s++) {
        if (s === vSeat) continue;
        for (const c of vis.knownOpponentCards[s] || []) knownOwner.set(c, s);
      }
    }

    const shortSeat = s => {
      if (st.rules.playerCount === 3) return ['S', 'W', 'E'][s] || ('P' + s);
      return ['S', 'W', 'N', 'E'][s] || ('P' + s);
    };

    for (let suit = 3; suit >= 0; suit--) {
      const row = document.createElement('div');
      row.className = 'dm-row';
      const sLbl = document.createElement('span');
      sLbl.className = 'dm-suit';
      sLbl.style.color = trackerSuitColor(suit);
      sLbl.textContent = PC.SUIT_SYMBOLS[suit];
      row.append(sLbl);
      for (let f = 0; f < 13; f++) {
        const cid = PC.makeCard(suit, f);
        const cell = document.createElement('div');
        cell.className = 'dm-cell';
        if (maskPrivate) {
          cell.classList.add('hidden-mask');
          cell.textContent = '·';
        } else if (mineSet.has(cid)) {
          cell.classList.add('mine');
          cell.textContent = PC.FACE_LABELS[f];
        } else if (knownOwner.has(cid)) {
          cell.classList.add('known');
          cell.textContent = shortSeat(knownOwner.get(cid));
          cell.title = PC.cardLabel(cid) + ' → ' + seatLabel(knownOwner.get(cid));
        } else if (goneSet.has(cid)) {
          cell.classList.add('gone');
          cell.textContent = PC.FACE_LABELS[f];
        } else {
          cell.textContent = PC.FACE_LABELS[f];
        }
        row.append(cell);
      }
      matrix.append(row);
    }

    el('trackerSummary').textContent = `${mineSet.size} / ${knownOwner.size} / ${goneSet.size}`;

    // Cumulative Round Claims Bar (Red Alert if hand + claimed > 4!)
    const ccGrid = el('claimCounterGrid');
    ccGrid.textContent = '';
    let anyOver = false;
    const ownByRank = new Array(13).fill(0);
    for (const c of mineSet) ownByRank[C.faceOf(c)]++;
    for (let r = 0; r < 13; r++) {
      const claimed = vis.claimedCountsByRank[r] || 0;
      const own = ownByRank[r];
      const ownInPile = maskPrivate ? 0 : (vis.myTruePlayedInPile[r] || 0);
      const gone = [...goneSet].filter(c => C.faceOf(c) === r).length;
      const totalCheck = claimed + own + gone - Math.min(ownInPile, claimed);
      const isOver = claimed > 0 && totalCheck > 4;
      if (isOver) anyOver = true;

      const cell = document.createElement('div');
      cell.className = 'cc-cell' + (isOver ? ' over' : claimed > 0 ? ' active' : '');
      const rr = document.createElement('span');
      rr.className = 'cc-r';
      rr.textContent = C.rankLabel(r);
      const vv = document.createElement('span');
      vv.className = 'cc-v';
      vv.textContent = String(claimed);
      cell.append(rr, vv);
      ccGrid.append(cell);
    }
    el('claimOverBadge').hidden = !anyOver;
  }

  function renderLog() {
    const ol = el('moveLog');
    ol.textContent = '';
    const vSeat = viewerSeatNow();
    const vis = C.visibleStateFor(app.state, vSeat);
    const items = vis.log.slice(-40);
    for (const ev of items) {
      const li = document.createElement('li');
      if (ev.type === 'play') {
        li.textContent = t('logPlay', { name: seatLabel(ev.seat), n: ev.count, r: C.rankLabel(ev.rank) });
      } else if (ev.type === 'pass') {
        li.textContent = t('logPass', { name: seatLabel(ev.seat) });
      } else if (ev.type === 'no_call') {
        li.textContent = t('logNoCall', { name: seatLabel(ev.seat) });
      } else if (ev.type === 'burn') {
        li.className = 'ev-burn';
        li.textContent = t('logBurn', { n: ev.count });
      } else if (ev.type === 'challenge') {
        li.className = ev.isBluff ? 'ev-challenge' : 'ev-honest';
        const baseTxt = t(ev.isBluff ? 'logChallengeHit' : 'logChallengeMiss', {
          c: seatLabel(ev.seat), t: seatLabel(ev.target),
          n: ev.count, r: C.rankLabel(ev.rank), p: ev.pileSize
        });
        const cardsTxt = Array.isArray(ev.cards) && ev.cards.length
          ? ' [' + ev.cards.map(C.cardLabel).join(' ') + ']'
          : '';
        li.textContent = baseTxt + cardsTxt;
      } else if (ev.type === 'quad_discard') {
        li.className = 'ev-quad';
        li.textContent = t('logQuad', { name: seatLabel(ev.seat), r: C.rankLabel(ev.rank) });
      }
      ol.append(li);
    }
    ol.scrollTop = ol.scrollHeight;
  }

  function formatEvalAction(item) {
    if (item.kind === 'call') return t('actCallBluff');
    if (item.kind === 'no_call') return t('actNoCall');
    if (item.kind === 'pass') return t('actPass');
    const a = item.action;
    const cardsTxt = a.cards.map(C.cardLabel).join(' ');
    const tag = item.isHonest ? t('tagTrue') : t('tagLie');
    return `${a.cards.length}×${C.rankLabel(a.claimedRank)} [${cardsTxt}] (${tag})`;
  }

  function renderEval() {
    const body = el('evalBody');
    const tag = el('evalStatusTag');
    const mobileBar = el('mobileEvalBar');
    const vSeat = viewerSeatNow();
    const policyOk = canUseEvalByPolicy(vSeat);
    const allowed = policyOk && app.evalOn;
    tag.textContent = allowed ? t('evalOn') : t('evalOff');
    tag.setAttribute('aria-pressed', allowed ? 'true' : 'false');
    tag.classList.toggle('on', allowed);
    tag.disabled = !policyOk;
    body.textContent = '';

    if (!allowed || (app.playMode === 'local' && !app.curtainUnlocked)) {
      const p = document.createElement('p');
      p.className = 'eval-empty';
      p.textContent = t('evalPrompt');
      body.append(p);
      mobileBar.hidden = true;
      return;
    }

    const vis = C.visibleStateFor(app.state, vSeat);
    if (vis.phase === 'ended' || C.activeSeatForState(app.state) !== vSeat) {
      const p = document.createElement('p');
      p.className = 'eval-empty';
      p.textContent = t('evalNoMove');
      body.append(p);
      mobileBar.hidden = true;
      return;
    }

    const res = AI.evaluatePosition(vis, { level: Number(el('levelSelect')?.value) || 4 });
    if (res.pBluff !== null) {
      const pBox = document.createElement('div');
      pBox.className = 'eval-prob-box';
      const pct = Math.round(res.pBluff * 100);
      const row = document.createElement('div');
      row.className = 'eval-prob-row';
      row.innerHTML = '';
      const lbl = document.createElement('span');
      lbl.textContent = t('evalBluffOdds');
      const val = document.createElement('span');
      val.textContent = res.guaranteedBluff ? t('evalGuaranteed') : (pct + '%');
      row.append(lbl, val);

      const bar = document.createElement('div');
      bar.className = 'eval-prob-bar';
      const fill = document.createElement('div');
      fill.className = 'eval-prob-fill ' + (pct >= 65 ? 'high' : pct >= 38 ? 'mid' : '');
      fill.style.width = pct + '%';
      bar.append(fill);

      const rRow = document.createElement('div');
      rRow.className = 'eval-reasons';
      for (const rk of res.reasons) {
        const sp = document.createElement('span');
        sp.className = 'reason-tag';
        sp.textContent = t(rk);
        rRow.append(sp);
      }
      pBox.append(row, bar, rRow);
      body.append(pBox);
    }

    const list = document.createElement('div');
    list.className = 'eval-rank-list';
    res.ranked.forEach((item, idx) => {
      const div = document.createElement('div');
      div.className = 'eval-rank-item' + (idx === 0 ? ' best' : '');
      const nm = document.createElement('span');
      nm.textContent = formatEvalAction(item);
      const ev = document.createElement('span');
      ev.className = 'eval-ev';
      const v = C.cleanZero(Math.round(item.ev * 10) / 10);
      ev.textContent = (v > 0 ? '+' : '') + v.toFixed(1) + ' EV';
      div.append(nm, ev);
      list.append(div);
    });
    body.append(list);

    if (res.best) {
      mobileBar.hidden = false;
      mobileBar.textContent = t('evalAdvicePrefix') + ' ' + formatEvalAction(res.best);
    } else {
      mobileBar.hidden = true;
    }
  }

  function renderRoundResult() {
    const ov = el('roundResult');
    const reopenBtn = el('showResultBtn');
    if (app.state.phase !== 'ended') {
      ov.hidden = true;
      if (reopenBtn) reopenBtn.hidden = true;
      return;
    }
    ov.hidden = app.resultDismissed;
    if (reopenBtn) reopenBtn.hidden = !app.resultDismissed;
    const st = app.state;
    el('resultHeadline').textContent = st.winner >= 0 ? t('roundComplete') : t('roundDraw');
    el('resultSub').textContent = st.winner >= 0
      ? t('roundWinSub', { name: seatLabel(st.winner) })
      : t('roundDrawSub');
    const cr = el('resultCrypto');
    cr.hidden = !app.cryptoVerified;
    cr.textContent = t('cryptoOkMsg');

    const sc = el('resultScores');
    sc.textContent = '';
    for (let s = 0; s < st.rules.playerCount; s++) {
      const box = document.createElement('div');
      box.className = 'res-score-box';
      const d = C.cleanZero(st.scores[s] || 0);
      box.textContent = `${seatLabel(s)}: ${(d > 0 ? '+' : '') + d}`;
      sc.append(box);
    }

    const sd = el('showdownDetails');
    sd.textContent = '';
    for (let s = 0; s < st.rules.playerCount; s++) {
      const row = document.createElement('div');
      row.className = 'sd-row';
      const left = document.createElement('strong');
      left.textContent = seatLabel(s) + ` (${st.hands[s].length})`;
      const right = document.createElement('span');
      right.textContent = st.hands[s].length ? st.hands[s].map(C.cardLabel).join(' ') : '✓';
      row.append(left, right);
      sd.append(row);
    }
  }

  function renderAll() {
    if (!app.state) return;
    renderTopMeta();
    renderOpponents();
    renderCenterStage();
    renderRankPicker();
    renderHand();
    renderActionButtons();
    renderScoreboard();
    renderTracker();
    renderLog();
    renderEval();
    renderRoundResult();
  }

  // ---- Tabs ----
  function switchMobileTab(tabName) {
    document.querySelector('.workspace').dataset.tab = tabName;
    for (const btn of document.querySelectorAll('.tab-btn')) {
      btn.classList.toggle('active', btn.dataset.tabTarget === tabName);
    }
  }
  function switchSideTab(tabName) {
    el('paneSide').dataset.sideTab = tabName;
    for (const btn of document.querySelectorAll('.side-tab-btn')) {
      const on = btn.dataset.sideTarget === tabName;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    }
  }

  // ---- Mode / Variants / Seat Config Dialog ----
  function renderSeatConfigUI() {
    const box = el('seatConfigBox');
    box.textContent = '';
    const pc = Number(el('rPlayerCount').value) === 3 ? 3 : 4;
    for (let s = 0; s < pc; s++) {
      const row = document.createElement('div');
      row.className = 'seat-cfg-row';
      const lbl = document.createElement('span');
      lbl.textContent = seatLabel(s);
      const sel = document.createElement('select');
      sel.className = 'ctrl-select';
      sel.dataset.seatCfg = String(s);
      const opts = [['human', t('roleHuman')], ['ai1', 'AI Lv.1'], ['ai2', 'AI Lv.2'], ['ai3', 'AI Lv.3'], ['ai4', 'AI Lv.4'], ['ai5', 'AI Lv.5'], ['ai6', 'AI Lv.6']];
      for (const [v, tx] of opts) {
        const o = document.createElement('option');
        o.value = v; o.textContent = tx;
        sel.append(o);
      }
      sel.value = app.aiSeats[s] ? ('ai' + (app.seatLevels[s] || 4)) : 'human';
      row.append(lbl, sel);
      box.append(row);
    }
  }

  function setModeDialogTab(mode) {
    // Auto-fill all human seats when switching from Solo -> Pass & Play (< 2 humans)!
    const pc = Number(el('rPlayerCount').value) === 3 ? 3 : 4;
    if (mode === 'local') {
      const humanCnt = app.aiSeats.slice(0, pc).filter(a => !a).length;
      if (humanCnt < 2) {
        for (let s = 0; s < pc; s++) app.aiSeats[s] = false;
      }
    } else if (mode === 'solo' && app.dialogPrevMode === 'local') {
      for (let s = 0; s < 4; s++) app.aiSeats[s] = s !== 0;
    }
    app.dialogPrevMode = mode;

    for (const btn of document.querySelectorAll('#modeSegRow .seg-btn')) {
      btn.classList.toggle('active', btn.dataset.mode === mode);
    }
    el('p2pLobbyBox').hidden = mode !== 'p2p';
    renderSeatConfigUI();
  }

  function applyPresetToForm(presetName) {
    const p = C.RULES_PRESETS[presetName] || C.RULES_PRESETS.taiwan;
    for (const btn of document.querySelectorAll('#presetSegRow .seg-btn')) {
      btn.classList.toggle('active', btn.dataset.preset === presetName);
    }
    el('rPlayerCount').value = String(p.playerCount);
    el('rGameMode').value = p.mode;
    el('rMaxPlayCount').value = String(p.maxPlayCount);
    el('rBurnVis').value = p.burnVisibility;
    el('rAutoDiscardQuads').checked = Boolean(p.autoDiscardQuads);
    el('rLastCardChallenge').checked = Boolean(p.lastCardChallenge);
    renderSeatConfigUI();
  }

  function openModeDialog() {
    app.dialogPrevMode = app.playMode;
    setModeDialogTab(app.playMode);
    const r = app.state.rules;
    el('rPlayerCount').value = String(r.playerCount);
    el('rGameMode').value = r.mode;
    el('rMaxPlayCount').value = String(r.maxPlayCount);
    el('rBurnVis').value = r.burnVisibility;
    el('rAutoDiscardQuads').checked = Boolean(r.autoDiscardQuads);
    el('rLastCardChallenge').checked = Boolean(r.lastCardChallenge);
    for (const btn of document.querySelectorAll('#presetSegRow .seg-btn')) {
      btn.classList.toggle('active', btn.dataset.preset === r.preset);
    }
    el('assistPolicySelect').value = app.assistPolicy;
    renderSeatConfigUI();
    el('modeDialog').showModal();
  }

  function applyModeFromDialog() {
    const modeBtn = document.querySelector('#modeSegRow .seg-btn.active');
    const chosenMode = modeBtn ? modeBtn.dataset.mode : 'solo';
    const pc = Number(el('rPlayerCount').value) === 3 ? 3 : 4;
    const newRules = C.normalizeRules({
      preset: document.querySelector('#presetSegRow .seg-btn.active')?.dataset.preset || 'taiwan',
      playerCount: pc,
      mode: el('rGameMode').value,
      maxPlayCount: Number(el('rMaxPlayCount').value),
      burnVisibility: el('rBurnVis').value,
      autoDiscardQuads: el('rAutoDiscardQuads').checked,
      lastCardChallenge: el('rLastCardChallenge').checked
    });

    app.playMode = chosenMode === 'p2p' ? (app.transport ? 'p2p' : 'solo') : chosenMode;
    app.assistPolicy = el('assistPolicySelect').value || 'off';
    for (const sel of document.querySelectorAll('#seatConfigBox select[data-seat-cfg]')) {
      const s = Number(sel.dataset.seatCfg);
      if (sel.value === 'human') app.aiSeats[s] = false;
      else {
        app.aiSeats[s] = true;
        app.seatLevels[s] = Number(sel.value.replace('ai', '')) || 4;
      }
    }
    // Guarantee anti-peek Pass & Play works seamlessly if user picked local with <2 humans
    if (app.playMode === 'local' && app.aiSeats.slice(0, pc).filter(a => !a).length < 2) {
      for (let s = 0; s < pc; s++) app.aiSeats[s] = false;
    }

    savePrefs();
    el('modeDialog').close();
    if (chosenMode !== 'p2p' && app.transport) disconnectP2P();
    initRoundState({ rules: newRules });
  }

  // ---- Share + QR Dialog ----
  function buildShareUrl() {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    const params = new URLSearchParams();
    params.set('lang', app.lang);
    const r = app.state.rules;
    params.set('mode', r.mode);
    params.set('p', String(r.playerCount));
    params.set('max', String(r.maxPlayCount));
    if (r.autoDiscardQuads) params.set('quads', '1');
    if (!r.lastCardChallenge) params.set('fast', '1');
    if (r.burnVisibility === 'public') params.set('burn', 'pub');
    if (app.activePuzzleId) params.set('puzzle', app.activePuzzleId);
    if (app.playMode === 'p2p' && app.roomCode) params.set('room', app.roomCode);
    u.search = params.toString();
    return u.toString();
  }

  function openShareDialog() {
    const shareUrl = buildShareUrl();
    el('shareUrlInput').value = shareUrl;
    el('shareDesc').textContent = (app.playMode === 'p2p' && app.roomCode)
      ? t('shareDescRoom', { code: app.roomCode })
      : t('shareDescGame');
    const qrBox = el('shareQrBox');
    qrBox.textContent = '';
    if (typeof window.QrEncode === 'function') {
      try {
        qrBox.innerHTML = window.QrEncode(shareUrl, 'M').toSvg({ pixelSize: 184, margin: 2 });
      } catch { qrBox.textContent = shareUrl; }
    }
    el('shareNativeBtn').hidden = typeof navigator.share !== 'function';
    el('shareDialog').showModal();
  }

  async function copyTextSafe(text) {
    try {
      await copyWithFallback(text);
      showToast(t('copied'));
      return true;
    } catch { /* fallback below */ }
    showToast(t('copyFailed'));
    return false;
  }

  // ---- Save / Load Record Dialog (#ioDialog) ----
  function openIODialog() {
    const txt = C.encodeRecord(app.state, { initialMatchScores: app.initialMatchScores });
    el('ioTextarea').value = txt;
    el('ioStatus').textContent = '';
    el('ioDialog').showModal();
  }

  function importRecordFromTextarea() {
    const status = el('ioStatus');
    try {
      const decoded = C.decodeRecord(el('ioTextarea').value);
      clearTimers();
      app.activePuzzleId = null;
      app.cryptoProtocol = null;
      app.cryptoVerified = false;
      prefs.rules = decoded.rules;
      app.state = decoded.state;
      app.state.roundNo = ++app.roundCounter;
      app.state.seq = 0;
      app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
      app.p2pSyncedSeq = -1;
      app.p2pSyncedRound = -1;
      app.history = [C.cloneState(app.state)];
      app.historyIdx = 0;
      app.selectedCards = [];
      app.hintCards = [];
      status.textContent = t('ioLoaded');
      renderAll();
      el('ioDialog').close();
      showToast(t('ioLoaded'));
    } catch (err) {
      status.textContent = t('ioError') + ' (' + err.message + ')';
    }
  }

  // ---- Puzzles Dialog ----
  function openPuzzleDialog() {
    const list = el('puzzleList');
    list.textContent = '';
    for (const pz of C.PUZZLES) {
      const row = document.createElement('div');
      row.className = 'pz-item';
      const txtBox = document.createElement('div');
      const h = document.createElement('h4');
      h.textContent = t(pz.titleKey);
      const p = document.createElement('p');
      p.textContent = t(pz.descKey);
      txtBox.append(h, p);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'act-btn primary';
      btn.textContent = t('pzLoad');
      btn.onclick = () => {
        loadPuzzle(pz.id);
        el('puzzleDialog').close();
      };
      row.append(txtBox, btn);
      list.append(row);
    }
    el('puzzleDialog').showModal();
  }

  function loadPuzzle(puzzleId) {
    const pz = C.PUZZLES.find(p => p.id === puzzleId);
    if (!pz) return false;
    const st = pz.build();
    app.playMode = 'solo';
    app.isSpectator = false;
    app.mySeat = 0;
    app.aiSeats = Array.from({ length: st.rules.playerCount }, (_, s) => s !== 0);
    initRoundState({ rules: st.rules, customState: st, puzzleId });
    return true;
  }

  // ---- Online P2P & Mental Poker SRA ----
  function disconnectP2P() {
    clearTimers();
    if (app.transport) {
      app.transport.close();
      app.transport = null;
    }
    app.roomCode = '';
    app.isP2PHost = false;
    app.isSpectator = false;
    app.mySeat = 0;
    app.p2pSyncedSeq = -1;
    app.p2pSyncedRound = -1;
    app.cryptoProtocol = null;
    app.cryptoVerified = false;
    app.peerSeatMap.clear();
    el('p2pRoomInfo').hidden = true;
    el('p2pLeaveRow').hidden = true;
    if (app.playMode === 'p2p') {
      app.playMode = 'solo';
      const n = app.state ? app.state.rules.playerCount : prefs.rules.playerCount;
      app.aiSeats = Array.from({ length: n }, (_, s) => s !== 0);
      if (app.state) app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
    }
    renderAll();
  }

  function syncP2PState() {
    if (!app.transport || !app.isP2PHost || !app.state) return;
    const n = app.state.rules.playerCount;
    const isEnded = app.state.phase === 'ended';
    // Send sanitized public state_sync to everyone (zero hidden cards!)
    const pub = C.visibleStateFor(app.state, -1);
    const payload = {
      type: 'state_sync',
      publicOnly: true,
      rules: pub.rules,
      roundNo: pub.roundNo,
      seq: pub.seq,
      controllerEpoch: pub.controllerEpoch,
      phase: pub.phase,
      turn: pub.turn,
      activeSeat: pub.activeSeat,
      currentRank: pub.currentRank,
      nextRank: pub.nextRank,
      turnNo: pub.turnNo,
      pileCount: pub.pileCount,
      burnedCount: pub.burnedCount,
      publicBurned: pub.publicBurned,
      autoDiscarded: pub.autoDiscarded,
      autoDiscardedCards: pub.autoDiscardedCards,
      handCounts: Array.isArray(pub.handCounts) ? pub.handCounts : [],
      knownOpponentCards: Array.isArray(pub.knownOpponentCards) ? pub.knownOpponentCards : [],
      playedSinceSeen: Array.isArray(pub.playedSinceSeen) ? pub.playedSinceSeen : [],
      bluffStats: Array.isArray(pub.bluffStats) ? pub.bluffStats : [],
      passedSeats: Array.isArray(pub.passedSeats) ? pub.passedSeats : [],
      challengeQueue: Array.isArray(pub.challengeQueue) ? pub.challengeQueue : [],
      lastPlay: pub.lastPlay,
      lastReveal: pub.lastReveal,
      roundClaims: Array.isArray(pub.roundClaims) ? pub.roundClaims : [],
      winner: pub.winner,
      endReason: pub.endReason,
      scores: Array.isArray(pub.scores) ? pub.scores : [],
      cryptoVerified: app.cryptoVerified,
      log: Array.isArray(pub.log) ? pub.log.slice(-30) : []
    };
    if (isEnded) payload.showdownHands = app.state.hands.map(h => h.slice());
    app.transport.broadcast(payload);
    // Send each human peer ONLY their private hand & self-played pile counters!
    for (const [peerId, seat] of app.peerSeatMap.entries()) {
      if (seat > 0 && seat < n) {
        app.transport.sendTo(peerId, {
          type: 'private_hand',
          seat,
          roundNo: app.state.roundNo,
          seq: app.state.seq,
          cards: app.state.hands[seat].slice(),
          myTruePlayedInPile: app.state.myTruePlayedBySeat[seat].slice()
        });
      }
    }
  }

  function startP2PRoundWithSRA() {
    const rules = C.normalizeRules(prefs.rules);
    const n = rules.playerCount;
    const playerIds = Array.from({ length: n }, (_, s) => 'S' + s);
    const proto = MP.runFullProtocol(playerIds, { deckSize: 52 });
    app.cryptoProtocol = proto;
    const dealt = proto.dealHands();
    app.seatInitialSlots = {};
    app.cardToSlot = new Map();
    const initialHands = [];
    for (let s = 0; s < n; s++) {
      const pid = playerIds[s];
      const slots = proto.plan.hands[pid].slice();
      const cards = dealt[pid].slice();
      app.seatInitialSlots[pid] = slots;
      for (let i = 0; i < slots.length; i++) app.cardToSlot.set(cards[i], slots[i]);
      initialHands.push(cards);
    }
    initRoundState({ rules, initialHands, seed: Date.now() & 0xffffff });
    // Set cryptoVerified AFTER initRoundState (which resets it!)
    const proof = proto.buildProofBundle();
    app.cryptoVerified = MP.verifyProofBundle(proof).ok;
    renderTopMeta();
    syncP2PState();
  }

  function startP2P(opts) {
    if (!P2P) { showToast('P2P unavailable'); return; }
    disconnectP2P();
    const o = opts || {};
    app.transportType = o.transport || el('p2pTransportSelect')?.value || 'webrtc';
    app.playMode = 'p2p';
    app.isP2PHost = Boolean(o.isHost);
    app.isSpectator = o.role === 'spectator';
    app.roomCode = P2P.normalizeRoomCode(o.roomCode) || P2P.genRoomCode();
    app.mySeat = app.isP2PHost ? 0 : (app.isSpectator ? -1 : 1);

    app.transport = new P2P.PeerTransport({
      mode: app.transportType,
      roomCode: app.roomCode,
      isHost: app.isP2PHost,
      role: app.isSpectator ? 'spectator' : 'player',
      onStatus(status) {
        if (status === 'ready' && app.isP2PHost) {
          startP2PRoundWithSRA();
        }
        updateP2PInfo();
      },
      onPeerJoin(peerId, role) {
        if (!app.isP2PHost) return;
        if (role === 'player') {
          const n = app.state.rules.playerCount;
          let assigned = -1;
          for (let s = 1; s < n; s++) {
            if (![...app.peerSeatMap.values()].includes(s)) { assigned = s; break; }
          }
          if (assigned >= 1) {
            clearTimers();
            if (app.state) app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
            app.peerSeatMap.set(peerId, assigned);
            app.aiSeats[assigned] = false;
            app.transport.sendTo(peerId, { type: 'seat_assigned', seat: assigned, roomCode: app.roomCode });
          }
        }
        syncP2PState();
        updateP2PInfo();
      },
      onPeerLeave(peerId) {
        if (!app.isP2PHost) return;
        const s = app.peerSeatMap.get(peerId);
        if (s !== undefined) {
          clearTimers();
          if (app.state) app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
          app.peerSeatMap.delete(peerId);
          app.aiSeats[s] = true; // Hand over seat cleanly to AI
        }
        updateP2PInfo();
        scheduleNextAutoStep();
      },
      onMessage(msg, fromPeer) {
        if (msg.type === 'seat_assigned' && !app.isP2PHost) {
          app.mySeat = msg.seat;
          updateP2PInfo();
          renderAll();
        } else if (msg.type === 'private_hand' && !app.isP2PHost && msg.seat === app.mySeat) {
          if (app.state && Array.isArray(msg.cards)) {
            if (Number.isInteger(msg.roundNo) && msg.roundNo < app.p2pSyncedRound) return;
            app.state.hands[app.mySeat] = C.sortHand(msg.cards, app.sortBySuit);
            app.state.handCounts[app.mySeat] = app.state.hands[app.mySeat].length;
            if (Array.isArray(msg.myTruePlayedInPile) && app.state.myTruePlayedBySeat[app.mySeat]) {
              app.state.myTruePlayedBySeat[app.mySeat] = msg.myTruePlayedInPile.slice(0, 13);
            }
            renderAll();
          }
        } else if (msg.type === 'state_sync' && !app.isP2PHost) {
          applyRemoteStateSync(msg);
        } else if (msg.type === 'player_intent' && app.isP2PHost && msg.action && typeof msg.action === 'object') {
          const senderSeat = app.peerSeatMap.get(fromPeer);
          if (!Number.isInteger(senderSeat) || senderSeat < 1) return;
          commitAction(Object.assign({}, msg.action, { seat: senderSeat }), true);
        } else if (msg.type === 'undo_request') {
          if (app.isP2PHost) {
            const senderSeat = app.peerSeatMap.get(fromPeer);
            if (!Number.isInteger(senderSeat) || senderSeat < 1) return;
            app.pendingUndoIsP2P = true;
            app.pendingUndoRequesterPeer = fromPeer;
            el('undoReqDesc').textContent = t('undoRequestDesc', { name: seatLabel(senderSeat) });
          } else {
            if (app.isSpectator) return;
            app.pendingUndoIsP2P = true;
            app.pendingUndoRequesterPeer = fromPeer;
            el('undoReqDesc').textContent = t('undoRequestDesc', { name: seatLabel(msg.fromSeat || 0) });
          }
          if (!el('undoReqDialog').open) el('undoReqDialog').showModal();
        } else if (msg.type === 'undo_response' && app.isP2PHost) {
          const senderSeat = app.peerSeatMap.get(fromPeer);
          if (!Number.isInteger(senderSeat) || senderSeat < 1) return;
          if (msg.accepted) {
            applyUndoNow();
            app.transport.broadcast({ type: 'undo_result', accepted: true });
          } else {
            showToast(t('undoDenied'));
            app.transport.broadcast({ type: 'undo_result', accepted: false });
          }
        } else if (msg.type === 'undo_result' && !app.isP2PHost) {
          showToast(t(msg.accepted ? 'undoAccepted' : 'undoDenied'));
        } else if (msg.type === 'mp_key_handover' && app.isP2PHost) {
          const senderSeat = app.peerSeatMap.get(fromPeer);
          if (!Number.isInteger(senderSeat) || senderSeat < 1) return;
          clearTimers();
          if (app.state) app.state.controllerEpoch = (app.state.controllerEpoch || 0) + 1;
          app.peerSeatMap.delete(fromPeer);
          app.aiSeats[senderSeat] = true;
          updateP2PInfo();
          scheduleNextAutoStep();
        }
      }
    });
    app.transport.start();
    updateP2PInfo();
  }

  function applyRemoteStateSync(msg) {
    const msgRound = Number.isInteger(msg.roundNo) ? msg.roundNo : 1;
    const msgSeq = Number.isInteger(msg.seq) ? msg.seq : 0;
    if (app.p2pSyncedRound >= 0) {
      if (msgRound < app.p2pSyncedRound) return;
      if (msgRound === app.p2pSyncedRound && msgSeq <= app.p2pSyncedSeq) return;
      if (msgRound > app.p2pSyncedRound) {
        app.p2pSyncedSeq = -1;
        app.selectedCards = [];
        app.hintCards = [];
        if (app.state && Array.isArray(app.state.myTruePlayedBySeat)) {
          for (const row of app.state.myTruePlayedBySeat) row.fill(0);
        }
      }
    }
    app.p2pSyncedRound = msgRound;
    app.p2pSyncedSeq = msgSeq;

    const rules = C.normalizeRules(msg.rules || prefs.rules);
    if (!app.state || app.state.rules.playerCount !== rules.playerCount) {
      app.state = C.createGame({ rules, seed: 0, roundNo: msgRound });
      for (let s = 0; s < rules.playerCount; s++) app.state.hands[s] = [];
    }
    const st = app.state;
    st.rules = rules;
    st.roundNo = msgRound;
    st.seq = msgSeq;
    if (Number.isInteger(msg.controllerEpoch)) st.controllerEpoch = msg.controllerEpoch;
    st.phase = msg.phase || st.phase;
    st.turn = Number.isInteger(msg.turn) ? msg.turn : st.turn;
    st.currentRank = msg.currentRank !== undefined ? msg.currentRank : st.currentRank;
    st.nextRank = Number.isInteger(msg.nextRank) ? msg.nextRank : st.nextRank;
    st.turnNo = Number.isInteger(msg.turnNo) ? msg.turnNo : st.turnNo;
    st.handCounts = Array.isArray(msg.handCounts) ? msg.handCounts.slice() : st.handCounts;
    for (let s = 0; s < rules.playerCount; s++) {
      if (msg.phase === 'ended' && Array.isArray(msg.showdownHands) && Array.isArray(msg.showdownHands[s])) {
        st.hands[s] = msg.showdownHands[s].slice();
      } else if (s !== app.mySeat) {
        st.hands[s] = [];
      }
    }
    st.knownOpponentCards = Array.isArray(msg.knownOpponentCards)
      ? msg.knownOpponentCards.map(a => Array.isArray(a) ? a.slice() : [])
      : Array.from({ length: rules.playerCount }, () => []);
    if (Array.isArray(msg.playedSinceSeen)) st.playedSinceSeen = msg.playedSinceSeen.slice();
    if (Array.isArray(msg.autoDiscarded)) st.autoDiscarded = msg.autoDiscarded.map(q => Object.assign({}, q, { cards: Array.isArray(q.cards) ? q.cards.slice() : [] }));
    if (Array.isArray(msg.autoDiscardedCards)) st.autoDiscardedCards = msg.autoDiscardedCards.slice();
    if (Array.isArray(msg.publicBurned)) st.burned = msg.publicBurned.slice();
    if (Array.isArray(msg.bluffStats)) st.bluffStats = msg.bluffStats.map(b => Object.assign({}, b));
    st.passedSeats = Array.isArray(msg.passedSeats) ? msg.passedSeats.slice() : [];
    st.challengeQueue = Array.isArray(msg.challengeQueue) ? msg.challengeQueue.slice() : [];
    st.lastPlay = msg.lastPlay || null;
    st.lastReveal = msg.lastReveal || null;
    if (st.lastReveal) {
      const rKey = `${msgRound}:${st.lastReveal.turnNo}:${st.lastReveal.challenger}:${st.lastReveal.target}`;
      if (rKey !== app.lastRevealKey) {
        app.lastRevealKey = rKey;
        app.showRevealUntil = Date.now() + 2600;
        if (app.revealTimer) clearTimeout(app.revealTimer);
        app.revealTimer = setTimeout(() => { renderCenterStage(); }, 2700);
      }
    }
    if (st.phase !== 'ended') app.resultDismissed = false;
    st.roundClaims = Array.isArray(msg.roundClaims) ? msg.roundClaims.slice() : [];
    st.pile = new Array(Number(msg.pileCount) || 0).fill(-1);
    st.burnedCount = Number(msg.burnedCount) || 0;
    st.winner = Number.isInteger(msg.winner) ? msg.winner : -1;
    st.endReason = typeof msg.endReason === 'string' ? msg.endReason : '';
    st.scores = Array.isArray(msg.scores) ? msg.scores.slice() : st.scores;
    st.log = Array.isArray(msg.log) ? msg.log.slice() : [];
    app.cryptoVerified = Boolean(msg.cryptoVerified);
    renderAll();
  }

  function updateP2PInfo() {
    const info = el('p2pRoomInfo');
    const leaveRow = el('p2pLeaveRow');
    if (!app.transport) { info.hidden = true; leaveRow.hidden = true; return; }
    info.hidden = false;
    leaveRow.hidden = false;
    info.textContent = app.isP2PHost
      ? t('roomStatusHost', { code: app.roomCode, n: app.peerSeatMap.size, sp: app.transport.spectatorIds.size })
      : t('roomStatusGuest', { code: app.roomCode, role: app.isSpectator ? t('modeSpectate') : seatLabel(app.mySeat) });
  }

  // ---- Wire Events ----
  function wireEvents() {
    el('language').onchange = ev => {
      const v = ev.target.value;
      if (v === 'auto') {
        storeDel(STORAGE_LANG);
        applyLanguage(window.detectLanguage(navigator.languages, navigator.language));
      } else {
        storeSet(STORAGE_LANG, v);
        applyLanguage(v);
      }
    };

    el('levelSelect').onchange = ev => {
      const lv = Number(ev.target.value) || 4;
      for (let s = 1; s < 4; s++) app.seatLevels[s] = lv;
      savePrefs();
      renderOpponents();
      renderEval();
    };

    el('shareBtn').onclick = openShareDialog;
    el('resultShareBtn').onclick = openShareDialog;
    el('help').onclick = () => el('helpDialog').showModal();
    el('modeBtn').onclick = openModeDialog;
    el('applyModeBtn').onclick = applyModeFromDialog;
    el('newRoundBtn').onclick = () => {
      if (app.playMode === 'p2p') {
        if (app.isP2PHost) startP2PRoundWithSRA();
        else showToast(t('waitingPeer', { name: seatLabel(0) }));
        return;
      }
      initRoundState({ rules: app.state.rules });
    };
    el('resultNextBtn').onclick = () => {
      if (app.playMode === 'p2p') {
        if (app.isP2PHost) startP2PRoundWithSRA();
        else showToast(t('waitingPeer', { name: seatLabel(0) }));
        return;
      }
      initRoundState({ rules: app.state.rules });
    };
    el('resultReplayBtn').onclick = () => {
      app.resultDismissed = true;
      renderRoundResult();
      switchMobileTab('record');
      switchSideTab('record');
    };
    if (el('resultCloseBtn')) {
      el('resultCloseBtn').onclick = () => {
        app.resultDismissed = true;
        renderRoundResult();
      };
    }
    if (el('showResultBtn')) {
      el('showResultBtn').onclick = () => {
        app.resultDismissed = false;
        renderRoundResult();
      };
    }
    if (el('rankPillBtn')) {
      el('rankPillBtn').onclick = () => {
        if (el('rankPillBtn').disabled) return;
        app.rankPickerOpen = !app.rankPickerOpen;
        renderRankPicker();
      };
    }

    el('undoBtn').onclick = performUndo;
    el('redoBtn').onclick = performForward;
    el('evalToggleBtn').onclick = () => toggleEval(true);
    if (el('evalStatusTag')) {
      el('evalStatusTag').onclick = () => toggleEval(false);
    }

    el('resetScoreBtn').onclick = () => {
      const btn = el('resetScoreBtn');
      if (!app.resetArmed) {
        app.resetArmed = true;
        if (btn) btn.textContent = t('resetConfirmBtn');
        showToast(t('resetConfirm'));
        if (app.resetConfirmTimer) clearTimeout(app.resetConfirmTimer);
        app.resetConfirmTimer = setTimeout(() => {
          app.resetArmed = false;
          if (btn) btn.textContent = t('resetScores');
        }, 3200);
        return;
      }
      if (app.resetConfirmTimer) clearTimeout(app.resetConfirmTimer);
      app.resetArmed = false;
      if (btn) btn.textContent = t('resetScores');
      if (app.playMode === 'solo') app.matchScoresSolo = [0, 0, 0, 0];
      else app.matchScoresMulti = [0, 0, 0, 0];
      persistMatchScores();
      renderScoreboard();
      showToast(t('resetScores'));
    };

    // Main hand actions (never silent return!)
    el('callBluffBtn').onclick = () => {
      const vSeat = viewerSeatNow();
      const vis = C.visibleStateFor(app.state, vSeat);
      if (!C.canCallNow(vis)) { showToast(t('disabledHintNoLast')); return; }
      commitAction({ type: 'call', seat: vSeat }, false);
    };
    el('playBtn').onclick = () => {
      const vSeat = viewerSeatNow();
      const vis = C.visibleStateFor(app.state, vSeat);
      if (!C.canPlayNow(vis)) { showToast(t('disabledHintNotTurn')); return; }
      if (!app.selectedCards.length) { showToast(t('disabledHintNeedCards', { max: vis.rules.maxPlayCount })); return; }
      commitAction({
        type: 'play',
        seat: vSeat,
        claimedRank: targetClaimRank(),
        cards: app.selectedCards.slice()
      }, false);
    };
    el('passBtn').onclick = () => {
      const vSeat = viewerSeatNow();
      const vis = C.visibleStateFor(app.state, vSeat);
      if (vis.phase === 'final_challenge' || vis.phase === 'seq_challenge') {
        commitAction({ type: 'no_call', seat: vSeat }, false);
      } else if (C.canPassNow(vis)) {
        commitAction({ type: 'pass', seat: vSeat }, false);
      } else {
        showToast(t(vis.rules.mode === 'sequential' ? 'disabledHintSeqNoPass' : 'disabledHintNotTurn'));
      }
    };
    el('puzzleHintBtn').onclick = () => {
      const pz = C.PUZZLES.find(p => p.id === app.activePuzzleId);
      if (pz) showToast(t(pz.hintKey));
    };
    el('sortBtn').onclick = () => {
      app.sortBySuit = !app.sortBySuit;
      savePrefs();
      renderHand();
      renderActionButtons();
    };
    el('clearSelBtn').onclick = () => {
      app.selectedCards = [];
      app.hintCards = [];
      renderHand();
      renderActionButtons();
    };

    // Pass curtain reveal
    el('curtainRevealBtn').onclick = () => {
      app.curtainUnlocked = true;
      renderHand();
      renderTracker();
      renderEval();
    };

    // Undo consent modal
    el('undoAcceptBtn').onclick = () => {
      el('undoReqDialog').close();
      if (app.pendingUndoIsP2P && app.playMode === 'p2p' && app.transport) {
        app.pendingUndoIsP2P = false;
        if (app.isP2PHost) {
          applyUndoNow();
          app.transport.broadcast({ type: 'undo_result', accepted: true });
        } else {
          app.transport.sendTo(app.transport.hostPeerId, { type: 'undo_response', accepted: true });
        }
        return;
      }
      app.pendingUndoIsP2P = false;
      applyUndoNow();
    };
    el('undoDeclineBtn').onclick = () => {
      el('undoReqDialog').close();
      if (app.pendingUndoIsP2P && app.playMode === 'p2p' && app.transport) {
        app.pendingUndoIsP2P = false;
        if (app.isP2PHost) {
          app.transport.broadcast({ type: 'undo_result', accepted: false });
        } else {
          app.transport.sendTo(app.transport.hostPeerId, { type: 'undo_response', accepted: false });
        }
      }
      app.pendingUndoIsP2P = false;
      showToast(t('undoDenied'));
    };

    // Mode dialog segments
    for (const btn of document.querySelectorAll('#modeSegRow .seg-btn')) {
      btn.onclick = () => setModeDialogTab(btn.dataset.mode);
    }
    for (const btn of document.querySelectorAll('#presetSegRow .seg-btn')) {
      btn.onclick = () => applyPresetToForm(btn.dataset.preset);
    }
    el('rPlayerCount').onchange = renderSeatConfigUI;

    // P2P Lobby
    el('createRoomBtn').onclick = () => startP2P({ isHost: true, role: 'player' });
    el('joinRoomBtn').onclick = () => {
      const code = el('joinRoomInput').value;
      if (!code.trim()) { showToast('Enter room code'); return; }
      startP2P({ isHost: false, roomCode: code, role: 'player' });
    };
    el('spectateBtn').onclick = () => {
      const code = el('joinRoomInput').value;
      if (!code.trim()) { showToast('Enter room code'); return; }
      startP2P({ isHost: false, roomCode: code, role: 'spectator' });
    };
    el('leaveToAiBtn').onclick = () => {
      if (app.transport && !app.isP2PHost && !app.isSpectator) {
        app.transport.sendTo(app.transport.hostPeerId, { type: 'mp_key_handover', seat: app.mySeat });
      }
      disconnectP2P();
    };
    el('disconnectBtn').onclick = disconnectP2P;

    // Appearance sync (Help dialog only)
    el('helpFeltSelect').onchange = ev => { applyFelt(ev.target.value); savePrefs(); };
    if (el('helpAiSpeedSelect')) {
      el('helpAiSpeedSelect').onchange = ev => { prefs.aiSpeed = ev.target.value; savePrefs(); };
    }
    const feltArea = document.querySelector('.table-felt');
    if (feltArea) {
      feltArea.addEventListener('click', ev => {
        if (ev.target.closest('button, a, select, input, .player-hand, .round-result')) return;
        flushPendingPacing();
      });
    }
    el('helpFourColor').onchange = ev => syncFourColor(ev.target.checked);
    document.querySelectorAll('#helpShellSwatches .shell-swatch').forEach(btn => {
      btn.onclick = () => {
        prefs.shellTheme = btn.dataset.swatch;
        savePrefs();
        applyShellTheme();
      };
    });
    if (el('helpShellColor')) {
      el('helpShellColor').oninput = ev => {
        prefs.shellTheme = 'custom';
        prefs.shellCustomColor = ev.target.value;
        savePrefs();
        applyShellTheme();
      };
    }
    initPaneResizer();

    // Tabs
    for (const btn of document.querySelectorAll('.tab-btn')) {
      btn.onclick = () => switchMobileTab(btn.dataset.tabTarget);
    }
    for (const btn of document.querySelectorAll('.side-tab-btn')) {
      btn.onclick = () => switchSideTab(btn.dataset.sideTarget);
    }

    // Record I/O & Puzzles
    el('ioBtn').onclick = openIODialog;
    el('ioCopyBtn').onclick = () => copyTextSafe(el('ioTextarea').value);
    el('ioDownloadBtn').onclick = () => {
      const blob = new Blob([el('ioTextarea').value], { type: 'text/plain;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.setAttribute('href', blobUrl);
      a.download = 'cheat-record.txt';
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    };
    el('ioImportBtn').onclick = importRecordFromTextarea;
    el('puzzleBtn').onclick = openPuzzleDialog;

    // Share actions
    el('shareCopyLinkBtn').onclick = () => copyTextSafe(el('shareUrlInput').value);
    el('shareCopyRecordBtn').onclick = () => copyTextSafe(C.encodeRecord(app.state, { initialMatchScores: app.initialMatchScores }));
    el('shareNativeBtn').onclick = () => {
      if (typeof navigator.share === 'function') {
        navigator.share({ title: t('appTitle'), url: el('shareUrlInput').value }).catch(() => {});
      }
    };

    // Close dialog buttons
    for (const btn of document.querySelectorAll('[data-close]')) {
      btn.onclick = () => {
        const dlg = el(btn.dataset.close);
        if (dlg && dlg.open) dlg.close();
      };
    }

    // Keyboard shortcuts (? opens Help, Esc closes dialogs)
    document.addEventListener('keydown', ev => {
      if (ev.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(ev.target.tagName)) return;
      if (document.querySelector('dialog[open]')) return;
      if (ev.key === '?') {
        ev.preventDefault();
        el('helpDialog').showModal();
      }
    });

    // Global fatal error escape hatch (never uses blocked refresh pattern)
    const showFatal = err => {
      const ov = el('fatalOverlay');
      if (!ov) return;
      el('fatalMsg').textContent = String(err && err.message ? err.message : err);
      ov.hidden = false;
    };
    window.addEventListener('error', ev => { if (ev.error) showFatal(ev.error); });
    window.addEventListener('unhandledrejection', ev => { if (ev.reason) showFatal(ev.reason); });
    el('fatalResetBtn').onclick = () => {
      storeDel(STORAGE_PREFS);
      storeDel(STORAGE_SCORES_SOLO);
      storeDel(STORAGE_SCORES_MULTI);
      location.replace(location.href);
    };
    el('fatalReloadBtn').onclick = () => location.replace(location.href);
  }

  // Expose safe update guard & test hooks
  window.cheatCanRefresh = () => !app.state || app.state.phase === 'ended' || app.state.turnNo === 0;
  window.CheatApp = {
    getState() {
      const vSeat = viewerSeatNow();
      return {
        phase: app.state?.phase,
        preset: app.state?.rules?.preset,
        mode: app.state?.rules?.mode,
        playerCount: app.state?.rules?.playerCount,
        room: app.roomCode,
        cryptoVerified: app.cryptoVerified,
        selected: app.selectedCards.slice(),
        chosenRank: app.chosenRank,
        handCount: vSeat >= 0 && app.state ? C.handCountOf(app.state, vSeat) : 0,
        pileCount: app.state ? app.state.pile.length : 0,
        playMode: app.playMode,
        curtainHidden: el('passCurtain').hidden
      };
    },
    setRulesPreset(name) {
      const r = C.RULES_PRESETS[name] || C.RULES_PRESETS.taiwan;
      initRoundState({ rules: r });
    },
    setPlayModeLocal() {
      app.playMode = 'local';
      const pc = app.state.rules.playerCount;
      for (let s = 0; s < pc; s++) app.aiSeats[s] = false;
      app.curtainSeat = -1;
      app.curtainUnlocked = false;
      maybeActivateCurtain();
      renderAll();
    },
    loadPuzzle,
    startLocalP2P(opts) {
      startP2P(Object.assign({ transport: 'local' }, opts));
    }
  };

  function bootFromURL() {
    const qs = new URLSearchParams(location.search);
    if (qs.get('puzzle') && loadPuzzle(qs.get('puzzle'))) return true;
    const ruleOverride = {};
    if (qs.get('mode') === 'sequential') { ruleOverride.mode = 'sequential'; ruleOverride.preset = 'sequential'; }
    if (qs.get('p') === '3') { ruleOverride.playerCount = 3; if (!ruleOverride.mode) ruleOverride.preset = 'three'; }
    if (qs.get('max') === '3') ruleOverride.maxPlayCount = 3;
    if (qs.get('quads') === '1') ruleOverride.autoDiscardQuads = true;
    if (qs.get('fast') === '1') ruleOverride.lastCardChallenge = false;
    if (qs.get('burn') === 'pub') ruleOverride.burnVisibility = 'public';
    if (Object.keys(ruleOverride).length) {
      prefs.rules = C.normalizeRules(Object.assign({}, prefs.rules, ruleOverride));
    }
    if (qs.get('room')) {
      initRoundState({ rules: prefs.rules });
      startP2P({ isHost: false, roomCode: qs.get('room'), role: qs.get('spectate') === '1' ? 'spectator' : 'player' });
      return true;
    }
    return false;
  }

  function init() {
    populateSelects();
    applyFelt(prefs.felt);
    if (el('helpFourColor')) el('helpFourColor').checked = Boolean(prefs.fourColor);
    wireEvents();
    app.lang = resolveInitialLang();
    if (!bootFromURL()) initRoundState({ rules: prefs.rules });
    applyLanguage(app.lang);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();

async function copyWithFallback(text) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    // Clipboard access can be unavailable even on a secure origin.
  }
  const active = document.activeElement;
  const field = document.createElement('textarea');
  field.readOnly = true;
  field.value = text;
  field.style.cssText = 'position:fixed;inset:0 auto auto 0;opacity:0;font-size:16px';
  (active?.closest('dialog[open]') || document.body).append(field);
  try {
    field.focus({ preventScroll: true });
    field.select();
    if (!document.execCommand('copy')) throw new Error('Copy unavailable');
  } finally {
    field.remove();
    active?.focus({ preventScroll: true });
  }
}
