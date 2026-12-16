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
