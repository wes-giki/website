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
