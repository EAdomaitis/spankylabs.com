// spankylabs.com visit counter · AGPL-3.0
// Counts one visit per page per browser session, by source (?ref=tiktok). Sends no personal data.
'use strict';
window.slTrack = (() => {
  const ok = s => /^[a-z0-9_-]{1,24}$/.test(s);
  let ref = (new URLSearchParams(location.search).get('ref') || '').toLowerCase();
  try {
    if (ok(ref)) localStorage.setItem('sl_ref', JSON.stringify({ ref, t: Date.now() }));
    else {
      const s = JSON.parse(localStorage.getItem('sl_ref') || 'null');
      ref = s && ok(s.ref) && Date.now() - s.t < 30 * 864e5 ? s.ref : 'direct';
    }
  } catch { if (!ok(ref)) ref = 'direct'; }
  let cfgP = null;
  const cfg = () => cfgP || (cfgP = fetch('/config.json', { cache: 'no-store' }).then(r => r.json()));
  return async function send(event) {
    try {
      const key = 'sl_sent_' + event;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      const c = await cfg();
      if (location.hostname !== 'spankylabs.com') { console.info('[track] would count', ref, event); return; }
      fetch(c.url + '/rest/v1/rpc/log_visit', {
        method: 'POST', keepalive: true,
        headers: { 'Content-Type': 'application/json', apikey: c.anonKey },
        body: JSON.stringify({ p_ref: ref, p_event: event })
      }).catch(() => {});
    } catch {}
  };
})();
