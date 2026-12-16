/**
 * IKHTIRAH Registration backend – ALL-IN-ONE FILE.
 * Paste this whole file into Code.gs in Apps Script (Extensions → Apps Script).
 * Generated from backend/apps-script/*.gs – edit those files, not this one.
 */


// ======================================================================
// Config.gs
// ======================================================================
/**
 * IKHTIRAH Registration – shared constants.
 * Sheet names and headers here are the single source of truth for the schema
 * (see docs/database-schema.md).
 */

var SHEETS = {
  REGISTRATIONS: 'Registrations',
  REGISTRATION_MODULES: 'RegistrationModules',
  AMBASSADORS: 'Ambassadors',
  MODULES: 'Modules',
  CATEGORIES: 'Categories',
  TRANSPORT: 'Transport',
  TIERS: 'AmbassadorTiers',
  SETTINGS: 'Settings',
  TEMPLATES: 'EmailTemplates',
  LOG: 'Log',
  EMAIL_LOG: 'EmailLog',
  SESSIONS: 'Sessions'
};

var HEADERS = {};
HEADERS[SHEETS.REGISTRATIONS] = [
  'RegistrationID', 'SubmittedAt', 'FullName', 'Email', 'WhatsApp', 'CNIC', 'City', 'Institute',
  'Modules', 'ModuleCount', 'StartupConceptCategory', 'StartupPrototypeCategory',
  'Accommodation', 'Transport', 'ModuleFees', 'TransportCharge', 'AccommodationCharge', 'Subtotal',
  'IsAmbassador', 'DiscountPercent', 'DiscountAmount', 'TotalPayable', 'AmbassadorCodeUsed',
  'ReceiptURL', 'ReceiptFileID', 'ReceiptUploadedAt', 'ResubmissionCount',
  'PaymentStatus', 'RejectionReason', 'RegistrationStatus', 'VerifiedBy', 'VerifiedAt', 'AdminNotes'
];
HEADERS[SHEETS.REGISTRATION_MODULES] = ['RegistrationID', 'ModuleID', 'ModuleName', 'Category', 'Fee'];
HEADERS[SHEETS.AMBASSADORS] = [
  'AmbassadorID', 'CreatedAt', 'FullName', 'Email', 'WhatsApp', 'CNIC', 'City', 'Institute',
  'AmbassadorCode', 'TotalReferrals', 'VerifiedReferrals', 'PendingReferrals',
  'CurrentDiscountPercent', 'ParticipantRegistrationID', 'Status'
];
HEADERS[SHEETS.MODULES] = ['ModuleID', 'Name', 'Description', 'Fee', 'RequiresCategory', 'Active', 'SortOrder'];
HEADERS[SHEETS.CATEGORIES] = ['Category', 'Active'];
HEADERS[SHEETS.TRANSPORT] = ['OptionID', 'Label', 'Charge', 'Active', 'SortOrder'];
HEADERS[SHEETS.TIERS] = ['MinVerifiedReferrals', 'DiscountPercent'];
HEADERS[SHEETS.SETTINGS] = ['Key', 'Value', 'Description'];
HEADERS[SHEETS.TEMPLATES] = ['TemplateKey', 'Subject', 'Body'];
HEADERS[SHEETS.LOG] = ['Timestamp', 'Actor', 'Action', 'RegistrationID', 'Field', 'OldValue', 'NewValue', 'Details'];
HEADERS[SHEETS.EMAIL_LOG] = ['Timestamp', 'To', 'TemplateKey', 'Subject', 'RegistrationID', 'Status', 'Error'];
HEADERS[SHEETS.SESSIONS] = ['SessionHash', 'Email', 'Name', 'Picture', 'CreatedAt', 'ExpiresAt', 'LastSeenAt', 'RevokedAt'];

var PAYMENT_STATUS = { PENDING: 'Pending', VERIFIED: 'Verified', REJECTED: 'Rejected' };
var REG_STATUS = {
  PENDING: 'Pending Payment Verification',
  CONFIRMED: 'Confirmed',
  REJECTED: 'Payment Rejected'
};

var STARTUP_CATEGORY_COLUMNS = {
  STARTUP_CONCEPT: 'StartupConceptCategory',
  STARTUP_PROTOTYPE: 'StartupPrototypeCategory'
};

var ALLOWED_RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

var AMBASSADOR_CODE_PATTERN = /^[A-Za-z0-9]{4,20}$/;

// ======================================================================
// Utils.gs
// ======================================================================
/** Errors, normalisation and validation helpers. */

function AppError(code, message, field) {
  this.name = 'AppError';
  this.code = code;       // VALIDATION | DUPLICATE | NOT_FOUND | CLOSED | SERVER | FORBIDDEN
  this.message = message;
  this.field = field || null;
}
AppError.prototype = Object.create(Error.prototype);
AppError.prototype.constructor = AppError;

function str(v) {
  return v === null || v === undefined ? '' : String(v).trim();
}

function collapseSpaces(v) {
  return str(v).replace(/\s+/g, ' ');
}

/** Returns 13 digits or '' */
function cnicDigits(v) {
  var d = str(v).replace(/\D/g, '');
  return d.length === 13 ? d : '';
}

function formatCnic(digits) {
  return digits.slice(0, 5) + '-' + digits.slice(5, 12) + '-' + digits.slice(12);
}

/** Configured eligibility rule: last CNIC digit must be even. */
function isEligibleCnic(digits) {
  return digits.length === 13 && parseInt(digits.charAt(12), 10) % 2 === 0;
}

/** Normalises Pakistani mobile numbers to +923XXXXXXXXX, or '' if invalid. */
function normalizePhone(v) {
  var d = str(v).replace(/[^\d+]/g, '');
  if (/^\+923\d{9}$/.test(d)) return d;
  if (/^923\d{9}$/.test(d)) return '+' + d;
  if (/^03\d{9}$/.test(d)) return '+92' + d.slice(1);
  return '';
}

function normalizeEmail(v) {
  var e = str(v).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120 ? e : '';
}

function requireText(value, field, label, min, max) {
  var v = collapseSpaces(value);
  if (v.length < min || v.length > max) {
    throw new AppError('VALIDATION', label + ' must be between ' + min + ' and ' + max + ' characters.', field);
  }
  return v;
}

/**
 * Validates and normalises the personal-details block shared by both forms.
 * verifiedEmail comes from Google sign-in and always wins over anything typed.
 */
