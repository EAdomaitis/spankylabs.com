// spankylabs.com · AGPL-3.0 · see LICENSE and BRAND.md
'use strict';
(() => {
  // Never run inside someone else's frame (clickjacking).
  if (window.top !== window.self) { window.top.location = window.self.location.href; return; }

  // Circuit-board traces around the page, like the video.
  const svg = document.getElementById('circuit');
  function drawCircuit() {
    const w = innerWidth, h = innerHeight;
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const dirs = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
    let out = '';
    const n = Math.round(w * h / 9000);
    for (let i = 0; i < n; i++) {
      let x = Math.round(rnd() * w / 30) * 30, y = Math.round(rnd() * h / 30) * 30;
      let d = `M${x} ${y}`;
      const k = 2 + Math.floor(rnd() * 4);
      for (let j = 0; j < k; j++) { const [dx, dy] = dirs[Math.floor(rnd() * 8)]; const l = 40 + Math.floor(rnd() * 9) * 20; x += dx * l; y += dy * l; d += ` L${x} ${y}`; }
      const wdt = [1.5, 1.5, 2, 3][Math.floor(rnd() * 4)];
      out += `<path d="${d}" fill="none" stroke="#5c5c5c" stroke-width="${wdt}" stroke-linejoin="round"/>`;
      out += rnd() < .5 ? `<circle cx="${x}" cy="${y}" r="5" fill="none" stroke="#7a7a7a" stroke-width="2"/>` : `<rect x="${x - 5}" y="${y - 5}" width="10" height="10" fill="#7a7a7a"/>`;
    }
    svg.innerHTML = out;
  }
  drawCircuit();
  new ResizeObserver(drawCircuit).observe(document.documentElement);

  const Y = 2026;   // the one and only posting window
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Only real https links, never javascript:, data: or look-alike tricks.
  const safe = u => { try { const x = new URL(u || ''); return x.protocol === 'https:' && !x.username && !x.password ? x.href : ''; } catch { return ''; } };
  const DUE = Date.UTC(Y + 1, 0, 1, 6);   // midnight Dec 31 -> Jan 1, US Central
  const open = () => Date.now() < DUE;
  const REASONS = [['scam', 'Scam or fake project'], ['hate', 'Hate or harassment'], ['illegal', 'Illegal or harmful'], ['sexual', 'Sexual content'], ['private-info', "Someone's private info"], ['malware', 'Malware or phishing link'], ['spam', 'Spam'], ['other', 'Something else']];
  let sb = null, me = null, list = [], mine = [];

  function tick() {
    const ms = Math.max(0, DUE - Date.now());
    $('cd-d').textContent = Math.floor(ms / 864e5); $('cd-h').textContent = Math.floor(ms / 36e5) % 24; $('cd-m').textContent = Math.floor(ms / 6e4) % 60;
    if (!open()) {
      $('due').textContent = "Posting closed for good on December 31, 2026. Humanity's Best Ideas is now a permanent record. Voting stays open indefinitely.";
      for (const f of ['form', 'signin']) for (const el of $(f).elements) el.disabled = true;
      $('f-status').textContent = 'Posting closed for good at midnight on December 31, 2026.';
    }
  }

  function render() {
    if (!sb) { $('list').innerHTML = '<div class="frame empty"><b>The ideas are offline</b>Try again in a minute.</div>'; return; }
    if (!list.length) { $('list').innerHTML = '<div class="frame empty"><b>No ideas yet</b>Be the first. <a href="#post">Post your one thing</a>.</div>'; return; }
    const ext = 'target="_blank" rel="noopener noreferrer nofollow ugc"';
    $('list').innerHTML = list.map((p, i) => {
      const self = me && p.user_id === me.id, on = mine.includes(p.user_id);
      const link = safe(p.link), src = safe(p.source);
      return `<article class="post frame" data-u="${esc(p.user_id)}"><div class="rank">${i + 1}</div><div>
        <h3>${esc(p.title)}</h3><p class="by">by ${esc(p.name)}</p>
        <p>${esc(p.what)}</p><p class="helps">Helps: ${esc(p.helps)}</p>
        <div class="links">${link ? `<a href="${esc(link)}" ${ext}>Try it</a>` : ''}${src ? `<a href="${esc(src)}" ${ext}>Full plan</a>` : ''}${self ? '' : '<button class="report" type="button">Report</button>'}</div>
        <div class="rep" hidden></div>
      </div><div class="back"><div class="count">${p.votes || 0}<small>${p.votes === 1 ? 'vote' : 'votes'} · ${p.backers || 0} ${p.backers === 1 ? 'backer' : 'backers'}</small></div>
        <button class="give cut${on ? ' on' : ''}" disabled title="Voting opens soon">${self ? 'Your idea' : on ? 'Backed ✓' : 'Vote soon'}</button></div></article>`;
    }).join('');
  }

  // Report: sign in first, pick a reason, send once.
  $('list').addEventListener('click', async e => {
    const btn = e.target.closest('.report, .rep-send, .rep-cancel'); if (!btn) return;
    const card = btn.closest('.post'), box = card.querySelector('.rep'), owner = card.dataset.u;
    if (btn.classList.contains('rep-cancel')) { box.hidden = true; box.innerHTML = ''; return; }
    if (btn.classList.contains('report')) {
      if (!me) { box.hidden = false; box.textContent = 'Sign in with Google (top right) to report a post.'; return; }
      box.hidden = false;
      box.innerHTML = `<select aria-label="Why are you reporting this?"><option value="">Why?</option>${REASONS.map(([v, t]) => `<option value="${v}">${esc(t)}</option>`).join('')}</select>
        <button class="give cut rep-send" type="button">Send report</button><button class="report rep-cancel" type="button">Cancel</button>`;
      return;
    }
    const reason = box.querySelector('select').value;
    if (!reason) { box.querySelector('select').focus(); return; }
    btn.disabled = true;
    const { error } = await sb.from('reports').insert({ post_user: owner, year: Y, reason });
    box.textContent = !error ? 'Thanks. We review every report, and posts with several reports are hidden until reviewed.'
      : error.code === '23505' ? 'You already reported this post. Thanks.'
      : /too many/.test(error.message || '') ? 'You have sent a lot of reports today. Try again tomorrow.'
      : 'That report did not send. Try again.';
  });

  async function load() {
    const { data, error } = await sb.from('harbor').select('*').eq('year', Y).order('votes', { ascending: false }).order('created_at').limit(100);
    if (error) { $('list').innerHTML = '<div class="frame empty"><b>The ideas are slow to load</b>Refresh in a moment.</div>'; return; }
    list = data || [];
    if (me) { const v = await sb.from('votes').select('post_user').eq('year', Y); mine = (v.data || []).map(r => r.post_user); }
    render();
  }

  async function signedIn(user) {
    me = user;
    $('signin').hidden = !!user; $('form').hidden = !user;
    $('nav-in').hidden = !!user; $('nav-me').hidden = !user;
    if (!user) return;
    const md = user.user_metadata || {};
    $('nav-name').textContent = (md.full_name || md.name || user.email || '').split(' ')[0] || 'Signed in';
    if (sessionStorage.getItem('goPost')) { sessionStorage.removeItem('goPost'); setTimeout(() => $('post').scrollIntoView({ behavior: 'smooth' }), 300); }
    $('who').textContent = user.email;
    const { data } = await sb.from('posts').select('*').eq('user_id', user.id).eq('year', Y).maybeSingle();
    if (data) launched(data);
  }

  function launched(p) {
    $('formTitle').textContent = 'Your idea is posted';
    for (const k of ['name', 'title', 'what', 'helps', 'source', 'link']) { $('f-' + k).value = p[k] || ''; $('f-' + k).readOnly = true; }
    $('f-final').closest('label').hidden = true; $('f-save').hidden = true;
    $('f-status').textContent = p.hidden ? 'Your post is hidden while we review reports about it.' : 'Posts are final. Yours is in the permanent record.';
  }

  async function google(statusEl) {
    if (!sb) return;
    if (statusEl) statusEl.textContent = 'Opening Google…';
    sessionStorage.setItem('goPost', '1');
    const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/' } });
    if (error && statusEl) statusEl.textContent = 'Google sign-in did not start. Try again.';
  }
  $('signin').addEventListener('submit', e => { e.preventDefault(); google($('s-status')); });
  $('nav-in').addEventListener('click', () => google(null));
  $('nav-out').addEventListener('click', async e => { e.preventDefault(); await sb.auth.signOut(); location.href = '/'; });
  $('signout').addEventListener('click', async e => { e.preventDefault(); await sb.auth.signOut(); location.href = '/'; });

  $('form').addEventListener('submit', async e => {
    e.preventDefault();
    if (!open()) { tick(); return; }
    if (!me) return;
    const v = id => $(id).value.trim();
    if (!safe(v('f-source'))) { $('f-status').textContent = 'The full plan link must be a real address starting with https://'; return; }
    if (v('f-link') && !safe(v('f-link'))) { $('f-status').textContent = 'Links must start with https://'; return; }
    if (/https?:\/\//i.test(v('f-name') + v('f-title') + v('f-helps'))) { $('f-status').textContent = 'Put links only in the link boxes.'; return; }
    if (!$('f-final').checked) { $('f-status').textContent = 'Tick the box to agree to the rules and confirm your post is final.'; return; }
    $('f-save').disabled = true; $('f-status').textContent = 'Posting…';
    const row = { user_id: me.id, year: Y, name: v('f-name'), title: v('f-title'), what: v('f-what'), helps: v('f-helps'), source: safe(v('f-source')), link: v('f-link') ? safe(v('f-link')) : '' };
    const { error } = await sb.from('posts').insert(row);
    if (error) { $('f-status').textContent = error.code === '23505' ? 'You already posted your one idea.' : 'That did not save. Check the boxes and try again.'; $('f-save').disabled = false; return; }
    launched(row); load();
  });

  tick(); setInterval(tick, 30000);
  (async () => {
    try {
      const cfg = await (await fetch('config.json', { cache: 'no-store' })).json();
      const fv = safe(cfg.fullVideo); if (fv) { $('full-video').href = fv; $('full-video').hidden = false; }
      sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
    } catch (e) { render(); return; }
    const { data: { session } } = await sb.auth.getSession();
    await signedIn(session?.user || null);
    sb.auth.onAuthStateChange((_ev, s) => { if ((s?.user?.id || null) !== (me?.id || null)) signedIn(s?.user || null).then(load); });
    load();
  })();
})();
