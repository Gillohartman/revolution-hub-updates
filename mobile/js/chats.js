'use strict';
/*
 * Chats am Handy – dieselben Räume wie die Chats-App im Hub (src/apps/chats/chats.js):
 * öffentliche MQTT-Server, Lobby „LOBBY“, Direktnachrichten „DM-<code>-<code>“, Posteingang „IN-<code>“.
 * Identität (Code, Name), Freunde und der Verlauf der Direktnachrichten kommen aus dem Hub-Konto (data.social).
 * Wie am PC: nicht Ende-zu-Ende verschlüsselt.
 */
(function () {
  const { $, esc, I, toast, R, store, avatar, relDay, hm, empty } = UI;
  const isCode = (c) => /^[A-Z0-9]{8}$/.test(String(c || ''));
  const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[b % 32]).join('') + Date.now().toString(36);

  const st = { chats: [], rooms: new Map(), inbox: null, me: null, started: false, listeners: new Set(), seen: new Set(), open: '' };
  const emit = () => { for (const fn of st.listeners) try { fn(); } catch (e) { console.error(e); } };
  const key = () => `chats-${RevFB.Acct.session?.uid || 'x'}`;
  const save = () => { if (!Hub.demo) store.set(key(), st.chats.map((c) => ({ ...c, msgs: c.msgs.slice(-300) }))); };
  const byId = (id) => st.chats.find((c) => c.id === id);
  const roomCode = (c) => (c.kind === 'public' ? 'LOBBY' : `DM-${[st.me.code, c.peer].sort().join('-')}`);

  /** Cloud-Verlauf (vom PC) und Handy-Verlauf zusammenführen. */
  function loadChats() {
    const soc = Hub.data?.social || {};
    st.me = soc.me && isCode(soc.me.code) ? { code: soc.me.code, name: String(soc.me.name || Hub.name).slice(0, 24), color: soc.me.color || '#0a84ff' } : null;
    const local = Hub.demo ? [] : store.get(key(), []);
    const map = new Map();
    const add = (c) => {
      if (!c?.id) return;
      const cur = map.get(c.id);
      if (!cur) return map.set(c.id, { id: c.id, kind: c.kind, name: c.name, peer: c.peer, color: c.color, msgs: [...(c.msgs || [])], unread: c.unread || 0 });
      const ids = new Set(cur.msgs.map((m) => m.id));
      for (const m of c.msgs || []) if (!ids.has(m.id)) cur.msgs.push(m);
      cur.msgs.sort((a, b) => (a.at || 0) - (b.at || 0));
      cur.unread = Math.max(cur.unread || 0, c.unread || 0);
    };
    add({ id: 'lobby', kind: 'public', name: 'Lobby', color: '#5e5ce6', msgs: [] });
    for (const d of soc.dms || []) if (d.kind === 'dm' && isCode(d.peer)) add({ ...d, msgs: (d.msgs || []).map((m) => ({ ...m, me: m.me || m.code === st.me?.code })) });
    for (const c of local) add(c);
    for (const f of soc.friends || []) if (isCode(f.code) && !map.has(`dm-${f.code}`)) map.set(`dm-${f.code}`, { id: `dm-${f.code}`, kind: 'dm', name: f.name, peer: f.code, color: f.color, msgs: [], unread: 0 });
    st.chats = [...map.values()];
    for (const c of st.chats) for (const m of c.msgs) st.seen.add(m.id);
  }

  async function connect(c) {
    if (Hub.demo || !st.me || st.rooms.has(c.id)) return;
    const entry = { room: null, ok: false };
    st.rooms.set(c.id, entry);
    const room = new RevNet.Room({ app: 'chat', code: roomCode(c), name: st.me.name });
    room.on('msg', (m) => onMsg(c, m));
    room.on('disconnect', () => { entry.ok = false; emit(); });
    try { await room.join(); entry.room = room; entry.ok = true; } catch { entry.ok = false; }
    emit();
  }
  async function connectInbox() {
    if (Hub.demo || !st.me || st.inbox) return;
    const room = new RevNet.Room({ app: 'chat', code: `IN-${st.me.code}`, name: st.me.name });
    st.inbox = room;
    room.on('msg', (m) => {
      if (!isCode(m.code) || m.code === st.me.code) return;
      const name = String(m.name || 'Spieler').slice(0, 24);
      if (m.t === 'dm-hello' || m.t === 'friend-ok') {
        const c = ensureDm(m.code, name, m.color);
        connect(c);
        save();
        emit();
      }
    });
    try { await room.join(); } catch { /* offline */ }
  }
  function ensureDm(code, name, color) {
    let c = st.chats.find((x) => x.kind === 'dm' && x.peer === code);
    if (!c) { c = { id: `dm-${code}`, kind: 'dm', name: name || `Spieler ${code.slice(0, 4)}`, peer: code, color: color || UI.colorOf(code), msgs: [], unread: 0 }; st.chats.push(c); }
    return c;
  }

  function onMsg(c, m) {
    if (m.t !== 'msg' || !m.id || st.seen.has(m.id)) return;
    const text = String(m.text || '').slice(0, 800);
    const img = typeof m.img === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,/.test(m.img) && m.img.length < 400000 ? m.img : '';
    if (!text.trim() && !img) return;
    st.seen.add(m.id);
    const mine = m.code === st.me.code; // vom eigenen PC gesendet
    c.msgs.push({ id: m.id, text: text || '', img, from: String(m.nm || m.name || '?').slice(0, 24), code: m.code, color: m.color, me: mine, at: Date.now(), au: typeof m.au === 'string' ? 1 : 0 });
    if (c.kind === 'dm' && !mine && m.nm) c.name = String(m.nm).slice(0, 24);
    if (st.open !== c.id || document.hidden) c.unread = (c.unread || 0) + 1;
    save();
    emit();
    if (document.hidden && Notification?.permission === 'granted') try { new Notification(c.kind === 'dm' ? c.name : `${m.nm} · Lobby`, { body: text || '📷 Bild', icon: 'icons/icon.svg' }); } catch { /* egal */ }
  }

  function send(c, text) {
    text = String(text || '').trim();
    if (!text) return false;
    if (Hub.demo) { c.msgs.push({ id: newId(), text, from: st.me?.name || 'Demo', me: true, at: Date.now() }); emit(); return true; }
    const entry = st.rooms.get(c.id);
    if (!entry?.room) { toast('Keine Verbindung zum Chat-Server.'); connect(c); return false; }
    const msg = { id: newId(), text: text.slice(0, 800), code: st.me.code, color: st.me.color, nm: st.me.name, cos: null };
    st.seen.add(msg.id);
    entry.room.send('msg', msg);
    c.msgs.push({ ...msg, from: st.me.name, me: true, at: Date.now() });
    save();
    emit();
    return true;
  }

  /* ---------------------------------------------------------------- Bildschirme */
  const lastOf = (c) => c.msgs[c.msgs.length - 1];
  function listScreen() {
    return {
      title: 'Chats',
      render(pg) {
        let q = '';
        const draw = () => {
          if (!Hub.signedIn) { pg.innerHTML = empty('chat', 'Deine Chats', 'Melde dich mit deinem Hub-Konto an – dann sind deine Freunde und Unterhaltungen hier.', '<button class="btn" data-login>Anmelden</button>'); pg.querySelector('[data-login]').onclick = () => R.go('profile'); return; }
          if (!Hub.data && Hub.loading) { pg.innerHTML = '<div class="spinner"></div>'; return; }
          if (!st.me && !Hub.demo) { pg.innerHTML = empty('chat', 'Chats noch nicht eingerichtet', 'Öffne einmal die Chats-App im Hub am PC und melde dich dort mit deinem Konto an. Dann ist deine Chat-Nummer hier.'); return; }
          const list = [...st.chats].filter((c) => !q || c.name.toLowerCase().includes(q)).sort((a, b) => (lastOf(b)?.at || (b.kind === 'public' ? 1 : 0)) - (lastOf(a)?.at || (a.kind === 'public' ? 1 : 0)));
          const me = st.me || { code: 'DEMO0000' };
          pg.innerHTML = `
            <label class="search">${I.globe}<input data-q placeholder="Suchen" value="${esc(q)}" /></label>
            <div class="list glass">${list.map((c) => { const l = lastOf(c); const r = st.rooms.get(c.id); return `<button class="row chat-row" data-chat="${esc(c.id)}">${c.kind === 'public' ? `<span class="av" style="background:linear-gradient(135deg,#5e5ce6,#bf5af2)">${I.users}</span>` : avatar(c.name, c.color)}<div class="grow"><span class="t">${esc(c.name)}</span><span class="s">${l ? esc(`${l.me ? 'Du: ' : c.kind === 'public' ? `${l.from}: ` : ''}${l.text || (l.img ? '📷 Bild' : l.au ? '🎤 Sprachnachricht' : '')}`) : c.kind === 'public' ? 'Öffentlicher Raum für alle' : 'Noch keine Nachrichten'}</span></div><div style="display:grid;justify-items:end;gap:4px"><span class="time">${l ? relDay(l.at) : ''}</span>${c.unread ? `<span class="badge" style="background:var(--blue)">${c.unread}</span>` : `<span class="conn-dot ${r?.ok || Hub.demo ? 'on' : ''}" style="margin:0"></span>`}</div></button>`; }).join('')}</div>
            <p class="foot">Deine Nummer: <b>${esc(String(me.code).replace(/^(\d{4})(\d{4})$/, '$1 $2'))}</b> · Nachrichten laufen wie am PC über öffentliche Server und sind nicht verschlüsselt.</p>`;
          const inp = pg.querySelector('[data-q]');
          inp.oninput = () => { q = inp.value.trim().toLowerCase(); const pos = inp.selectionStart; draw(); const n = pg.querySelector('[data-q]'); n.focus(); n.setSelectionRange(pos, pos); };
        };
        pg.addEventListener('click', (e) => { const b = e.target.closest('[data-chat]'); if (b) openChat(b.dataset.chat); });
        draw();
        const off = onChange(draw);
        const off2 = Hub.on(draw);
        return () => { off(); off2(); };
      },
    };
  }

  function openChat(id) {
    const c = byId(id);
    if (!c) return;
    connect(c);
    R.push({
      title: c.name,
      navTitle: c.name,
      inline: true,
      hideTabs: true,
      render(pg, el) {
        st.open = c.id;
        c.unread = 0;
        save();
        emit();
        const comp = document.createElement('form');
        comp.className = 'composer';
        comp.innerHTML = `<textarea rows="1" placeholder="${c.kind === 'public' ? 'Nachricht an alle' : 'Nachricht'}" enterkeyhint="send"></textarea><button class="send-btn" type="submit" aria-label="Senden" disabled>${I.send}</button>`;
        document.body.appendChild(comp);
        const ta = comp.querySelector('textarea');
        const btn = comp.querySelector('button');
        const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(120, ta.scrollHeight)}px`; btn.disabled = !ta.value.trim(); };
        ta.addEventListener('input', fit);
        ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); comp.requestSubmit(); } });
        comp.addEventListener('submit', (e) => { e.preventDefault(); if (send(c, ta.value)) { ta.value = ''; fit(); } });
        el.style.paddingBottom = 'calc(var(--sab) + 90px)';
        let count = -1;
        const draw = () => {
          if (c.msgs.length === count) return;
          const stick = count < 0 || el.scrollHeight - el.scrollTop - el.clientHeight < 120;
          count = c.msgs.length;
          let lastDay = '';
          const r = st.rooms.get(c.id);
          pg.innerHTML = `<div class="day-sep"><span class="conn-dot ${r?.ok || Hub.demo ? 'on' : ''}"></span>${r?.ok || Hub.demo ? (c.kind === 'public' ? 'Lobby · öffentlich' : 'Verbunden') : 'Verbinde …'}</div><div class="thread">${c.msgs.slice(-200).map((m) => {
            const d = new Date(m.at).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' });
            const sep = d !== lastDay ? `<div class="day-sep">${esc(d)}</div>` : '';
            lastDay = d;
            return `${sep}<div class="bubble ${m.me ? 'me' : 'them'}">${!m.me && c.kind === 'public' ? `<span class="who" style="color:${esc(m.color || '#64d2ff')}">${esc(m.from)}</span>` : ''}${m.img ? `<img src="${esc(m.img)}" alt="Bild" />` : ''}${esc(m.text || (m.au ? '🎤 Sprachnachricht (nur am PC)' : ''))}<span class="at">${hm(m.at)}</span></div>`;
          }).join('') || `<div class="day-sep">Schreib die erste Nachricht</div>`}</div>`;
          if (stick) requestAnimationFrame(() => el.scrollTo({ top: el.scrollHeight, behavior: count > 0 ? 'smooth' : 'auto' }));
        };
        draw();
        const off = onChange(() => { c.unread = 0; draw(); });
        const iv = setInterval(() => { count = -1; draw(); }, 4000); // Verbindungsstatus
        return () => { off(); clearInterval(iv); st.open = ''; comp.remove(); };
      },
    });
  }

  function onChange(fn) { st.listeners.add(fn); return () => st.listeners.delete(fn); }

  window.Chats = {
    screen: listScreen,
    onChange,
    start() {
      loadChats();
      if (!Hub.demo && st.me && !st.started) {
        st.started = true;
        connectInbox();
        for (const c of st.chats) connect(c);
      }
      emit();
    },
    reset() {
      for (const [, e] of st.rooms) try { e.room?.leave(); } catch { /* egal */ }
      try { st.inbox?.leave(); } catch { /* egal */ }
      st.rooms.clear();
      st.inbox = null;
      st.started = false;
      st.chats = [];
      st.me = null;
      emit();
    },
    summary() {
      const unread = st.chats.reduce((a, c) => a + (c.unread || 0), 0);
      let last = null;
      for (const c of st.chats) { const l = lastOf(c); if (l && !l.me && (!last || l.at > last.at)) last = l; }
      return { unread, last };
    },
  };
  document.addEventListener('DOMContentLoaded', () => Hub.on(() => { if (Hub.demo && !st.chats.length) { loadChats(); const d = byId('dm-K7M2P9QA'); if (d) d.unread = 1; emit(); } }));
})();
