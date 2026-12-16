/* Runs the Apps Script backend against in-memory Google mocks.  Usage: node tests/backend/run-tests.cjs */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { createGoogleMocks } = require('./mock-google.cjs');

const SRC = path.join(__dirname, '../../backend/apps-script');
const mocks = createGoogleMocks();
const ctx = vm.createContext({ ...mocks.globals, Buffer });
fs.readdirSync(SRC).filter(f => f.endsWith('.gs')).sort().forEach(f => {
  vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
});
const run = (code) => vm.runInContext(code, ctx);

let passed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ✓ ' + name); }
  catch (e) { console.error('  ✗ ' + name + '\n    ' + (e.stack || e)); process.exitCode = 1; }
}

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8]).toString('base64');
const receipt = { name: 'r.jpg', mimeType: 'image/jpeg', base64: JPEG };

function post(action, data) {
  if (data && !('idToken' in data) && !('sessionToken' in data) && data.email) data = { ...data, idToken: 'tok:' + String(data.email).toLowerCase() };
  ctx.__body = JSON.stringify({ action, data });
  const out = run('doPost({ postData: { contents: __body } })');
  return JSON.parse(out.text);
}
function get(params) {
  ctx.__params = params;
  return JSON.parse(run('doGet({ parameter: __params })').text);
}

let cnicSeq = 1000;
function person(over = {}) {
  cnicSeq++;
  return {
    fullName: 'Ayesha Khan', email: `p${cnicSeq}@test.pk`, whatsapp: '0300 1234567',
    cnic: `35202-123${cnicSeq}-2`, city: 'Lahore', institute: 'UET Lahore', ...over
  };
}
function participant(over = {}) {
  return {
    ...person(), modules: [{ id: 'IMPROMPTU_ENGLISH' }, { id: 'STARTUP_CONCEPT', category: 'Health' }],
    accommodation: 'No', transport: 'ISLAMABAD', ambassadorCode: '', receipt, confirm: true, ...over
  };
}

const sheet = (n) => mocks.spreadsheet.getSheetByName(n);
const rows = (n) => run(`Db.invalidate(); Db.all(${JSON.stringify(n)})`);
const regRow = (id) => rows('Registrations').find(r => r.RegistrationID === id);

function editStatus(id, status, user = 'liaison@wes.test', reason) {
  const r = regRow(id);
  const sh = sheet('Registrations');
  const hdr = sh.data[0];
  if (reason !== undefined) sh.set(r._row, hdr.indexOf('RejectionReason') + 1, reason);
  const col = hdr.indexOf('PaymentStatus') + 1;
  sh.set(r._row, col, status);
  ctx.__e = { range: sh.getRange(r._row, col), user: { getEmail: () => user } };
  run('onRegistrationEdit(__e)');
}

console.log('Setup');
test('setupDatabase creates all tabs and seeds config', () => {
  run('setupDatabase()');
  for (const n of ['Registrations', 'RegistrationModules', 'Ambassadors', 'Modules', 'Categories', 'Transport', 'AmbassadorTiers', 'Settings', 'EmailTemplates', 'Log', 'EmailLog']) {
    assert(sheet(n), 'missing ' + n);
  }
  assert.strictEqual(rows('Modules').length, 5);
  run('setupDatabase()'); // idempotent
  assert.strictEqual(rows('Modules').length, 5);
  assert.strictEqual(rows('Settings').filter(s => s.Key === 'EVENT_NAME').length, 1);
  const s = sheet('Settings');
  const li = rows('Settings').find(r => r.Key === 'LIAISON_EMAILS');
  s.set(li._row, 2, 'liaison@wes.test, head2@wes.test');
  const ad = rows('Settings').find(r => r.Key === 'ADMIN_EMAILS');
  s.set(ad._row, 2, 'admin@wes.test');
  const cid = rows('Settings').find(r => r.Key === 'GOOGLE_CLIENT_ID');
  s.set(cid._row, 2, 'CLIENT.apps.googleusercontent.com');
});

test('GET config returns modules, transport and tiers', () => {
  const r = get({ action: 'config' });
  assert(r.ok);
  assert.strictEqual(r.data.modules.length, 5);
  assert.strictEqual(r.data.maxModules, 5);
  assert.strictEqual(r.data.transport[0].id, 'NONE');
  assert(r.data.registrationOpen);
  assert.strictEqual(r.data.paymentAccounts.length, 2);
});