function validatePersonalDetails(input, verifiedEmail) {
  var fullName = requireText(input.fullName, 'fullName', 'Full name', 3, 80);
  if (!/^[\p{L} .'-]+$/u.test(fullName)) {
    throw new AppError('VALIDATION', 'Full name can only contain letters, spaces, dots, hyphens and apostrophes.', 'fullName');
  }
  var email = normalizeEmail(verifiedEmail);
  if (!email) throw new AppError('VALIDATION', 'Please enter a valid email address.', 'email');
  var whatsapp = normalizePhone(input.whatsapp);
  if (!whatsapp) throw new AppError('VALIDATION', 'Please enter a valid Pakistani mobile number, e.g. 0300 1234567.', 'whatsapp');
  var digits = cnicDigits(input.cnic);
  if (!digits) throw new AppError('VALIDATION', 'CNIC must have 13 digits, e.g. 12345-1234567-2.', 'cnic');
  if (!isEligibleCnic(digits)) {
    throw new AppError('INELIGIBLE', 'IKHTIRAH is open to female participants only. Male participants are not eligible.', 'cnic');
  }
  return {
    fullName: fullName,
    email: email,
    whatsapp: whatsapp,
    cnic: formatCnic(digits),
    city: requireText(input.city, 'city', 'City', 2, 60),
    institute: requireText(input.institute, 'institute', 'Institute / Organization', 2, 120)
  };
}

function yes(v) {
  return /^(yes|true|1|y)$/i.test(str(v));
}

function nowKarachi() {
  return new Date();
}

function escapeHtml(v) {
  return str(v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatRs(n) {
  var num = Math.round(Number(n) || 0);
  return 'Rs. ' + num.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** Runs fn while holding the script lock (serialises all writes). */
function withLock(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    throw new AppError('BUSY', 'The server is busy. Please try again in a moment.');
  }
  try {
    Db.invalidate();
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// ======================================================================
// Db.gs
// ======================================================================
/**
 * Tiny data-access layer over Google Sheets.
 * Rows are read as plain objects keyed by header name, so column order in the
 * Sheet does not matter.
 */

var Db = (function () {
  var cache = {};

  function ss() {
    return SpreadsheetApp.getActiveSpreadsheet();
  }

  function sheet(name) {
    var sh = ss().getSheetByName(name);
    if (!sh) throw new AppError('SERVER', 'Missing sheet "' + name + '". Run setupDatabase().');
    return sh;
  }

  function headers(name) {
    var sh = sheet(name);
    var lastCol = sh.getLastColumn();
    if (lastCol === 0) return [];
    return sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
  }

  /** Returns [{_row: <sheet row number>, Header: value, ...}] */
  function all(name) {
    if (cache[name]) return cache[name];
    var sh = sheet(name);
    var lastRow = sh.getLastRow();
    var hdr = headers(name);
    var rows = [];
    if (lastRow >= 2) {
      var values = sh.getRange(2, 1, lastRow - 1, hdr.length).getValues();
      for (var i = 0; i < values.length; i++) {
        var obj = { _row: i + 2 };
        var empty = true;
        for (var c = 0; c < hdr.length; c++) {
          obj[hdr[c]] = values[i][c];
          if (values[i][c] !== '' && values[i][c] !== null) empty = false;
        }
        if (!empty) rows.push(obj);
      }
    }
    cache[name] = rows;
    return rows;
  }

  function find(name, predicate) {
    var rows = all(name);
    for (var i = 0; i < rows.length; i++) if (predicate(rows[i])) return rows[i];
    return null;
  }

  function filter(name, predicate) {
    return all(name).filter(predicate);
  }

  function toRowArray(hdr, obj) {
    return hdr.map(function (h) {
      return obj.hasOwnProperty(h) ? safeCellValue(obj[h]) : '';
    });
  }

  function append(name, obj) {
    var sh = sheet(name);
    var hdr = headers(name);
    sh.appendRow(toRowArray(hdr, obj));
    invalidate(name);
  }

  function appendMany(name, objs) {
    if (!objs.length) return;
    var sh = sheet(name);
    var hdr = headers(name);
    var data = objs.map(function (o) { return toRowArray(hdr, o); });
    sh.getRange(sh.getLastRow() + 1, 1, data.length, hdr.length).setValues(data);
    invalidate(name);
  }

  /** Updates only the given fields of the row at rowNumber. */
  function update(name, rowNumber, fields) {
    var sh = sheet(name);
    var hdr = headers(name);
    Object.keys(fields).forEach(function (key) {
      var col = hdr.indexOf(key);
      if (col === -1) throw new AppError('SERVER', 'Unknown column "' + key + '" in ' + name);
      sh.getRange(rowNumber, col + 1).setValue(safeCellValue(fields[key]));
    });
    invalidate(name);
  }

  function columnIndex(name, header) {
    return headers(name).indexOf(header) + 1; // 1-based, 0 if missing
  }

  function invalidate(name) {
    if (name) delete cache[name]; else cache = {};
  }

  return {
    ss: ss, sheet: sheet, headers: headers, all: all, find: find, filter: filter,
    append: append, appendMany: appendMany, update: update, columnIndex: columnIndex,
    invalidate: invalidate
  };
})();

/**
 * Prevents formula injection: text that would be interpreted as a formula
 * (starts with = + - @) or long digit strings (lose leading zeros) are stored as text.
 */
function safeCellValue(value) {
  if (typeof value !== 'string') return value;
  if (/^[=+\-@]/.test(value) || /^0\d+$/.test(value)) return "'" + value;
  return value;
}

// ======================================================================
// Catalog.gs
// ======================================================================
/** Reads configuration tabs: Settings, Modules, Categories, Transport, AmbassadorTiers. */

function getSettings() {
  var map = {};
  Db.all(SHEETS.SETTINGS).forEach(function (r) {
    if (str(r.Key)) map[str(r.Key)] = r.Value;
  });
  return map;
}

function setting(key, fallback) {
  var s = getSettings();
  return s.hasOwnProperty(key) && str(s[key]) !== '' ? s[key] : fallback;
}

function settingList(key) {
  return str(setting(key, '')).split(/[,;\n]/).map(str).filter(Boolean);
}

function getModules() {
  return Db.all(SHEETS.MODULES)
    .filter(function (m) { return yes(m.Active); })
    .map(function (m) {
      return {
        id: str(m.ModuleID),
        name: str(m.Name),
        description: str(m.Description),
        fee: Number(m.Fee) || 0,
        requiresCategory: yes(m.RequiresCategory),
        sortOrder: Number(m.SortOrder) || 0
      };
    })
    .sort(function (a, b) { return a.sortOrder - b.sortOrder; });
}

function getCategories() {
  return Db.all(SHEETS.CATEGORIES)
    .filter(function (c) { return yes(c.Active); })
    .map(function (c) { return str(c.Category); });
}

function getTransportOptions() {
  return Db.all(SHEETS.TRANSPORT)
    .filter(function (t) { return yes(t.Active); })
    .map(function (t) {
      return { id: str(t.OptionID), label: str(t.Label), charge: Number(t.Charge) || 0, sortOrder: Number(t.SortOrder) || 0 };
    })
    .sort(function (a, b) { return a.sortOrder - b.sortOrder; });
}

function getTiers() {
  return Db.all(SHEETS.TIERS)
    .map(function (t) {
      return { min: Number(t.MinVerifiedReferrals) || 0, percent: Number(t.DiscountPercent) || 0 };
    })
    .sort(function (a, b) { return a.min - b.min; });
}

function discountForReferrals(verified) {
  var pct = 0;
  getTiers().forEach(function (t) { if (verified >= t.min) pct = t.percent; });
  return Math.max(0, Math.min(100, pct));
}

/** Parses PAYMENT_ACCOUNTS lines "Bank | Title | Number". */
function getPaymentAccounts() {
  return str(setting('PAYMENT_ACCOUNTS', '')).split('\n').map(str).filter(Boolean).map(function (line) {
    var p = line.split('|').map(str);
    return { bank: p[0] || '', title: p[1] || '', number: p[2] || '' };
  });
}

/** Parses REGISTRATION_DEADLINE as Asia/Karachi local time. */
function getDeadline() {
  var raw = setting('REGISTRATION_DEADLINE', '');
  if (raw instanceof Date) return raw;
  var m = str(raw).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/);
  if (!m) return null;
  // Pakistan is UTC+5 with no daylight saving.
  return new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], (m[4] ? +m[4] : 23) - 5, m[5] ? +m[5] : 59));
}

function isRegistrationOpen() {
  if (!yes(setting('REGISTRATION_OPEN', 'Yes'))) return false;
  var d = getDeadline();
  return !d || new Date().getTime() <= d.getTime();
}

/** Public configuration sent to the website. Contains no personal data. */
function getPublicConfig() {
  var deadline = getDeadline();
  return {
    eventName: str(setting('EVENT_NAME', 'IKHTIRAH')),
    registrationOpen: isRegistrationOpen(),
    deadline: deadline ? deadline.toISOString() : null,
    minModules: Number(setting('MIN_MODULES', 1)),
    maxModules: Number(setting('MAX_MODULES', 5)),
    modules: getModules(),
    categories: getCategories(),
    transport: getTransportOptions(),
    accommodationCharge: Number(setting('ACCOMMODATION_CHARGE', 0)) || 0,
    accommodationNote: str(setting('ACCOMMODATION_NOTE', '')),
    paymentInstructions: str(setting('PAYMENT_INSTRUCTIONS', '')),
    paymentAccounts: getPaymentAccounts(),
    maxReceiptMb: Number(setting('MAX_RECEIPT_MB', 5)) || 5,
    tiers: getTiers()
  };
}

// ======================================================================
// Auth.gs
// ======================================================================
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

// ======================================================================
// Fees.gs
// ======================================================================
/**
 * Fee calculation. The website shows the same breakdown live, but the amount
 * saved is always the one calculated here.
 *
 *   Subtotal = module fees + transport charge + accommodation charge
 *   Total    = Subtotal − ambassador discount (ambassadors only, on the whole subtotal)
 */
function calculateFee(selectedModules, transportOption, accommodation, accommodationCharge, discountPercent) {
  var lines = [];
  var moduleFees = 0;
  selectedModules.forEach(function (m) {
    moduleFees += m.fee;
    lines.push({ label: m.name + (m.category ? ' (' + m.category + ')' : ''), amount: m.fee });
  });

  var transportCharge = transportOption ? transportOption.charge : 0;
  if (transportOption && transportOption.id !== 'NONE') {
    lines.push({ label: 'Transport – ' + transportOption.label, amount: transportCharge });
  }

  var accCharge = accommodation ? (Number(accommodationCharge) || 0) : 0;
  if (accommodation && accCharge > 0) {
    lines.push({ label: 'Accommodation – Separate room with private bathroom', amount: accCharge });
  }

  var subtotal = moduleFees + transportCharge + accCharge;
  var pct = Math.max(0, Math.min(100, Number(discountPercent) || 0));
  var discountAmount = Math.round(subtotal * pct / 100);
  if (discountAmount > 0) {
    lines.push({ label: 'Ambassador discount (' + pct + '%)', amount: -discountAmount });
  }

  return {
    lines: lines,
    moduleFees: moduleFees,
    transportCharge: transportCharge,
    accommodationCharge: accCharge,
    subtotal: subtotal,
    discountPercent: pct,
    discountAmount: discountAmount,
    total: subtotal - discountAmount
  };
}

// ======================================================================
// Log.gs
// ======================================================================
/** Audit log. Never throws, so logging can't break a registration. */
function logAction(action, registrationId, details, field, oldValue, newValue, actor) {
  try {
    Db.append(SHEETS.LOG, {
      Timestamp: new Date(),
      Actor: actor || currentActor(),
      Action: action,
      RegistrationID: registrationId || '',
      Field: field || '',
      OldValue: oldValue === undefined ? '' : String(oldValue),
      NewValue: newValue === undefined ? '' : String(newValue),
      Details: details || ''
    });
  } catch (err) {
    console.error('logAction failed: ' + err);
  }
}

function currentActor() {
  try {
    var email = Session.getActiveUser().getEmail();
    return email || 'website';
  } catch (e) {
    return 'website';
  }
}

// ======================================================================
// Receipts.gs
// ======================================================================
/** Payment receipt validation and storage in a private Google Drive folder. */

function validateReceipt(receipt) {
  if (!receipt || !receipt.base64 || !receipt.mimeType) {
    throw new AppError('VALIDATION', 'Please upload a screenshot or PDF of your payment receipt.', 'receipt');
  }
  var type = str(receipt.mimeType).toLowerCase();
  if (ALLOWED_RECEIPT_TYPES.indexOf(type) === -1) {
    throw new AppError('VALIDATION', 'Receipt must be a JPG, PNG, WEBP or PDF file.', 'receipt');
  }
  var bytes;
  try {
    bytes = Utilities.base64Decode(String(receipt.base64).replace(/^data:[^,]+,/, ''));
  } catch (e) {
    throw new AppError('VALIDATION', 'The receipt file could not be read. Please upload it again.', 'receipt');
  }
  var maxMb = Number(setting('MAX_RECEIPT_MB', 5)) || 5;
  if (!bytes.length || bytes.length > maxMb * 1024 * 1024) {
    throw new AppError('VALIDATION', 'Receipt must be smaller than ' + maxMb + ' MB.', 'receipt');
  }
  if (!matchesMagicBytes(bytes, type)) {
    throw new AppError('VALIDATION', 'The receipt file type does not match its contents.', 'receipt');
  }
  return { bytes: bytes, mimeType: type };
}

/** Checks the file signature so a renamed file can't pass as an image/PDF. */
function matchesMagicBytes(bytes, type) {
  function b(i) { return (bytes[i] + 256) % 256; }
  if (type === 'image/jpeg') return b(0) === 0xFF && b(1) === 0xD8;
  if (type === 'image/png') return b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4E && b(3) === 0x47;
  if (type === 'application/pdf') return b(0) === 0x25 && b(1) === 0x50 && b(2) === 0x44 && b(3) === 0x46;
  if (type === 'image/webp') return b(8) === 0x57 && b(9) === 0x45 && b(10) === 0x42 && b(11) === 0x50;
  return false;
}

function receiptsFolder() {
  var id = str(setting('RECEIPTS_FOLDER_ID', ''));
  if (!id) throw new AppError('SERVER', 'Receipts folder is not configured. Run setupDatabase().');
  return DriveApp.getFolderById(id);
}

function saveReceipt(validated, registrationId, attempt) {
  var ext = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[validated.mimeType];
  var name = registrationId + '_receipt' + (attempt ? '_' + attempt : '') + '.' + ext;
  var blob = Utilities.newBlob(validated.bytes, validated.mimeType, name);
  var file = receiptsFolder().createFile(blob);
  return { id: file.getId(), url: file.getUrl() };
}

function trashFileQuietly(fileId) {
  try { DriveApp.getFileById(fileId).setTrashed(true); } catch (e) { /* ignore */ }
}

// ======================================================================
// Email.gs
// ======================================================================
/**
 * Template-based emails. Templates live in the EmailTemplates tab.
 * {{Name}} placeholders are HTML-escaped; placeholders whose name ends in "Html"
 * are inserted as-is (they are built from escaped values by the script).
 * Emails never throw: a failure is recorded in EmailLog and can be resent.
 */

function getTemplate(key) {
  return Db.find(SHEETS.TEMPLATES, function (t) { return str(t.TemplateKey) === key; });
}

function renderTemplate(text, data) {
  return String(text || '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, function (_, name) {
    if (!data.hasOwnProperty(name)) return '';
    return /Html$/.test(name) ? String(data[name]) : escapeHtml(data[name]);
  });
}

