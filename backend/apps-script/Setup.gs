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