console.log('Google sign-in');
test('requests without a valid Google token are refused', () => {
  assert.strictEqual(post('submitParticipant', participant({ idToken: '' })).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('submitParticipant', participant({ idToken: 'garbage' })).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('submitParticipant', participant({ idToken: 'expired:x@y.pk' })).error.code, 'AUTH_EXPIRED');
  assert.strictEqual(post('submitParticipant', participant({ idToken: 'other-aud:x@y.pk' })).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('submitParticipant', participant({ idToken: 'unverified:x@y.pk' })).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('myStatus', {}).error.code, 'AUTH_REQUIRED');
});
test('the saved email is the Google account email, not the typed one', () => {
  const p = participant();
  const r = post('submitParticipant', { ...p, email: 'typed@fake.pk', idToken: 'tok:Real.Owner@Gmail.com' });
  assert(r.ok, JSON.stringify(r));
  assert.strictEqual(regRow(r.data.registrationId).Email, 'real.owner@gmail.com');
  assert.strictEqual(post('submitParticipant', { ...participant(), idToken: 'tok:real.owner@gmail.com' }).error.code, 'DUPLICATE');
});

test('login gives a session key that works until logout', () => {
  const r = post('login', { idToken: 'tok:Stay.Signed@Gmail.com' });
  assert(r.ok, JSON.stringify(r));
  const key = r.data.sessionToken;
  assert(key && key.length >= 40);
  assert.strictEqual(r.data.email, 'stay.signed@gmail.com');
  const days = (new Date(r.data.expiresAt) - Date.now()) / 86400000;
  assert(days > 29 && days <= 30);
  const sess = rows('Sessions').find(x => x.Email === 'stay.signed@gmail.com');
  assert(sess && sess.SessionHash !== key, 'only a hash is stored');
  const st = post('myStatus', { sessionToken: key });
  assert(st.ok && st.data.email === 'stay.signed@gmail.com');
  // a form submission with the session key saves the session's email
  const reg = post('submitParticipant', { ...participant(), email: 'typed@x.pk', sessionToken: key, idToken: undefined });
  assert(reg.ok, JSON.stringify(reg));
  assert.strictEqual(regRow(reg.data.registrationId).Email, 'stay.signed@gmail.com');
  assert(post('logout', { sessionToken: key }).ok);
  assert.strictEqual(post('myStatus', { sessionToken: key }).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('myStatus', { sessionToken: 'made-up-key' }).error.code, 'AUTH_REQUIRED');
  assert.strictEqual(post('login', { idToken: 'garbage' }).error.code, 'AUTH_REQUIRED');
});
test('expired sessions are refused', () => {
  const key = post('login', { idToken: 'tok:old@gmail.com' }).data.sessionToken;
  const row = rows('Sessions').find(x => x.Email === 'old@gmail.com');
  const sh = sheet('Sessions');
  sh.set(row._row, sh.data[0].indexOf('ExpiresAt') + 1, new Date(Date.now() - 1000));
  mocks.globals.CacheService.getScriptCache().store = {};
  assert.strictEqual(post('myStatus', { sessionToken: key }).error.code, 'AUTH_EXPIRED');
});

console.log('Participant registration');
let firstId;
test('valid registration is saved with fee breakdown and two emails', () => {
  const before = mocks.sent.length;
  const r = post('submitParticipant', participant());
  assert(r.ok, JSON.stringify(r));
  firstId = r.data.registrationId;
  assert(/^IKH-\d{4}$/.test(firstId));
  // 800 + 1500 + 1200 transport
  assert.strictEqual(r.data.total, 3500);
  const row = regRow(firstId);
  assert.strictEqual(row.PaymentStatus, 'Pending');
  assert.strictEqual(row.RegistrationStatus, 'Pending Payment Verification');
  assert.strictEqual(row.WhatsApp, '+923001234567');
  assert.strictEqual(row.StartupConceptCategory, 'Health');
  assert.strictEqual(rows('RegistrationModules').filter(m => m.RegistrationID === firstId).length, 2);
  assert.strictEqual(mocks.sent.length - before, 2);
  assert(mocks.sent[before].subject.includes(firstId));
  assert.strictEqual(mocks.sent[before + 1].to, 'liaison@wes.test,head2@wes.test');
});

