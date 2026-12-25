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
  // Bipolar's shared levels and player names.
  async function loadGame() {
    const { data, error } = await sb.rpc('admin_game_queue');
    if (error) { $('gmsg').textContent = 'Could not load: ' + error.message; return; }
    $('gmsg').textContent = data.length ? `${data.length} reported level(s) or name(s).` : 'No reports.';
    $('gqueue').innerHTML = data.map(r => `<div class="card${r.hidden ? ' hid' : ''}" data-kind="${esc(r.kind)}" data-target="${esc(r.target)}">
      <b>${r.kind === 'level' ? 'Level ' : 'Name '}${esc(r.target)}</b> <span class="meta">${esc(r.about)} · ${Number(r.reports)} report(s)${r.hidden ? ' · HIDDEN' : ''}</span>
      ${r.kind === 'level' ? `<p><a href="/play/?level=${encodeURIComponent(r.target)}" target="_blank" rel="noopener">Play it</a></p>` : ''}
      <button class="warn" data-ghide="1">Hide</button><button data-ghide="0">Keep it up</button></div>`).join('');
  }
  $('gqueue').addEventListener('click', async e => {
    const b = e.target.closest('button[data-ghide]'); if (!b) return;
    const c = b.closest('.card');
    b.disabled = true;
    const { error } = await sb.rpc('admin_game_hide', { p_kind: c.dataset.kind, p_target: c.dataset.target, p_hidden: b.dataset.ghide === '1' });
    if (error) { alert('Did not save: ' + error.message); b.disabled = false; return; }
    loadGame();
  });
  document.querySelectorAll('button[data-gact]').forEach(b => b.addEventListener('click', async () => {
    const isRename = b.dataset.gact === 'rename';
    const one = $(isRename ? 'gfrom' : 'gwho'), two = $(isRename ? 'gto' : 'gboard');
    if (!one.value.trim() || !two.value.trim()) return;
    b.disabled = true;
    const { error } = isRename ? await sb.rpc('admin_game_rename', { p_from: one.value, p_to: two.value })
      : await sb.rpc('admin_game_remove_time', { p_name: one.value, p_level: two.value });
    b.disabled = false;
    $('gmsg').textContent = error ? 'Did not work: ' + error.message : isRename ? 'Renamed.' : 'Time removed.';
    if (!error) { one.value = ''; two.value = ''; }
  }));
  async function loadVisits() {
    const { data, error } = await sb.rpc('admin_visits', { p_days: 30 });
    if (error) { $('vmsg').textContent = 'Could not load: ' + error.message; return; }
    $('vmsg').textContent = data.length ? '' : 'No visits counted yet.';
    const td = 'style="border-bottom:1px solid #555;padding:6px 10px;text-align:left"';
    $('visits').innerHTML = data.length ? `<tr><th ${td}>Source</th><th ${td}>Homepage</th><th ${td}>Play page</th><th ${td}>Started the game</th></tr>` +
      data.map(r => `<tr><td ${td}>${esc(r.ref)}</td><td ${td}>${r.home}</td><td ${td}>${r.play}</td><td ${td}>${r.game_start}</td></tr>`).join('') : '';
  }
  async function loadPlay() {
    const [t, s] = await Promise.all([sb.rpc('admin_play_totals', { p_days: 30 }), sb.rpc('admin_play_styles', { p_days: 90 })]);
    if (t.error || s.error) { $('pmsg').textContent = 'Could not load: ' + (t.error || s.error).message; return; }
    const td = 'style="border-bottom:1px solid #555;padding:6px 10px;text-align:left"';
    const num = n => Number(n).toLocaleString('en-US'), hours = sec => (Number(sec) / 3600).toFixed(1);
    const table = (id, heads, rows) => $(id).innerHTML = rows.length ? `<tr>${heads.map(h => `<th ${td}>${h}</th>`).join('')}</tr>` + rows.map(r => `<tr>${r.map(c => `<td ${td}>${esc(String(c))}</td>`).join('')}</tr>`).join('') : '';
    const d = t.data;
    $('pmsg').textContent = '';
    table('ptotals', ['', 'All time', 'Last 30 days'], [
      ['Players with a name', num(d.players), num(d.players_new) + ' new, ' + num(d.players_active) + ' played'],
      ['Google accounts saving progress', num(d.accounts), ''],
      ['Runs started', num(d.all.tries), num(d.recent.tries)], ['Runs finished', num(d.all.finishes), num(d.recent.finishes)],
      ['Falls', num(d.all.falls), num(d.recent.falls)], ['Hours played', hours(d.all.seconds), hours(d.recent.seconds)],
      ['Levels shared', num(d.levels_shared), ''], ['Times on leaderboards', num(d.times), '']]);
    table('pstyles', ['Player', 'Style', 'Runs', 'Finished', 'Falls', 'Minutes', 'Levels', 'Days', 'Plays most', 'Shared', 'Last played'],
      s.data.map(r => [r.name, r.style, num(r.tries), num(r.finishes), num(r.falls), num(r.minutes), r.levels, r.days, `${r.most_tried} (${num(r.most_tries)})`, r.shared, String(r.last_day).slice(0, 10)]));
    table('plevels', ['Level', 'Runs', 'Finished', 'Finish rate', 'Falls per run', 'Hours'],
      d.levels.map(r => [r.level, num(r.tries), num(r.finishes), r.tries > 0 ? Math.round(100 * r.finishes / r.tries) + '%' : '', r.tries > 0 ? (r.falls / r.tries).toFixed(1) : '', hours(r.seconds)]));
  }
  load(); loadImps(); loadGame(); loadPlay(); loadVisits();
})();
