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