test('separate room adds Rs. 5,000 and is labelled clearly', () => {
  const r = post('submitParticipant', participant({ accommodation: 'Yes' }));
  assert(r.ok, JSON.stringify(r));
  assert.strictEqual(r.data.total, 3500 + 5000);
  assert(r.data.breakdown.some(l => l.label === 'Accommodation – Separate room with private bathroom' && l.amount === 5000));
  assert.strictEqual(regRow(r.data.registrationId).AccommodationCharge, 5000);
  assert.strictEqual(post('submitParticipant', participant({ accommodation: 'Maybe' })).error.field, 'accommodation');
});
test('odd last CNIC digit is rejected as ineligible', () => {
  const r = post('submitParticipant', participant({ cnic: '35202-1234567-3' }));
  assert.strictEqual(r.error.code, 'INELIGIBLE');
});
test('duplicate CNIC and duplicate email are rejected', () => {
  const first = regRow(firstId);
  assert.strictEqual(post('submitParticipant', participant({ cnic: first.CNIC })).error.code, 'DUPLICATE');
  assert.strictEqual(post('submitParticipant', participant({ email: first.Email.toUpperCase() })).error.code, 'DUPLICATE');
});
test('module rules: 0 modules, missing category, unknown module', () => {
  assert.strictEqual(post('submitParticipant', participant({ modules: [] })).error.field, 'modules');
  assert.strictEqual(post('submitParticipant', participant({ modules: [{ id: 'STARTUP_PROTOTYPE' }] })).error.field, 'category_STARTUP_PROTOTYPE');
  assert.strictEqual(post('submitParticipant', participant({ modules: [{ id: 'NOPE' }] })).error.field, 'modules');
});
test('all 5 modules allowed; duplicates ignored', () => {
  const all = ['STARTUP_CONCEPT', 'STARTUP_PROTOTYPE', 'IMPROMPTU_ENGLISH', 'IMPROMPTU_URDU', 'FEMFEST_STALL']
    .map(id => ({ id, category: 'Fashion' }));
  const r = post('submitParticipant', participant({ modules: all.concat(all), transport: 'NONE', accommodation: 'No' }));
  assert(r.ok, JSON.stringify(r));
  assert.strictEqual(r.data.total, 1500 + 2000 + 800 + 800 + 3000);
});
test('invalid receipt type, fake JPEG and missing confirm are rejected', () => {
  assert.strictEqual(post('submitParticipant', participant({ receipt: { ...receipt, mimeType: 'text/html' } })).error.field, 'receipt');
  const fake = Buffer.from('<html>hi</html>').toString('base64');
  assert.strictEqual(post('submitParticipant', participant({ receipt: { ...receipt, base64: fake } })).error.field, 'receipt');
  assert.strictEqual(post('submitParticipant', participant({ confirm: false })).error.field, 'confirm');
});
test('honeypot field blocks bots', () => {
  assert(!post('submitParticipant', participant({ website: 'spam' })).ok);
});
test('formula-like text is stored as plain text', () => {
  const r = post('submitParticipant', participant({ institute: '=HYPERLINK("x")' }));
  assert(r.ok);
  const raw = sheet('Registrations').data.find(line => line[0] === r.data.registrationId);
  assert.strictEqual(raw[7], '=HYPERLINK("x")'); // mock strips the protective apostrophe like Sheets does
});
test('invalid ambassador code is rejected', () => {
  assert.strictEqual(post('submitParticipant', participant({ ambassadorCode: 'NOPE123' })).error.field, 'ambassadorCode');
});

console.log('Ambassadors');
let amb;
test('ambassador registers with a unique case-sensitive code', () => {
  amb = person({ fullName: 'Sana Ali' });
  const r = post('submitAmbassador', { ...amb, ambassadorCode: 'GIKI2026' });
  assert(r.ok, JSON.stringify(r));
  assert.strictEqual(r.data.ambassadorId, 'AMB-001');
  assert(mocks.sent[mocks.sent.length - 1].htmlBody.includes('GIKI2026'));
  assert.strictEqual(post('submitAmbassador', { ...person(), ambassadorCode: 'GIKI2026' }).error.code, 'DUPLICATE');
  assert.strictEqual(post('submitAmbassador', { ...amb, email: 'x@y.pk', ambassadorCode: 'OTHER1' }).error.code, 'DUPLICATE');
  assert.strictEqual(post('submitAmbassador', { ...person(), ambassadorCode: 'ab' }).error.field, 'ambassadorCode');
  assert.strictEqual(get({ action: 'checkCode', code: 'GIKI2026' }).data.valid, true);
  assert.strictEqual(get({ action: 'checkCode', code: 'giki2026' }).data.valid, false);
  assert.strictEqual(get({ action: 'checkCodeAvailability', code: 'GIKI2026' }).data.available, false);
});

