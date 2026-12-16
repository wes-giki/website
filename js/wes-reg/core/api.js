/**
 * API client for the Apps Script backend.
 * POSTs are sent as text/plain so the browser skips the CORS preflight that
 * Apps Script web apps can't answer.
 */
import { CONFIG, DEMO_MODE } from '../config.js';
import { mockApi } from './mock-api.js';
import { getToken, getTokenKind, reauthenticate, clearSession } from './auth.js';

export class ApiError extends Error {
  constructor(code, message, field = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.field = field;
  }
}

async function request(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(url, { ...options, signal: controller.signal, redirect: 'follow' });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new ApiError('TIMEOUT', 'The server took too long to respond. Please check your connection and try again.');
    }
    throw new ApiError('NETWORK', 'Could not reach the server. Please check your internet connection and try again.');
  } finally {
    clearTimeout(timer);
  }

  let body;
  try {
    body = await response.json();
  } catch {
    throw new ApiError('SERVER', 'Unexpected response from the server. Please try again.');
  }
  if (!body.ok) {
    const e = body.error || {};
    throw new ApiError(e.code || 'SERVER', e.message || 'Something went wrong.', e.field || null);
  }
  return body.data;
}

function get(action, params = {}) {
  if (DEMO_MODE) return mockApi.get(action, params);
  const url = new URL(CONFIG.API_URL);
  url.searchParams.set('action', action);
  Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  return request(url.toString(), { method: 'GET' }, CONFIG.REQUEST_TIMEOUT_MS);
}

function rawPost(action, data, timeoutMs, withSession = true) {
  let payload = { ...data };
  if (withSession) payload = getTokenKind() === 'google' ? { ...data, idToken: getToken() } : { ...data, sessionToken: getToken() };
  if (DEMO_MODE) return mockApi.post(action, payload);
  return request(CONFIG.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, data: payload })
  }, timeoutMs);
}

/** POST with the session key. If the session has ended, asks the user to sign in again and retries once. */
async function post(action, data, timeoutMs = CONFIG.REQUEST_TIMEOUT_MS) {
  try {
    return await rawPost(action, data, timeoutMs);
  } catch (err) {
    if (err.code !== 'AUTH_EXPIRED' && err.code !== 'AUTH_REQUIRED') throw err;
    clearSession();
    await reauthenticate();
    return rawPost(action, data, timeoutMs);
  }
}

/** Sign-in calls (no session key attached, no retry). */
export const authApi = {
  login: (idToken) => rawPost('login', { idToken }, CONFIG.REQUEST_TIMEOUT_MS, false),
  logout: (sessionToken) => rawPost('logout', { sessionToken }, CONFIG.REQUEST_TIMEOUT_MS, false)
};

let configPromise = null;

export const api = {
  /** Event configuration (cached for the page's lifetime). */
  getConfig() {
    if (!configPromise) configPromise = get('config').catch((e) => { configPromise = null; throw e; });
    return configPromise;
  },
  checkCode: (code) => get('checkCode', { code }),
  checkCodeAvailability: (code) => get('checkCodeAvailability', { code }),
  lookupCnic: (cnic) => post('lookupCnic', { cnic }),
  submitParticipant: (data) => post('submitParticipant', data, CONFIG.UPLOAD_TIMEOUT_MS),
  submitAmbassador: (data) => post('submitAmbassador', data),
  myStatus: () => post('myStatus', {}),
  resubmitReceipt: (data) => post('resubmitReceipt', data, CONFIG.UPLOAD_TIMEOUT_MS)
};
