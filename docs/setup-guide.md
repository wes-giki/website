# IKHTIRAH Registration – Setup, Deployment & Liaison Guide

Allow about 45 minutes. Use the **official WES Google account** for every step. All emails are
sent from this account, and it owns the Sheet and the receipts folder.

> **Use a Google Workspace account if you can.** A free Gmail account can send about **100 emails a
> day** from Apps Script; a Workspace account can send about **1,500**. Expect 600–800 emails for
> 200 participants, with busy days. If you must use free Gmail, emails over the limit are recorded
> as `Failed` in the **EmailLog** tab, and you can resend them the next day (see section 5).

---

## 1. Create the database (Google Sheet)

1. Go to [sheets.new](https://sheets.new) while signed in as the WES account. Name it **IKHTIRAH Registrations 2027**.
2. Open **Extensions → Apps Script**. Rename the project to **IKHTIRAH Registration API**.
3. Delete the default `Code.gs`. Then, for every file in `backend/apps-script/`:
   - click **+ → Script**, give it the same name without `.gs` (e.g. `Config`), and paste the file contents.
4. Show the manifest: **Project Settings (⚙) → tick "Show appsscript.json manifest file"**. Open
   `appsscript.json` in the editor and replace its contents with `backend/apps-script/appsscript.json`.
5. Save (Ctrl + S).

*Alternative for developers:* use [clasp](https://github.com/google/clasp) and run
`clasp push` from `backend/apps-script/`.

## 2. Run the setup

1. In the Apps Script editor, choose **setupDatabase** in the function dropdown and click **Run**.
2. Google asks for permissions. Click **Review permissions → choose the WES account → Advanced →
   Go to IKHTIRAH Registration API → Allow**. You see this warning because the script is your own and unpublished. One permission is "connect to an external service": the script uses it to check Google sign-in tokens.
3. Back in the Sheet, you'll see all the tabs: Registrations, Ambassadors, Settings and the rest.
4. Fill in the **Settings** tab:

| Key | What to enter |
| --- | --- |
| `REGISTRATION_DEADLINE` | e.g. `2027-01-15 23:59` (Pakistan time) |
| `PAYMENT_ACCOUNTS` | One line per account: `Bank | Account title | Account number/IBAN` |
| `WHATSAPP_LINK` | The IKHTIRAH WhatsApp community invite link |
| `LIAISON_EMAILS` | Liaison Heads' emails, comma-separated |
| `ADMIN_EMAILS` | Admins' emails, comma-separated |
| `REPLY_TO` | Where participants' replies should go |
| `STATUS_PAGE_URL` | Full URL of `my-status.html` on the live site |

5. Set the real fees in the **Modules** and **Transport** tabs. The fees there now are placeholders.
6. Run **setupDatabase** once more. It applies the sheet protections for the admins you just added and never overwrites data.
7. Run **installTriggers**. This switches on automatic payment verification.

## 3. Set up "Sign in with Google" (one-time, free)

Everyone signs in with Google before registering, so every email is real and belongs to the person.

1. Go to [console.cloud.google.com](https://console.cloud.google.com) with the WES account and create a
   project called **IKHTIRAH Registration**.
2. **APIs & Services → OAuth consent screen** (Google may call this "Google Auth Platform → Branding"):
   - User type **External**, app name **IKHTIRAH Registration – WES GIKI**, support email = WES email.
   - Scopes: add none. Sign-in only uses the basic `openid`, `email` and `profile`, so Google doesn't need to review the app.
   - **Publish the app** (status "In production"). If you leave it in "Testing", only the test users you list can sign in.
3. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type **Web application**, name **IKHTIRAH website**.
   - **Authorized JavaScript origins**: the live site, e.g. `https://wes.giki.edu.pk`. For local testing also add
     `http://localhost` and `http://localhost:8080`. Use origins only: no paths, no trailing slash.
   - Leave **Authorized redirect URIs** empty.
4. Copy the **Client ID** (ends with `.apps.googleusercontent.com`) and paste it in two places:
   - `GOOGLE_CLIENT_ID` in `js/wes-reg/config.js`
   - the `GOOGLE_CLIENT_ID` row of the **Settings** tab

The backend checks every request's Google token against this client ID, so both values must match.

## 4. Deploy the web app (the API)

1. In Apps Script: **Deploy → New deployment → ⚙ Select type → Web app**.
2. Description `v1`, **Execute as: Me**, **Who has access: Anyone**. Click **Deploy**.
3. Copy the **Web app URL** (ends with `/exec`).
4. Open `js/wes-reg/config.js` and paste it:
   ```js
   API_URL: 'https://script.google.com/macros/s/XXXX/exec',
   ```
   Also set `GOOGLE_CLIENT_ID` (section 3), `MAIN_SITE_URL` and `SUPPORT_EMAIL`.
5. Test it: open `<your URL>?action=config` in a browser. You should see JSON with the modules.

**Updating the backend later:** after editing code, use **Deploy → Manage deployments → ✏ Edit →
Version: New version → Deploy**. This keeps the same URL. Don't use "New deployment", which creates a new URL.

## 5. Share access with the team

| Person | Share the Sheet as | What they can do |
| --- | --- | --- |
| Admins (also listed in `ADMIN_EMAILS`) | Editor | Everything, including Settings and reversing a verified payment |
| Liaison Heads | Editor | Only the `PaymentStatus`, `RejectionReason` and `AdminNotes` columns; every other column and tab is protected |
| Others | Don't share | — |

Also share the **IKHTIRAH Payment Receipts** Drive folder (created by setup) with the Liaison
Heads as **Viewer**, so they can open receipts.

## 6. Liaison Heads: how to verify payments

You'll get an email for every new registration with a link to the receipt and the Sheet.

1. Open the **Registrations** tab and find the row by Registration ID (Ctrl + F).
2. Click the **ReceiptURL** and check the amount against **TotalPayable**, plus the date and transaction ID.
3. **To verify:** set **PaymentStatus** to `Verified`. The script then:
   - sets RegistrationStatus to `Confirmed`,
   - emails the participant her confirmation and the WhatsApp link,
   - updates the ambassador's referral count if she used a code,
   - writes the change to the **Log** tab.
4. **To reject:** first type the reason in **RejectionReason** (the participant will see it), then
   set **PaymentStatus** to `Rejected`. She gets an email and can upload a new receipt on the status
   page after signing in with the same Google account. When she does, the row goes back to `Pending` and you get a new alert.
5. You'll see a small pop-up in the bottom-right of the Sheet if a change is undone. For example, you
   tried to reject without a reason, or to change an already-verified payment. Only Admins can change a
   payment that is already Verified.

**Tips**
- Use **Data → Create a filter** to filter by module, status, transport or ambassador code.
- To export: **File → Download → Microsoft Excel**.
- **IKHTIRAH menu → Resend failed emails** resends anything marked `Failed` in EmailLog, e.g. after the daily email limit resets.
- **IKHTIRAH menu → Recalculate ambassador referrals** refreshes all referral counts. They are kept correct automatically; this is only a safety net.

## 7. Go-live checklist

- [ ] Real fees in **Modules** and **Transport**; `PAYMENT_ACCOUNTS` correct
- [ ] `LIAISON_EMAILS`, `ADMIN_EMAILS`, `WHATSAPP_LINK`, `STATUS_PAGE_URL`, `REGISTRATION_DEADLINE` filled
- [ ] `installTriggers` run once (Apps Script → Triggers shows `onRegistrationEdit`)
- [ ] `API_URL` and `GOOGLE_CLIENT_ID` set in `js/wes-reg/config.js`; `GOOGLE_CLIENT_ID` also in Settings; the demo-mode banner is gone
- [ ] OAuth consent screen published (In production); live domain added to Authorized JavaScript origins
- [ ] Signed in with Google on a phone and on a laptop; My status shows the test registration
- [ ] Test registration submitted from a phone; both emails received
- [ ] Test row verified and rejected; emails received; ambassador counts update
- [ ] Test rows deleted from Registrations, RegistrationModules, Log, EmailLog before launch
- [ ] Sheet shared with Liaison Heads; receipts folder shared as Viewer
