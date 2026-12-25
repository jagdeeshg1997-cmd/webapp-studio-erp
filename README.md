# Webapp Studio ERP

Leads, projects, billing and monthly services for Webapp Studio, in the studio's own brand (navy `#0B2A4A`, blue `#2F80ED`, Poppins, double-V logo).

Runs on **Cloudflare Workers** with a **D1** database. A single Worker serves both the React app and the `/api`.

## What's inside

| Area | What you can do |
|---|---|
| Dashboard | Money to collect, collected vs spent, monthly recurring revenue, pipeline, a 6-month money in vs out chart, renewals, follow-ups, project progress |
| Leads & Enquiries | Drag-and-drop pipeline (New → Contacted → Qualified → Proposal → Won / Lost), activity log, call / WhatsApp buttons, convert to client, create a quotation |
| Clients | Billed / received / balance, projects, documents, payments, subscriptions, client portal logins |
| Quotations, Sale Orders, Invoices | Editor with a live A4 preview that matches the Webapp Studio quotation, service catalogue picker, one-time and monthly sections, market price and "You save" columns, discount, optional GST (CGST+SGST or IGST), convert Quotation → Sale Order → Invoice |
| PDF & sharing | Download or print, or **Send the PDF itself** on WhatsApp (from your linked number) or by email (as an attachment). Send always opens a confirm window with the recipient and an editable message (greeting, number, amount, due date, payment details); nothing goes out until you press Send. Each document shows its send history |
| Payment In / Out | Receipts against invoices (partial payments supported) or advances; payments to vendors and freelancers; branded receipt PDF |
| Expenses | Categories, monthly filter, category breakdown, GST paid field |
| Subscriptions | Monthly services (Website SEO, GMB SEO…), next bill date, one-click "Bill", "Bill all due", optional daily auto-draft |
| Projects & Tasks | One page per project: workflow (Idea → Input → Concept → Build → Revisions → Final output → Delivery) with a Build checklist (Domain, Hosting, Design, Backend, Test), updates, transactions, purchases & expenses, and billing from quotation to follow-up. Gantt-style completion timeline (progress fill, completion markers, late tasks, today line), Kanban board, list |
| Settings | Business details, GST on/off, numbering, bank & UPI (adds a UPI QR to invoices), default terms, share message templates, **your own categories**, **custom fields** for any form, users & roles, client portal, demo data |
| Client portal | Clients with an active project sign in to see progress, timeline, documents and payments |

**Roles:** `admin` (everything), `staff` (everything except settings and users), `client` (portal only, own records).

**Numbering:** `WS-Q-2026-001`, `WS-SO-…`, `WS-INV-…`, `WS-RCT-…` (receipts), `WS-PAY-…`, `WS-EXP-…`. Restarts every financial year (April–March). Change the prefixes in Settings → Numbering.

**GST:** off by default (not registered yet). When you get your GSTIN, switch it on in Settings → GST & tax. Invoices then become TAX INVOICE with CGST+SGST for Tamil Nadu clients and IGST for other states.

**Demo data:** the setup screen can load sample clients, leads, projects, documents and payments. Every sample row is tagged, so Settings → Demo data → *Clear all demo data* removes only those and keeps anything you entered. The real **Josh Tech** quotation (WS-Q-2026-001, 10 December 2026) is created as real data and is never cleared.

## Deploy to Cloudflare at erp.webappstudio.in (dashboard, no terminal)

`wrangler.jsonc` already names the address `erp.webappstudio.in`. On the first deploy Cloudflare creates the D1 database, the DNS record and the certificate automatically.

1. Sign in at dash.cloudflare.com with the account that holds **webappstudio.in**.
2. Go to **Workers & Pages → Create → Import a repository**. Connect GitHub if asked and pick **webapp-studio-erp**.
3. On the set-up screen:
   - Project name: `webapp-studio-erp`
   - Build command: `npm run build`
   - Deploy command: `npx wrangler deploy && npx wrangler d1 migrations apply webapp-studio-erp --remote`
   - Leave the rest as is and press **Deploy**.
4. Optional, for email: open **Settings → Variables and Secrets** of the Worker and add the **Secret** `RESEND_API_KEY` (see *Email sending* below; you can add it later). Then redeploy the latest deployment so it takes effect.
5. Open **https://erp.webappstudio.in**, create your admin account and choose whether to load demo data.

From now on every push to `main` redeploys automatically.

If the deploy log says the migrations could not run (missing D1 permission), open **Storage & Databases → D1 → webapp-studio-erp → Console**, paste the contents of `migrations/0001_init.sql`, run it, then do the same with `migrations/0002_sending.sql`.

To use a different subdomain, change `erp.webappstudio.in` in `wrangler.jsonc` and push.

### From a terminal instead

```bash
npm install
npx wrangler login
npm run deploy      # builds, deploys (creates the database) and applies migrations
npx wrangler secret put RESEND_API_KEY
```

## Email sending (PDF attached)

