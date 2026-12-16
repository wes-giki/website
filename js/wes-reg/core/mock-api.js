/**
 * DEMO MODE backend – used only while CONFIG.API_URL is empty.
 * Behaves like the Apps Script API (same responses and main rules) and stores
 * data in this browser's localStorage, so the full flow can be tried offline.
 *
 * Demo sign-in emails with existing data (My status page):
 *   demo@wes.pk       participant whose payment was rejected (can re-upload)
 *   confirmed@wes.pk  confirmed participant
 *   amb@wes.pk        ambassador DEMO2026 (CNIC 17301-1234567-4)
 */
import { calculateFee } from '../modules/fee-calculator.js';
import { cnicDigits, isEligibleCnic, AMBASSADOR_CODE } from './validators.js';

const KEY = 'ikhtirah-demo-db-v2';
const delay = (ms = 450) => new Promise((r) => setTimeout(r, ms));

const CONFIG = {
  eventName: 'IKHTIRAH’27',
  registrationOpen: true,
  deadline: '2027-01-15T18:59:00.000Z',
  minModules: 1,
  maxModules: 5,
  modules: [
    { id: 'STARTUP_CONCEPT', name: 'Startup – Concept', description: 'Present an innovative startup idea. No working prototype required.', fee: 1500, requiresCategory: true },
    { id: 'STARTUP_PROTOTYPE', name: 'Startup – Prototype', description: 'Present a startup idea backed by a functional, working prototype.', fee: 2000, requiresCategory: true },
    { id: 'IMPROMPTU_ENGLISH', name: 'HerSpeaks – English', description: 'HerSpeaks English category: speak on a given topic in English.', fee: 800, requiresCategory: false },
    { id: 'IMPROMPTU_URDU', name: 'HerSpeaks – Urdu', description: 'HerSpeaks Urdu category: speak on a given topic in Urdu.', fee: 800, requiresCategory: false },
    { id: 'FEMFEST_STALL', name: 'FemFest Stall', description: 'Set up and manage your own stall at FemFest.', fee: 3000, requiresCategory: false }
  ],
  categories: ['Health', 'Women-Centric Issues', 'Education', 'Economy', 'Fashion'],
  transport: [
    { id: 'NONE', label: 'No transport required', charge: 0 },
    { id: 'ISLAMABAD', label: 'Islamabad', charge: 1200 },
    { id: 'ABBOTTABAD', label: 'Abbottabad', charge: 1000 },
    { id: 'PESHAWAR', label: 'Peshawar', charge: 1000 }
  ],
  accommodationCharge: 5000,
  accommodationNote: 'The standard fee already includes a bed in a shared common room with communal bathrooms. Choose Yes only if you want a separate room with its own private bathroom, which costs extra.',
  paymentInstructions: 'Transfer the total amount to one of the accounts below, then upload a clear screenshot of the receipt showing the amount, date and transaction ID.',
  paymentAccounts: [
    { bank: 'Meezan Bank', title: 'WES GIKI', number: 'PK00MEZN0000000000000000' },
    { bank: 'Easypaisa', title: 'WES GIKI', number: '0300 0000000' }
  ],
  maxReceiptMb: 5,
  tiers: [{ min: 0, percent: 0 }, { min: 5, percent: 50 }, { min: 10, percent: 75 }, { min: 16, percent: 100 }]
};

function seed() {
  const reg = (id, email, status, extra = {}) => ({
    id, email, fullName: 'Demo Participant', cnic: `35202-000000${id.slice(-1)}-2`, status,
    modules: [{ id: 'IMPROMPTU_ENGLISH', name: 'HerSpeaks – English', category: '', fee: 800 }],
    accommodation: 'No', transport: 'Islamabad', total: 2000, discountPercent: 0, code: 'DEMO2026', reason: '', ...extra
  });
  const regs = [reg('IKH-0003', 'confirmed@wes.pk', 'Verified'), reg('IKH-0007', 'demo@wes.pk', 'Rejected', { reason: 'Amount on the receipt does not match the total.' })];
  for (let i = 0; i < 7; i++) regs.push(reg(`IKH-01${i}0`, `ref${i}@wes.pk`, i < 6 ? 'Verified' : 'Pending'));
  return { registrations: regs, ambassadors: [{ id: 'AMB-001', code: 'DEMO2026', email: 'amb@wes.pk', fullName: 'Demo Ambassador', institute: 'GIKI', cnic: '17301-1234567-4' }] };
}

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || seed(); } catch { return seed(); }
}
function save(db) {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch { /* storage unavailable */ }
}

class MockError extends Error {
  constructor(code, message, field = null) { super(message); this.code = code; this.field = field; this.name = 'ApiError'; }
}

