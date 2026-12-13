// ==UserScript==
// @name         YouTube Audio Only
// @namespace    js-extention
// @version      1.0
// @description  When enabled, the browser never requests the video stream on YouTube, only audio.
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @match        https://music.youtube.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        unsafeWindow
// ==/UserScript==

(function () {
  'use strict';

  const KEY = 'audioOnlyEnabled';
  const enabled = GM_getValue(KEY, true);

  // Menu toggle. MSE is set up at page load, so a reload is required.
  GM_registerMenuCommand(
    'Audio-only: ' + (enabled ? 'ON (click to turn OFF)' : 'OFF (click to turn ON)'),
    () => {
      GM_setValue(KEY, !enabled);
      location.reload();
    }
  );

  if (!enabled) return;

  const win = unsafeWindow;
  const MS = win.MediaSource;
  if (!MS || !MS.prototype.addSourceBuffer) return;

  const origAdd = MS.prototype.addSourceBuffer;

  // A fake SourceBuffer for the video track. It accepts everything and
  // downloads nothing. It reports "fully buffered" so the player doesn't
  // keep asking for more video segments.
  function makeFakeVideoBuffer(mediaSource) {
    const target = new EventTarget();
    const fakeRanges = () => {
      const end = isFinite(mediaSource.duration) && mediaSource.duration > 0
        ? mediaSource.duration
        : 86400;
      return {
        length: 1,
        start: () => 0,
        end: () => end,
      };
    };
    const fire = (name) => setTimeout(() => target.dispatchEvent(new Event(name)), 0);

    const fake = {
      addEventListener: target.addEventListener.bind(target),
      removeEventListener: target.removeEventListener.bind(target),
      dispatchEvent: target.dispatchEvent.bind(target),
      updating: false,
      mode: 'segments',
      timestampOffset: 0,
      appendWindowStart: 0,
      appendWindowEnd: Infinity,
      audioTracks: [],
      videoTracks: [],
      textTracks: [],
      get buffered() { return fakeRanges(); },
      appendBuffer() { fire('updatestart'); fire('update'); fire('updateend'); },
      remove() { fire('updatestart'); fire('update'); fire('updateend'); },
      abort() {},
      changeType() {},
      onupdate: null,
      onupdateend: null,
      onupdatestart: null,
      onerror: null,
      onabort: null,
    };
    return fake;
  }

  MS.prototype.addSourceBuffer = function (mime) {
    if (typeof mime === 'string' && mime.startsWith('video/')) {
      return makeFakeVideoBuffer(this);
    }
    return origAdd.apply(this, arguments);
  };

  console.log('[YT Audio Only] active: video source buffers are stubbed.');
})();
