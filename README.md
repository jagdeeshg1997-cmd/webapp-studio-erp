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
| Projects & Tasks | Gantt-style completion timeline (progress fill, completion markers, late tasks, today line), Kanban board, list |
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
4. When the deploy finishes, open **Settings → Variables and Secrets** of the Worker and add two **Secrets**:
   - `WA_BRIDGE_TOKEN`: any long random text (30+ letters and numbers). The WhatsApp helper uses the same value.
   - `RESEND_API_KEY`: see *Email sending* below (you can add it later).
   Then go to **Deployments** and press **Retry / Redeploy** on the latest one so the secrets take effect.
5. Open **https://erp.webappstudio.in**, create your admin account and choose whether to load demo data.

From now on every push to `main` redeploys automatically.

If the deploy log says the migrations could not run (missing D1 permission), open **Storage & Databases → D1 → webapp-studio-erp → Console**, paste the contents of `migrations/0001_init.sql`, run it, then do the same with `migrations/0002_sending.sql`.

To use a different subdomain, change `erp.webappstudio.in` in `wrangler.jsonc` and push.

### From a terminal instead

```bash
npm install
npx wrangler login
npm run deploy      # builds, deploys (creates the database) and applies migrations
npx wrangler secret put WA_BRIDGE_TOKEN
npx wrangler secret put RESEND_API_KEY
```

## Email sending (PDF attached)

Emails go through [Resend](https://resend.com) (free for up to 3,000 emails a month).

1. Create a Resend account, go to **Domains → Add domain**, enter `webappstudio.in` and let it add the DNS records to Cloudflare (or copy them into Cloudflare DNS yourself). Wait until it shows *Verified*.
2. **API Keys → Create API key** with *Sending access*. Copy it.
3. Add it to the Worker as the secret `RESEND_API_KEY` (step 4 above) and redeploy.
4. In the ERP, Settings → WhatsApp & Email: the From address must be on the verified domain, e.g. `billing@webappstudio.in`.

## WhatsApp sending (PDF attached, from your own number)

Cloudflare cannot keep a WhatsApp session open, so a small helper runs on your laptop. It links to your WhatsApp like WhatsApp Web, picks up the PDFs you send from the ERP and delivers them with your message. If the laptop is off, messages wait in the ERP and go out when it starts again.

1. Copy the `bridge` folder to the laptop (or use the ready zip with everything installed).
2. Copy `config.example.json` to `config.json` and fill in `erp_url` (`https://erp.webappstudio.in`) and `token` (the same `WA_BRIDGE_TOKEN`).
3. Double-click **Start WhatsApp Helper.bat** (it needs Node.js LTS from nodejs.org).
4. In the ERP click the WhatsApp badge at the top (or Settings → WhatsApp & Email) and scan the QR code from the studio phone: WhatsApp → Linked devices → Link a device.

The badge turns green when linked. Every Send shows the message (greeting, number, amount, due date, payment details) for you to edit before it goes, and each document lists what was sent, when, and whether it was delivered. Send only bills, quotations and receipts from this number.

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
worker/        Cloudflare Worker (Hono): auth, API, numbering, demo data, real seed data, sending
bridge/        WhatsApp helper that runs on your laptop
migrations/    D1 schema
shared/        Totals / GST / amount-in-words logic used by both the Worker and the browser
src/           React app (pages, components, A4 document sheet, PDF + sharing)
public/        Logo, icon, favicon
```

## Going live checklist

1. Settings → Business: check address, phone, email.
2. Settings → Bank & UPI: add your account and UPI ID (adds a scan-to-pay QR to invoices).
3. Services & Prices (sidebar): adjust your price list.
4. Settings → Demo data: **Clear all demo data**.
5. Add your running projects, clients and subscriptions.
