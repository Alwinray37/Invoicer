# Invoicer — Invoice & Hours Tracker

A small CRM for freelancers: clients, jobs, estimates, work hours, invoices and payments in one place.

---

## Tech Stack

| Layer       | Technology                          |
|-------------|-------------------------------------|
| Frontend    | React 18 + Vite                     |
| Styling     | Tailwind CSS                        |
| Routing     | React Router v7                     |
| Auth        | Clerk                               |
| Backend + DB| Convex                              |
| PDF         | jsPDF + jspdf-autotable (in-browser)|
| Email       | Resend (optional)                   |
| Animation   | Motion                              |
| Browser tests | Playwright                        |

---

## Project Structure

```
convex/                       # Backend: everything here runs on Convex
├── schema.ts                 # Tables and indexes
├── convex.config.ts          # Environment variables the backend can use
├── auth.config.ts            # Trusts sign-in tokens from Clerk
├── account.ts                # The one query behind every list, and settings
├── clients.ts, jobs.ts, workItems.ts, todos.ts, notes.ts
├── estimates.ts, invoices.ts, payments.ts
├── share.ts                  # Private links that clients open without signing in
├── admin.ts                  # The admin page: accounts, invitations, counts
├── email.ts, outbox.ts       # Sending email, its limits and its record
├── reminders.ts, crons.ts    # Daily reminders for due invoices
├── brand.ts                  # Each account's colors, fonts, logo and template
├── push.ts, pushSend.ts      # Notifications on phones and computers
├── importSupabase.ts         # One-time import from the old database
├── *.test.ts                 # Backend tests
└── lib/                      # Ownership checks, totals, validation, email layout
scripts/
├── import-supabase.mjs       # Reads Supabase and runs the import
└── push-keys.mjs             # Turns on notifications for a deployment
e2e/                          # Browser tests, and the stand-ins they run against
public/
├── sw.js                     # Runs in the background: notifications, opening offline
├── manifest.webmanifest      # What makes it installable
└── fonts/, icons/
docs/
└── clerk-code-email.html     # Sign-in code email, to paste into Clerk
src/
├── main.jsx, App.jsx         # App entry, routes, auth guard
├── components/               # Layout, forms, and the pieces pages share
├── pages/                    # One file per screen
└── lib/                      # Dates, money, statuses, PDFs, starter emails
```

---

## Setup Instructions

### 1. Install dependencies

```bash
npm install
```

### 2. Set up Clerk (free)

