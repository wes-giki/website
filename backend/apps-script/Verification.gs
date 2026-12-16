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