function renderSubject(text, data) {
  return String(text || '').replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, function (_, name) {
    return data.hasOwnProperty(name) ? str(data[name]).replace(/[\r\n]+/g, ' ') : '';
  });
}

function emailLayout(innerHtml) {
  return '' +
    '<div style="background:#f6f1f5;padding:24px 12px;font-family:Segoe UI,Arial,sans-serif;color:#2b1d28">' +
    '<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #eadde6">' +
    '<div style="background:#6d1d52;color:#ffffff;padding:20px 28px;font-size:20px;font-weight:700;letter-spacing:.5px">IKHTIRAH · WES GIKI</div>' +
    '<div style="padding:28px;font-size:15px;line-height:1.6">' + innerHtml + '</div>' +
    '<div style="padding:16px 28px;background:#faf6f9;color:#7a6673;font-size:12px">This is an automated email from the Women Engineering Society (WES), GIKI.</div>' +
    '</div></div>';
}

function sendTemplateEmail(key, to, data, refId) {
  var subject = '';
  try {
    var tpl = getTemplate(key);
    if (!tpl) throw new Error('Template ' + key + ' not found');
    subject = renderSubject(tpl.Subject, data);
    if (!to) throw new Error('No recipient');
    var recipients = String(to).split(',').filter(Boolean).length;
    if (MailApp.getRemainingDailyQuota() < recipients) throw new Error('Daily email quota reached');
    var options = {
      to: to,
      subject: subject,
      htmlBody: emailLayout(renderTemplate(tpl.Body, data)),
      name: str(setting('SENDER_NAME', 'Women Engineering Society (WES), GIKI'))
    };
    var replyTo = str(setting('REPLY_TO', ''));
    if (replyTo) options.replyTo = replyTo;
    MailApp.sendEmail(options);
    logEmail(to, key, subject, refId, 'Sent', '');
    return true;
  } catch (err) {
    logEmail(to, key, subject, refId, 'Failed', String(err && err.message || err));
    return false;
  }
}

function logEmail(to, key, subject, refId, status, error) {
  try {
    Db.append(SHEETS.EMAIL_LOG, {
      Timestamp: new Date(), To: to, TemplateKey: key, Subject: subject,
      RegistrationID: refId || '', Status: status, Error: error
    });
  } catch (e) {
    console.error('logEmail failed: ' + e);
  }
}

/**
 * Menu action: resends every email in EmailLog marked Failed (e.g. after the daily
 * quota resets). Rebuilds each email from the current registration data.
 */
function resendFailedEmails() {
  var failed = Db.filter(SHEETS.EMAIL_LOG, function (r) { return str(r.Status) === 'Failed'; });
  var done = 0;
  failed.forEach(function (row) {
    var ok = resendEmailFor(str(row.TemplateKey), str(row.RegistrationID));
    if (ok !== null) {
      Db.update(SHEETS.EMAIL_LOG, row._row, { Status: ok ? 'Resent' : 'Failed' });
      if (ok) done++;
    }
  });
  SpreadsheetApp.getActive().toast(done + ' of ' + failed.length + ' failed emails resent.', 'IKHTIRAH', 8);
}

function resendEmailFor(key, refId) {
  if (key === 'AMBASSADOR_WELCOME') {
    var amb = Db.find(SHEETS.AMBASSADORS, function (a) { return str(a.AmbassadorID) === refId; });
    if (!amb) return null;
    return sendTemplateEmail(key, str(amb.Email), {
      FullName: str(amb.FullName), AmbassadorCode: str(amb.AmbassadorCode), TiersHtml: tiersHtml()
    }, refId);
  }
  var reg = findRegistrationById(refId);
  if (!reg) return null;
  var modulesHtml = modulesListHtml(modulesForRegistration(refId));
  if (key === 'LIAISON_ALERT') {
    sendLiaisonAlert(refId, str(reg.FullName), modulesHtml, reg.TotalPayable, str(reg.ReceiptURL), Number(reg.ResubmissionCount) > 0);
    return true;
  }
  return sendTemplateEmail(key, str(reg.Email), registrationEmailData(reg, modulesHtml), refId);
}

function registrationEmailData(reg, modulesHtml) {
  return {
    FullName: str(reg.FullName),
    RegistrationID: str(reg.RegistrationID),
    ModulesHtml: modulesHtml,
    TotalPayable: formatRs(reg.TotalPayable),
    RejectionReason: str(reg.RejectionReason),
    WhatsAppLink: str(setting('WHATSAPP_LINK', '')),
    StatusPageURL: str(setting('STATUS_PAGE_URL', ''))
  };
}

// ======================================================================
// Registrations.gs
// ======================================================================
/** Participant registration. */

function findRegistrationByCnic(cnic) {
  return Db.find(SHEETS.REGISTRATIONS, function (r) { return str(r.CNIC) === cnic; });
}

function findRegistrationByEmail(email) {
  return Db.find(SHEETS.REGISTRATIONS, function (r) { return str(r.Email).toLowerCase() === email; });
}

function findRegistrationById(id) {
  var target = str(id).toUpperCase();
  return Db.find(SHEETS.REGISTRATIONS, function (r) { return str(r.RegistrationID).toUpperCase() === target; });
}

