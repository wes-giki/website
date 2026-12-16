/** Small DOM helpers shared by all pages. */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

/** Escapes text for safe insertion into HTML templates. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function debounce(fn, ms = 400) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

/** Shows/clears a field error and sets aria-invalid on the matching control. */
export function setFieldError(form, name, message) {
  const control = form.querySelector(`[name="${name}"]`) || form.querySelector(`[data-field="${name}"]`);
  const error = form.querySelector(`[data-error-for="${name}"]`);
  if (control) {
    if (message) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
  }
  if (error) error.textContent = message || '';
  return !message;
}

export function clearErrors(form) {
  $$('[aria-invalid]', form).forEach((el) => el.removeAttribute('aria-invalid'));
  $$('[data-error-for]', form).forEach((el) => { el.textContent = ''; });
}

/** Applies an errors object; focuses the first invalid field. Returns true if no errors. */
export function applyErrors(form, errors) {
  const names = Object.keys(errors);
  names.forEach((n) => setFieldError(form, n, errors[n]));
  if (names.length) {
    const first = form.querySelector(`[name="${names[0]}"]`) || form.querySelector(`[data-field="${names[0]}"]`);
    first?.focus({ preventScroll: true });
    first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  return names.length === 0;
}

export function setLoading(button, loading, label) {
  if (loading) {
    button.dataset.label = button.innerHTML;
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');
    button.innerHTML = `<span class="wes-spinner" aria-hidden="true"></span> ${esc(label || 'Please wait…')}`;
  } else {
    button.disabled = false;
    button.removeAttribute('aria-busy');
    if (button.dataset.label) button.innerHTML = button.dataset.label;
  }
}

let toastTimer;
export function toast(message) {
  let el = $('.wes-toast');
  if (!el) {
    el = document.createElement('div');
    el.className = 'wes-toast';
    el.setAttribute('role', 'status');
    document.body.append(el);
  }
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2600);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard');
  } catch {
    toast('Could not copy – please copy it manually');
  }
}

export function alertHtml(type, title, body = '') {
  const icon = { info: 'i', success: '✓', warning: '!', danger: '!' }[type];
  return `<div class="wes-alert wes-alert--${type}" role="${type === 'danger' ? 'alert' : 'status'}">
    <span class="wes-alert__icon" aria-hidden="true">${icon}</span>
    <div>${title ? `<strong>${esc(title)}</strong>` : ''}${body}</div>
  </div>`;
}

export function badgeHtml(paymentStatus) {
  const cls = { Verified: 'verified', Rejected: 'rejected' }[paymentStatus] || 'pending';
  return `<span class="wes-status-badge wes-status-badge--${cls}">${esc(paymentStatus || 'Pending')}</span>`;
}
