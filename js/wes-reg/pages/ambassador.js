import { api } from '../core/api.js';
import { $, esc, debounce, applyErrors, clearErrors, setFieldError, setLoading, copyText, alertHtml } from '../core/dom.js';
import { validatePersonal, formatCnicInput, cnicDigits, isEligibleCnic, AMBASSADOR_CODE, INELIGIBLE_MESSAGE } from '../core/validators.js';
import { initLayout, pageState } from '../modules/layout.js';
import { requireSignIn, renderUserChip, getUser } from '../core/auth.js';
import { alreadyRegistered } from '../modules/already-registered.js';

initLayout();

const app = $('#app');
let form;
let availability = { code: '', available: null };

init();

async function init() {
  let config;
  try {
    config = await api.getConfig();
  } catch (err) {
    pageState(app, `${alertHtml('danger', 'Could not load the form', `<p>${esc(err.message)}</p>`)}
      <button class="wes-btn" type="button" onclick="location.reload()">Try again</button>`);
    return;
  }
  if (!config.registrationOpen) {
    pageState(app, alertHtml('warning', 'Registrations are closed', '<p>Ambassador registrations for IKHTIRAH’27 are no longer being accepted.</p>'));
    return;
  }
  const user = await requireSignIn(app, {
    title: 'Sign in to become an ambassador',
    lead: 'Sign in with your Google account. Use the same account later if you also register as a participant, so your discount is applied.'
  });
  renderUserChip();
  if (await alreadyRegistered('ambassador')) return;
  app.innerHTML = '';
  app.append($('#form-template').content.cloneNode(true));
  form = $('#ambassador-form');
  form.email.value = user.email;
  if (user.name) form.fullName.value = user.name;

  $('#tiers').innerHTML = config.tiers.filter((t) => t.percent > 0).map((t, i, arr) => {
    const next = arr[i + 1];
    const range = next ? `${t.min}–${next.min - 1}` : `${t.min}+`;
    return `<div class="wes-summary__line"><span>${range} verified referrals</span><strong>${t.percent}% off</strong></div>`;
  }).join('');

  form.cnic.addEventListener('input', () => {
    form.cnic.value = formatCnicInput(form.cnic.value);
    const d = cnicDigits(form.cnic.value);
    setFieldError(form, 'cnic', d.length === 13 && !isEligibleCnic(d) ? INELIGIBLE_MESSAGE : '');
  });

  const check = debounce(checkAvailability, 450);
  form.ambassadorCode.addEventListener('input', () => {
    form.ambassadorCode.value = form.ambassadorCode.value.replace(/\s/g, '');
    availability = { code: '', available: null };
    $('#code-status').textContent = '';
    setFieldError(form, 'ambassadorCode', '');
    if (form.ambassadorCode.value) check();
  });

  form.addEventListener('input', (e) => {
    const name = e.target.name;
    if (name && !['cnic', 'ambassadorCode'].includes(name)) setFieldError(form, name, '');
  });
  form.addEventListener('submit', onSubmit);
}

async function checkAvailability() {
  const code = form.ambassadorCode.value;
  const status = $('#code-status');
  if (!AMBASSADOR_CODE.test(code)) {
    status.textContent = '';
    if (code.length >= 4) setFieldError(form, 'ambassadorCode', 'Use 4–20 letters or numbers only.');
    return false;
  }
  status.textContent = 'Checking…';
  status.dataset.state = 'checking';
  try {
    const { available } = await api.checkCodeAvailability(code);
    if (form.ambassadorCode.value !== code) return false;
    availability = { code, available };
    status.textContent = available ? '✓ Available' : '✕ Taken';
    status.dataset.state = available ? 'ok' : 'bad';
    if (!available) setFieldError(form, 'ambassadorCode', 'This code is already taken. Please choose another.');
    return available;
  } catch {
    status.textContent = '';
    return true; // backend re-checks
  }
}

async function onSubmit(e) {
  e.preventDefault();
  clearErrors(form);
  $('#submit-error').innerHTML = '';

  const values = Object.fromEntries(['fullName', 'email', 'whatsapp', 'cnic', 'city', 'institute', 'ambassadorCode', 'website'].map((n) => [n, form[n].value]));
  const errors = validatePersonal(values);
  if (!AMBASSADOR_CODE.test(values.ambassadorCode)) errors.ambassadorCode = 'Ambassador code must be 4–20 letters or numbers with no spaces.';
  else if (availability.code === values.ambassadorCode && availability.available === false) errors.ambassadorCode = 'This code is already taken. Please choose another.';
  if (!applyErrors(form, errors)) return;

  const btn = $('#submit-btn');
  setLoading(btn, true, 'Registering…');
  try {
    const result = await api.submitAmbassador({ ...values, email: getUser()?.email || values.email });
    $('#success-code').textContent = result.ambassadorCode;
    $('#copy-code').onclick = () => copyText(result.ambassadorCode);
    $('#success-modal').showModal();
    form.reset();
    form.email.value = getUser()?.email || '';
    $('#code-status').textContent = '';
  } catch (err) {
    if (err.field && form.querySelector(`[name="${err.field}"]`)) applyErrors(form, { [err.field]: err.message });
    else $('#submit-error').innerHTML = alertHtml('danger', 'Registration not submitted', `<p>${esc(err.message)}</p>`);
  } finally {
    setLoading(btn, false);
  }
}
