// spankylabs.com/play · AGPL-3.0
'use strict';
(async () => {
  const $ = id => document.getElementById(id);
  window.slTrack && window.slTrack('play');
  let game = '';
  try {
    const cfg = await (await fetch('/config.json', { cache: 'no-store' })).json();
    // Same-site path only, like /play/game/index.html
    if (typeof cfg.game === 'string' && /^\/[a-zA-Z0-9_\/.-]+$/.test(cfg.game) && !cfg.game.includes('..')) game = cfg.game;
  } catch {}
  if (!game) { $('start').hidden = true; $('soon').hidden = false; return; }
  // A shared level opens by itself: /play/?level=K7M4XQP2D
  const code = (new URLSearchParams(location.search).get('level') || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (/^[2-9A-HJKLMNP-Z]{9}$/.test(code)) {
    game += '?level=' + code;
    $('go').textContent = '▶ Play this level';
  }
  if (new URLSearchParams(location.search).get('signed') === 'in') $('go').textContent = '▶ Keep playing';
  let frame = null;
  // On phones and tablets the game gets the whole screen, on its own page. In the box it would be tiny or cut off.
  const touch = matchMedia('(pointer: coarse)').matches;
  const page = document.documentElement;
  // iPhones do not let a page hide the browser's bars, but a game on the home screen opens without them.
  if (touch) $('tip').textContent = page.requestFullscreen || page.webkitRequestFullscreen ? 'Hold your phone sideways to play.'
    : 'Hold your phone sideways to play. For full screen on iPhone: start the game, tap Share, then Add to Home Screen, and open it from there.';
  $('go').addEventListener('click', () => {
    if (touch) {
      window.slTrack && window.slTrack('game_start');
      location.href = game;
      return;
    }
    frame = document.createElement('iframe');
    frame.src = game;
    frame.title = 'Bipolar';
    frame.allow = 'fullscreen; autoplay; gamepad';
    $('start').replaceWith(frame);
    $('bar').hidden = false;
    frame.focus();
    window.slTrack && window.slTrack('game_start');
  });
  $('fs').addEventListener('click', () => {
    const el = $('stage');
    (el.requestFullscreen || el.webkitRequestFullscreen || (() => {})).call(el);
    frame && frame.focus();
  });
})();
