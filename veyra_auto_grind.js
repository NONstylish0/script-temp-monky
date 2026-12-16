// ==UserScript==
// @name         event-spam (demonicscans)
// @namespace    local.event-spam
// @version      2.6
// @description  Auto join/attack bot for demonicscans.org and veyragame.com active_wave.php
// @match        https://demonicscans.org/active_wave.php*
// @match        https://veyragame.com/active_wave.php*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  // ---------- Page cleanup (runs before the page paints) ----------

  const PAGE_CSS = `
    #autoFarmPanel, .gate-info, .snow { display: none !important; }

    .wave-title { display: flex !important; flex-wrap: wrap; align-items: baseline; justify-content: center;
      gap: 2px 14px; padding: 5px 10px !important; margin: 6px auto !important; font-size: 15px !important; }
    .wave-title > div { margin: 0 !important; font-size: 11px !important; }
    .wave-title br { display: none; }

    .batch-loot-card { padding: 6px 10px !important; margin-top: 6px !important; margin-bottom: 6px !important; gap: 6px !important; }
    .batch-loot-card .bl-row-bottom, #lootStatus { display: none !important; }
    .batch-loot-card .btn, .batch-loot-card button, #waveQolPanel .modern-select {
      padding: 3px 8px !important; font-size: 11px !important; min-height: 0 !important; line-height: 1.3 !important; }
    #waveQolPanel { gap: 4px !important; }
    #waveQolPanel .qol-top, #waveQolPanel .qol-filters, #waveQolPanel .qol-attacks, #waveQolPanel .qol-select-actions { gap: 4px 8px !important; }
    #waveQolPanel label { font-size: 11px !important; }
    #waveQolPanel .qol-title { font-size: 12px !important; }
    #batchAttackStatus { min-height: 0 !important; }
    #batchAttackStatus:empty { display: none; }

    .player-resources { display: flex !important; justify-content: center; gap: 22px; padding: 4px 12px !important; margin: 6px auto !important; }
    .player-resources .res-row { margin: 0 !important; gap: 6px !important; }
    .player-resources .res-label { flex: 0 0 auto !important; font-size: 12px !important; }
    .player-resources .res-bar { display: none !important; }
    .player-resources .res-meta { font-size: 12px !important; font-weight: 700; }

    /* Auto Summon Timers: one horizontal row, status shown as a tick or cross only */
    .es-summon-list { flex-direction: row !important; flex-wrap: nowrap !important; align-items: stretch !important;
      justify-content: flex-start !important; gap: 6px !important; overflow-x: auto; padding-bottom: 4px !important; }
    .es-summon-list .auto-summon-card { width: auto !important; min-width: 210px; max-width: none !important; flex: 0 0 auto !important;
      display: flex !important; align-items: center; gap: 8px; padding: 6px 9px !important; border-radius: 10px !important; box-shadow: none !important; }
    .es-summon-list .auto-summon-head { flex: 1 1 auto; min-width: 0; gap: 8px !important; }
    .es-summon-list .auto-summon-img { width: 36px !important; height: 36px !important; border-radius: 8px !important; }
    .es-summon-list .auto-summon-name { font-size: 12px !important; line-height: 1.2; }
    .es-summon-list .auto-summon-sub { margin-top: 2px !important; font-size: 11px !important; line-height: 1.2; white-space: nowrap; }
    .es-summon-list .auto-summon-status { margin: 0 !important; padding: 0 !important; border: 0 !important; background: none !important;
      font-size: 0 !important; width: 20px; height: 20px; flex: 0 0 auto; display: flex !important; align-items: center; justify-content: center; }
    .es-summon-list .auto-summon-status::before { font-size: 14px; font-weight: 900; line-height: 1; }
    .es-summon-list .auto-summon-status.alive::before { content: '✓'; color: #7CFFB8; }
    .es-summon-list .auto-summon-status:not(.alive)::before { content: '✗'; color: #ff5d6c; }
    .es-summon-box > div:first-child { padding: 0 2px 4px !important; }

    /* HP / Mana: text only, on the right side of the unclaimed-kills row */
    .bl-row-top { display: flex !important; align-items: center; flex-wrap: wrap; gap: 8px; }
    .es-res-inline { display: flex !important; align-items: center; gap: 12px !important; margin: 0 0 0 auto !important;
      padding: 0 !important; max-width: none !important; background: none !important; border: 0 !important; box-shadow: none !important; }
    .es-res-inline .res-row { display: flex !important; align-items: center; gap: 4px !important; margin: 0 !important; }
    .es-res-inline .res-label { font-size: 12px !important; color: #9aa0be; }
    .es-res-inline .res-meta { font-size: 12px !important; font-weight: 700; color: #e6e9ff; white-space: nowrap; }
  `;
  const pageStyle = document.createElement('style');
  pageStyle.id = 'es-page-css';
  pageStyle.textContent = PAGE_CSS;
  (document.head || document.documentElement).appendChild(pageStyle);

  // ---------- Data ----------

  const WAVE_MONSTERS = {
    'gate=3&wave=3': ['Goblin Skirmisher', 'Goblin Slinger', 'Orc Grunt', 'Orc Bonecrusher', 'Hobgoblin Spearman'],
    'gate=3&wave=5': ['Troll Ravager', 'Lizardman Flamecaster', 'Troll Brawler', 'Lizardman Shadowclaw'],
    'gate=3&wave=8': ['Lizardman Bloodpriest', 'Lizardman Dreadblade', 'Lizardman Guardian', 'Lizardman Juggernaut', 'Lizardman Vanguard', 'Lizardman Warmage'],
    'gate=3&wave=8&boss=1': ['Drakzareth The Cataclysmic Half Dragon King', 'Hrazz The Dawnflame Seraph', 'Skarn, The Molten General', 'Vessir, The Solar Inferna Empress'],
    'event=3&wave=1': ['Grinjack the Pumpkin-Biter', 'Count Gobsferatu', 'Rot-Maw Zomblin', 'Witchling Hexnose', 'Mummy-Rap Scabs', 'Lycan-Gob Howlerip', 'Candy Reaper Nibblegrim']
  };

  const DEFAULTS = {
    waveSetting: 'gate=3&wave=3',
    userId: '',
    minHp: 30,
    maxHp: 70,
    slashDamage: 25000,
    targetDamage: 100000,
    attackDelay: 1700,
    scanDelay: 10000,
    fontSize: 12,
    questMode: 'off',              // off | kills | damage | adventure
    amounts: { kills: 10, damage: 50000000 },
    targets: {},                   // selected monsters, per wave
    quests: {},                    // adventure rows, per wave
    wins: {},                      // window geometry: main, log
    sections: {},                  // which panel sections are open
    logOpen: false,
    togglePos: null
  };

  const settings = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), GM_getValue('botSettings', {}));

  // Upgrade settings saved by older versions.
  (function migrate() {
    if (!settings.targets || typeof settings.targets !== 'object' || Array.isArray(settings.targets)) settings.targets = {};
    if (!settings.quests || typeof settings.quests !== 'object' || Array.isArray(settings.quests)) settings.quests = {};
    if (!settings.wins || typeof settings.wins !== 'object') settings.wins = {};
    if (!settings.sections || typeof settings.sections !== 'object') settings.sections = {};
    if (!settings.amounts || typeof settings.amounts !== 'object') settings.amounts = {};
    settings.amounts = Object.assign({ kills: 10, damage: 50000000 }, settings.amounts);

    if (settings.win && !settings.wins.main) settings.wins.main = settings.win;
    delete settings.win;
    delete settings.winMin;

    if (typeof settings.targetAmount === 'number') {
      if (settings.questMode === 'damage') settings.amounts.damage = settings.targetAmount;
      else settings.amounts.kills = settings.targetAmount;
      delete settings.targetAmount;
    }

    const allowed = WAVE_MONSTERS[settings.waveSetting] || [];
    if (Array.isArray(settings.monsterTargets) && settings.monsterTargets.length && !settings.targets[settings.waveSetting]) {
      settings.targets[settings.waveSetting] = settings.monsterTargets.filter(n => allowed.includes(n));
    }
    if (Array.isArray(settings.quest) && settings.quest.length && !settings.quests[settings.waveSetting]) {
      settings.quests[settings.waveSetting] = settings.quest.filter(r => allowed.includes(r.name));
    }
    delete settings.monsterTargets;
    delete settings.quest;
  })();

  const bot = {
    running: false,
    timer: null,
    userId: null,
    stamina: 0,
    battlesJoined: 0,
    corpses: 0,
    currentDamage: 0,
    available: [],
    failStreak: 0,
    fighting: false,
    stopRequested: false,
    kills: 0,
    totalDamage: 0,
    questDone: {},
    lastScan: '',
    retries: 0,
    attacks: 0,
    joins: 0,
    errors: 0
  };

  const ui = {};
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function saveSettings() {
    GM_setValue('botSettings', settings);
  }

  function getUserIdFromPage() {
    const link = document.querySelector('a[href*="player.php?pid="]');
    if (!link) return null;
    const m = link.href.match(/pid=(\d+)/);
    return m ? m[1] : null;
  }

  function getCookie(name) {
    const parts = `; ${document.cookie}`.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
    return null;
  }

  function waveMonsters() { return WAVE_MONSTERS[settings.waveSetting] || []; }
  function selectedMonsters() { return settings.targets[settings.waveSetting] || []; }
  function questRows() {
    if (!settings.quests[settings.waveSetting]) settings.quests[settings.waveSetting] = [];
    return settings.quests[settings.waveSetting];
  }
  function validQuest() { return questRows().filter(q => q.name && q.kills > 0); }

  // ---------- Logging ----------

  const LOG_MAX = 1000;
  const logBuf = [];

  const pad = (n, w = 2) => String(n).padStart(w, '0');
  function fmtTime(t) {
    const d = new Date(t);
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}.${pad(d.getMilliseconds(), 3)}`;
  }
  function fmtLine(entry) {
    return `${fmtTime(entry.t)}  ${entry.lvl.toUpperCase().padEnd(7)} ${entry.msg}`;
  }

  // Levels: info, success, warning, error, attack, skill, debug
  function log(msg, lvl = 'info') {
    const entry = { t: Date.now(), lvl, msg: String(msg) };
    logBuf.push(entry);
    if (logBuf.length > LOG_MAX) logBuf.shift();
    if (lvl === 'error') console.error('[event-spam]', entry.msg);
    else console.log('[event-spam]', entry.msg);
    if (ui.log) appendLogRow(entry);
  }

  function logError(context, err) {
    bot.errors++;
    const message = err && err.message ? err.message : String(err);
    log(`${context}: ${message}`, 'error');
    if (err && err.stack) {
      const where = err.stack.split('\n').slice(1, 4).map(s => s.trim()).join(' <- ');
      log(`  at ${where}`, 'error');
    }
  }

  function appendLogRow(entry) {
    ui.log.appendChild(el('div', `es-e ${entry.lvl}`, fmtLine(entry)));
    while (ui.log.childElementCount > LOG_MAX) ui.log.removeChild(ui.log.firstChild);
    ui.log.scrollTop = ui.log.scrollHeight;
  }

  function renderLog() {
    ui.log.innerHTML = '';
    logBuf.forEach(appendLogRow);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    }
    return Promise.resolve(fallbackCopy(text));
  }

  function fallbackCopy(text) {
    const ta = el('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }

  function copyLog() {
    copyText(logBuf.map(fmtLine).join('\n')).then(ok => {
      log(ok ? `Copied ${logBuf.length} log lines to the clipboard` : 'Copy failed: select the text in the log window and copy it manually', ok ? 'info' : 'warning');
    });
  }

  function clearLog() {
    logBuf.length = 0;
    renderLog();
    log('Log cleared', 'info');
  }

  // ---------- Network ----------

  // Every request is logged (debug level) with its status and timing.
  async function request(label, url, opts) {
    const t0 = performance.now();
    let res;
    try {
      res = await fetch(url, opts || {});
    } catch (e) {
      throw new Error(`${label}: network error (${e.message})`);
    }
    const text = await res.text();
    const ms = Math.round(performance.now() - t0);
    log(`${label}: HTTP ${res.status} in ${ms} ms`, 'debug');
    return { ok: res.ok, status: res.status, text };
  }

  const snippet = text => String(text || '').replace(/\s+/g, ' ').slice(0, 160);

  // ---------- Floating windows (main window and log window share this code) ----------

  const MINS = { main: [300, 240], log: [300, 130] };

  function defaultGeom(key) {
    if (key === 'log') return { left: 16, top: Math.max(16, window.innerHeight - 340), width: 520, height: 300 };
    return { left: Math.max(8, window.innerWidth - 400), top: 90, width: 340, height: 540 };
  }

  function clampGeom(g, key) {
    const [mw, mh] = MINS[key];
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = clamp(g.width, mw, Math.max(mw, vw));
    const height = clamp(g.height, mh, Math.max(mh, vh));
    return {
      width,
      height,
      left: clamp(g.left, 0, Math.max(0, vw - width)),
      top: clamp(g.top, 0, Math.max(0, vh - height))
    };
  }

  function applyGeom(win, g) {
    win.style.left = g.left + 'px';
    win.style.top = g.top + 'px';
    win.style.width = g.width + 'px';
    win.style.height = g.height + 'px';
    win.style.right = 'auto';
  }

  function saveGeom(win, key) {
    const r = win.getBoundingClientRect();
    const minimized = win.classList.contains('es-min');
    const prev = settings.wins[key] || {};
    settings.wins[key] = {
      left: Math.round(r.left),
      top: Math.round(r.top),
      width: Math.round(r.width),
      height: minimized ? (prev.height || defaultGeom(key).height) : Math.round(r.height),
      min: minimized
    };
    saveSettings();
  }

  // Follows a pointer drag, one update per animation frame.
  function trackPointer(handle, startEvent, onMove, onEnd) {
    let frame = 0;
    let last = null;
    try {
      if (handle.setPointerCapture) handle.setPointerCapture(startEvent.pointerId);
    } catch (e) { /* listeners still work without capture */ }
    const move = ev => {
      last = ev;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        onMove(last);
      });
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', up);
      handle.removeEventListener('pointercancel', up);
      if (frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        onMove(last);
      }
      onEnd();
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  }

  function bindDrag(win, key) {
    const head = win.querySelector('.es-head');
    head.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const r = win.getBoundingClientRect();
      const offX = e.clientX - r.left;
      const offY = e.clientY - r.top;
      trackPointer(head, e, ev => {
        const w = win.offsetWidth;
        const h = win.offsetHeight;
        win.style.left = clamp(ev.clientX - offX, 0, Math.max(0, window.innerWidth - w)) + 'px';
        win.style.top = clamp(ev.clientY - offY, 0, Math.max(0, window.innerHeight - h)) + 'px';
        win.style.right = 'auto';
      }, () => saveGeom(win, key));
    });
    head.addEventListener('dblclick', e => {
      if (!e.target.closest('button')) setMin(win, key, !win.classList.contains('es-min'));
    });
  }

  function bindResize(win, key, handle, dir) {
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = win.getBoundingClientRect();
      const sx = e.clientX;
      const sy = e.clientY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const [mw, mh] = MINS[key];
      trackPointer(handle, e, ev => {
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        let left = r.left;
        let top = r.top;
        let right = r.right;
        let bottom = r.bottom;
        if (dir.includes('e')) right = clamp(r.right + dx, left + mw, vw);
        if (dir.includes('w')) left = clamp(r.left + dx, 0, right - mw);
        if (dir.includes('s')) bottom = clamp(r.bottom + dy, top + mh, vh);
        if (dir.includes('n')) top = clamp(r.top + dy, 0, bottom - mh);
        applyGeom(win, { left, top, width: right - left, height: bottom - top });
      }, () => saveGeom(win, key));
    });
  }

  function buildFloating(id, html, key) {
    const win = el('div', 'es-float');
    win.id = id;
    win.innerHTML = html;
    document.body.appendChild(win);
    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(dir => {
      const handle = el('div', 'es-rs ' + dir);
      win.appendChild(handle);
      bindResize(win, key, handle, dir);
    });
    bindDrag(win, key);
    return win;
  }

  function setMin(win, key, min) {
    win.classList.toggle('es-min', min);
    const btn = win.querySelector('[data-act="min"]');
    if (btn) {
      btn.textContent = min ? '▢' : '–';
      btn.title = min ? 'Restore' : 'Minimize';
    }
    saveGeom(win, key);
  }

  function openWin(win, key) {
    applyGeom(win, clampGeom(settings.wins[key] || defaultGeom(key), key));
    if (settings.wins[key] && settings.wins[key].min) win.classList.add('es-min');
    win.classList.add('es-open');
  }

  function closeWin(win) {
    win.classList.remove('es-open');
  }

  function toggleLogWin() {
    settings.logOpen = !ui.logWin.classList.contains('es-open');
    if (settings.logOpen) openWin(ui.logWin, 'log');
    else closeWin(ui.logWin);
    saveSettings();
  }

  function setFontSize(px, save = true) {
    settings.fontSize = clamp(px, 9, 18);
    ui.win.style.setProperty('--es-fs', settings.fontSize + 'px');
    ui.logWin.style.setProperty('--es-fs', settings.fontSize + 'px');
    if (save) saveSettings();
  }

  // ---------- Panel markup ----------

  const PANEL_CSS = `
    .es-float { --bg: #14151f; --card: #1b1d2b; --line: #2a2d45; --text: #e6e9ff; --muted: #9aa0be;
      --gold: #ffd369; --green: #35d07f; --red: #ff5d6c; --amber: #ffb454; --blue: #2f7dff;
      position: fixed; z-index: 99999; display: none; flex-direction: column; overflow: hidden;
      background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0,0,0,.55); box-sizing: border-box;
      font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; font-size: var(--es-fs, 12px); line-height: 1.35; }
    .es-float * { box-sizing: border-box; }
    .es-float.es-open { display: flex; }
    .es-float.es-min { height: auto !important; }
    .es-float.es-min > :not(.es-head) { display: none !important; }

    .es-float .es-head { display: flex; align-items: center; gap: 6px; padding: 7px 9px; flex: 0 0 auto; cursor: move; user-select: none;
      background: linear-gradient(180deg, #23263d, #1a1c2c); border-bottom: 1px solid var(--line); }
    .es-float .es-logo { color: var(--gold); }
    .es-float .es-name { flex: 1; font-weight: 700; letter-spacing: .04em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .es-float .es-ib { background: transparent; border: 0; color: var(--muted); cursor: pointer; font: inherit; padding: 2px 6px; border-radius: 6px; }
    .es-float .es-ib:hover { background: #2a2d45; color: var(--text); }
    .es-float .es-ib.es-close:hover { background: var(--red); color: #fff; }

    .es-float .es-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 9px; display: flex; flex-direction: column; gap: 7px;
      scrollbar-width: thin; scrollbar-color: #3a3e5c transparent; }
    .es-float .es-chips { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .es-float .es-chip { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 4px 6px;
      display: flex; flex-direction: column; align-items: center; }
    .es-float .es-chip span { color: var(--muted); font-size: .8em; }
    .es-float .es-chip b { color: var(--gold); font-size: 1.1em; }

    .es-float .es-card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 7px;
      display: flex; flex-direction: column; gap: 6px; }
    .es-float .es-field { display: flex; flex-direction: column; gap: 3px; color: var(--muted); font-size: .9em; }
    .es-float input, .es-float select { background: #10111a; color: var(--text); border: 1px solid var(--line); border-radius: 7px;
      padding: 4px 6px; font: inherit; outline: none; min-width: 0; width: 100%; }
    .es-float input:focus, .es-float select:focus { border-color: var(--blue); }
    .es-float select option { background: #10111a; }
    .es-float .es-progress { display: flex; justify-content: space-between; color: var(--muted); }
    .es-float .es-progress b { color: var(--green); }

    /* Collapsible sections with an arrow */
    .es-float details.es-sec { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 0; }
    .es-float details.es-sec > summary { list-style: none; cursor: pointer; padding: 6px 9px; color: var(--gold); font-weight: 600;
      display: flex; align-items: center; gap: 6px; user-select: none; }
    .es-float details.es-sec > summary::-webkit-details-marker { display: none; }
    .es-float details.es-sec > summary::before { content: '▸'; color: var(--muted); width: 10px; transition: transform .15s; display: inline-block; }
    .es-float details.es-sec[open] > summary::before { content: '▾'; }
    .es-float details.es-sec > .es-sec-body { padding: 0 9px 9px; display: flex; flex-direction: column; gap: 6px; }
    .es-float details.es-sec .es-sec-note { color: var(--muted); font-size: .85em; }

    .es-float .es-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; }

    /* Only the active quest mode shows its section */
    #es-win:not(.es-m-kills) #es-sec-kills,
    #es-win:not(.es-m-damage) #es-sec-damage,
    #es-win:not(.es-m-adv) #es-sec-adv,
    #es-win.es-m-adv #es-sec-monsters,
    #es-win:not(.es-target) #es-progress-row { display: none; }

    .es-float .es-dd { position: relative; }
    .es-float .es-dd-btn { text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
      background: #10111a; color: var(--text); border: 1px solid var(--line); border-radius: 7px; padding: 4px 6px; font: inherit; width: 100%; }
    .es-float .es-dd-list { display: none; position: absolute; left: 0; right: 0; top: 100%; z-index: 20; background: #10111a;
      border: 1px solid var(--line); border-radius: 7px; padding: 3px 0; box-shadow: 0 8px 20px rgba(0,0,0,.5); max-height: 260px; overflow-y: auto; }
    .es-float .es-dd-list.es-show { display: block; }
    .es-float .es-mon { display: flex; align-items: center; gap: 6px; padding: 3px 8px; color: var(--text); cursor: pointer; }
    .es-float .es-mon:hover { background: #1b1d2b; }
    .es-float .es-mon input { width: auto; }

    .es-float .es-qrow { border-top: 1px solid var(--line); padding-top: 5px; display: flex; flex-direction: column; gap: 4px; }
    .es-float .es-qline { display: flex; align-items: center; gap: 5px; }
    .es-float .es-qline input { width: 62px; flex: 0 0 auto; }
    .es-float .es-qline input.es-qdmg { width: 92px; }
    .es-float .es-qprog { flex: 1; text-align: right; color: var(--muted); white-space: nowrap; }
    .es-float .es-qdel { background: transparent; border: 1px solid var(--line); color: var(--red); border-radius: 6px; cursor: pointer; font: inherit; padding: 1px 7px; }
    .es-float .es-btn { background: transparent; border: 1px dashed var(--green); color: var(--green); border-radius: 7px; padding: 4px; cursor: pointer; font: inherit; }
    .es-float .es-btn:hover { background: rgba(53,208,127,.1); }

    .es-float .es-primary { border: 0; border-radius: 9px; padding: 8px; font: inherit; font-weight: 700; letter-spacing: .04em;
      cursor: pointer; color: #07210f; background: linear-gradient(180deg, #4be08f, #2fbf74); flex: 0 0 auto; }
    .es-float .es-primary.es-running { color: #fff; background: linear-gradient(180deg, #ff7a86, #e5495a); }

    /* Log window */
    #es-logwin .es-tools { display: flex; gap: 4px; }
    #es-logwin .es-logbody { flex: 1 1 auto; min-height: 0; display: flex; padding: 8px; }
    #es-log { flex: 1; overflow-y: auto; background: #0e0f17; border: 1px solid var(--line); border-radius: 8px; padding: 6px;
      font-family: ui-monospace, Consolas, monospace; font-size: .85em; white-space: pre-wrap; word-break: break-word;
      scrollbar-width: thin; scrollbar-color: #3a3e5c transparent; }
    #es-log .es-e { padding: 1px 0; color: #c9d1ff; }
    #es-log .es-e.success { color: var(--green); }
    #es-log .es-e.warning { color: var(--amber); }
    #es-log .es-e.error { color: var(--red); }
    #es-log .es-e.attack { color: #d9a3ff; }
    #es-log .es-e.skill { color: var(--gold); }
    #es-log .es-e.debug { color: #6b7194; }

    /* Resize handles (every floating window) */
    .es-float .es-rs { position: absolute; z-index: 5; }
    .es-float .es-rs.n  { top: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
    .es-float .es-rs.s  { bottom: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
    .es-float .es-rs.e  { right: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
    .es-float .es-rs.w  { left: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
    .es-float .es-rs.ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    .es-float .es-rs.sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    .es-float .es-rs.nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; }
    .es-float .es-rs.se { bottom: 0; right: 0; width: 12px; height: 12px; cursor: nwse-resize; }

    /* Floating bubble */
    #es-toggle { position: fixed; top: 60px; right: 14px; z-index: 100000; width: 44px; height: 44px; border-radius: 50%;
      background: linear-gradient(145deg, #2a2d45, #14151f); color: #ffd369; border: 1px solid #ffd369;
      font-size: 20px; padding: 0; cursor: grab; user-select: none; touch-action: none; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
    #es-toggle:hover { filter: brightness(1.2); }
    #es-toggle.es-running { color: #35d07f; border-color: #35d07f; box-shadow: 0 0 0 3px rgba(53,208,127,.25), 0 4px 14px rgba(0,0,0,.5); }
  `;

  const MAIN_HTML = `
    <div class="es-head">
      <span class="es-logo">⚔</span><span class="es-name">EVENT SPAM</span>
      <button class="es-ib" id="es-fs-minus" title="Smaller text">A−</button>
      <button class="es-ib" id="es-fs-plus" title="Larger text">A+</button>
      <button class="es-ib" id="es-log-btn" title="Open log window">📜</button>
      <button class="es-ib" id="es-min" data-act="min" title="Minimize">–</button>
      <button class="es-ib es-close" id="es-close" title="Close">×</button>
    </div>
    <div class="es-body">
      <div class="es-chips">
        <div class="es-chip"><span>Stamina</span><b id="es-stamina">0</b></div>
        <div class="es-chip"><span>Joined</span><b id="es-joined">0</b></div>
        <div class="es-chip"><span>Corpses</span><b id="es-corpses">0</b></div>
      </div>

      <div class="es-card">
        <label class="es-field">Wave
          <select id="es-wave">
            <option value="gate=3&amp;wave=3">Grakthar Wave 1</option>
            <option value="gate=3&amp;wave=5">Grakthar Wave 2</option>
            <option value="gate=3&amp;wave=8">Grakthar Wave 3</option>
            <option value="gate=3&amp;wave=8&amp;boss=1">Grakthar Wave 3 Boss</option>
            <option value="event=3&amp;wave=1">Event Wave 1</option>
          </select>
        </label>
        <label class="es-field">Quest mode
          <select id="es-questMode">
            <option value="off">Off</option>
            <option value="kills">Target: Kill count</option>
            <option value="damage">Target: Dmg</option>
            <option value="adventure">Adventure Quest</option>
          </select>
        </label>
        <div class="es-progress" id="es-progress-row"><span>Progress</span><b id="es-progress">off</b></div>
      </div>

      <details class="es-sec" id="es-sec-kills" data-sec="kills" open>
        <summary>Kill count</summary>
        <div class="es-sec-body">
          <label class="es-field">Kills needed (each kill needs the Target damage minimum)
            <input type="number" id="es-amount-kills" min="1">
          </label>
        </div>
      </details>

      <details class="es-sec" id="es-sec-damage" data-sec="damage" open>
        <summary>Total damage</summary>
        <div class="es-sec-body">
          <label class="es-field">Total damage to deal (all monsters)
            <input type="number" id="es-amount-damage" min="1">
          </label>
        </div>
      </details>

      <details class="es-sec" id="es-sec-adv" data-sec="adv" open>
        <summary>Adventure mobs (this wave)</summary>
        <div class="es-sec-body">
          <div id="es-quest-rows"></div>
          <button type="button" class="es-btn" id="es-quest-add">+ Add mob</button>
        </div>
      </details>

      <details class="es-sec" id="es-sec-monsters" data-sec="monsters" open>
        <summary>Monsters (this wave)</summary>
        <div class="es-sec-body">
          <div class="es-dd" id="es-dd">
            <button type="button" class="es-dd-btn" id="es-dd-btn">Select Monsters</button>
            <div class="es-dd-list" id="es-monsters"></div>
          </div>
        </div>
      </details>

      <details class="es-sec" id="es-sec-settings" data-sec="settings" open>
        <summary>Settings</summary>
        <div class="es-sec-body">
          <div class="es-grid">
            <label class="es-field">User ID<input type="text" id="es-userId" placeholder="e.g. 63681"></label>
            <label class="es-field">Min HP %<input type="number" id="es-minHp" min="0" max="100"></label>
            <label class="es-field">Max HP %<input type="number" id="es-maxHp" min="0" max="100"></label>
            <label class="es-field">Slash damage<input type="number" id="es-slashDamage" min="0"></label>
            <label class="es-field">Target damage<input type="number" id="es-targetDamage" min="0"></label>
            <label class="es-field">Attack delay (ms)<input type="number" id="es-attackDelay" min="1000"></label>
            <label class="es-field">Scan delay (ms)<input type="number" id="es-scanDelay" min="3000"></label>
          </div>
        </div>
      </details>

      <button class="es-primary" id="es-start">Start Attack Bot</button>
    </div>
  `;

  const LOG_HTML = `
    <div class="es-head">
      <span class="es-logo">📜</span><span class="es-name">EVENT LOG</span>
      <button class="es-ib" id="es-copy" title="Copy the whole log">📋 Copy</button>
      <button class="es-ib" id="es-clear" title="Clear the log">Clear</button>
      <button class="es-ib" data-act="min" id="es-log-min" title="Minimize">–</button>
      <button class="es-ib es-close" id="es-log-close" title="Close">×</button>
    </div>
    <div class="es-logbody"><div id="es-log"></div></div>
  `;

  const SECTION_IDS = { kills: 'es-sec-kills', damage: 'es-sec-damage', adv: 'es-sec-adv', monsters: 'es-sec-monsters', settings: 'es-sec-settings' };

  // ---------- Build the UI ----------

  function buildUI() {
    const style = el('style');
    style.textContent = PANEL_CSS;
    document.head.appendChild(style);

    ui.win = buildFloating('es-win', MAIN_HTML, 'main');
    ui.logWin = buildFloating('es-logwin', LOG_HTML, 'log');
    ui.log = $('es-log');

    Object.assign(ui, {
      stamina: $('es-stamina'), joined: $('es-joined'), corpses: $('es-corpses'),
      progress: $('es-progress'), start: $('es-start'),
      wave: $('es-wave'), mode: $('es-questMode'),
      amountKills: $('es-amount-kills'), amountDmg: $('es-amount-damage'),
      userId: $('es-userId'), minHp: $('es-minHp'), maxHp: $('es-maxHp'),
      slash: $('es-slashDamage'), tdmg: $('es-targetDamage'),
      adelay: $('es-attackDelay'), sdelay: $('es-scanDelay'),
      ddBtn: $('es-dd-btn'), ddList: $('es-monsters'), qrows: $('es-quest-rows')
    });

    // Main window buttons
    $('es-close').addEventListener('click', () => { closeWin(ui.win); saveGeom(ui.win, 'main'); });
    $('es-fs-plus').addEventListener('click', () => setFontSize(settings.fontSize + 1));
    $('es-fs-minus').addEventListener('click', () => setFontSize(settings.fontSize - 1));
    $('es-log-btn').addEventListener('click', toggleLogWin);

    // Log window buttons
    $('es-copy').addEventListener('click', copyLog);
    $('es-clear').addEventListener('click', clearLog);
    $('es-log-close').addEventListener('click', () => { closeWin(ui.logWin); settings.logOpen = false; saveSettings(); });
    ui.logWin.querySelector('.es-head').addEventListener('click', e => {
      const b = e.target.closest('[data-act="min"]');
      if (b) setMin(ui.logWin, 'log', !ui.logWin.classList.contains('es-min'));
    });
    $('es-min').addEventListener('click', () => setMin(ui.win, 'main', !ui.win.classList.contains('es-min')));

    // Sections remember open/closed state
    Object.entries(SECTION_IDS).forEach(([key, id]) => {
      const d = $(id);
      d.addEventListener('toggle', () => {
        settings.sections[key] = d.open;
        saveSettings();
      });
    });

    // Settings
    ui.wave.addEventListener('change', () => {
      settings.waveSetting = ui.wave.value;
      renderMonsters();
      renderQuestRows();
      readPanelIntoSettings();
    });
    ui.mode.addEventListener('change', readPanelIntoSettings);
    [ui.amountKills, ui.amountDmg, ui.userId, ui.minHp, ui.maxHp, ui.slash, ui.tdmg, ui.adelay, ui.sdelay]
      .forEach(input => input.addEventListener('change', readPanelIntoSettings));

    ui.ddBtn.addEventListener('click', () => ui.ddList.classList.toggle('es-show'));
    document.addEventListener('click', e => {
      if (!e.target.closest('#es-dd')) ui.ddList.classList.remove('es-show');
    });

    $('es-quest-add').addEventListener('click', () => {
      const rows = questRows();
      const used = rows.map(r => r.name);
      const next = waveMonsters().find(n => !used.includes(n)) || '';
      rows.push({ name: next, kills: 10, minDmg: 5000000 });
      saveSettings();
      renderQuestRows();
      updateProgress();
      log(`Adventure mob row added (${rows.length} total)`, 'debug');
    });

    ui.start.addEventListener('click', () => (bot.running ? requestStop() : start()));

    buildBubble();

    // Keep windows and bubble on screen when the browser size changes.
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        [[ui.win, 'main'], [ui.logWin, 'log']].forEach(([win, key]) => {
          if (!win.classList.contains('es-open')) return;
          const r = win.getBoundingClientRect();
          applyGeom(win, clampGeom({ left: r.left, top: r.top, width: r.width, height: r.height }, key));
        });
        const t = ui.toggle.getBoundingClientRect();
        ui.toggle.style.left = clamp(t.left, 0, Math.max(0, window.innerWidth - 44)) + 'px';
        ui.toggle.style.top = clamp(t.top, 0, Math.max(0, window.innerHeight - 44)) + 'px';
        ui.toggle.style.right = 'auto';
      }, 150);
    });
  }

  function buildBubble() {
    const toggle = el('button', null, '⚔');
    toggle.id = 'es-toggle';
    toggle.title = 'event-spam (drag to move, click to open)';
    if (settings.togglePos) {
      toggle.style.left = clamp(settings.togglePos.left, 0, Math.max(0, window.innerWidth - 44)) + 'px';
      toggle.style.top = clamp(settings.togglePos.top, 0, Math.max(0, window.innerHeight - 44)) + 'px';
      toggle.style.right = 'auto';
    }
    document.body.appendChild(toggle);
    ui.toggle = toggle;

    toggle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      const r = toggle.getBoundingClientRect();
      const offX = e.clientX - r.left;
      const offY = e.clientY - r.top;
      const sx = e.clientX;
      const sy = e.clientY;
      let moved = false;
      trackPointer(toggle, e, ev => {
        if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
        moved = true;
        toggle.style.left = clamp(ev.clientX - offX, 0, Math.max(0, window.innerWidth - 44)) + 'px';
        toggle.style.top = clamp(ev.clientY - offY, 0, Math.max(0, window.innerHeight - 44)) + 'px';
        toggle.style.right = 'auto';
      }, () => {
        if (moved) {
          settings.togglePos = { left: parseInt(toggle.style.left, 10), top: parseInt(toggle.style.top, 10) };
          saveSettings();
        } else {
          togglePanel();
        }
      });
    });
  }

  function togglePanel() {
    if (ui.win.classList.contains('es-open')) {
      closeWin(ui.win);
      saveGeom(ui.win, 'main');
      return;
    }
    placeNearBubble();
    openWin(ui.win, 'main');
  }

  // Opens the main window next to the bubble, on screen.
  function placeNearBubble() {
    const t = ui.toggle.getBoundingClientRect();
    const g = settings.wins.main || defaultGeom('main');
    const w = clamp(g.width, MINS.main[0], window.innerWidth);
    const h = clamp(g.height, MINS.main[1], window.innerHeight);
    let left = t.right + 8;
    if (left + w > window.innerWidth) left = t.left - w - 8;
    left = clamp(left, 8, Math.max(8, window.innerWidth - w - 8));
    const top = clamp(t.top, 8, Math.max(8, window.innerHeight - h - 8));
    settings.wins.main = { left, top, width: w, height: h, min: !!(settings.wins.main && settings.wins.main.min) };
  }

  // Moves the Auto Summon timers into a compact vertical list.
  // Horizontal timer strip placed directly under the wave links. Each tile shows
  // the monster picture, name, countdown and a tick/cross. The name is also a tooltip.
  function tidySummonBox() {
    const card = document.querySelector('.auto-summon-card');
    if (!card || !card.parentElement) return;
    const list = card.parentElement;
    list.classList.add('es-summon-list');

    list.querySelectorAll('.auto-summon-card').forEach(c => {
      const nameEl = c.querySelector('.auto-summon-name');
      if (nameEl) c.title = nameEl.textContent.trim();
    });

    const box = list.closest('.batch-loot-card') || list.parentElement;
    if (!box) return;
    box.classList.add('es-summon-box');

    // Order under the wave links: wave title, then the summon strip.
    const nav = document.querySelector('.waves-nav');
    const title = document.querySelector('.wave-title');
    if (nav && title && nav.parentElement === title.parentElement) nav.after(title);
    if (title && title.parentElement === box.parentElement) title.after(box);
    else if (nav && nav.parentElement === box.parentElement) nav.after(box);
  }

  // Moves the HP / Mana text into the unclaimed-kills row; the bars stay hidden.
  function moveResourcesIntoRow() {
    const res = document.querySelector('.player-resources');
    const row = document.querySelector('.bl-row-top');
    if (!res || !row || res.parentElement === row) return;
    res.classList.add('es-res-inline');
    row.appendChild(res);
  }

  function fillPanel() {
    ui.wave.value = settings.waveSetting;
    ui.mode.value = settings.questMode;
    ui.amountKills.value = settings.amounts.kills;
    ui.amountDmg.value = settings.amounts.damage;
    ui.userId.value = settings.userId || '';
    ui.minHp.value = settings.minHp;
    ui.maxHp.value = settings.maxHp;
    ui.slash.value = settings.slashDamage;
    ui.tdmg.value = settings.targetDamage;
    ui.adelay.value = settings.attackDelay;
    ui.sdelay.value = settings.scanDelay;

    setFontSize(settings.fontSize || 12, false);
    Object.entries(SECTION_IDS).forEach(([key, id]) => {
      $(id).open = settings.sections[key] !== false;
    });

    renderMonsters();
    renderQuestRows();
    updateModeView();
    renderLog();
  }

  function renderMonsters() {
    ui.ddList.innerHTML = '';
    const chosen = selectedMonsters();
    waveMonsters().forEach(name => {
      const label = el('label', 'es-mon');
      const cb = el('input');
      cb.type = 'checkbox';
      cb.value = name;
      cb.checked = chosen.includes(name);
      cb.addEventListener('change', readPanelIntoSettings);
      label.append(cb, name);
      ui.ddList.appendChild(label);
    });
    updateMonsterLabel();
  }

  function updateMonsterLabel() {
    const names = selectedMonsters();
    ui.ddBtn.textContent = names.length ? names.join(', ') : 'Select Monsters';
  }

  // Adventure rows only offer mobs from the wave currently selected.
  function renderQuestRows() {
    ui.qrows.innerHTML = '';
    const options = waveMonsters();
    const rows = questRows();

    rows.forEach((row, i) => {
      const wrap = el('div', 'es-qrow');

      const sel = el('select');
      const blank = el('option', null, '-- choose mob --');
      blank.value = '';
      sel.appendChild(blank);
      options.forEach(name => {
        const opt = el('option', null, name);
        opt.value = name;
        if (name === row.name) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        row.name = sel.value;
        saveSettings();
        updateProgress();
      });

      const line = el('div', 'es-qline');

      const kills = el('input');
      kills.type = 'number';
      kills.min = '1';
      kills.placeholder = 'kills';
      kills.value = row.kills;
      kills.addEventListener('change', () => {
        row.kills = Math.max(1, parseInt(kills.value, 10) || 1);
        saveSettings();
        updateProgress();
      });

      const dmg = el('input', 'es-qdmg');
      dmg.type = 'number';
      dmg.min = '0';
      dmg.placeholder = 'min dmg';
      dmg.value = row.minDmg;
      dmg.addEventListener('change', () => {
        row.minDmg = Math.max(0, parseInt(dmg.value, 10) || 0);
        saveSettings();
      });

      const prog = el('span', 'es-qprog');
      prog.dataset.idx = i;

      const del = el('button', 'es-qdel', '×');
      del.type = 'button';
      del.addEventListener('click', () => {
        const removed = rows.splice(i, 1)[0];
        saveSettings();
        renderQuestRows();
        updateProgress();
        log(`Adventure mob row removed: ${removed && removed.name ? removed.name : '(empty)'}`, 'debug');
      });

      line.append(kills, dmg, prog, del);
      wrap.append(sel, line);
      ui.qrows.appendChild(wrap);
    });
    updateQuestProgress();
  }

  function updateQuestProgress() {
    const rows = questRows();
    ui.qrows.querySelectorAll('.es-qprog').forEach(node => {
      const row = rows[Number(node.dataset.idx)];
      if (!row) return;
      node.textContent = `${bot.questDone[row.name] || 0}/${row.kills} done`;
    });
  }

  function readPanelIntoSettings() {
    const num = (input, fallback) => {
      const n = parseInt(input.value, 10);
      return Number.isNaN(n) ? fallback : n;
    };
    settings.waveSetting = ui.wave.value;
    settings.questMode = ui.mode.value;
    settings.amounts.kills = num(ui.amountKills, settings.amounts.kills);
    settings.amounts.damage = num(ui.amountDmg, settings.amounts.damage);
    settings.userId = ui.userId.value.trim();
    if (settings.userId) bot.userId = settings.userId;
    settings.targets[settings.waveSetting] =
      [...ui.ddList.querySelectorAll('input:checked')].map(cb => cb.value);
    settings.minHp = num(ui.minHp, DEFAULTS.minHp);
    settings.maxHp = num(ui.maxHp, DEFAULTS.maxHp);
    settings.slashDamage = num(ui.slash, DEFAULTS.slashDamage);
    settings.targetDamage = num(ui.tdmg, DEFAULTS.targetDamage);
    settings.attackDelay = num(ui.adelay, DEFAULTS.attackDelay);
    settings.scanDelay = num(ui.sdelay, DEFAULTS.scanDelay);
    saveSettings();
    updateMonsterLabel();
    updateModeView();
  }

  function updateModeView() {
    const mode = settings.questMode;
    ui.win.classList.toggle('es-target', mode === 'kills' || mode === 'damage');
    ui.win.classList.toggle('es-m-kills', mode === 'kills');
    ui.win.classList.toggle('es-m-damage', mode === 'damage');
    ui.win.classList.toggle('es-m-adv', mode === 'adventure');
    updateProgress();
  }

  function updateProgress() {
    const mode = settings.questMode;
    if (mode === 'kills') {
      ui.progress.textContent = `${bot.kills}/${settings.amounts.kills} kills`;
    } else if (mode === 'damage') {
      ui.progress.textContent = `${bot.totalDamage}/${settings.amounts.damage} dmg`;
    } else if (mode === 'adventure') {
      const q = validQuest();
      const done = q.filter(x => (bot.questDone[x.name] || 0) >= x.kills).length;
      ui.progress.textContent = `${done}/${q.length} mobs complete`;
      updateQuestProgress();
    } else {
      ui.progress.textContent = 'off';
    }
  }

  function updateStats() {
    ui.stamina.textContent = bot.stamina;
    ui.joined.textContent = bot.battlesJoined;
    ui.corpses.textContent = bot.corpses;
    updateProgress();
  }

  function setButton(running) {
    ui.start.textContent = running ? 'Stop Attack Bot' : 'Start Attack Bot';
    ui.start.classList.toggle('es-running', running);
    ui.toggle.classList.toggle('es-running', running);
    ui.wave.disabled = running;
  }

  // ---------- Targets and quest rules ----------

  // Monsters the bot may join right now.
  function activeNames() {
    if (settings.questMode === 'adventure') {
      return validQuest()
        .filter(q => (bot.questDone[q.name] || 0) < q.kills)
        .map(q => q.name);
    }
    return selectedMonsters();
  }

  // Damage a monster must receive before its fight counts as complete.
  function requiredDamage(name) {
    if (settings.questMode === 'adventure') {
      const row = validQuest().find(q => q.name === name);
      if (row) return row.minDmg;
    }
    return settings.targetDamage;
  }

  function targetReached() {
    const mode = settings.questMode;
    if (mode === 'kills') return bot.kills >= settings.amounts.kills;
    if (mode === 'damage') return bot.totalDamage >= settings.amounts.damage;
    if (mode === 'adventure') {
      const q = validQuest();
      return q.length > 0 && q.every(x => (bot.questDone[x.name] || 0) >= x.kills);
    }
    return false;
  }

  function recordFight(target) {
    const valid = bot.currentDamage >= target.required;
    const mode = settings.questMode;

    if (mode === 'kills' || mode === 'adventure') {
      if (valid) {
        if (mode === 'kills') bot.kills++;
        else bot.questDone[target.name] = (bot.questDone[target.name] || 0) + 1;
        log(`KILL COUNTED: ${target.name} with ${bot.currentDamage} dmg (needed ${target.required})`, 'success');
      } else {
        log(`${target.name} ended with ${bot.currentDamage} dmg, below the ${target.required} minimum, not counted`, 'warning');
      }
    } else {
      log(`Battle finished: ${target.name}, ${bot.currentDamage} dmg dealt`, 'success');
    }
    updateStats();
  }

  // ---------- Page reading ----------

  const referrerFor = id => `${location.origin}/battle.php?id=${id}`;

  async function getStamina() {
    const r = await request('stamina', '/achievements.php');
    const doc = new DOMParser().parseFromString(r.text, 'text/html');
    const node = doc.querySelector('.game-topbar #stamina_span');
    if (!node) {
      log('Could not find stamina on the achievements page (layout may have changed)', 'error');
      return;
    }
    bot.stamina = parseInt(node.textContent.replace(/,/g, ''), 10);
    updateStats();
    log(`Stamina: ${bot.stamina}`, 'info');
  }

  async function refreshWave() {
    try {
      const r = await request('wave refresh', `/active_wave.php?${settings.waveSetting.replace('&boss=1', '')}`);
      const doc = new DOMParser().parseFromString(r.text, 'text/html');
      const fresh = doc.querySelector('.monster-container');
      const current = document.querySelector('.monster-container');
      if (fresh && current) {
        current.innerHTML = fresh.innerHTML;
        log(`Monster list refreshed (${current.querySelectorAll('.monster-card').length} cards)`, 'info');
      } else {
        log('Refresh returned no monster list (layout may have changed)', 'error');
      }
    } catch (e) {
      logError('Error refreshing the wave', e);
    }
  }

  function cardName(card) {
    const nameEl = card.querySelector('img.monster-img ~ h3');
    return nameEl ? nameEl.textContent.trim() : '';
  }

  // HP percent of a monster card, or null when it can't be read.
  function hpPercent(card) {
    const hpFill = card.querySelector('.hp-bar .hp-fill');
    if (hpFill && hpFill.style.width) {
      return parseFloat(hpFill.style.width);
    }
    const statValue = card.querySelector('.stat-main .stat-value');
    if (statValue) {
      const match = statValue.textContent.match(/([\d,]+)\s*\/\s*([\d,]+)/);
      if (match) {
        const current = parseInt(match[1].replace(/,/g, ''), 10);
        const max = parseInt(match[2].replace(/,/g, ''), 10);
        return (current / max) * 100;
      }
    }
    return null;
  }

  function scanWave() {
    const eligible = document.querySelectorAll('.monster-container .monster-card[data-eligible="0"]');
    bot.corpses = document.querySelectorAll('.monster-container .monster-card[data-eligible="1"]').length;

    const names = activeNames();
    const joined = [];
    bot.available = [];

    eligible.forEach(card => {
      const name = cardName(card);
      if (!name || !names.includes(name)) return;

      const btn = card.querySelector('a button.join-btn');
      const label = btn ? btn.innerText.trim() : '';
      if (label === 'Continue the Battle') joined.push(card);
      else if (label === '⚔️ Join the Battle') bot.available.push(card);
    });

    bot.battlesJoined = joined.length;
    updateStats();

    const availList = bot.available.map(c => cardName(c)).join(', ') || 'none';
    const summary = `Scan: joined ${joined.length}/5, available ${bot.available.length} (${availList}), corpses ${bot.corpses}`;
    if (summary !== bot.lastScan) {
      bot.lastScan = summary;
      log(summary, 'info');
    } else {
      log('Scan: nothing changed', 'debug');
    }
    return joined.length < 5;
  }

  async function joinBattle() {
    const candidates = bot.available;
    const suitable = candidates.find(card => {
      const p = hpPercent(card);
      return p !== null && p >= settings.minHp && p <= settings.maxHp;
    });

    if (!suitable) {
      if (candidates.length) {
        const list = candidates.map(c => {
          const p = hpPercent(c);
          return `${cardName(c)} ${p === null ? '(HP unknown)' : Math.round(p) + '%'}`;
        }).join(', ');
        log(`None of the available mobs are in the HP range ${settings.minHp}-${settings.maxHp}%: ${list}`, 'warning');
      }
      return null;
    }

    const monsterId = suitable.getAttribute('data-monster-id');
    const name = cardName(suitable);
    const p = hpPercent(suitable);

    try {
      const r = await request(`join ${name}`, 'user_join_battle.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${monsterId}&user_id=${bot.userId}`,
        referrer: referrerFor(monsterId)
      });

      if (r.ok) {
        bot.currentDamage = 0;
        bot.joins++;
        bot.battlesJoined++;
        updateStats();
        log(`Joined ${name} (id ${monsterId}, HP ${p === null ? '?' : Math.round(p) + '%'})`, 'success');
        return { id: monsterId, name, required: requiredDamage(name) };
      }
      logError(`Join failed for ${name}`, new Error(`HTTP ${r.status}: ${snippet(r.text)}`));
    } catch (e) {
      logError(`Join request failed for ${name}`, e);
    }
    return null;
  }

  // Which skill to use, with the reason, so the log shows every decision.
  function chooseSkill(remaining) {
    const slash = settings.slashDamage;
    const st = bot.stamina;
    const tiers = [[200, -4], [100, -3], [50, -2], [10, -1]];
    for (const [cost, id] of tiers) {
      if (remaining > slash * cost && st >= cost) {
        return { id, cost, why: `remaining ${remaining} > slash ${slash} x${cost}, stamina ${st} >= ${cost}` };
      }
    }
    if (remaining <= 0) return { id: 0, cost: 1, why: 'damage target already met' };
    return { id: 0, cost: 1, why: `no skill tier fits: remaining ${remaining}, stamina ${st}, slash ${slash}` };
  }

  async function attack(target) {
    bot.attacks++;
    const before = bot.currentDamage;
    const remaining = target.required - before;
    const skill = chooseSkill(remaining);
    const skillText = skill.id ? `SKILL ${skill.id} (stamina cost ${skill.cost})` : 'NO SKILL (normal hit, cost 1)';
    log(`Attack #${bot.attacks} on ${target.name}: ${skillText}. Reason: ${skill.why}`, 'skill');

    try {
      const r = await request(`attack ${target.name}`, 'damage.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${target.id}&user_id=${bot.userId}&skill_id=${skill.id}&stamina_cost=${skill.cost}`,
        referrer: referrerFor(target.id)
      });

      let result;
      try {
        result = JSON.parse(r.text);
      } catch (e) {
        bot.failStreak++;
        logError(`damage.php did not return JSON (HTTP ${r.status})`, e);
        log(`  response was: ${snippet(r.text)}`, 'error');
        return false;
      }

      if (result.status === 'success') {
        bot.failStreak = 0;
        bot.stamina = parseInt(result.stamina, 10);
        const me = (result.leaderboard || []).find(p => p.ID == bot.userId);
        if (me) {
          const gained = Math.max(0, me.DAMAGE_DEALT - bot.currentDamage);
          bot.totalDamage += gained;
          bot.currentDamage = me.DAMAGE_DEALT;
          log(`  hit OK: +${gained} dmg, total ${bot.currentDamage}/${target.required}, stamina ${bot.stamina}`, 'attack');
          return bot.currentDamage >= target.required;
        }
        log('  hit OK but your User ID is not on the leaderboard. Check the User ID field.', 'warning');
        return false;
      }

      const msg = result.message || '';
      if (msg === 'Monster is already dead.') {
        log(`  ${target.name} is already dead`, 'warning');
        return true;
      }
      if (msg.toLowerCase().includes('you were removed')) {
        log(`  removed from ${target.name}'s battle`, 'warning');
        return true;
      }
      bot.failStreak++;
      logError(`Attack failed on ${target.name} (${bot.failStreak} in a row)`, new Error(msg || snippet(r.text)));
    } catch (e) {
      bot.failStreak++;
      logError(`Attack request failed on ${target.name} (${bot.failStreak} in a row)`, e);
    }
    return false;
  }

  async function fight(target) {
    bot.fighting = true;
    try {
      let done = false;
      while (!done) {
        done = await attack(target);
        updateStats();
        if (done) break;

        if (bot.failStreak >= 5) return stop('Too many failed attacks in a row');
        if (bot.stamina <= 0) return stop('Stamina depleted during attack');

        log(`  next hit in ${settings.attackDelay} ms`, 'debug');
        await sleep(settings.attackDelay);
      }
      recordFight(target);
    } finally {
      bot.fighting = false;
    }
  }

  // ---------- Main loop ----------

  async function tickInner() {
    if (!bot.running) return;
    log(`Cycle: stamina ${bot.stamina}, mode ${settings.questMode}, joined ${bot.battlesJoined}`, 'debug');
    if (targetReached()) return stop('Target reached, stopping');
    if (bot.stamina <= 0) return stop('Stamina depleted');

    const canJoin = scanWave();

    if (canJoin) {
      const target = await joinBattle();
      if (target) {
        bot.retries = 0;
        await fight(target);
        if (bot.stopRequested) return stop('Stopped after finishing the current monster');
        if (!bot.running) return;
        if (targetReached()) return stop('Target reached, stopping');
        await refreshWave();
        bot.timer = setTimeout(tick, 0);
        return;
      }
      bot.retries++;
      log(`No monster to join. Retry #${bot.retries} in ${settings.scanDelay / 1000}s`, 'warning');
    } else {
      log(`Already in 5 battles. Checking again in ${settings.scanDelay / 1000}s`, 'warning');
    }

    bot.timer = setTimeout(async () => {
      await refreshWave();
      tick();
    }, settings.scanDelay);
  }

  // Errors never kill the loop silently: they are logged and the bot stops with a message.
  async function tick() {
    try {
      await tickInner();
    } catch (e) {
      logError('Internal error in the main loop, bot stopped', e);
      stop('Bot stopped by an internal error. Copy the log (📋) and send it.');
    }
  }

  async function start() {
    try {
      readPanelIntoSettings();

      if (settings.questMode === 'adventure') {
        if (validQuest().length === 0) {
          log('Add at least one mob with a kill count to the Adventure Quest', 'warning');
          return;
        }
      } else if (selectedMonsters().length === 0) {
        log('Select at least one monster', 'warning');
        return;
      }
      if (!bot.userId) {
        log('No User ID. Type it in the Settings > User ID box.', 'error');
        return;
      }

      bot.running = true;
      bot.failStreak = 0;
      bot.stopRequested = false;
      bot.kills = 0;
      bot.totalDamage = 0;
      bot.questDone = {};
      bot.lastScan = '';
      bot.retries = 0;
      bot.attacks = 0;
      bot.joins = 0;
      bot.errors = 0;
      setButton(true);
      closeWin(ui.win);
      log(`START: wave ${settings.waveSetting}, mode ${settings.questMode}, HP ${settings.minHp}-${settings.maxHp}%, target dmg ${settings.targetDamage}, user ${bot.userId}`, 'success');

      await getStamina();
      if (!bot.running) return;
      if (bot.stamina <= 0) return stop('No stamina available');

      updateProgress();
      tick();
    } catch (e) {
      logError('Could not start the bot', e);
      stop('Bot did not start (see the error above)');
    }
  }

  function requestStop() {
    if (bot.fighting) {
      bot.stopRequested = true;
      ui.start.textContent = 'Stopping after this monster...';
      log('Stop requested: will stop when the current monster is finished', 'warning');
    } else {
      stop('Bot stopped');
    }
  }

  function stop(reason) {
    bot.running = false;
    bot.stopRequested = false;
    clearTimeout(bot.timer);
    setButton(false);
    log(reason || 'Bot stopped', 'warning');
    log(`Session: joins ${bot.joins}, attacks ${bot.attacks}, kills ${bot.kills}, total dmg ${bot.totalDamage}, errors ${bot.errors}`, 'info');
  }

  // ---------- Init ----------

  function init() {
    tidySummonBox();
    moveResourcesIntoRow();
    const snow = document.querySelector('.snow');
    if (snow) snow.remove();

    bot.userId = settings.userId || getCookie('demon') || getUserIdFromPage();
    buildUI();
    fillPanel();

    const source = settings.userId ? 'typed in' : (getCookie('demon') ? 'cookie' : (getUserIdFromPage() ? 'page link' : 'not found'));
    if (bot.userId) log(`User ID ${bot.userId} (${source}). Wave: ${settings.waveSetting}`, 'success');
    else log('User ID not found. Type it in Settings > User ID.', 'error');

    if (settings.logOpen) openWin(ui.logWin, 'log');
    log(`event-spam 2.6 ready on ${location.host}`, 'info');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
