"""
End-to-end check of the registration pages in DEMO MODE (API_URL empty).

  python -m http.server 8080          # from the project root, in one terminal
  python tests/e2e/demo_flow.py       # in another (needs: pip install playwright && playwright install chromium)

Screenshots are written to tests/e2e/screenshots/.
"""
import base64
import os
import sys
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get("BASE_URL", "http://localhost:8080")
OUT = os.path.join(os.path.dirname(__file__), "screenshots")
os.makedirs(OUT, exist_ok=True)

PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")
errors = []


def shot(page, name):
    page.screenshot(path=os.path.join(OUT, name + ".png"), full_page=True)


def sign_in(page, email):
    """Signs in through the demo sign-in form on whatever page is open."""
    if page.locator("[data-signout]").count():
        page.click("[data-signout]")
        page.wait_for_load_state()
    page.wait_for_selector("#demo-email")
    page.fill("#demo-email", email)
    page.click(".wes-demo-signin button")
    page.wait_for_selector(".wes-user-chip")


def next_step(page):
    page.click("[data-step]:not([hidden]) [data-next]")


with sync_playwright() as p:
    browser = p.chromium.launch()
    for label, viewport in [("desktop", {"width": 1366, "height": 900}), ("mobile", {"width": 390, "height": 844})]:
        ctx = browser.new_context(viewport=viewport)
        ctx.route("https://fonts.googleapis.com/**", lambda r: r.fulfill(status=200, content_type="text/css", body=""))
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and errors.append(f"{m.text}"))
        page.on("pageerror", lambda e: errors.append(str(e)))
        me = f"ayesha.{label}@gmail.com"
        cnic = "3520212345674" if label == "desktop" else "3520212345676"

        page.goto(f"{BASE}/register.html")
        page.wait_for_selector("#event-meta span")
        shot(page, f"{label}-01-landing")

        # ---- sign-in gate
        page.goto(f"{BASE}/register-participant.html")
        page.wait_for_selector(".wes-signin-card")
        shot(page, f"{label}-02-signin")
        sign_in(page, me)

        # ---- participant flow
        page.wait_for_selector("#participant-form")
        assert page.input_value("#email") == me
        assert page.get_attribute("#email", "readonly") is not None
        page.fill("#fullName", "")
        next_step(page)
        expect(page.locator("#fullName-err")).not_to_be_empty()
        page.fill("#fullName", "Ayesha Khan")
        page.fill("#whatsapp", "0300 1234567")
        page.fill("#cnic", "3520212345673")
        expect(page.locator("#cnic-err")).to_contain_text("female participants only")
        page.fill("#cnic", "")
        page.type("#cnic", cnic)
        page.fill("#city", "Lahore")
        page.fill("#institute", "UET Lahore")
        shot(page, f"{label}-03-details")
        next_step(page)

        page.wait_for_selector("#module-list .wes-choice")
        page.click("#mod-STARTUP_CONCEPT")
        page.click("#mod-IMPROMPTU_ENGLISH")
        next_step(page)
        expect(page.locator("[data-error-for='category_STARTUP_CONCEPT']")).not_to_be_empty()
        page.select_option("#cat-STARTUP_CONCEPT", "Health")
        expect(page.locator("#summary-total")).to_have_text("Rs. 2,300")
        next_step(page)

        page.click("#accommodation-Yes")
        page.click("#transport-ISLAMABAD")
        expect(page.locator("#summary-total")).to_have_text("Rs. 8,500")
        page.click("#accommodation-No")
        expect(page.locator("#summary-total")).to_have_text("Rs. 3,500")
        page.fill("#ambassadorCode", "demo2026")
        expect(page.locator("#code-status")).to_contain_text("Invalid", timeout=4000)
        page.fill("#ambassadorCode", "DEMO2026")
        expect(page.locator("#code-status")).to_contain_text("applied", timeout=4000)
        expect(page.locator("#summary-total")).to_have_text("Rs. 3,500")
        next_step(page)

        page.wait_for_selector("#review dt")
        expect(page.locator("#review")).to_contain_text(me)
        page.click("#submit-btn")
        expect(page.locator("[data-error-for='receipt']")).not_to_be_empty()
        page.set_input_files("input[name='receipt']", {"name": "receipt.png", "mimeType": "image/png", "buffer": PNG})
        page.wait_for_selector("[data-preview] .wes-file-preview")
        page.check("input[name='confirm']")
        page.click("#submit-btn")
        page.wait_for_selector("#success-modal[open]")
        assert page.inner_text("#success-id").startswith("IKH-")
        expect(page.locator("#success-email")).to_have_text(me)
        shot(page, f"{label}-04-success")

        # stays signed in: a brand-new tab opens without asking to sign in again
        tab2 = ctx.new_page()
        tab2.goto(f"{BASE}/my-status.html")
        tab2.wait_for_selector(".wes-user-chip")
        expect(tab2.locator(".wes-signin-card")).to_have_count(0)
        tab2.close()

        # same account can't register twice: the form is skipped and My status opens instead
        page.goto(f"{BASE}/register-participant.html")
        page.wait_for_url("**/my-status.html", timeout=6000)
        expect(page.locator("#app")).to_contain_text("already registered", timeout=4000)
        expect(page.locator("#participant-form")).to_have_count(0)
        page.goto(f"{BASE}/register.html")
        page.wait_for_url("**/my-status.html", timeout=6000)

        # my status shows the new registration without typing anything
        page.goto(f"{BASE}/my-status.html")
        expect(page.locator("#app")).to_contain_text("Payment verification in progress", timeout=4000)
        shot(page, f"{label}-05-my-status-pending")

        # ---- someone else can't use the demo ambassador's CNIC
        sign_in(page, f"intruder.{label}@gmail.com")
        page.goto(f"{BASE}/register-participant.html")
        page.wait_for_selector("#participant-form")
        page.type("#cnic", "1730112345674")
        expect(page.locator("#cnic-err")).to_contain_text("different Google account", timeout=4000)

        # ---- ambassador flow
        sign_in(page, f"sana.{label}@gmail.com")
        page.goto(f"{BASE}/register-ambassador.html")
        page.wait_for_selector("#ambassador-form")
        assert page.input_value("#email") == f"sana.{label}@gmail.com"
        page.fill("#fullName", "Sana Ali")
        page.fill("#whatsapp", "03111234567")
        page.type("#cnic", "1730112345678" if label == "desktop" else "1730112345670")
        page.fill("#city", "Peshawar")
        page.fill("#institute", "UET Peshawar")
        page.fill("#ambassadorCode", "DEMO2026")
        expect(page.locator("#code-status")).to_contain_text("Taken", timeout=4000)
        page.fill("#ambassadorCode", f"SANA{label.upper()}")
        expect(page.locator("#code-status")).to_contain_text("Available", timeout=4000)
        page.click("#submit-btn")
        page.wait_for_selector("#success-modal[open]")
        shot(page, f"{label}-06-ambassador-success")
        page.goto(f"{BASE}/register-ambassador.html")
        page.wait_for_url("**/my-status.html", timeout=6000)
        expect(page.locator("#app")).to_contain_text("already an ambassador", timeout=4000)
        page.goto(f"{BASE}/register.html")
        expect(page.locator("[data-path='ambassador']")).to_have_count(0, timeout=4000)
        expect(page.locator("[data-path='participant']")).to_contain_text("too")

        # ---- my status for seeded demo accounts
        page.goto(f"{BASE}/my-status.html")
        sign_in(page, "demo@wes.pk")
        page.wait_for_selector("#resubmit-form")
        shot(page, f"{label}-07-status-rejected")
        page.set_input_files("#resubmit-form input[name='receipt']", {"name": "r.png", "mimeType": "image/png", "buffer": PNG})
        page.click("#resubmit-form [type=submit]")
        expect(page.locator("#app")).to_contain_text("New receipt received", timeout=4000)

        sign_in(page, "confirmed@wes.pk")
        expect(page.locator("#app")).to_contain_text("WhatsApp", timeout=4000)

        sign_in(page, "nobody@wes.pk")
        expect(page.locator("#app")).to_contain_text("No registration found", timeout=4000)

        sign_in(page, "amb@wes.pk")
        expect(page.locator("#app")).to_contain_text("Verified referrals", timeout=4000)
        shot(page, f"{label}-08-status-ambassador")

        # ---- ambassador registering as participant gets discount (6 verified -> 50%)
        page.goto(f"{BASE}/register-participant.html")
        page.wait_for_selector("#participant-form")
        page.type("#cnic", "1730112345674")
        page.wait_for_timeout(1200)
        page.fill("#whatsapp", "03001112223"); page.fill("#city", "Topi"); page.fill("#institute", "GIKI")
        next_step(page)
        page.click("#mod-IMPROMPTU_URDU")
        next_step(page)
        page.click("#accommodation-No")
        page.click("#transport-PESHAWAR")
        expect(page.locator("#ambassador-notice")).to_contain_text("50%")
        expect(page.locator("#code-section")).to_be_hidden()
        expect(page.locator("#summary-total")).to_have_text("Rs. 900")
        shot(page, f"{label}-09-ambassador-discount")
        page.click("[data-signout]")
        page.wait_for_selector(".wes-signin-card")
        page.goto(f"{BASE}/my-status.html")
        page.wait_for_selector(".wes-signin-card")

        # Old backend (no 'login' action): sign-in must still work using the Google token itself
        page.evaluate("localStorage.setItem('wes-reg-mock-old-backend', '1')")
        page.goto(f"{BASE}/my-status.html")
        sign_in(page, "confirmed@wes.pk")
        expect(page.locator("#app")).to_contain_text("WhatsApp", timeout=4000)
        assert page.evaluate("JSON.parse(localStorage.getItem('wes-reg-session')).kind") == "google"
        page.click("[data-signout]")
        page.wait_for_selector(".wes-signin-card")
        page.evaluate("localStorage.removeItem('wes-reg-mock-old-backend')")
        ctx.close()
    browser.close()

if errors:
    print("Console errors:\n  " + "\n  ".join(errors))
    sys.exit(1)
print("E2E demo flow passed on desktop and mobile. Screenshots in", OUT)
