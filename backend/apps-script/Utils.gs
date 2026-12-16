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
