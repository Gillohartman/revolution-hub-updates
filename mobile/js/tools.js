'use strict';
/* Tools: Rechner, Uhr, Wetter, Passwort-Generator, Stocks (Simulation), Notizen, Agenda, Live-Transfer, Fernbedienung (später). */
(function () {
  const { $, $$, esc, I, toast, R, store, seg, segBind, empty, copy } = UI;

  /* ================================================================ Rechner */
  function calcScreen() {
    return {
      title: 'Rechner',
      render(pg, el) {
        el.style.paddingBottom = 'calc(var(--sab) + var(--tabh) + 30px)';
        let cur = '0', acc = null, op = null, fresh = true, expr = '';
        const fmt = (s) => { if (s === 'Fehler') return s; const [a, b] = String(s).split('.'); const n = Number(a); return `${(a.startsWith('-') ? '-' : '') + Math.abs(n).toLocaleString('de-DE')}${b !== undefined ? `,${b}` : ''}`; };
        const num = (x) => (x === 'Fehler' ? NaN : Number(x));
        const apply = (a, b, o) => (o === '+' ? a + b : o === '−' ? a - b : o === '×' ? a * b : b === 0 ? NaN : a / b);
        const clean = (v) => (!Number.isFinite(v) ? 'Fehler' : String(Number(v.toPrecision(12))));
        pg.innerHTML = `<div class="calc" style="min-height:calc(100vh - 230px)"><div class="calc-expr" data-e></div><div class="calc-out" data-o>0</div><div class="calc-keys">${[['AC', 'fn'], ['±', 'fn'], ['%', 'fn'], ['÷', 'op'], ['7'], ['8'], ['9'], ['×', 'op'], ['4'], ['5'], ['6'], ['−', 'op'], ['1'], ['2'], ['3'], ['+', 'op'], ['0', 'zero'], [','], ['=', 'op']].map(([k, c = '']) => `<button class="ck ${c}" data-k="${k}">${k}</button>`).join('')}</div></div>`;
        const out = pg.querySelector('[data-o]');
        const ex = pg.querySelector('[data-e]');
        const show = () => {
          const s = fmt(cur);
          out.textContent = s;
          out.style.fontSize = s.length > 9 ? `${Math.max(36, 76 - (s.length - 9) * 6)}px` : '';
          ex.textContent = expr;
          pg.querySelector('[data-k="AC"]').textContent = cur !== '0' && !fresh ? 'C' : 'AC';
          $$('.ck.op', pg).forEach((b) => b.classList.toggle('sel', b.dataset.k === op && fresh && b.dataset.k !== '='));
        };
        pg.addEventListener('click', (e) => {
          const b = e.target.closest('[data-k]');
          if (!b) return;
          const k = b.dataset.k;
          if (navigator.vibrate) navigator.vibrate(4);
          if (/^\d$/.test(k)) { cur = fresh || cur === '0' ? k : cur.length < 12 ? cur + k : cur; fresh = false; }
          else if (k === ',') { if (fresh) { cur = '0.'; fresh = false; } else if (!cur.includes('.')) cur += '.'; }
          else if (k === 'AC') { if (b.textContent === 'C') { cur = '0'; fresh = true; } else { cur = '0'; acc = null; op = null; expr = ''; fresh = true; } }
          else if (k === '±') cur = cur.startsWith('-') ? cur.slice(1) : cur === '0' ? cur : `-${cur}`;
          else if (k === '%') cur = clean(num(cur) / 100);
          else if (k === '=') { if (op !== null && acc !== null) { expr = `${fmt(acc)} ${op} ${fmt(cur)} =`; cur = clean(apply(num(acc), num(cur), op)); acc = null; op = null; fresh = true; } }
          else { if (op && acc !== null && !fresh) cur = clean(apply(num(acc), num(cur), op)); acc = cur; op = k; fresh = true; expr = `${fmt(acc)} ${op}`; }
          show();
        });
        show();
      },
    };
  }

  /* ================================================================ Uhr */
  const CITIES = [['Berlin', 'Europe/Berlin'], ['New York', 'America/New_York'], ['Tokio', 'Asia/Tokyo'], ['London', 'Europe/London'], ['Los Angeles', 'America/Los_Angeles'], ['Sydney', 'Australia/Sydney'], ['Dubai', 'Asia/Dubai']];
  function clockScreen() {
    return {
      title: 'Uhr',
      render(pg) {
        let mode = 'world';
        const sw = store.get('sw', { run: false, t0: 0, acc: 0, laps: [] });
        const tm = { end: 0, left: 300000, run: false };
        const fmtMs = (ms) => { const m = Math.floor(ms / 60000); const s = Math.floor((ms % 60000) / 1000); const c = Math.floor((ms % 1000) / 10); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(c).padStart(2, '0')}`; };
        const swNow = () => sw.acc + (sw.run ? Date.now() - sw.t0 : 0);
        const body = document.createElement('div');
        pg.innerHTML = seg([['world', 'Weltuhr'], ['sw', 'Stoppuhr'], ['timer', 'Timer']], mode, 'clk');
        body.style.marginTop = '14px';
        pg.appendChild(body);
        const draw = () => {
          if (mode === 'world') {
            const local = new Date();
            body.innerHTML = `<div class="list glass">${CITIES.map(([n, tz]) => { const t = new Date(local.toLocaleString('en-US', { timeZone: tz })); const diff = Math.round((t - new Date(local.toLocaleString('en-US'))) / 36e5); return `<div class="row" style="min-height:76px"><div class="grow"><span class="s">${diff === 0 ? 'Heute, ±0 Std.' : `Heute, ${diff > 0 ? '+' : ''}${diff} Std.`}</span><span class="t" style="font-size:22px">${esc(n)}</span></div><span class="wc-time">${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span></div>`; }).join('')}</div>`;
          } else if (mode === 'sw') {
            body.innerHTML = `<div class="clock-big" data-sw>${fmtMs(swNow())}</div><div class="round-btns"><button class="rb" data-a="lap">${sw.run ? 'Runde' : 'Zurücks.'}</button><button class="rb ${sw.run ? 'stop' : 'go'}" data-a="go">${sw.run ? 'Stopp' : 'Start'}</button></div>${sw.laps.length ? `<div class="list glass plain laps">${sw.laps.map((l, i) => `<div class="row"><div class="grow"><span class="t">Runde ${sw.laps.length - i}</span></div><span class="v">${fmtMs(l)}</span></div>`).join('')}</div>` : ''}`;
          } else {
            const left = tm.run ? Math.max(0, tm.end - Date.now()) : tm.left;
            const s = Math.ceil(left / 1000);
            body.innerHTML = `<div class="clock-big" data-tm>${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}</div><div class="chips" style="justify-content:center">${[1, 3, 5, 10, 15, 30].map((m) => `<button class="chip ${tm.left === m * 60000 && !tm.run ? 'on' : ''}" data-min="${m}">${m} min</button>`).join('')}</div><div class="round-btns"><button class="rb" data-a="reset">Abbrechen</button><button class="rb ${tm.run ? 'stop' : 'go'}" data-a="tgo">${tm.run ? 'Pause' : 'Start'}</button></div>`;
          }
        };
        segBind(pg, (v) => { mode = v; draw(); });
        body.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.a === 'go') { if (sw.run) { sw.acc += Date.now() - sw.t0; sw.run = false; } else { sw.t0 = Date.now(); sw.run = true; } }
          if (b.dataset.a === 'lap') { if (sw.run) sw.laps.unshift(swNow() - sw.laps.reduce((a, x) => a + x, 0)); else { sw.acc = 0; sw.laps = []; } }
          if (b.dataset.min) { tm.left = Number(b.dataset.min) * 60000; tm.run = false; }
          if (b.dataset.a === 'tgo') { if (tm.run) { tm.left = Math.max(0, tm.end - Date.now()); tm.run = false; } else if (tm.left > 0) { tm.end = Date.now() + tm.left; tm.run = true; if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); } }
          if (b.dataset.a === 'reset') { tm.run = false; tm.left = 300000; }
          store.set('sw', sw);
          draw();
        });
        draw();
        const iv = setInterval(() => {
          if (mode === 'sw' && sw.run) { const el = body.querySelector('[data-sw]'); if (el) el.textContent = fmtMs(swNow()); }
          if (mode === 'timer' && tm.run) {
            const left = tm.end - Date.now();
            if (left <= 0) { tm.run = false; tm.left = 0; toast('⏰ Timer abgelaufen'); if (navigator.vibrate) navigator.vibrate([300, 120, 300]); try { if (Notification.permission === 'granted') new Notification('Timer abgelaufen'); } catch { /* egal */ } draw(); }
            else { const el = body.querySelector('[data-tm]'); const s = Math.ceil(left / 1000); if (el) el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }
          }
          if (mode === 'world' && new Date().getSeconds() === 0) draw();
        }, 47);
        return () => clearInterval(iv);
      },
    };
  }

  /* ================================================================ Wetter (Open-Meteo, ohne Schlüssel) */
  const WMO = (c) => (c === 0 ? ['☀️', 'Klar'] : c <= 2 ? ['🌤️', 'Leicht bewölkt'] : c === 3 ? ['☁️', 'Bewölkt'] : c <= 48 ? ['🌫️', 'Nebel'] : c <= 57 ? ['🌦️', 'Niesel'] : c <= 67 ? ['🌧️', 'Regen'] : c <= 77 ? ['🌨️', 'Schnee'] : c <= 82 ? ['🌧️', 'Schauer'] : c <= 86 ? ['🌨️', 'Schneeschauer'] : ['⛈️', 'Gewitter']);
  async function weatherFor(place) {
    const u = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=7`;
    const j = await (await fetch(u)).json();
    store.set('wx-last', { t: j.current.temperature_2m, city: place.name, at: Date.now() });
    return j;
  }
  function weatherScreen() {
    return {
      title: 'Wetter',
      actions: `<button class="nav-icon" data-wx-search aria-label="Ort suchen">${I.pin}</button>`,
      bindActions(a) { a.querySelector('[data-wx-search]').onclick = () => searchPlace(); },
      render(pg) {
        const load = async () => {
          const place = store.get('wx-place', { name: 'Berlin', lat: 52.52, lon: 13.405 });
          pg.innerHTML = '<div class="spinner"></div>';
          try {
            const j = await weatherFor(place);
            const [e, cond] = WMO(j.current.weather_code);
            const now = new Date();
            const hi = j.hourly.time.map((t, i) => ({ t: new Date(t), v: j.hourly.temperature_2m[i], c: j.hourly.weather_code[i] })).filter((h) => h.t >= new Date(now.getTime() - 36e5)).slice(0, 24);
            const lo = Math.min(...j.daily.temperature_2m_min);
            const hiMax = Math.max(...j.daily.temperature_2m_max);
            pg.innerHTML = `
              <div class="wx-now"><div class="city">${esc(place.name)}</div><div class="temp">${Math.round(j.current.temperature_2m)}°</div><div class="cond">${e} ${cond}</div><div class="muted" style="margin-top:4px">H: ${Math.round(j.daily.temperature_2m_max[0])}°  T: ${Math.round(j.daily.temperature_2m_min[0])}°</div></div>
              <div class="glass card"><p class="caption" style="margin:0 0 12px">Gefühlt ${Math.round(j.current.apparent_temperature)}° · Wind ${Math.round(j.current.wind_speed_10m)} km/h · ${j.current.relative_humidity_2m} % Feuchte</p><div class="hours">${hi.map((h, i) => `<div class="hour"><span>${i === 0 ? 'Jetzt' : `${h.t.getHours()} Uhr`}</span><span class="e">${WMO(h.c)[0]}</span><span>${Math.round(h.v)}°</span></div>`).join('')}</div></div>
              <div class="glass card" style="margin-top:12px"><p class="caption" style="margin:0 0 4px">7-Tage-Vorhersage</p>${j.daily.time.map((d, i) => { const mn = j.daily.temperature_2m_min[i]; const mx = j.daily.temperature_2m_max[i]; const l = ((mn - lo) / Math.max(1, hiMax - lo)) * 100; const w = ((mx - mn) / Math.max(1, hiMax - lo)) * 100; return `<div class="day-row"><b>${i === 0 ? 'Heute' : UI.dayDate(d).toLocaleDateString('de-DE', { weekday: 'short' })}</b><span>${WMO(j.daily.weather_code[i])[0]}</span><span class="muted">${Math.round(mn)}°</span><div class="range"><i style="left:${l}%;width:${Math.max(6, w)}%"></i></div><span style="text-align:right">${Math.round(mx)}°</span></div>`; }).join('')}</div>
              <p class="foot">Daten: Open-Meteo.com</p>`;
          } catch {
            pg.innerHTML = empty('sun', 'Wetter nicht erreichbar', 'Prüfe deine Internetverbindung.');
          }
        };
        load();
        pg._reload = load;
        weatherScreen.reload = load;
      },
    };
  }
  function searchPlace() {
    UI.sheet.open(`<h3>Ort wählen</h3><button class="btn block tint" data-gps>${I.pin} Mein Standort</button><label class="search" style="margin-top:12px">${I.globe}<input data-q placeholder="Stadt suchen" /></label><div data-res></div>`, (b) => {
      const pick = (p) => { store.set('wx-place', p); UI.sheet.close(); weatherScreen.reload?.(); };
      b.querySelector('[data-gps]').onclick = () => navigator.geolocation?.getCurrentPosition((pos) => pick({ name: 'Mein Standort', lat: pos.coords.latitude, lon: pos.coords.longitude }), () => toast('Standort nicht verfügbar'));
      const q = b.querySelector('[data-q]');
      let t = 0;
      q.oninput = () => {
        clearTimeout(t);
        t = setTimeout(async () => {
          if (q.value.trim().length < 2) return;
          try {
            const j = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q.value.trim())}&count=8&language=de`)).json();
            const res = j.results || [];
            b.querySelector('[data-res]').innerHTML = res.length ? `<div class="list glass plain">${res.map((r, i) => `<button class="row" data-i="${i}"><div class="grow"><span class="t">${esc(r.name)}</span><span class="s">${esc([r.admin1, r.country].filter(Boolean).join(', '))}</span></div></button>`).join('')}</div>` : '<p class="foot">Nichts gefunden.</p>';
            b.querySelectorAll('[data-i]').forEach((el) => (el.onclick = () => { const r = res[el.dataset.i]; pick({ name: r.name, lat: r.latitude, lon: r.longitude }); }));
          } catch { /* offline */ }
        }, 300);
      };
      setTimeout(() => q.focus(), 350);
    });
  }

  /* ================================================================ Passwort-Generator */
  function pwScreen() {
    return {
      title: 'Passwort',
      render(pg) {
        const o = store.get('pw', { len: 20, upper: true, digits: true, symbols: true, words: false });
        const WORDS = 'apfel berg blitz brise dach eiche fluss funke garten glas hafen insel jade kiesel komet laterne mond nebel ozean pixel quelle regen sonne stern tiger ufer vogel wolke zebra anker birne kristall lava magnet'.split(' ');
        const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
        const gen = () => {
          if (o.words) return Array.from({ length: Math.max(3, Math.round(o.len / 6)) }, () => { const w = WORDS[rnd(WORDS.length)]; return o.upper ? w[0].toUpperCase() + w.slice(1) : w; }).join('-') + (o.digits ? `-${rnd(100)}` : '');
          let set = 'abcdefghijkmnopqrstuvwxyz';
          if (o.upper) set += 'ABCDEFGHJKLMNPQRSTUVWXYZ';
          if (o.digits) set += '23456789';
          if (o.symbols) set += '!#$%&*+-=?@_';
          return Array.from({ length: o.len }, () => set[rnd(set.length)]).join('');
        };
        const bits = (pw) => { if (o.words) return Math.round((pw.split('-').length) * Math.log2(WORDS.length) + (o.digits ? 6.6 : 0)); let n = 25 + (o.upper ? 24 : 0) + (o.digits ? 8 : 0) + (o.symbols ? 12 : 0); return Math.round(pw.length * Math.log2(n)); };
        let pw = gen();
        const draw = () => {
          const b = bits(pw);
          const lvl = b < 50 ? ['Schwach', '#ff453a', 25] : b < 80 ? ['Gut', '#ff9f0a', 60] : ['Sehr stark', '#30d158', 100];
          pg.innerHTML = `
            <div class="glass card"><div class="pw-out">${esc(pw)}</div><div class="strength"><i style="width:${lvl[2]}%;background:${lvl[1]}"></i></div><p class="foot" style="margin:8px 0 0">${lvl[0]} · ca. ${b} Bit</p></div>
            <div class="btn-row" style="margin-top:14px"><button class="btn" data-copy>${I.copy} Kopieren</button><button class="btn gray" data-new>${I.refresh} Neu</button></div>
            <p class="caption">Optionen</p>
            <div class="list glass plain">
              <div class="row"><div class="grow"><span class="t">Länge</span></div><span class="v">${o.len}</span></div>
              <div class="row"><input type="range" min="8" max="64" value="${o.len}" data-len /></div>
              ${[['words', 'Wörter statt Zeichen'], ['upper', 'Großbuchstaben'], ['digits', 'Zahlen'], ['symbols', 'Sonderzeichen']].map(([k, t]) => `<button class="row" data-opt="${k}"><div class="grow"><span class="t">${t}</span></div><span class="toggle ${o[k] ? 'on' : ''}"></span></button>`).join('')}
            </div>
            <p class="foot">Wird nur auf deinem Handy erzeugt (Zufall aus dem Browser) und nirgends gespeichert.</p>`;
          pg.querySelector('[data-len]').oninput = (e) => { o.len = Number(e.target.value); pw = gen(); store.set('pw', o); const out = pg.querySelector('.pw-out'); out.textContent = pw; pg.querySelector('.row .v').textContent = o.len; };
          pg.querySelector('[data-len]').onchange = () => draw();
        };
        pg.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.matches('[data-copy]')) copy(pw);
          if (b.matches('[data-new]')) { pw = gen(); draw(); }
          if (b.dataset.opt) { o[b.dataset.opt] = !o[b.dataset.opt]; store.set('pw', o); pw = gen(); draw(); }
        });
        draw();
      },
    };
  }

  /* ================================================================ Stocks – Simulation mit Spielgeld */
  const TICKERS = [['RVH', 'Revolution Hub', 182], ['AAPL', 'Apple', 231], ['NVDA', 'NVIDIA', 141], ['MSFT', 'Microsoft', 438], ['TSLA', 'Tesla', 342], ['AMZN', 'Amazon', 207], ['SAP', 'SAP', 236], ['BTC', 'Bitcoin', 94800]];
  const Sim = {
    s: null,
    load() {
      this.s = store.get('stocks', null);
      if (!this.s) {
        // Neues Depot: einen Handelstag Verlauf vorab simulieren, damit Kurse und Linien nicht flach starten
        this.s = { cash: 10000, hold: {}, px: Object.fromEntries(TICKERS.map(([k, , p]) => [k, { p, hist: [p], open: p }])), at: Date.now(), trades: [] };
        for (let i = 0; i < 80; i++) this.step();
      }
      // verpasste Zeit nachholen (max. 200 Schritte)
      const steps = Math.min(200, Math.floor((Date.now() - this.s.at) / 3000));
      for (let i = 0; i < steps; i++) this.step();
      return this.s;
    },
    step() {
      for (const [k] of TICKERS) {
        const x = this.s.px[k];
        const vol = k === 'BTC' ? 0.006 : k === 'RVH' ? 0.005 : 0.0025;
        const drift = (x.open - x.p) / x.open * 0.02;
        const z = Math.sqrt(-2 * Math.log(Math.random() || 1e-9)) * Math.cos(2 * Math.PI * Math.random());
        x.p = Math.max(0.5, x.p * (1 + drift * 0.1 + vol * z));
        x.hist.push(x.p);
        if (x.hist.length > 120) x.hist.shift();
      }
      this.s.at = Date.now();
    },
    save() { store.set('stocks', this.s); },
    worth() { return this.s.cash + Object.entries(this.s.hold).reduce((a, [k, n]) => a + n * this.s.px[k].p, 0); },
  };
  const eur = (v) => v.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' });
  function spark(cv, data, up) {
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth || 64, h = cv.clientHeight || 30;
    cv.width = w * dpr; cv.height = h * dpr;
    const c = cv.getContext('2d');
    c.scale(dpr, dpr);
    const mn = Math.min(...data), mx = Math.max(...data);
    const y = (v) => h - 3 - ((v - mn) / Math.max(1e-9, mx - mn)) * (h - 6);
    const col = up ? '#30d158' : '#ff453a';
    c.beginPath();
    data.forEach((v, i) => { const x = (i / (data.length - 1)) * w; i ? c.lineTo(x, y(v)) : c.moveTo(x, y(v)); });
    c.strokeStyle = col; c.lineWidth = h > 60 ? 2.2 : 1.6; c.lineJoin = 'round'; c.stroke();
    if (h > 60) { c.lineTo(w, h); c.lineTo(0, h); c.closePath(); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, up ? 'rgba(48,209,88,.28)' : 'rgba(255,69,58,.28)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fill(); }
  }
  function stocksScreen() {
    return {
      title: 'Stocks',
      render(pg) {
        const s = Sim.load();
        const draw = () => {
          const w = Sim.worth();
          const d = w - 10000;
          pg.innerHTML = `
            <div class="glass card"><span class="muted" style="font-size:13px;font-weight:600">DEPOT · SPIELGELD</span><div class="big-num">${eur(w)}</div><div style="color:${d >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:600">${d >= 0 ? '+' : ''}${eur(d)} (${((d / 10000) * 100).toFixed(2).replace('.', ',')} %) seit Start</div><div class="muted" style="font-size:14px;margin-top:6px">Bargeld ${eur(s.cash)}</div></div>
            <p class="caption">Markt</p>
            <div class="list glass">${TICKERS.map(([k, n]) => { const x = s.px[k]; const ch = (x.p / x.open - 1) * 100; return `<button class="row tick-row" data-sym="${k}"><div class="grow"><span class="t sym">${k}</span><span class="s">${esc(n)}${s.hold[k] ? ` · ${s.hold[k]} Stk.` : ''}</span></div><canvas data-spark="${k}"></canvas><div style="display:grid;justify-items:end;gap:3px;min-width:84px"><span style="font-variant-numeric:tabular-nums;font-weight:600">${x.p.toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 })}</span><span class="chg ${ch >= 0 ? 'up' : 'down'}" style="height:24px;min-width:70px;font-size:13px">${ch >= 0 ? '+' : ''}${ch.toFixed(2).replace('.', ',')} %</span></div></button>`; }).join('')}</div>
            <div class="btn-row" style="margin-top:16px"><button class="btn red" data-reset>Depot zurücksetzen</button></div>
            <p class="foot">Simulation: Kurse sind erfunden und bewegen sich zufällig. Kein echtes Geld, keine Anlageberatung.</p>`;
          for (const cv of $$('[data-spark]', pg)) { const x = s.px[cv.dataset.spark]; spark(cv, x.hist.slice(-40), x.p >= x.open); }
        };
        pg.addEventListener('click', (e) => {
          const r = e.target.closest('[data-sym]');
          if (r) return R.push(stockDetail(r.dataset.sym));
          if (e.target.closest('[data-reset]') && confirm('Depot auf 10.000 € Spielgeld zurücksetzen?')) { store.set('stocks', null); Sim.load(); Sim.save(); draw(); }
        });
        draw();
        const iv = setInterval(() => { Sim.step(); Sim.save(); if (!pg.closest('.page').hidden) draw(); }, 3000);
        return () => clearInterval(iv);
      },
      onShow() { /* zeichnet im Intervall neu */ },
    };
  }
  function stockDetail(k) {
    const [, name] = TICKERS.find((t) => t[0] === k);
    return {
      title: k,
      render(pg) {
        const s = Sim.s;
        let qty = 1;
        const draw = () => {
          const x = s.px[k];
          const ch = (x.p / x.open - 1) * 100;
          const own = s.hold[k] || 0;
          pg.innerHTML = `
            <div class="muted" style="margin-top:-8px">${esc(name)}</div>
            <div class="big-num" style="margin-top:4px">${x.p.toLocaleString('de-DE', { maximumFractionDigits: 2, minimumFractionDigits: 2 })} €</div>
            <div style="color:${ch >= 0 ? 'var(--green)' : 'var(--red)'};font-weight:600;margin-bottom:12px">${ch >= 0 ? '+' : ''}${ch.toFixed(2).replace('.', ',')} % heute</div>
            <div class="glass card" style="padding:12px"><canvas class="stock-chart" data-chart></canvas></div>
            <div class="list glass plain" style="margin-top:14px"><div class="row"><div class="grow"><span class="t">Im Depot</span></div><span class="v">${own} Stk. · ${eur(own * x.p)}</span></div><div class="row"><div class="grow"><span class="t">Bargeld</span></div><span class="v">${eur(s.cash)}</span></div><div class="row"><div class="grow"><span class="t">Anzahl</span></div><button class="btn sm gray" data-q="-1">−</button><b style="min-width:40px;text-align:center">${qty}</b><button class="btn sm gray" data-q="1">+</button></div></div>
            <div class="btn-row" style="margin-top:14px"><button class="btn green" data-buy ${s.cash < x.p * qty ? 'disabled' : ''}>Kaufen · ${eur(x.p * qty)}</button><button class="btn red" data-sell ${own < qty ? 'disabled' : ''}>Verkaufen</button></div>
            <p class="foot">Spielgeld-Simulation – keine echten Kurse.</p>`;
          spark(pg.querySelector('[data-chart]'), x.hist, x.p >= x.open);
        };
        pg.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          const x = s.px[k];
          if (b.dataset.q) qty = Math.max(1, qty + Number(b.dataset.q));
          if (b.matches('[data-buy]') && s.cash >= x.p * qty) { s.cash -= x.p * qty; s.hold[k] = (s.hold[k] || 0) + qty; toast(`${qty} × ${k} gekauft`); }
          if (b.matches('[data-sell]') && (s.hold[k] || 0) >= qty) { s.cash += x.p * qty; s.hold[k] -= qty; if (!s.hold[k]) delete s.hold[k]; toast(`${qty} × ${k} verkauft`); }
          Sim.save();
          draw();
        });
        draw();
        const iv = setInterval(draw, 3000);
        return () => clearInterval(iv);
      },
    };
  }

  /* ================================================================ Notizen */
  const nid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  function notesScreen() {
    return {
      title: 'Notizen',
      actions: `<button class="nav-icon" data-new aria-label="Neue Notiz">${I.plus}</button>`,
      bindActions(a) { a.querySelector('[data-new]').onclick = () => R.push(noteEdit({ id: nid(), title: '', text: '', at: Date.now() }, true)); },
      render(pg) {
        const draw = () => {
          const list = (Hub.mobile.notes || []).filter((n) => !n.deleted).sort((a, b) => b.at - a.at);
          pg.innerHTML = list.length ? `<div class="list glass plain">${list.map((n) => `<button class="row" data-n="${esc(n.id)}"><div class="grow"><span class="t" style="font-weight:600">${esc(n.title || 'Neue Notiz')}</span><span class="s">${UI.relDay(n.at)} · ${esc((n.text || '').split('\n')[0] || 'Kein weiterer Text')}</span></div></button>`).join('')}</div><p class="foot">${Hub.signedIn && !Hub.demo ? 'Im Revolution-Konto gesichert – auf allen deinen Handys gleich.' : 'Nur auf diesem Gerät. Mit Konto werden Notizen gesichert.'} Am PC erscheinen sie mit dem nächsten Hub-Update.</p>` : empty('note', 'Keine Notizen', 'Tippe oben auf + für eine neue Notiz.', `<button class="btn" data-new2>${I.plus} Neue Notiz</button>`);
        };
        pg.addEventListener('click', (e) => {
          const b = e.target.closest('[data-n]');
          if (b) R.push(noteEdit({ ...Hub.mobile.notes.find((n) => n.id === b.dataset.n) }));
          if (e.target.closest('[data-new2]')) R.push(noteEdit({ id: nid(), title: '', text: '', at: Date.now() }, true));
        });
        draw();
        return Hub.on(draw);
      },
    };
  }
  function noteEdit(n, isNew) {
    return {
      title: n.title || 'Notiz',
      inline: true,
      actions: `<button class="nav-icon" data-del aria-label="Löschen" style="color:var(--red)">${I.trash}</button>`,
      bindActions(a) { a.querySelector('[data-del]').onclick = () => { if (!isNew || n.text || n.title) { n.deleted = true; Hub.changeMobile('notes', n); } isNew = false; n._gone = true; R.pop(); toast('Notiz gelöscht'); }; },
      render(pg) {
        pg.innerHTML = `<input class="field note-title" placeholder="Titel" value="${esc(n.title)}" /><div class="muted" style="font-size:13px;margin:2px 2px 10px">${new Date(n.at).toLocaleString('de-DE', { dateStyle: 'long', timeStyle: 'short' })}</div><textarea class="field note-edit" placeholder="Notiz schreiben …">${esc(n.text)}</textarea>`;
        const t = pg.querySelector('.note-title');
        const x = pg.querySelector('.note-edit');
        let dirty = false;
        let timer = 0;
        const save = () => { if (n._gone || !dirty) return; dirty = false; n.title = t.value.trim(); n.text = x.value; if (n.title || n.text.trim()) Hub.changeMobile('notes', n); };
        const changed = () => { dirty = true; clearTimeout(timer); timer = setTimeout(save, 800); };
        t.oninput = changed;
        x.oninput = changed;
        if (isNew) setTimeout(() => t.focus(), 450);
        return () => { clearTimeout(timer); save(); };
      },
    };
  }

  /* ================================================================ Agenda */
  function agendaScreen() {
    return {
      title: 'Agenda',
      actions: `<button class="nav-icon" data-new aria-label="Neuer Termin">${I.plus}</button>`,
      bindActions(a) { a.querySelector('[data-new]').onclick = () => eventSheet(); },
      render(pg) {
        let month = new Date(); month.setDate(1);
        let sel = UI.today();
        const draw = () => {
          const evs = (Hub.mobile.agenda || []).filter((e) => !e.deleted);
          const y = month.getFullYear(), m = month.getMonth();
          const first = (new Date(y, m, 1).getDay() + 6) % 7;
          const days = new Date(y, m + 1, 0).getDate();
          const today = UI.today();
          const iso = (d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
          const daySel = evs.filter((e) => e.date === sel).sort((a, b) => (a.time || '').localeCompare(b.time || ''));
          const upcoming = evs.filter((e) => e.date >= today).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).slice(0, 8);
          pg.innerHTML = `
            <div class="glass card">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px"><b style="font-size:18px">${month.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })}</b><div style="display:flex;gap:4px"><button class="nav-icon" data-m="-1" style="width:36px;height:36px">${I.back}</button><button class="nav-icon" data-m="1" style="width:36px;height:36px">${I.chev}</button></div></div>
              <div style="display:grid;grid-template-columns:repeat(7,1fr);text-align:center;gap:2px">${['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map((d) => `<span class="muted" style="font-size:12px;font-weight:600;padding-bottom:6px">${d}</span>`).join('')}${'<span></span>'.repeat(first)}${Array.from({ length: days }, (_, i) => { const d = iso(i + 1); const has = evs.some((e) => e.date === d); return `<button data-d="${d}" style="height:40px;border-radius:50%;font-size:16px;position:relative;${d === sel ? 'background:var(--red);font-weight:700;' : d === today ? 'color:var(--red);font-weight:700;' : ''}">${i + 1}${has ? `<i style="position:absolute;left:50%;bottom:4px;width:4px;height:4px;margin-left:-2px;border-radius:50%;background:${d === sel ? '#fff' : 'var(--text-2)'}"></i>` : ''}</button>`; }).join('')}</div>
            </div>
            <p class="caption">${UI.dayDate(sel).toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
            ${daySel.length ? `<div class="list glass">${daySel.map(evRow).join('')}</div>` : '<p class="foot" style="margin-top:0">Keine Termine an diesem Tag.</p>'}
            ${upcoming.length ? `<p class="caption">Demnächst</p><div class="list glass">${upcoming.map(evRow).join('')}</div>` : ''}
            <button class="btn block tint" style="margin-top:18px" data-add>${I.plus} Termin am ${UI.dayDate(sel).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })}</button>
            <p class="foot">Termine vom Handy liegen in deinem Konto. Die Agenda am PC zeigt sie mit dem nächsten Hub-Update.</p>`;
        };
        const evRow = (e) => `<button class="row" data-ev="${esc(e.id)}"><span class="ico c-red">${I.cal}</span><div class="grow"><span class="t">${esc(e.title)}</span><span class="s">${UI.dayDate(e.date).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}${e.time ? ` · ${e.time}` : ' · ganztägig'}${e.note ? ` · ${esc(e.note)}` : ''}</span></div></button>`;
        pg.addEventListener('click', (e) => {
          const b = e.target.closest('button');
          if (!b) return;
          if (b.dataset.m) { month = new Date(month.getFullYear(), month.getMonth() + Number(b.dataset.m), 1); draw(); }
          if (b.dataset.d) { sel = b.dataset.d; draw(); }
          if (b.dataset.ev) eventSheet(Hub.mobile.agenda.find((x) => x.id === b.dataset.ev));
          if (b.matches('[data-add]')) eventSheet(null, sel);
        });
        draw();
        return Hub.on(draw);
      },
    };
  }
  function eventSheet(ev, date) {
    const e = ev ? { ...ev } : { id: nid(), title: '', date: date || UI.today(), time: '', note: '' };
    UI.sheet.open(`<h3>${ev ? 'Termin' : 'Neuer Termin'}</h3><form class="stack" data-f><input class="field" name="title" placeholder="Titel" value="${esc(e.title)}" required /><div class="btn-row"><input class="field" type="date" name="date" value="${esc(e.date)}" required /><input class="field" type="time" name="time" value="${esc(e.time)}" /></div><input class="field" name="note" placeholder="Ort oder Notiz" value="${esc(e.note)}" /><button class="btn block">${ev ? 'Sichern' : 'Hinzufügen'}</button>${ev ? '<button type="button" class="btn block red" data-del>Termin löschen</button>' : ''}</form>`, (b) => {
      const f = b.querySelector('[data-f]');
      f.onsubmit = (x) => { x.preventDefault(); Object.assign(e, { title: f.title.value.trim(), date: f.date.value, time: f.time.value, note: f.note.value.trim() }); Hub.changeMobile('agenda', e); UI.sheet.close(); toast(ev ? 'Gesichert' : 'Termin hinzugefügt'); };
      b.querySelector('[data-del]')?.addEventListener('click', () => { e.deleted = true; Hub.changeMobile('agenda', e); UI.sheet.close(); });
    });
  }

  /* ================================================================ Fernbedienung (Vorschau, kommt später) */
  function remoteScreen() {
    return {
      title: 'Fernbedienung',
      render(pg) {
        pg.innerHTML = `
          <div class="glass card center" style="padding:22px 16px"><span class="soon-pill">Kommt später</span><h2 style="margin:12px 0 6px;font-size:22px">Den PC-Hub vom Handy steuern</h2><p class="muted" style="margin:0;font-size:15px;line-height:1.4">Musik, Lautstärke, PC sperren und Apps öffnen – direkt aus dieser App. Der Hub am PC hat dafür noch keinen Empfangskanal; er kommt mit einem der nächsten Updates.</p></div>
          <div style="opacity:.42;pointer-events:none;margin-top:18px" aria-hidden="true">
            <div class="glass card"><div style="display:flex;justify-content:space-around;align-items:center">${[I.prev, I.play, I.next].map((i, n) => `<span class="ic-sq ${n === 1 ? 'c-red' : 'c-dark'}" style="width:${n === 1 ? 72 : 56}px;height:${n === 1 ? 72 : 56}px;border-radius:50%">${i}</span>`).join('')}</div><div style="display:flex;align-items:center;gap:12px;margin-top:18px">${I.vol}<div class="meter" style="flex:1"><i style="width:62%"></i></div></div></div>
            <div class="grid4" style="margin-top:16px">${[['lock', 'c-blue', 'Sperren'], ['power', 'c-red', 'Ruhezustand'], ['image', 'c-purple', 'Wallpaper'], ['chat', 'c-green', 'Chats']].map(([i, c, t]) => `<span class="app-ic"><span class="ic-sq ${c}">${I[i]}</span>${t}</span>`).join('')}</div>
          </div>`;
      },
    };
  }

  /* ================================================================ Tools-Übersicht */
  const LIST = [
    { id: 'transfer', name: 'Transfer', icon: 'xfer', color: 'c-blue', quick: true, sub: 'Dateien Handy ⇄ PC', screen: () => window.Transfer.screen() },
    { id: 'calc', name: 'Rechner', icon: 'calc', color: 'c-orange', quick: true, sub: 'Grundrechenarten', screen: calcScreen },
    { id: 'clock', name: 'Uhr', icon: 'clock', color: 'c-dark', quick: true, sub: 'Weltuhr, Stoppuhr, Timer', screen: clockScreen },
    { id: 'weather', name: 'Wetter', icon: 'sun', color: 'c-teal', quick: true, sub: '7-Tage-Vorhersage', screen: weatherScreen },
    { id: 'password', name: 'Passwort', icon: 'key', color: 'c-gray', quick: true, sub: 'Sichere Passwörter erzeugen', screen: pwScreen },
    { id: 'stocks', name: 'Stocks', icon: 'chart', color: 'c-green', quick: true, sub: 'Börsen-Simulation mit Spielgeld', screen: stocksScreen },
    { id: 'notes', name: 'Notizen', icon: 'note', color: 'c-yellow', quick: true, sub: 'Im Konto gesichert', screen: notesScreen },
    { id: 'agenda', name: 'Agenda', icon: 'cal', color: 'c-red', quick: true, sub: 'Kalender & Termine', screen: agendaScreen },
    { id: 'remote', name: 'Fernbedienung', icon: 'remote', color: 'c-indigo', sub: 'PC-Hub steuern', soon: true, screen: remoteScreen },
  ];
  function screen() {
    return {
      title: 'Tools',
      render(pg) {
        const group = (title, ids) => `<p class="caption">${title}</p><div class="list glass">${ids.map((id) => { const t = LIST.find((x) => x.id === id); return `<button class="row" data-tool="${t.id}"><span class="ico ${t.color}">${I[t.icon]}</span><div class="grow"><span class="t">${esc(t.name)}</span><span class="s">${esc(t.sub)}</span></div>${t.soon ? '<span class="soon-pill">Später</span>' : ''}<span class="chev">${I.chev}</span></button>`; }).join('')}</div>`;
        pg.innerHTML = `<div class="grid4" style="margin:6px 0 8px">${LIST.filter((t) => t.quick).map((t) => `<button class="app-ic" data-tool="${t.id}"><span class="ic-sq ${t.color}">${I[t.icon]}</span>${esc(t.name)}</button>`).join('')}</div>${group('Mit dem PC', ['transfer', 'remote'])}${group('Organisieren', ['notes', 'agenda'])}${group('Werkzeuge', ['calc', 'clock', 'weather', 'password', 'stocks'])}`;
        pg.addEventListener('click', (e) => { const b = e.target.closest('[data-tool]'); if (b) R.push(LIST.find((t) => t.id === b.dataset.tool).screen()); });
      },
    };
  }

  window.Tools = { list: LIST, screen };
})();
