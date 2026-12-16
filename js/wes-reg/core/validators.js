/**
 * Client-side validation. Mirrors the backend rules in backend/apps-script/Utils.gs
 * so users get instant feedback; the backend re-checks everything.
 */

export const cnicDigits = (v) => String(v ?? '').replace(/\D/g, '');

/** Formats as the user types: 12345-1234567-1 */
export function formatCnicInput(v) {
  const d = cnicDigits(v).slice(0, 13);
  if (d.length <= 5) return d;
  if (d.length <= 12) return `${d.slice(0, 5)}-${d.slice(5)}`;
  return `${d.slice(0, 5)}-${d.slice(5, 12)}-${d.slice(12)}`;
}

/** Configured eligibility rule: last CNIC digit must be even. */
export const isEligibleCnic = (v) => {
  const d = cnicDigits(v);
  return d.length === 13 && Number(d[12]) % 2 === 0;
};

export function normalizePhone(v) {
  const d = String(v ?? '').replace(/[^\d+]/g, '');
  if (/^\+923\d{9}$/.test(d)) return d;
  if (/^923\d{9}$/.test(d)) return `+${d}`;
  if (/^03\d{9}$/.test(d)) return `+92${d.slice(1)}`;
  return '';
}

export const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v ?? '').trim()) && String(v).trim().length <= 120;

export const AMBASSADOR_CODE = /^[A-Za-z0-9]{4,20}$/;

export const INELIGIBLE_MESSAGE = 'IKHTIRAH’27 is open to female participants only. Male participants are not eligible.';

/** Validates the shared personal-details fields. Returns { field: message }. */
export function validatePersonal(values) {
  const errors = {};
  const name = String(values.fullName ?? '').trim().replace(/\s+/g, ' ');
  if (name.length < 3 || name.length > 80) errors.fullName = 'Please enter your full name (3–80 characters).';
  else if (!/^[\p{L} .'-]+$/u.test(name)) errors.fullName = 'Name can only contain letters, spaces, dots, hyphens and apostrophes.';

  if (!isEmail(values.email)) errors.email = 'Please enter a valid email address.';
  if (!normalizePhone(values.whatsapp)) errors.whatsapp = 'Enter a Pakistani mobile number, e.g. 0300 1234567.';

  const d = cnicDigits(values.cnic);
  if (d.length !== 13) errors.cnic = 'CNIC must have 13 digits, e.g. 12345-1234567-2.';
  else if (!isEligibleCnic(d)) errors.cnic = INELIGIBLE_MESSAGE;

  const city = String(values.city ?? '').trim();
  if (city.length < 2 || city.length > 60) errors.city = 'Please enter your city.';
  const inst = String(values.institute ?? '').trim();
  if (inst.length < 2 || inst.length > 120) errors.institute = 'Please enter your institute or organization.';
  return errors;
}
