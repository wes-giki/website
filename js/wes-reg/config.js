/**
 * Deployment configuration – the only file you need to edit when deploying.
 *
 * API_URL: the Apps Script web app URL (ends in /exec). See docs/setup-guide.md.
 * GOOGLE_CLIENT_ID: OAuth "Web application" client ID used for Sign in with Google.
 *   Put the same value in the GOOGLE_CLIENT_ID row of the Settings tab.
 *
 * While API_URL is empty the site runs in DEMO MODE with a fake in-browser backend
 * and a fake sign-in, so the pages can be tested before Google is connected.
 */
export const CONFIG = Object.freeze({
  API_URL: 'https://script.google.com/macros/s/AKfycbwQAlLNG96OEqfysyt4CTSQqTDM-trT2Vx8w57sScqV08NRO3XaokchpHzPMwM4J96npg/exec',
  GOOGLE_CLIENT_ID: '459581773524-4rb71rsmvi9um3712qvua9a73uffcv1o.apps.googleusercontent.com',
  MAIN_SITE_URL: '/',
  SUPPORT_EMAIL: 'wes.gikinstitute@gmail.com',
  REQUEST_TIMEOUT_MS: 30000,
  UPLOAD_TIMEOUT_MS: 90000,
  // Images larger than this are resized in the browser before upload.
  IMAGE_MAX_DIMENSION: 2000,
  IMAGE_QUALITY: 0.85
});

export const DEMO_MODE = !CONFIG.API_URL;