Emails go through [Resend](https://resend.com) (free for up to 3,000 emails a month).

1. Create a Resend account, go to **Domains → Add domain**, enter `webappstudio.in` and let it add the DNS records to Cloudflare (or copy them into Cloudflare DNS yourself). Wait until it shows *Verified*.
2. **API Keys → Create API key** with *Sending access*. Copy it.
3. Add it to the Worker as the secret `RESEND_API_KEY` (step 4 above) and redeploy.
4. In the ERP, Settings → WhatsApp & Email: the From address must be on the verified domain, e.g. `billing@webappstudio.in`.

## WhatsApp and other apps (Share via app)

Every Send opens with **WhatsApp / other apps** selected. It shows the message (greeting, number, amount, due date, payment details) for you to edit, then opens your device's share menu with the PDF attached. Pick WhatsApp, WhatsApp Business, Gmail or any other app and choose the contact there. This works on phones and in Chrome or Edge on Windows and Mac. Where a browser can't open the share menu, the PDF downloads and the message is copied so you can attach and paste it.

## Calendar and reminders

**Calendar** holds everything promised to a client or lead: demos, meetings, call backs, quotations to send, deliveries. A call logged as *Meeting / demo booked* is added by itself, and lead follow-up dates show on it too.

Press **Turn on** on the Calendar page once on each phone or computer to get notifications there, even when the ERP is closed: before each commitment, 30 minutes after it if it is still open, and a summary at 8:30 AM with anything overdue. A Cloudflare cron runs every minute for this. No keys to set up: the server makes its own push key on first use. The push itself is empty, so client names never pass through Google or Apple.

## Daily backup to Google Drive

Every night at **2:00 AM IST** the ERP saves all its data to a folder called *Webapp Studio ERP Backups* in your Google Drive and keeps the last 30. There is no switch to remember: once Drive is connected it just runs. Settings → Backup shows the last backup, and has *Back up now*, *Download a backup now* and *Restore from a backup file*.

One-time setup (about 10 minutes):

1. Open [console.cloud.google.com](https://console.cloud.google.com), signed in with the Google account that should hold the backups. Create a project named `Webapp Studio ERP`.
2. **APIs & Services → Library**: search *Google Drive API* and press **Enable**.
3. **APIs & Services → OAuth consent screen** (Google Auth Platform): app name `Webapp Studio ERP`, your email as support and developer contact, audience **External**. Under **Data access** add the scope `.../auth/drive.file`. Then under **Audience** press **Publish app** (so the connection doesn't expire after 7 days; this scope needs no Google review).
4. **Clients → Create client**: type *Web application*, authorised redirect URI `https://erp.webappstudio.in/api/backup/google/callback`. Copy the Client ID and Client secret.
5. In Cloudflare, Worker **webapp-studio-erp → Settings → Variables and Secrets**, add two secrets: `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Redeploy.
6. In the ERP, **Settings → Backup → Connect Google Drive** and allow access. The first backup is made straight away.

The ERP can only see the files it creates in Drive, nothing else. Cloudflare D1 also keeps its own 30-day point-in-time history (Storage & Databases → D1 → webapp-studio-erp → Time Travel) as a second safety net.

## Run it on your computer

```bash
npm install
npm run db:migrate:local
npm run build
npx wrangler dev            # http://localhost:8787
```

For live reloading of the UI while you edit, run `npx wrangler dev` in one terminal and `npm run dev` in another, then open the Vite URL (it proxies `/api` to the Worker).

## Project layout

```
worker/        Cloudflare Worker (Hono): auth, API, project workflow, numbering, demo data, real seed data, sending
migrations/    D1 schema
shared/        Workflow stages and totals / GST / amount-in-words logic used by both the Worker and the browser
src/           React app (pages, components, A4 document sheet, PDF + sharing)
public/        Logo, icon, favicon
```

## Going live checklist

1. Settings → Business: check address, phone, email.
2. Settings → Bank & UPI: add your account and UPI ID (adds a scan-to-pay QR to invoices).
3. Services & Prices (sidebar): adjust your price list.
4. Settings → Demo data: **Clear all demo data**.
5. Add your running projects, clients and subscriptions.

## Security notes

- Passwords are hashed (PBKDF2). Sessions are stored as hashes, last 30 days, and are signed out when the password, role or active status changes.
- Login locks for 15 minutes after 5 wrong passwords for an email (or 20 from one network).
- The setup screen works only once, while there are no users.
- Every API write must come from the app's own site (cross-site requests are refused), and all pages send strict security headers (`public/_headers`).
- Public share links show only what is printed on the document: no internal notes or other links.
- Clearing demo data keeps any demo record that real work depends on (it becomes a normal record).

## Single-file HTML version

`npm run build:html` makes `dist-html/webapp-studio-erp.html`: the whole ERP in one file that opens in Chrome or Edge with a double-click, no server or internet needed. It runs the same server code inside the browser and saves its data in that browser only (not in the live database). Use it for demos or offline use. Clearing the browser's site data erases it, so download a backup from Settings → Backup first. Email sending and the Google Drive backup need the live site.
