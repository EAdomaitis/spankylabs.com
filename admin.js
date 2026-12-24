// spankylabs.com moderation · AGPL-3.0
'use strict';
(async () => {
  if (window.top !== window.self) { window.top.location = window.self.location.href; return; }
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const cfg = await (await fetch('config.json', { cache: 'no-store' })).json();
  const sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', persistSession: true } });
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $('msg').innerHTML = 'Sign in on the <a href="/">main page</a> first.'; return; }
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (!isAdmin) { $('msg').textContent = 'This page is only for the site owner.'; return; }

  async function load() {
    const { data, error } = await sb.rpc('admin_queue');
    if (error) { $('msg').textContent = 'Could not load reports: ' + error.message; return; }
    $('msg').textContent = data.length ? `${data.length} reported post(s). Hidden ones are outlined in red.` : 'No reports. All clear.';
    $('queue').innerHTML = data.map(p => `<div class="card${p.hidden ? ' hid' : ''}" data-u="${esc(p.post_user)}" data-y="${p.year}">
      <b>${esc(p.title)}</b> <span class="meta">by ${esc(p.name)} · ${p.reports} report(s): ${esc(p.reasons)}${p.hidden ? ' · HIDDEN' : ''}${p.reviewed ? ' · reviewed' : ''}</span>
      <p>${esc(p.what)}</p>
      <p class="meta">Plan: ${esc(p.source)}${p.link ? ' · Try: ' + esc(p.link) : ''}</p>
      ${p.notes ? `<p class="meta">Notes: ${esc(p.notes)}</p>` : ''}
      <button class="warn" data-act="hide">Hide for good</button><button data-act="ok">Keep it up (reviewed)</button>
    </div>`).join('');
  }

  $('queue').addEventListener('click', async e => {
    const b = e.target.closest('button[data-act]'); if (!b) return;
    const c = b.closest('.card');
    const patch = b.dataset.act === 'hide' ? { hidden: true, reviewed: true } : { hidden: false, reviewed: true };
    b.disabled = true;
    const { error } = await sb.from('posts').update(patch).eq('user_id', c.dataset.u).eq('year', Number(c.dataset.y));
    if (error) { alert('Did not save: ' + error.message); b.disabled = false; return; }
    load();
  });

  async function loadImps() {
    const { data, error } = await sb.rpc('admin_improvements');
    if (error) { $('imsg').textContent = 'Could not load: ' + error.message; return; }
    $('imsg').textContent = data.length ? `${data.length} reported suggestion(s).` : 'No reported suggestions.';
    $('iqueue').innerHTML = data.map(i => `<div class="card${i.hidden ? ' hid' : ''}" data-i="${i.id}">
      <span class="meta">On "${esc(i.post_title)}" · by ${esc(i.name)} · ${i.reports} report(s): ${esc(i.reasons)}${i.hidden ? ' · HIDDEN' : ''}</span>
      <p>${esc(i.body)}</p>
      <button class="warn" data-iact="hide">Hide</button><button data-iact="show">Show it</button></div>`).join('');
  }
  $('iqueue').addEventListener('click', async e => {
    const b = e.target.closest('button[data-iact]'); if (!b) return;
    b.disabled = true;
    const { error } = await sb.from('improvements').update({ hidden: b.dataset.iact === 'hide' }).eq('id', Number(b.closest('.card').dataset.i));
    if (error) { alert('Did not save: ' + error.message); b.disabled = false; return; }
    loadImps();
  });
  async function loadVisits() {
    const { data, error } = await sb.rpc('admin_visits', { p_days: 30 });
    if (error) { $('vmsg').textContent = 'Could not load: ' + error.message; return; }
    $('vmsg').textContent = data.length ? '' : 'No visits counted yet.';
    const td = 'style="border-bottom:1px solid #555;padding:6px 10px;text-align:left"';
    $('visits').innerHTML = data.length ? `<tr><th ${td}>Source</th><th ${td}>Homepage</th><th ${td}>Play page</th><th ${td}>Started the game</th></tr>` +
      data.map(r => `<tr><td ${td}>${esc(r.ref)}</td><td ${td}>${r.home}</td><td ${td}>${r.play}</td><td ${td}>${r.game_start}</td></tr>`).join('') : '';
  }
  load(); loadImps(); loadVisits();
})();
