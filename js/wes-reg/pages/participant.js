import { api } from '../core/api.js';
import { $, $$, esc, debounce, applyErrors, clearErrors, setFieldError, setLoading, copyText, alertHtml } from '../core/dom.js';
import { validatePersonal, formatCnicInput, cnicDigits, isEligibleCnic, normalizePhone, INELIGIBLE_MESSAGE } from '../core/validators.js';
import { calculateFee, formatRs } from '../modules/fee-calculator.js';
import { createStepper } from '../modules/stepper.js';
import { createFileUpload } from '../modules/file-upload.js';
import { initLayout, pageState } from '../modules/layout.js';
import { requireSignIn, renderUserChip, getUser } from '../core/auth.js';
import { alreadyRegistered } from '../modules/already-registered.js';

initLayout();

const app = $('#app');
const state = {
  config: null,
  cnicInfo: null,        // result of lookupCnic for the current CNIC
  cnicChecked: '',       // digits the info belongs to
  codeStatus: null,      // null | 'checking' | 'valid' | 'invalid'
  codeChecked: '',
  submitted: false,
  dirty: false
};

let form, stepper, upload;

init();

async function init() {
  try {
    state.config = await api.getConfig();
  } catch (err) {
    pageState(app, `${alertHtml('danger', 'Could not load the registration form', `<p>${esc(err.message)}</p>`)}
      <button class="wes-btn" type="button" onclick="location.reload()">Try again</button>`);
    return;
  }
  if (!state.config.registrationOpen) {
    pageState(app, `${alertHtml('warning', 'Registrations are closed', '<p>Registrations for IKHTIRAH’27 are no longer being accepted.</p>')}
      <a class="wes-btn wes-btn--ghost" href="my-status.html">Check my status</a>`);
    return;
  }
  const user = await requireSignIn(app, {
    title: 'Sign in to register',
    lead: 'Sign in with your Google account. Your registration, confirmation and WhatsApp link will be sent to that email address.'
  });
  renderUserChip();
  if (await alreadyRegistered('participant')) return;
  app.innerHTML = '';
  app.append($('#form-template').content.cloneNode(true));
  form = $('#participant-form');
  form.email.value = user.email;
  if (user.name) form.fullName.value = user.name;
  renderOptions();
  bindEvents();
  stepper = createStepper(form, { validate: validateStep, onChange: (i) => { if (i === 3) renderReview(); } });
  upload = createFileUpload($('#receipt-field'), {
    maxMb: state.config.maxReceiptMb,
    onError: (msg) => setFieldError(form, 'receipt', msg),
    onChange: () => setFieldError(form, 'receipt', '')
  });
  updateSummary();
}

// ------------------------------------------------------------------ rendering

function renderOptions() {
  const c = state.config;
  $('#modules-lead').textContent = `Select ${c.minModules === c.maxModules ? c.minModules : `${c.minModules} to ${c.maxModules}`} module${c.maxModules > 1 ? 's' : ''}. Startup modules need a category.`;

  const categoryOptions = c.categories.map((cat) => `<option value="${esc(cat)}">${esc(cat)}</option>`).join('');
  $('#module-list').innerHTML = c.modules.map((m) => `
    <div class="wes-choice">
      <input class="wes-choice__control" type="checkbox" id="mod-${esc(m.id)}" name="module" value="${esc(m.id)}">
      <label class="wes-choice__body" for="mod-${esc(m.id)}">
        <span class="wes-choice__tick" aria-hidden="true"></span>
        <span><span class="wes-choice__title">${esc(m.name)}</span><span class="wes-choice__desc">${esc(m.description)}</span></span>
        <span class="wes-choice__price">${formatRs(m.fee)}</span>
      </label>
      ${m.requiresCategory ? `
      <div class="wes-choice__extra" data-extra-for="${esc(m.id)}" hidden>
        <div class="wes-field">
          <label class="wes-field__label" for="cat-${esc(m.id)}">Category for ${esc(m.name)} <span class="wes-req" aria-hidden="true">*</span></label>
          <select class="wes-select" id="cat-${esc(m.id)}" name="category_${esc(m.id)}" data-category-for="${esc(m.id)}" aria-describedby="cat-${esc(m.id)}-err">
            <option value="">Choose a category…</option>${categoryOptions}
          </select>
          <p class="wes-error" id="cat-${esc(m.id)}-err" data-error-for="category_${esc(m.id)}"></p>
        </div>
      </div>` : ''}
    </div>`).join('');

  $('#acc-note').textContent = c.accommodationNote;
  const accExtra = c.accommodationCharge > 0 ? `+ ${formatRs(c.accommodationCharge)}` : 'Included';
  $('#accommodation-list').innerHTML = [
    ['Yes', 'Yes, separate room', 'Your own room with a private, separate bathroom', accExtra],
    ['No', 'No, shared common room', 'Communal bathrooms. Also choose this if you don\'t need to stay', 'Included']
  ].map(([v, title, desc, price]) => radioCard('accommodation', v, title, desc, price)).join('');

  $('#transport-list').innerHTML = c.transport.map((t) =>
    radioCard('transport', t.id, t.id === 'NONE' ? t.label : `From ${t.label}`, '', t.id === 'NONE' ? '' : formatRs(t.charge))).join('');

  $('#payment-instructions').textContent = c.paymentInstructions;
  $('#accounts').innerHTML = c.paymentAccounts.map((a) => `
    <div class="wes-account">
      <div><div class="wes-account__bank">${esc(a.bank)}</div><div class="wes-account__meta">${esc(a.title)}</div><div class="wes-account__number">${esc(a.number)}</div></div>
      <button type="button" class="wes-btn wes-btn--ghost wes-btn--sm" data-copy="${esc(a.number)}">Copy</button>
    </div>`).join('');
  $$('[data-max-mb]').forEach((el) => { el.textContent = c.maxReceiptMb; });
}

