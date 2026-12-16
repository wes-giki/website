/**
 * Sign in with Google, then stay signed in.
 *
 * Clicking the Google button gives a short-lived Google ID token. It is sent ONCE to the
 * backend's `login` action, which checks it with Google and returns a session key valid for
 * 30 days (SESSION_DAYS in the Settings tab). The session key is kept in localStorage, so the
 * person stays signed in across tabs and browser restarts until they press Sign out, which
 * also ends the session on the server.
 *
 * In DEMO MODE (no API_URL) a fake sign-in form replaces the Google button, because Google
 * sign-in only works on websites registered for the OAuth client.
 */
import { CONFIG, DEMO_MODE } from '../config.js';
import { esc, toast } from './dom.js';
import { authApi } from './api.js';

const KEY = 'wes-reg-session';
const GSI_SRC = 'https://accounts.google.com/gsi/client';
const listeners = new Set();
let gsiReady = null;
let pendingResolvers = [];
let memory = null;
let signingIn = false;

function decodeJwt(token) {
  const part = token.split('.')[1];
  const json = decodeURIComponent(atob(part.replace(/-/g, '+').replace(/_/g, '/')).split('')
    .map((c) => `%${c.charCodeAt(0).toString(16).padStart(2, '0')}`).join(''));
  return JSON.parse(json);
}

function store(session) {
  memory = session;
  try { localStorage.setItem(KEY, JSON.stringify(session)); } catch { /* private mode: this tab only */ }
}

/** Exchanges a Google ID token for a session and notifies everyone waiting for sign-in. */
async function completeSignIn(idToken) {
  if (signingIn) return;
  signingIn = true;
  try {
    let session;
    try {
      const s = await authApi.login(idToken);
      session = { kind: 'session', token: s.sessionToken, email: String(s.email || '').toLowerCase(), name: s.name || '', picture: s.picture || '', expiresAt: s.expiresAt };
    } catch (err) {
      // Backend without the 30-day sessions yet ("Unknown action"): fall back to sending the
      // Google token itself, which that backend verifies. It lasts about an hour.
      if (err.code !== 'NOT_FOUND') throw err;
      const c = decodeJwt(idToken);
      session = { kind: 'google', token: idToken, email: String(c.email || '').toLowerCase(), name: c.name || '', picture: c.picture || '', expiresAt: new Date(c.exp * 1000).toISOString() };
    }
    store(session);
    listeners.forEach((fn) => fn(session));
    pendingResolvers.forEach((r) => r(session));
    pendingResolvers = [];
  } catch (err) {
    toast(err.message || 'Sign-in failed. Please try again.');
  } finally {
    signingIn = false;
  }
}

/** Current signed-in user, or null if signed out or the session has expired. */
export function getUser() {
  let s = memory;
  if (!s) { try { s = JSON.parse(localStorage.getItem(KEY)); } catch { s = null; } }
  if (!s || !s.token || !s.expiresAt || new Date(s.expiresAt).getTime() < Date.now() + 60_000) return null;
  memory = s;
  return s;
}

export const getToken = () => getUser()?.token || '';
/** 'session' (30-day key from the backend) or 'google' (fallback: the Google token itself). */
export const getTokenKind = () => getUser()?.kind || 'session';

/** Forgets the stored session (used when the server says it is no longer valid). */
export function clearSession() {
  memory = null;
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}

export function onSignIn(fn) { listeners.add(fn); return () => listeners.delete(fn); }

export async function signOut() {
  const token = getUser()?.kind === 'session' ? getToken() : '';
  clearSession();
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* ignore */ }
  if (token) {
    // End the session on the server too; don't keep the person waiting more than 4 s.
    await Promise.race([authApi.logout(token).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  }
  location.reload();
}

// Signing out in one tab signs out every open tab.
window.addEventListener('storage', (e) => {
  if (e.key === KEY && !e.newValue && memory) { memory = null; location.reload(); }
});

function loadGsi() {
  if (gsiReady) return gsiReady;
  gsiReady = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC; s.async = true; s.defer = true;
    s.onload = () => {
      window.google.accounts.id.initialize({
        client_id: CONFIG.GOOGLE_CLIENT_ID,
        callback: (res) => completeSignIn(res.credential),
        // Never sign anyone in automatically: sign-in happens only when the button is clicked.
        auto_select: false,
        cancel_on_tap_outside: true
      });
      resolve(window.google.accounts.id);
    };
    s.onerror = () => { gsiReady = null; reject(new Error('Google sign-in could not be loaded. Check your connection or disable content blockers.')); };
    document.head.append(s);
  });
  return gsiReady;
}

