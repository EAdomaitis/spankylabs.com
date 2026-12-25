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
  let frame = null;
  // On phones and tablets the game gets the whole screen, on its own page. In the box it would be tiny or cut off.
  const touch = matchMedia('(hover: none) and (pointer: coarse)').matches;
  if (touch) $('tip').textContent = 'Hold your phone sideways to play.';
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