1. Create an application at [dashboard.clerk.com](https://dashboard.clerk.com)
2. Turn on the **Convex** integration for it
3. From **API keys**, copy the **Publishable key** and the **Frontend API URL**

### 3. Set up Convex (free)

```bash
npx convex dev
```

This signs you in, creates the project, and writes `VITE_CONVEX_URL` to
`.env.local`. The first push stops and asks for `CLERK_JWT_ISSUER_DOMAIN`. Set it
to your Clerk Frontend API URL, then run `npx convex dev` again:

```bash
npx convex env set CLERK_JWT_ISSUER_DOMAIN https://your-app.clerk.accounts.dev
```

### 4. Add your Clerk key

Add this line to `.env.local`:

```
VITE_CLERK_PUBLISHABLE_KEY=pk_test_your-key
```

### 5. Run the app

Keep `npx convex dev` running in one terminal, and in another:

```bash
npm run dev
```

Visit `http://localhost:5174`

### 6. Send email from the app (optional)

Without this, "Send" makes a private link and opens your own mail app, and
automatic reminders stay off. To send from Invoicer, verify a domain at
[resend.com](https://resend.com) and set these on Convex (add `--prod` for
production):

```bash
npx convex env set RESEND_API_KEY            # asks for the key
npx convex env set EMAIL_FROM invoices@your-domain.com
npx convex env set EMAIL_ACCOUNTS user_...   # Clerk user ids that may send
npx convex env set APP_URL https://your-site.example/Invoicer
```

Having an account is not enough to send: only the ones in `EMAIL_ACCOUNTS` can. Each is
limited to 50 emails a day, and the app to 300. `APP_URL` is where links in emails
point, without a slash at the end.

### 7. Notifications (optional)

```bash
npm run push:setup              # development
npm run push:setup -- --prod    # the live site
```

This makes a key pair and sets it on Convex, once. Then each person turns
notifications on in **Settings > App and alerts**, for each of their devices. On an
iPhone or iPad, Invoicer has to be on the Home Screen first (Share > Add to Home
Screen), because Apple only allows notifications from there. Set `APP_URL` too
(step 6) if the site isn't at the address in `convex/lib/share.ts`.

People can be told when a client first opens an invoice or estimate, and each
morning (17:00 UTC) what needs doing that day.

### 8. Sign-in settings in Clerk

- Sign-up is **invite-only**. To let someone in, use **Invite someone** on the
  admin page (below). The link opens the sign-up page on the site. You can also
  invite from **Users > Invitations** in the Clerk dashboard.
- To open sign-up to everyone later, set the access mode to **Open** and bring back
  `signUpIfMissing` in `src/pages/AuthPage.jsx`. Clerk refuses it while sign-up is
  invite-only.
- **Email code** and **Google** must be on, and **password** should not be required.
  The sign-in page has no password box, so a required one only makes invited people
  choose a password they never use here.
- To use the matching code email, paste `docs/clerk-code-email.html` into
  Clerk's verification code template. Custom templates need a paid Clerk plan on a
  live key and are free on a development key.

The privacy policy and terms are in `src/pages/LegalPage.jsx`. Update them in the
same change whenever the app stores something new or sends data to another service.

### 9. Turn on the admin page

`/admin` lists accounts and lets you invite, suspend or delete them. Only the
accounts you name can open it, with their normal sign-in. Copy your user ID
(**Users**) and secret key (**API keys**) from Clerk, then set both on Convex:

```bash
npx convex env set ADMIN_ACCOUNTS user_... --prod   # commas between several
npx convex env set CLERK_SECRET_KEY --prod          # asks for the key
```

Without `--prod` they are set for development. Never put the secret key in `.env`
or in GitHub: it can change any account.

An admin never gets what people save: the server only returns account details,
open invitations and email counts, and a test checks that. It doesn't stop someone
with access to the Convex dashboard, who can read the whole database.

Suspend people here, not in the Clerk dashboard. Both block sign-in, but only this
page also stops their automatic emails and notifications.

Deleting an account also erases its records. A new table has to be added to
`convex/lib/erase.ts`, and a test fails until it is.

### 10. Bring over old Supabase data (optional)

Sign in to the new app once so Clerk creates your user. Then, with the old
Supabase values still in `.env`:

```bash
npm run import:supabase
```

It asks for your old login and your Clerk user ID, saves a backup to
`supabase-export.json`, and copies everything. It only reads from Supabase, and it
refuses to run if your new account already has jobs. Add `-- --prod` to import
into production.

### Checks

```bash
npm test            # backend, sign-in, totals and PDF tests
npm run typecheck
npm run e2e         # browser tests on a phone and a computer screen
npm audit           # known security problems in packages
```

The browser tests need Chromium once: `npx playwright install chromium`. They run
the real pages and the real backend functions in memory, with made-up data, so
they need no accounts or keys. Only signing in, and the browser makers' servers
that carry notifications, are replaced.

Every pull request runs all of these and a build.

### Backups

Convex keeps a manual backup for 7 days (dashboard > Settings > Backups).
Scheduled backups need a paid Convex plan. For a copy you keep yourself:

```bash
npx convex export --prod --path ~/Downloads
```

---

## Deploying

Pushing to `main` runs the tests, deploys the backend to Convex production, and
publishes the site to GitHub Pages. It needs these GitHub Actions secrets:

| Secret | Where it comes from |
|---|---|
| `CONVEX_DEPLOY_KEY` | Convex dashboard > production deployment > Settings |
| `VITE_CLERK_PUBLISHABLE_KEY` | Clerk dashboard > API keys |

Also set `CLERK_JWT_ISSUER_DOMAIN` on the **production** Convex deployment. It is
separate from the one in development.

---

## User Flow

1. **Add a job** and who it's for. It starts as a lead, or active if work has begun.
2. **Send an estimate** if they want a price first. When they accept, the job
   becomes active at that price, with a draft invoice for half if you like.
3. **Log work** as you do it. Hours are priced at the job's rate.
4. **Bill it.** Today shows what is ready to bill. A new invoice includes all of a
   job's unbilled work, and stays a draft until you send it.
5. **Send it** with a private link the client can open without an account.
6. **Log payments** as they arrive, in full or in part, and send reminders for the rest.

---

## Themes and invoice templates

**Settings > Look** changes the colors, fonts, corners and logo of the whole app
for that account, and the invoice template (Banner, Classic, Minimal, Bold or
Sidebar). Clients see the same look on private links, PDFs and emails.

- `convex/lib/look.ts` has the fonts, the templates and the rules that keep text
  readable whatever colors someone picks. The app, PDFs and emails all use it.
- A template is drawn twice: `src/components/Paper.jsx` for screens and
  `src/lib/generatePDF.js` for PDFs. To add one, add it to all three files.
- To add a font, put its `.woff2` and `.ttf` files in `public/fonts/` and list it in
  `src/fonts.css` and `look.ts`.

---

## Data Model

The main records are described below. `convex/schema.ts` has every field. Every document also gets an `_id`
and a `_creationTime` from Convex. Dates are `YYYY-MM-DD` strings, and optional
text is saved as an empty string.

```
Clerk user
├── settings                  one row: business details, defaults, reminders, look
├── devices                   where notifications go
├── clients
├── todos                     on a job, or on their own
├── activity                  notes, and what was sent, opened or paid
├── emails                    every email the app tried to send
└── jobs                      linked to a client
    ├── work_items
    ├── estimates
    └── invoices
        └── payments
```

Fields added after the first version are optional, so older and imported records
keep working. When the app opens, `account.prepare` gives jobs without a client
record one, matched by name.

### User

Clerk manages users, so there is no users table. Each job stores its owner's Clerk
identity in `owner`. Every backend function checks it, which keeps users to their
own jobs and the work items, invoices, and payments under them.

### Job

A job is the top-level workspace for a client engagement. It defines the
client information and the billing rules used to calculate work-item and
invoice amounts.

| Field | Type | Description |
|---|---|---|
| `owner` | string | Clerk identity of the user who owns the job. |
| `name` | string | Job or project name. Required. |
| `client_id` | id | The job's client. The `client_*` fields below are a copy of it. |
| `status` | string | `lead`, `quoted`, `active`, `done` or `archived`. Missing means `active`. |
| `due_date`, `done_date` | string | Optional. |
| `estimate_amount`, `estimate_hours` | number | The agreed price and hours. Optional. |
| `client_name` | string | Client or company name. Optional. |
| `client_email` | string | Client contact email. Optional. |
| `client_address` | string | Client billing address. Optional. |
| `billing_type` | string | `hourly` or `flat`. Defaults to `hourly`. |
| `hourly_rate` | number | Hourly rate, or the flat-fee price when `billing_type` is `flat`. Defaults to `0`. |
| `currency` | string | Currency code such as `USD`, `EUR`, or `GBP`. Defaults to `USD`. |

For hourly jobs, an item's amount is calculated as `hours × hourly_rate`.
Flat-fee jobs use the item's amount directly, allowing multiple separately
described items to make up one invoice.

### Work Item

A work item is one billable entry in a job's work log. It can represent hours
worked or a manually priced item for a flat-fee job.

| Field | Type | Description |
|---|---|---|
| `job_id` | id | Parent job. |
| `description` | string | What was done. Required. |
| `date` | string | Date the work or charge applies to. Required. |
| `hours` | number | Number of hours. Defaults to `0`; flat-fee items may use `0`. |
| `amount` | number | Billable amount. For hourly work this is normally calculated from the job rate. |
| `rate` | number | Hourly rate `amount` came from. Missing on typed amounts and older items. |
| `invoice_id` | id or null | Invoice containing the item; `null` until invoiced. |

Creating an invoice sets `invoice_id` on its selected work items. Voiding an
invoice clears it, so those items can be invoiced again. Editing an item that is
on an invoice keeps its original rate, even if the job's rate has changed since.

### Invoice

An invoice groups selected work items, records the amount owed, and provides
the information needed to generate a PDF invoice.

| Field | Type | Description |
|---|---|---|
| `job_id` | id | Parent job. |
| `invoice_number` | string | Human-readable invoice number. Required. |
| `issued_date` | string | Date the invoice was issued. Required. |
| `due_date` | string | Payment due date. Optional. |
| `total_hours` | number | Total hours from its work items; `null` for flat-fee invoices. |
| `total_amount` | number | Total amount due. |
| `status` | string | `draft`, `unpaid`, `partial`, `paid`, or `void`. |
| `share_token` | string | The secret in the client's private link. Missing until one is made. |
| `sent_at` | number | When it was last sent. |
| `notes` | string | Additional invoice or payment-term notes. Optional. |
| `payable_to` | string | Name or business that should receive payment. |
| `payable_details` | string | Payment instructions, such as bank or account details. Optional. |
| `voided_items` | list | Copy of the line items, saved when the invoice is voided. |

An invoice must contain at least one work item. Its totals are calculated
from the selected items when it is created and recalculated when an invoiced
item is edited.

### Payment

A payment records money received against an invoice. An invoice can have
multiple payments, which supports partial payments.

| Field | Type | Description |
|---|---|---|
| `invoice_id` | id | Invoice receiving the payment. |
| `amount` | number | Payment amount. Required and greater than zero in the UI. |
| `date` | string | Date payment was received. Required. |
| `note` | string | Optional payment note or reference. |

The invoice status is derived from the sum of its payments:

- `unpaid`: no payment has been recorded.
- `partial`: payments exist, but their total is less than `total_amount`.
- `paid`: payments meet or exceed `total_amount`.
- `void`: the invoice was cancelled; it cannot accept new payments.

### Relationships and security

- One user can own many jobs.
- One job can contain many work items and many invoices.
- One invoice can contain many work items and many payments.
- A work item belongs to one job and is linked to at most one invoice.
- Two functions work without signing in: `share.get` and `share.opened`. They need
  the secret from a private link and only return what is printed on that invoice
  or estimate.
- The checks in `convex/lib/access.ts` scope all reads and writes to the
  signed-in user's jobs and their related records.

---

## Extending the App

Ideas for next steps:
- **Recurring jobs / retainer** billing
- **Export CSV** of all work items
- **Dark mode** toggle
- **Online card payments** from the private link
- **Multiple rates** per job (different task types)
