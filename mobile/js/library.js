'use strict';
/*
 * Mediathek: Wallpaper-Bibliothek (Cloudflare R2, wie src/main/cloud-library.js) und Revolution Cloud
 * (Cloudflare-Worker, wie src/main/cloud-drive.js) – beide mit dem Hub-Konto.
 */
(function () {
  const { esc, I, toast, R, store, empty, fmtSize, seg, segBind } = UI;
  const { Acct } = RevFB;
  const R2 = 'https://pub-7ec1cfdd23eb4d88ac17e63a5bfd016a.r2.dev';
  const CLOUD = 'https://revolution-cloud.zenkerarmin97.workers.dev';
  const VIDEO = /\.(mp4|webm|mov|mkv)$/i;
  const r2url = (rel) => `${R2}/${String(rel).split('/').map(encodeURIComponent).join('/')}`;
  const r2fetchBase = () => (Hub.proxy ? '/proxy/r2' : R2); // R2 sendet keine CORS-Header → lokal über den Proxy

  const L = (window.Library = { items: null, usage: null, view: store.get('lib-view', 'wall') });

  async function loadIndex(force) {
    if (L.items && !force) return L.items;
    const r = await fetch(`${r2fetchBase()}/index.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const raw = await r.json();
    L.items = (raw.items || []).filter((x) => x && /^[a-z0-9-]{3,80}$/.test(x.id) && typeof x.file === 'string' && !x.file.includes('..')).map((x) => ({ id: x.id, name: String(x.name || 'Hintergrund').slice(0, 80), cat: String(x.cat || 'Premium').slice(0, 40), w: x.w, h: x.h, size: Number(x.size) || 0, video: VIDEO.test(x.file), file: x.file, thumb: r2url(x.thumb || `thumbs/${x.id}.jpg`), full: r2url(`full/${x.file}`), proxied: `${r2fetchBase()}/full/${String(x.file).split('/').map(encodeURIComponent).join('/')}` }));
    return L.items;
  }

  /* ---------------------------------------------------------------- Cloud-Aufrufe */
  async function cloud(path, opts = {}) {
    const t = await Acct.token();
    const r = await fetch(`${CLOUD}${path}`, { ...opts, headers: { authorization: `Bearer ${t}`, ...(opts.headers || {}) } });
    const j = await r.json().catch(() => null);
    if (!j?.ok) throw new Error(j?.error || `Cloud-Fehler (${r.status})`);
    return j;
  }
  L.loadUsage = async (force) => {
    if (Hub.demo) { L.usage = { plan: 'max', quota: 300 * 1024 ** 3, used: 18.4 * 1024 ** 3, files: 213 }; Hub.emit(); return; }
    if (!Acct.signedIn || (L.usage && !force)) return;
    try { L.usage = await cloud('/usage'); } catch (e) { L.usage = null; L.usageErr = e.message; }
    Hub.emit();
  };

  /* ---------------------------------------------------------------- Download aufs Handy */
  async function saveBlob(blob, name) {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
  }
  async function fetchWithProgress(url, opts, onP) {
    const r = await fetch(url, opts);
    if (!r.ok) throw new Error(`Download fehlgeschlagen (${r.status})`);
    const total = Number(r.headers.get('content-length')) || 0;
    if (!r.body || !total) return r.blob();
    const reader = r.body.getReader();
    const parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      onP?.(got / total);
    }
    return new Blob(parts, { type: r.headers.get('content-type') || '' });
  }
  /* ---------- Wallpaper-Kontingent – dieselbe Regel und derselbe Zähler wie im Hub (src/main/main.js, WP_LIMIT/wpUse):
     Ohne Abo insgesamt 10, Pro 50, Max unbegrenzt. Gezählt werden verschiedene Wallpaper („p:<id>“) in
     data.profile.wpUsed im Konto – ein schon verwendetes Wallpaper kostet nichts mehr, egal ob am PC oder am Handy.
     Ohne Konto zählt das Handy lokal. */
  const WP_LIMIT = { free: 10, pro: 50, max: Infinity };
  const wpTier = () => (Hub.demo ? 'max' : Hub.plan?.plan === 'max' ? 'max' : Hub.plan?.plan === 'pro' ? 'pro' : 'free');
  const shared = () => !Hub.demo && Acct.signedIn && Boolean(Hub.data);
  const wpUsed = () => new Set(shared() ? (Array.isArray(Hub.data?.profile?.wpUsed) ? Hub.data.profile.wpUsed : []) : store.get('wp-used', []));
  function wpQuota() {
    const used = wpUsed().size;
    const limit = WP_LIMIT[wpTier()];
    return { tier: wpTier(), used, limit, left: Math.max(0, limit - used) };
  }
  const wpAllowed = (id) => { const u = wpUsed(); return u.has(`p:${id}`) || u.size < WP_LIMIT[wpTier()]; };
  const limitText = (t) => `Du hast schon ${WP_LIMIT[t]} Wallpaper verwendet – ${t === 'pro' ? 'mit Revolution Max sind es unbegrenzt viele' : 'mit Revolution Pro sind es 50, mit Max unbegrenzt viele'}. Bereits verwendete kannst du jederzeit wieder laden.`;
  /** Wallpaper als verwendet eintragen (vor dem Laden, wie wpUse im Hub). Wirft, wenn das Kontingent voll ist. */
  async function wpUse(id) {
    const key = `p:${id}`;
    if (Hub.demo) return;
    const t = wpTier();
    if (!shared()) {
      const u = new Set(store.get('wp-used', []));
      if (u.has(key)) return;
      if (u.size >= WP_LIMIT[t]) throw new Error(limitText(t));
      store.set('wp-used', [...u, key]);
      return;
    }
    // frisch aus dem Konto lesen, damit ein PC-Stand nicht überschrieben wird
    const r = await Acct.hubData();
    if (!r.data) throw new Error('Dein Konto ist noch nicht vom Hub eingerichtet – melde dich einmal im Hub am PC an.');
    const data = r.data;
    const profile = data.profile && typeof data.profile === 'object' ? data.profile : (data.profile = {});
    const u = new Set(Array.isArray(profile.wpUsed) ? profile.wpUsed : []);
    if (!u.has(key)) {
      if (u.size >= WP_LIMIT[t]) { Hub.data = data; throw new Error(limitText(t)); }
      profile.wpUsed = [...u, key];
      const now = Date.now();
      data.updatedAt = now;
      // nur data + updatedAt (wie der Hub-Upload) – andere Felder des Konto-Dokuments bleiben unberührt
      await Acct.mergeDoc(`revhub_accounts/${Acct.session.uid}`, { data: JSON.stringify(data), updatedAt: now });
    }
    Hub.data = data;
    Hub.emit();
  }

  /* ---------------------------------------------------------------- Bildschirme */
  function screen() {
    return {
      title: 'Mediathek',
      render(pg) {
        pg.innerHTML = `${seg([['wall', 'Wallpaper'], ['cloud', 'Revolution Cloud']], L.view, 'lib')}<div data-body style="margin-top:14px"></div>`;
        const body = pg.querySelector('[data-body]');
        let cleanup = null;
        const show = (v) => { L.view = v; store.set('lib-view', v); cleanup?.(); cleanup = v === 'wall' ? wallView(body) : cloudView(body, ''); };
        segBind(pg, show);
        show(L.view);
        return () => cleanup?.();
      },
    };
  }

  function wallView(body) {
    let cat = 'Alle';
    let alive = true;
    const draw = (items) => {
      const cats = ['Alle', ...new Set(items.map((x) => x.cat))];
      const list = items.filter((x) => cat === 'Alle' || x.cat === cat);
      const q = wpQuota();
      const scope = shared() ? 'gemeinsam mit dem Hub' : Hub.demo ? 'Demo' : 'ohne Konto nur auf diesem Handy';
      body.innerHTML = `<div class="chips">${cats.map((c) => `<button class="chip ${c === cat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
        <p class="foot" style="margin:0 4px 12px">${items.length} Hintergründe · ${q.limit === Infinity ? 'unbegrenzt mit Revolution Max' : `${q.used} von ${q.limit} Wallpapern verwendet (${scope})${q.tier === 'free' ? ' · Pro: 50, Max: unbegrenzt' : ' · Max: unbegrenzt'}`}</p>
        <div class="wp-grid">${list.slice(0, 120).map((x) => `<button class="wp" data-wp="${esc(x.id)}"><img loading="lazy" src="${esc(x.thumb)}" alt="" />${x.video ? '<span class="vid">LIVE</span>' : ''}<span class="cap">${esc(x.name)}</span></button>`).join('')}</div>`;
    };
    body.innerHTML = '<div class="spinner"></div>';
    loadIndex()
      .then((items) => alive && draw(items))
      .catch((e) => { if (alive) body.innerHTML = empty('image', 'Bibliothek nicht erreichbar', `Die Wallpaper-Bibliothek konnte nicht geladen werden (${e.message}).`); });
    const onClick = (e) => {
      const c = e.target.closest('[data-cat]');
      if (c) { cat = c.dataset.cat; draw(L.items); return; }
      const w = e.target.closest('[data-wp]');
      if (w) openWall(L.items.find((x) => x.id === w.dataset.wp));
    };
    body.addEventListener('click', onClick);
    return () => { alive = false; body.removeEventListener('click', onClick); };
  }

  function openWall(x) {
    if (!x) return;
    R.push({
      title: x.name,
      render(pg) {
        pg.innerHTML = `
          <div class="wp-full glass">${x.video ? `<video src="${esc(x.full)}" poster="${esc(x.thumb)}" autoplay muted loop playsinline></video>` : `<img src="${esc(x.thumb)}" alt="" />`}</div>
          <div class="list glass plain">
            <div class="row"><div class="grow"><span class="t">Kategorie</span></div><span class="v">${esc(x.cat)}</span></div>
            <div class="row"><div class="grow"><span class="t">Art</span></div><span class="v">${x.video ? 'Live-Wallpaper (Video)' : 'Bild'}</span></div>
            <div class="row"><div class="grow"><span class="t">Auflösung</span></div><span class="v">${x.w && x.h ? `${x.w} × ${x.h}` : '–'}</span></div>
            <div class="row"><div class="grow"><span class="t">Größe</span></div><span class="v">${fmtSize(x.size)}</span></div>
          </div>
          <div class="stack" style="margin-top:16px">
            <button class="btn block" data-dl-still>${I.down} Fürs Handy laden${x.video ? ' (Standbild)' : ''}</button>
            ${x.video ? `<button class="btn block tint" data-dl-full>${I.down} Video laden · ${fmtSize(x.size)}</button>` : ''}
            <button class="btn block gray" data-appbg>${I.image} Als App-Hintergrund</button>
            <div class="prog" data-prog hidden><i style="width:0"></i></div>
          </div>
          <p class="foot">Danach in Fotos öffnen und „Als Hintergrund verwenden“ wählen. Live-Wallpaper als Video lassen sich auf dem iPhone über die Kurzbefehle-App oder auf Android mit einer Video-Wallpaper-App nutzen.</p>`;
        const prog = pg.querySelector('[data-prog]');
        const dl = async (url, name, bytes) => {
          if (!wpAllowed(x.id)) return toast(limitText(wpTier()), 4500);
          if (bytes > 80 * 1024 * 1024 && !confirm(`Das Video ist ${fmtSize(bytes)} groß. Wirklich laden?`)) return;
          try { await wpUse(x.id); } catch (e) { return toast(e.message, 4500); }
          prog.hidden = false;
          try {
            const blob = await fetchWithProgress(url, {}, (p) => (prog.firstChild.style.width = `${Math.round(p * 100)}%`));
            await saveBlob(blob, name);
          } catch (e) {
            // ohne CORS (z. B. veröffentlicht ohne Proxy): Original im neuen Tab öffnen, dort lange drücken → sichern
            window.open(url.replace(/^\/proxy\/r2/, R2), '_blank');
            toast('Im neuen Tab öffnen und lange drücken zum Sichern.');
          }
          prog.hidden = true;
        };
        const ext = (x.file.match(/\.[a-z0-9]+$/i) || ['.jpg'])[0];
        pg.querySelector('[data-dl-still]').onclick = () => dl(`${r2fetchBase()}/${x.thumb.slice(R2.length + 1)}`, `${x.name}.jpg`, 0);
        const full = pg.querySelector('[data-dl-full]');
        if (full) full.onclick = () => dl(x.proxied, `${x.name}${ext}`, x.size);
        pg.querySelector('[data-appbg]').onclick = () => { store.set('appbg', x.thumb); applyBg(); toast('App-Hintergrund gesetzt'); };
      },
    });
  }

  function applyBg() {
    const u = store.get('appbg', '');
    const w = document.getElementById('wall');
    w.style.backgroundImage = u ? `url("${u}")` : '';
    w.classList.toggle('on', Boolean(u));
  }
  document.addEventListener('DOMContentLoaded', applyBg);

  /* ---------------------------------------------------------------- Revolution Cloud */
  function cloudView(body, prefix) {
    let alive = true;
    const draw = async () => {
      if (!Hub.signedIn) { body.innerHTML = empty('cloud', 'Revolution Cloud', 'Melde dich an, um deine Cloud-Dateien vom PC zu sehen.', '<button class="btn" data-login>Anmelden</button>'); body.querySelector('[data-login]').onclick = () => R.go('profile'); return; }
      body.innerHTML = '<div class="spinner"></div>';
      let list;
      try {
        if (Hub.demo) await L.loadUsage(), list = { folders: ['Clips/', 'Bilder/'], files: [{ path: 'Präsentation.pdf', size: 2.4e6, at: Date.now() - 864e5 }, { path: 'Setup-Foto.jpg', size: 3.1e6, at: Date.now() - 3 * 864e5 }] };
        else { await L.loadUsage(); list = await cloud(`/list?prefix=${encodeURIComponent(prefix)}`); }
      } catch (e) {
        if (alive) body.innerHTML = empty('cloud', 'Cloud nicht erreichbar', e.message);
        return;
      }
      if (!alive) return;
      const u = L.usage;
      const noPlan = u && !u.quota;
      body.innerHTML = `
        ${u ? `<div class="glass card" style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px"><b>${u.quota ? `${fmtSize(u.used)} von ${fmtSize(u.quota)}` : 'Kein Cloud-Speicher'}</b><span class="plan ${u.plan === 'max' ? 'max' : u.plan === 'pro' ? 'pro' : 'free'}" style="margin:0">${u.plan === 'max' ? 'MAX · 300 GB' : u.plan === 'pro' ? 'PRO · 10 GB' : 'FREE'}</span></div><div class="meter"><i style="width:${u.quota ? Math.min(100, (u.used / u.quota) * 100).toFixed(1) : 0}%"></i></div>${noPlan ? '<p class="foot" style="margin:10px 0 0">Cloud-Speicher gibt es mit Revolution Pro (10 GB) oder Max (300 GB).</p>' : ''}</div>` : ''}
        ${prefix ? `<p class="caption" style="margin-top:0">${esc(prefix)}</p>` : ''}
        ${list.folders.length || list.files.length ? `<div class="list glass">${list.folders.map((f) => `<button class="row" data-folder="${esc(f)}"><span class="ico c-blue">${I.folder}</span><div class="grow"><span class="t">${esc(f.slice(prefix.length).replace(/\/$/, ''))}</span></div><span class="chev">${I.chev}</span></button>`).join('')}${list.files.map((f) => `<button class="row" data-file="${esc(f.path)}" data-size="${f.size}"><span class="ico ${/\.(mp4|webm|mov)$/i.test(f.path) ? 'c-purple' : /\.(png|jpe?g|webp|gif)$/i.test(f.path) ? 'c-orange' : 'c-gray'}">${/\.(png|jpe?g|webp|gif|mp4|webm|mov)$/i.test(f.path) ? I.image : I.file}</span><div class="grow"><span class="t">${esc(f.path.slice(prefix.length))}</span><span class="s">${fmtSize(f.size)} · ${new Date(f.at).toLocaleDateString('de-DE')}</span></div></button>`).join('')}</div>` : empty('folder', 'Hier ist noch nichts', 'Lade Dateien vom Handy hoch oder sichere Clips im Hub am PC in die Cloud.')}
        ${noPlan ? '' : `<label class="btn block tint" style="margin-top:16px">${I.up} Datei hochladen<input type="file" data-up hidden multiple /></label><div class="prog" data-prog hidden><i style="width:0"></i></div>`}
        <p class="foot">Bis 90 MB pro Datei vom Handy. Größere Dateien (z. B. Clips) lädt der Hub am PC in Teilen hoch.</p>`;
    };
    const onClick = async (e) => {
      const fo = e.target.closest('[data-folder]');
      if (fo) {
        const p = fo.dataset.folder;
        R.push({ title: p.slice(prefix.length).replace(/\/$/, ''), render: (pg) => cloudView(pg, p) });
        return;
      }
      const fi = e.target.closest('[data-file]');
      if (fi) fileSheet(fi.dataset.file, Number(fi.dataset.size), draw);
    };
    const onChange = async (e) => {
      if (!e.target.matches('[data-up]')) return;
      const files = [...e.target.files];
      const prog = body.querySelector('[data-prog]');
      for (const f of files) {
        if (f.size > 90 * 1024 * 1024) { toast(`„${f.name}“ ist größer als 90 MB.`); continue; }
        if (Hub.demo) { toast('In der Demo wird nichts hochgeladen.'); break; }
        prog.hidden = false;
        try {
          await upload(`${prefix}${f.name}`, f, (p) => (prog.firstChild.style.width = `${Math.round(p * 100)}%`));
          toast(`„${f.name}“ hochgeladen`);
        } catch (err) { toast(err.message); }
      }
      L.loadUsage(true);
      draw();
    };
    body.addEventListener('click', onClick);
    body.addEventListener('change', onChange);
    draw();
    return () => { alive = false; body.removeEventListener('click', onClick); body.removeEventListener('change', onChange); };
  }

  async function upload(path, file, onP) {
    const t = await Acct.token();
    return new Promise((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('PUT', `${CLOUD}/file?path=${encodeURIComponent(path)}`);
      x.setRequestHeader('authorization', `Bearer ${t}`);
      x.setRequestHeader('content-type', file.type || 'application/octet-stream');
      x.upload.onprogress = (e) => e.lengthComputable && onP(e.loaded / e.total);
      x.onload = () => { let j = null; try { j = JSON.parse(x.responseText); } catch { /* egal */ } j?.ok ? resolve() : reject(new Error(j?.error || `Hochladen fehlgeschlagen (${x.status})`)); };
      x.onerror = () => reject(new Error('Keine Verbindung zur Cloud.'));
      x.send(file);
    });
  }

  function fileSheet(path, size, redraw) {
    const name = path.split('/').pop();
    UI.sheet.open(`<h3>${esc(name)}</h3><p class="foot center" style="margin:-8px 0 16px">${fmtSize(size)}</p><div class="stack"><button class="btn block" data-dl>${I.down} Aufs Handy laden</button><div class="prog" data-prog hidden><i style="width:0"></i></div><button class="btn block red" data-del>${I.trash} Aus der Cloud löschen</button><button class="btn block gray" data-x>Abbrechen</button></div>`, (b) => {
      b.querySelector('[data-x]').onclick = () => UI.sheet.close();
      b.querySelector('[data-dl]').onclick = async () => {
        if (Hub.demo) return toast('In der Demo gibt es keine echten Dateien.');
        const prog = b.querySelector('[data-prog]');
        prog.hidden = false;
        try {
          const base = Hub.proxy ? '/proxy/cloud' : CLOUD; // der Worker sendet beim Download (noch) keinen CORS-Header
          const blob = await fetchWithProgress(`${base}/file?path=${encodeURIComponent(path)}`, { headers: { authorization: `Bearer ${await Acct.token()}` } }, (p) => (prog.firstChild.style.width = `${Math.round(p * 100)}%`));
          await saveBlob(blob, name);
          UI.sheet.close();
        } catch (e) {
          toast(Hub.proxy ? e.message : 'Download direkt vom Handy kommt mit dem nächsten Cloud-Update (CORS).');
        }
        prog.hidden = true;
      };
      b.querySelector('[data-del]').onclick = async () => {
        if (Hub.demo) return toast('In der Demo wird nichts gelöscht.');
        if (!confirm(`„${name}“ endgültig aus der Cloud löschen?`)) return;
        try { await cloud(`/file?path=${encodeURIComponent(path)}`, { method: 'DELETE' }); toast('Gelöscht'); UI.sheet.close(); L.loadUsage(true); redraw(); } catch (e) { toast(e.message); }
      };
    });
  }

  L.screen = screen;
})();
