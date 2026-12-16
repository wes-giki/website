import { api } from '../core/api.js';
import { $, esc, setLoading, copyText, alertHtml, badgeHtml, setFieldError } from '../core/dom.js';
import { requireSignIn, renderUserChip } from '../core/auth.js';
import { formatRs } from '../modules/fee-calculator.js';
import { createFileUpload } from '../modules/file-upload.js';
import { initLayout, pageState } from '../modules/layout.js';

initLayout();

const app = $('#app');
const ACCOMMODATION = { Yes: 'Separate room with private bathroom', No: 'Shared common room' };

init();

async function init() {
  await requireSignIn(app, {
    title: 'Sign in to see your status',
    lead: 'Sign in with the same Google account you used to register.'
  });
  renderUserChip();
  const already = new URLSearchParams(location.search).get('already');
  const note = {
    participant: alertHtml('info', 'You’re already registered', '<p>Each Google account can register as a participant once. Here are your registration details.</p>'),
    ambassador: alertHtml('info', 'You’re already an ambassador', '<p>Each Google account can register as an ambassador once. Here is your ambassador code and referral count.</p>')
  }[already] || '';
  if (already) history.replaceState(null, '', location.pathname);
  await load(note);
}

async function load(flash = '') {
  pageState(app, '<span class="wes-spinner" aria-hidden="true"></span><p>Loading your registration…</p>');
  let data;
  try {
    data = await api.myStatus();
  } catch (err) {
    pageState(app, `${alertHtml('danger', 'Could not load your status', `<p>${esc(err.message)}</p>`)}
      <button class="wes-btn" type="button" id="retry">Try again</button>`);
    $('#retry').addEventListener('click', () => load());
    return;
  }

  if (!data.participant && !data.ambassador) {
    app.innerHTML = `<div class="wes-card wes-text-center wes-stack">
      <h2 class="wes-card__title">No registration found</h2>
      <p class="wes-text-muted">There is no IKHTIRAH’27 registration for <strong>${esc(data.email)}</strong>. If you registered with another Google account, sign out and sign in with that one.</p>
      <div class="wes-cluster wes-cluster--center">
        <a class="wes-btn" href="register-participant.html">Register as a participant</a>
        <a class="wes-btn wes-btn--ghost" href="register-ambassador.html">Become an ambassador</a>
      </div></div>`;
    return;
  }

  app.innerHTML = flash
    + (data.participant ? participantHtml(data.participant) : '')
    + (data.ambassador ? ambassadorHtml(data.ambassador, !!data.participant) : '');
  if (data.participant?.canResubmit) bindResubmit(data.participant);
  const copy = $('#copy-amb-code');
  if (copy) copy.addEventListener('click', () => copyText(data.ambassador.ambassadorCode));
}

// ------------------------------------------------------------------ participant

function participantHtml(s) {
  const stateAlert = {
    Verified: alertHtml('success', 'Your registration is confirmed', '<p>Your payment has been verified. See you at IKHTIRAH’27!</p>'),
    Rejected: alertHtml('danger', 'Your payment could not be verified', `<p><strong>Reason:</strong> ${esc(s.rejectionReason || 'Not specified')}</p><p>Please upload a new receipt below.</p>`),
    Pending: alertHtml('info', 'Payment verification in progress', '<p>Our team verifies payments within 3–4 working days. You\'ll get an email as soon as it\'s done.</p>')
  }[s.paymentStatus] || '';
  const modules = s.modules.map((m) => `<li>${esc(m.name)}${m.category ? ` <span class="wes-text-muted">– ${esc(m.category)}</span>` : ''}</li>`).join('');

  return `
    <section class="wes-card wes-stack-lg" aria-labelledby="reg-title">
      <div class="wes-cluster wes-cluster--between">
        <div><div class="wes-text-sm wes-text-muted" id="reg-title">Participant registration</div>
        <div class="wes-reg-id">${esc(s.registrationId)}</div></div>
        ${badgeHtml(s.paymentStatus)}
      </div>
      ${stateAlert}
      <dl class="wes-review">
        <dt>Name</dt><dd>${esc(s.fullName)}</dd>
        <dt>Status</dt><dd>${esc(s.registrationStatus)}</dd>
        <dt>Modules</dt><dd><ul class="wes-review__list">${modules}</ul></dd>
        <dt>Accommodation</dt><dd>${esc(ACCOMMODATION[s.accommodation] || s.accommodation)}</dd>
        <dt>Transport</dt><dd>${esc(s.transport)}</dd>
        <dt>Total</dt><dd>${formatRs(s.totalPayable)}${s.discountPercent ? ` <span class="wes-text-muted">(${s.discountPercent}% ambassador discount)</span>` : ''}</dd>
      </dl>
      ${s.whatsappLink ? `<a class="wes-btn wes-btn--whatsapp" href="${esc(s.whatsappLink)}" target="_blank" rel="noopener">Join the IKHTIRAH’27 WhatsApp community</a>` : ''}
    </section>
    ${s.canResubmit ? resubmitHtml(s) : ''}`;
}