function nextRegistrationId() {
  var prefix = str(setting('ID_PREFIX', 'IKH'));
  var max = 0;
  Db.all(SHEETS.REGISTRATIONS).forEach(function (r) {
    var m = str(r.RegistrationID).match(/(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return prefix + '-' + ('000' + (max + 1)).slice(-4);
}

/** Validates module selection against the Modules/Categories tabs. */
function resolveModules(selection) {
  if (!Array.isArray(selection)) selection = [];
  var catalog = getModules();
  var categories = getCategories();
  var minM = Number(setting('MIN_MODULES', 1));
  var maxM = Number(setting('MAX_MODULES', 5));
  var seen = {};
  var resolved = [];

  selection.forEach(function (item) {
    var id = str(item && item.id);
    if (!id || seen[id]) return;
    seen[id] = true;
    var mod = null;
    for (var i = 0; i < catalog.length; i++) if (catalog[i].id === id) mod = catalog[i];
    if (!mod) throw new AppError('VALIDATION', 'One of the selected modules is not available.', 'modules');
    var category = '';
    if (mod.requiresCategory) {
      category = str(item.category);
      if (categories.indexOf(category) === -1) {
        throw new AppError('VALIDATION', 'Please choose a category for ' + mod.name + '.', 'category_' + mod.id);
      }
    }
    resolved.push({ id: mod.id, name: mod.name, fee: mod.fee, category: category });
  });

  if (resolved.length < minM || resolved.length > maxM) {
    throw new AppError('VALIDATION', 'Please select between ' + minM + ' and ' + maxM + ' modules.', 'modules');
  }
  return resolved;
}

function resolveTransport(id) {
  var options = getTransportOptions();
  for (var i = 0; i < options.length; i++) if (options[i].id === str(id)) return options[i];
  throw new AppError('VALIDATION', 'Please choose a transport option.', 'transport');
}

/**
 * Works out the discount and referral code for a registration.
 * Ambassadors get their tier discount and may not enter any code.
 * Everyone else gets no discount; a valid code only credits the referral.
 */
function resolveAmbassadorContext(cnic, rawCode, email) {
  var code = str(rawCode);
  var self = findAmbassadorByCnic(cnic);
  if (self && str(self.Email).toLowerCase() !== email) {
    throw new AppError('VALIDATION', 'This CNIC belongs to an ambassador who signed up with a different Google account. Please sign in with that account.', 'cnic');
  }
  if (self && str(self.Status) !== 'Inactive') {
    if (code) {
      throw new AppError('VALIDATION', 'Ambassadors cannot use a referral code on their own registration.', 'ambassadorCode');
    }
    var counts = countReferrals(str(self.AmbassadorCode));
    return { isAmbassador: true, ambassador: self, discountPercent: discountForReferrals(counts.verified), codeUsed: '' };
  }
  if (code) {
    var amb = findAmbassadorByCode(code);
    if (!amb || str(amb.Status) === 'Inactive') {
      throw new AppError('VALIDATION', 'This ambassador code is not valid. Codes are case-sensitive.', 'ambassadorCode');
    }
    return { isAmbassador: false, ambassador: null, discountPercent: 0, codeUsed: str(amb.AmbassadorCode) };
  }
  return { isAmbassador: false, ambassador: null, discountPercent: 0, codeUsed: '' };
}

function submitParticipant(data) {
  data = data || {};
  if (str(data.website)) throw new AppError('VALIDATION', 'Submission rejected.'); // honeypot
  if (!isRegistrationOpen()) throw new AppError('CLOSED', 'Registrations for IKHTIRAH are closed.');

  var user = requireUser(data);
  // Validation that doesn't need the lock runs first.
  var person = validatePersonalDetails(data, user.email);
  var accommodation = str(data.accommodation);
  if (accommodation !== 'Yes' && accommodation !== 'No') {
    throw new AppError('VALIDATION', 'Please choose your room type.', 'accommodation');
  }
  var receipt = validateReceipt(data.receipt);
  if (data.confirm !== true) {
    throw new AppError('VALIDATION', 'Please confirm that your details are correct.', 'confirm');
  }

  var result = withLock(function () {
    if (findRegistrationByCnic(person.cnic)) {
      throw new AppError('DUPLICATE', 'A registration with this CNIC already exists.', 'cnic');
    }
    if (findRegistrationByEmail(person.email)) {
      throw new AppError('DUPLICATE', 'You have already registered with this Google account. Open "My status" to view it.', 'email');
    }

    var modules = resolveModules(data.modules);
    var transport = resolveTransport(data.transport);
    var amb = resolveAmbassadorContext(person.cnic, data.ambassadorCode, person.email);
    var fee = calculateFee(modules, transport, accommodation === 'Yes',
      setting('ACCOMMODATION_CHARGE', 0), amb.discountPercent);

    var id = nextRegistrationId();
    var file = saveReceipt(receipt, id, 0);
    var now = new Date();
    var categoryOf = function (moduleId) {
      for (var i = 0; i < modules.length; i++) if (modules[i].id === moduleId) return modules[i].category;
      return '';
    };

    try {
      Db.append(SHEETS.REGISTRATIONS, {
        RegistrationID: id,
        SubmittedAt: now,
        FullName: person.fullName,
        Email: person.email,
        WhatsApp: person.whatsapp,
        CNIC: person.cnic,
        City: person.city,
        Institute: person.institute,
        Modules: modules.map(function (m) { return m.name; }).join(', '),
        ModuleCount: modules.length,
        StartupConceptCategory: categoryOf('STARTUP_CONCEPT'),
        StartupPrototypeCategory: categoryOf('STARTUP_PROTOTYPE'),
        Accommodation: accommodation,
        Transport: transport.label,
        ModuleFees: fee.moduleFees,
        TransportCharge: fee.transportCharge,
        AccommodationCharge: fee.accommodationCharge,
        Subtotal: fee.subtotal,
        IsAmbassador: amb.isAmbassador ? 'Yes' : 'No',
        DiscountPercent: fee.discountPercent,
        DiscountAmount: fee.discountAmount,
        TotalPayable: fee.total,
        AmbassadorCodeUsed: amb.codeUsed,
        ReceiptURL: file.url,
        ReceiptFileID: file.id,
        ReceiptUploadedAt: now,
        ResubmissionCount: 0,
        PaymentStatus: PAYMENT_STATUS.PENDING,
        RejectionReason: '',
        RegistrationStatus: REG_STATUS.PENDING,
        VerifiedBy: '',
        VerifiedAt: '',
        AdminNotes: ''
      });
      Db.appendMany(SHEETS.REGISTRATION_MODULES, modules.map(function (m) {
        return { RegistrationID: id, ModuleID: m.id, ModuleName: m.name, Category: m.category, Fee: m.fee };
      }));
    } catch (err) {
      trashFileQuietly(file.id);
      throw err;
    }

    if (amb.isAmbassador) {
      Db.update(SHEETS.AMBASSADORS, amb.ambassador._row, { ParticipantRegistrationID: id });
    }
    if (amb.codeUsed) recalculateAmbassador(amb.codeUsed);

    logAction('REGISTRATION_SUBMITTED', id, 'Total ' + formatRs(fee.total) +
      (amb.codeUsed ? '; code ' + amb.codeUsed : '') + (amb.isAmbassador ? '; ambassador ' + fee.discountPercent + '%' : ''));

    return { id: id, person: person, modules: modules, fee: fee, receiptUrl: file.url, transport: transport };
  });

  // Emails are sent after the lock is released so other submissions aren't blocked.
  var modulesHtml = modulesListHtml(result.modules);
  sendTemplateEmail('REGISTRATION_RECEIVED', result.person.email, {
    FullName: result.person.fullName,
    RegistrationID: result.id,
    ModulesHtml: modulesHtml,
    TotalPayable: formatRs(result.fee.total)
  }, result.id);
  sendLiaisonAlert(result.id, result.person.fullName, modulesHtml, result.fee.total, result.receiptUrl, false);

  return {
    registrationId: result.id,
    fullName: result.person.fullName,
    email: result.person.email,
    total: result.fee.total,
    breakdown: result.fee.lines
  };
}

function modulesListHtml(modules) {
  return '<ul>' + modules.map(function (m) {
    return '<li>' + escapeHtml(m.name) + (m.category ? ' – ' + escapeHtml(m.category) : '') + '</li>';
  }).join('') + '</ul>';
}

function modulesForRegistration(id) {
  return Db.filter(SHEETS.REGISTRATION_MODULES, function (r) { return str(r.RegistrationID) === id; })
    .map(function (r) { return { id: str(r.ModuleID), name: str(r.ModuleName), category: str(r.Category), fee: Number(r.Fee) || 0 }; });
}

function sendLiaisonAlert(id, fullName, modulesHtml, total, receiptUrl, isResubmission) {
  var recipients = settingList('LIAISON_EMAILS');
  if (!recipients.length) return;
  sendTemplateEmail('LIAISON_ALERT', recipients.join(','), {
    FullName: fullName,
    RegistrationID: id,
    ModulesHtml: modulesHtml,
    TotalPayable: formatRs(total),
    ReceiptURL: receiptUrl,
    SheetURL: str(setting('SHEET_URL', '')),
    AlertType: isResubmission ? 'A rejected registration has uploaded a new payment receipt.' : 'A new registration has been submitted.'
  }, id);
}

/** Lightweight pre-check used by the form when the CNIC is entered. */
function lookupCnic(data) {
  var user = requireUser(data);
  var digits = cnicDigits(data && data.cnic);
  if (!digits) throw new AppError('VALIDATION', 'CNIC must have 13 digits.', 'cnic');
  if (!isEligibleCnic(digits)) {
    return { eligible: false };
  }
  var cnic = formatCnic(digits);
  var amb = findAmbassadorByCnic(cnic);
  var otherAccount = !!(amb && str(amb.Email).toLowerCase() !== user.email);
  var isAmb = !!(amb && !otherAccount && str(amb.Status) !== 'Inactive');
  var verified = isAmb ? countReferrals(str(amb.AmbassadorCode)).verified : 0;
  return {
    eligible: true,
    alreadyRegistered: !!findRegistrationByCnic(cnic),
    isAmbassador: isAmb,
    ambassadorOtherAccount: otherAccount,
    verifiedReferrals: verified,
    discountPercent: isAmb ? discountForReferrals(verified) : 0
  };
}

// ======================================================================
// Ambassadors.gs
// ======================================================================
/** Ambassador registration and referral tracking. */

function findAmbassadorByCnic(cnic) {
  return Db.find(SHEETS.AMBASSADORS, function (a) { return str(a.CNIC) === cnic; });
}

/** Case-sensitive exact match. */
function findAmbassadorByCode(code) {
  var c = str(code);
  if (!c) return null;
  return Db.find(SHEETS.AMBASSADORS, function (a) { return str(a.AmbassadorCode) === c; });
}

function nextAmbassadorId() {
  var max = 0;
  Db.all(SHEETS.AMBASSADORS).forEach(function (a) {
    var m = str(a.AmbassadorID).match(/(\d+)$/);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  return 'AMB-' + ('00' + (max + 1)).slice(-3);
}

function validateAmbassadorCode(raw) {
  var code = str(raw);
  if (!AMBASSADOR_CODE_PATTERN.test(code)) {
    throw new AppError('VALIDATION', 'Ambassador code must be 4–20 letters or numbers with no spaces.', 'ambassadorCode');
  }
  return code;
}

function submitAmbassador(data) {
  data = data || {};
  if (str(data.website)) throw new AppError('VALIDATION', 'Submission rejected.');
  if (!isRegistrationOpen()) throw new AppError('CLOSED', 'Ambassador registrations for IKHTIRAH are closed.');

  var user = requireUser(data);
  var person = validatePersonalDetails(data, user.email);
  var code = validateAmbassadorCode(data.ambassadorCode);

  var result = withLock(function () {
    if (findAmbassadorByCnic(person.cnic)) {
      throw new AppError('DUPLICATE', 'An ambassador with this CNIC is already registered.', 'cnic');
    }
    if (Db.find(SHEETS.AMBASSADORS, function (a) { return str(a.Email).toLowerCase() === person.email; })) {
      throw new AppError('DUPLICATE', 'You are already registered as an ambassador with this Google account.', 'email');
    }
    if (findAmbassadorByCode(code)) {
      throw new AppError('DUPLICATE', 'This ambassador code is already taken. Please choose another.', 'ambassadorCode');
    }

    var id = nextAmbassadorId();
    var ownReg = findRegistrationByCnic(person.cnic);
    Db.append(SHEETS.AMBASSADORS, {
      AmbassadorID: id,
      CreatedAt: new Date(),
      FullName: person.fullName,
      Email: person.email,
      WhatsApp: person.whatsapp,
      CNIC: person.cnic,
      City: person.city,
      Institute: person.institute,
      AmbassadorCode: code,
      TotalReferrals: 0,
      VerifiedReferrals: 0,
      PendingReferrals: 0,
      CurrentDiscountPercent: 0,
      ParticipantRegistrationID: ownReg && str(ownReg.Email).toLowerCase() === person.email ? str(ownReg.RegistrationID) : '',
      Status: 'Active'
    });
    logAction('AMBASSADOR_CREATED', '', id + ' created code ' + code);
    return { id: id };
  });

  sendTemplateEmail('AMBASSADOR_WELCOME', person.email, {
    FullName: person.fullName,
    AmbassadorCode: code,
    TiersHtml: tiersHtml()
  }, result.id);

  return { ambassadorId: result.id, fullName: person.fullName, ambassadorCode: code };
}

function tiersHtml() {
  var tiers = getTiers().filter(function (t) { return t.percent > 0; });
  return '<ul>' + tiers.map(function (t) {
    return '<li><strong>' + t.min + '+ successful registrations:</strong> ' + t.percent + '% discount on your registration fee</li>';
  }).join('') + '</ul>';
}

/** Counts referrals from Registrations (source of truth, so nothing is ever double-counted). */
function countReferrals(code) {
  var c = str(code);
  var counts = { total: 0, verified: 0, pending: 0, rejected: 0 };
  if (!c) return counts;
  Db.all(SHEETS.REGISTRATIONS).forEach(function (r) {
    if (str(r.AmbassadorCodeUsed) !== c) return;
    counts.total++;
    var s = str(r.PaymentStatus);
    if (s === PAYMENT_STATUS.VERIFIED) counts.verified++;
    else if (s === PAYMENT_STATUS.REJECTED) counts.rejected++;
    else counts.pending++;
  });
  return counts;
}

function recalculateAmbassador(code) {
  var amb = findAmbassadorByCode(code);
  if (!amb) return null;
  var counts = countReferrals(code);
  Db.update(SHEETS.AMBASSADORS, amb._row, {
    TotalReferrals: counts.total,
    VerifiedReferrals: counts.verified,
    PendingReferrals: counts.pending,
    CurrentDiscountPercent: discountForReferrals(counts.verified)
  });
  return counts;
}

/** Public check used live by the participant form. Reveals only whether the code is valid. */
function checkAmbassadorCode(data) {
  var code = str(data && data.code);
  var amb = findAmbassadorByCode(code);
  return { valid: !!(amb && str(amb.Status) !== 'Inactive') };
}

/** Public check used live by the ambassador form. */
function checkCodeAvailability(data) {
  var code = str(data && data.code);
  if (!AMBASSADOR_CODE_PATTERN.test(code)) return { available: false, reason: 'format' };
  return { available: !findAmbassadorByCode(code) };
}

// ======================================================================
// Status.gs
// ======================================================================
/**
 * "My status" page. The signed-in Google account decides what is shown, so
 * nobody can look up someone else's registration.
 */

function participantView(reg) {
  var confirmed = str(reg.PaymentStatus) === PAYMENT_STATUS.VERIFIED;
  var rejected = str(reg.PaymentStatus) === PAYMENT_STATUS.REJECTED;
  return {
    registrationId: str(reg.RegistrationID),
    fullName: str(reg.FullName),
    modules: modulesForRegistration(str(reg.RegistrationID)),
    accommodation: str(reg.Accommodation),
    transport: str(reg.Transport),
    totalPayable: Number(reg.TotalPayable) || 0,
    discountPercent: Number(reg.DiscountPercent) || 0,
    paymentStatus: str(reg.PaymentStatus),
    registrationStatus: str(reg.RegistrationStatus),
    rejectionReason: rejected ? str(reg.RejectionReason) : '',
    canResubmit: rejected,
    whatsappLink: confirmed ? str(setting('WHATSAPP_LINK', '')) : '',
    paymentAccounts: rejected ? getPaymentAccounts() : [],
    maxReceiptMb: Number(setting('MAX_RECEIPT_MB', 5)) || 5
  };
}

function ambassadorView(amb) {
  var code = str(amb.AmbassadorCode);
  var counts = countReferrals(code);
  var tiers = getTiers();
  var next = null;
  for (var i = 0; i < tiers.length; i++) {
    if (tiers[i].min > counts.verified) { next = tiers[i]; break; }
  }
  return {
    fullName: str(amb.FullName),
    institute: str(amb.Institute),
    ambassadorCode: code,
    status: str(amb.Status),
    totalReferrals: counts.total,
    verifiedReferrals: counts.verified,
    pendingReferrals: counts.pending,
    rejectedReferrals: counts.rejected,
    currentDiscountPercent: discountForReferrals(counts.verified),
    nextTier: next ? { min: next.min, percent: next.percent, remaining: next.min - counts.verified } : null,
    participantRegistrationId: str(amb.ParticipantRegistrationID)
  };
}

function findAmbassadorByEmail(email) {
  return Db.find(SHEETS.AMBASSADORS, function (a) { return str(a.Email).toLowerCase() === email; });
}

/** Everything the signed-in user has: participant registration and/or ambassador profile. */
function getMyStatus(data) {
  var user = requireUser(data);
  var reg = findRegistrationByEmail(user.email);
  var amb = findAmbassadorByEmail(user.email);
  return {
    email: user.email,
    participant: reg ? participantView(reg) : null,
    ambassador: amb ? ambassadorView(amb) : null
  };
}

function resubmitReceipt(data) {
  var user = requireUser(data);
  var receipt = validateReceipt(data && data.receipt);
  var result = withLock(function () {
    var reg = findRegistrationByEmail(user.email);
    if (!reg) throw new AppError('NOT_FOUND', 'No registration found for ' + user.email + '.');
    if (str(reg.PaymentStatus) !== PAYMENT_STATUS.REJECTED) {
      throw new AppError('FORBIDDEN', 'A new receipt can only be uploaded after a payment has been rejected.');
    }
    var id = str(reg.RegistrationID);
    var attempt = (Number(reg.ResubmissionCount) || 0) + 1;
    var file = saveReceipt(receipt, id, attempt);
    var oldReason = str(reg.RejectionReason);
    Db.update(SHEETS.REGISTRATIONS, reg._row, {
      ReceiptURL: file.url,
      ReceiptFileID: file.id,
      ReceiptUploadedAt: new Date(),
      ResubmissionCount: attempt,
      PaymentStatus: PAYMENT_STATUS.PENDING,
      RegistrationStatus: REG_STATUS.PENDING,
      RejectionReason: '',
      AdminNotes: (str(reg.AdminNotes) ? str(reg.AdminNotes) + '\n' : '') +
        'Rejected before (attempt ' + attempt + '): ' + oldReason
    });
    if (str(reg.AmbassadorCodeUsed)) recalculateAmbassador(str(reg.AmbassadorCodeUsed));
    logAction('RECEIPT_RESUBMITTED', id, 'Attempt ' + attempt, 'PaymentStatus', PAYMENT_STATUS.REJECTED, PAYMENT_STATUS.PENDING, user.email);
    return { reg: reg, id: id, url: file.url };
  });

  sendLiaisonAlert(result.id, str(result.reg.FullName), modulesListHtml(modulesForRegistration(result.id)),
    Number(result.reg.TotalPayable) || 0, result.url, true);

  Db.invalidate(SHEETS.REGISTRATIONS);
  return participantView(findRegistrationById(result.id));
}

// ======================================================================
// Verification.gs
// ======================================================================
/**
 * Payment verification from the Google Sheet.
 * Installed as an "On edit" trigger by installTriggers() (Setup.gs).
 * Liaison Heads change PaymentStatus; this function does the rest.
 */

function previousPaymentStatus(reg) {
  var s = str(reg.RegistrationStatus);
  if (s === REG_STATUS.CONFIRMED) return PAYMENT_STATUS.VERIFIED;
  if (s === REG_STATUS.REJECTED) return PAYMENT_STATUS.REJECTED;
  return PAYMENT_STATUS.PENDING;
}

function isAdmin(email) {
  if (!email) return false;
  var e = email.toLowerCase();
  var admins = settingList('ADMIN_EMAILS').map(function (a) { return a.toLowerCase(); });
  var owner = '';
  try { owner = Db.ss().getOwner().getEmail().toLowerCase(); } catch (err) { /* ignore */ }
  return admins.indexOf(e) !== -1 || e === owner;
}

function onRegistrationEdit(e) {
  if (!e || !e.range) return;
  var range = e.range;
  var sh = range.getSheet();
  if (sh.getName() !== SHEETS.REGISTRATIONS) return;

  var statusCol = Db.columnIndex(SHEETS.REGISTRATIONS, 'PaymentStatus');
  if (!statusCol || statusCol < range.getColumn() || statusCol > range.getLastColumn()) return;

  var actor = '';
  try { actor = (e.user && e.user.getEmail && e.user.getEmail()) || Session.getActiveUser().getEmail(); } catch (err) { /* ignore */ }
  actor = actor || 'unknown';

  var firstRow = Math.max(range.getRow(), 2);
  var lastRow = range.getLastRow();
  var outbox = [];

  withLock(function () {
    for (var row = firstRow; row <= lastRow; row++) {
      var reg = Db.find(SHEETS.REGISTRATIONS, function (r) { return r._row === row; });
      if (!reg) continue;
      var item = processStatusChange(reg, actor);
      if (item) outbox.push(item);
    }
  });

  // Send emails after releasing the lock.
  outbox.forEach(function (m) {
    sendTemplateEmail(m.key, m.to, m.data, m.id);
  });
}

/** Applies one row's status change. Returns an email to send, or null. */
function processStatusChange(reg, actor) {
  var id = str(reg.RegistrationID);
  var next = str(reg.PaymentStatus);
  var prev = previousPaymentStatus(reg);
  var row = reg._row;
  var ss = Db.ss();

  if (next === prev) return null;

  function revert(message) {
    Db.update(SHEETS.REGISTRATIONS, row, { PaymentStatus: prev });
    ss.toast(message, 'Change undone – ' + id, 10);
    logAction('EDIT_BLOCKED', id, message, 'PaymentStatus', next, prev, actor);
    return null;
  }

  if ([PAYMENT_STATUS.PENDING, PAYMENT_STATUS.VERIFIED, PAYMENT_STATUS.REJECTED].indexOf(next) === -1) {
    return revert('Payment Status must be Pending, Verified or Rejected.');
  }
  if (prev === PAYMENT_STATUS.VERIFIED && !isAdmin(actor)) {
    return revert('Only an Admin can change a payment that is already Verified.');
  }

  var modulesHtml = modulesListHtml(modulesForRegistration(id));
  var code = str(reg.AmbassadorCodeUsed);
  var email = null;

  if (next === PAYMENT_STATUS.VERIFIED) {
    Db.update(SHEETS.REGISTRATIONS, row, {
      RegistrationStatus: REG_STATUS.CONFIRMED,
      VerifiedBy: actor,
      VerifiedAt: new Date(),
      RejectionReason: ''
    });
    logAction('PAYMENT_VERIFIED', id, 'Total ' + formatRs(reg.TotalPayable), 'PaymentStatus', prev, next, actor);
    reg.RejectionReason = '';
    email = { key: 'PAYMENT_VERIFIED', to: str(reg.Email), data: registrationEmailData(reg, modulesHtml), id: id };
  } else if (next === PAYMENT_STATUS.REJECTED) {
    if (!str(reg.RejectionReason)) {
      return revert('Fill in Rejection Reason first, then set Payment Status to Rejected.');
    }
    Db.update(SHEETS.REGISTRATIONS, row, {
      RegistrationStatus: REG_STATUS.REJECTED,
      VerifiedBy: prev === PAYMENT_STATUS.VERIFIED ? '' : reg.VerifiedBy,
      VerifiedAt: prev === PAYMENT_STATUS.VERIFIED ? '' : reg.VerifiedAt
    });
    logAction(prev === PAYMENT_STATUS.VERIFIED ? 'STATUS_REVERSED' : 'PAYMENT_REJECTED', id,
      'Reason: ' + str(reg.RejectionReason), 'PaymentStatus', prev, next, actor);
    email = { key: 'PAYMENT_REJECTED', to: str(reg.Email), data: registrationEmailData(reg, modulesHtml), id: id };
  } else {
    Db.update(SHEETS.REGISTRATIONS, row, {
      RegistrationStatus: REG_STATUS.PENDING,
      VerifiedBy: '',
      VerifiedAt: ''
    });
    logAction(prev === PAYMENT_STATUS.VERIFIED ? 'STATUS_REVERSED' : 'STATUS_CHANGED', id, '', 'PaymentStatus', prev, next, actor);
  }

  if (code) {
    var counts = recalculateAmbassador(code);
    if (counts) logAction('REFERRALS_RECALCULATED', id, code + ': ' + counts.verified + ' verified, ' + counts.pending + ' pending', '', '', '', actor);
  }
  return email;
}

// ======================================================================
// Setup.gs
// ======================================================================
/**
 * One-time setup and the custom "IKHTIRAH" menu in the Sheet.
 * Run setupDatabase() once from the Apps Script editor, then installTriggers().
 * Both are safe to run again: existing data and settings are never overwritten.
 */

function onOpen() {
  SpreadsheetApp.getUi().createMenu('IKHTIRAH')
    .addItem('Resend failed emails', 'resendFailedEmails')
    .addItem('Recalculate ambassador referrals', 'recalculateAllAmbassadors')
    .addSeparator()
    .addItem('Set up / repair database', 'setupDatabase')
    .addItem('Install triggers', 'installTriggers')
    .addToUi();
}

function setupDatabase() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Karachi');

  Object.keys(HEADERS).forEach(function (name) { ensureSheet_(ss, name, HEADERS[name]); });
  Db.invalidate();

  seedIfEmpty_(SHEETS.MODULES, DEFAULT_MODULES);
  seedIfEmpty_(SHEETS.CATEGORIES, DEFAULT_CATEGORIES);
  seedIfEmpty_(SHEETS.TRANSPORT, DEFAULT_TRANSPORT);
  seedIfEmpty_(SHEETS.TIERS, DEFAULT_TIERS);
  seedMissingKeys_(SHEETS.SETTINGS, 'Key', DEFAULT_SETTINGS);
  seedMissingKeys_(SHEETS.TEMPLATES, 'TemplateKey', DEFAULT_TEMPLATES);

  // Receipts folder (private to the owner and people they share it with).
  if (!str(setting('RECEIPTS_FOLDER_ID', ''))) {
    var folder = DriveApp.createFolder('IKHTIRAH Payment Receipts');
    setSetting_('RECEIPTS_FOLDER_ID', folder.getId());
  }
  setSetting_('SHEET_URL', ss.getUrl());

  formatRegistrations_(ss);
  protectSheets_(ss);

  var order = [SHEETS.REGISTRATIONS, SHEETS.AMBASSADORS, SHEETS.REGISTRATION_MODULES, SHEETS.SETTINGS,
    SHEETS.MODULES, SHEETS.TRANSPORT, SHEETS.CATEGORIES, SHEETS.TIERS, SHEETS.TEMPLATES, SHEETS.LOG, SHEETS.EMAIL_LOG, SHEETS.SESSIONS];
  order.forEach(function (name, i) {
    ss.setActiveSheet(ss.getSheetByName(name));
    ss.moveActiveSheet(i + 1);
  });
  var blank = ss.getSheetByName('Sheet1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  ss.setActiveSheet(ss.getSheetByName(SHEETS.REGISTRATIONS));

  try { ss.toast('Database is ready. Next: fill in Settings, then run Install triggers.', 'IKHTIRAH', 10); } catch (e) { /* editor run */ }
}

function installTriggers() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'onRegistrationEdit') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('onRegistrationEdit').forSpreadsheet(ss).onEdit().create();
  try { ss.toast('Payment verification trigger installed.', 'IKHTIRAH', 8); } catch (e) { /* editor run */ }
}

function recalculateAllAmbassadors() {
  withLock(function () {
    Db.all(SHEETS.AMBASSADORS).forEach(function (a) { recalculateAmbassador(str(a.AmbassadorCode)); });
  });
  SpreadsheetApp.getActive().toast('Ambassador referral counts recalculated.', 'IKHTIRAH', 6);
}

// ---------------------------------------------------------------- helpers

function ensureSheet_(ss, name, headers) {
  var sh = ss.getSheetByName(name) || ss.insertSheet(name);
  var existing = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String) : [];
  var missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
  if (missing.length) {
    sh.getRange(1, existing.filter(String).length + 1, 1, missing.length).setValues([missing]);
  }
  var width = sh.getLastColumn();
  sh.getRange(1, 1, 1, width).setFontWeight('bold').setBackground('#6d1d52').setFontColor('#ffffff');
  sh.setFrozenRows(1);
  return sh;
}

function seedIfEmpty_(name, rows) {
  if (Db.all(name).length === 0) Db.appendMany(name, rows);
}

function seedMissingKeys_(name, keyField, rows) {
  var have = {};
  Db.all(name).forEach(function (r) { have[str(r[keyField])] = true; });
  Db.appendMany(name, rows.filter(function (r) { return !have[r[keyField]]; }));
}

function setSetting_(key, value) {
  var row = Db.find(SHEETS.SETTINGS, function (r) { return str(r.Key) === key; });
  if (row) Db.update(SHEETS.SETTINGS, row._row, { Value: value });
  else Db.append(SHEETS.SETTINGS, { Key: key, Value: value, Description: '' });
}

function formatRegistrations_(ss) {
  var sh = ss.getSheetByName(SHEETS.REGISTRATIONS);
  var maxRows = Math.max(sh.getMaxRows(), 500);
  if (sh.getMaxRows() < maxRows) sh.insertRowsAfter(sh.getMaxRows(), maxRows - sh.getMaxRows());
  var statusCol = Db.columnIndex(SHEETS.REGISTRATIONS, 'PaymentStatus');
  var statusRange = sh.getRange(2, statusCol, maxRows - 1, 1);
  statusRange.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList([PAYMENT_STATUS.PENDING, PAYMENT_STATUS.VERIFIED, PAYMENT_STATUS.REJECTED], true)
    .setAllowInvalid(false).build());

  var rules = [
    [PAYMENT_STATUS.VERIFIED, '#e5f4e4', '#1e6b2a'],
    [PAYMENT_STATUS.REJECTED, '#fbebeb', '#a12626'],
    [PAYMENT_STATUS.PENDING, '#f9eeda', '#8a5a00']
  ].map(function (r) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(r[0])
      .setBackground(r[1]).setFontColor(r[2]).setRanges([statusRange]).build();
  });
  sh.setConditionalFormatRules(rules);

  ['SubmittedAt', 'ReceiptUploadedAt', 'VerifiedAt'].forEach(function (h) {
    sh.getRange(2, Db.columnIndex(SHEETS.REGISTRATIONS, h), maxRows - 1, 1).setNumberFormat('dd-mmm-yyyy hh:mm');
  });
  ['ModuleFees', 'TransportCharge', 'AccommodationCharge', 'Subtotal', 'DiscountAmount', 'TotalPayable'].forEach(function (h) {
    sh.getRange(2, Db.columnIndex(SHEETS.REGISTRATIONS, h), maxRows - 1, 1).setNumberFormat('"Rs. "#,##0');
  });
  sh.getRange(1, Db.columnIndex(SHEETS.REGISTRATIONS, 'PaymentStatus'), 1, 2).setBackground('#a8326e');
}

/**
 * Admins (ADMIN_EMAILS + owner) can edit everything. Other editors (Liaison Heads)
 * can only edit PaymentStatus, RejectionReason and AdminNotes in Registrations.
 * All other tabs are locked to Admins.
 */
function protectSheets_(ss) {
  var admins = settingList('ADMIN_EMAILS');
  Object.keys(HEADERS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    sh.getProtections(SpreadsheetApp.ProtectionType.SHEET).forEach(function (p) { p.remove(); });
    var p = sh.protect().setDescription('IKHTIRAH – managed by script');
    if (name === SHEETS.REGISTRATIONS) {
      var maxRows = sh.getMaxRows();
      p.setUnprotectedRanges(['PaymentStatus', 'RejectionReason', 'AdminNotes'].map(function (h) {
        return sh.getRange(2, Db.columnIndex(name, h), maxRows - 1, 1);
      }));
    }
    var me = Session.getEffectiveUser();
    p.addEditor(me);
    p.removeEditors(p.getEditors().filter(function (u) { return u.getEmail() !== me.getEmail(); }));
    if (p.canDomainEdit()) p.setDomainEdit(false);
    if (admins.length) p.addEditors(admins);
  });
}

