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
