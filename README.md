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
| PDF & sharing | Download PDF, print, or Send by WhatsApp / email. Send always opens a confirm dialog with the recipient and message; nothing goes out until you press Send. Clients get a link where they can view and download the document |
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

## Deploy to Cloudflare (one time)

You need Node 20+ and your Cloudflare account (the one that hosts webappstudio.in).

```bash
git clone https://github.com/jagdeeshg1997-cmd/webapp-studio-erp
cd webapp-studio-erp
npm install
npx wrangler login
npx wrangler d1 create webapp-studio-erp
```

Copy the `database_id` that the last command prints into `wrangler.jsonc` (replace `REPLACE_WITH_YOUR_D1_DATABASE_ID`). Then:

```bash
npm run db:migrate:remote   # creates the tables
npm run deploy              # builds the app and deploys the Worker
```

### Put it on a subdomain

In `wrangler.jsonc`, uncomment the `routes` line and set your subdomain, for example:

```jsonc
"routes": [{ "pattern": "erp.webappstudio.in", "custom_domain": true }],
```

Run `npm run deploy` again. Cloudflare creates the DNS record and certificate for you. (Or, in the Cloudflare dashboard: Workers & Pages → webapp-studio-erp → Settings → Domains & Routes → Add → Custom domain.)

Open the subdomain, create your admin account, and choose whether to load demo data.

### Optional: deploy on every push

In the Cloudflare dashboard, open Workers & Pages → webapp-studio-erp → Settings → Build, connect this GitHub repository, and set the build command to `npm run build` and the deploy command to `npx wrangler deploy`. Each push to `main` then redeploys.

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
worker/        Cloudflare Worker (Hono): auth, API, numbering, demo data, real seed data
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