// ---------------------------------------------------------------- defaults

var DEFAULT_MODULES = [
  { ModuleID: 'STARTUP_CONCEPT', Name: 'Startup – Concept', Description: 'Present an innovative startup idea. No working prototype required.', Fee: 1500, RequiresCategory: 'Yes', Active: 'Yes', SortOrder: 1 },
  { ModuleID: 'STARTUP_PROTOTYPE', Name: 'Startup – Prototype', Description: 'Present a startup idea backed by a functional, working prototype.', Fee: 2000, RequiresCategory: 'Yes', Active: 'Yes', SortOrder: 2 },
  { ModuleID: 'IMPROMPTU_ENGLISH', Name: 'HerSpeaks – English', Description: 'HerSpeaks English category: speak on a given topic in English.', Fee: 800, RequiresCategory: 'No', Active: 'Yes', SortOrder: 3 },
  { ModuleID: 'IMPROMPTU_URDU', Name: 'HerSpeaks – Urdu', Description: 'HerSpeaks Urdu category: speak on a given topic in Urdu.', Fee: 800, RequiresCategory: 'No', Active: 'Yes', SortOrder: 4 },
  { ModuleID: 'FEMFEST_STALL', Name: 'FemFest Stall', Description: 'Set up and manage your own stall at FemFest.', Fee: 3000, RequiresCategory: 'No', Active: 'Yes', SortOrder: 5 }
];

