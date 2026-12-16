"""Builds the four registration pages with the shared WES header and footer.
Run from the project root:  python tools/build_pages.py
Edit the page bodies in tools/pages/*.html, then rerun."""
import pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent

HEAD = '''<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1, viewport-fit=cover">
<title>{title} | Women Engineering Society, GIKI</title>
<meta name="description" content="{desc}">
<meta name="theme-color" content="#7A1527">{extra_meta}
<link rel="icon" href="assets/images/wes-logo.jpg">
<link rel="stylesheet" href="css/wes-shared.css"><link rel="stylesheet" href="css/wes-register.css"><link rel="stylesheet" href="css/wes-type.css">
<script src="js/wes-nav.js" defer></script>
<script type="module" src="js/wes-reg/pages/{script}"></script></head>
<body class="wes-page"><a class="wes-skip" href="#main">Skip to content</a>
<header class="wes-header"><div class="wes-wrap wes-header__row">
<a class="wes-brand" href="index.html"><img src="assets/images/wes-logo.jpg" alt="Women Engineering Society logo"><span>Women Engineering Society<small>GIKI</small></span></a>
<button class="wes-nav-toggle" aria-expanded="false" aria-controls="wes-nav">Menu</button>
<nav class="wes-nav" id="wes-nav" aria-label="Main"><ul>
<li><a href="index.html">Home</a></li><li><a href="about.html">About</a></li><li><a href="past-events.html">Events</a></li><li><a href="alumni.html">Alumni</a></li><li><a href="contact.html">Contact Us</a></li><li><a class="wes-badge" href="register.html" aria-current="page">Sign in for IKHTIRAH’27</a></li>
</ul></nav></div></header>
<main id="main">
<section class="wes-section wes-pagebanner"><div class="wes-wrap"><p class="wes-eyebrow">{eyebrow}</p><h1>{h1}</h1>{banner_extra}</div></section>
'''

FOOT = '''</main>
<script>
/* Safety net: if the page's scripts haven't started within 20 seconds (slow network or a stalled
   local server), replace the spinner with a message and a Reload button. */
setTimeout(function () {
  var s = document.querySelector('#app > .wes-page-state');
  if (s && /Loading/.test(s.textContent)) {
    s.innerHTML = '<div class="wes-alert wes-alert--warning" role="alert"><span class="wes-alert__icon" aria-hidden="true">!</span><div><strong>This is taking longer than expected</strong><p>Please check your internet connection and reload the page.</p></div></div><button class="wes-btn" type="button" onclick="location.reload()">Reload</button>';
  }
}, 20000);
</script>
<noscript><div class="wes-wrap"><p class="wes-alert wes-alert--warning">Please turn on JavaScript in your browser to register.</p></div></noscript>

<footer class="wes-footer"><div class="wes-wrap"><div class="wes-footer__grid">
<div class="wes-footer__brand"><img src="assets/images/wes-logo.jpg" alt=""><span>Women Engineering Society<br><small style="font:400 .95rem system-ui;color:#E1C2CF">Ghulam Ishaq Khan Institute of Engineering Sciences and Technology</small></span></div>
<div><h2>Explore</h2><a href="index.html">Home</a><a href="about.html">About</a><a href="past-events.html">Events</a><a href="alumni.html">Alumni</a><a href="contact.html">Contact Us</a></div>
<div><h2>Join</h2><a href="register.html">Register for IKHTIRAH’27</a><a href="my-status.html">My registration status</a><a href="mailto:wes.gikinstitute@gmail.com" target="_blank" rel="noopener">wes.gikinstitute@gmail.com</a></div>
</div><p class="wes-footer__legal">&copy; 2026 Women Engineering Society, GIKI. All rights reserved.</p></div></footer>
</body></html>
'''

PAGES = [
  dict(file='register.html', title='Register for IKHTIRAH’27', script='landing.js',
       desc='Register for IKHTIRAH’27 by the Women Engineering Society, GIKI, as a participant or as an ambassador.',
       eyebrow='Registrations', h1='Register for IKHTIRAH’27',
       banner_extra='<p class="wes-reg-banner__lead">Pitch a startup, speak your mind, or run a stall at FemFest. Choose how you’d like to join, sign in with Google, and register in a few minutes.</p><div class="wes-meta-pills" id="event-meta" aria-live="polite"></div>',
       extra_meta='\n<meta property="og:title" content="Register for IKHTIRAH’27 | WES GIKI">'),
  dict(file='register-participant.html', title='Participant registration', script='participant.js',
       desc='Register as a participant for IKHTIRAH’27 by WES GIKI.',
       eyebrow='Participant registration', h1='Register for IKHTIRAH’27',
       banner_extra='<p class="wes-reg-banner__lead">Four short steps. Your fee updates as you go, and you’ll pay and upload your receipt at the end.</p>', extra_meta=''),
  dict(file='register-ambassador.html', title='Become an Ambassador', script='ambassador.js',
       desc='Register as an IKHTIRAH’27 ambassador, share your code and earn up to 100% off your registration.',
       eyebrow='Ambassador registration', h1='Become an IKHTIRAH’27 Ambassador',
       banner_extra='<p class="wes-reg-banner__lead">Create your code, share it, and earn a discount on your own registration as the people you refer get verified.</p>', extra_meta=''),
  dict(file='my-status.html', title='My registration status', script='status.js',
       desc='Check your IKHTIRAH’27 registration, payment verification and ambassador referrals.',
       eyebrow='My status', h1='My IKHTIRAH’27 status',
       banner_extra='<p class="wes-reg-banner__lead">See whether your payment has been verified, upload a new receipt if needed, and track your ambassador referrals.</p>',
       extra_meta='\n<meta name="robots" content="noindex">'),
]

for p in PAGES:
    body = (ROOT / 'tools' / 'pages' / p['file']).read_text(encoding='utf-8')
    html = HEAD.format(**p) + body.rstrip() + '\n' + FOOT
    (ROOT / p['file']).write_text(html, encoding='utf-8')
    print('built', p['file'])
