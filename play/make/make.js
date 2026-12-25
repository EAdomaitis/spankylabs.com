// spankylabs.com/play/make · AGPL-3.0
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const GUIDE = 'https://spankylabs.com/play/make/level-guide.md';
  const say = text => { $('said').textContent = text; };
  const idea = () => $('idea').value.trim();
  const ask = () => `Make me a level for the game Bipolar. This is what I want:\n\n${idea()}\n\n`;
  // Loaded early, because browsers only allow copying right after a click.
  let guide = '';
  fetch('level-guide.md').then(r => r.ok ? r.text() : '').then(t => { guide = t; }).catch(() => {});

  $('ideas').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    $('idea').value = b.textContent;
    $('idea').focus();
  });
  const ready = () => {
    if (idea()) return true;
    say('Describe your level first.');
    $('idea').focus();
    return false;
  };
  $('copy').addEventListener('click', async () => {
    if (!ready()) return;
    if (!guide) { say('The guide did not load. Reload the page and try again.'); return; }
    try {
      await navigator.clipboard.writeText(`${ask()}Follow this guide exactly, check every jump against its numbers, and answer with only the JSON.\n\n${guide}`);
      say('Copied. Paste it into a chat with your AI.');
    } catch { say('Your browser did not allow copying. Try Open in Claude.'); }
  });
  $('claude').addEventListener('click', () => {
    if (!ready()) return;
    const text = `${ask()}First read ${GUIDE} and follow it exactly. Check every jump against its numbers, and answer with only the JSON. If you cannot open that page, tell me, and I will paste the guide.`;
    // The guide goes on the clipboard too, for a chat that cannot open web pages.
    if (guide) navigator.clipboard?.writeText(guide).catch(() => {});
    window.open('https://claude.ai/new?q=' + encodeURIComponent(text), '_blank', 'noopener');
    say('Opened in a new tab. Press Send there. If Claude says it cannot open the guide, paste: the guide is on your clipboard.');
  });
})();