var DEFAULT_CATEGORIES = ['Health', 'Women-Centric Issues', 'Education', 'Economy', 'Fashion']
  .map(function (c) { return { Category: c, Active: 'Yes' }; });

var DEFAULT_TRANSPORT = [
  { OptionID: 'NONE', Label: 'No transport required', Charge: 0, Active: 'Yes', SortOrder: 1 },
  { OptionID: 'ISLAMABAD', Label: 'Islamabad', Charge: 1200, Active: 'Yes', SortOrder: 2 },
  { OptionID: 'ABBOTTABAD', Label: 'Abbottabad', Charge: 1000, Active: 'Yes', SortOrder: 3 },
  { OptionID: 'PESHAWAR', Label: 'Peshawar', Charge: 1000, Active: 'Yes', SortOrder: 4 }
];

var DEFAULT_TIERS = [
  { MinVerifiedReferrals: 0, DiscountPercent: 0 },
  { MinVerifiedReferrals: 5, DiscountPercent: 50 },
  { MinVerifiedReferrals: 10, DiscountPercent: 75 },
  { MinVerifiedReferrals: 16, DiscountPercent: 100 }
];

var DEFAULT_SETTINGS = [
  { Key: 'EVENT_NAME', Value: 'IKHTIRAH', Description: 'Event name' },
  { Key: 'SESSION_DAYS', Value: 30, Description: 'How many days people stay signed in on the website (until they press Sign out)' },
  { Key: 'GOOGLE_CLIENT_ID', Value: '', Description: 'OAuth Web client ID for Sign in with Google (same value as in js/wes-reg/config.js)' },
  { Key: 'REGISTRATION_OPEN', Value: 'Yes', Description: 'Yes / No – master switch for all forms' },
  { Key: 'REGISTRATION_DEADLINE', Value: '2027-01-15 23:59', Description: 'YYYY-MM-DD HH:MM, Pakistan time. Leave blank for no deadline' },
  { Key: 'MIN_MODULES', Value: 1, Description: 'Minimum modules per registration' },
  { Key: 'MAX_MODULES', Value: 5, Description: 'Maximum modules per registration' },
  { Key: 'ACCOMMODATION_CHARGE', Value: 5000, Description: 'Extra fee for a separate room with private bathroom (Accommodation = Yes)' },
  { Key: 'ACCOMMODATION_NOTE', Value: 'The standard fee already includes a bed in a shared common room with communal bathrooms. Choose Yes only if you want a separate room with its own private bathroom, which costs extra.', Description: 'Shown under the accommodation question' },
  { Key: 'PAYMENT_INSTRUCTIONS', Value: 'Transfer the total amount to one of the accounts below, then upload a clear screenshot of the receipt showing the amount, date and transaction ID.', Description: 'Shown above the receipt upload' },
  { Key: 'PAYMENT_ACCOUNTS', Value: 'Meezan Bank | WES GIKI | PK00MEZN0000000000000000\nEasypaisa | WES GIKI | 0300 0000000', Description: 'One account per line: Bank | Account title | Account number' },
  { Key: 'MAX_RECEIPT_MB', Value: 5, Description: 'Maximum receipt file size in MB' },
  { Key: 'WHATSAPP_LINK', Value: 'https://chat.whatsapp.com/REPLACE_ME', Description: 'IKHTIRAH WhatsApp community – sent only after verification' },
  { Key: 'LIAISON_EMAILS', Value: '', Description: 'Comma-separated emails that receive new registration alerts' },
  { Key: 'ADMIN_EMAILS', Value: '', Description: 'Comma-separated emails allowed to change a Verified payment and edit settings' },
  { Key: 'SENDER_NAME', Value: 'Women Engineering Society (WES), GIKI', Description: 'Name shown as the email sender' },
  { Key: 'REPLY_TO', Value: '', Description: 'Reply-to address for automated emails' },
  { Key: 'ID_PREFIX', Value: 'IKH', Description: 'Registration ID prefix, e.g. IKH-0001' },
  { Key: 'STATUS_PAGE_URL', Value: 'https://example.com/my-status.html', Description: 'Public URL of the My status page (my-status.html)' },
  { Key: 'RECEIPTS_FOLDER_ID', Value: '', Description: 'Set automatically by setup' },
  { Key: 'SHEET_URL', Value: '', Description: 'Set automatically by setup' }
];