/** Renders a sign-in control into `el` (Google button, or demo form in demo mode). */
export async function renderSignInButton(el) {
  if (DEMO_MODE) { renderDemoForm(el); return; }
  if (!CONFIG.GOOGLE_CLIENT_ID) {
    el.innerHTML = '<p class="wes-error">Google sign-in is not configured. Set GOOGLE_CLIENT_ID in js/wes-reg/config.js.</p>';
    return;
  }
  try {
    const id = await loadGsi();
    el.innerHTML = '';
    // Google allows at most 400px; use the full width the card gives (min 240px on small phones).
    const width = Math.max(240, Math.min(400, Math.floor(el.clientWidth || 400)));
    id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', logo_alignment: 'left', width });
  } catch (err) {
    el.innerHTML = `<p class="wes-error">${esc(err.message)}</p>`;
  }
}

function renderDemoForm(el) {
  el.innerHTML = `
    <form class="wes-demo-signin" novalidate>
      <label class="wes-field__label" for="demo-email">Demo sign-in (no Google in demo mode)</label>
      <div class="wes-cluster">
        <input class="wes-input" id="demo-email" type="email" placeholder="you@gmail.com" autocomplete="email" required>
        <button class="wes-btn" type="submit">Continue</button>
      </div>
    </form>`;
  el.querySelector('form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = el.querySelector('input').value.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) { el.querySelector('input').setAttribute('aria-invalid', 'true'); return; }
    const name = email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const payload = btoa(JSON.stringify({ email, name, exp: Math.floor(Date.now() / 1000) + 3600 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    completeSignIn(`demo.${payload}.sig`);
  });
}

/** Resolves with the user, showing the sign-in UI in `container` if needed. */
export function requireSignIn(container, { title, lead }) {
  const user = getUser();
  if (user) return Promise.resolve(user);
  container.innerHTML = `
    <div class="wes-card wes-signin-card">
      <div class="wes-signin-card__icon" aria-hidden="true">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      </div>
      <h2 class="wes-card__title">${esc(title)}</h2>
      <p class="wes-card__lead">${esc(lead)}</p>
      <div class="wes-signin-card__button" data-signin></div>
      <p class="wes-text-xs wes-text-muted">We only receive your name and email address from Google. All IKHTIRAH’27 emails, including your confirmation and WhatsApp link, go to this address.</p>
    </div>`;
  renderSignInButton(container.querySelector('[data-signin]'));
  return new Promise((resolve) => pendingResolvers.push(resolve));
}

/** Shows a modal asking the user to sign in again (token expired). Keeps the page's form intact. */
export function reauthenticate() {
  let dialog = document.getElementById('reauth-dialog');
  if (!dialog) {
    dialog = document.createElement('dialog');
    dialog.id = 'reauth-dialog';
    dialog.className = 'wes-modal';
    dialog.setAttribute('aria-labelledby', 'reauth-title');
    dialog.innerHTML = `<div class="wes-modal__body">
      <h2 id="reauth-title">Please sign in again</h2>
      <p>You were signed out. Sign in with the same Google account; your form is kept.</p>
      <div class="wes-signin-card__button" data-signin></div></div>`;
    document.body.append(dialog);
  }
  renderSignInButton(dialog.querySelector('[data-signin]'));
  if (!dialog.open) dialog.showModal();
  return new Promise((resolve) => {
    pendingResolvers.push((user) => { dialog.close(); resolve(user); });
  });
}

/** Shows "Signed in as … · My status · Sign out" in the page's [data-userbar] slot. */
export function renderUserChip() {
  const user = getUser();
  const slot = document.querySelector('[data-userbar]');
  if (!slot || !user) return;
  const avatar = user.picture
    ? `<img class="wes-user-chip__avatar" src="${esc(user.picture)}" alt="" referrerpolicy="no-referrer">`
    : `<span class="wes-user-chip__avatar" aria-hidden="true">${esc((user.name || user.email).charAt(0).toUpperCase())}</span>`;
  const onStatus = /my-status\.html$/.test(location.pathname);
  slot.innerHTML = `<div class="wes-user-chip">${avatar}
    <span class="wes-user-chip__text">Signed in as <strong class="wes-user-chip__email">${esc(user.email)}</strong></span>
    <span class="wes-user-chip__actions">${onStatus ? '' : '<a class="wes-linkbtn" href="my-status.html">My status</a>'}
    <button type="button" class="wes-linkbtn" data-signout>Sign out</button></span></div>`;
  slot.hidden = false;
  slot.querySelector('[data-signout]').addEventListener('click', signOut);
}
