'use strict';
/* Revolution Hub Mobile – UI-Grundlagen: Symbole, Router mit Stapel je Tab, Navigationsleiste, Sheets, Toasts. */
(function (root) {
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const P = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
  const I = {
    home: P('<path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6H9v6H4.5a1 1 0 0 1-1-1z"/>'),
    chat: P('<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3.5 20.5l1.4-4.6A8.5 8.5 0 1 1 21 11.5Z"/>'),
    cloud: P('<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6A3.8 3.8 0 0 1 17.5 18.5Z"/>'),
    grid: P('<rect x="3.5" y="3.5" width="7" height="7" rx="2"/><rect x="13.5" y="3.5" width="7" height="7" rx="2"/><rect x="3.5" y="13.5" width="7" height="7" rx="2"/><rect x="13.5" y="13.5" width="7" height="7" rx="2"/>'),
    user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6.5 8-6.5s7.2 2.5 8 6.5"/>'),
    chev: P('<path d="M9 5l7 7-7 7"/>'),
    back: P('<path d="M15 5l-7 7 7 7"/>'),
    plus: P('<path d="M12 5v14M5 12h14"/>'),
    send: P('<path d="M12 19V5M5 12l7-7 7 7"/>'),
    x: P('<path d="M6 6l12 12M18 6 6 18"/>'),
    check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    calc: P('<rect x="5" y="2.5" width="14" height="19" rx="3"/><path d="M8.5 6.5h7M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5v3.5M8.5 18h.01M12 18h.01"/>'),
    clock: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>'),
    sun: P('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>'),
    key: P('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M14.5 8.5l2 2"/>'),
    chart: P('<path d="M3.5 20.5h17M6 16l4-5 3.5 3L19 7"/><path d="M15 7h4v4"/>'),
    note: P('<path d="M6 3.5h9l4 4V20a.5.5 0 0 1-.5.5H6a.5.5 0 0 1-.5-.5V4a.5.5 0 0 1 .5-.5Z"/><path d="M9 11h6M9 15h6M14.5 3.5V8h4.5"/>'),
    cal: P('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>'),
    xfer: P('<path d="M7 4v13M7 4 3.5 7.5M7 4l3.5 3.5M17 20V7M17 20l-3.5-3.5M17 20l3.5-3.5"/>'),
    remote: P('<rect x="7" y="2.5" width="10" height="19" rx="3"/><circle cx="12" cy="9" r="2.5"/><path d="M10 15h.01M14 15h.01M10 18h.01M14 18h.01"/>'),
    image: P('<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M20.5 16l-5-5L6 19.5"/>'),
    folder: P('<path d="M3.5 7a2 2 0 0 1 2-2h4l2 2.5h7a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z"/>'),
    file: P('<path d="M6.5 3.5h7l4 4v12a1 1 0 0 1-1 1h-10a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1Z"/><path d="M13.5 3.5V8h4"/>'),
    down: P('<path d="M12 4v12M6.5 10.5 12 16l5.5-5.5M5 20h14"/>'),
    up: P('<path d="M12 20V8M6.5 13.5 12 8l5.5 5.5M5 4h14"/>'),
    trash: P('<path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5a1 1 0 0 0 1 .9h8a1 1 0 0 0 1-.9L18 7M9 7V4.5h6V7"/>'),
    trophy: P('<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"/>'),
    lock: P('<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>'),
    logout: P('<path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/>'),
    sparkle: P('<path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2-5.2-1.8 5.2-1.8z"/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>'),
    globe: P('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 3 2.5 15 0 18M12 3c-2.5 3-2.5 15 0 18"/>'),
    copy: P('<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V5.5a2 2 0 0 0-2-2h-8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h3"/>'),
    refresh: P('<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4.5V11h-6.5"/>'),
    pin: P('<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
    play: P('<path d="M7 4.5v15l12-7.5z"/>'),
    pause: P('<path d="M8 5v14M16 5v14"/>'),
    next: P('<path d="M5 5v14l10-7zM19 5v14"/>'),
    prev: P('<path d="M19 5v14L9 12zM5 5v14"/>'),
    vol: P('<path d="M4 9.5h3.5L12 5v14l-4.5-4.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    power: P('<path d="M12 3v8M6.4 6.4a8 8 0 1 0 11.2 0"/>'),
    users: P('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.3-6 6.5-6s5.9 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 7M18 14c2 .7 3.2 2.8 3.5 6"/>'),
    text: P('<path d="M5 6.5V5h14v1.5M12 5v14M9 19h6"/>'),
    bolt: P('<path d="M13 3 5 14h6l-1 7 8-11h-6z"/>'),
    info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5h.01"/>'),
    wifi: P('<path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01"/>'),
  };

  /* ---------------------------------------------------------------- Toast & Sheet */
  function toast(text, ms = 2600) {
    const el = $('#toast');
    el.hidden = true;
    void el.offsetWidth;
    el.textContent = text;
    el.hidden = false;
    clearTimeout(toast.t);
    toast.t = setTimeout(() => (el.hidden = true), ms);
  }
  const sheet = {
    open(html, onMount) {
      const layer = $('#sheet-layer');
      layer.classList.remove('closing');
      $('.sheet-body', layer).innerHTML = html;
      layer.hidden = false;
      $('.sheet', layer).scrollTop = 0;
      onMount?.($('.sheet-body', layer));
    },
    close() {
      const layer = $('#sheet-layer');
      if (layer.hidden) return;
      layer.classList.add('closing');
      setTimeout(() => { layer.hidden = true; layer.classList.remove('closing'); $('.sheet-body', layer).innerHTML = ''; }, 300);
    },
  };
  document.addEventListener('DOMContentLoaded', () => {
    $('.sheet-dim').addEventListener('click', () => sheet.close());
    // Sheet nach unten wischen zum Schließen
    let y0 = null;
    const sh = $('.sheet');
    sh.addEventListener('touchstart', (e) => { y0 = sh.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
    sh.addEventListener('touchmove', (e) => { if (y0 !== null) { const d = e.touches[0].clientY - y0; if (d > 0) sh.style.transform = `translateY(${d}px)`; } }, { passive: true });
    sh.addEventListener('touchend', (e) => { if (y0 === null) return; const d = e.changedTouches[0].clientY - y0; sh.style.transform = ''; if (d > 110) sheet.close(); y0 = null; });
  });

  /** Segment-Steuerung mit gleitender Kapsel. */
  function seg(items, active, name = 'seg') {
    return `<div class="seg" data-seg="${name}"><span class="seg-pill"></span>${items.map(([id, label]) => `<button data-v="${esc(id)}" class="${id === active ? 'on' : ''}">${esc(label)}</button>`).join('')}</div>`;
  }
  function segBind(el, onPick) {
    for (const s of $$('.seg', el)) {
      const place = () => { const b = $('button.on', s) || $('button', s); const pill = $('.seg-pill', s); pill.style.left = `${b.offsetLeft}px`; pill.style.width = `${b.offsetWidth}px`; };
      requestAnimationFrame(place);
      // nach Drehen/Größenänderung neu ausrichten (solange das Segment noch im Dokument ist)
      const onResize = () => (s.isConnected ? requestAnimationFrame(place) : window.removeEventListener('resize', onResize));
      window.addEventListener('resize', onResize);
      s.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        $$('button', s).forEach((x) => x.classList.toggle('on', x === b));
        place();
        onPick?.(b.dataset.v, s.dataset.seg);
      });
    }
  }

  /* ---------------------------------------------------------------- Router */
  const R = {
    tabs: [],
    cur: '',
    stacks: {}, // tab → [{ screen, el, cleanup }]
    pages: new Map(),
    defineTabs(tabs) {
      this.tabs = tabs;
      const bar = $('#tabbar');
      bar.insertAdjacentHTML('beforeend', tabs.map((t) => `<button class="tab" data-tab="${t.id}" aria-label="${esc(t.title)}">${I[t.icon]}<span>${esc(t.title)}</span><span class="badge" data-badge="${t.id}" hidden></span></button>`).join(''));
      bar.addEventListener('click', (e) => {
        const b = e.target.closest('.tab');
        if (!b) return;
        if (b.dataset.tab === this.cur) this.popToRoot();
        else this.go(b.dataset.tab);
      });
      $('#nav-back').addEventListener('click', () => this.pop());
      window.addEventListener('resize', () => this.placePill());
    },
    badge(tab, n) {
      const el = $(`[data-badge="${tab}"]`);
      if (!el) return;
      el.hidden = !n;
      el.textContent = n > 99 ? '99+' : String(n);
    },
    placePill() {
      const b = $(`.tab[data-tab="${this.cur}"]`);
      const pill = $('#tab-pill');
      if (!b) return;
      pill.style.left = `${b.offsetLeft + 4}px`;
      pill.style.width = `${b.offsetWidth - 8}px`;
    },
    top() { const s = this.stacks[this.cur]; return s?.[s.length - 1]; },
    go(tab) {
      if (!this.tabs.some((t) => t.id === tab)) return;
      const prev = this.top();
      if (prev) prev.el.hidden = true;
      this.cur = tab;
      $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
      this.placePill();
      if (!this.stacks[tab]) {
        const t = this.tabs.find((x) => x.id === tab);
        this.stacks[tab] = [];
        this.mount(t.root(), 'enter');
      } else {
        const top = this.top();
        top.el.hidden = false;
        top.el.classList.remove('enter');
        void top.el.offsetWidth;
        top.el.classList.add('enter');
        top.screen.onShow?.(top.el);
      }
      this.syncBar();
      try { localStorage.setItem('rhm-tab', tab); } catch { /* egal */ }
    },
    mount(screen, anim) {
      const el = document.createElement('section');
      el.className = `page ${anim || ''}`;
      $('#stage').appendChild(el);
      const entry = { screen, el, cleanup: null };
      this.stacks[this.cur].push(entry);
      if (!screen.inline) el.innerHTML = `<div class="large-title"><h1>${esc(screen.title)}</h1>${screen.titleRight || ''}</div><div class="pg"></div>`;
      else el.innerHTML = '<div class="pg"></div>';
      el.addEventListener('scroll', () => { if (this.top()?.el === el) this.syncBar(); }, { passive: true });
      try { entry.cleanup = screen.render($('.pg', el), el) || null; } catch (e) { console.error(e); $('.pg', el).innerHTML = `<div class="empty"><b>Fehler</b><p>${esc(e.message)}</p></div>`; }
      setTimeout(() => el.classList.remove('enter', 'push-in', 'pop-in'), 520);
      return entry;
    },
    /** Aktuellen Bildschirm neu zeichnen (z. B. nach dem Anmelden). */
    refresh(tab = this.cur) {
      const st = this.stacks[tab];
      if (!st) return;
      for (const e of st) { try { e.cleanup?.(); } catch { /* egal */ } e.el.remove(); }
      delete this.stacks[tab];
      if (tab === this.cur) { this.cur = ''; this.go(tab); }
    },
    refreshAll() { for (const t of Object.keys(this.stacks)) this.refresh(t); },
    push(screen) {
      const prev = this.top();
      const entry = this.mount(screen, 'push-in');
      if (prev) {
        prev.el.classList.add('push-out');
        setTimeout(() => { prev.el.hidden = true; prev.el.classList.remove('push-out'); }, 400);
      }
      this.syncBar();
      return entry;
    },
    pop() {
      const st = this.stacks[this.cur];
      if (!st || st.length < 2) return;
      const gone = st.pop();
      const back = st[st.length - 1];
      back.el.hidden = false;
      back.el.classList.add('pop-in');
      gone.el.classList.add('pop-out');
      try { gone.cleanup?.(); } catch { /* egal */ }
      setTimeout(() => { gone.el.remove(); back.el.classList.remove('pop-in'); }, 420);
      back.screen.onShow?.(back.el);
      this.syncBar();
    },
    popToRoot() {
      const st = this.stacks[this.cur];
      if (!st) return;
      if (st.length < 2) return st[0].el.scrollTo({ top: 0, behavior: 'smooth' });
      while (st.length > 2) { const g = st.pop(); try { g.cleanup?.(); } catch { /* egal */ } g.el.remove(); }
      this.pop();
    },
    syncBar() {
      const top = this.top();
      if (!top) return;
      const st = this.stacks[this.cur];
      const nb = $('#navbar');
      $('#nav-title').textContent = top.screen.navTitle || top.screen.title;
      const back = $('#nav-back');
      back.hidden = st.length < 2;
      if (st.length > 1) $('span', back).textContent = st[st.length - 2].screen.title;
      nb.classList.toggle('pushed', Boolean(top.screen.inline));
      nb.classList.toggle('solid', top.screen.inline || top.el.scrollTop > 34);
      $('#nav-actions').innerHTML = top.screen.actions || '';
      top.screen.bindActions?.($('#nav-actions'));
      $('#tabbar').classList.toggle('hide', Boolean(top.screen.hideTabs));
    },
  };

  /* ---------------------------------------------------------------- Kleine Helfer */
  const fmtSize = (n) => {
    n = Number(n) || 0;
    if (n < 1024) return `${n} B`;
    const u = ['KB', 'MB', 'GB', 'TB'];
    let i = -1;
    do { n /= 1024; i++; } while (n >= 1024 && i < u.length - 1);
    return `${n.toFixed(n < 10 ? 1 : 0).replace('.', ',')} ${u[i]}`;
  };
  const hm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const relDay = (t) => {
    const d = new Date(t);
    const now = new Date();
    const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const diff = Math.round((day(now) - day(d)) / 864e5);
    if (diff === 0) return hm(t);
    if (diff === 1) return 'Gestern';
    if (diff < 7) return d.toLocaleDateString('de-DE', { weekday: 'long' });
    return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
  };
  const COLORS = ['#34c759', '#0a84ff', '#bf5af2', '#ff375f', '#ff9f0a', '#ff453a', '#30d158', '#64d2ff'];
  const colorOf = (s) => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; };
  const avatar = (name, color, size = 46) => `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px;background:${esc(color || colorOf(name))}">${esc((String(name || '?').trim()[0] || '?').toUpperCase())}</span>`;
  const store = {
    get(k, d) { try { const v = localStorage.getItem(`rhm-${k}`); return v === null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(`rhm-${k}`, JSON.stringify(v)); } catch { /* voll */ } },
  };
  const empty = (icon, title, text, btn = '') => `<div class="empty"><div class="e-ic">${I[icon] || ''}</div><b>${esc(title)}</b><p>${esc(text)}</p>${btn}</div>`;
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Kopiert'); } catch {
      const t = document.createElement('textarea');
      t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); toast('Kopiert'); } catch { toast('Kopieren nicht möglich'); }
      t.remove();
    }
  }

  /** Lokales Datum JJJJ-MM-TT (nicht UTC – sonst springt der Tag nachts um). */
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayDate = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00`);

  root.UI = { $, $$, esc, I, toast, sheet, seg, segBind, R, fmtSize, hm, relDay, colorOf, avatar, store, empty, copy, today, dayDate };
})(window);
