// spankylabs.com · AGPL-3.0 · see LICENSE and BRAND.md
'use strict';
(() => {
  // Never run inside someone else's frame (clickjacking).
  if (window.top !== window.self) { window.top.location = window.self.location.href; return; }

  // Someone signing in from inside the game goes back to it once Google is done. See play/account.js.
  let wayBack = '';
  try {
    const w = JSON.parse(localStorage.getItem('bipolar-signin') || 'null');
    if (w && Date.now() - w.at < 15 * 60e3 && ['/play/', '/play/game/index.html'].includes(w.to) && /[?&](code|error)=/.test(location.search)) wayBack = w.to;
    else if (w) localStorage.removeItem('bipolar-signin');
  } catch {}
  if (wayBack) document.body.style.visibility = 'hidden';
  const goBack = isIn => { if (!isIn) localStorage.removeItem('bipolar-signin'); location.replace(wayBack + (isIn ? '?signed=in' : '')); };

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
  let sb = null, me = null, list = [], mine = [], follows = new Set(), myVotes = [], upped = new Set(), myPost = null, onlyFollow = false;
  const ext = 'target="_blank" rel="noopener noreferrer nofollow ugc"';
  const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

  function tick() {
    const ms = Math.max(0, DUE - Date.now());
    $('cd-d').textContent = Math.floor(ms / 864e5); $('cd-h').textContent = Math.floor(ms / 36e5) % 24; $('cd-m').textContent = Math.floor(ms / 6e4) % 60;
    if (!open()) {
      $('due').textContent = "Posting closed for good on December 31, 2026. Humanity's Best Ideas is now a permanent record. Voting stays open indefinitely.";
      for (const f of ['form', 'signin']) for (const el of $(f).elements) el.disabled = true;
      $('f-status').textContent = 'Posting closed for good at midnight on December 31, 2026.';
    }
  }

  function shown() {
    const q = $('q').value.trim().toLowerCase(), by = $('sort').value;
    let out = list.filter(p => !q || [p.title, p.what, p.helps, p.name].join(' ').toLowerCase().includes(q));
    if (onlyFollow) out = out.filter(p => follows.has(p.user_id));
    const rank = new Map(list.map((p, i) => [p.user_id, i + 1]));
    if (by === 'new') out = [...out].sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (by === 'ideas') out = [...out].sort((a, b) => (b.ideas || 0) - (a.ideas || 0) || (b.votes || 0) - (a.votes || 0));
    return { out, rank };
  }

  function card(p, n) {
    const self = me && p.user_id === me.id, on = mine.includes(p.user_id), f = follows.has(p.user_id);
    const link = safe(p.link), src = safe(p.source);
    return `<article class="post frame" data-u="${esc(p.user_id)}"><div class="rank">${n}</div><div>
      <h3><a href="#idea=${esc(p.user_id)}">${esc(p.title)}</a></h3><p class="by">by ${esc(p.name)}</p>
      <p>${esc(p.what)}</p><p class="helps">Helps: ${esc(p.helps)}</p>
      <div class="links">${link ? `<a href="${esc(link)}" ${ext}>Try it</a>` : ''}${src ? `<a href="${esc(src)}" ${ext}>Full plan</a>` : ''}<a href="#idea=${esc(p.user_id)}">${plural(p.ideas || 0, 'improvement', 'improvements')}</a>${self ? '' : `<button class="follow" type="button" aria-pressed="${f}">${f ? '★ Following' : '☆ Follow'}</button><button class="report" type="button">Report</button>`}</div>
      <div class="rep" hidden></div>
    </div><div class="back"><div class="count">${p.votes || 0}<small>${p.votes === 1 ? 'vote' : 'votes'} · ${p.backers || 0} ${p.backers === 1 ? 'backer' : 'backers'}</small></div>
      <button class="give cut${on ? ' on' : ''}" disabled title="Voting opens soon">${self ? 'Your idea' : on ? 'Backed ✓' : 'Vote soon'}</button></div></article>`;
  }

  function render() {
    if (!sb) { $('list').innerHTML = '<div class="frame empty"><b>The ideas are offline</b>Try again in a minute.</div>'; return; }
    if (!list.length) { $('list').innerHTML = '<div class="frame empty"><b>No ideas yet</b>Be the first. <a href="#post">Post your one thing</a>.</div>'; return; }
    const { out, rank } = shown();
    $('list').innerHTML = out.length ? out.map(p => card(p, rank.get(p.user_id))).join('')
      : `<div class="frame empty"><b>Nothing matches</b>${onlyFollow ? 'Follow an idea and it shows up here.' : 'Try a different search.'}</div>`;
  }
  $('q').addEventListener('input', render);
  $('sort').addEventListener('change', render);
  $('only-follow').addEventListener('click', () => { onlyFollow = !onlyFollow; $('only-follow').setAttribute('aria-pressed', onlyFollow); render(); });

  // Follow / unfollow, from a card or an idea page.
  async function toggleFollow(u) {
    if (!me) { alert('Sign in with Google (top right) to follow ideas.'); return; }
    const was = follows.has(u);
    was ? follows.delete(u) : follows.add(u);
    const r = was ? await sb.from('follows').delete().eq('post_user', u).eq('year', Y) : await sb.from('follows').insert({ post_user: u, year: Y });
    if (r.error) { was ? follows.add(u) : follows.delete(u); }
    render(); account(); if (openId === u) detail(u);
  }

  // ---- One idea, with "How can I improve on this idea?" ----
  let openId = null, imps = [];
  async function detail(u) {
    const p = list.find(x => x.user_id === u);
    if (!p) { $('detail').innerHTML = '<a class="crumb" href="#ideas">← All ideas</a><div class="frame empty"><b>That idea is not here</b>It may have been removed.</div>'; return; }
    const r = await sb.from('improvements_ranked').select('*').eq('post_user', u).eq('year', Y).order('upvotes', { ascending: false }).order('created_at').limit(200);
    imps = r.data || [];
    const self = me && me.id === u, f = follows.has(u), link = safe(p.link), src = safe(p.source);
    const md = me?.user_metadata || {};
    $('detail').innerHTML = `<a class="crumb" href="#ideas">← All ideas</a>
      <article class="frame" data-u="${esc(u)}"><h2 style="margin-bottom:4px">${esc(p.title)}</h2><p class="by" style="color:var(--dim)">by ${esc(p.name)} · #${list.indexOf(p) + 1} of ${list.length}</p>
        <p class="plan">${esc(p.what)}</p><p class="helps" style="font-weight:700">Helps: ${esc(p.helps)}</p>
        <div class="links" style="display:flex;flex-wrap:wrap;gap:16px;font-weight:700">${src ? `<a href="${esc(src)}" ${ext}>Read the full plan</a>` : ''}${link ? `<a href="${esc(link)}" ${ext}>Try it</a>` : ''}</div>
        <div class="acts"><span class="count" style="text-align:left">${p.votes || 0}<small>${p.votes === 1 ? 'vote' : 'votes'} · ${p.backers || 0} backers</small></span>
          <button class="give cut" disabled>${self ? 'Your idea' : 'Vote soon'}</button>
          ${self ? '' : `<button class="chip cut d-follow" type="button" aria-pressed="${f}">${f ? '★ Following' : '☆ Follow'}</button>`}
          <button class="chip cut d-share" type="button">Copy link</button><span class="status" id="d-status"></span></div>
      </article>
      <h2 style="margin-top:28px">How can I improve on this idea?</h2>
      <p class="demo">Suggest a way to make it better. Upvote the suggestions you like: the best ones rise to the top. Upvotes are free.</p>
      <div class="imps" id="imps">${imps.length ? imps.map(i => {
        const mineI = me && i.user_id === me.id, on = upped.has(i.id);
        return `<div class="imp" data-i="${i.id}"><button class="up${on ? ' on' : ''}" type="button" ${mineI ? 'disabled title="Your suggestion"' : ''} aria-pressed="${on}" aria-label="Upvote"><span>▲</span><b>${i.upvotes}</b></button>
          <div><p>${esc(i.body)}</p><span class="by">${esc(i.name)} · ${new Date(i.created_at).toLocaleDateString()}</span>
          ${mineI ? ' · <button class="report i-del" type="button">Delete</button>' : ' · <button class="report i-rep" type="button">Report</button>'}<div class="rep" hidden></div></div></div>`;
      }).join('') : '<div class="frame empty"><b>No suggestions yet</b>Be the first to help make it better.</div>'}</div>
      ${me ? `<form class="add frame" id="add"><label for="a-body">Your suggestion<textarea id="a-body" maxlength="600" required placeholder="What would make this idea work better, reach more people, or cost less?"></textarea></label>
        <label for="a-name">Your name<input id="a-name" maxlength="60" required value="${esc((md.full_name || md.name || '').split(' ')[0])}"></label>
        <div class="row"><button class="give cut" type="submit">Post suggestion</button><span class="status" id="a-status"></span></div></form>`
        : '<p class="frame" style="margin-top:16px">Sign in with Google (top right) to suggest an improvement or upvote one.</p>'}`;
  }

  function route() {
    const m = location.hash.match(/^#idea=([0-9a-f-]{36})$/);
    openId = m ? m[1] : null;
    $('detail').hidden = !openId; $('list').hidden = !!openId; $('tools').hidden = !!openId;
    if (openId && sb) { detail(openId); $('ideas').scrollIntoView(); }
  }
  addEventListener('hashchange', route);

  $('detail').addEventListener('click', async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.classList.contains('d-follow')) return toggleFollow(openId);
    if (t.classList.contains('d-share')) { await navigator.clipboard?.writeText(location.href); $('d-status').textContent = 'Link copied.'; return; }
    const row = t.closest('.imp'); if (!row) return;
    const id = +row.dataset.i;
    if (t.classList.contains('up')) {
      if (!me) { alert('Sign in with Google (top right) to upvote.'); return; }
      t.disabled = true;
      const r = upped.has(id) ? await sb.from('improvement_votes').delete().eq('improvement_id', id) : await sb.from('improvement_votes').insert({ improvement_id: id });
      if (!r.error) upped.has(id) ? upped.delete(id) : upped.add(id);
      return detail(openId);
    }
    if (t.classList.contains('i-del')) {
      if (!confirm('Delete your suggestion? This cannot be undone.')) return;
      await sb.from('improvements').delete().eq('id', id); await load(); return detail(openId);
    }
    const box = row.querySelector('.rep');
    if (t.classList.contains('i-rep')) {
      if (!me) { box.hidden = false; box.textContent = 'Sign in with Google (top right) to report.'; return; }
      box.hidden = false;
      box.innerHTML = `<select aria-label="Why are you reporting this?"><option value="">Why?</option>${REASONS.map(([v, x]) => `<option value="${v}">${esc(x)}</option>`).join('')}</select><button class="give cut i-send" type="button">Send report</button>`;
      return;
    }
    if (t.classList.contains('i-send')) {
      const reason = box.querySelector('select').value; if (!reason) return;
      const { error } = await sb.from('improvement_reports').insert({ improvement_id: id, reason });
      box.textContent = !error ? 'Thanks. Suggestions with several reports are hidden until reviewed.' : error.code === '23505' ? 'You already reported this. Thanks.' : 'That report did not send. Try again.';
    }
  });
  $('detail').addEventListener('submit', async e => {
    e.preventDefault(); if (!me || !openId) return;
    const body = $('a-body').value.trim(), name = $('a-name').value.trim();
    if (body.length < 3 || !name) return;
    if (/https?:\/\//i.test(name)) { $('a-status').textContent = 'No links in your name.'; return; }
    $('a-status').textContent = 'Posting…';
    const { error } = await sb.from('improvements').insert({ post_user: openId, year: Y, name, body });
    if (error) { $('a-status').textContent = /too many/.test(error.message || '') ? 'You have posted a lot of suggestions today. Try again tomorrow.' : 'That did not post. Try again.'; return; }
    await load(); detail(openId);
  });

  // ---- Your account: your idea, follows, votes, suggestions ----
  async function account() {
    $('me').hidden = !me; $('only-follow').hidden = !me;
    if (!me) return;
    $('me-email').textContent = me.email || '';
    const t = u => list.find(p => p.user_id === u);
    $('me-post').innerHTML = myPost ? `<p><a href="#idea=${esc(me.id)}"><b>${esc(myPost.title)}</b></a></p><p class="demo" style="margin:0">${t(me.id) ? `${t(me.id).votes} votes · ${plural(t(me.id).ideas || 0, 'improvement', 'improvements')}` : 'Hidden while reports are reviewed.'}</p>`
      : `<p>You haven't posted yet.</p><p><a href="#post">Post your one idea</a></p>`;
    const fl = [...follows].map(t).filter(Boolean);
    $('me-follows').innerHTML = fl.length ? fl.map(p => `<li><a href="#idea=${esc(p.user_id)}">${esc(p.title)}</a><br><span class="demo">${p.votes} votes · ${plural(p.ideas || 0, 'improvement', 'improvements')}</span></li>`).join('') : '<li>None yet. Tap ☆ Follow on any idea.</li>';
    const tot = {}; for (const v of myVotes) tot[v.post_user] = (tot[v.post_user] || 0) + v.dollars;
    const vk = Object.keys(tot);
    $('me-votes').innerHTML = vk.length ? `<ul>${vk.map(u => `<li><a href="#idea=${esc(u)}">${esc(t(u)?.title || 'An idea')}</a>: ${plural(tot[u], 'vote', 'votes')} ($${tot[u]})</li>`).join('')}</ul>` : '<p>No votes yet. Paid voting opens soon.</p>';
    const r = await sb.from('improvements_ranked').select('id,post_user,body,upvotes').eq('user_id', me.id).order('created_at', { ascending: false }).limit(100);
    const mi = r.data || [];
    $('me-imps').innerHTML = mi.length ? mi.map(i => `<li>${esc(i.body.slice(0, 120))}${i.body.length > 120 ? '…' : ''}<br><span class="demo">▲ ${i.upvotes} on <a href="#idea=${esc(i.post_user)}">${esc(t(i.post_user)?.title || 'an idea')}</a></span></li>`).join('') : '<li>None yet. Open any idea to suggest an improvement.</li>';
  }

  $('list').addEventListener('click', e => { const b = e.target.closest('.follow'); if (b) toggleFollow(b.closest('.post').dataset.u); });

  // Report: sign in first, pick a reason, send once.
  $('list').addEventListener('click', async e => {
    const btn = e.target.closest('.report, .rep-send, .rep-cancel'); if (!btn || btn.classList.contains('follow')) return;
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
    if (me) {
      const [v, f, u] = await Promise.all([
        sb.from('votes').select('post_user,dollars').eq('year', Y),
        sb.from('follows').select('post_user').eq('year', Y),
        sb.from('improvement_votes').select('improvement_id')]);
      myVotes = v.data || []; mine = myVotes.map(r => r.post_user);
      follows = new Set((f.data || []).map(r => r.post_user)); upped = new Set((u.data || []).map(r => r.improvement_id));
    } else { myVotes = []; mine = []; follows = new Set(); upped = new Set(); }
    render(); account(); route();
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
    myPost = data || null;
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
    myPost = row; launched(row); load();
  });

  tick(); setInterval(tick, 30000);
  window.slTrack && window.slTrack('home');
  (async () => {
    try {
      const cfg = await (await fetch('config.json', { cache: 'no-store' })).json();
      const fv = safe(cfg.fullVideo); if (fv) { $('full-video').href = fv; $('full-video').hidden = false; }
      sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
    } catch (e) { if (wayBack) goBack(false); render(); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (wayBack) { goBack(!!session); return; }
    await signedIn(session?.user || null);
    sb.auth.onAuthStateChange((_ev, s) => { if ((s?.user?.id || null) !== (me?.id || null)) signedIn(s?.user || null).then(load); });
    load();
  })();
})();
