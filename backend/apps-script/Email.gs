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
