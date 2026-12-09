# Ghar Ka Khana — Website (runs on your computer)

This runs the actual website in a normal browser tab on your own
computer — not inside Claude's chat preview — so it can talk to your
backend at http://localhost:4000.

## Setup (one time)

1. Open VS Code, File → Open Folder, select this `website` folder.
2. Open the built-in Terminal (Terminal → New Terminal).
3. Run:
   ```
   npm install
   ```

## Running it

Every time you want to view the site:

1. Make sure your **backend** is running first, in its own Terminal
   window (`cd ~/Desktop/Backened && npm start`) — otherwise you'll
   just see demo data again, which is fine too.
2. In this project's Terminal, run:
   ```
   npm run dev
   ```
3. It will print something like:
   ```
   Local:   http://localhost:5173/
   ```
4. Open that link in your browser (Cmd+click it, or copy-paste it).

You now have two Terminal windows open at once — one running the
backend (port 4000), one running the website (port 5173) — and a
normal browser tab showing the real site talking to your real
database.

To stop either one, click into its Terminal and press `Ctrl + C`.

## Making changes

Any time you (or I) edit `src/App.jsx`, just save the file — the
site in your browser updates automatically, no restart needed.

The [profile district list](src/india-districts.json) uses the English names
from India’s [Local Government Directory](https://lgdirectory.gov.in/),
using the [8 December 2026 CSV snapshot](https://github.com/ramSeraph/opendata/releases/tag/lgd-latest).
Districts are grouped by the LGD state code.

## Email code and password login

Users can choose **Email code** or **Password** when logging in or signing up.
Existing users with a password can keep using it. When email confirmations
are enabled, new password accounts verify their email with a code at signup.

Before deploying, open **Authentication → Email Templates**
in the Supabase project. Update **Magic Link** and **Confirm signup** so the
email body displays `{{ .Token }}`. For example, use
`<p>Your Ghar Ka Khana code is <strong>{{ .Token }}</strong>.</p>`.
The login form verifies that code on the site. Supabase sends the Confirm
signup template for addresses that still need confirmation.

For delivery to customers and cooks, configure a custom SMTP sender in
Supabase Auth. Supabase's default sender only delivers to project team
addresses. After configuring email delivery, verify signup and returning-user
login with an inbox you control.

[Supabase email OTP setup](https://supabase.com/docs/guides/auth/auth-email-passwordless) · [Custom SMTP setup](https://supabase.com/docs/guides/auth/auth-smtp)

## Google sign-in

1. In Google Cloud, configure the OAuth consent screen and create a **Web application** OAuth client. Add the callback URL shown in Supabase's Google provider settings as an authorized redirect URI. For this project it is `https://cblvlwvrtvhgjhgpnbvz.supabase.co/auth/v1/callback`.
2. In Supabase, open **Authentication → Sign In / Providers → Google**. Enable Google and enter the OAuth client ID and secret there.
3. Under **Authentication → URL Configuration**, set the Site URL to `https://gharka-khana.in`. To test from another host, add `/?google-sign-in=*` on that exact origin to the **Redirect URLs** allowlist. For example, `http://localhost:5173/?google-sign-in=*` allows local testing.
4. Open the site and select **Continue with Google**. Verify that a new user can sign up and a returning user reaches their existing profile. Test the cook role by selecting **Sign up → A home cook** before continuing with Google.

[Google OAuth setup for Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [Supabase redirect URLs](https://supabase.com/docs/guides/auth/redirect-urls)

## Account deletion

Apply [the account deletion migration](supabase/migrations/20261205000000_delete_my_account.sql)
to the project's Supabase database before releasing the frontend. You can
run the migration in Supabase's SQL Editor with a database administrator account.

On a staging database with the production schema, test **Edit profile → Delete
my account** with disposable customer and cook accounts. Verify that deletion
removes the Auth user, original profile, cook listing, and payout details.
Requests, messages, arrangements, reviews, and complaints linked to the original
profile stay in place and point to a new profile labeled **Deleted account**.
The replacement contains only the role and the generic display name, with no Auth
account. Existing text and payment history are retained. If another constraint
blocks the operation, the entire transaction rolls back. Use a disposable account
with history to verify the result before deploying the frontend.
