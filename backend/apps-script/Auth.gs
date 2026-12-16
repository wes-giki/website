/**
 * Sign-in.
 *
 * 1. The website signs the user in with Google (Google Identity Services) and sends the
 *    Google ID token ONCE to the `login` action.
 * 2. login() verifies that token with Google and creates a "remember me" session: a random
 *    session key valid for SESSION_DAYS (default 30). Only a SHA-256 hash of the key is
 *    stored, in the Sessions tab; the key itself lives only in the user's browser.
 * 3. Every later request sends that session key. logout() ends the session on the server.
 *
 * The email typed in a form is never trusted: it always comes from the verified session.
 */

var GOOGLE_ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
var SESSION_CACHE_SECONDS = 600;

/**
 * Returns the signed-in user for a request carrying a session key (normal case) or a
 * Google ID token (used by login, and accepted for backwards compatibility).
 * @returns {{email:string, name:string, picture:string}}
 * @throws AppError AUTH_REQUIRED / AUTH_EXPIRED
 */
function requireUser(data) {
  var sessionKey = str(data && data.sessionToken);
  if (sessionKey) return userFromSession_(sessionKey);
  var idToken = str(data && data.idToken);
  if (idToken) return verifyGoogleIdToken_(idToken);
  throw new AppError('AUTH_REQUIRED', 'Please sign in with Google to continue.');
}

/** Action: exchange a Google ID token for a long-lived session key. */
function login(data) {
  var user = verifyGoogleIdToken_(str(data && data.idToken));
  var days = Math.max(1, Math.min(90, Number(setting('SESSION_DAYS', 30)) || 30));
  var key = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  var now = new Date();
  var expires = new Date(now.getTime() + days * 24 * 3600 * 1000);
  withLock(function () {
    Db.append(SHEETS.SESSIONS, {
      SessionHash: hashKey_(key),
      Email: user.email,
      Name: user.name,
      Picture: user.picture,
      CreatedAt: now,
      ExpiresAt: expires,
      LastSeenAt: now,
      RevokedAt: ''
    });
  });
  return { sessionToken: key, email: user.email, name: user.name, picture: user.picture, expiresAt: expires.toISOString() };
}

/** Action: end a session (Sign out). Always succeeds, so signing out never gets stuck. */
function logout(data) {
  var key = str(data && data.sessionToken);
  if (!key) return { ok: true };
  var hash = hashKey_(key);
  CacheService.getScriptCache().remove('ses_' + hash);
  withLock(function () {
    var row = Db.find(SHEETS.SESSIONS, function (s) { return str(s.SessionHash) === hash; });
    if (row && !str(row.RevokedAt)) Db.update(SHEETS.SESSIONS, row._row, { RevokedAt: new Date() });
  });
  return { ok: true };
}

function userFromSession_(key) {
  var hash = hashKey_(key);
  var cache = CacheService.getScriptCache();
  var cached = cache.get('ses_' + hash);
  var info = cached ? JSON.parse(cached) : null;
  if (!info) {
    var row = Db.find(SHEETS.SESSIONS, function (s) { return str(s.SessionHash) === hash; });
    if (!row || str(row.RevokedAt)) {
      throw new AppError('AUTH_REQUIRED', 'You have been signed out. Please sign in with Google again.');
    }
    var exp = row.ExpiresAt instanceof Date ? row.ExpiresAt.getTime() : new Date(row.ExpiresAt).getTime();
    info = { email: str(row.Email).toLowerCase(), name: str(row.Name), picture: str(row.Picture), exp: exp };
    var ttl = Math.min(SESSION_CACHE_SECONDS, Math.floor((exp - Date.now()) / 1000));
    if (ttl > 30) cache.put('ses_' + hash, JSON.stringify(info), ttl);
  }
  if (!info.exp || info.exp <= Date.now()) {
    throw new AppError('AUTH_EXPIRED', 'Your sign-in has expired. Please sign in with Google again.');
  }
  return { email: info.email, name: info.name, picture: info.picture };
}

function hashKey_(key) {
  return Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, key)).replace(/=+$/, '');
}

/** Verifies a Google ID token with Google and checks it was issued for this website. */
function verifyGoogleIdToken_(token) {
  if (!token) throw new AppError('AUTH_REQUIRED', 'Please sign in with Google to continue.');

  var cache = CacheService.getScriptCache();
  var key = 'tok_' + hashKey_(token).slice(0, 40);
  var cached = cache.get(key);
  var info = cached ? JSON.parse(cached) : fetchTokenInfo_(token);

  var clientId = str(setting('GOOGLE_CLIENT_ID', ''));
  if (!clientId) throw new AppError('SERVER', 'Google sign-in is not configured (GOOGLE_CLIENT_ID).');
  var nowSec = Math.floor(Date.now() / 1000);

  if (!info || str(info.aud) !== clientId || GOOGLE_ISSUERS.indexOf(str(info.iss)) === -1) {
    throw new AppError('AUTH_REQUIRED', 'Your sign-in could not be verified. Please sign in with Google again.');
  }
  if (Number(info.exp) <= nowSec) {
    throw new AppError('AUTH_EXPIRED', 'Your sign-in has expired. Please sign in with Google again.');
  }
  if (String(info.email_verified) !== 'true') {
    throw new AppError('AUTH_REQUIRED', 'Your Google account email is not verified.');
  }
  var email = normalizeEmail(info.email);
  if (!email) throw new AppError('AUTH_REQUIRED', 'Your Google account has no usable email address.');

  if (!cached) {
    var ttl = Math.min(600, Number(info.exp) - nowSec);
    if (ttl > 30) cache.put(key, JSON.stringify(info), ttl);
  }
  return { email: email, name: str(info.name), picture: str(info.picture) };
}

/** Asks Google to validate the token (signature, expiry) and returns its claims, or null. */
function fetchTokenInfo_(token) {
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), {
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) return null;
  try { return JSON.parse(res.getContentText()); } catch (e) { return null; }
}
