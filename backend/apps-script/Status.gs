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