function resubmitHtml(s) {
  const accounts = s.paymentAccounts.map((a) => `
    <div class="wes-account">
      <div><div class="wes-account__bank">${esc(a.bank)}</div><div class="wes-account__meta">${esc(a.title)}</div><div class="wes-account__number">${esc(a.number)}</div></div>
      <button type="button" class="wes-btn wes-btn--ghost wes-btn--sm" data-copy="${esc(a.number)}">Copy</button>
    </div>`).join('');
  return `
    <form class="wes-card wes-stack-lg" id="resubmit-form" novalidate>
      <div><h2 class="wes-card__title">Upload a new receipt</h2>
      <p class="wes-text-muted">Make sure the receipt clearly shows <strong>${formatRs(s.totalPayable)}</strong>, the date and the transaction ID.</p></div>
      <div class="wes-accounts">${accounts}</div>
      <div class="wes-field" id="receipt-field">
        <span class="wes-field__label" id="receipt-label">Payment receipt</span>
        <div class="wes-dropzone" aria-labelledby="receipt-label">
          <svg class="wes-dropzone__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>
          <span><strong>Click to upload</strong> or drag your receipt here</span>
          <span class="wes-text-xs">JPG, PNG, WEBP or PDF · max ${esc(s.maxReceiptMb)} MB</span>
          <input type="file" name="receipt" accept="image/jpeg,image/png,image/webp,application/pdf" aria-labelledby="receipt-label">
        </div>
        <div data-preview hidden></div>
        <p class="wes-error" data-error-for="receipt" aria-live="polite"></p>
      </div>
      <div id="resubmit-error"></div>
      <div class="wes-step-actions"><button class="wes-btn" type="submit">Submit new receipt</button></div>
    </form>`;
}

function bindResubmit(s) {
  const form = $('#resubmit-form');
  const upload = createFileUpload($('#receipt-field', form), {
    maxMb: s.maxReceiptMb,
    onError: (msg) => setFieldError(form, 'receipt', msg),
    onChange: () => setFieldError(form, 'receipt', '')
  });
  form.addEventListener('click', (e) => { const c = e.target.closest('[data-copy]'); if (c) copyText(c.dataset.copy); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    $('#resubmit-error').innerHTML = '';
    if (!upload.value) { setFieldError(form, 'receipt', 'Please choose your receipt file.'); return; }
    const btn = form.querySelector('[type="submit"]');
    setLoading(btn, true, 'Uploading…');
    try {
      await api.resubmitReceipt({ receipt: upload.value });
      await load(alertHtml('success', 'New receipt received', '<p>Our team has been notified and will verify it within 3–4 working days.</p>'));
    } catch (err) {
      $('#resubmit-error').innerHTML = alertHtml('danger', 'Upload failed', `<p>${esc(err.message)}</p>`);
      setLoading(btn, false);
    }
  });
}

// ------------------------------------------------------------------ ambassador

function ambassadorHtml(s, hasParticipant) {
  const next = s.nextTier;
  const progressMax = next ? next.min : Math.max(s.verifiedReferrals, 1);
  const pct = Math.min(100, Math.round((s.verifiedReferrals / progressMax) * 100));
  return `
    <section class="wes-card wes-stack-lg" aria-labelledby="amb-title">
      <div class="wes-cluster wes-cluster--between">
        <div><div class="wes-text-sm wes-text-muted" id="amb-title">Ambassador · ${esc(s.institute)}</div>
        <div class="wes-reg-id wes-reg-id--code">${esc(s.ambassadorCode)}</div></div>
        <button type="button" class="wes-btn wes-btn--ghost wes-btn--sm" id="copy-amb-code">Copy code</button>
      </div>
      <div class="wes-stats">
        <div class="wes-stat wes-stat--highlight"><div class="wes-stat__value">${s.currentDiscountPercent}%</div><div class="wes-stat__label">Current discount</div></div>
        <div class="wes-stat"><div class="wes-stat__value">${s.verifiedReferrals}</div><div class="wes-stat__label">Verified referrals</div></div>
        <div class="wes-stat"><div class="wes-stat__value">${s.pendingReferrals}</div><div class="wes-stat__label">Pending verification</div></div>
        <div class="wes-stat"><div class="wes-stat__value">${s.totalReferrals}</div><div class="wes-stat__label">Total referrals</div></div>
      </div>
      <div>
        <div class="wes-cluster wes-cluster--between wes-progress__head">
          <strong>${next ? `${next.remaining} more verified referral${next.remaining === 1 ? '' : 's'} to reach ${next.percent}% off` : 'You\'ve reached the top reward: 100% off!'}</strong>
          <span class="wes-text-muted">${s.verifiedReferrals}${next ? ` / ${next.min}` : ''}</span>
        </div>
        <div class="wes-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${progressMax}" aria-valuenow="${s.verifiedReferrals}" aria-label="Progress to next reward"><div class="wes-progress__fill" style="width: ${pct}%"></div></div>
      </div>
      <p class="wes-text-sm wes-text-muted">Only referrals with verified payments count. ${hasParticipant
        ? 'Your discount was fixed when you submitted your participant registration.'
        : 'When you register as a participant with this Google account and your CNIC, your current discount is applied to your total fee automatically.'}</p>
      ${hasParticipant ? '' : '<a class="wes-btn" href="register-participant.html">Register as a participant</a>'}
    </section>`;
}