function radioCard(name, value, title, desc, price) {
  const id = `${name}-${value}`;
  return `<div class="wes-choice">
    <input class="wes-choice__control" type="radio" id="${esc(id)}" name="${name}" value="${esc(value)}">
    <label class="wes-choice__body" for="${esc(id)}">
      <span class="wes-choice__tick" aria-hidden="true"></span>
      <span><span class="wes-choice__title">${esc(title)}</span>${desc ? `<span class="wes-choice__desc">${esc(desc)}</span>` : ''}</span>
      <span class="wes-choice__price">${esc(price)}</span>
    </label></div>`;
}

// ------------------------------------------------------------------ state readers

function selectedModules() {
  return $$('input[name="module"]:checked', form).map((input) => {
    const m = state.config.modules.find((x) => x.id === input.value);
    const select = form.querySelector(`[data-category-for="${m.id}"]`);
    return { id: m.id, name: m.name, fee: m.fee, requiresCategory: m.requiresCategory, category: select ? select.value : '' };
  });
}

const radioValue = (name) => form.querySelector(`input[name="${name}"]:checked`)?.value || '';
const transportOption = () => state.config.transport.find((t) => t.id === radioValue('transport')) || null;
const isAmbassador = () => !!(state.cnicInfo && state.cnicInfo.isAmbassador && state.cnicChecked === cnicDigits(form.cnic.value));
const discountPercent = () => (isAmbassador() ? state.cnicInfo.discountPercent : 0);

function currentFee() {
  return calculateFee({
    modules: selectedModules(),
    transport: transportOption(),
    accommodation: radioValue('accommodation') === 'Yes',
    accommodationCharge: state.config.accommodationCharge,
    discountPercent: discountPercent()
  });
}

function updateSummary() {
  const fee = currentFee();
  $('#summary-lines').innerHTML = fee.lines.length
    ? fee.lines.map((l) => `<div class="wes-summary__line${l.discount ? ' wes-summary__line--discount' : ''}"><span>${esc(l.label)}</span><span>${l.amount < 0 ? '− ' : ''}${formatRs(l.amount)}</span></div>`).join('')
    : '<p class="wes-summary__empty">Select modules to see your fee.</p>';
  $('#summary-total').textContent = formatRs(fee.total);
  $('#fee-bar-total').textContent = formatRs(fee.total);
  $('#pay-amount').textContent = formatRs(fee.total);
}

// ------------------------------------------------------------------ events

function bindEvents() {
  form.addEventListener('input', (e) => {
    state.dirty = true;
    const name = e.target.name;
    // Clear a field's error as soon as the user edits it (CNIC and code manage their own messages).
    if (name && !['cnic', 'ambassadorCode'].includes(name)) setFieldError(form, name, '');
  });
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'module') {
      const extra = form.querySelector(`[data-extra-for="${t.value}"]`);
      if (extra) extra.hidden = !t.checked;
      enforceMaxModules();
      setFieldError(form, 'modules', '');
    }
    if (t.matches('[data-category-for]')) setFieldError(form, t.name, '');
    if (t.name === 'accommodation' || t.name === 'transport') setFieldError(form, t.name, '');
    if (t.name === 'confirm') setFieldError(form, 'confirm', '');
    updateSummary();
  });

  form.cnic.addEventListener('input', () => {
    const pos = form.cnic.selectionStart === form.cnic.value.length;
    form.cnic.value = formatCnicInput(form.cnic.value);
    if (pos) form.cnic.setSelectionRange(form.cnic.value.length, form.cnic.value.length);
    onCnicChange();
  });

  const checkCode = debounce(validateCodeLive, 500);
  form.ambassadorCode.addEventListener('input', () => {
    form.ambassadorCode.value = form.ambassadorCode.value.replace(/\s/g, '');
    state.codeStatus = null;
    $('#code-status').textContent = '';
    setFieldError(form, 'ambassadorCode', '');
    if (form.ambassadorCode.value) checkCode();
  });

  form.addEventListener('click', (e) => {
    const copy = e.target.closest('[data-copy]');
    if (copy) copyText(copy.dataset.copy);
  });
  form.addEventListener('submit', onSubmit);
  window.addEventListener('beforeunload', (e) => {
    if (state.dirty && !state.submitted) { e.preventDefault(); e.returnValue = ''; }
  });
}