const referred = [];
test('code users get no discount; referrals count only after verification', () => {
  for (let i = 0; i < 6; i++) {
    const r = post('submitParticipant', participant({ ambassadorCode: 'GIKI2026' }));
    assert(r.ok, JSON.stringify(r));
    assert.strictEqual(r.data.total, 3500);
    referred.push(r.data.registrationId);
  }
  let a = rows('Ambassadors')[0];
  assert.strictEqual(a.TotalReferrals, 6);
  assert.strictEqual(a.PendingReferrals, 6);
  assert.strictEqual(a.VerifiedReferrals, 0);
  referred.slice(0, 5).forEach(id => editStatus(id, 'Verified'));
  a = rows('Ambassadors')[0];
  assert.strictEqual(a.VerifiedReferrals, 5);
  assert.strictEqual(a.PendingReferrals, 1);
  assert.strictEqual(a.CurrentDiscountPercent, 50);
});

test('verification sets Confirmed and sends WhatsApp link once', () => {
  const id = referred[0];
  const row = regRow(id);
  assert.strictEqual(row.RegistrationStatus, 'Confirmed');
  assert.strictEqual(row.VerifiedBy, 'liaison@wes.test');
  const count = () => mocks.sent.filter(m => m.subject.includes('confirmed (' + id)).length;
  assert.strictEqual(count(), 1);
  assert(mocks.sent.find(m => m.subject.includes('confirmed (' + id)).htmlBody.includes('chat.whatsapp.com'));
  editStatus(id, 'Verified'); // re-entering same value
  assert.strictEqual(count(), 1);
});

test('non-admin cannot reverse a Verified payment; admin can', () => {
  const id = referred[0];
  editStatus(id, 'Pending', 'liaison@wes.test');
  assert.strictEqual(regRow(id).PaymentStatus, 'Verified');
  assert(mocks.toasts.some(t => t.msg.includes('Only an Admin')));
  editStatus(id, 'Pending', 'admin@wes.test');
  assert.strictEqual(regRow(id).PaymentStatus, 'Pending');
  assert.strictEqual(rows('Ambassadors')[0].VerifiedReferrals, 4);
  editStatus(id, 'Verified', 'liaison@wes.test');
  assert.strictEqual(rows('Ambassadors')[0].VerifiedReferrals, 5);
});

test('ambassador registering as participant gets tier discount on total; cannot use a code', () => {
  assert.strictEqual(post('lookupCnic', { cnic: amb.cnic, idToken: 'tok:' + amb.email }).data.discountPercent, 50);
  const other = post('lookupCnic', { cnic: amb.cnic, idToken: 'tok:intruder@x.pk' }).data;
  assert.strictEqual(other.isAmbassador, false);
  assert.strictEqual(other.ambassadorOtherAccount, true);
  assert.strictEqual(post('submitParticipant', { ...participant(), cnic: amb.cnic, email: 'intruder@x.pk' }).error.field, 'cnic');
  const withCode = post('submitParticipant', { ...participant(), ...amb, ambassadorCode: 'GIKI2026' });
  assert.strictEqual(withCode.error.field, 'ambassadorCode');
  const r = post('submitParticipant', { ...participant(), ...amb });
  assert(r.ok, JSON.stringify(r));
  assert.strictEqual(r.data.total, 1750); // 50% of 3500 incl. transport
  const row = regRow(r.data.registrationId);
  assert.strictEqual(row.IsAmbassador, 'Yes');
  assert.strictEqual(row.DiscountAmount, 1750);
  assert.strictEqual(rows('Ambassadors')[0].ParticipantRegistrationID, r.data.registrationId);
});

