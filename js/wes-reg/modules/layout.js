/** Shared page chrome: demo-mode banner, footer year, main-site link. */
import { CONFIG, DEMO_MODE } from '../config.js';

export function initLayout() {
  if (DEMO_MODE) {
    const banner = document.createElement('div');
    banner.className = 'wes-demo-banner';
    banner.textContent = 'Demo mode – no backend connected. Data stays in this browser only. Set API_URL in js/wes-reg/config.js to go live.';
    document.body.prepend(banner);
  }
  document.querySelectorAll('[data-year]').forEach((el) => { el.textContent = new Date().getFullYear(); });
  document.querySelectorAll('[data-main-site]').forEach((el) => { el.href = CONFIG.MAIN_SITE_URL; });
  document.querySelectorAll('[data-support-email]').forEach((el) => {
    el.href = `mailto:${CONFIG.SUPPORT_EMAIL}`;
    el.textContent = CONFIG.SUPPORT_EMAIL;
  });
}

/** Renders a full-page state (loading / error / closed) into a container. */
export function pageState(container, html) {
  container.innerHTML = `<div class="wes-page-state">${html}</div>`;
}

export const loadingHtml = '<span class="wes-spinner" aria-hidden="true"></span><p>Loading registration details…</p>';
