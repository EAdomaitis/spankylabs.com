// spankylabs.com/play/make · AGPL-3.0
'use strict';
(() => {
  const $ = id => document.getElementById(id);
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
  const whole = () => `${ask()}Follow this guide exactly, check every jump against its numbers, and answer with the JSON in one code block, then the one line the guide asks for.\n\n${guide}`;
  const copied = async () => {
    if (!ready()) return false;
    if (!guide) { say('The guide did not load. Reload the page and try again.'); return false; }
    try { await navigator.clipboard.writeText(whole()); return true; }
    catch { say('Your browser did not allow copying. Allow it for this page, then try again.'); return false; }
  };
  // The game opens on the same site, so the level waits in this browser until the game picks it up.
  $('play').addEventListener('click', () => {
    const text = $('level').value, tell = t => { $('played').textContent = t; };
    const from = text.indexOf('{'), to = text.lastIndexOf('}');
    if (!text.trim()) { tell('Paste the text your AI wrote first.'); $('level').focus(); return; }
    let level = null;
    try { level = JSON.parse(text.slice(from, to + 1)); } catch {}
    if (!level || !Array.isArray(level.solids) || !Array.isArray(level.spawn)) {
      tell('That is not a whole level. Copy everything in the code block, from the first { to the last }. If it still fails, ask your AI to write it again.');
      return;
    }
    try { localStorage.setItem('bipolar-paste', JSON.stringify(level)); }
    catch { tell('Your browser did not allow this. In the game, pick Build, then Paste a level or a code.'); return; }
    location.href = '/play/game/index.html?paste=1';
  });
  $('copy').addEventListener('click', async () => {
    if (await copied()) say('Copied. Paste it into a chat with your AI, then send it.');
  });
  // Claude does not always open links it is given, so the guide is pasted in, never linked.
  $('claude').addEventListener('click', async () => {
    if (!await copied()) return;
    const keys = matchMedia('(pointer: coarse)').matches ? 'hold here and pick Paste' : /Mac/.test(navigator.platform) ? 'press Cmd+V' : 'press Ctrl+V';
    const tab = window.open('https://claude.ai/new?q=' + encodeURIComponent(`Build the Bipolar level described in the text I paste here. (To paste it, ${keys}. Then press Send.)\n\n`), '_blank');
    if (tab) tab.opener = null;
    say(tab ? 'Copied. In the Claude tab, paste, then press Send.' : 'Copied. Open claude.ai yourself, paste, then press Send.');
  });
})();
