// ==UserScript==
// @name         Webtoon Dark Mode
// @namespace    https://webtoons.com/
// @version      1.1.0
// @description  Dark mode for WEBTOON + arrow-key chapter navigation (← prev, → next).
// @match        https://www.webtoons.com/*
// @match        https://webtoons.com/*
// @match        https://m.webtoons.com/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const KEY = 'wt-dark-mode';
  const STYLE_ID = 'wt-dark-style';
  const BTN_ID = 'wt-dark-toggle';

  // Read/write saved preference (defaults to ON)
  const isOn = () => {
    try { return localStorage.getItem(KEY) !== '0'; } catch (e) { return true; }
  };
  const save = (v) => {
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {}
  };

  // Invert the whole page, then flip media back so images look normal.
  const CSS = `
    html.wt-dark {
      filter: invert(1) hue-rotate(180deg) !important;
      background: #fff !important; /* becomes near-black after invert */
    }
    html.wt-dark img,
    html.wt-dark video,
    html.wt-dark canvas,
    html.wt-dark picture,
    html.wt-dark svg image,
    html.wt-dark iframe,
    html.wt-dark [style*="background-image"] {
      filter: invert(1) hue-rotate(180deg) !important;
    }
    /* Don't double-flip an image sitting inside an already-flipped element */
    html.wt-dark [style*="background-image"] img,
    html.wt-dark picture img {
      filter: none !important;
    }
    /* Toggle button: counter-flip so it looks as styled */
    html.wt-dark #${BTN_ID} {
      filter: invert(1) hue-rotate(180deg) !important;
    }
    #${BTN_ID} {
      position: fixed;
      right: 16px;
      bottom: 16px;
      z-index: 2147483647;
      width: 42px;
      height: 42px;
      border-radius: 50%;
      border: 1px solid #555;
      background: #222;
      color: #fff;
      font-size: 20px;
      line-height: 1;
      cursor: pointer;
      box-shadow: 0 2px 8px rgba(0,0,0,.4);
      opacity: .75;
      transition: opacity .15s;
    }
    #${BTN_ID}:hover { opacity: 1; }
  `;

  function injectStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }

  function apply(on) {
    document.documentElement.classList.toggle('wt-dark', on);
    const btn = document.getElementById(BTN_ID);
    if (btn) {
      btn.textContent = on ? '☀' : '☾';
      btn.title = on ? 'Switch to light mode (Alt+D)' : 'Switch to dark mode (Alt+D)';
    }
  }

  function toggle() {
    const next = !document.documentElement.classList.contains('wt-dark');
    save(next);
    apply(next);
  }

  function addButton() {
    if (document.getElementById(BTN_ID) || !document.body) return;
    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.type = 'button';
    btn.addEventListener('click', toggle);
    document.body.appendChild(btn);
    apply(isOn());
  }

  // Run as early as possible to avoid a white flash
  injectStyle();
  apply(isOn());

  // Keyboard shortcut: Alt+D
  document.addEventListener('keydown', (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      toggle();
    }
  });

  // ---- Arrow keys: ← previous episode, → next episode ----
  const NAV = {
    next: {
      selectors: ['a._nextEpisode', 'a.pg_next', 'a[rel="next"]'],
      text: /next\s*(episode|ep\b|chapter)/i,
    },
    prev: {
      selectors: ['a._prevEpisode', 'a.pg_prev', 'a[rel="prev"]'],
      text: /(prev(ious)?|back)\s*(episode|ep\b|chapter)/i,
    },
  };

  const usable = (el) => {
    if (!el) return false;
    const href = el.getAttribute('href');
    if (!href || href === '#' || href.startsWith('javascript')) return false;
    if (el.classList.contains('off') || el.classList.contains('disabled')) return false;
    return true;
  };

  function findNav(dir) {
    const cfg = NAV[dir];
    for (const sel of cfg.selectors) {
      const el = document.querySelector(sel);
      if (usable(el)) return el;
    }
    // Fallback: look for a link whose text/title/aria-label says "Next Episode" etc.
    for (const el of document.querySelectorAll('a[href]')) {
      const label = `${el.textContent} ${el.title || ''} ${el.getAttribute('aria-label') || ''}`;
      if (cfg.text.test(label) && usable(el)) return el;
    }
    return null;
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;

    // Don't hijack arrows while typing (comments, search, etc.)
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;

    const link = findNav(e.key === 'ArrowRight' ? 'next' : 'prev');
    if (link) {
      e.preventDefault();
      link.click();
    }
  });

  // Add the floating button once the body exists
  if (document.body) addButton();
  else document.addEventListener('DOMContentLoaded', addButton);

  // Webtoon sometimes swaps content dynamically; keep the button around
  new MutationObserver(() => {
    if (!document.getElementById(BTN_ID)) addButton();
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
