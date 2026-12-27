// Gate 6: Real Headless Microsoft Edge CDP Dual-Viewport, Button Liveness & Dual-Tab P2P E2E
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, join } from 'node:path';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAllowedPreviewFile } from './preview.mjs';

const EDGE_PATHS = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
];
const BROWSER = EDGE_PATHS.find(p => existsSync(p));
if (!BROWSER) throw new Error('No Chromium/Edge binary found for E2E.');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml'
};

function startStaticServer(rootDir) {
  const server = createServer(async (req, res) => {
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    const file = p === '/' ? 'index.html' : p.slice(1);
    if (isAllowedPreviewFile(file)) {
      try {
        const data = await readFile(join(rootDir, file));
        res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(data);
        return;
      } catch { /* fallthrough */ }
    }
    res.writeHead(404).end();
  });
  return new Promise(r => server.listen(0, '127.0.0.1', () => r({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((res, rej) => {
      this.ws.addEventListener('open', res, { once: true });
      this.ws.addEventListener('error', rej, { once: true });
    });
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { res, rej } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expr) {
    const r = await this.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('Eval error: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
    return r.result?.value;
  }
  close() { try { this.ws.close(); } catch { /* ignore */ } }
}

const wait = ms => new Promise(r => setTimeout(r, ms));
const rootDir = resolve('.');
const { server, url } = await startStaticServer(rootDir);
const userData = mkdtempSync(join(tmpdir(), 'cht-edge-'));
const debugPort = 9400 + Math.floor(Math.random() * 400);
const proc = spawn(BROWSER, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${debugPort}`,
  `--user-data-dir=${userData}`,
  'about:blank'
], { stdio: 'ignore' });

const openClients = [];
async function getJSON(u) {
  for (let i = 0; i < 40; i++) {
    try { const r = await fetch(u); if (r.ok) return r.json(); } catch { /* retry */ }
    await wait(150);
  }
  throw new Error('CDP endpoint timeout: ' + u);
}

async function openTab(targetUrl) {
  const res = await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent(targetUrl)}`, { method: 'PUT' });
  const info = await res.json();
  const c = new CDPClient(info.webSocketDebuggerUrl);
  await c.ready;
  openClients.push(c);
  await c.send('Runtime.enable');
  await c.send('Page.enable');
  try { await c.send('Browser.setDownloadBehavior', { behavior: 'deny' }); } catch {}
  return { client: c, id: info.id };
}

try {
  await getJSON(`http://127.0.0.1:${debugPort}/json/version`);
  const errors = [];
  function watchErrors(client, label) {
    client.ws.addEventListener('message', ev => {
      const m = JSON.parse(ev.data);
      if (m.method === 'Runtime.exceptionThrown') errors.push(`[${label}] exception: ${m.params?.exceptionDetails?.text}`);
      if (m.method === 'Runtime.consoleAPICalled' && m.params?.type === 'error') errors.push(`[${label}] console.error: ${JSON.stringify(m.params.args)}`);
    });
  }

  // ---- 1. Desktop 1280x800 single-page dual-pane ----
  const desk = await openTab(url + '?lang=zh-TW');
  watchErrors(desk.client, 'desktop');
  await desk.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait(700);

  const dInfo = await desk.client.eval(`(() => {
    const tableR = document.querySelector('.pane-table').getBoundingClientRect();
    const topR = document.querySelector('.topbar').getBoundingClientRect();
    const sideR = document.querySelector('.pane-side').getBoundingClientRect();
    const barEl = document.querySelector('.side-toolbar');
    const cardEl = document.querySelector('#playerHand .card-btn');
    const evalTag = document.getElementById('evalStatusTag');
    return {
      lang: document.documentElement.lang,
      version: document.getElementById('version')?.textContent,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      hasSide: getComputedStyle(document.querySelector('.pane-side')).display !== 'none',
      mobileTabsHidden: getComputedStyle(document.querySelector('.mobile-tabs')).display === 'none',
      tableTop: Math.round(tableR.top),
      topbarTop: Math.round(topR.top),
      tableHeight: Math.round(tableR.height),
      topbarLeft: Math.round(topR.left),
      tableRight: Math.round(tableR.right),
      topbarWidth: Math.round(topR.width),
      sideLeft: Math.round(sideR.left),
      sideToolbarOverflow: barEl.scrollWidth - barEl.clientWidth,
      topbarOverflow: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth,
      cardW: cardEl ? Math.round(cardEl.getBoundingClientRect().width) : 0,
      seat0Name: document.getElementById('seat0Name')?.textContent,
      sb0Name: document.querySelector('#scoreboardGrid .sb-name')?.textContent,
      evalTagName: evalTag ? evalTag.tagName : '',
      handSvgCount: document.querySelectorAll('#playerHand svg.pcard-svg').length,
      trackerCells: document.querySelectorAll('#deckMatrix .dm-cell').length,
      claimCells: document.querySelectorAll('#claimCounterGrid .cc-cell').length,
      undoText: document.getElementById('undoBtn')?.textContent,
      fwdText: document.getElementById('redoBtn')?.textContent,
      moreAppsHref: document.getElementById('moreAppsLink')?.getAttribute('href'),
      feedbackHref: document.getElementById('feedbackLink')?.getAttribute('href')
    };
  })()`);
  assert.equal(dInfo.lang, 'zh-TW');
  assert.match(dInfo.version, /^v\d{3,} by TaiOne$/);
  assert.equal(dInfo.overflow, false, 'Desktop horizontal overflow!');
  assert.ok(Math.abs(dInfo.tableTop - dInfo.topbarTop) <= 2, `Desktop left table top (${dInfo.tableTop}) must align with right topbar top (${dInfo.topbarTop})`);
  assert.ok(dInfo.tableHeight >= 740, `Desktop left table must span full height (got ${dInfo.tableHeight}px)`);
  assert.ok(dInfo.topbarLeft >= dInfo.tableRight - 2, `Topbar must live in right sidebar (topbarLeft=${dInfo.topbarLeft}, tableRight=${dInfo.tableRight})`);
  assert.ok(dInfo.topbarWidth >= 306 && dInfo.topbarWidth <= 346, `Right topbar width must be 308-344px (got ${dInfo.topbarWidth}px)`);
  assert.ok(dInfo.sideToolbarOverflow <= 1, `Desktop side-toolbar overflow: ${dInfo.sideToolbarOverflow}px`);
  assert.ok(dInfo.topbarOverflow <= 1, `Desktop topbar overflow: ${dInfo.topbarOverflow}px`);
  assert.ok(dInfo.cardW >= 58, `Desktop card width should scale up (got ${dInfo.cardW}px)`);
  assert.equal(dInfo.seat0Name, '南家（你）', 'Player seat must show compass + (你)');
  assert.equal(dInfo.sb0Name, '南家（你）', 'Scoreboard must show compass + (你)');
  assert.equal(dInfo.evalTagName, 'BUTTON', '#evalStatusTag must be a real <button>');
  assert.equal(dInfo.hasSide, true);
  assert.equal(dInfo.mobileTabsHidden, true);
  assert.equal(dInfo.handSvgCount, 13);
  assert.equal(dInfo.trackerCells, 52);
  assert.equal(dInfo.claimCells, 13);
  assert.match(dInfo.undoText, /悔棋/);
  assert.match(dInfo.fwdText, /前進/);
  assert.doesNotMatch(dInfo.fwdText, /重做/);
  assert.equal(dInfo.moreAppsHref, 'https://peterkuo.github.io/webApps/');
  assert.match(dInfo.feedbackHref, /https:\/\/peterkuo\.github\.io\/webApps\/feedback\/\?app=cheat.*lang=zh-TW/);

  // Load puzzle 1 (>4 Aces), check guaranteed alert badge + clickable Eval pill toggle + Call Bluff! -> reveal strip visible!
  await desk.client.eval(`window.CheatApp.loadPuzzle('p1-math-over-4')`);
  await wait(180);
  assert.equal(await desk.client.eval(`document.getElementById('claimAlert').hidden`), false);
  await desk.client.eval(`document.getElementById('sideTabEval').click()`);
  await wait(80);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'false');
  // Toggle ON directly via #evalStatusTag pill button!
  await desk.client.eval(`document.getElementById('evalStatusTag').click()`);
  await wait(160);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'true');
  assert.equal(await desk.client.eval(`document.getElementById('evalToggleBtn').getAttribute('aria-pressed')`), 'true');
  assert.match(await desk.client.eval(`document.getElementById('evalBody').textContent`), /100%|數學必謊/);
  // Toggle OFF and back ON via #evalStatusTag to prove true bidirectional toggle
  await desk.client.eval(`document.getElementById('evalStatusTag').click()`);
  await wait(80);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'false');
  await desk.client.eval(`document.getElementById('evalStatusTag').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`document.getElementById('evalStatusTag').getAttribute('aria-pressed')`), 'true');
  await desk.client.eval(`document.getElementById('callBluffBtn').click()`);
  await wait(250);
  assert.equal(await desk.client.eval(`document.getElementById('revealStrip').hidden`), false, 'Bluff reveal strip must show!');
  const challengeLogTxt = await desk.client.eval(`document.getElementById('moveLog').textContent`);
  assert.match(challengeLogTxt, /\[[^\]]+\]/, 'Challenge moveLog must include revealed cards!');
  assert.match(challengeLogTxt, /南家（你）/, 'Move log must identify player seat with compass + (你)');

  // Test round result modal × close button via authentic #ioDialog import of a finished 1-move game
  await desk.client.eval(`(() => {
    const C = window.CheatCore;
    const all = Array.from({ length: 52 }, (_, i) => i);
    const hands = [[all[0]], all.slice(1, 18), all.slice(18, 35), all.slice(35, 52)];
    let st = C.createGame({
      rules: Object.assign({}, C.RULES_PRESETS.taiwan, { lastCardChallenge: false }),
      seed: 1, dealer: 0, firstTurn: 0, initialHands: hands
    });
    st = C.applyAction(st, { type: 'play', seat: 0, claimedRank: 0, cards: [all[0]] });
    const rec = C.encodeRecord(st);
    document.getElementById('ioBtn').click();
    document.getElementById('ioTextarea').value = rec;
    document.getElementById('ioImportBtn').click();
  })()`);
  await wait(250);
  const resCloseInfo = await desk.client.eval(`(() => {
    const ov = document.getElementById('roundResult');
    const closeBtn = document.getElementById('resultCloseBtn');
    const resTxt = document.getElementById('resultScores').textContent;
    const sdTxt = document.getElementById('showdownDetails').textContent;
    const shownBefore = !ov.hidden;
    const hasClose = !!closeBtn && closeBtn.getBoundingClientRect().width >= 30;
    closeBtn.click();
    const hiddenAfter = ov.hidden;
    const reopenVisible = !document.getElementById('showResultBtn').hidden;
    document.getElementById('showResultBtn').click();
    const shownAgain = !ov.hidden;
    return { shownBefore, hasClose, hiddenAfter, reopenVisible, shownAgain, resTxt, sdTxt };
  })()`);
  assert.equal(resCloseInfo.shownBefore, true, 'Round result modal must appear when round ends');
  assert.equal(resCloseInfo.hasClose, true, 'Round result modal must have visible × close button');
  assert.equal(resCloseInfo.hiddenAfter, true, 'Clicking × must dismiss round result modal');
  assert.equal(resCloseInfo.reopenVisible, true, 'Result reopen button must appear after dismissing modal');
  assert.equal(resCloseInfo.shownAgain, true, 'Clicking Result reopen button must show modal again');
  assert.match(resCloseInfo.resTxt, /南家（你）/, 'Result scores must show compass + (你)');
  assert.match(resCloseInfo.sdTxt, /南家（你）/, 'Showdown details must show compass + (你)');

  // Switch to 3-player preset & verify seat3 hidden + 17/18 cards
  await desk.client.eval(`window.CheatApp.setRulesPreset('three')`);
  await wait(200);
  const p3 = await desk.client.eval(`({
    preset: window.CheatApp.getState().preset,
    seat3Hidden: document.getElementById('seat3').hidden,
    handCnt: window.CheatApp.getState().handCount
  })`);
  assert.equal(p3.preset, 'three');
  assert.equal(p3.seat3Hidden, true);
  assert.ok(p3.handCnt === 17 || p3.handCnt === 18);

  // Switch to Sequential A→K preset
  await desk.client.eval(`window.CheatApp.setRulesPreset('sequential')`);
  await wait(150);
  assert.equal(await desk.client.eval(`window.CheatApp.getState().mode`), 'sequential');

  // Verify Share QR <svg> renders visibly
  await desk.client.eval(`document.getElementById('shareBtn').click()`);
  await wait(200);
  const qrCheck = await desk.client.eval(`(() => {
    const svg = document.querySelector('#shareQrBox svg');
    if (!svg) return { ok: false };
    const r = svg.getBoundingClientRect();
    return { ok: r.width >= 100 && r.height >= 100 && !!svg.querySelector('path'), w: r.width, h: r.height };
  })()`);
  assert.equal(qrCheck.ok, true, 'QR <svg> must render visibly');
  await desk.client.eval(`document.getElementById('shareDialog').close()`);

  // Verify #ioDialog CHEAT-RECORD v1 restore
  await desk.client.eval(`document.getElementById('ioBtn').click()`);
  await wait(120);
  assert.match(await desk.client.eval(`document.getElementById('ioTextarea').value`), /^CHEAT-RECORD v1/);
  await desk.client.eval(`document.getElementById('ioImportBtn').click()`);
  await wait(150);
  assert.equal(await desk.client.eval(`window.CheatApp.getState().phase`), 'playing');

  // Verify Pass & Play anti-peek curtain hides hand AND tracker matrix!
  await desk.client.eval(`window.CheatApp.setPlayModeLocal()`);
  await wait(150);
  const curtainInfo = await desk.client.eval(`({
    curtainHidden: document.getElementById('passCurtain').hidden,
    handCards: document.querySelectorAll('#playerHand .card-btn').length,
    maskedCells: document.querySelectorAll('#deckMatrix .dm-cell.hidden-mask').length
  })`);
  assert.equal(curtainInfo.curtainHidden, false, 'Pass & Play curtain must appear');
  assert.equal(curtainInfo.handCards, 0, 'Hand must be empty under curtain');
  assert.equal(curtainInfo.maskedCells, 52, 'Tracker matrix must be masked under curtain');
  await desk.client.eval(`document.getElementById('curtainRevealBtn').click()`);
  await wait(100);
  assert.equal(await desk.client.eval(`document.getElementById('passCurtain').hidden`), true);

  // ---- 2. Mobile 390x844 + 4 lightweight tabs preserve selection + 0px overflow ----
  const mob = await openTab(url + '?lang=zh-TW');
  watchErrors(mob.client, 'mobile');
  await mob.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(600);
  await mob.client.eval(`window.CheatApp.loadPuzzle('p8-trap-honest-lead')`);
  await wait(150);

  const mOverflow0 = await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
  assert.ok(mOverflow0 <= 0, `Mobile table overflow: ${mOverflow0}px`);

  // Verify Top 2 & Top 3 on mobile table tab: toolbar visible, 44px icon buttons, collapsible rank pill
  const mobUx = await mob.client.eval(`(() => {
    const rMode = document.getElementById('modeBtn').getBoundingClientRect();
    const rUndo = document.getElementById('undoBtn').getBoundingClientRect();
    const rNew = document.getElementById('newRoundBtn').getBoundingClientRect();
    const rShare = document.getElementById('shareBtn').getBoundingClientRect();
    const rHelp = document.getElementById('help').getBoundingClientRect();
    const barHiddenBefore = document.getElementById('rankPickerBar').hidden;
    document.getElementById('rankPillBtn').click();
    const barHiddenAfter = document.getElementById('rankPickerBar').hidden;
    const chip = document.querySelector('#rankPickerBar .rank-chip');
    const chipH = chip ? chip.getBoundingClientRect().height : 0;
    if (chip) chip.click();
    const barHiddenClosed = document.getElementById('rankPickerBar').hidden;
    return {
      modeVisible: rMode.width > 0 && rMode.height > 0,
      undoVisible: rUndo.width > 0 && rUndo.height > 0,
      newVisible: rNew.width > 0 && rNew.height > 0,
      shareSize: Math.min(rShare.width, rShare.height),
      helpSize: Math.min(rHelp.width, rHelp.height),
      barHiddenBefore, barHiddenAfter, barHiddenClosed, chipH
    };
  })()`);
  assert.equal(mobUx.modeVisible, true, 'Mobile table must show Mode button');
  assert.equal(mobUx.undoVisible, true, 'Mobile table must show Undo button');
  assert.equal(mobUx.newVisible, true, 'Mobile table must show New button');
  assert.ok(mobUx.shareSize >= 44 && mobUx.helpSize >= 44, `Mobile icon buttons must be >=44px (${mobUx.shareSize}/${mobUx.helpSize})`);
  assert.equal(mobUx.barHiddenBefore, true, 'Rank picker grid must start collapsed');
  assert.equal(mobUx.barHiddenAfter, false, 'Rank picker grid must open on pill click');
  assert.ok(mobUx.chipH >= 44, `Mobile rank chip height must be >=44px (got ${mobUx.chipH})`);
  assert.equal(mobUx.barHiddenClosed, true, 'Rank picker grid must close after picking rank');

  // Click first card in hand to select it
  await mob.client.eval(`document.querySelector('#playerHand .card-btn').click()`);
  await wait(80);
  const selBefore = await mob.client.eval(`window.CheatApp.getState().selected`);
  assert.equal(selBefore.length, 1);

  for (const tabId of ['tabTracker', 'tabRecord', 'tabEval', 'tabTable']) {
    await mob.client.eval(`document.getElementById('${tabId}').click()`);
    await wait(110);
    const ov = await mob.client.eval(`document.documentElement.scrollWidth - window.innerWidth`);
    assert.ok(ov <= 0, `Mobile ${tabId} overflow: ${ov}px`);
  }
  const selAfter = await mob.client.eval(`window.CheatApp.getState().selected`);
  assert.deepEqual(selAfter, selBefore, 'Switching 4 mobile tabs must preserve selected cards!');

  // ---- 3. Dual-window same-browser P2P (4-player SRA 13-card deal!) ----
  const host = await openTab(url + '?lang=en');
  const guest = await openTab(url + '?lang=en');
  watchErrors(host.client, 'p2p-host');
  watchErrors(guest.client, 'p2p-guest');
  await wait(450);
  await host.client.eval(`window.CheatApp.setRulesPreset('taiwan'); window.CheatApp.startLocalP2P({ isHost: true, roomCode: 'CH77', role: 'player' })`);
  await wait(700);
  await guest.client.eval(`window.CheatApp.startLocalP2P({ isHost: false, roomCode: 'CH77', role: 'player' })`);
  await wait(700);
  const hs = await host.client.eval(`window.CheatApp.getState()`);
  const gs = await guest.client.eval(`window.CheatApp.getState()`);
  assert.equal(hs.room, 'CH77');
  assert.equal(gs.room, 'CH77');
  assert.equal(hs.cryptoVerified, true, 'Host SRA proof must verify');
  assert.equal(gs.handCount, 13, 'Guest must receive 13 private cards');
  assert.equal(await host.client.eval(`document.getElementById('seat0Name').textContent`), 'South (You)', 'P2P host must show South (You)');
  assert.equal(await guest.client.eval(`document.getElementById('seat0Name').textContent`), 'West (You)', 'P2P guest must show West (You)');

  // Verify Top 1: Host plays 1 card, then Guest clicks Call Bluff! without crashing & syncs!
  await host.client.eval(`document.querySelector('#playerHand .card-btn').click(); document.getElementById('playBtn').click()`);
  await wait(450);
  const guestCanCall = await guest.client.eval(`!document.getElementById('callBluffBtn').disabled`);
  assert.equal(guestCanCall, true, 'Guest must be able to click Call Bluff after host plays');
  await guest.client.eval(`document.getElementById('callBluffBtn').click()`);
  await wait(500);
  const afterCall = await guest.client.eval(`({
    revealShown: !document.getElementById('revealStrip').hidden,
    pileCount: window.CheatApp.getState().pileCount,
    logText: document.getElementById('moveLog').textContent
  })`);
  assert.equal(afterCall.revealShown, true, 'Guest must see reveal strip after calling bluff');
  assert.equal(afterCall.pileCount, 0, 'Pile must clear after challenge resolves');
  assert.match(afterCall.logText, /\[[^\]]+\]/, 'Guest challenge log must show revealed cards');

  // ---- 4. Extreme locales (de desktop + ar RTL mobile) layout check ----
  const deTab = await openTab(url + '?lang=de');
  watchErrors(deTab.client, 'de-desktop');
  await deTab.client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await wait(400);
  assert.ok((await deTab.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'German desktop overflow!');
  assert.equal(await deTab.client.eval(`document.getElementById('seat0Name').textContent`), 'Süd (Du)');

  const rtlTab = await openTab(url + '?lang=ar');
  watchErrors(rtlTab.client, 'ar');
  await rtlTab.client.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await wait(400);
  assert.equal(await rtlTab.client.eval(`document.documentElement.dir`), 'rtl');
  assert.ok((await rtlTab.client.eval(`document.documentElement.scrollWidth - window.innerWidth`)) <= 0, 'Arabic RTL overflow!');

  // ---- 4b. R163 shell swatches + dark tracker + Online Lobby + resizer + R168/R154 ----
  const r163 = await desk.client.eval(`(() => {
    const sw = document.querySelector('#helpShellSwatches .shell-swatch[data-swatch="pineDark"]');
    if (!sw) return { ok: false, reason: 'missing swatch' };
    sw.click();
    const tone = document.documentElement.dataset.themeTone;
    const shell = document.documentElement.dataset.shell;
    const dmBg = getComputedStyle(document.querySelector('#deckMatrix .dm-cell')).backgroundColor;
    document.querySelector('#helpShellSwatches .shell-swatch[data-swatch="warm"]').click();
    const resizer = document.getElementById('paneResizer');
    resizer.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    const resizedW = Math.round(document.getElementById('paneSide').getBoundingClientRect().width);
    resizer.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    return {
      ok: true, tone, shell, dmBg, resizedW,
      lobbyTitle: document.querySelector('#p2pLobbyBox .p2p-lobby-title')?.textContent || '',
      langInHelp: Boolean(document.querySelector('#helpDialog #language')),
      firstDialog: document.querySelector('dialog')?.id || '',
      toastDisplay: getComputedStyle(document.getElementById('appToast')).display
    };
  })()`);
  assert.equal(r163.ok, true, r163.reason);
  assert.equal(r163.tone, 'dark');
  assert.equal(r163.shell, 'pineDark');
  assert.notEqual(r163.dmBg, 'rgb(255, 255, 255)');
  assert.ok(r163.resizedW >= 344, 'Sidebar resizer must widen panel, got ' + r163.resizedW);
  assert.ok(r163.lobbyTitle.length > 0, 'Online Lobby title must exist');
  assert.equal(r163.langInHelp, true, '#language must be inside #helpDialog');
  assert.equal(r163.firstDialog, 'helpDialog', 'First <dialog> must be #helpDialog');
  assert.equal(r163.toastDisplay, 'none', '#appToast must default to display:none');

  // ---- 5. Standalone offline.html (file://) smoke ----
  const off = await openTab('file:///' + join(rootDir, 'offline.html').replaceAll('\\', '/'));
  watchErrors(off.client, 'offline');
  await wait(450);
  assert.equal(await off.client.eval(`document.querySelectorAll('#deckMatrix .dm-cell').length`), 52);

  assert.equal(errors.length, 0, 'Browser errors:\n' + errors.join('\n'));
  console.log(`PASS e2e-edge: desktop(1280x800 fullH=${dInfo.tableHeight}px cardW=${dInfo.cardW}px)=0px, seat=南家（你）, eval-pill-btn=OK, result-close=OK, mobile(390x844)=${mOverflow0}px, 4-tabs-keep-sel=OK, reveal=OK, curtain=OK, 3P/Seq=OK, qr-svg=${qrCheck.w}x${qrCheck.h}, io=OK, p2p-sra=OK, de/ar-rtl=0px, offline-file=OK, errors=0`);
} catch (err) {
  console.error('FAIL e2e-edge:', err);
  process.exitCode = 1;
} finally {
  for (const c of openClients) c.close();
  try { proc.kill('SIGKILL'); } catch { /* ignore */ }
  server.closeAllConnections?.();
  server.close();
  await wait(250);
  try { rmSync(userData, { recursive: true, force: true }); } catch { /* ignore */ }
  process.exit(process.exitCode || 0);
}
