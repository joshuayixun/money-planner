# Money Tracker V2 — Cloud Sync Edition

This version adds Supabase email/password authentication, cloud database storage, row-level security and Realtime updates. The same account can be used on multiple devices; a record added on one device is stored in Supabase and loaded on the next login on another device.

## 1. Create your Supabase project
1. Create a project at https://supabase.com/.
2. Open **SQL Editor → New query**.
3. Copy all of `supabase-schema.sql` into the editor and run it.
4. Open **Project Settings → API** (or API Keys).
5. Copy the **Project URL** and the **anon/public key** (or publishable key). Never use the `service_role` or secret key in frontend code.

## 2. Configure the website
1. Open `config.js`.
2. Replace `PASTE_YOUR_SUPABASE_PROJECT_URL_HERE` with your Project URL.
3. Replace `PASTE_YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY_HERE` with your anon/public or publishable key.
4. Save the file.

## 3. Enable email authentication
In Supabase, open **Authentication → Providers → Email** and ensure Email is enabled.
- For a class/demo prototype, you may turn off email confirmation in Authentication settings to test immediately.
- For a real public service, keep email confirmation enabled and configure your site URL and redirect URLs in **Authentication → URL Configuration**. Add your GitHub Pages URL, e.g. `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

## 4. Publish on GitHub Pages
Upload these files to the repository root:
- `index.html`
- `style.css`
- `script.js`
- `config.js`
- `supabase-schema.sql`
- `README.md`

Then go to **Settings → Pages → Deploy from a branch → main → /(root) → Save**.

## 5. Test multi-device sync
1. Open the deployed GitHub Pages URL on your computer.
2. Create an account and log in.
3. Add an account (e.g. Maybank), then add an expense or income.
4. Open the same website on your phone or another browser.
5. Log in using the same email and password. Your cloud records should load.
6. Add a record on either device. If the other device is open, Realtime should refresh the data; otherwise it loads the latest data the next time it opens/logs in.

## Notes and limitations
- Data is stored in Supabase, not just the browser. LocalStorage is used only as a small browser cache.
- Row Level Security policies restrict each user to their own rows.
- The browser app must use only the anon/publishable key. Never expose a Supabase service-role/secret key.
- This is a prototype, not a bank integration. It does not connect to bank accounts or process payments.
- The app does not currently migrate old V1 LocalStorage records automatically. Export/backup your old records before switching. If you want to import existing records, migrate them after the cloud version is set up.
- Do not store card numbers, bank passwords, PINs, or other credentials in transaction notes.
- If you get a foreign-key error, create the account record first, then add transactions linked to it.


## Edit account balances
Open **Accounts**, click the pencil icon beside an account, and change its current balance. Existing transactions are retained; the app adjusts the account's opening balance so the displayed current balance matches the value you entered.
