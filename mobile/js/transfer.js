'use strict';
/*
 * Live-Transfer Handy ⇄ PC – gleiches Protokoll wie src/ui/tools-transfer.js im Hub:
 * Vermittlung über die öffentlichen MQTT-Server (Raum „transfer“/„XF-<code>“, Nachrichten xf-join/xf-sdp/xf-ice),
 * danach direkte, verschlüsselte WebRTC-Verbindung. Steuerkanal „files“ (list/get/done/cancel),
 * je Übertragung ein eigener Kanal „x:<id>:…“ (hdr → Binärdaten → end).
 * Das Handy speichert Empfangenes im Speicher und bietet es dann zum Sichern/Teilen an.
 */
(function () {
  const { esc, I, toast, R, fmtSize, empty } = UI;
  const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
  const CLOUD = 'https://revolution-cloud.zenkerarmin97.workers.dev';
  const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => ALPHA[b % 32]).join('');
  const kindOf = (name, type) => (/^image\//.test(type) || /\.(png|jpe?g|gif|webp|heic)$/i.test(name) ? 'image' : /^video\//.test(type) || /\.(mp4|mov|webm|mkv)$/i.test(name) ? 'video' : 'file');

  const st = { role: '', code: '', status: 'idle', error: '', room: null, pc: null, dc: null, peer: '', peerName: '', mine: [], theirs: [], iceQ: [], early: [], joinTimer: 0, watch: 0, making: false, listeners: new Set() };
  const emit = () => { for (const fn of st.listeners) try { fn(); } catch (e) { console.error(e); } };
  const set = (s, error = '') => { st.status = s; st.error = error; emit(); };
  const me = () => String(Hub.name || 'Handy').slice(0, 20) + ' (Handy)';

  async function iceConfig() {
    let relay = [];
    if (RevFB.Acct.signedIn) {
      try {
        const r = await fetch(`${CLOUD}/turn`, { headers: { authorization: `Bearer ${await RevFB.Acct.token()}` }, signal: AbortSignal.timeout(5000) });
        const j = await r.json();
        if (j?.ok && Array.isArray(j.iceServers)) relay = j.iceServers;
      } catch { /* ohne Relay */ }
    }
    return { iceServers: [...STUN, ...relay], iceCandidatePoolSize: 2 };
  }
  const sig = (t, d = {}) => st.room?.send(t, d);

  async function openRoom() {
    const room = new RevNet.Room({ app: 'transfer', code: `XF-${st.code}`, name: me() });
    room.on('msg', (m) => onSignal(m).catch((e) => console.warn('[transfer]', e)));
    room.on('left', (id) => { if (id === st.peer && st.status !== 'connected') set(st.role === 'host' ? 'waiting' : 'failed', st.role === 'host' ? '' : 'Der andere hat die Sitzung verlassen.'); });
    await room.join();
    st.room = room;
  }
  async function host() {
    await leave();
    st.role = 'host';
    st.code = uid();
    set('joining');
    try { await openRoom(); set('waiting'); } catch { set('failed', 'Keine Verbindung zum Vermittlungs-Server. Ist das Internet an?'); }
  }
  async function join(code) {
    code = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (code.length !== 6) return toast('Der Code hat 6 Zeichen.');
    await leave();
    st.role = 'guest';
    st.code = code;
    set('joining');
    try {
      await openRoom();
      set('connecting');
      let tries = 0;
      const knock = () => {
        if (st.pc || st.role !== 'guest') return;
        if (tries++ > 20) return set('failed', 'Unter diesem Code wartet niemand. Prüfe den Code – am PC muss „Senden“ geöffnet bleiben.');
        sig('xf-join', { me: me() });
        st.joinTimer = setTimeout(knock, 2000);
      };
      knock();
    } catch { set('failed', 'Keine Verbindung zum Vermittlungs-Server. Ist das Internet an?'); }
  }

  function newPc(cfg) {
    const pc = new RTCPeerConnection(cfg);
    st.pc = pc;
    st.iceQ = [];
    clearTimeout(st.watch);
    st.watch = setTimeout(() => { if (st.pc === pc && pc.connectionState !== 'connected') { drop(); set(st.role === 'host' ? 'waiting' : 'failed', 'Keine Direktverbindung möglich. Am einfachsten klappt es im gleichen WLAN.'); } }, 25000);
    pc.ondatachannel = (e) => { if (e.channel.label === 'files') bindCtl(e.channel); else if (e.channel.label.startsWith('x:')) bindRx(e.channel); };
    pc.onicecandidate = (e) => { if (e.candidate) sig('xf-ice', { to: st.peer, c: e.candidate.toJSON() }); };
    pc.onconnectionstatechange = () => {
      if (st.pc !== pc) return;
      if (pc.connectionState === 'connected') clearTimeout(st.watch);
      if (pc.connectionState === 'failed') { drop(); set(st.role === 'host' ? 'waiting' : 'failed', 'Verbindung fehlgeschlagen.'); }
    };
    return pc;
  }
  async function onSignal(m) {
    if (m.t === 'xf-join' && st.role === 'host') {
      if ((st.pc || st.making) && st.peer && st.peer !== m.from) return sig('xf-busy', { to: m.from });
      if (st.pc || st.making) return;
      st.peer = m.from;
      st.peerName = String(m.me || m.name || 'PC').slice(0, 24);
      set('connecting');
      st.making = true;
      const cfg = await iceConfig();
      st.making = false;
      if (st.role !== 'host' || st.peer !== m.from || st.pc) return;
      const pc = newPc(cfg);
      bindCtl(pc.createDataChannel('files', { ordered: true }));
      await pc.setLocalDescription(await pc.createOffer());
      sig('xf-sdp', { to: st.peer, sdp: pc.localDescription, me: me() });
      return;
    }
    if (m.to && m.to !== st.room?.id) return;
    if (m.t === 'xf-busy' && st.role === 'guest') { clearTimeout(st.joinTimer); return set('failed', 'Dieser Code ist schon mit einem anderen Gerät verbunden.'); }
    if (m.t === 'xf-sdp') {
      if (m.sdp?.type === 'offer' && st.role === 'guest') {
        if (st.pc || st.making) return;
        clearTimeout(st.joinTimer);
        st.peer = m.from;
        st.peerName = String(m.me || m.name || 'PC').slice(0, 24);
        st.making = true;
        const cfg = await iceConfig();
        st.making = false;
        if (st.role !== 'guest' || st.peer !== m.from || st.pc) return;
        const pc = newPc(cfg);
        st.iceQ.push(...st.early.filter((e) => e.from === m.from).map((e) => e.c));
        st.early = [];
        await pc.setRemoteDescription(m.sdp);
        for (const c of st.iceQ.splice(0)) await pc.addIceCandidate(c).catch(() => {});
        await pc.setLocalDescription(await pc.createAnswer());
        sig('xf-sdp', { to: st.peer, sdp: pc.localDescription, me: me() });
      } else if (m.sdp?.type === 'answer' && st.role === 'host' && m.from === st.peer && st.pc && !st.pc.remoteDescription) {
        await st.pc.setRemoteDescription(m.sdp);
        for (const c of st.iceQ.splice(0)) await st.pc.addIceCandidate(c).catch(() => {});
      }
      return;
    }
    if (m.t === 'xf-ice' && m.c && st.role === 'guest' && !st.peer) { if (st.early.length < 60) st.early.push({ from: m.from, c: m.c }); return; }
    if (m.t === 'xf-ice' && m.from === st.peer && m.c) {
      if (st.pc?.remoteDescription) await st.pc.addIceCandidate(m.c).catch(() => {});
      else st.iceQ.push(m.c);
    }
  }

  const tx = (m) => { if (st.dc?.readyState === 'open') st.dc.send(JSON.stringify(m)); };
  function bindCtl(dc) {
    st.dc = dc;
    dc.onopen = () => { set('connected'); toast(`Verbunden mit ${st.peerName}`); sendList(); if (navigator.vibrate) navigator.vibrate(30); };
    dc.onclose = () => { if (st.dc !== dc) return; drop(); set(st.role === 'host' ? 'waiting' : 'failed', st.role === 'host' ? '' : 'Verbindung getrennt.'); };
    dc.onmessage = (e) => {
      if (typeof e.data !== 'string') return;
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'list' && Array.isArray(m.files)) {
        const old = new Map(st.theirs.map((f) => [f.id, f]));
        st.theirs = m.files.slice(0, 300).map((f) => old.get(String(f.id)) || { id: String(f.id), name: String(f.name || 'Datei').slice(0, 200), size: Number(f.size) || 0, type: String(f.type || ''), kind: f.kind === 'text' ? 'text' : f.kind === 'folder' ? 'folder' : kindOf(f.name, f.type), count: Number(f.count) || 0, text: typeof f.text === 'string' ? f.text.slice(0, 20000) : '', state: 'ready', got: 0 });
        emit();
      } else if (m.t === 'get') {
        const f = st.mine.find((x) => x.id === String(m.id));
        if (f) sendFile(f);
      } else if (m.t === 'done') {
        const f = st.mine.find((x) => x.id === String(m.id));
        if (f) { f.state = 'delivered'; emit(); }
      }
    };
  }
  function sendList() { tx({ t: 'list', v: 2, files: st.mine.map((f) => ({ id: f.id, name: f.name, size: f.size, type: f.type, kind: f.kind, text: f.text || undefined })) }); }

  /* ---------- Senden (eigener Kanal je Datei) */
  async function sendFile(f) {
    if (f.state === 'sending' || !st.pc) return;
    f.state = 'sending';
    f.sent = 0;
    emit();
    try {
      const ch = st.pc.createDataChannel(`x:${f.id}:${uid()}`, { ordered: true });
      ch.binaryType = 'arraybuffer';
      ch.bufferedAmountLowThreshold = 1024 * 1024;
      await new Promise((res, rej) => { const to = setTimeout(() => rej(new Error('Zeit')), 20000); ch.onopen = () => { clearTimeout(to); res(); }; ch.onclose = () => { clearTimeout(to); rej(new Error('zu')); }; });
      ch.send(JSON.stringify({ t: 'hdr', id: f.id, kind: 'file', name: f.name, size: f.size }));
      const cs = Math.max(16 * 1024, Math.min(256 * 1024, (st.pc.sctp?.maxMessageSize || 65536) - 1024));
      for (let off = 0; off < f.size; off += 4 * 1024 * 1024) {
        const block = new Uint8Array(await f.file.slice(off, Math.min(f.size, off + 4 * 1024 * 1024)).arrayBuffer());
        for (let o = 0; o < block.length; o += cs) {
          if (ch.bufferedAmount > 8 * 1024 * 1024) await new Promise((r) => { const d = () => { ch.removeEventListener('bufferedamountlow', d); r(); }; ch.addEventListener('bufferedamountlow', d); setTimeout(d, 2000); });
          if (ch.readyState !== 'open') throw new Error('abgebrochen');
          const part = block.subarray(o, Math.min(block.length, o + cs));
          ch.send(part);
          f.sent += part.byteLength;
        }
        emit();
      }
      ch.send(JSON.stringify({ t: 'end' }));
      f.state = 'sent';
    } catch {
      f.state = 'ready';
    }
    emit();
  }
  function addFiles(list) {
    for (const file of list) st.mine.push({ id: uid(), name: file.name, size: file.size, type: file.type || '', kind: kindOf(file.name, file.type), file, state: 'ready', sent: 0 });
    sendList();
    emit();
  }
  function addText(text) {
    text = String(text || '').trim().slice(0, 20000);
    if (!text) return;
    st.mine.push({ id: uid(), name: text.length > 60 ? `${text.slice(0, 57)}…` : text, size: new Blob([text]).size, type: 'text/plain', kind: 'text', text, state: 'ready' });
    sendList();
    emit();
  }

  /* ---------- Empfangen (im Speicher sammeln) */
  const rxs = new Map();
  function bindRx(ch) {
    ch.binaryType = 'arraybuffer';
    const rx = { f: null, parts: [], files: [], cur: null };
    ch.onmessage = (e) => {
      if (typeof e.data !== 'string') {
        if (!rx.f) return;
        (rx.cur ? rx.cur.parts : rx.parts).push(e.data);
        rx.f.got += e.data.byteLength;
        if (!rx.t || performance.now() - rx.t > 150) { rx.t = performance.now(); emit(); }
        return;
      }
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'hdr') {
        const f = st.theirs.find((x) => x.id === String(m.id));
        if (!f || rxs.has(f.id)) return ch.close();
        rx.f = f;
        rxs.set(f.id, rx);
        f.state = 'loading';
        f.got = 0;
        emit();
      } else if (m.t === 'file' && rx.f) rx.cur = { rel: String(m.rel || 'datei'), parts: [] };
      else if (m.t === 'eof' && rx.cur) { rx.files.push({ name: rx.cur.rel.split('/').pop(), blob: new Blob(rx.cur.parts) }); rx.cur = null; }
      else if (m.t === 'end' && rx.f) {
        const f = rx.f;
        f.blobs = rx.files.length ? rx.files : [{ name: f.name, blob: new Blob(rx.parts, { type: f.type || '' }) }];
        f.state = 'done';
        rxs.delete(f.id);
        tx({ t: 'done', id: f.id });
        try { ch.close(); } catch { /* egal */ }
        toast(`„${f.name}“ empfangen`);
        if (navigator.vibrate) navigator.vibrate([20, 40, 20]);
        emit();
      }
    };
    ch.onclose = () => { if (rx.f && rx.f.state === 'loading') { rx.f.state = 'ready'; rxs.delete(rx.f.id); emit(); } };
  }

  function drop() {
    clearTimeout(st.watch);
    st.making = false;
    try { st.dc?.close(); } catch { /* egal */ }
    try { st.pc?.close(); } catch { /* egal */ }
    st.dc = null; st.pc = null; st.peer = ''; st.theirs = [];
  }
  async function leave() {
    clearTimeout(st.joinTimer);
    st.early = [];
    drop();
    try { st.room?.leave(); } catch { /* egal */ }
    st.room = null; st.mine = []; st.code = ''; st.role = ''; st.peerName = '';
    set('idle');
  }

  /* ---------------------------------------------------------------- Bildschirm */
  function screen() {
    return {
      title: 'Live-Transfer',
      render(pg) {
        const draw = () => {
          if (st.status === 'idle') {
            pg.innerHTML = `
              <div class="glass card center" style="padding:22px 16px">
                <div class="pulse">${I.xfer}</div>
                <h2 style="margin:12px 0 6px;font-size:22px">Handy ⇄ PC</h2>
                <p class="muted" style="margin:0 0 18px;font-size:15px;line-height:1.4">Dateien, Fotos und Text direkt zwischen Handy und Hub – verschlüsselt, ohne Server dazwischen.</p>
                <div class="btn-row"><button class="btn" data-host>${I.up} Senden</button><button class="btn tint" data-join>${I.down} Empfangen</button></div>
              </div>
              <p class="caption">So geht's</p>
              <div class="list glass plain">
                <div class="row"><span class="badge" style="background:var(--blue)">1</span><div class="grow"><span class="t wrap">Am PC: Hub → Live-Transfer</span></div></div>
                <div class="row"><span class="badge" style="background:var(--blue)">2</span><div class="grow"><span class="t wrap">Eine Seite tippt „Senden“ und zeigt den Code</span></div></div>
                <div class="row"><span class="badge" style="background:var(--blue)">3</span><div class="grow"><span class="t wrap">Die andere gibt den Code bei „Empfangen“ ein</span></div></div>
              </div>
              <p class="foot">Im gleichen WLAN geht es am schnellsten. Mit Konto klappt es über einen Umweg-Server auch aus dem Mobilfunknetz.</p>`;
            return;
          }
          const ok = st.status === 'connected';
          const busy = ['joining', 'connecting'].includes(st.status);
          pg.innerHTML = `
            <div class="glass card center" style="padding:20px 16px">
              <div class="pulse ${ok ? 'ok' : ''}">${ok ? I.check : I.xfer}</div>
              <h2 style="margin:10px 0 4px;font-size:20px">${ok ? `Verbunden mit ${esc(st.peerName)}` : st.status === 'waiting' ? 'Warte auf den PC …' : st.status === 'failed' ? 'Nicht verbunden' : 'Verbinde …'}</h2>
              ${st.role === 'host' && !ok ? `<div class="code-box">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div><p class="muted" style="margin:0;font-size:15px">Gib diesen Code am PC unter „Empfangen“ ein.</p>` : ''}
              ${st.error ? `<p style="color:var(--red);font-size:15px;margin:8px 0 0">${esc(st.error)}</p>` : busy ? `<p class="muted" style="font-size:15px;margin:6px 0 0">Code ${esc(st.code)}</p>` : ''}
            </div>
            ${ok ? `
              <div class="section-h"><h2>Vom PC</h2></div>
              ${st.theirs.length ? `<div class="list glass">${st.theirs.map((f) => `<div class="row"><span class="ico ${f.kind === 'image' ? 'c-orange' : f.kind === 'video' ? 'c-purple' : f.kind === 'text' ? 'c-yellow' : f.kind === 'folder' ? 'c-blue' : 'c-gray'}">${I[f.kind === 'image' || f.kind === 'video' ? 'image' : f.kind === 'text' ? 'text' : f.kind === 'folder' ? 'folder' : 'file']}</span><div class="grow"><span class="t">${esc(f.name)}</span><span class="s">${f.kind === 'text' ? 'Text' : fmtSize(f.size)}${f.state === 'loading' ? ` · ${Math.round((f.got / Math.max(1, f.size)) * 100)} %` : ''}</span>${f.state === 'loading' ? `<div class="prog"><i style="width:${(f.got / Math.max(1, f.size)) * 100}%"></i></div>` : ''}</div>${f.kind === 'text' ? `<button class="btn sm tint" data-copy="${esc(f.id)}">Kopieren</button>` : f.state === 'done' ? `<button class="btn sm green" data-save="${esc(f.id)}">Sichern</button>` : f.state === 'loading' ? '' : `<button class="btn sm tint" data-get="${esc(f.id)}">Laden</button>`}</div>`).join('')}</div>` : '<p class="foot" style="margin-top:0">Der PC hat noch nichts angehängt.</p>'}
              <div class="section-h"><h2>Vom Handy</h2></div>
              ${st.mine.length ? `<div class="list glass">${st.mine.map((f) => `<div class="row"><span class="ico ${f.kind === 'text' ? 'c-yellow' : 'c-blue'}">${I[f.kind === 'text' ? 'text' : f.kind === 'image' ? 'image' : 'file']}</span><div class="grow"><span class="t">${esc(f.name)}</span><span class="s">${f.state === 'delivered' ? 'Am PC gespeichert ✓' : f.state === 'sending' ? `Sende … ${Math.round((f.sent / Math.max(1, f.size)) * 100)} %` : f.state === 'sent' ? 'Gesendet' : 'Bereit – der PC tippt auf „Laden“'}</span></div></div>`).join('')}</div>` : ''}
              <div class="btn-row" style="margin-top:12px"><label class="btn tint">${I.image} Fotos & Dateien<input type="file" multiple hidden data-pick /></label><button class="btn gray" data-text>${I.text} Text</button></div>` : ''}
            <button class="btn block red" style="margin-top:18px" data-leave>${ok ? 'Trennen' : 'Abbrechen'}</button>`;
        };
        pg.addEventListener('click', (e) => {
          const t = e.target.closest('button');
          if (!t) return;
          if (t.matches('[data-host]')) host();
          else if (t.matches('[data-join]')) askCode();
          else if (t.matches('[data-leave]')) leave();
          else if (t.dataset.get) { tx({ t: 'get', id: t.dataset.get }); const f = st.theirs.find((x) => x.id === t.dataset.get); if (f) { f.state = 'loading'; emit(); } }
          else if (t.dataset.copy) UI.copy(st.theirs.find((x) => x.id === t.dataset.copy)?.text || '');
          else if (t.dataset.save) saveRx(st.theirs.find((x) => x.id === t.dataset.save));
          else if (t.matches('[data-text]')) textSheet();
        });
        pg.addEventListener('change', (e) => { if (e.target.matches('[data-pick]')) addFiles([...e.target.files]); });
        draw();
        st.listeners.add(draw);
        return () => st.listeners.delete(draw);
      },
    };
  }
  function askCode() {
    UI.sheet.open(`<h3>Code eingeben</h3><form class="stack" data-f><input class="field code-input" maxlength="6" autocomplete="off" autocapitalize="characters" placeholder="ABC123" /><button class="btn block">Verbinden</button></form><p class="foot center">Den Code zeigt der PC nach einem Tipp auf „Senden“.</p>`, (b) => {
      const inp = b.querySelector('input');
      setTimeout(() => inp.focus(), 350);
      b.querySelector('[data-f]').onsubmit = (e) => { e.preventDefault(); UI.sheet.close(); join(inp.value); };
    });
  }
  function textSheet() {
    UI.sheet.open(`<h3>Text senden</h3><form class="stack" data-f><textarea class="field" placeholder="Text, Link, Adresse …"></textarea><button class="btn block">Anhängen</button></form>`, (b) => {
      b.querySelector('[data-f]').onsubmit = (e) => { e.preventDefault(); addText(b.querySelector('textarea').value); UI.sheet.close(); };
    });
  }
  async function saveRx(f) {
    if (!f?.blobs) return;
    for (const { name, blob } of f.blobs) {
      const file = new File([blob], name, { type: blob.type });
      if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); continue; } catch (e) { if (e.name === 'AbortError') return; } }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    }
  }

  window.Transfer = { screen };
})();