function enforceMaxModules() {
  const max = state.config.maxModules;
  const boxes = $$('input[name="module"]', form);
  const count = boxes.filter((b) => b.checked).length;
  boxes.forEach((b) => { b.disabled = !b.checked && count >= max; });
}

async function onCnicChange() {
  const digits = cnicDigits(form.cnic.value);
  $('#cnic-notice').innerHTML = '';
  setFieldError(form, 'cnic', '');
  if (digits.length < 13) { resetAmbassadorUi(); return; }
  if (!isEligibleCnic(digits)) {
    setFieldError(form, 'cnic', INELIGIBLE_MESSAGE);
    resetAmbassadorUi();
    return;
  }
  await lookupCnic(digits);
}

async function lookupCnic(digits) {
  if (state.cnicChecked === digits && state.cnicInfo) return state.cnicInfo;
  try {
    const info = await api.lookupCnic(digits);
    if (cnicDigits(form.cnic.value) !== digits) return null; // user kept typing
    state.cnicInfo = info;
    state.cnicChecked = digits;
    if (info.ambassadorOtherAccount) {
      setFieldError(form, 'cnic', 'This CNIC belongs to an ambassador who signed up with a different Google account. Sign out and sign in with that account.');
    } else if (info.alreadyRegistered) {
      setFieldError(form, 'cnic', 'A registration with this CNIC already exists.');
      $('#cnic-notice').innerHTML = alertHtml('info', '', '<p>You have already registered. <a href="my-status.html">Open My status</a>.</p>');
    }
    applyAmbassadorUi();
    updateSummary();
    return info;
  } catch {
    return null; // non-blocking; the backend re-checks on submit
  }
}

function applyAmbassadorUi() {
  const section = $('#code-section');
  const notice = $('#ambassador-notice');
  if (isAmbassador()) {
    const i = state.cnicInfo;
    section.hidden = true;
    form.ambassadorCode.value = '';
    state.codeStatus = null;
    notice.innerHTML = alertHtml('success', `Welcome back, ambassador! ${i.discountPercent}% off your total fee`,
      `<p>You have ${i.verifiedReferrals} verified referral${i.verifiedReferrals === 1 ? '' : 's'}. Your discount is based on this count right now and is fixed once you submit. Ambassadors can't enter a referral code.</p>`);
  } else {
    resetAmbassadorUi();
  }
}

function resetAmbassadorUi() {
  $('#code-section').hidden = false;
  $('#ambassador-notice').innerHTML = '';
  if (state.cnicChecked && state.cnicChecked !== cnicDigits(form.cnic.value)) { state.cnicInfo = null; state.cnicChecked = ''; }
  updateSummary();
}

async function validateCodeLive() {
  const code = form.ambassadorCode.value.trim();
  if (!code) return true;
  if (state.codeChecked === code && state.codeStatus) return state.codeStatus === 'valid';
  const status = $('#code-status');
  state.codeStatus = 'checking';
  status.textContent = 'Checking…';
  status.dataset.state = 'checking';
  try {
    const { valid } = await api.checkCode(code);
    if (form.ambassadorCode.value.trim() !== code) return false;
    state.codeStatus = valid ? 'valid' : 'invalid';
    state.codeChecked = code;
    status.textContent = valid ? '✓ Code applied' : '✕ Invalid code';
    status.dataset.state = valid ? 'ok' : 'bad';
    if (!valid) setFieldError(form, 'ambassadorCode', 'This code doesn\'t match any ambassador. Check the spelling and capital letters.');
    return valid;
  } catch {
    status.textContent = '';
    state.codeStatus = null;
    return true; // let the backend decide
  }
}

// ------------------------------------------------------------------ validation

