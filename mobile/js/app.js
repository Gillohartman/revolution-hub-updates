'use strict';
/* Revolution Hub Mobile – Start: Konto-Daten, Tabs, Startseite, Profil/Anmeldung. */
(function () {
  const { $, esc, I, toast, R, store, empty, fmtSize, relDay } = UI;
  const { Acct } = RevFB;

  /* ================================================================ Gemeinsamer Zustand */
  const Hub = (window.Hub = {
    data: null, // data-JSON aus revhub_accounts/{uid} (Profil, Chats-Identität, App-Daten)
    mobile: store.get('mobile', { notes: [], agenda: [], at: 0 }),
    plan: null, // { plan: 'free' | 'pro' | 'max', quota, used }
    demo: false,
    loading: false,
    proxy: false,
    listeners: new Set(),
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { for (const fn of this.listeners) try { fn(); } catch (e) { console.error(e); } },
    get signedIn() { return this.demo || Acct.signedIn; },
    get profile() { return this.data?.profile || {}; },
    get name() { return this.profile.name || (Acct.session?.email || '').split('@')[0] || 'Du'; },

    async load() {
      if (this.demo || !Acct.signedIn) return;
      this.loading = true;
      this.emit();
      try {
        const r = await Acct.hubData();
        this.data = r.data;
        store.set('hubdata', { uid: Acct.session.uid, data: r.data });
        if (r.mobile) this.mergeMobile(r.mobile, false);
        this.error = '';
      } catch (e) {
        this.error = e.message;
        const cached = store.get('hubdata', null);
        if (cached?.uid === Acct.session?.uid) this.data = cached.data;
      }
      this.loading = false;
      this.emit();
      this.loadPlan();
    },
    async loadPlan() {
      if (this.demo || !Acct.signedIn) return;
      try {
        const t = await Acct.token();
        const r = await fetch('https://revolution-store-production.up.railway.app/me', { headers: { authorization: `Bearer ${t}` } });
        const me = await r.json();
        const pro = me?.pro || {};
        this.plan = { plan: pro.active ? (pro.tier === 'max' || pro.plan === 'max' ? 'max' : 'pro') : 'free', coins: Number(me?.coins) || 0 };
      } catch {
        this.plan = this.plan || null;
      }
      this.emit();
    },

    /* ---------- Notizen & Agenda: lokal + im Konto-Feld „mobile“ (je Eintrag gewinnt der neuere Stand) */
    mergeMobile(remote, push = true) {
      const merge = (a = [], b = []) => {
        const m = new Map();
        for (const x of [...a, ...b]) if (x?.id && (!m.has(x.id) || Number(x.at) > Number(m.get(x.id).at))) m.set(x.id, x);
        return [...m.values()];
      };
      this.mobile = { notes: merge(this.mobile.notes, remote?.notes), agenda: merge(this.mobile.agenda, remote?.agenda), at: Math.max(this.mobile.at || 0, remote?.at || 0) };
      store.set('mobile', this.mobile);
      if (push) this.pushMobile();
    },
    changeMobile(kind, item) {
      item.at = Date.now();
      const list = this.mobile[kind] || (this.mobile[kind] = []);
      const i = list.findIndex((x) => x.id === item.id);
      if (i >= 0) list[i] = item; else list.push(item);
      this.mobile.at = Date.now();
      store.set('mobile', this.mobile);
      this.pushMobile();
      this.emit();
    },
    pushMobile() {
      if (this.demo || !Acct.signedIn) return;
      clearTimeout(this.pushT);
      this.pushT = setTimeout(async () => {
        try {
          const r = await Acct.hubData();
          if (r.mobile) this.mergeMobile(r.mobile, false);
          // Gelöschte Einträge nach 30 Tagen endgültig weglassen
          const keep = (l) => l.filter((x) => !x.deleted || Date.now() - x.at < 30 * 864e5);
          await Acct.saveMobile({ notes: keep(this.mobile.notes).slice(-400), agenda: keep(this.mobile.agenda).slice(-600), at: Date.now() });
          this.syncedAt = Date.now();
        } catch (e) {
          this.syncErr = e.message;
        }
        this.emit();
      }, 1200);
    },
  });

  /* ---------- Demo (nur Ansicht, klar markiert) */
  function demoData() {
    const now = Date.now();
    return {
      profile: { name: 'Demo', points: 1840, cos: {} },
      chess: { rating: 1312, games: 48, wins: 27 },
      social: {
        me: { code: 'DEMO0000', name: 'Demo' },
        friends: [{ code: 'K7M2P9QA', name: 'Lena', color: '#ff375f' }, { code: 'X3V8N4TB', name: 'Jonas', color: '#0a84ff' }],
        dms: [
          { id: 'dm-K7M2P9QA', kind: 'dm', name: 'Lena', peer: 'K7M2P9QA', color: '#ff375f', msgs: [{ id: 'a', at: now - 36e5, from: 'Lena', text: 'Hast du das neue Wallpaper schon gesehen?' }, { id: 'b', at: now - 35e5, from: 'Demo', me: true, text: 'Ja, „Forest room“ läuft bei mir als Live-Desktop 😍' }, { id: 'c', at: now - 6e5, from: 'Lena', text: 'Schick mir später die Clips per Live-Transfer!' }] },
          { id: 'dm-X3V8N4TB', kind: 'dm', name: 'Jonas', peer: 'X3V8N4TB', color: '#0a84ff', msgs: [{ id: 'd', at: now - 864e5, from: 'Jonas', text: 'Schach heute Abend?' }] },
        ],
      },
    };
  }
  function startDemo() {
    Hub.demo = true;
    Hub.data = demoData();
    Hub.plan = { plan: 'max', coins: 420 };
    if (!Hub.mobile.notes.length) {
      Hub.mobile.notes = [{ id: 'n1', title: 'Einkauf', text: 'Milch\nKaffee\nUSB-C-Kabel', at: Date.now() - 72e5 }, { id: 'n2', title: 'Ideen für den Hub', text: 'Widget für Agenda auf dem Handy', at: Date.now() - 2 * 864e5 }];
    }
    document.body.insertAdjacentHTML('beforeend', '<div class="demo-pill" id="demo-pill">DEMO-ANSICHT</div>');
    window.Library?.loadUsage(true);
    R.refreshAll();
    Hub.emit();
  }
  function stopDemo() {
    Hub.demo = false;
    Hub.data = null;
    Hub.plan = null;
    $('#demo-pill')?.remove();
  }

  /* ================================================================ Startseite */
  const TOOLS = () => window.Tools?.list || [];
  function openTool(id) {
    const t = TOOLS().find((x) => x.id === id);
    if (t) R.push(t.screen());
  }
  window.openTool = openTool;

  function homeScreen() {
    return {
      title: 'Revolution',
      titleRight: '<button class="avatar-btn" data-go-profile aria-label="Profil"></button>',
      render(pg, el) {
        const draw = () => {
          const name = Hub.signedIn ? Hub.name : '';
          const av = el.querySelector('.avatar-btn');
          if (name) av.textContent = name[0].toUpperCase(); else av.innerHTML = I.user;
          const chats = window.Chats?.summary() || { unread: 0, last: null };
          const notes = (Hub.mobile.notes || []).filter((n) => !n.deleted);
          const next = (Hub.mobile.agenda || []).filter((a) => !a.deleted && a.date >= UI.today()).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0];
          const wx = store.get('wx-last', null);
          const usage = window.Library?.usage;
          pg.innerHTML = `
            <div class="hero glass">
              <div><div class="date" data-date></div><div class="big" data-clock></div></div>
              ${wx ? `<div class="wx"><b>${Math.round(wx.t)}°</b><span>${esc(wx.city)}</span></div>` : ''}
              <div class="muted" style="font-size:15px">${Hub.signedIn ? `Hallo ${esc(name)} – ${Hub.loading ? 'Konto wird geladen …' : 'alles synchron.'}` : 'Melde dich mit deinem Hub-Konto an.'}</div>
            </div>
            <div class="grid2" style="margin-top:12px">
              <button class="widget glass" data-tab-go="chats"><span class="w-h" style="color:var(--green)">${I.chat} Chats</span><div><div class="w-big">${chats.unread || 0}</div><div class="w-s">${chats.last ? esc(`${chats.last.from}: ${chats.last.text}`) : 'Keine neuen Nachrichten'}</div></div></button>
              <button class="widget glass" data-tab-go="library"><span class="w-h" style="color:var(--teal)">${I.cloud} Cloud</span><div><div class="w-big">${usage ? fmtSize(usage.used) : '–'}</div><div class="w-s">${usage ? (usage.quota ? `von ${fmtSize(usage.quota)}` : 'Kein Cloud-Speicher im Plan') : 'Revolution Cloud'}</div></div></button>
              <button class="widget glass" data-tool="agenda"><span class="w-h" style="color:var(--red)">${I.cal} Agenda</span><div><div class="w-big" style="font-size:20px">${next ? esc(next.title) : 'Frei'}</div><div class="w-s">${next ? `${UI.dayDate(next.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}${next.time ? ` · ${next.time}` : ''}` : 'Keine Termine'}</div></div></button>
              <button class="widget glass" data-tool="notes"><span class="w-h" style="color:var(--yellow)">${I.note} Notizen</span><div><div class="w-big">${notes.length}</div><div class="w-s">${notes[0] ? esc(notes.sort((a, b) => b.at - a.at)[0].title || 'Notiz') : 'Noch keine Notiz'}</div></div></button>
            </div>
            <div class="section-h"><h2>Schnellzugriff</h2><button class="link" data-tab-go="tools">Alle</button></div>
            <div class="grid4">${TOOLS().filter((t) => t.quick).map((t) => `<button class="app-ic" data-tool="${t.id}"><span class="ic-sq ${t.color}">${I[t.icon]}</span>${esc(t.name)}</button>`).join('')}</div>
            <div class="section-h"><h2>Kommt später</h2></div>
            <div class="list glass">${SOON.map(([ic, c, t, s]) => `<div class="row"><span class="ico ${c}">${I[ic]}</span><div class="grow"><span class="t">${esc(t)}</span><span class="s">${esc(s)}</span></div></div>`).join('')}</div>
            <p class="foot">Diese Punkte brauchen ein Hub-Update am PC. Alles andere oben läuft schon mit deinem Konto.</p>`;
          tickClock();
        };
        const tickClock = () => {
          const n = new Date();
          const c = pg.querySelector('[data-clock]');
          if (c) c.textContent = n.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
          const d = pg.querySelector('[data-date]');
          if (d) d.textContent = n.toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
        };
        el.addEventListener('click', (e) => {
          const t = e.target.closest('[data-tool]');
          if (t) return openTool(t.dataset.tool);
          const g = e.target.closest('[data-tab-go]');
          if (g) return R.go(g.dataset.tabGo);
          if (e.target.closest('[data-go-profile]')) R.go('profile');
        });
        draw();
        const off = Hub.on(draw);
        const off2 = window.Chats?.onChange?.(draw);
        const iv = setInterval(tickClock, 5000);
        return () => { off(); off2?.(); clearInterval(iv); };
      },
    };
  }
  const SOON = [
    ['remote', 'c-dark', 'Handy-Fernbedienung', 'PC-Hub steuern: Medien, Lautstärke, Sperren'],
    ['note', 'c-yellow', 'Notizen & Agenda am PC', 'Am Handy synchron im Konto – PC-Seite folgt'],
    ['chat', 'c-green', 'Sprachnachrichten & Anrufe', 'Bilder und Sprachnachrichten in Chats'],
    ['bolt', 'c-orange', 'Push-Mitteilungen', 'Hinweise bei neuen Nachrichten im Hintergrund'],
  ];

  /* ================================================================ Profil / Anmeldung */
  function loginView(pg) {
    pg.innerHTML = `
      <div class="login">
        <div class="logo"><img src="icons/logo-mark.png" alt="" /></div>
        <h2>Revolution-Konto</h2>
        <p>Melde dich mit demselben Konto an wie im Revolution Hub am PC. Chats, Cloud, Profil und Erfolge kommen dann mit.</p>
        <form class="stack" data-login>
          <input class="field" name="email" type="email" autocomplete="username" inputmode="email" placeholder="E-Mail" required />
          <input class="field" name="pw" type="password" autocomplete="current-password" placeholder="Passwort" required />
          <div class="err" data-err></div>
          <button class="btn block" type="submit">Anmelden</button>
        </form>
        <form class="stack" data-code hidden>
          <input class="field code-input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000" />
          <p style="margin:0">Code aus deiner Authenticator-App (Zwei-Faktor-Anmeldung).</p>
          <div class="err" data-err2></div>
          <button class="btn block" type="submit">Bestätigen</button>
        </form>
        <div class="alt">
          <button class="link-btn" data-reset>Passwort vergessen?</button>
          <button class="link-btn" data-demo>Demo ansehen</button>
        </div>
        <p class="foot center" style="margin-top:18px">Noch kein Konto? Lege es im Revolution Hub am PC an (Einstellungen → Konto).</p>
      </div>`;
    const f = pg.querySelector('[data-login]');
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = f.querySelector('button');
      btn.disabled = true;
      pg.querySelector('[data-err]').textContent = '';
      try {
        const r = await Acct.login(f.email.value, f.pw.value);
        if (r.needCode) { f.hidden = true; pg.querySelector('[data-code]').hidden = false; pg.querySelector('[name=code]').focus(); }
      } catch (err) {
        pg.querySelector('[data-err]').textContent = err.message;
      }
      btn.disabled = false;
    });
    const c = pg.querySelector('[data-code]');
    c.addEventListener('submit', async (e) => {
      e.preventDefault();
      try { await Acct.verifyCode(c.code.value); } catch (err) { pg.querySelector('[data-err2]').textContent = err.message; }
    });
    pg.querySelector('[data-reset]').addEventListener('click', async () => {
      const mail = f.email.value;
      if (!mail) return toast('Gib zuerst deine E-Mail ein.');
      try { await Acct.resetPassword(mail); toast('Link zum Zurücksetzen ist unterwegs.'); } catch (err) { toast(err.message); }
    });
    pg.querySelector('[data-demo]').addEventListener('click', startDemo);
  }

  const ACH = [
    ['points', 'Sammler', '◆', [100, 500, 2000, 10000, 50000]],
    ['chess', 'Schachspieler', '♞', [1, 10, 50, 200, 500]],
    ['friends', 'Gesellig', '👋', [1, 3, 10, 25]],
    ['notes', 'Notizbuch', '📝', [1, 5, 20, 50]],
    ['agenda', 'Planer', '📅', [1, 5, 20, 50]],
    ['wins', 'Sieger', '🏆', [1, 10, 50, 150]],
  ];
  function profileScreen() {
    return {
      title: 'Profil',
      render(pg) {
        const draw = () => {
          if (!Hub.signedIn) return loginView(pg);
          const p = Hub.profile;
          const ch = Hub.data?.chess || {};
          const soc = Hub.data?.social || {};
          const plan = Hub.plan?.plan || '';
          const vals = { points: Number(p.points) || 0, chess: Number(ch.games) || 0, friends: (soc.friends || []).length, notes: Hub.mobile.notes.filter((n) => !n.deleted).length, agenda: Hub.mobile.agenda.filter((n) => !n.deleted).length, wins: Number(ch.wins) || 0 };
          const tierOf = (v, tiers) => tiers.filter((x) => v >= x).length;
          pg.innerHTML = `
            <div class="prof-head">
              <div class="prof-av">${esc(Hub.name[0]?.toUpperCase() || '?')}</div>
              <h2>${esc(Hub.name)}</h2>
              <div class="muted">${esc(Hub.demo ? 'demo@revolution-hub' : Acct.session?.email || '')}</div>
              ${plan ? `<span class="plan ${plan}">${plan === 'max' ? '★ REVOLUTION MAX' : plan === 'pro' ? '★ REVOLUTION PRO' : 'KOSTENLOS'}</span>` : ''}
            </div>
            <div class="stats glass card" style="margin-top:16px"><div><b>${vals.points.toLocaleString('de-DE')}</b><span>◆ Punkte</span></div><div><b>${Number(ch.rating) || '–'}</b><span>Schach-Elo</span></div><div><b>${vals.friends}</b><span>Freunde</span></div></div>
            <div class="section-h"><h2>Erfolge</h2></div>
            <div class="ach">${ACH.map(([id, t, e, tiers]) => { const n = tierOf(vals[id], tiers); return `<div class="ach-it glass ${n ? '' : 'locked'}"><span class="e">${e}</span><b>${esc(t)}</b><small>${vals[id].toLocaleString('de-DE')} / ${tiers[Math.min(n, tiers.length - 1)].toLocaleString('de-DE')}</small><div class="dots">${tiers.map((_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</div></div>`; }).join('')}</div>
            <p class="foot">Erfolge aus PC-Daten (Bildschirmzeit, Clips, Pflanze …) siehst du im Hub am PC.</p>
            <p class="caption">Konto</p>
            <div class="list glass">
              <div class="row"><span class="ico c-blue">${I.refresh}</span><div class="grow"><span class="t">Synchronisiert</span><span class="s">${Hub.demo ? 'Demo – nichts wird gespeichert' : Hub.error ? esc(Hub.error) : Hub.loading ? 'Lädt …' : 'Mit dem Hub-Konto verbunden'}</span></div><button class="btn sm tint" data-sync>Jetzt</button></div>
              <div class="row"><span class="ico c-purple">${I.sparkle}</span><div class="grow"><span class="t">Coins</span></div><span class="v">${Hub.plan ? Hub.plan.coins.toLocaleString('de-DE') : '–'}</span></div>
              <button class="row" data-install><span class="ico c-gray">${I.down}</span><div class="grow"><span class="t">Zum Home-Bildschirm</span><span class="s">App installieren</span></div><span class="chev">${I.chev}</span></button>
            </div>
            <div class="list glass" style="margin-top:20px"><button class="row" data-logout><span class="ico c-red">${I.logout}</span><div class="grow"><span class="t" style="color:var(--red)">${Hub.demo ? 'Demo beenden' : 'Abmelden'}</span></div></button></div>
            <p class="foot center" style="margin-top:22px">Revolution Hub Mobile · Vorschau 0.1</p>`;
          pg.querySelector('[data-sync]').onclick = () => { if (!Hub.demo) { Hub.load(); window.Library?.loadUsage(true); toast('Wird synchronisiert …'); } };
          pg.querySelector('[data-logout]').onclick = () => {
            if (Hub.demo) { stopDemo(); window.Chats?.reset(); R.refreshAll(); return; }
            Acct.logout();
          };
          pg.querySelector('[data-install]').onclick = install;
        };
        draw();
        return Hub.on(draw);
      },
    };
  }

  /* ================================================================ Installieren (PWA) */
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; });
  function install() {
    if (deferred) { deferred.prompt(); deferred = null; return; }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    UI.sheet.open(`<h3>App installieren</h3><div class="list glass plain">${(ios ? ['Unten auf „Teilen“ tippen', '„Zum Home-Bildschirm“ wählen', '„Hinzufügen“ tippen'] : ['Browser-Menü (⋮) öffnen', '„App installieren“ oder „Zum Startbildschirm“ wählen', 'Bestätigen']).map((t, i) => `<div class="row"><span class="badge" style="background:var(--blue)">${i + 1}</span><div class="grow"><span class="t">${esc(t)}</span></div></div>`).join('')}</div><p class="foot">Danach startet Revolution wie eine echte App – im Vollbild, ohne Browser-Leiste.</p><button class="btn block gray" style="margin-top:16px" data-close>Fertig</button>`, (b) => b.querySelector('[data-close]').onclick = () => UI.sheet.close());
  }

  /* ================================================================ Start */
  async function boot() {
    try { Hub.proxy = (await fetch('/proxy/ping', { cache: 'no-store' })).ok; } catch { Hub.proxy = false; }
    R.defineTabs([
      { id: 'home', title: 'Start', icon: 'home', root: homeScreen },
      { id: 'chats', title: 'Chats', icon: 'chat', root: () => window.Chats.screen() },
      { id: 'library', title: 'Mediathek', icon: 'cloud', root: () => window.Library.screen() },
      { id: 'tools', title: 'Tools', icon: 'grid', root: () => window.Tools.screen() },
      { id: 'profile', title: 'Profil', icon: 'user', root: profileScreen },
    ]);
    let lastUid = null;
    Acct.on((s) => {
      const uid = s?.uid || null;
      if (uid === lastUid) return;
      lastUid = uid;
      if (uid) { if (Hub.demo) stopDemo(); Hub.load().then(() => window.Chats?.start()); window.Library?.loadUsage(true); }
      else { Hub.data = null; Hub.plan = null; window.Chats?.reset(); }
      R.refreshAll();
      Hub.emit();
    });
    const tab = new URLSearchParams(location.search).get('tab') || store.get('tab-x', null) || 'home';
    R.go(tab);
    await Acct.restore();
    if (new URLSearchParams(location.search).has('demo') && !Acct.signedIn) startDemo();
    if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {});
    window.Chats?.onChange?.(() => R.badge('chats', window.Chats.summary().unread));
  }
  document.addEventListener('DOMContentLoaded', boot);
})();
