// ==UserScript==
// @name         YT Speed Buttons + Quick Comment
// @namespace    yt-speed-quick-comment
// @version      1.0
// @description  Speed preset buttons, custom speed box, and a one-click auto-comment button for YouTube
// @match        https://www.youtube.com/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const SPEEDS = [1, 1.5, 1.75, 2, 2.25, 2.5, 3];
  const DEFAULT_COMMENT = 'Next part pls 🙏🔥';

  // ---------- helpers ----------
  const $ = (s, r = document) => r.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout = 10000, step = 200) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  const getVideo = () => $('video.html5-main-video') || $('video');
  const isWatchPage = () => location.pathname === '/watch';

  // ---------- speed ----------
  let currentSpeed = Number(GM_getValue('speed', 1)) || 1;

  function setSpeed(x) {
    x = Number(x);
    if (!x || x < 0.1 || x > 16) return;
    currentSpeed = x;
    GM_setValue('speed', x);
    const v = getVideo();
    if (v) v.playbackRate = x;
    refreshActive();
  }

  // YouTube resets speed on every new video, so re-apply it
  function reapplySpeed() {
    const v = getVideo();
    if (v && v.playbackRate !== currentSpeed) v.playbackRate = currentSpeed;
  }

  // ---------- comment ----------
  let busy = false;

  async function postComment() {
    if (busy) return;
    busy = true;
    const text = GM_getValue('comment', DEFAULT_COMMENT);
    setStatus('Opening comments…');

    try {
      // scroll to comments so YouTube lazy-loads them
      window.scrollBy({ top: 600, behavior: 'smooth' });
      const placeholder = await waitFor(() => {
        const c = $('ytd-comments#comments');
        if (c) c.scrollIntoView({ block: 'center' });
        return $('#simplebox-placeholder');
      }, 15000);
      if (!placeholder) throw new Error('Comment box not found (comments off?)');

      placeholder.click();

      const input = await waitFor(() => $('ytd-comment-simplebox-renderer #contenteditable-root'), 5000);
      if (!input) throw new Error('Comment input not found');

      input.focus();
      document.execCommand('insertText', false, text);
      input.dispatchEvent(new Event('input', { bubbles: true }));

      // wait for the submit button to become enabled
      const submit = await waitFor(() => {
        const b = $('ytd-comment-simplebox-renderer #submit-button button');
        return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' ? b : null;
      }, 5000);
      if (!submit) throw new Error('Submit button not ready');

      submit.click();
      setStatus('Posted ✅');
      await sleep(1500);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setStatus('❌ ' + e.message);
      console.error('[YT quick comment]', e);
    } finally {
      busy = false;
      setTimeout(() => setStatus(''), 4000);
    }
  }

  function editComment() {
    const cur = GM_getValue('comment', DEFAULT_COMMENT);
    const next = prompt('Your quick comment (emojis ok):', cur);
    if (next && next.trim()) {
      GM_setValue('comment', next.trim());
      commentBtn.title = next.trim();
    }
  }

  // ---------- UI (built with createElement because YouTube blocks innerHTML) ----------
  let wrap, panel, toggleBtn, statusEl, commentBtn;
  const speedBtns = new Map();

  function mk(tag, props = {}, css = '') {
    const el = document.createElement(tag);
    Object.assign(el, props);
    if (css) el.style.cssText = css;
    return el;
  }

  const BTN_CSS =
    'background:#272727;color:#fff;border:1px solid #444;border-radius:6px;' +
    'padding:4px 8px;font-size:13px;cursor:pointer;font-family:Roboto,Arial,sans-serif;';

  function refreshActive() {
    speedBtns.forEach((btn, s) => {
      const on = s === currentSpeed;
      btn.style.background = on ? '#cc0000' : '#272727';
      btn.style.borderColor = on ? '#ff4e45' : '#444';
    });
  }

  // ---------- auto skip ads ----------
  const SKIP_SELECTORS = [
    '.ytp-skip-ad-button',
    '.ytp-ad-skip-button',
    '.ytp-ad-skip-button-modern',
    '.ytp-skip-ad-button__text',
    'button.ytp-ad-skip-button-container',
  ];

  function skipAd() {
    for (const sel of SKIP_SELECTORS) {
      const el = $(sel);
      if (el && el.offsetParent !== null) {
        const btn = el.closest('button') || el;
        btn.click();
        return;
      }
    }
  }

  function setStatus(t) {
    if (statusEl) statusEl.textContent = t;
  }

  function buildPanel() {
    if (panel) return;

    panel = mk(
      'div',
      { id: 'ytsq-panel' },
      'background:rgba(15,15,15,.95);color:#fff;padding:8px;border-radius:10px;' +
        'display:' + (GM_getValue('open', false) ? 'flex' : 'none') + ';flex-direction:column;gap:6px;' +
        'box-shadow:0 2px 10px rgba(0,0,0,.5);width:240px;'
    );

    // speed row
    const row = mk('div', {}, 'display:flex;flex-wrap:wrap;gap:4px;');
    SPEEDS.forEach((s) => {
      const b = mk('button', { textContent: s + 'x' }, BTN_CSS);
      b.addEventListener('click', () => setSpeed(s));
      speedBtns.set(s, b);
      row.appendChild(b);
    });
    panel.appendChild(row);

    // custom speed
    const custom = mk('div', {}, 'display:flex;gap:4px;align-items:center;');
    const input = mk(
      'input',
      { type: 'number', step: '0.05', min: '0.1', max: '16', placeholder: 'custom x' },
      'width:80px;background:#121212;color:#fff;border:1px solid #444;border-radius:6px;padding:4px;font-size:13px;'
    );
    const apply = () => {
      setSpeed(input.value);
      input.blur();
    };
    input.addEventListener('keydown', (e) => {
      e.stopPropagation(); // don't trigger YouTube hotkeys while typing
      if (e.key === 'Enter') apply();
    });
    input.addEventListener('keyup', (e) => e.stopPropagation());
    input.addEventListener('keypress', (e) => e.stopPropagation());
    const setBtn = mk('button', { textContent: 'Set' }, BTN_CSS);
    setBtn.addEventListener('click', apply);
    custom.append(input, setBtn);
    panel.appendChild(custom);

    // comment row
    const cRow = mk('div', {}, 'display:flex;gap:4px;');
    commentBtn = mk(
      'button',
      { textContent: '💬 Quick comment', title: GM_getValue('comment', DEFAULT_COMMENT) },
      BTN_CSS + 'flex:1;'
    );
    commentBtn.addEventListener('click', postComment);
    const editBtn = mk('button', { textContent: '✏️', title: 'Edit comment text' }, BTN_CSS);
    editBtn.addEventListener('click', editComment);
    cRow.append(commentBtn, editBtn);
    panel.appendChild(cRow);

    statusEl = mk('div', {}, 'font-size:12px;min-height:14px;color:#aaa;');
    panel.appendChild(statusEl);

    // small toggle button that lives in the YouTube header, left of the search bar
    toggleBtn = mk(
      'button',
      { id: 'ytsq-toggle', textContent: '⚡', title: 'Speed & quick comment' },
      'flex:none;align-self:center;width:34px;height:34px;min-width:34px;border-radius:50%;' +
        'background:#cc0000;color:#fff;border:none;cursor:pointer;font-size:16px;margin-right:10px;'
    );
    toggleBtn.addEventListener('click', () => {
      const open = panel.style.display === 'none';
      panel.style.display = open ? 'flex' : 'none';
      GM_setValue('open', open);
      placePanel();
    });

    // the panel itself drops down under the button
    wrap = mk('div', { id: 'ytsq-wrap' }, 'position:fixed;top:56px;left:8px;z-index:99999;');
    wrap.appendChild(panel);
    document.body.appendChild(wrap);
    refreshActive();
    attachToggle();
  }

  async function attachToggle() {
    const center = await waitFor(() => $('ytd-masthead #center'), 15000);
    if (center) {
      center.insertBefore(toggleBtn, center.firstChild);
    } else {
      // fallback if the header can't be found: fixed top-right
      toggleBtn.style.cssText += ';position:fixed;top:12px;right:120px;z-index:99999;';
      document.body.appendChild(toggleBtn);
    }
    placePanel();
  }

  function placePanel() {
    if (!wrap || !toggleBtn || !toggleBtn.isConnected) return;
    const r = toggleBtn.getBoundingClientRect();
    if (!r.width) return;
    wrap.style.top = r.bottom + 6 + 'px';
    wrap.style.left = Math.max(8, Math.min(r.left, window.innerWidth - 250)) + 'px';
  }

  function updateVisibility() {
    placePanel();
  }

  // ---------- keyboard shortcuts ----------
  // Shift+.  -> speed +0.1  (replaces YouTube's own +0.25)
  // Shift+,  -> speed -0.1  (replaces YouTube's own -0.25)
  // Alt+C    -> quick comment
  let toastEl, toastTimer;
  function toast(msg) {
    if (!toastEl) {
      toastEl = mk(
        'div',
        {},
        'position:fixed;bottom:90px;left:50%;transform:translateX(-50%);z-index:99999;' +
          'background:rgba(0,0,0,.85);color:#fff;padding:8px 16px;border-radius:8px;' +
          'font-size:16px;font-family:Roboto,Arial,sans-serif;pointer-events:none;'
      );
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.style.display = 'block';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.style.display = 'none'), 1200);
  }

  function nudgeSpeed(delta) {
    const next = Math.min(16, Math.max(0.1, Math.round((currentSpeed + delta) * 100) / 100));
    setSpeed(next);
    toast('Speed: ' + next + 'x');
  }

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.ctrlKey || e.metaKey) return;

      // don't fire while typing in a text field
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;

      // swallow the key so YouTube's own handler never sees it
      const block = () => {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      };

      // e.code is used because Shift changes e.key on many keyboards
      if (e.shiftKey && !e.altKey && e.code === 'Period') {
        block();
        nudgeSpeed(0.1);
      } else if (e.shiftKey && !e.altKey && e.code === 'Comma') {
        block();
        nudgeSpeed(-0.1);
      } else if (e.altKey && !e.shiftKey && e.code === 'KeyC') {
        block();
        toast('Posting comment…');
        postComment();
      }
    },
    true
  );

  // ---------- init ----------
  buildPanel();
  updateVisibility();

  // YouTube is a single-page app: react to navigation
  window.addEventListener('yt-navigate-finish', () => {
    updateVisibility();
    setTimeout(reapplySpeed, 500);
  });

  // keep speed applied when a new video loads
  document.addEventListener('loadedmetadata', reapplySpeed, true);
  window.addEventListener('resize', placePanel);
  setInterval(skipAd, 500); // press "Skip ad" as soon as it appears
  setInterval(() => {
    reapplySpeed();
    // if YouTube redraws the header and drops our button, put it back
    if (toggleBtn && !toggleBtn.isConnected) attachToggle();
    else placePanel();
  }, 2000);
})();
