import { api } from '../core/api.js';
import { $, $$, esc, alertHtml } from '../core/dom.js';
import { initLayout } from '../modules/layout.js';
import { getUser } from '../core/auth.js';

initLayout();

const fmtDate = (iso) => new Date(iso).toLocaleString('en-PK', {
  timeZone: 'Asia/Karachi', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit'
});

api.getConfig().then((cfg) => {
  const meta = $('#event-meta');
  const items = [`${cfg.modules.length} modules`];
  if (cfg.deadline) items.push(`Registration closes ${fmtDate(cfg.deadline)}`);
  meta.innerHTML = items.map((t) => `<span>${esc(t)}</span>`).join('');

  if (!cfg.registrationOpen) {
    const note = $('#closed-note');
    note.innerHTML = alertHtml('warning', 'Registrations are closed', '<p>Thank you for your interest in IKHTIRAH’27. Registered participants can still check their status.</p>');
    note.hidden = false;
    $$('[data-register]').forEach((a) => { a.setAttribute('aria-disabled', 'true'); a.removeAttribute('href'); });
  }
}).catch(() => { /* landing page still works without config */ });

// Signed in already? Send registered participants to their status, and hide the
// ambassador option from people who are already ambassadors.
if (getUser()) {
  api.myStatus().then((mine) => {
    if (mine.participant) { location.replace('my-status.html?already=participant'); return; }
    if (mine.ambassador) {
      $('[data-path="ambassador"]')?.remove();
      $('[data-path="participant"] h2').textContent = 'Register as a Participant too';
    }
  }).catch(() => { /* show both options if the check fails */ });
}