async function validateStep(index) {
  clearStepErrors(index);
  if (index === 0) {
    const values = Object.fromEntries(['fullName', 'email', 'whatsapp', 'cnic', 'city', 'institute'].map((n) => [n, form[n].value]));
    const errors = validatePersonal(values);
    if (!errors.cnic) {
      const info = await lookupCnic(cnicDigits(values.cnic));
      if (info?.ambassadorOtherAccount) errors.cnic = 'This CNIC belongs to an ambassador who signed up with a different Google account. Sign out and sign in with that account.';
      else if (info?.alreadyRegistered) errors.cnic = 'A registration with this CNIC already exists.';
    }
    return applyErrors(form, errors);
  }
  if (index === 1) {
    const mods = selectedModules();
    const { minModules: min, maxModules: max } = state.config;
    const errors = {};
    if (mods.length < min || mods.length > max) errors.modules = `Please select between ${min} and ${max} modules.`;
    mods.filter((m) => m.requiresCategory && !m.category).forEach((m) => { errors[`category_${m.id}`] = `Please choose a category for ${m.name}.`; });
    return applyErrors(form, errors);
  }
  if (index === 2) {
    const errors = {};
    if (!radioValue('accommodation')) errors.accommodation = 'Please choose your room type.';
    if (!radioValue('transport')) errors.transport = 'Please choose a transport option.';
    if (!isAmbassador() && form.ambassadorCode.value.trim() && !(await validateCodeLive())) {
      errors.ambassadorCode = 'This code doesn\'t match any ambassador. Check the spelling and capital letters, or leave it empty.';
    }
    return applyErrors(form, errors);
  }
  return true;
}

function clearStepErrors(index) {
  const step = $$('[data-step]', form)[index];
  $$('[aria-invalid]', step).forEach((el) => el.removeAttribute('aria-invalid'));
  $$('[data-error-for]', step).forEach((el) => { el.textContent = ''; });
}

function renderReview() {
  const mods = selectedModules();
  const t = transportOption();
  const rows = [
    ['Name', form.fullName.value.trim()],
    ['Email', form.email.value.trim()],
    ['WhatsApp', normalizePhone(form.whatsapp.value)],
    ['CNIC', form.cnic.value],
    ['City', form.city.value.trim()],
    ['Institute', form.institute.value.trim()],
    ['Modules', mods.map((m) => m.name + (m.category ? ` – ${m.category}` : '')).join(', ')],
    ['Accommodation', accommodationLabel(radioValue('accommodation'))],
    ['Transport', t ? t.label : ''],
    ['Ambassador code', isAmbassador() ? `You're an ambassador (${discountPercent()}% off)` : (form.ambassadorCode.value.trim() || '—')]
  ];
  $('#review').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('');
  updateSummary();
}

const accommodationLabel = (v) => ({ Yes: 'Separate room with private bathroom', No: 'Shared common room (included)' }[v] || '');

// ------------------------------------------------------------------ submit

async function onSubmit(e) {
  e.preventDefault();
  if (stepper.index !== stepper.count - 1) { stepper.next(); return; }
  $('#submit-error').innerHTML = '';
  clearStepErrors(3);

  const errors = {};
  if (!upload.value) errors.receipt = 'Please upload your payment receipt.';
  if (!form.confirm.checked) errors.confirm = 'Please confirm your details and payment.';
  if (!applyErrors(form, errors)) return;

  const payload = {
    fullName: form.fullName.value,
    email: getUser()?.email || form.email.value,
    whatsapp: form.whatsapp.value,
    cnic: form.cnic.value,
    city: form.city.value,
    institute: form.institute.value,
    modules: selectedModules().map(({ id, category }) => ({ id, category })),
    accommodation: radioValue('accommodation'),
    transport: radioValue('transport'),
    ambassadorCode: isAmbassador() ? '' : form.ambassadorCode.value.trim(),
    receipt: upload.value,
    confirm: true,
    website: form.website.value
  };

  const btn = $('#submit-btn');
  setLoading(btn, true, 'Submitting…');
  try {
    const result = await api.submitParticipant(payload);
    state.submitted = true;
    showSuccess(result);
  } catch (err) {
    handleSubmitError(err);
  } finally {
    setLoading(btn, false);
  }
}

function handleSubmitError(err) {
  const field = err.field;
  const stepIndex = field ? stepper.stepOf(field) : -1;
  if (stepIndex >= 0) {
    if (stepIndex !== stepper.index) stepper.goTo(stepIndex);
    applyErrors(form, { [field]: err.message });
    if ((field === 'cnic' || field === 'email') && err.code === 'DUPLICATE') {
      $('#cnic-notice').innerHTML = alertHtml('info', '', '<p><a href="my-status.html">Open My status</a> to see your registration.</p>');
    }
  } else {
    $('#submit-error').innerHTML = alertHtml('danger', 'Registration not submitted', `<p>${esc(err.message)}</p>`);
  }
}

function showSuccess(result) {
  const modal = $('#success-modal');
  $('#success-id').textContent = result.registrationId;
  $('#success-email').textContent = result.email;
  $('#copy-id').onclick = () => copyText(result.registrationId);
  modal.addEventListener('cancel', (e) => e.preventDefault()); // keep the ID on screen until they choose
  modal.showModal();
  form.reset();
  clearErrors(form);
}
