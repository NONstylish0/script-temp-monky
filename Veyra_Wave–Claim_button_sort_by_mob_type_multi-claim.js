// ==UserScript==
// @name         Veyra Wave – Claim button, sort by mob type, multi-claim
// @namespace    veyra-wave-claim
// @version      1.1
// @description  Adds a Claim button on every dead mob (right after Loot), a sort/filter by mob type, and "Claim selected" for claiming many at once.
// @match        https://veyragame.com/active_wave.php*
// @grant        none
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const LOOT_URL = 'loot.php';   // same endpoint the "🎁 Claim Loot" button on battle.php uses
  const DELAY_MS = 200;          // pause between claims (same as the game's own batch loot)

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  function getUserId() {
    try { if (typeof USER_ID !== 'undefined' && USER_ID) return String(USER_ID); } catch (_) {}
    try { if (window.expPotionSettings && window.expPotionSettings.userId) return String(window.expPotionSettings.userId); } catch (_) {}
    return '';
  }

  // ---------- styles ----------
  const css = document.createElement('style');
  css.textContent = `
    .vc-claim-btn{background:linear-gradient(90deg,#34d058,#28a745);border:1px solid #2f9e44;color:#fff;font-weight:700;
      padding:10px 14px;border-radius:6px;margin-top:8px;cursor:pointer;font-size:14px}
    .vc-claim-btn:hover{filter:brightness(1.12)}
    .vc-claim-btn:disabled{opacity:.55;cursor:default;filter:none}
    .vc-claim-btn.done{background:#2b2d44;border-color:#3b3e5e;color:#9aa0be}
    .vc-claim-btn.fail{background:#7a2a2a;border-color:#c0392b}
    .vc-row{display:flex;justify-content:center;gap:8px;flex-wrap:wrap;align-items:center}
    .vc-pick{display:flex;justify-content:center;align-items:center;gap:6px;margin:6px 0 0;font-size:13px;color:#cfd3ee;cursor:pointer}
    .vc-card-selected{outline:2px solid #34d058;outline-offset:-2px}
    .monster-card.vc-typehide{display:none !important}
    #vcPanel{max-width:900px;margin:0 auto 18px;background:#1A1B25;border:1px solid #232437;border-radius:14px;
      box-shadow:0 8px 20px rgba(0,0,0,.6);padding:14px 16px;color:#e6e9ff;font-size:13px;display:flex;flex-direction:column;gap:10px}
    #vcPanel .vc-top{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
    #vcPanel .vc-title{font-weight:900;color:#FFD369;margin-right:6px}
    #vcPanel select{background:#222436;color:#e6e9ff;border:1px solid #2b2d44;border-radius:8px;padding:7px 10px;font-size:13px}
    #vcPanel .vc-btn{background:#333;color:#fff;border:1px solid #2b2d44;border-radius:8px;padding:8px 12px;font-size:13px;cursor:pointer}
    #vcPanel .vc-btn:hover{background:#444}
    #vcPanel .vc-btn.primary{background:linear-gradient(90deg,#34d058,#28a745);border-color:#2f9e44;font-weight:700}
    #vcPanel .vc-btn:disabled{opacity:.55;cursor:default}
    #vcStatus{color:#9aa0be;font-size:12px;min-height:16px}
    #vcCount{color:#FFD369;font-weight:700}
  `;
  document.head.appendChild(css);

  // ---------- helpers ----------
  const deadCards = () => $$('.monster-card[data-dead="1"]');
  const claimable = (c) => c.getAttribute('data-eligible') === '1' && !c.dataset.vcDone;
  const typeOf = (c) => (c.getAttribute('data-name') || '').trim();
  const prettyType = (n) => n.replace(/\b\w/g, (m) => m.toUpperCase());
  // a card is "shown" if the page is showing it AND our type filter isn't hiding it
  const isShown = (c) => getComputedStyle(c).display !== 'none' && c.dataset.vcHidden !== '1';
  // true only when the page is in "Show unclaimed kills" mode (dead cards visible)
  const unclaimedModeOn = () => deadCards().some((c) => getComputedStyle(c).display !== 'none');
  function syncPanel() {
    const on = unclaimedModeOn();
    panel.style.display = on ? 'flex' : 'none';
    return on;
  }

  async function claimOne(monsterId) {
    const fd = new FormData();
    fd.append('monster_id', monsterId);
    const uid = getUserId();
    if (uid) fd.append('user_id', uid);
    const res = await fetch(LOOT_URL, { method: 'POST', body: fd, credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    const ok = !!(data && data.status === 'success');
    return {
      ok,
      items: ok && Array.isArray(data.items) ? data.items : [],
      exp: ok ? (data.rewards && data.rewards.exp) || 0 : 0,
      gold: ok ? (data.rewards && data.rewards.gold) || 0 : 0,
      note: ok ? (data.note || '') : ((data && data.message) || 'Failed')
    };
  }

  function markCard(card, state, label) {
    const btn = $('.vc-claim-btn', card);
    if (state === 'done') {
      card.dataset.vcDone = '1';
      card.setAttribute('data-eligible', '0');
      const pick = $('.vc-pick-input', card); if (pick) { pick.checked = false; pick.disabled = true; }
      card.classList.remove('vc-card-selected');
    }
    if (btn) {
      btn.classList.remove('done', 'fail');
      if (state === 'done') { btn.classList.add('done'); btn.disabled = true; }
      if (state === 'fail') { btn.classList.add('fail'); btn.disabled = false; }
      if (state === 'busy') btn.disabled = true;
      if (state === 'idle') btn.disabled = false;
      btn.textContent = label;
    }
  }

  function showResult(summary, items, notes) {
    if (typeof window.openBatchLootModal === 'function') {
      window.openBatchLootModal(summary, items, notes);
    } else {
      alert(`Claimed ${summary.success}/${summary.processed}  (failed ${summary.fail})`);
    }
  }

  // ---------- per-card UI ----------
  function decorateCard(card) {
    if (card.dataset.vcInit) return;
    card.dataset.vcInit = '1';

    const lootLink = $('a[href*="battle.php?id="]', card);
    const id = card.getAttribute('data-monster-id');
    if (!id) return;

    const claimBtn = document.createElement('button');
    claimBtn.type = 'button';
    claimBtn.className = 'vc-claim-btn';
    claimBtn.textContent = '🎁 Claim';
    if (!claimable(card)) { claimBtn.disabled = true; claimBtn.classList.add('done'); claimBtn.textContent = '—'; }

    claimBtn.addEventListener('click', async () => {
      markCard(card, 'busy', '⏳ …');
      try {
        const r = await claimOne(id);
        if (r.ok) {
          markCard(card, 'done', '✅ Claimed');
          showResult({ processed: 1, success: 1, fail: 0, exp: r.exp, gold: r.gold }, r.items, r.note ? [r.note] : []);
        } else {
          markCard(card, 'fail', '⚠ Retry');
          showResult({ processed: 1, success: 0, fail: 1, exp: 0, gold: 0 }, [], [r.note]);
        }
      } catch (e) {
        markCard(card, 'fail', '⚠ Retry');
      }
      updateCount();
    });

    // put Loot link + Claim button side by side, claim right after loot
    const row = document.createElement('div');
    row.className = 'vc-row';
    if (lootLink) { lootLink.parentNode.insertBefore(row, lootLink); row.appendChild(lootLink); }
    else { const t = $('.death-timer', card); card.insertBefore(row, t || null); }
    row.appendChild(claimBtn);

    // checkbox for multi-claim
    if (claimable(card)) {
      const lab = document.createElement('label');
      lab.className = 'vc-pick';
      lab.innerHTML = '<input type="checkbox" class="vc-pick-input"> <span>Select to claim</span>';
      lab.firstElementChild.addEventListener('change', (e) => {
        card.classList.toggle('vc-card-selected', e.target.checked);
        updateCount();
      });
      row.after(lab);
    }
  }

  // ---------- top panel ----------
  const panel = document.createElement('div');
  panel.id = 'vcPanel';
  panel.innerHTML = `
    <div class="vc-top">
      <span class="vc-title">🎁 Multi Claim</span>
      <select id="vcSort" title="Sort dead mobs">
        <option value="default">Sort: default</option>
        <option value="type-asc">Sort: mob type A → Z</option>
        <option value="type-desc">Sort: mob type Z → A</option>
        <option value="dmg-desc">Sort: my damage (high → low)</option>
        <option value="boss">Sort: bosses first</option>
      </select>
      <select id="vcType" title="Show only one mob type"><option value="">All mob types</option></select>
    </div>
    <div class="vc-top">
      <button class="vc-btn" id="vcSelVisible" type="button">✅ Select visible</button>
      <button class="vc-btn" id="vcClear" type="button">🧹 Clear</button>
      <button class="vc-btn primary" id="vcClaimSel" type="button">🎁 Claim selected (<span id="vcCount">0</span>)</button>
    </div>
    <div id="vcStatus"></div>`;

  function mountPanel() {
    const container = $('.monster-container');
    if (!container) return false;
    container.parentNode.insertBefore(panel, container);
    return true;
  }

  function buildTypeOptions() {
    const sel = $('#vcType', panel);
    const types = Array.from(new Set(deadCards().map(typeOf).filter(Boolean))).sort();
    types.forEach((t) => {
      const o = document.createElement('option');
      o.value = t;
      const n = deadCards().filter((c) => typeOf(c) === t && claimable(c)).length;
      o.textContent = `${prettyType(t)} (${n})`;
      sel.appendChild(o);
    });
  }

  function applySortFilter() {
    const mode = $('#vcSort', panel).value;
    const type = $('#vcType', panel).value;
    const cards = deadCards();

    cards.forEach((c) => {
      const hide = !!type && typeOf(c) !== type;
      c.dataset.vcHidden = hide ? '1' : '0';
      c.classList.toggle('vc-typehide', hide); // never touches the page's own display rule
    });

    const orig = new Map(cards.map((c, i) => [c, i]));
    const arr = cards.slice();
    const dmg = (c) => Number(c.getAttribute('data-userdmg') || 0);
    const boss = (c) => (c.getAttribute('data-boss') === '1' ? 0 : 1);
    arr.sort((a, b) => {
      let r = 0;
      if (mode === 'type-asc') r = typeOf(a).localeCompare(typeOf(b));
      else if (mode === 'type-desc') r = typeOf(b).localeCompare(typeOf(a));
      else if (mode === 'dmg-desc') r = dmg(b) - dmg(a);
      else if (mode === 'boss') r = boss(a) - boss(b) || typeOf(a).localeCompare(typeOf(b));
      return r || orig.get(a) - orig.get(b);
    });
    // CSS grid "order" keeps the section title and everything else untouched
    arr.forEach((c, i) => { c.style.order = mode === 'default' ? '' : String(i + 1); });
    updateCount();
  }

  const picked = () => deadCards().filter((c) => isShown(c) && claimable(c) && $('.vc-pick-input', c) && $('.vc-pick-input', c).checked);

  function updateCount() {
    const el = $('#vcCount', panel);
    if (el) el.textContent = String(picked().length);
  }

  function setBusy(b) {
    ['vcSelVisible', 'vcClear', 'vcClaimSel'].forEach((id) => { const e = $('#' + id, panel); if (e) e.disabled = b; });
  }

  async function claimSelected() {
    const targets = picked();
    const status = $('#vcStatus', panel);
    if (!targets.length) { status.textContent = 'Nothing selected.'; return; }
    setBusy(true);

    let ok = 0, fail = 0, exp = 0, gold = 0;
    const items = [], notes = [];
    for (let i = 0; i < targets.length; i++) {
      const card = targets[i];
      status.textContent = `Claiming ${i + 1}/${targets.length}… (success: ${ok}, failed: ${fail})`;
      markCard(card, 'busy', '⏳ …');
      try {
        const r = await claimOne(card.getAttribute('data-monster-id'));
        if (r.ok) {
          ok++; exp += r.exp; gold += r.gold;
          if (r.items.length) items.push(...r.items); else if (r.note) notes.push(r.note);
          markCard(card, 'done', '✅ Claimed');
        } else {
          fail++; if (r.note) notes.push(r.note);
          markCard(card, 'fail', '⚠ Retry');
        }
      } catch (_) {
        fail++; notes.push('Server error');
        markCard(card, 'fail', '⚠ Retry');
      }
      await new Promise((r) => setTimeout(r, DELAY_MS));
    }
    status.textContent = `Done. Claimed ${ok}, failed ${fail}.`;
    setBusy(false);
    updateCount();
    showResult({ processed: targets.length, success: ok, fail, exp, gold }, items, notes);
  }

  // ---------- init ----------
  function init() {
    if (!mountPanel()) return;
    deadCards().forEach(decorateCard);
    buildTypeOptions();
    if (!syncPanel()) return; // not in "Show unclaimed kills" mode: keep the panel hidden

    $('#vcSort', panel).addEventListener('change', applySortFilter);
    $('#vcType', panel).addEventListener('change', applySortFilter);
    $('#vcSelVisible', panel).addEventListener('click', () => {
      deadCards().filter((c) => isShown(c) && claimable(c)).forEach((c) => {
        const cb = $('.vc-pick-input', c);
        if (cb) { cb.checked = true; c.classList.add('vc-card-selected'); }
      });
      updateCount();
    });
    $('#vcClear', panel).addEventListener('click', () => {
      deadCards().forEach((c) => {
        const cb = $('.vc-pick-input', c);
        if (cb) { cb.checked = false; c.classList.remove('vc-card-selected'); }
      });
      updateCount();
    });
    $('#vcClaimSel', panel).addEventListener('click', claimSelected);
    updateCount();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