console.log('Rejection and status page');
test('rejecting without a reason is undone; with a reason sends email', () => {
  const id = referred[5];
  editStatus(id, 'Rejected');
  assert.strictEqual(regRow(id).PaymentStatus, 'Pending');
  editStatus(id, 'Rejected', 'liaison@wes.test', 'Amount does not match');
  assert.strictEqual(regRow(id).RegistrationStatus, 'Payment Rejected');
  const mail = mocks.sent[mocks.sent.length - 1];
  assert(mail.subject.includes('Action needed') && mail.htmlBody.includes('Amount does not match'));
  assert.strictEqual(rows('Ambassadors')[0].PendingReferrals, 0);
});

test('my status: own registration only, resubmission', () => {
  const id = referred[5];
  const row = regRow(id);
  const none = post('myStatus', { email: 'nobody@x.pk' });
  assert(none.ok && none.data.participant === null && none.data.ambassador === null);
  const s = post('myStatus', { email: row.Email });
  assert(s.ok && s.data.participant.canResubmit && s.data.participant.rejectionReason === 'Amount does not match');
  assert.strictEqual(s.data.participant.registrationId, id);
  assert.strictEqual(s.data.participant.whatsappLink, '');
  assert.strictEqual(post('resubmitReceipt', { email: 'nobody@x.pk', receipt }).error.code, 'NOT_FOUND');
  const before = mocks.sent.length;
  const re = post('resubmitReceipt', { email: row.Email, receipt });
  assert(re.ok, JSON.stringify(re));
  assert.strictEqual(re.data.paymentStatus, 'Pending');
  assert.strictEqual(regRow(id).ResubmissionCount, 1);
  assert(mocks.sent[before].subject.includes(id));
  assert.strictEqual(post('resubmitReceipt', { email: row.Email, receipt }).error.code, 'FORBIDDEN');
  const v = post('myStatus', { email: regRow(referred[1]).Email });
  assert(v.data.participant.whatsappLink.includes('whatsapp'));
});

test('ambassador status shows counts and next tier', () => {
  const r = post('myStatus', { email: amb.email });
  assert(r.ok);
  const a = r.data.ambassador;
  assert.strictEqual(a.ambassadorCode, 'GIKI2026');
  assert.strictEqual(a.verifiedReferrals, 5);
  assert.strictEqual(a.pendingReferrals, 1);
  assert.strictEqual(a.currentDiscountPercent, 50);
  assert.strictEqual(JSON.stringify(a.nextTier), JSON.stringify({ min: 10, percent: 75, remaining: 5 }));
  assert(r.data.participant && r.data.participant.discountPercent === 50);
});

console.log('Settings, quota and errors');
test('closed registration and deadline are enforced', () => {
  const s = sheet('Settings');
  const open = rows('Settings').find(r => r.Key === 'REGISTRATION_OPEN');
  s.set(open._row, 2, 'No');
  assert.strictEqual(post('submitParticipant', participant()).error.code, 'CLOSED');
  s.set(open._row, 2, 'Yes');
  const dl = rows('Settings').find(r => r.Key === 'REGISTRATION_DEADLINE');
  s.set(dl._row, 2, '2020-01-01 10:00');
  assert.strictEqual(get({ action: 'config' }).data.registrationOpen, false);
  s.set(dl._row, 2, '');
  assert.strictEqual(get({ action: 'config' }).data.registrationOpen, true);
});
test('email quota exhaustion does not fail the registration and is logged', () => {
  mocks.globals.MailApp.quota = 0;
  const r = post('submitParticipant', participant());
  assert(r.ok);
  const failed = rows('EmailLog').filter(e => e.Status === 'Failed');
  assert(failed.length >= 2);
  mocks.globals.MailApp.quota = 100;
  run('resendFailedEmails()');
  assert.strictEqual(rows('EmailLog').filter(e => e.Status === 'Failed').length, 0);
});
test('unknown action and malformed JSON return clean errors', () => {
  assert.strictEqual(get({ action: 'nope' }).error.code, 'NOT_FOUND');
  ctx.__body = '{bad';
  assert.strictEqual(JSON.parse(run('doPost({ postData: { contents: __body } })').text).error.code, 'VALIDATION');
});
test('audit log has entries for every verification', () => {
  const log = rows('Log');
  assert(log.filter(l => l.Action === 'PAYMENT_VERIFIED').length >= 6);
  assert(log.some(l => l.Action === 'EDIT_BLOCKED'));
  assert(log.some(l => l.Action === 'STATUS_REVERSED'));
});

console.log(`\n${passed} passed${process.exitCode ? ', some FAILED' : ''}`);