var DEFAULT_TEMPLATES = [
  {
    TemplateKey: 'REGISTRATION_RECEIVED',
    Subject: 'IKHTIRAH – Registration received ({{RegistrationID}})',
    Body: '<p>Dear {{FullName}},</p>' +
      '<p>Thank you for registering for <strong>IKHTIRAH</strong>!</p>' +
      '<p>We have successfully received your registration and payment receipt. Our team will verify your payment and get back to you within 3–4 working days.</p>' +
      '<p><strong>Registration ID:</strong> {{RegistrationID}}<br><strong>Amount paid:</strong> {{TotalPayable}}</p>' +
      '<p><strong>Modules:</strong></p>{{ModulesHtml}}' +
      '<p>Once your payment has been confirmed, you will receive another email containing your registration confirmation and access to the official IKHTIRAH WhatsApp community.</p>' +
      '<p>We look forward to having you at IKHTIRAH!</p>' +
      '<p>Regards,<br>Women Engineering Society (WES)<br>GIKI</p>'
  },
  {
    TemplateKey: 'LIAISON_ALERT',
    Subject: '[IKHTIRAH] Payment to verify – {{RegistrationID}} ({{FullName}})',
    Body: '<p>{{AlertType}} It needs payment verification.</p>' +
      '<p><strong>Participant:</strong> {{FullName}}<br><strong>Registration ID:</strong> {{RegistrationID}}<br><strong>Total amount:</strong> {{TotalPayable}}</p>' +
      '<p><strong>Modules:</strong></p>{{ModulesHtml}}' +
      '<p><a href="{{ReceiptURL}}">View payment receipt</a> · <a href="{{SheetURL}}">Open registration sheet</a></p>' +
      '<p>To verify, set <em>PaymentStatus</em> to <strong>Verified</strong>. To reject, write the <em>RejectionReason</em> first, then set <em>PaymentStatus</em> to <strong>Rejected</strong>.</p>'
  },
  {
    TemplateKey: 'PAYMENT_VERIFIED',
    Subject: 'IKHTIRAH – Registration confirmed ({{RegistrationID}})',
    Body: '<p>Dear {{FullName}},</p>' +
      '<p>Your payment has been verified and your registration for <strong>IKHTIRAH</strong> is confirmed.</p>' +
      '<p><strong>Registration ID:</strong> {{RegistrationID}}<br><strong>Payment received:</strong> {{TotalPayable}}</p>' +
      '<p><strong>Confirmed modules:</strong></p>{{ModulesHtml}}' +
      '<p>Join the official IKHTIRAH WhatsApp community for updates, schedules and team formation:<br><a href="{{WhatsAppLink}}">{{WhatsAppLink}}</a></p>' +
      '<p>We look forward to having you at IKHTIRAH!</p>' +
      '<p>Regards,<br>Women Engineering Society (WES)<br>GIKI</p>'
  },
  {
    TemplateKey: 'PAYMENT_REJECTED',
    Subject: 'IKHTIRAH – Action needed on your payment ({{RegistrationID}})',
    Body: '<p>Dear {{FullName}},</p>' +
      '<p>We could not verify the payment for your IKHTIRAH registration <strong>{{RegistrationID}}</strong>.</p>' +
      '<p><strong>Reason:</strong> {{RejectionReason}}</p>' +
      '<p>Please make sure you have paid <strong>{{TotalPayable}}</strong>, then upload a clear receipt on the status page. Sign in with the same Google account you registered with:<br><a href="{{StatusPageURL}}">{{StatusPageURL}}</a></p>' +
      '<p>If you think this is a mistake, simply reply to this email.</p>' +
      '<p>Regards,<br>Women Engineering Society (WES)<br>GIKI</p>'
  },
  {
    TemplateKey: 'AMBASSADOR_WELCOME',
    Subject: 'Welcome, IKHTIRAH Ambassador – your code {{AmbassadorCode}}',
    Body: '<p>Dear {{FullName}},</p>' +
      '<p>Thank you for registering as an <strong>IKHTIRAH Ambassador</strong>!</p>' +
      '<p>Your ambassador code is:</p>' +
      '<p style="font-size:24px;font-weight:700;letter-spacing:2px;color:#6d1d52">{{AmbassadorCode}}</p>' +
      '<p>Share this code with your friends, classmates and fellows and encourage them to register for IKHTIRAH. Codes are case-sensitive.</p>' +
      '<p>Your ambassador rewards increase as more participants successfully register with your code (counted once their payment is verified):</p>{{TiersHtml}}' +
      '<p>Your referrals are tracked automatically. You can check them anytime on the status page by signing in with this Google account.</p>' +
      '<p>We look forward to having you as part of IKHTIRAH!</p>' +
      '<p>Regards,<br>Women Engineering Society (WES)<br>GIKI</p>'
  }
];

