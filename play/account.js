// spankylabs.com/play · AGPL-3.0
// Optional Google sign-in for Bipolar. The game asks window.bipolarAccount who is signed in. Nothing is on until the
// player picks "Sign in with Google" in the game, even when they are already signed in to the rest of the site.
'use strict';
(() => {
  const PLAYER = 'bipolar-account', WAY_BACK = 'bipolar-signin';
  let sb = null, session = null;
  const read = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const write = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} };
  // "sp... (gmail)": enough to know which account it is, without showing the address in a video.
  const hint = mail => { const [who, where] = String(mail || '').split('@'); return where ? `${who.slice(0, 2)}... (${where.split('.')[0]})` : ''; };
  const take = s => {
    session = s;
    // Back from Google's page after asking for it here.
    if (s && read(WAY_BACK)) { write(WAY_BACK, ''); write(PLAYER, s.user.id); }
  };
  const ready = (async () => {
    if (!window.supabase) return;
    const cfg = await (await fetch('/config.json')).json();
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { flowType: 'pkce', detectSessionInUrl: false, persistSession: true } });
    sb.auth.onAuthStateChange((_event, s) => take(s));
    take((await sb.auth.getSession()).data.session);
  })().catch(() => {});

  if (window.supabase) window.bipolarAccount = {
    state() {
      const user = read(PLAYER), mine = !!session && session.user.id === user;
      return JSON.stringify({ user, token: mine ? session.access_token : '', mail: mine ? hint(session.user.email) : '' });
    },
    signIn() {
      ready.then(async () => {
        if (!sb) return;
        if (session) { write(PLAYER, session.user.id); return; }
        // Google comes back to the homepage, which sends the player on to where they were.
        write(WAY_BACK, JSON.stringify({ at: Date.now(), to: window === window.top ? '/play/game/index.html' : '/play/' }));
        const { data, error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + '/', skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } } });
        if (error || !data?.url) { write(WAY_BACK, ''); return; }
        window.top.location.href = data.url;
      });
    },
    signOut() {
      write(PLAYER, '');
      ready.then(() => sb && sb.auth.signOut({ scope: 'local' })).catch(() => {});
      session = null;
    },
  };
})();