function requireUser(data) {
  const token = String(data.sessionToken || data.idToken || '');
  if (!token.startsWith('demo.')) throw new MockError('AUTH_REQUIRED', 'Please sign in to continue.');
  const claims = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
  if (claims.exp * 1000 < Date.now()) throw new MockError('AUTH_EXPIRED', 'Your sign-in has expired. Please sign in again.');
  return { email: String(claims.email).toLowerCase(), name: claims.name };
}

const counts = (db, code) => {
  const c = { total: 0, verified: 0, pending: 0, rejected: 0 };
  db.registrations.filter((r) => r.code === code).forEach((r) => {
    c.total++;
    if (r.status === 'Verified') c.verified++; else if (r.status === 'Rejected') c.rejected++; else c.pending++;
  });
  return c;
};
const tierFor = (n) => CONFIG.tiers.reduce((p, t) => (n >= t.min ? t.percent : p), 0);
const fmtCnic = (d) => `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;

function view(r) {
  return {
    registrationId: r.id, fullName: r.fullName, modules: r.modules, accommodation: r.accommodation, transport: r.transport,
    totalPayable: r.total, discountPercent: r.discountPercent, paymentStatus: r.status,
    registrationStatus: { Verified: 'Confirmed', Rejected: 'Payment Rejected' }[r.status] || 'Pending Payment Verification',
    rejectionReason: r.status === 'Rejected' ? r.reason : '', canResubmit: r.status === 'Rejected',
    whatsappLink: r.status === 'Verified' ? 'https://chat.whatsapp.com/DEMO' : '',
    paymentAccounts: r.status === 'Rejected' ? CONFIG.paymentAccounts : [], maxReceiptMb: CONFIG.maxReceiptMb
  };
}

const handlers = {
  config: () => CONFIG,
  // Demo sessions: the demo token itself is the session key; it lasts 30 days here.
  login: (data) => {
    // Test switch: localStorage 'wes-reg-mock-old-backend' = '1' behaves like a backend without sessions.
    try { if (localStorage.getItem('wes-reg-mock-old-backend') === '1') throw new MockError('NOT_FOUND', 'Unknown action.'); } catch (e) { if (e instanceof MockError) throw e; }
    const u = requireUser({ idToken: data.idToken });
    const payload = btoa(JSON.stringify({ email: u.email, name: u.name, exp: Math.floor(Date.now() / 1000) + 30 * 86400 })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return { sessionToken: `demo.${payload}.sig`, email: u.email, name: u.name, picture: '', expiresAt: new Date(Date.now() + 30 * 86400000).toISOString() };
  },
  logout: () => ({ ok: true }),
  checkCode: ({ code }) => ({ valid: load().ambassadors.some((a) => a.code === code) }),
  checkCodeAvailability: ({ code }) => (AMBASSADOR_CODE.test(code) ? { available: !load().ambassadors.some((a) => a.code === code) } : { available: false, reason: 'format' }),
  lookupCnic: (data) => {
    const user = requireUser(data);
    const d = cnicDigits(data.cnic);
    if (d.length !== 13) throw new MockError('VALIDATION', 'CNIC must have 13 digits.', 'cnic');
    if (!isEligibleCnic(d)) return { eligible: false };
    const db = load();
    const found = db.ambassadors.find((a) => cnicDigits(a.cnic) === d);
    const amb = found && found.email === user.email ? found : null;
    const v = amb ? counts(db, amb.code).verified : 0;
    return { eligible: true, alreadyRegistered: db.registrations.some((r) => cnicDigits(r.cnic) === d), isAmbassador: !!amb, ambassadorOtherAccount: !!found && !amb, verifiedReferrals: v, discountPercent: amb ? tierFor(v) : 0 };
  },
  submitParticipant: (input) => {
    const user = requireUser(input);
    const data = { ...input, email: user.email };
    const db = load();
    const d = cnicDigits(data.cnic);
    if (!isEligibleCnic(d)) throw new MockError('INELIGIBLE', 'IKHTIRAH’27 is open to female participants only. Male participants are not eligible.', 'cnic');
    if (db.registrations.some((r) => cnicDigits(r.cnic) === d)) throw new MockError('DUPLICATE', 'A registration with this CNIC already exists.', 'cnic');
    if (db.registrations.some((r) => r.email === data.email.toLowerCase())) throw new MockError('DUPLICATE', 'You have already registered with this Google account. Open "My status" to view it.', 'email');
    const amb = db.ambassadors.find((a) => cnicDigits(a.cnic) === d);
    if (amb && amb.email !== user.email) throw new MockError('VALIDATION', 'This CNIC belongs to an ambassador who signed up with a different Google account. Please sign in with that account.', 'cnic');
    if (amb && data.ambassadorCode) throw new MockError('VALIDATION', 'Ambassadors cannot use a referral code on their own registration.', 'ambassadorCode');
    if (data.ambassadorCode && !db.ambassadors.some((a) => a.code === data.ambassadorCode)) throw new MockError('VALIDATION', 'This ambassador code is not valid. Codes are case-sensitive.', 'ambassadorCode');
    if (!data.receipt?.base64) throw new MockError('VALIDATION', 'Please upload your payment receipt.', 'receipt');
    const modules = data.modules.map((s) => ({ ...CONFIG.modules.find((m) => m.id === s.id), category: s.category || '' }));
    const transport = CONFIG.transport.find((t) => t.id === data.transport);
    const fee = calculateFee({ modules, transport, accommodation: data.accommodation === 'Yes', accommodationCharge: CONFIG.accommodationCharge, discountPercent: amb ? tierFor(counts(db, amb.code).verified) : 0 });
    const id = `IKH-${String(db.registrations.length + 1).padStart(4, '0')}`;
    db.registrations.push({ id, email: data.email.toLowerCase(), fullName: data.fullName, cnic: fmtCnic(d), status: 'Pending', modules: modules.map(({ id: mid, name, category, fee: f }) => ({ id: mid, name, category, fee: f })), accommodation: data.accommodation, transport: transport.label, total: fee.total, discountPercent: fee.discountPercent, code: data.ambassadorCode || '', reason: '' });
    save(db);
    return { registrationId: id, fullName: data.fullName, email: data.email, total: fee.total, breakdown: fee.lines };
  },
  submitAmbassador: (input) => {
    const user = requireUser(input);
    const data = { ...input, email: user.email };
    const db = load();
    if (db.ambassadors.some((a) => a.email === user.email)) throw new MockError('DUPLICATE', 'You are already registered as an ambassador with this Google account.', 'email');
    const d = cnicDigits(data.cnic);
    if (!isEligibleCnic(d)) throw new MockError('INELIGIBLE', 'IKHTIRAH’27 is open to female participants only. Male participants are not eligible.', 'cnic');
    if (db.ambassadors.some((a) => cnicDigits(a.cnic) === d)) throw new MockError('DUPLICATE', 'An ambassador with this CNIC is already registered.', 'cnic');
    if (db.ambassadors.some((a) => a.code === data.ambassadorCode)) throw new MockError('DUPLICATE', 'This ambassador code is already taken. Please choose another.', 'ambassadorCode');
    const id = `AMB-${String(db.ambassadors.length + 1).padStart(3, '0')}`;
    db.ambassadors.push({ id, code: data.ambassadorCode, email: data.email.toLowerCase(), fullName: data.fullName, institute: data.institute, cnic: fmtCnic(d) });
    save(db);
    return { ambassadorId: id, fullName: data.fullName, ambassadorCode: data.ambassadorCode };
  },
  myStatus: (data) => {
    const user = requireUser(data);
    const db = load();
    const r = db.registrations.find((x) => x.email === user.email);
    const a = db.ambassadors.find((x) => x.email === user.email);
    let ambassador = null;
    if (a) {
      const c = counts(db, a.code);
      const next = CONFIG.tiers.find((t) => t.min > c.verified);
      const own = db.registrations.find((x) => cnicDigits(x.cnic) === cnicDigits(a.cnic) && x.email === a.email);
      ambassador = { fullName: a.fullName, institute: a.institute, ambassadorCode: a.code, status: 'Active', totalReferrals: c.total, verifiedReferrals: c.verified, pendingReferrals: c.pending, rejectedReferrals: c.rejected, currentDiscountPercent: tierFor(c.verified), nextTier: next ? { ...next, remaining: next.min - c.verified } : null, participantRegistrationId: own ? own.id : '' };
    }
    return { email: user.email, participant: r ? view(r) : null, ambassador };
  },
  resubmitReceipt: (data) => {
    const user = requireUser(data);
    const { receipt } = data;
    const db = load();
    const r = db.registrations.find((x) => x.email === user.email);
    if (!r) throw new MockError('NOT_FOUND', `No registration found for ${user.email}.`);
    if (r.status !== 'Rejected') throw new MockError('FORBIDDEN', 'A new receipt can only be uploaded after a payment has been rejected.');
    if (!receipt?.base64) throw new MockError('VALIDATION', 'Please upload your payment receipt.', 'receipt');
    r.status = 'Pending'; r.reason = '';
    save(db);
    return view(r);
  }
};

async function call(action, data) {
  await delay();
  const fn = handlers[action];
  if (!fn) throw new MockError('NOT_FOUND', 'Unknown action.');
  return structuredClone(fn(data || {}));
}

export const mockApi = { get: call, post: call, reset: () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } } };
