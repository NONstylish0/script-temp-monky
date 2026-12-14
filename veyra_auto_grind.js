// ==UserScript==
// @name         event-spam (demonicscans)
// @namespace    local.event-spam
// @version      2.3
// @description  Auto join/attack bot for demonicscans.org and veyragame.com active_wave.php
// @match        https://demonicscans.org/active_wave.php*
// @match        https://veyragame.com/active_wave.php*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const WAVE_MONSTERS = {
    'gate=3&wave=3': ['Goblin Skirmisher', 'Goblin Slinger', 'Orc Grunt', 'Orc Bonecrusher', 'Hobgoblin Spearman'],
    'gate=3&wave=5': ['Troll Ravager', 'Lizardman Flamecaster', 'Troll Brawler', 'Lizardman Shadowclaw'],
    'gate=3&wave=8': ['Lizardman Bloodpriest', 'Lizardman Dreadblade', 'Lizardman Guardian', 'Lizardman Juggernaut', 'Lizardman Vanguard', 'Lizardman Warmage'],
    'gate=3&wave=8&boss=1': ['Drakzareth The Cataclysmic Half Dragon King', 'Hrazz The Dawnflame Seraph', 'Skarn, The Molten General', 'Vessir, The Solar Inferna Empress'],
    'event=3&wave=1': ['Grinjack the Pumpkin-Biter', 'Count Gobsferatu', 'Rot-Maw Zomblin', 'Witchling Hexnose', 'Mummy-Rap Scabs', 'Lycan-Gob Howlerip', 'Candy Reaper Nibblegrim']
  };

  const ALL_MONSTERS = [...new Set(Object.values(WAVE_MONSTERS).flat())];

  const DEFAULTS = {
    waveSetting: 'gate=3&wave=3',
    monsterTargets: [],
    userId: '',
    minHp: 30,
    maxHp: 70,
    slashDamage: 25000,
    targetDamage: 100000,
    attackDelay: 1700,
    scanDelay: 10000,
    fontSize: 11,
    questMode: 'off',
    targetAmount: 10,
    quest: []
  };

  const settings = Object.assign({}, DEFAULTS, GM_getValue('botSettings', {}));
  if (!Array.isArray(settings.quest)) settings.quest = [];
  if (!Array.isArray(settings.monsterTargets)) settings.monsterTargets = [];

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
    questDone: {}
  };

  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const byId = id => document.getElementById(id);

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

  // ---------- UI ----------

  const CSS = `
    #es-panel { position: fixed; top: 96px; right: 10px; width: 300px; height: 480px; overflow: auto;
      resize: none; min-width: 240px; min-height: 200px; max-width: 95vw; max-height: 95vh;
      background: #fff; color: #333; border: 2px solid #e0e0e0; border-radius: 6px; padding: 10px;
      font-family: 'Courier New', monospace; font-size: var(--es-fs, 11px);
      z-index: 99999; box-shadow: 0 2px 10px rgba(0,0,0,.15); display: none; }
    #es-panel.es-open { display: flex; flex-direction: column; }
    #es-panel .es-title { color: #666; font-weight: bold; text-align: center; margin-bottom: 6px; }
    #es-panel .es-stats { display: flex; justify-content: space-between; margin-bottom: 8px; color: #666; }
    #es-panel .es-stats b { color: #00aa00; }
    #es-panel label { display: flex; flex-direction: column; color: #666; margin-bottom: 4px; }
    #es-panel input, #es-panel select { font: inherit; border: 1px solid #e0e0e0; border-radius: 3px; padding: 2px; }
    #es-panel .es-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; }

    #es-panel:not(.es-target) #es-amount-row,
    #es-panel:not(.es-target) #es-progress-row,
    #es-panel.es-adv #es-monsters-label,
    #es-panel.es-adv #es-dd,
    #es-panel:not(.es-adv) #es-quest { display: none; }

    #es-panel .es-dd { position: relative; margin: 4px 0; }
    #es-panel .es-dd-btn { display: block; width: 100%; font: inherit; text-align: left; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      padding: 3px 18px 3px 5px; background: #fff; color: #333; border: 1px solid #e0e0e0; border-radius: 3px; cursor: pointer; position: relative; }
    #es-panel .es-dd-btn::after { content: '▼'; position: absolute; right: 5px; top: 50%; transform: translateY(-50%); font-size: 0.8em; }
    #es-panel .es-dd-list { display: none; position: absolute; left: 0; right: 0; top: 100%; z-index: 10; background: #fff;
      border: 1px solid #e0e0e0; border-radius: 3px; padding: 4px 0; box-shadow: 0 4px 10px rgba(0,0,0,.15); }
    #es-panel .es-dd-list.es-show { display: block; }
    #es-panel .es-mon { flex-direction: row; align-items: center; gap: 4px; color: #333; padding: 3px 6px; }
    #es-panel .es-mon:hover { background: #f5f5f5; }

    #es-panel .es-quest { border: 1px solid #e0e0e0; padding: 4px; margin: 4px 0; border-radius: 3px; }
    #es-panel .es-quest-title { color: #666; margin-bottom: 4px; }
    #es-panel .es-qrow { border-bottom: 1px dashed #e0e0e0; padding: 4px 0; }
    #es-panel .es-qrow select { width: 100%; margin-bottom: 3px; }
    #es-panel .es-qline { display: flex; align-items: center; gap: 4px; }
    #es-panel .es-qline input { width: 60px; }
    #es-panel .es-qline input.es-qdmg { width: 90px; }
    #es-panel .es-qprog { flex: 1; color: #666; text-align: right; white-space: nowrap; }
    #es-panel .es-qdel { font: inherit; padding: 0 6px; cursor: pointer; background: #fff; border: 1px solid #e0e0e0; border-radius: 3px; color: #c00; }
    #es-panel .es-btn { font: inherit; width: 100%; padding: 3px; cursor: pointer; background: #fff; color: #00aa00; border: 1px solid #00aa00; border-radius: 3px; margin-top: 4px; }

    #es-panel #es-start { width: 100%; margin: 8px 0; padding: 6px; background: #fff; color: #00aa00;
      border: 1px solid #00aa00; border-radius: 3px; cursor: pointer; font: inherit; font-weight: bold; text-transform: uppercase; }
    #es-panel #es-log { flex: 1 1 auto; min-height: 120px; height: 150px; overflow-y: auto; border-top: 1px solid #e0e0e0; padding-top: 4px; }
    #es-panel .es-entry { font-size: 0.9em; padding: 2px 4px; margin-bottom: 3px; border-left: 2px solid #00ff00; color: #00aa00; }
    #es-panel .es-error { border-left-color: #f00; color: #c00; }
    #es-panel .es-warning { border-left-color: #fa0; color: #c70; }
    #es-panel .es-attack { border-left-color: #f0f; color: #c0c; }
    #es-panel .es-info { border-left-color: #0ff; color: #09c; }
    #es-panel .es-fs { font: inherit; padding: 0 6px; margin-left: 4px; cursor: pointer; background: #fff; border: 1px solid #e0e0e0; border-radius: 3px; }

    #es-grip { position: absolute; left: 0; bottom: 0; width: 16px; height: 16px; cursor: nesw-resize;
      background: linear-gradient(45deg, transparent 45%, #bbb 45%, #bbb 55%, transparent 55%, transparent 70%, #bbb 70%, #bbb 80%, transparent 80%); }

    #es-toggle { position: fixed; top: 60px; right: 10px; z-index: 99999; width: 40px; height: 40px;
      background: #fff; color: #888; border: 1px solid #e0e0e0; border-radius: 50%; cursor: grab;
      font-size: 18px; opacity: 0.7; padding: 0; box-shadow: 0 2px 8px rgba(0,0,0,.25); user-select: none; }
    #es-toggle:hover { opacity: 1; }
    #es-toggle.es-running { color: #00aa00; border-color: #00aa00; opacity: 1; }

    #autoFarmPanel, .gate-info { display: none !important; }
  `;

  const PANEL_HTML = `
    <div class="es-title">EVENT-SPAM <button class="es-fs" id="es-fs-minus">A-</button><button class="es-fs" id="es-fs-plus">A+</button></div>
    <div class="es-stats">
      <span>Stamina: <b id="es-stamina">0</b></span>
      <span>Joined: <b id="es-joined">0</b></span>
      <span>Corpses: <b id="es-corpses">0</b></span>
    </div>
    <label>Wave
      <select id="es-wave">
        <option value="gate=3&amp;wave=3">Grakthar Wave 1</option>
        <option value="gate=3&amp;wave=5">Grakthar Wave 2</option>
        <option value="gate=3&amp;wave=8">Grakthar Wave 3</option>
        <option value="gate=3&amp;wave=8&amp;boss=1">Grakthar Wave 3 Boss</option>
        <option value="event=3&amp;wave=1">Event Wave 1</option>
      </select>
    </label>
    <label>Quest mode
      <select id="es-questMode">
        <option value="off">Off</option>
        <option value="kills">Target: Kill count</option>
        <option value="damage">Target: Dmg</option>
        <option value="adventure">Adventure Quest</option>
      </select>
    </label>
    <div id="es-amount-row"><label>Amount<input type="number" id="es-amount" min="1"></label></div>
    <div class="es-stats" id="es-progress-row"><span>Progress: <b id="es-progress">off</b></span></div>
    <div id="es-monsters-label">Monsters:</div>
    <div class="es-dd" id="es-dd">
      <button type="button" class="es-dd-btn" id="es-dd-btn">Select Monsters</button>
      <div class="es-dd-list" id="es-monsters"></div>
    </div>
    <div class="es-quest" id="es-quest">
      <div class="es-quest-title">Adventure mobs (each has its own kills + min dmg)</div>
      <div id="es-quest-rows"></div>
      <button type="button" class="es-btn" id="es-quest-add">+ Add mob</button>
    </div>
    <div class="es-grid">
      <label>User ID<input type="text" id="es-userId" placeholder="e.g. 63681"></label>
      <label>Min HP %<input type="number" id="es-minHp" min="0" max="100"></label>
      <label>Max HP %<input type="number" id="es-maxHp" min="0" max="100"></label>
      <label>Slash damage<input type="number" id="es-slashDamage" min="0"></label>
      <label>Target damage<input type="number" id="es-targetDamage" min="0"></label>
      <label>Attack delay (ms)<input type="number" id="es-attackDelay" min="1000"></label>
      <label>Scan delay (ms)<input type="number" id="es-scanDelay" min="3000"></label>
    </div>
    <button id="es-start">Start Attack Bot</button>
    <div id="es-log"></div>
  `;

  function buildPanel() {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);

    const panel = document.createElement('div');
    panel.id = 'es-panel';
    panel.innerHTML = PANEL_HTML;
    document.body.appendChild(panel);

    const grip = document.createElement('div');
    grip.id = 'es-grip';
    panel.appendChild(grip);
    grip.addEventListener('mousedown', e => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const startW = panel.offsetWidth;
      const startH = panel.offsetHeight;
      const onMove = ev => {
        const w = startW + (startX - ev.clientX);
        const h = startH + (ev.clientY - startY);
        panel.style.width = Math.min(window.innerWidth * 0.95, Math.max(240, w)) + 'px';
        panel.style.height = Math.max(200, h) + 'px';
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    const toggle = document.createElement('button');
    toggle.id = 'es-toggle';
    toggle.textContent = '⚔';
    toggle.title = 'event-spam (drag to move)';
    if (settings.togglePos) {
      toggle.style.left = settings.togglePos.left + 'px';
      toggle.style.top = settings.togglePos.top + 'px';
      toggle.style.right = 'auto';
    }
    document.body.appendChild(toggle);

    toggle.addEventListener('mousedown', e => {
      e.preventDefault();
      const r = toggle.getBoundingClientRect();
      const offX = e.clientX - r.left;
      const offY = e.clientY - r.top;
      const startX = e.clientX;
      const startY = e.clientY;
      let moved = false;
      const onMove = ev => {
        if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
        moved = true;
        const left = Math.min(window.innerWidth - 40, Math.max(0, ev.clientX - offX));
        const top = Math.min(window.innerHeight - 40, Math.max(0, ev.clientY - offY));
        toggle.style.left = left + 'px';
        toggle.style.top = top + 'px';
        toggle.style.right = 'auto';
      };
      const onUp = () => {
        document.removeEventListener('mousemove', onMove);
        document.removeEventListener('mouseup', onUp);
        if (moved) {
          settings.togglePos = { left: parseInt(toggle.style.left, 10), top: parseInt(toggle.style.top, 10) };
          saveSettings();
          toggle.dataset.dragged = '1';
        }
      };
      document.addEventListener('mousemove', onMove);
      document.addEventListener('mouseup', onUp);
    });

    toggle.addEventListener('click', () => {
      if (toggle.dataset.dragged) {
        delete toggle.dataset.dragged;
        return;
      }
      togglePanel();
    });

    byId('es-wave').addEventListener('change', () => {
      renderMonsters();
      readPanelIntoSettings();
    });
    byId('es-questMode').addEventListener('change', readPanelIntoSettings);
    ['es-userId', 'es-amount', 'es-minHp', 'es-maxHp', 'es-slashDamage', 'es-targetDamage', 'es-attackDelay', 'es-scanDelay']
      .forEach(id => byId(id).addEventListener('change', readPanelIntoSettings));

    byId('es-quest-add').addEventListener('click', () => {
      settings.quest.push({ name: '', kills: 10, minDmg: 5000000 });
      saveSettings();
      renderQuestRows();
      updateProgress();
    });

    byId('es-start').addEventListener('click', () => (bot.running ? requestStop() : start()));
    byId('es-fs-plus').addEventListener('click', () => setFontSize((settings.fontSize || 11) + 1));
    byId('es-fs-minus').addEventListener('click', () => setFontSize((settings.fontSize || 11) - 1));

    byId('es-dd-btn').addEventListener('click', e => {
      e.stopPropagation();
      byId('es-monsters').classList.toggle('es-show');
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#es-dd')) byId('es-monsters').classList.remove('es-show');
    });
  }

  function togglePanel() {
    const panel = byId('es-panel');
    if (!panel.classList.contains('es-open')) placePanelNearToggle();
    panel.classList.toggle('es-open');
  }

  function placePanelNearToggle() {
    const panel = byId('es-panel');
    const t = byId('es-toggle').getBoundingClientRect();
    const w = parseInt(panel.style.width, 10) || 300;
    const h = parseInt(panel.style.height, 10) || 480;
    let left = t.right + 8;
    if (left + w > window.innerWidth) left = t.left - w - 8;
    left = Math.max(8, left);
    const top = Math.max(8, Math.min(t.top, window.innerHeight - h - 8));
    panel.style.right = 'auto';
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
  }

  function setFontSize(px) {
    settings.fontSize = Math.min(18, Math.max(9, px));
    byId('es-panel').style.setProperty('--es-fs', settings.fontSize + 'px');
    saveSettings();
  }

  function fillPanel() {
    byId('es-wave').value = settings.waveSetting;
    byId('es-questMode').value = settings.questMode;
    byId('es-amount').value = settings.targetAmount;
    byId('es-userId').value = settings.userId || '';
    byId('es-minHp').value = settings.minHp;
    byId('es-maxHp').value = settings.maxHp;
    byId('es-slashDamage').value = settings.slashDamage;
    byId('es-targetDamage').value = settings.targetDamage;
    byId('es-attackDelay').value = settings.attackDelay;
    byId('es-scanDelay').value = settings.scanDelay;
    byId('es-panel').style.setProperty('--es-fs', (settings.fontSize || 11) + 'px');
    renderMonsters();
    renderQuestRows();
    updateModeView();
  }

  function renderMonsters() {
    const box = byId('es-monsters');
    box.innerHTML = '';
    (WAVE_MONSTERS[byId('es-wave').value] || []).forEach(name => {
      const label = document.createElement('label');
      label.className = 'es-mon';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = name;
      cb.checked = settings.monsterTargets.includes(name);
      cb.addEventListener('change', () => {
        readPanelIntoSettings();
        updateMonsterLabel();
      });
      label.append(cb, ' ' + name);
      box.appendChild(label);
    });
    updateMonsterLabel();
  }

  function updateMonsterLabel() {
    const names = settings.monsterTargets;
    byId('es-dd-btn').textContent = names.length ? names.join(', ') : 'Select Monsters';
  }

  function renderQuestRows() {
    const box = byId('es-quest-rows');
    box.innerHTML = '';
    settings.quest.forEach((row, i) => {
      const wrap = document.createElement('div');
      wrap.className = 'es-qrow';

      const sel = document.createElement('select');
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = '-- choose mob --';
      sel.appendChild(blank);
      ALL_MONSTERS.forEach(name => {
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
        settings.quest.splice(i, 1);
        saveSettings();
        renderQuestRows();
        updateProgress();
      });

      line.append(kills, dmg, prog, del);
      wrap.append(sel, line);
      box.appendChild(wrap);
    });
    updateQuestProgress();
  }

  function updateQuestProgress() {
    document.querySelectorAll('#es-quest-rows .es-qprog').forEach(el => {
      const row = settings.quest[Number(el.dataset.idx)];
      if (!row) return;
      const done = bot.questDone[row.name] || 0;
      el.textContent = `${done}/${row.kills} done`;
    });
  }

  function readPanelIntoSettings() {
    const num = (id, fallback) => {
      const n = parseInt(byId(id).value, 10);
      return Number.isNaN(n) ? fallback : n;
    };
    settings.waveSetting = byId('es-wave').value;
    settings.questMode = byId('es-questMode').value;
    settings.targetAmount = num('es-amount', DEFAULTS.targetAmount);
    settings.userId = byId('es-userId').value.trim();
    if (settings.userId) bot.userId = settings.userId;
    settings.monsterTargets = [...document.querySelectorAll('#es-monsters input:checked')].map(cb => cb.value);
    settings.minHp = num('es-minHp', DEFAULTS.minHp);
    settings.maxHp = num('es-maxHp', DEFAULTS.maxHp);
    settings.slashDamage = num('es-slashDamage', DEFAULTS.slashDamage);
    settings.targetDamage = num('es-targetDamage', DEFAULTS.targetDamage);
    settings.attackDelay = num('es-attackDelay', DEFAULTS.attackDelay);
    settings.scanDelay = num('es-scanDelay', DEFAULTS.scanDelay);
    saveSettings();
    updateModeView();
  }

  function updateModeView() {
    const panel = byId('es-panel');
    const mode = settings.questMode;
    panel.classList.toggle('es-target', mode === 'kills' || mode === 'damage');
    panel.classList.toggle('es-adv', mode === 'adventure');
    updateProgress();
  }

  function validQuest() {
    return settings.quest.filter(q => q.name && q.kills > 0);
  }

  function updateProgress() {
    const el = byId('es-progress');
    if (!el) return;
    const mode = settings.questMode;
    if (mode === 'kills') {
      el.textContent = `${bot.kills}/${settings.targetAmount} kills`;
    } else if (mode === 'damage') {
      el.textContent = `${bot.totalDamage}/${settings.targetAmount} dmg`;
    } else if (mode === 'adventure') {
      const q = validQuest();
      const done = q.filter(x => (bot.questDone[x.name] || 0) >= x.kills).length;
      el.textContent = `${done}/${q.length} mobs complete`;
    } else {
      el.textContent = 'off';
    }
    updateQuestProgress();
  }

  function log(message, type = 'info') {
    console.log('[event-spam]', message);
    const box = byId('es-log');
    if (!box) return;
    const row = document.createElement('div');
    row.className = `es-entry es-${type}`;
    row.textContent = `[${new Date().toLocaleTimeString()}] ${message}`;
    box.appendChild(row);
    while (box.children.length > 200) box.removeChild(box.firstChild);
    box.scrollTop = box.scrollHeight;
  }

  function updateStats() {
    byId('es-stamina').textContent = bot.stamina;
    byId('es-joined').textContent = bot.battlesJoined;
    byId('es-corpses').textContent = bot.corpses;
    updateProgress();
  }

  function setButton(running) {
    byId('es-start').textContent = running ? 'Stop Attack Bot' : 'Start Attack Bot';
    const toggle = byId('es-toggle');
    if (toggle) toggle.classList.toggle('es-running', running);
  }

  // ---------- Targets and quest rules ----------

  // Monsters the bot is allowed to join right now.
  function activeNames() {
    if (settings.questMode === 'adventure') {
      return validQuest()
        .filter(q => (bot.questDone[q.name] || 0) < q.kills)
        .map(q => q.name);
    }
    return settings.monsterTargets;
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

    if (mode === 'kills') {
      if (valid) {
        bot.kills++;
        log(`Kill counted: ${target.name} (${bot.currentDamage} dmg)`, 'success');
      } else {
        log(`${target.name} died with ${bot.currentDamage} dmg (minimum ${target.required}), not counted`, 'warning');
      }
    } else if (mode === 'adventure') {
      if (valid) {
        bot.questDone[target.name] = (bot.questDone[target.name] || 0) + 1;
        log(`Quest kill counted: ${target.name} (${bot.currentDamage} dmg)`, 'success');
      } else {
        log(`${target.name} died with ${bot.currentDamage} dmg (minimum ${target.required}), not counted`, 'warning');
      }
    } else {
      log('Battle finished', 'success');
    }
    updateStats();
  }

  // ---------- Network / page logic ----------

  async function getStamina() {
    try {
      const res = await fetch('/achievements.php');
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
      const el = doc.querySelector('.game-topbar #stamina_span');
      if (el) {
        bot.stamina = parseInt(el.textContent, 10);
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
      if (fresh && current) {
        current.innerHTML = fresh.innerHTML;
        log('Monster list refreshed', 'success');
      }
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
    log(`Joined: ${joined.length}, Available: ${bot.available.length}, Corpses: ${bot.corpses}`);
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
    const hpText = suitable.querySelector('.hp-bar ~ div')?.textContent || '';
    const hpMatch = hpText.match(/❤️ ([\d,]+)/);
    const monsterHp = hpMatch ? hpMatch[1] : 'Unknown';

    try {
      const res = await fetch('user_join_battle.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${monsterId}&user_id=${bot.userId}`,
        referrer: `https://demonicscans.org/battle.php?id=${monsterId}`
      });

      if (res.ok) {
        bot.currentDamage = 0;
        bot.battlesJoined++;
        updateStats();
        log(`Joined ${name} (id ${monsterId}, HP: ${monsterHp})`, 'success');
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

      log(`Skill ${skillId}, cost ${staminaCost}, remaining ${remaining}`, 'info');

      const res = await fetch('damage.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `monster_id=${monsterId}&user_id=${bot.userId}&skill_id=${skillId}&stamina_cost=${staminaCost}`,
        referrer: `https://demonicscans.org/battle.php?id=${monsterId}`
      });
      const result = await res.json();

      if (result.status === 'success') {
        bot.failStreak = 0;
        bot.stamina = parseInt(result.stamina, 10);
        const me = (result.leaderboard || []).find(p => p.ID == bot.userId);
        if (me) {
          bot.totalDamage += Math.max(0, me.DAMAGE_DEALT - bot.currentDamage);
          bot.currentDamage = me.DAMAGE_DEALT;
          log(`Dealt damage. Total: ${bot.currentDamage}`, 'attack');
          return bot.currentDamage >= required;
        }
        return false;
      }

      const msg = result.message || '';
      if (msg === 'Monster is already dead.') {
        log('Monster is already dead, refreshing list', 'warning');
        return true;
      }
      if (msg.toLowerCase().includes('you were removed')) {
        log('Removed from battle, refreshing list', 'warning');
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
      log(`No suitable monsters, waiting ${settings.scanDelay / 1000}s`, 'warning');
    } else {
      log(`Max battles joined (5), waiting ${settings.scanDelay / 1000}s`, 'warning');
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
    } else if (settings.monsterTargets.length === 0) {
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
    setButton(true);
    byId('es-panel').classList.remove('es-open');
    log(`Started (mode: ${settings.questMode}, HP ${settings.minHp}-${settings.maxHp}%, target dmg ${settings.targetDamage})`, 'success');

    await getStamina();
    if (!bot.running) return;
    if (bot.stamina <= 0) return stop('No stamina available');

    updateProgress();
    tick();
  }

  function requestStop() {
    if (bot.fighting) {
      bot.stopRequested = true;
      byId('es-start').textContent = 'Stopping after this monster...';
      log('Will stop after the current monster dies', 'warning');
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

  bot.userId = settings.userId || getCookie('demon') || getUserIdFromPage();
  buildPanel();
  fillPanel();

  if (bot.userId) {
    log(`User ID: ${bot.userId}`, 'success');
  } else {
    log('User ID not found. Type it in the User ID box.', 'error');
  }
})();
