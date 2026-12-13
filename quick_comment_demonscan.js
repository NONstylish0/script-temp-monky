// ==UserScript==
// @name         Demonicscans Quick Comment
// @namespace    demonicscans-quick-comment
// @version      1.0
// @description  Floating quick-comment button and Alt+C shortcut for demonicscans.org chapters
// @match        https://demonicscans.org/*
// @match        https://*.demonicscans.org/*
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(function () {
  'use strict';

  const DEFAULT_COMMENT =
    'Next chapter pls 🙏🔥 Good work to the team, thank you for the chapter! 💖';
  const KEY = 'dc_comment';

  const $ = (s, r = document) => r.querySelector(s);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function waitFor(fn, timeout = 8000, step = 200) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      const v = fn();
      if (v) return v;
      await sleep(step);
    }
    return null;
  }

  function mk(tag, props = {}, css = '') {
    const el = document.createElement(tag);
    Object.assign(el, props);
    if (css) el.style.cssText = css;
    return el;
  }

  const BTN_CSS =
    'background:#1f1f1f;color:#fff;border:1px solid #555;border-radius:8px;' +
    'padding:6px 10px;font-size:13px;cursor:pointer;font-family:Arial,sans-serif;';

  // ---------- status bubble ----------
  let statusEl, statusTimer;
  function setStatus(msg) {
    if (!statusEl) {
      statusEl = mk(
        'div',
        {},
        'position:fixed;bottom:70px;right:16px;z-index:99999;background:rgba(0,0,0,.85);' +
          'color:#fff;padding:6px 12px;border-radius:8px;font-size:13px;font-family:Arial,sans-serif;' +
          'pointer-events:none;display:none;max-width:280px;'
      );
      document.body.appendChild(statusEl);
    }
    statusEl.textContent = msg;
    statusEl.style.display = 'block';
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (statusEl.style.display = 'none'), 3500);
  }

  // ---------- posting ----------
  let busy = false;

  function findInput() {
    return (
      $('textarea[id^="cw-input"]') ||
      $('textarea[placeholder*="What did you think"]')
    );
  }

  function findSubmit() {
    return $('button.cw-submit') || $('button[type="submit"][class*="submit"]');
  }

  // Set the value in a way that frameworks (React/Vue) notice
  function setNativeValue(el, value) {
    const proto = Object.getPrototypeOf(el);
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  async function postComment() {
    if (busy) return;
    busy = true;
    const text = GM_getValue(KEY, DEFAULT_COMMENT).slice(0, 500); // site limit is 500
    setStatus('Posting comment…');

    try {
      const input = await waitFor(findInput, 6000);
      if (!input) {
        throw new Error('No comment box here. Open a chapter page and make sure you are logged in.');
      }

      input.scrollIntoView({ block: 'center' });
      input.focus();
      setNativeValue(input, text);

      await sleep(400);

      const submit = await waitFor(() => {
        const b = findSubmit();
        return b && !b.disabled ? b : null;
      }, 5000);
      if (!submit) {
        throw new Error('Could not find the Post button. Are you logged in?');
      }

      submit.click();
      setStatus('Comment posted ✅');
    } catch (e) {
      setStatus('❌ ' + e.message);
      console.error('[Demonicscans quick comment]', e);
    } finally {
      busy = false;
    }
  }

  function editComment() {
    const cur = GM_getValue(KEY, DEFAULT_COMMENT);
    const next = prompt('Your quick comment (emojis ok, max 500 characters):', cur);
    if (next && next.trim()) {
      GM_setValue(KEY, next.trim().slice(0, 500));
      setStatus('Comment text saved ✅');
    }
  }

  // ---------- floating buttons ----------
  const wrap = mk(
    'div',
    { id: 'dc-qc-wrap' },
    'position:fixed;bottom:16px;right:16px;z-index:99999;display:flex;gap:6px;'
  );

  const commentBtn = mk(
    'button',
    { textContent: '💬 Quick comment', title: 'Post your quick comment (Alt+C)' },
    BTN_CSS + 'background:#8b0000;border-color:#b22222;'
  );
  commentBtn.addEventListener('click', postComment);

  const editBtn = mk('button', { textContent: '✏️', title: 'Edit comment text' }, BTN_CSS);
  editBtn.addEventListener('click', editComment);

  wrap.append(commentBtn, editBtn);
  document.body.appendChild(wrap);

  // ---------- Alt + C shortcut ----------
  window.addEventListener(
    'keydown',
    (e) => {
      if (!e.altKey || e.shiftKey || e.ctrlKey || e.metaKey || e.code !== 'KeyC') return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      e.stopPropagation();
      postComment();
    },
    true
  );
})();