// ======================================================================
// Api.gs
// ======================================================================
/**
 * Web app entry points.
 *
 * GET  ?action=config                              → public event configuration
 * GET  ?action=checkCode&code=GIKI2026             → { valid }
 * GET  ?action=checkCodeAvailability&code=GIKI2026 → { available }
 * POST body (text/plain JSON): { action, data }
 *   login (data.idToken = Google ID token → returns a 30-day session key) | logout
 *   submitParticipant | submitAmbassador | lookupCnic | myStatus | resubmitReceipt
 *   Every other POST must include data.sessionToken (from login).
 *
 * Every response is { ok: true, data } or { ok: false, error: { code, message, field } }.
 * The website sends POSTs as text/plain so the browser does not need a CORS preflight.
 */

var GET_ROUTES = {
  config: function () { return getPublicConfig(); },
  checkCode: function (p) { return checkAmbassadorCode({ code: p.code }); },
  checkCodeAvailability: function (p) { return checkCodeAvailability({ code: p.code }); }
};

// Wrapped in functions so the order Apps Script loads files in doesn't matter.
var POST_ROUTES = {
  submitParticipant: function (d) { return submitParticipant(d); },
  submitAmbassador: function (d) { return submitAmbassador(d); },
  lookupCnic: function (d) { return lookupCnic(d); },
  myStatus: function (d) { return getMyStatus(d); },
  login: function (d) { return login(d); },
  logout: function (d) { return logout(d); },
  resubmitReceipt: function (d) { return resubmitReceipt(d); }
};

function doGet(e) {
  var params = (e && e.parameter) || {};
  return handle_(function () {
    var route = GET_ROUTES[str(params.action)];
    if (!route) throw new AppError('NOT_FOUND', 'Unknown action.');
    return route(params);
  });
}

function doPost(e) {
  return handle_(function () {
    var body;
    try {
      body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    } catch (err) {
      throw new AppError('VALIDATION', 'Invalid request.');
    }
    var route = POST_ROUTES[str(body.action)];
    if (!route) throw new AppError('NOT_FOUND', 'Unknown action.');
    return route(body.data || {});
  });
}

function handle_(fn) {
  var payload;
  try {
    Db.invalidate();
    payload = { ok: true, data: fn() };
  } catch (err) {
    if (err instanceof AppError) {
      payload = { ok: false, error: { code: err.code, message: err.message, field: err.field } };
    } else {
      console.error(err && err.stack || err);
      logAction('ERROR', '', String(err && err.message || err));
      payload = { ok: false, error: { code: 'SERVER', message: 'Something went wrong on our side. Please try again, or contact the WES team if it keeps happening.' } };
    }
  }
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}
