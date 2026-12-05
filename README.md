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
