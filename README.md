# WES GIKI website (master copy)

The Women Engineering Society, GIKI website **including IKHTIRAH’27 registration**.
Plain HTML/CSS/JS with no build step. Every CSS class starts with `wes-`; colours are CSS
variables at the top of `css/wes-shared.css`. Registration uses a Google Apps Script backend
with Google Sheets as the database.

## Run on Windows (VS Code)
1. File > Open Folder, choose this folder.
2. Install the "Live Server" extension, right-click `index.html`, then "Open with Live Server".
   The registration pages use JavaScript modules, so they need Live Server (or `python -m http.server 8080`);
   double-clicking those files will not work.

## Pages
| Page | What it is |
| --- | --- |
| `index.html` | Home: hero slider, "Sign up for IKHTIRAH’27" strip, news, Our Memories |
| `about.html` | About, core council |
| `past-events.html` | Events (tickets with photo viewer) |
| `alumni.html` | Alumni cards |
| `contact.html` | Contact form (opens Gmail / email app) |
| `register.html` | **IKHTIRAH’27 registration**: participant or ambassador |
| `register-participant.html` | 4-step participant form with live fee summary |
| `register-ambassador.html` | Ambassador form (referral code) |
| `my-status.html` | Signed-in person's registration, payment status, receipt re-upload, referrals |
| `login.html` | Only forwards old links to `register.html` (the old Login page was replaced by Sign in with Google) |

The header is the same on every page: Home, About, Events, Alumni, Contact Us and a crimson
**Sign in for IKHTIRAH’27** button that opens `register.html`. The footer's Join column links to
registration and My status.

**Changing the header or footer:** they are repeated in every page. Edit the five main pages by hand,
and for the four registration pages edit `HEAD` / `FOOT` in `tools/build_pages.py`, then run
`python tools/build_pages.py`.

## Files
```
css/wes-shared.css      colours, header, footer, buttons, page banners (every page)
css/wes-type.css        type scale, loaded last on every page
css/wes-home.css        Home · css/wes-memories.css + js/wes-memories.js: Our Memories bubbles
css/wes-past.css        Events tickets (+ js/wes-past.js viewer)
css/wes-about.css       About · css/wes-alumni.css: Alumni · css/wes-contact.css + js/wes-contact.js: Contact
css/wes-register.css    the four registration pages
js/wes-nav.js           mobile menu (every page)
js/wes-montage.js       home photo slider · js/wes-gallery.js: full-photo viewer
js/wes-reg/             registration scripts (config.js holds API_URL and GOOGLE_CLIENT_ID)
assets/images/          logo (official, unmodified), hero pattern, events, past, team, alumni, gallery, news
backend/                Google Apps Script backend (backend/apps-script-single/Code.gs = one file to paste)
docs/                   database-schema.md, setup-guide.md (deploying the backend, Liaison Heads guide)
tools/fit_photos.py     resizes photos (see HANDOFF.md) · tools/build_pages.py: rebuilds registration pages
tests/                  backend, fee-parity and browser tests for registration
```

## Registration features

- **Sign in with Google** before any form, and stay signed in for 30 days (or until Sign out) across tabs and browser restarts. The email comes from the verified Google account and is locked; the backend checks the session on every request
- **Participant registration** in 4 steps: details → modules (1–5, with category for startup modules) →
  room type (shared included, or separate room + bathroom for Rs. 5,000), transport and ambassador code → review, payment details and receipt upload
- **Live fee breakdown** in the browser, recalculated and saved by the backend
- **Female-only eligibility** using the event's CNIC rule (even last digit), checked in the browser and on the server
- **Ambassador registration** with a unique, case-sensitive code
- **Ambassador discount** (50% / 75% / 100% at 5 / 10 / 16 verified referrals) applied to her total fee when she registers as a participant
- **My status** page: after sign-in, participants see their own registration and re-upload a rejected receipt; ambassadors see referral counts. Nobody can view another person's status
- **Payment verification from the Sheet**: a dropdown triggers emails, referral counting and an audit log
- Duplicate protection (CNIC, email, code), write locking, formula-injection protection, receipt file-type checks, honeypot anti-spam
- **Demo mode**: with no backend configured, the site runs on a fake in-browser API so it can be designed and tested immediately


## Common edits
- Header bar colour: `--wes-header-bg` in css/wes-shared.css (currently #E1C2CF, soft pink).
- Other colours: the other `--wes-*` variables in the same block.
- Home photo slider: speed in `js/wes-montage.js` (`DELAY`, in milliseconds; 3000 = 3 seconds); how many photos show at once (4 on laptops, 1 on phones), the hero shape and overlay strength in the last block of `css/wes-home.css`.
- Core team (About): cards in about.html, photos in assets/images/team/<first-last>.jpg (520 x 493). Hero line pattern: assets/images/wes-hero-pattern.svg.

## Registration: tests and deployment
```bash
npm test                          # backend tests + fee parity (Node 18+)
python tests/e2e/demo_flow.py     # browser test (server must be running on :8080;
                                  # needs: pip install playwright && playwright install chromium)
```

### Deploying the backend

Follow **[docs/setup-guide.md](docs/setup-guide.md)**. In short:
1. Create the Sheet, paste `backend/apps-script/` into Extensions → Apps Script, then run `setupDatabase` and `installTriggers`.
2. Create a Google OAuth client ID for Sign in with Google and put it in `config.js` and the Settings tab.
3. Deploy as a web app (Execute as: Me, Access: Anyone) and paste the URL into `js/wes-reg/config.js`.
4. Upload this folder to the website host, next to the main site. If needed, rename paths so that
   so the four `register*.html` / `my-status.html` pages sit next to the main site's pages.

**After a change:** website files (`.html`, `.css`, `js/`) only need a refresh. Backend changes
(`backend/`) need the new `Code.gs` pasted into Apps Script and **Deploy → Manage deployments →
✏ Edit → New version** (keeps the same URL). Content in the Sheet (fees, modules, settings, email
texts) applies immediately.
