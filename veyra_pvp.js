// ==UserScript==
// @name         Verya Auto PvP
// @namespace    http://tampermonkey.net/
// @version      4.0
// @description  Auto PvP matchmaking with compact HUD controls
// @author       Unknown
// @match        https://demonicscans.org/pvp.php
// @match        https://veyragame.com/pvp.php
// @icon         https://cdn.rafled.com/anime-icons/images/0QIMre8lvSv8.jpg
// @grant        GM.xmlHttpRequest
// ==/UserScript==

(async () => {
    'use strict';

    const STORAGE_KEY = 'verya_auto_pvp_hud_v4';
    const PROFILE_KEY = 'autoPvPProfile';
    const URLS = {
        matchmaking: `${location.origin}/pvp_matchmake.php`,
        attack: `${location.origin}/pvp_attack.php`,
        battleState: `${location.origin}/pvp_battle_state.php`,
        battleAction: `${location.origin}/pvp_battle_action.php`
    };

    const SKILLS = {
        Slash: { skill_id: 0, name: 'Slash' },
        PowerSlash: { skill_id: -1, name: 'PowerSlash' },
        Heal: { skill_id: 8, name: 'Heal' },
        JudgementSeal: { skill_id: 9, name: 'Judgement Seal' },
        SanctifiedBreach: { skill_id: 18, name: 'Sanctified Breach' }
    };

    const COMBAT_PROFILES = {
        Default: {
            decideSkill: ({ tokens }) => (tokens >= 9 ? SKILLS.PowerSlash : SKILLS.Slash)
        },
        Warrior: {
            decideSkill: ({ tokens }) => (tokens >= 9 ? SKILLS.PowerSlash : SKILLS.Slash)
        },
        Mage: {
            decideSkill: ({ tokens }) => (tokens >= 9 ? SKILLS.PowerSlash : SKILLS.Slash)
        },
        Hunter: {
            decideSkill: ({ tokens }) => (tokens >= 9 ? SKILLS.PowerSlash : SKILLS.Slash)
        },
        Cleric: {
            state: { slashCount: 0 },
            decideSkill: ({ tokens }) => {
                if (COMBAT_PROFILES.Cleric.state.slashCount < 10) {
                    COMBAT_PROFILES.Cleric.state.slashCount += 1;
                    return SKILLS.Slash;
                }
                return tokens >= 9 ? SKILLS.PowerSlash : SKILLS.Slash;
            },
            reset: () => {
                COMBAT_PROFILES.Cleric.state.slashCount = 0;
            }
        }
    };

    const ATTACK_COOLDOWN = 1000;
    const BETWEEN_FIGHTS_DELAY = 1700;
    const MAX_LOGS = 40;

    const state = {
        running: false,
        stoppingAfterFight: false,
        inCombat: false,
        mode: null,
        fightsLeft: 0,
        wins: 0,
        losses: 0,
        coins: 0,
        playerHp: '-',
        enemyHp: '-',
        tokens: '-',
        currentMatchId: null,
        lastBattleLogId: 0,
        logs: [],
        profile: localStorage.getItem(PROFILE_KEY) || 'Default'
    };

    const saved = safeReadStorage(STORAGE_KEY, {});
    state.hudOpen = saved.open ?? false;

    const hud = buildHud();
    attachHudAutoPositioning();
    setHudOpen(state.hudOpen);
    renderHud('Idle');

    function buildHud() {
        const panel = document.createElement('div');
        panel.id = 'verya-auto-pvp-hud';
        panel.style.cssText = `
            position: fixed;
            top: 12px;
            right: 12px;
            z-index: 999999;
            font-family: "Trebuchet MS", Verdana, sans-serif;
            width: max-content;
        `;

        panel.innerHTML = `
            <button id="verya-toggle" style="
                border: 0;
                border-radius: 10px;
                padding: 6px 12px;
                font-size: 14px;
                line-height: 1;
                font-weight: 700;
                color: #111820;
                cursor: pointer;
                background: linear-gradient(90deg, #b9e765, #8cc944);
                box-shadow: 0 4px 14px rgba(0,0,0,0.30);
                white-space: nowrap;
            ">Auto PvP</button>
            <div id="verya-dropdown" style="
                position: absolute;
                top: 34px;
                right: 0;
                width: 340px;
                border-radius: 12px;
                border: 1px solid rgba(135,154,220,0.22);
                background: radial-gradient(120% 120% at 0% 0%, rgba(32,46,75,0.9), rgba(22,21,41,0.97));
                color: #e7efff;
                box-shadow: 0 12px 28px rgba(0,0,0,0.42);
                backdrop-filter: blur(6px);
                overflow: hidden;
            ">
            <div id="verya-auto-pvp-header" style="display:flex;justify-content:space-between;align-items:center;padding:7px 8px 5px 8px;background:linear-gradient(90deg, rgba(28,36,61,0.7), rgba(26,24,43,0.5));border-bottom:1px solid rgba(255,255,255,0.08);">
                <div id="verya-line1" style="font-size:13px;letter-spacing:0.1px;">Coins: 0</div>
                <div id="verya-left" style="font-size:13px;">Left: -</div>
            </div>
            <div style="padding:6px 8px 5px 8px;display:grid;grid-template-columns:1fr 1fr 1fr;column-gap:7px;row-gap:4px;">
                <div id="verya-player-hp" style="font-size:13px;">❤ -</div>
                <div id="verya-enemy-hp" style="font-size:13px;text-align:center;">☠ -</div>
                <div id="verya-tokens" style="font-size:13px;text-align:right;">⚡ -</div>
                <div id="verya-score" style="font-size:13px;">🏆 0</div>
                <div style="font-size:13px;text-align:center;opacity:0.9;">✖</div>
                <div id="verya-losses" style="font-size:13px;text-align:right;">☠ 0</div>
            </div>
            <div style="padding:0 8px 6px 8px;display:flex;gap:5px;align-items:center;">
                <input id="verya-run-count" type="number" min="1" value="1" style="flex:1;background:#071721;color:#d4e8ff;border:1px solid rgba(121,163,255,0.35);border-radius:8px;padding:5px 6px;font-size:12px;line-height:1;outline:none;" />
                <button id="verya-run-x" style="background:#3b445f;color:#ecf2ff;border:0;border-radius:8px;padding:5px 8px;font-size:12px;cursor:pointer;line-height:1;">Run X</button>
                <button id="verya-run-all" style="background:#71acf4;color:#07121f;border:0;border-radius:8px;padding:5px 8px;font-size:12px;cursor:pointer;line-height:1;font-weight:700;">All</button>
            </div>
            <div style="padding:0 8px 6px 8px;">
                <button id="verya-stop" style="width:100%;background:#df7ea0;color:#1a0c14;border:0;border-radius:8px;padding:5px 8px;font-size:13px;cursor:pointer;line-height:1;font-weight:700;">Stop</button>
            </div>
            <div style="padding:0 8px 5px 8px;display:flex;gap:5px;align-items:center;">
                <select id="verya-profile" style="flex:1;background:#0e1d30;color:#dce6fb;border:1px solid rgba(136,176,255,0.35);border-radius:8px;padding:4px 6px;font-size:11px;"></select>
                <div id="verya-status" style="font-size:11px;opacity:0.88;white-space:nowrap;">Idle</div>
            </div>
            <div style="padding:0 8px 6px 8px;font-size:10px;opacity:0.88;">Choose X battles or run all.</div>
            <div id="verya-logs" style="max-height:200px;min-height:90px;overflow:auto;background:rgba(6,11,20,0.5);border-top:1px solid rgba(255,255,255,0.07);padding:5px 8px 6px 8px;font-size:11px;line-height:1.35;"></div>
            </div>
        `;

        document.body.appendChild(panel);

        const profileSelect = panel.querySelector('#verya-profile');
        profileSelect.innerHTML = Object.keys(COMBAT_PROFILES)
            .map((name) => `<option value="${name}" ${name === state.profile ? 'selected' : ''}>${name}</option>`)
            .join('');

        panel.querySelector('#verya-toggle').addEventListener('click', (event) => {
            event.stopPropagation();
            setHudOpen(!state.hudOpen);
        });

        panel.querySelector('#verya-run-x').addEventListener('click', () => {
            const input = panel.querySelector('#verya-run-count');
            const value = Math.max(1, Number.parseInt(input.value, 10) || 1);
            input.value = String(value);
            startBot('limited', value);
        });

        panel.querySelector('#verya-run-all').addEventListener('click', () => {
            startBot('all');
        });

        panel.querySelector('#verya-stop').addEventListener('click', requestStop);

        profileSelect.addEventListener('change', (event) => {
            state.profile = event.target.value;
            localStorage.setItem(PROFILE_KEY, state.profile);
            addLog(`Profile switched to ${state.profile}`);
            renderHud('Profile changed');
        });

        document.addEventListener('click', (event) => {
            if (!state.hudOpen) return;
            if (!panel.contains(event.target)) {
                setHudOpen(false);
            }
        });

        return panel;
    }

    function setHudOpen(open) {
        state.hudOpen = Boolean(open);
        const dropDown = hud.querySelector('#verya-dropdown');
        const toggle = hud.querySelector('#verya-toggle');

        dropDown.style.display = state.hudOpen ? 'block' : 'none';
        toggle.style.background = state.hudOpen
            ? 'linear-gradient(90deg, #95d14b, #73b935)'
            : 'linear-gradient(90deg, #b9e765, #8cc944)';

        anchorHudToExpBar();
        persistHudState();
    }

    function persistHudState() {
        safeWriteStorage(STORAGE_KEY, {
            open: state.hudOpen
        });
    }

    function anchorHudToExpBar() {
        const expBarContainer = document.querySelector('.gtb-exp') || document.querySelector('.gtb-right');
        if (expBarContainer) {
            const rect = expBarContainer.getBoundingClientRect();
            const top = Math.max(6, Math.round(rect.top - 1));
            const left = Math.round(rect.right + 8);
            const buttonWidth = 94;
            const maxLeft = Math.max(8, window.innerWidth - buttonWidth - 8);
            const anchoredLeft = Math.min(left, maxLeft);
            hud.style.top = `${top}px`;
            hud.style.left = `${anchoredLeft}px`;
            hud.style.right = 'auto';
            return;
    }

        hud.style.top = '10px';
        hud.style.right = '10px';
        hud.style.left = 'auto';
    }

    function attachHudAutoPositioning() {
        anchorHudToExpBar();
        window.addEventListener('resize', anchorHudToExpBar);
        window.addEventListener('orientationchange', anchorHudToExpBar);
    }

    function safeReadStorage(key, fallback) {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return fallback;
            return JSON.parse(raw);
        } catch {
            return fallback;
        }
    }

    function safeWriteStorage(key, value) {
        try {
            localStorage.setItem(key, JSON.stringify(value));
            return true;
        } catch {
            return false;
        }
    }

    function updateFightsLeftLabel() {
        const leftEl = hud.querySelector('#verya-left');
        if (!state.running) {
            leftEl.textContent = 'Left: -';
            return;
        }
        if (state.mode === 'all') {
            leftEl.textContent = 'Left: All';
            return;
        }
        leftEl.textContent = `Left: ${Math.max(0, state.fightsLeft)}`;
    }

    function renderHud(statusText) {
        hud.querySelector('#verya-line1').textContent = `Coins: ${state.coins}`;
        hud.querySelector('#verya-player-hp').textContent = `❤ ${state.playerHp}`;
        hud.querySelector('#verya-enemy-hp').textContent = `☠ ${state.enemyHp}`;
        hud.querySelector('#verya-tokens').textContent = `⚡ ${state.tokens}`;
        hud.querySelector('#verya-score').textContent = `🏆 ${state.wins}`;
        hud.querySelector('#verya-losses').textContent = `☠ ${state.losses}`;
        hud.querySelector('#verya-status').textContent = `${statusText} (${state.profile})`;
        hud.querySelector('#verya-toggle').textContent = state.running ? 'Auto PvP ON' : 'Auto PvP';
        updateFightsLeftLabel();
        renderLogs();
    }

    function renderLogs() {
        const logContainer = hud.querySelector('#verya-logs');
        logContainer.innerHTML = state.logs
            .map((entry) => `<div style="padding:2px 0;border-bottom:1px solid rgba(255,255,255,0.06);">${entry}</div>`)
            .join('');
        logContainer.scrollTop = logContainer.scrollHeight;
    }

    function addLog(message) {
        state.logs.push(`[${now()}] ${message}`);
        if (state.logs.length > MAX_LOGS) {
            state.logs.shift();
        }
        renderLogs();
    }

    function now() {
        return new Date().toLocaleTimeString('de-DE', { hour12: false });
    }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    async function post(url, body, action = 'request') {
        try {
            const response = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                credentials: 'same-origin',
                body
            });

            const text = await response.text();

            if (!response.ok) {
                return { ok: false, source: 'fetch', action, error: `HTTP ${response.status}`, raw: text };
            }

            try {
                return { ok: true, source: 'fetch', action, data: JSON.parse(text) };
            } catch {
                return { ok: false, source: 'fetch', action, error: 'Invalid JSON', raw: text };
            }
        } catch {
            if (typeof GM === 'undefined' || !GM.xmlHttpRequest) {
                return { ok: false, source: 'fetch', action, error: 'Network error and no GM fallback', raw: '' };
            }

            return new Promise((resolve) => {
                GM.xmlHttpRequest({
                    method: 'POST',
                    url,
                    data: body,
                    anonymous: false,
                    withCredentials: true,
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded',
                        Referer: location.href,
                        Origin: location.origin,
                        'User-Agent': navigator.userAgent,
                        Cookie: document.cookie
                    },
                    onload: (res) => {
                        if (res.status !== 200) {
                            resolve({ ok: false, source: 'GM', action, error: `HTTP ${res.status}`, raw: res.responseText });
                            return;
                        }
                        try {
                            resolve({ ok: true, source: 'GM', action, data: JSON.parse(res.responseText) });
                        } catch {
                            resolve({ ok: false, source: 'GM', action, error: 'Invalid JSON', raw: res.responseText });
                        }
                    },
                    onerror: (error) => {
                        resolve({ ok: false, source: 'GM', action, error: `Network error: ${String(error)}`, raw: '' });
                    }
                });
            });
        }
    }

    function toNumber(value, fallback = 0) {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? parsed : fallback;
    }

    function getActiveProfile() {
        return COMBAT_PROFILES[state.profile] || COMBAT_PROFILES.Default;
    }

    function requestStop() {
        if (!state.running) {
            renderHud('Stopped');
            return;
        }
        state.stoppingAfterFight = true;
        addLog('Stop requested, finishing current fight.');
        renderHud('Stopping after fight');
    }

    function startBot(mode, fightsCount = 0) {
        state.mode = mode;
        state.fightsLeft = mode === 'all' ? Number.POSITIVE_INFINITY : fightsCount;
        state.stoppingAfterFight = false;
        state.running = true;
        state.currentMatchId = null;
        state.lastBattleLogId = 0;
        addLog(mode === 'all' ? 'Started in ALL mode.' : `Started for ${fightsCount} fights.`);
        renderHud('Enabled');
    }

    function parseMatchIdFromText(value) {
        const text = String(value || '');
        const match = text.match(/match_id=(\d+)/i);
        if (!match) return null;
        const id = Number.parseInt(match[1], 10);
        return Number.isFinite(id) && id > 0 ? id : null;
    }

    function detectMatchId(matchmakingResult = {}) {
        const directCandidates = [
            matchmakingResult.match_id,
            matchmakingResult.matchId,
            matchmakingResult.battle_match_id,
            matchmakingResult.id
        ];

        for (const candidate of directCandidates) {
            const parsed = toNumber(candidate, 0);
            if (parsed > 0) return parsed;
        }

        const stringCandidates = [
            matchmakingResult.redirect,
            matchmakingResult.url,
            matchmakingResult.next,
            matchmakingResult.location
        ];

        for (const candidate of stringCandidates) {
            const parsed = parseMatchIdFromText(candidate);
            if (parsed) return parsed;
        }

        return null;
    }

    async function startMatchmaking() {
        renderHud('Looking for enemy');
        const response = await post(URLS.matchmaking, 'go=1', 'matchmaking');

        if (!response.ok) {
            addLog(`Matchmaking failed (${response.source}): ${response.error}`);
            console.debug('matchmaking debug:', response.raw);
            return false;
        }

        const result = response.data || {};
        if (result.status !== 'success') {
            addLog('No PvP tokens or matchmaking unavailable.');
            return false;
        }

        state.currentMatchId = detectMatchId(result);
        state.battleUrl = result.redirect || result.url || result.next || result.location || null;
        console.debug('matchmake result:', result);
        state.lastBattleLogId = 0;
        addLog('Enemy found.');
        if (state.currentMatchId) {
            addLog(`Match #${state.currentMatchId} ready.`);
        }
        return true;
    }

    async function fetchBattleState(matchId) {
        const query = `match_id=${encodeURIComponent(matchId)}&since_log_id=${encodeURIComponent(state.lastBattleLogId || 0)}`;
        const url = `${URLS.battleState}?${query}`;
        try {
            const response = await fetch(url, {
                method: 'GET',
                credentials: 'same-origin',
                headers: {
                    'X-Requested-With': 'XMLHttpRequest'
                }
            });
            const text = await response.text();
            if (!response.ok) {
                return { ok: false, error: `HTTP ${response.status}`, raw: text };
            }
            try {
                return { ok: true, data: JSON.parse(text) };
            } catch {
                return { ok: false, error: 'Invalid JSON', raw: text };
            }
        } catch (error) {
            return { ok: false, error: `Network error: ${String(error)}`, raw: '' };
        }
    }

        // ---------- Security token (PVP_ACTION_CSRF) ----------
    const tokenStore = { value: null };

    function extractActionCsrf(html) {
        const m = String(html || '').match(/PVP_ACTION_CSRF\s*=\s*["']([^"']{8,})["']/);
        return m ? m[1] : null;
    }

    async function refreshSecurityToken(matchId) {
        const urls = [`${location.origin}/pvp_battle.php?match_id=${matchId}`];
        if (state.battleUrl) {
            try { urls.unshift(new URL(state.battleUrl, location.href).href); } catch {}
        }
        for (const url of urls) {
            try {
                const res = await fetch(url, { credentials: 'same-origin', cache: 'no-store' });
                if (!res.ok) continue;
                const token = extractActionCsrf(await res.text());
                if (token) {
                    tokenStore.value = token;
                    return true;
                }
            } catch { /* try next */ }
        }
        return false;
    }

    function makeRequestId() {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    }

    function getExpectedTurn(bs) {
        const isNum = (v) => v !== undefined && v !== null && v !== '' && typeof v !== 'object' && Number.isFinite(Number(v));
        const t = bs?.turn;
        if (isNum(t)) return Number(t);
        const cands = [
            t?.number, t?.turn, t?.turn_number, t?.turn_no, t?.index, t?.count, t?.current, t?.expected_turn,
            bs?.expected_turn, bs?.turn_number, bs?.turn_no, bs?.match?.turn, bs?.match?.turn_number,
            bs?.match?.turn_no, bs?.match?.current_turn
        ];
        for (const c of cands) if (isNum(c)) return Number(c);

        const walk = (o, d = 0) => {
            if (!o || typeof o !== 'object' || d > 3) return null;
            for (const [k, v] of Object.entries(o)) {
                if (/turn/i.test(k) && /^(turn|current_turn|expected_turn)$|(no|num|number|index|count|id)$/i.test(k) && isNum(v)) return Number(v);
            }
            for (const v of Object.values(o)) {
                const r = walk(v, d + 1);
                if (r !== null) return r;
            }
            return null;
        };
        return walk(bs);
    }

    async function sendBattleAction(matchId, skillId, targetKey, battleState, retried = false) {
        if (!tokenStore.value) {
            const ok = await refreshSecurityToken(matchId);
            if (!ok) addLog('Could not read PVP_ACTION_CSRF from battle page.');
        }

        const params = new URLSearchParams({
            match_id: String(matchId),
            since_log_id: String(state.lastBattleLogId || 0),
            action: 'use_skill',
            skill_id: String(skillId),
            target_key: String(targetKey || ''),
            request_id: makeRequestId(),
            csrf_token: String(tokenStore.value || '')
        });
        const expectedTurn = getExpectedTurn(battleState);
        if (expectedTurn !== null) params.set('expected_turn', String(expectedTurn));
        console.debug('action debug:', { expectedTurn, turn: battleState?.turn });

        try {
            const response = await fetch(URLS.battleAction, {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
                    'X-Requested-With': 'XMLHttpRequest'
                },
                body: params.toString()
            });
            const text = await response.text();
            let data = null;
            try { data = JSON.parse(text); } catch { /* not JSON */ }

            const failed = !response.ok || data?.ok === false;
            if (failed && !retried && /token|expired|reload/i.test(String(data?.error || text))) {
                tokenStore.value = null;
                const found = await refreshSecurityToken(matchId);
                addLog(found ? 'Token refreshed, retrying.' : 'Could not refresh token.');
                return sendBattleAction(matchId, skillId, targetKey, battleState, true);
            }

            if (!response.ok) return { ok: false, error: `HTTP ${response.status}`, raw: text };
            if (!data) return { ok: false, error: 'Invalid JSON', raw: text };
            return { ok: true, data };
        } catch (error) {
            return { ok: false, error: `Network error: ${String(error)}`, raw: '' };
        }
    }

    function getLivingEnemyFromBattleState(battleState) {
        const enemy = battleState?.teams?.enemy?.players_by_num || {};
        const units = Object.values(enemy).filter(Boolean);
        const living = units.find((unit) => unit.alive && String(unit.key || '') !== '');
        return living || null;
    }

    function chooseBattleSkill(profile, battleState) {
        const me = battleState?.me || {};
        const skills = Array.isArray(me.skills) ? me.skills : [];
        const tokens = toNumber(me.tokens, 0);
        const wantedSkill = profile.decideSkill({ tokens, my_hp: toNumber(me.hp, 0), enemy_hp: 0 });

        const enemySkills = skills.filter((skill) => String(skill.target || 'enemy') === 'enemy');
        const affordable = enemySkills.filter((skill) => toNumber(skill.cost, 0) <= tokens);

        if (!affordable.length) return null;

        const exact = affordable.find((skill) => toNumber(skill.id, 0) === toNumber(wantedSkill?.skill_id, 999999));
        if (exact) {
            return { id: toNumber(exact.id, 0), name: exact.name || wantedSkill.name || 'Skill' };
        }

        const slash = affordable.find((skill) => toNumber(skill.id, 9999) === 0);
        const best = affordable
            .slice()
            .sort((a, b) => toNumber(b.cost, 0) - toNumber(a.cost, 0))[0];

        const pick = (wantedSkill?.skill_id === 0 && slash) ? slash : best;
        return { id: toNumber(pick.id, 0), name: pick.name || 'Skill' };
    }

    let hpDebugLogged = false;

    function getMyHp(bs) {
        const me = bs?.me || {};
        const direct = [me.hp, me.current_hp, me.hp_current, me.health, me.cur_hp, me.stats?.hp];
        for (const v of direct) {
            if (v !== undefined && v !== null && v !== '' && Number.isFinite(Number(v))) return Number(v);
        }

        const meUserId = toNumber(me.user_id, toNumber((typeof USER_ID !== 'undefined' ? USER_ID : -1), -1));
        const allyTeam = bs?.teams?.ally?.players_by_num || bs?.teams?.allies?.players_by_num || {};
        const units = Object.values(allyTeam).filter(Boolean);
        let mine = units.find((u) =>
            (me.key && u.key === me.key) ||
            (meUserId > 0 && toNumber(u.user_id, -1) === meUserId) ||
            u.is_me || u.me || u.is_self
        );
        if (!mine && units.length === 1) mine = units[0];

        if (!hpDebugLogged) {
            hpDebugLogged = true;
            console.debug('HP debug -> me:', me, 'ally units:', units);
        }

        const hp = mine?.hp ?? mine?.current_hp;
        return Number.isFinite(Number(hp)) && hp !== null && hp !== '' ? Number(hp) : '-';
    }

    function applyBattleStateToHud(battleState) {
        const me = battleState?.me || {};
        const target = getLivingEnemyFromBattleState(battleState);
        state.playerHp = getMyHp(battleState);
        state.enemyHp = target ? toNumber(target.hp, '-') : '-';
        state.tokens = toNumber(me.tokens, '-');
        state.lastBattleLogId = toNumber(battleState?.last_log_id, state.lastBattleLogId);
    }

    async function combatLoopBattleApi(matchId) {
        state.inCombat = true;
        renderHud('In combat');
        tokenStore.value = null;
        state.actionFails = 0;

        const profile = getActiveProfile();
        if (state.profile === 'Cleric' && typeof COMBAT_PROFILES.Cleric.reset === 'function') {
            COMBAT_PROFILES.Cleric.reset();
        }

        while (true) {
            const polled = await fetchBattleState(matchId);
            if (!polled.ok) {
                addLog(`Battle state failed: ${polled.error}`);
                state.inCombat = false;
                return false;
            }

            const battleState = polled.data || {};
            if (battleState.ok === false) {
                addLog(`Battle state error: ${battleState.error || 'unknown'}`);
                state.inCombat = false;
                return false;
            }

            applyBattleStateToHud(battleState);
            renderHud('In combat');

            const ended = Boolean(battleState?.match?.ended);
            if (ended) {
                const winner = String(battleState?.match?.winner_side || '');
                addLog(`Match ended. winner_side="${winner}"`);
                console.warn('battle ended state:', battleState);
                if (winner === 'ally') {
                    state.wins += 1;
                    addLog(`Battle ${matchId}: won`);
                    renderHud('You won');
                } else {
                    state.losses += 1;
                    addLog(`Battle ${matchId}: lost`);
                    renderHud('You lost');
                }
                break;
            }

            const canAct = Boolean(battleState?.viewer?.can_act);
            const myAlive = Boolean(battleState?.me?.alive);
            const meUserId = toNumber(
                battleState?.me?.user_id,
                toNumber((typeof USER_ID !== 'undefined' ? USER_ID : -1), -1)
            );
            const turnUserId = toNumber(battleState?.turn?.user_id, -2);
            const myTurn = meUserId > 0 ? (turnUserId === meUserId) : canAct;

            if (!canAct || !myAlive || !myTurn) {
                await sleep(350);
                continue;
            }

            const target = getLivingEnemyFromBattleState(battleState);
            if (!target || !target.key) {
                await sleep(350);
                continue;
            }

            const selected = chooseBattleSkill(profile, battleState);
            if (!selected || !Number.isFinite(selected.id)) {
                addLog('No usable skill for current tokens.');
                await sleep(420);
                continue;
            }

            addLog(`Using ${selected.name} (${state.tokens} tokens)`);
            const actionResult = await sendBattleAction(matchId, selected.id, String(target.key), battleState);

                        if (!actionResult.ok || actionResult.data?.ok === false) {
                const actionError = actionResult.data?.error || actionResult.error || 'unknown';
                addLog(`Action failed: ${actionError} | ${String(actionResult.raw || '').slice(0, 120)}`);
                console.warn('battle action debug:', { matchId, skill: selected, target, raw: actionResult.raw });
                state.actionFails = (state.actionFails || 0) + 1;
                if (state.actionFails >= 5) {
                    addLog('Too many failed actions, stopping.');
                    state.actionFails = 0;
                    state.inCombat = false;
                    return false;
                }
                await sleep(450);
                continue;
            }
            state.actionFails = 0;

            const actionState = actionResult.data || {};
            applyBattleStateToHud(actionState);
            renderHud('In combat');
            await sleep(ATTACK_COOLDOWN);
        }

        state.inCombat = false;
        return true;
    }

    async function doAttack(skill) {
        const response = await post(URLS.attack, `skill_id=${skill.skill_id}`, 'attack');

        if (!response.ok) {
            addLog(`Attack failed (${response.source}): ${response.error}`);
            console.debug('attack debug:', response.raw);
            return null;
        }

        return response.data;
    }

    function getMatchResultText(result) {
        const myName = result?.logs?.[1]?.USERNAME || 'Unknown';
        const enemyName = result?.logs?.[0]?.USERNAME || 'Unknown';
        const match = toNumber(result?.enemy_hp, 1) <= 0 ? 'won' : 'lost';
        return `${myName} vs ${enemyName} | ${match}`;
    }

    async function combatLoop() {
        if (state.currentMatchId) {
            return combatLoopBattleApi(state.currentMatchId);
        }

        state.inCombat = true;
        renderHud('In combat');

        const profile = getActiveProfile();
        if (state.profile === 'Cleric' && typeof COMBAT_PROFILES.Cleric.reset === 'function') {
            COMBAT_PROFILES.Cleric.reset();
        }

        let lastResult = null;
        while (true) {
            const context = {
                tokens: toNumber(lastResult?.attacker_tokens, 20),
                my_hp: toNumber(lastResult?.my_hp, 0),
                enemy_hp: toNumber(lastResult?.enemy_hp, 0)
            };

            const skill = profile.decideSkill(context);
            addLog(`Using ${skill.name}`);

            const result = await doAttack(skill);
            if (!result) {
                state.inCombat = false;
                renderHud('Attack error');
                return false;
            }

            lastResult = result;
            state.playerHp = toNumber(result.my_hp, '-');
            state.enemyHp = toNumber(result.enemy_hp, '-');
            state.tokens = toNumber(result.attacker_tokens, '-');
            state.coins = toNumber(result.coins, state.coins);

            renderHud('In combat');

            if (toNumber(result.ended, 0) === 1) {
                if (toNumber(result.enemy_hp, 1) <= 0) {
                    state.wins += 1;
                    addLog(getMatchResultText(result));
                    renderHud('You won');
                } else {
                    state.losses += 1;
                    addLog(getMatchResultText(result));
                    renderHud('You lost');
                }
                break;
            }

            await sleep(ATTACK_COOLDOWN);
        }

        state.inCombat = false;
        return true;
    }

    while (true) {
        if (!state.running) {
            await sleep(300);
            continue;
        }

        if (state.mode !== 'all' && state.fightsLeft <= 0) {
            state.running = false;
            state.stoppingAfterFight = false;
            addLog('Run completed.');
            renderHud('Completed');
            continue;
        }

        try {
            const foundEnemy = await startMatchmaking();
            if (!foundEnemy) {
                state.running = false;
                state.stoppingAfterFight = false;
                renderHud('Stopped');
                continue;
            }

            await sleep(1400);
            const finishedFight = await combatLoop();

            if (!finishedFight) {
                state.running = false;
                state.stoppingAfterFight = false;
                renderHud('Stopped');
                continue;
            }

            if (state.mode !== 'all') {
                state.fightsLeft -= 1;
            }

            if (state.stoppingAfterFight) {
                state.running = false;
                state.stoppingAfterFight = false;
                addLog('Stopped.');
                renderHud('Stopped');
                continue;
            }

            renderHud('Searching next');
            await sleep(BETWEEN_FIGHTS_DELAY);
        } catch (error) {
            console.error(error);
            addLog('Unexpected error, retrying in 3s.');
            renderHud('Error');
            await sleep(3000);
        }
    }
})();
