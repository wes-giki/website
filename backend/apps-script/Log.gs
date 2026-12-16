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
