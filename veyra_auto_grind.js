// ==UserScript==
// @name         event-spam (demonicscans)
// @namespace    local.event-spam
// @version      2.4
// @description  Auto join/attack bot for demonicscans.org and veyragame.com active_wave.php
// @match        https://demonicscans.org/active_wave.php*
// @match        https://veyragame.com/active_wave.php*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-start
// ==/UserScript==

(function () {
  'use strict';

  // ---------- Page cleanup (injected immediately, before the page paints) ----------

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
    questMode: 'off',
    targetAmount: 10,
    targets: {},   // selected monsters, per wave
    quests: {},    // adventure quest rows, per wave
    win: null,     // window position and size
    winMin: false,
    togglePos: null
  };

  const settings = Object.assign({}, DEFAULTS, GM_getValue('botSettings', {}));
  if (!settings.targets || typeof settings.targets !== 'object' || Array.isArray(settings.targets)) settings.targets = {};
  if (!settings.quests || typeof settings.quests !== 'object' || Array.isArray(settings.quests)) settings.quests = {};

  // Move lists saved by older versions into the wave they belong to.
  (function migrate() {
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
    lastScan: ''
  };

  const ui = {};
  const $ = id => document.getElementById(id);
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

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

  // Per-wave helpers
  function waveMonsters() { return WAVE_MONSTERS[settings.waveSetting] || []; }
  function selectedMonsters() { return settings.targets[settings.waveSetting] || []; }
  function questRows() {
    if (!settings.quests[settings.waveSetting]) settings.quests[settings.waveSetting] = [];
    return settings.quests[settings.waveSetting];
  }
  function validQuest() { return questRows().filter(q => q.name && q.kills > 0); }

  // ---------- Panel styles and markup ----------

  const PANEL_CSS = `
    #es-win { --bg: #14151f; --card: #1b1d2b; --line: #2a2d45; --text: #e6e9ff; --muted: #9aa0be;
      --gold: #ffd369; --blue: #2f7dff; --green: #35d07f; --red: #ff5d6c; --amber: #ffb454;
      position: fixed; z-index: 99999; display: none; flex-direction: column; overflow: hidden;
      background: var(--bg); color: var(--text); border: 1px solid var(--line); border-radius: 12px;
      box-shadow: 0 10px 30px rgba(0,0,0,.55); box-sizing: border-box;
      font-family: "Segoe UI", system-ui, -apple-system, Roboto, sans-serif; font-size: var(--es-fs, 12px); line-height: 1.35; }
    #es-win * { box-sizing: border-box; }
    #es-win.es-open { display: flex; }
    #es-win.es-min { height: auto !important; }
    #es-win.es-min .es-body, #es-win.es-min .es-rs { display: none; }

    #es-win .es-head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; flex: 0 0 auto; cursor: move; user-select: none;
      background: linear-gradient(180deg, #23263d, #1a1c2c); border-bottom: 1px solid var(--line); }
    #es-win .es-logo { color: var(--gold); }
    #es-win .es-name { flex: 1; font-weight: 700; letter-spacing: .04em; }
    #es-win .es-ib { background: transparent; border: 0; color: var(--muted); cursor: pointer; font: inherit; padding: 2px 7px; border-radius: 6px; }
    #es-win .es-ib:hover { background: #2a2d45; color: var(--text); }
    #es-win .es-ib.es-close:hover { background: var(--red); color: #fff; }

    #es-win .es-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px;
      scrollbar-width: thin; scrollbar-color: #3a3e5c transparent; }
    #es-win .es-chips { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    #es-win .es-chip { background: var(--card); border: 1px solid var(--line); border-radius: 8px; padding: 5px 8px;
      display: flex; flex-direction: column; align-items: center; }
    #es-win .es-chip span { color: var(--muted); font-size: .8em; }
    #es-win .es-chip b { color: var(--gold); font-size: 1.15em; }

    #es-win .es-card { background: var(--card); border: 1px solid var(--line); border-radius: 10px; padding: 8px;
      display: flex; flex-direction: column; gap: 6px; }
    #es-win summary { cursor: pointer; color: var(--gold); font-weight: 600; }
    #es-win .es-field { display: flex; flex-direction: column; gap: 3px; color: var(--muted); font-size: .9em; }
    #es-win input, #es-win select { background: #10111a; color: var(--text); border: 1px solid var(--line); border-radius: 7px;
      padding: 5px 7px; font: inherit; outline: none; min-width: 0; width: 100%; }
    #es-win input:focus, #es-win select:focus { border-color: var(--blue); }
    #es-win select option { background: #10111a; }
    #es-win .es-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(110px, 1fr)); gap: 6px; margin-top: 6px; }
    #es-win .es-progress { display: flex; justify-content: space-between; color: var(--muted); }
    #es-win .es-progress b { color: var(--green); }

    #es-win:not(.es-target) #es-amount-row,
    #es-win:not(.es-target) #es-progress-row,
    #es-win.es-adv #es-dd-field,
    #es-win:not(.es-adv) #es-quest { display: none; }

    #es-win .es-dd-btn { text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; cursor: pointer;
      background: #10111a; color: var(--text); border: 1px solid var(--line); border-radius: 7px; padding: 5px 7px; font: inherit; width: 100%; }
    #es-win .es-dd-list { display: none; background: #10111a; border: 1px solid var(--line); border-radius: 7px; padding: 3px 0; }
    #es-win .es-dd-list.es-show { display: block; }
    #es-win .es-mon { display: flex; align-items: center; gap: 6px; padding: 3px 8px; color: var(--text); cursor: pointer; }
    #es-win .es-mon:hover { background: #1b1d2b; }
    #es-win .es-mon input { width: auto; }

    #es-win .es-qrow { border-top: 1px solid var(--line); padding-top: 6px; display: flex; flex-direction: column; gap: 4px; }
    #es-win .es-qline { display: flex; align-items: center; gap: 6px; }
    #es-win .es-qline input { width: 64px; flex: 0 0 auto; }
    #es-win .es-qline input.es-qdmg { width: 96px; }
    #es-win .es-qprog { flex: 1; text-align: right; color: var(--muted); white-space: nowrap; }
    #es-win .es-qdel { background: transparent; border: 1px solid var(--line); color: var(--red); border-radius: 6px; cursor: pointer; font: inherit; padding: 2px 8px; }
    #es-win .es-btn { background: transparent; border: 1px dashed var(--green); color: var(--green); border-radius: 7px; padding: 5px; cursor: pointer; font: inherit; }
    #es-win .es-btn:hover { background: rgba(53,208,127,.1); }

    #es-win .es-primary { border: 0; border-radius: 9px; padding: 9px; font: inherit; font-weight: 700; letter-spacing: .04em;
      cursor: pointer; color: #07210f; background: linear-gradient(180deg, #4be08f, #2fbf74); flex: 0 0 auto; }
    #es-win .es-primary.es-running { color: #fff; background: linear-gradient(180deg, #ff7a86, #e5495a); }
    #es-win .es-logwrap { flex: 1 1 140px; min-height: 100px; display: flex; }
    #es-win #es-log { flex: 1; overflow-y: auto; background: #0e0f17; border: 1px solid var(--line); border-radius: 8px; padding: 6px;
      font-family: ui-monospace, Consolas, monospace; font-size: .85em; scrollbar-width: thin; scrollbar-color: #3a3e5c transparent; }
    #es-win .es-e { padding: 1px 0; color: #9fe3b4; word-break: break-word; }
    #es-win .es-e.warning { color: var(--amber); }
    #es-win .es-e.error { color: var(--red); }
    #es-win .es-e.attack { color: #d9a3ff; }
    #es-win .es-e.info { color: #7cc7ff; }

    #es-win .es-rs { position: absolute; z-index: 5; }
    #es-win .es-rs.n  { top: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
    #es-win .es-rs.s  { bottom: 0; left: 12px; right: 12px; height: 6px; cursor: ns-resize; }
    #es-win .es-rs.e  { right: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
    #es-win .es-rs.w  { left: 0; top: 12px; bottom: 12px; width: 6px; cursor: ew-resize; }
    #es-win .es-rs.ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    #es-win .es-rs.sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; }
    #es-win .es-rs.nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; }
    #es-win .es-rs.se { bottom: 0; right: 0; width: 12px; height: 12px; cursor: nwse-resize; }

    #es-toggle { position: fixed; top: 60px; right: 14px; z-index: 100000; width: 44px; height: 44px; border-radius: 50%;
      background: linear-gradient(145deg, #2a2d45, #14151f); color: #ffd369; border: 1px solid #ffd369;
      font-size: 20px; padding: 0; cursor: grab; user-select: none; touch-action: none; box-shadow: 0 4px 14px rgba(0,0,0,.5); }
    #es-toggle:hover { filter: brightness(1.2); }
    #es-toggle.es-running { color: #35d07f; border-color: #35d07f; box-shadow: 0 0 0 3px rgba(53,208,127,.25), 0 4px 14px rgba(0,0,0,.5); }
  `;

  const PANEL_HTML = `
    <div class="es-head" id="es-head">
      <span class="es-logo">⚔</span><span class="es-name">EVENT SPAM</span>
      <button class="es-ib" id="es-fs-minus" title="Smaller text">A−</button>
      <button class="es-ib" id="es-fs-plus" title="Larger text">A+</button>
      <button class="es-ib" id="es-min" title="Minimize">–</button>
      <button class="es-ib es-close" id="es-close" title="Close">×</button>
    </div>
    <div class="es-body" id="es-body">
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
        <label class="es-field" id="es-amount-row">Amount<input type="number" id="es-amount" min="1"></label>
        <div class="es-progress" id="es-progress-row"><span>Progress</span><b id="es-progress">off</b></div>

        <div class="es-field" id="es-dd-field">Monsters
          <button type="button" class="es-dd-btn" id="es-dd-btn">Select Monsters</button>
          <div class="es-dd-list" id="es-monsters"></div>
        </div>

        <div class="es-field" id="es-quest">Adventure mobs (this wave)
          <div id="es-quest-rows"></div>
          <button type="button" class="es-btn" id="es-quest-add">+ Add mob</button>
        </div>
      </div>

      <details class="es-card" open>
        <summary>Settings</summary>
        <div class="es-grid">
          <label class="es-field">User ID<input type="text" id="es-userId" placeholder="e.g. 63681"></label>
          <label class="es-field">Min HP %<input type="number" id="es-minHp" min="0" max="100"></label>
          <label class="es-field">Max HP %<input type="number" id="es-maxHp" min="0" max="100"></label>
          <label class="es-field">Slash damage<input type="number" id="es-slashDamage" min="0"></label>
          <label class="es-field">Target damage<input type="number" id="es-targetDamage" min="0"></label>
          <label class="es-field">Attack delay (ms)<input type="number" id="es-attackDelay" min="1000"></label>
          <label class="es-field">Scan delay (ms)<input type="number" id="es-scanDelay" min="3000"></label>
        </div>
      </details>

      <button class="es-primary" id="es-start">Start Attack Bot</button>
      <div class="es-logwrap"><div id="es-log"></div></div>
    </div>
  `;

  // ---------- Window behavior ----------

  const MIN_W = 300;
  const MIN_H = 240;

  // Follows a pointer drag, throttled to one update per frame.
  function trackPointer(handle, startEvent, onMove, onEnd) {
    let frame = 0;
    let last = null;
    try {
      if (handle.setPointerCapture) handle.setPointerCapture(startEvent.pointerId);
    } catch (e) { /* pointer already released; dragging still works through the listeners */ }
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

  function defaultGeom() {
    return { left: window.innerWidth - 400, top: 90, width: 340, height: 540 };
  }

  function clampGeom(g) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = clamp(g.width, MIN_W, Math.max(MIN_W, vw));
    const height = clamp(g.height, MIN_H, Math.max(MIN_H, vh));
    return {
      width,
      height,
      left: clamp(g.left, 0, Math.max(0, vw - width)),
      top: clamp(g.top, 0, Math.max(0, vh - height))
    };
  }

  function applyGeom(g) {
    ui.win.style.left = g.left + 'px';
    ui.win.style.top = g.top + 'px';
    ui.win.style.width = g.width + 'px';
    ui.win.style.height = g.height + 'px';
  }

  function saveGeom() {
    const r = ui.win.getBoundingClientRect();
    const prev = settings.win || {};
    settings.win = {
      left: Math.round(r.left),
      top: Math.round(r.top),
      width: Math.round(r.width),
      height: ui.win.classList.contains('es-min') ? (prev.height || 540) : Math.round(r.height)
    };
    saveSettings();
  }

  function bindDrag() {
    ui.head.addEventListener('pointerdown', e => {
      if (e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      const r = ui.win.getBoundingClientRect();
      const offX = e.clientX - r.left;
      const offY = e.clientY - r.top;
      trackPointer(ui.head, e, ev => {
        const w = ui.win.offsetWidth;
        const h = ui.win.offsetHeight;
        ui.win.style.left = clamp(ev.clientX - offX, 0, Math.max(0, window.innerWidth - w)) + 'px';
        ui.win.style.top = clamp(ev.clientY - offY, 0, Math.max(0, window.innerHeight - h)) + 'px';
      }, saveGeom);
    });
    ui.head.addEventListener('dblclick', e => {
      if (!e.target.closest('button')) setMinimized(!ui.win.classList.contains('es-min'));
    });
  }

  function bindResize(handle, dir) {
    handle.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = ui.win.getBoundingClientRect();
      const sx = e.clientX;
      const sy = e.clientY;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      trackPointer(handle, e, ev => {
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        let left = r.left;
        let top = r.top;
        let right = r.right;
        let bottom = r.bottom;
        if (dir.includes('e')) right = clamp(r.right + dx, left + MIN_W, vw);
        if (dir.includes('w')) left = clamp(r.left + dx, 0, right - MIN_W);
        if (dir.includes('s')) bottom = clamp(r.bottom + dy, top + MIN_H, vh);
        if (dir.includes('n')) top = clamp(r.top + dy, 0, bottom - MIN_H);
        applyGeom({ left, top, width: right - left, height: bottom - top });
      }, saveGeom);
    });
  }

  function setMinimized(min) {
    ui.win.classList.toggle('es-min', min);
    ui.minBtn.textContent = min ? '▢' : '–';
    ui.minBtn.title = min ? 'Restore' : 'Minimize';
    settings.winMin = min;
    saveSettings();
  }

  function openWindow() {
    applyGeom(clampGeom(settings.win || defaultGeom()));
    ui.win.classList.add('es-open');
  }

  function togglePanel() {
    if (ui.win.classList.contains('es-open')) ui.win.classList.remove('es-open');
    else openWindow();
  }

  function setFontSize(px) {
    settings.fontSize = clamp(px, 9, 18);
    ui.win.style.setProperty('--es-fs', settings.fontSize + 'px');
    saveSettings();
  }

  // ---------- Build the UI ----------

  function buildPanel() {
    const style = document.createElement('style');
    style.textContent = PANEL_CSS;
    document.head.appendChild(style);

    const win = document.createElement('div');
    win.id = 'es-win';
    win.innerHTML = PANEL_HTML;
    document.body.appendChild(win);

    Object.assign(ui, {
      win,
      head: $('es-head'),
      stamina: $('es-stamina'), joined: $('es-joined'), corpses: $('es-corpses'),
      progress: $('es-progress'), log: $('es-log'), start: $('es-start'),
      wave: $('es-wave'), mode: $('es-questMode'), amount: $('es-amount'),
      userId: $('es-userId'), minHp: $('es-minHp'), maxHp: $('es-maxHp'),
      slash: $('es-slashDamage'), tdmg: $('es-targetDamage'),
      adelay: $('es-attackDelay'), sdelay: $('es-scanDelay'),
      ddBtn: $('es-dd-btn'), ddList: $('es-monsters'), qrows: $('es-quest-rows'),
      minBtn: $('es-min')
    });

    ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].forEach(dir => {
      const h = document.createElement('div');
      h.className = 'es-rs ' + dir;
      win.appendChild(h);
      bindResize(h, dir);
    });
    bindDrag();

    // Floating bubble: drag to move, click to open or close the window.
    const toggle = document.createElement('button');
    toggle.id = 'es-toggle';
    toggle.textContent = '⚔';
    toggle.title = 'event-spam (drag to move)';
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

    // Window controls
    $('es-close').addEventListener('click', () => win.classList.remove('es-open'));
    ui.minBtn.addEventListener('click', () => setMinimized(!win.classList.contains('es-min')));
    $('es-fs-plus').addEventListener('click', () => setFontSize((settings.fontSize || 12) + 1));
    $('es-fs-minus').addEventListener('click', () => setFontSize((settings.fontSize || 12) - 1));

    // Settings
    ui.wave.addEventListener('change', () => {
      settings.waveSetting = ui.wave.value;
      renderMonsters();
      renderQuestRows();
      readPanelIntoSettings();
    });
    ui.mode.addEventListener('change', readPanelIntoSettings);
    [ui.userId, ui.amount, ui.minHp, ui.maxHp, ui.slash, ui.tdmg, ui.adelay, ui.sdelay]
      .forEach(el => el.addEventListener('change', readPanelIntoSettings));

    ui.ddBtn.addEventListener('click', () => ui.ddList.classList.toggle('es-show'));

    $('es-quest-add').addEventListener('click', () => {
      const used = questRows().map(r => r.name);
      const next = waveMonsters().find(n => !used.includes(n)) || '';
      questRows().push({ name: next, kills: 10, minDmg: 5000000 });
      saveSettings();
      renderQuestRows();
      updateProgress();
    });

    ui.start.addEventListener('click', () => (bot.running ? requestStop() : start()));

    // Keep the window and bubble on screen when the browser window changes size.
    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        if (win.classList.contains('es-open')) {
          const r = win.getBoundingClientRect();
          applyGeom(clampGeom({ left: r.left, top: r.top, width: r.width, height: r.height }));
        }
        const tr = toggle.getBoundingClientRect();
        toggle.style.left = clamp(tr.left, 0, Math.max(0, window.innerWidth - 44)) + 'px';
        toggle.style.top = clamp(tr.top, 0, Math.max(0, window.innerHeight - 44)) + 'px';
        toggle.style.right = 'auto';
      }, 150);
    });
  }

  function fillPanel() {
    ui.wave.value = settings.waveSetting;
    ui.mode.value = settings.questMode;
    ui.amount.value = settings.targetAmount;
    ui.userId.value = settings.userId || '';
    ui.minHp.value = settings.minHp;
    ui.maxHp.value = settings.maxHp;
    ui.slash.value = settings.slashDamage;
    ui.tdmg.value = settings.targetDamage;
    ui.adelay.value = settings.attackDelay;
    ui.sdelay.value = settings.scanDelay;
    ui.win.style.setProperty('--es-fs', (settings.fontSize || 12) + 'px');
    if (settings.winMin) setMinimized(true);
    renderMonsters();
    renderQuestRows();
    updateModeView();
  }

  function renderMonsters() {
    ui.ddList.innerHTML = '';
    const chosen = selectedMonsters();
    waveMonsters().forEach(name => {
      const label = document.createElement('label');
      label.className = 'es-mon';
      const cb = document.createElement('input');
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

  // Adventure rows only offer mobs from the wave that is currently selected.
  function renderQuestRows() {
    ui.qrows.innerHTML = '';
    const options = waveMonsters();
    const rows = questRows();

    rows.forEach((row, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'es-qrow';

      const sel = document.createElement('select');
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = '-- choose mob --';
      sel.appendChild(blank);
      options.forEach(name => {
        const opt = document.createElement('option');
        opt.value = name;
        opt.textContent = name;
        if (name === row.name) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', () => {
        row.name = sel.value;
        saveSettings();
        updateProgress();
      });

      const line = document.createElement('div');
      line.className = 'es-qline';

      const kills = document.createElement('input');
      kills.type = 'number';
      kills.min = '1';
      kills.placeholder = 'kills';
      kills.value = row.kills;
      kills.addEventListener('change', () => {
        row.kills = Math.max(1, parseInt(kills.value, 10) || 1);
        saveSettings();
        updateProgress();
      });

      const dmg = document.createElement('input');
      dmg.type = 'number';
      dmg.min = '0';
      dmg.placeholder = 'min dmg';
      dmg.className = 'es-qdmg';
      dmg.value = row.minDmg;
      dmg.addEventListener('change', () => {
        row.minDmg = Math.max(0, parseInt(dmg.value, 10) || 0);
        saveSettings();
      });

      const prog = document.createElement('span');
      prog.className = 'es-qprog';
      prog.dataset.idx = i;

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'es-qdel';
      del.textContent = '×';
      del.addEventListener('click', () => {
        rows.splice(i, 1);
        saveSettings();
        renderQuestRows();
        updateProgress();
      });

      line.append(kills, dmg, prog, del);
      wrap.append(sel, line);
      ui.qrows.appendChild(wrap);
    });
    updateQuestProgress();
  }

  function updateQuestProgress() {
    const rows = questRows();
    ui.qrows.querySelectorAll('.es-qprog').forEach(el => {
      const row = rows[Number(el.dataset.idx)];
      if (!row) return;
      el.textContent = `${bot.questDone[row.name] || 0}/${row.kills} done`;
    });
  }

  function readPanelIntoSettings() {
    const num = (el, fallback) => {
      const n = parseInt(el.value, 10);
      return Number.isNaN(n) ? fallback : n;
    };
    settings.waveSetting = ui.wave.value;
    settings.questMode = ui.mode.value;
    settings.targetAmount = num(ui.amount, DEFAULTS.targetAmount);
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
    ui.win.classList.toggle('es-adv', mode === 'adventure');
    updateProgress();
  }

  function updateProgress() {
    const mode = settings.questMode;
    if (mode === 'kills') {
      ui.progress.textContent = `${bot.kills}/${settings.targetAmount} kills`;
    } else if (mode === 'damage') {
      ui.progress.textContent = `${bot.totalDamage}/${settings.targetAmount} dmg`;
    } else if (mode === 'adventure') {
      const q = validQuest();
      const done = q.filter(x => (bot.questDone[x.name] || 0) >= x.kills).length;
      ui.progress.textContent = `${done}/${q.length} mobs complete`;
      updateQuestProgress();
    } else {
      ui.progress.textContent = 'off';
    }
  }

  const MAX_LOG = 80;
  function log(message, type = 'info') {
    if (type === 'error') console.warn('[event-spam]', message);
    if (!ui.log) return;
    const row = document.createElement('div');
    row.className = 'es-e ' + type;
    row.textContent = `${new Date().toLocaleTimeString()}  ${message}`;
    ui.log.appendChild(row);
    while (ui.log.childElementCount > MAX_LOG) ui.log.removeChild(ui.log.firstChild);
    ui.log.scrollTop = ui.log.scrollHeight;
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

  // Monsters the bot is allowed to join right now.
  function activeNames() {
    if (settings.questMode === 'adventure') {
      return validQuest()
        .filter(q => (bot.questDone[q.name] || 0) < q.kills)
        .map(q => q.name);
    }
    return selectedMonsters();
  }

  // Damage a monster must receive before the fight counts as complete.
  function requiredDamage(name) {
    if (settings.questMode === 'adventure') {
      const row = validQuest().find(q => q.name === name);
      if (row) return row.minDmg;
    }
    return settings.targetDamage;
  }

  function targetReached() {
    const mode = settings.questMode;
    if (mode === 'kills') return bot.kills >= settings.targetAmount;
    if (mode === 'damage') return bot.totalDamage >= settings.targetAmount;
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
        log(`Kill counted: ${target.name} (${bot.currentDamage} dmg)`, 'success');
      } else {
        log(`${target.name} ended with ${bot.currentDamage} dmg (minimum ${target.required}), not counted`, 'warning');
      }
    } else {
      log('Battle finished', 'success');
    }
    updateStats();
  }

  // ---------- Network / page logic ----------

  const referrerFor = id => `${location.origin}/battle.php?id=${id}`;

  async function getStamina() {
    try {
      const res = await fetch('/achievements.php');
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const el = doc.querySelector('.game-topbar #stamina_span');
      if (el) {
        bot.stamina = parseInt(el.textContent.replace(/,/g, ''), 10);
        updateStats();
        log(`Stamina: ${bot.stamina}`);
      }
    } catch (e) {
      log(`Error fetching stamina: ${e.message}`, 'error');
    }
  }

  async function refreshWave() {
    try {
      const res = await fetch(`/active_wave.php?${settings.waveSetting.replace('&boss=1', '')}`);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const fresh = doc.querySelector('.monster-container');
      const current = document.querySelector('.monster-container');
      if (fresh && current) current.innerHTML = fresh.innerHTML;
    } catch (e) {
      log(`Error refreshing wave: ${e.message}`, 'error');
    }
  }

  function cardName(card) {
    const nameEl = card.querySelector('img.monster-img ~ h3');
    return nameEl ? nameEl.textContent.trim() : '';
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

    // Only log when something changed, to keep the log readable and cheap.
    const summary = `Joined ${joined.length}, available ${bot.available.length}, corpses ${bot.corpses}`;
    if (summary !== bot.lastScan) {
      bot.lastScan = summary;
      log(summary);
    }
    return joined.length < 5;
  }

  async function joinBattle() {
    const suitable = bot.available.find(monster => {
      const hpFill = monster.querySelector('.hp-bar .hp-fill');
      if (hpFill && hpFill.style.width) {
        const width = parseFloat(hpFill.style.width);
        return width >= settings.minHp && width <= settings.maxHp;
      }

      const statValue = monster.querySelector('.stat-main .stat-value');
      if (statValue) {
        const match = statValue.textContent.match(/([\d,]+)\s*\/\s*([\d,]+)/);
        if (match) {
          const current = parseInt(match[1].replace(/,/g, ''), 10);
          const max = parseInt(match[2].replace(/,/g, ''), 10);
          const percent = (current / max) * 100;
          return percent >= settings.minHp && percent <= settings.maxHp;
        }
      }
      return false;
    });

    if (!suitable) return null;

    const monsterId = suitable.getAttribute('data-monster-id');
    const name = cardName(suitable);

    try {
      const res = await fetch('user_join_battle.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${monsterId}&user_id=${bot.userId}`,
        referrer: referrerFor(monsterId)
      });

      if (res.ok) {
        bot.currentDamage = 0;
        bot.battlesJoined++;
        updateStats();
        log(`Joined ${name} (id ${monsterId})`, 'success');
        return { id: monsterId, name, required: requiredDamage(name) };
      }
      log(`Failed to join battle: ${res.status}`, 'error');
    } catch (e) {
      log(`Error joining battle: ${e.message}`, 'error');
    }
    return null;
  }

  async function attack(monsterId, required) {
    try {
      const remaining = required - bot.currentDamage;
      const slash = settings.slashDamage;
      let skillId = 0;
      let staminaCost = 1;

      if (remaining > slash * 200 && bot.stamina >= 200) { skillId = -4; staminaCost = 200; }
      else if (remaining > slash * 100 && bot.stamina >= 100) { skillId = -3; staminaCost = 100; }
      else if (remaining > slash * 50 && bot.stamina >= 50) { skillId = -2; staminaCost = 50; }
      else if (remaining > slash * 10 && bot.stamina >= 10) { skillId = -1; staminaCost = 10; }

      const res = await fetch('damage.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${monsterId}&user_id=${bot.userId}&skill_id=${skillId}&stamina_cost=${staminaCost}`,
        referrer: referrerFor(monsterId)
      });
      const result = await res.json();

      if (result.status === 'success') {
        bot.failStreak = 0;
        bot.stamina = parseInt(result.stamina, 10);
        const me = (result.leaderboard || []).find(p => p.ID == bot.userId);
        if (me) {
          bot.totalDamage += Math.max(0, me.DAMAGE_DEALT - bot.currentDamage);
          bot.currentDamage = me.DAMAGE_DEALT;
          log(`Hit: ${bot.currentDamage}/${required}`, 'attack');
          return bot.currentDamage >= required;
        }
        return false;
      }

      const msg = result.message || '';
      if (msg === 'Monster is already dead.') {
        log('Monster is already dead', 'warning');
        return true;
      }
      if (msg.toLowerCase().includes('you were removed')) {
        log('Removed from battle', 'warning');
        return true;
      }
      bot.failStreak++;
      log(`Attack failed: ${msg}`, 'error');
    } catch (e) {
      bot.failStreak++;
      log(`Error attacking: ${e.message}`, 'error');
    }
    return false;
  }

  async function fight(target) {
    bot.fighting = true;
    try {
      let done = false;
      while (!done) {
        done = await attack(target.id, target.required);
        updateStats();
        if (done) break;

        if (bot.failStreak >= 5) return stop('Too many failed attacks in a row');
        if (bot.stamina <= 0) return stop('Stamina depleted during attack');

        await sleep(settings.attackDelay);
      }
      recordFight(target);
    } finally {
      bot.fighting = false;
    }
  }

  // ---------- Main loop ----------

  async function tick() {
    if (!bot.running) return;
    if (targetReached()) return stop('Target reached, stopping');
    if (bot.stamina <= 0) return stop('Stamina depleted');

    const canJoin = scanWave();

    if (canJoin) {
      const target = await joinBattle();
      if (target) {
        await fight(target);
        if (bot.stopRequested) return stop('Stopped after finishing the current monster');
        if (!bot.running) return;
        if (targetReached()) return stop('Target reached, stopping');
        await refreshWave();
        bot.timer = setTimeout(tick, 0);
        return;
      }
    }

    bot.timer = setTimeout(async () => {
      await refreshWave();
      tick();
    }, settings.scanDelay);
  }

  async function start() {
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
      log('User ID not found. Type it in the User ID box.', 'error');
      return;
    }

    bot.running = true;
    bot.failStreak = 0;
    bot.stopRequested = false;
    bot.kills = 0;
    bot.totalDamage = 0;
    bot.questDone = {};
    bot.lastScan = '';
    setButton(true);
    ui.win.classList.remove('es-open');
    log(`Started (mode: ${settings.questMode}, HP ${settings.minHp}-${settings.maxHp}%)`, 'success');

    await getStamina();
    if (!bot.running) return;
    if (bot.stamina <= 0) return stop('No stamina available');

    updateProgress();
    tick();
  }

  function requestStop() {
    if (bot.fighting) {
      bot.stopRequested = true;
      ui.start.textContent = 'Stopping after this monster...';
      log('Will stop after the current monster', 'warning');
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
  }

  // ---------- Init ----------

  function init() {
    const snow = document.querySelector('.snow');
    if (snow) snow.remove();

    bot.userId = settings.userId || getCookie('demon') || getUserIdFromPage();
    buildPanel();
    fillPanel();

    if (bot.userId) log(`User ID: ${bot.userId}`, 'success');
    else log('User ID not found. Type it in the User ID box.', 'error');
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
