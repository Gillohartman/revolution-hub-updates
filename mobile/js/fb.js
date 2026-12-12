'use strict';
/*
 * Revolution Hub Mobile – Konto über Firebase REST (genau wie src/main/firebase.js im Hub).
 * Gleiches Projekt, gleicher Web-API-Schlüssel (src/main/firebase-config.json) – kein SDK.
 * Die Sitzung (nur Refresh-Token, E-Mail, uid) liegt im localStorage des Handys.
 */
(function (root) {
  const CFG = { apiKey: 'AIzaSyB65hYxufSN9pZ6OsTwYOOVVzOoisVZKYM', projectId: 'revolutionhub-56a80' };
  const DOCS = `https://firestore.googleapis.com/v1/projects/${CFG.projectId}/databases/(default)/documents`;
  const AUTH = 'https://identitytoolkit.googleapis.com';
  const KEY = `key=${CFG.apiKey}`;
  const LS = 'rhm-session';

  function fromValue(v) {
    if (!v || typeof v !== 'object') return null;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return Number(v.integerValue);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return v.booleanValue;
    if ('timestampValue' in v) return Date.parse(v.timestampValue);
    if ('nullValue' in v) return null;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
    if ('mapValue' in v) return fromFields(v.mapValue.fields || {});
    return null;
  }
  const fromFields = (f) => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));
  function toValue(v) {
    if (v === null || v === undefined) return { nullValue: null };
    if (typeof v === 'boolean') return { booleanValue: v };
    if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
    if (typeof v === 'string') return { stringValue: v };
    if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
    return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, toValue(x)])) } };
  }

  const MESSAGES = {
    EMAIL_NOT_FOUND: 'Kein Konto mit dieser E-Mail.',
    INVALID_PASSWORD: 'Falsches Passwort.',
    INVALID_LOGIN_CREDENTIALS: 'E-Mail oder Passwort stimmt nicht.',
    USER_DISABLED: 'Dieses Konto ist gesperrt.',
    INVALID_EMAIL: 'Das ist keine gültige E-Mail-Adresse.',
    TOO_MANY_ATTEMPTS_TRY_LATER: 'Zu viele Versuche – bitte kurz warten.',
    PERMISSION_DENIED: 'Die Datenbank erlaubt das nicht.',
    INVALID_MFA_PENDING_CREDENTIAL: 'Die Anmeldung ist abgelaufen – bitte noch einmal anmelden.',
    INVALID_VERIFICATION_CODE: 'Der Code stimmt nicht. Nimm den aktuellen Code aus deiner Authenticator-App.',
    TOKEN_EXPIRED: 'Anmeldung abgelaufen – bitte neu anmelden.',
  };
  const friendly = (e) => {
    const raw = String(e?.code || e?.message || e || '');
    const k = Object.keys(MESSAGES).find((x) => raw.startsWith(x));
    if (k) return new Error(MESSAGES[k]);
    if (/Failed to fetch|NetworkError|Load failed/i.test(raw)) return new Error('Keine Internetverbindung.');
    return new Error(raw);
  };

  async function request(url, { method = 'GET', body, token } = {}) {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { json = null; }
    if (!res.ok) {
      const err = new Error(json?.error?.message || json?.error?.status || `HTTP ${res.status}`);
      err.code = err.message;
      err.status = res.status;
      throw err;
    }
    return json;
  }

  const sessionOf = (j) => ({ uid: j.localId || j.user_id, email: j.email, idToken: j.idToken || j.id_token, refreshToken: j.refreshToken || j.refresh_token, expires: Date.now() + (Number(j.expiresIn || j.expires_in || 3600) - 60) * 1000 });

  const Acct = {
    cfg: CFG,
    session: null,
    pending: null, // 2FA: { pending, enrollmentId, email }
    listeners: new Set(),
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit() { for (const fn of this.listeners) try { fn(this.session); } catch (e) { console.error(e); } },
    get signedIn() { return Boolean(this.session?.uid); },

    save() {
      if (!this.session) return localStorage.removeItem(LS);
      localStorage.setItem(LS, JSON.stringify({ uid: this.session.uid, email: this.session.email, refreshToken: this.session.refreshToken, project: CFG.projectId }));
    },
    async restore() {
      let s = null;
      try { s = JSON.parse(localStorage.getItem(LS) || 'null'); } catch { s = null; }
      if (!s?.refreshToken || s.project !== CFG.projectId) return false;
      this.session = { ...s, idToken: '', expires: 0 };
      try {
        await this.token();
      } catch (e) {
        if (/expired|INVALID_REFRESH|USER_|TOKEN/i.test(String(e.message))) { this.session = null; this.save(); }
        // offline: Sitzung bleiben lassen, später nochmal
      }
      this.emit();
      return this.signedIn;
    },
    async token() {
      if (!this.session) throw new Error('Nicht angemeldet');
      if (!this.session.idToken || Date.now() > this.session.expires) {
        const res = await fetch(`https://securetoken.googleapis.com/v1/token?${KEY}`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `grant_type=refresh_token&refresh_token=${encodeURIComponent(this.session.refreshToken)}` });
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw friendly(new Error(j?.error?.message || 'TOKEN_EXPIRED'));
        this.session = { ...this.session, ...sessionOf(j), email: this.session.email };
        this.save();
      }
      return this.session.idToken;
    },
    async login(email, password) {
      const mail = String(email || '').trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) throw new Error('Bitte eine gültige E-Mail eingeben.');
      if (String(password || '').length < 6) throw new Error('Das Passwort hat mindestens 6 Zeichen.');
      let j;
      try {
        j = await request(`${AUTH}/v1/accounts:signInWithPassword?${KEY}`, { method: 'POST', body: { email: mail, password: String(password), returnSecureToken: true } });
      } catch (e) { throw friendly(e); }
      if (j.mfaPendingCredential) {
        const f = (j.mfaInfo || []).find((x) => x.totpInfo) || (j.mfaInfo || [])[0];
        this.pending = { pending: j.mfaPendingCredential, enrollmentId: f?.mfaEnrollmentId, email: j.email || mail };
        return { needCode: true };
      }
      this.session = sessionOf(j);
      this.save();
      this.emit();
      return { ok: true };
    },
    async verifyCode(code) {
      if (!this.pending) throw new Error('Bitte zuerst mit E-Mail und Passwort anmelden.');
      let j;
      try {
        j = await request(`${AUTH}/v2/accounts/mfaSignIn:finalize?${KEY}`, { method: 'POST', body: { mfaPendingCredential: this.pending.pending, mfaEnrollmentId: this.pending.enrollmentId, totpVerificationInfo: { verificationCode: String(code).replace(/\s/g, '') } } });
      } catch (e) { throw friendly(e); }
      this.session = { ...sessionOf(j), email: j.email || this.pending.email };
      this.pending = null;
      this.save();
      this.emit();
      return { ok: true };
    },
    async resetPassword(email) {
      try {
        await request(`${AUTH}/v1/accounts:sendOobCode?${KEY}`, { method: 'POST', body: { requestType: 'PASSWORD_RESET', email: String(email || '').trim().toLowerCase() } });
      } catch (e) { throw friendly(e); }
    },
    logout() {
      this.session = null;
      this.pending = null;
      this.save();
      this.emit();
    },

    /* ---------------- Firestore */
    async getDoc(path, mask) {
      const m = Array.isArray(mask) && mask.length ? mask.map((f) => `&mask.fieldPaths=${encodeURIComponent(f)}`).join('') : '';
      try {
        const j = await request(`${DOCS}/${path}?${KEY}${m}`, { token: await this.token() });
        return j ? fromFields(j.fields) : null;
      } catch (e) {
        if (e.status === 404) return null;
        throw friendly(e);
      }
    },
    /** Nur die genannten Felder schreiben (updateMask) – andere Felder des Dokuments bleiben unberührt. */
    async mergeDoc(path, data) {
      const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, toValue(v)]));
      const m = Object.keys(data).map((f) => `&updateMask.fieldPaths=${encodeURIComponent(f)}`).join('');
      try {
        return await request(`${DOCS}/${path}?${KEY}${m}`, { method: 'PATCH', body: { fields }, token: await this.token() });
      } catch (e) { throw friendly(e); }
    },

    /** Hub-Kontostand (nur die Felder, die die App braucht – nie die Kindersicherungs-Felder). */
    async hubData() {
      const d = await this.getDoc(`revhub_accounts/${this.session.uid}`, ['data', 'updatedAt', 'name', 'mobile']);
      let data = null;
      let mobile = null;
      try { data = d?.data ? JSON.parse(d.data) : null; } catch { data = null; }
      try { mobile = d?.mobile ? JSON.parse(d.mobile) : null; } catch { mobile = null; }
      return { data, mobile, updatedAt: Number(d?.updatedAt) || 0, name: d?.name || '' };
    },
    /** Handy-Daten (Notizen, Agenda) in einem eigenen Feld „mobile“ – der Hub-Upload fasst es nicht an. */
    saveMobile(obj) {
      return this.mergeDoc(`revhub_accounts/${this.session.uid}`, { mobile: JSON.stringify(obj) });
    },
  };

  root.RevFB = { Acct, friendly, fromFields, toValue };
})(window);
