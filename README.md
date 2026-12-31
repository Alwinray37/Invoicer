# Invoicer — Invoice & Hours Tracker

A clean, minimal web app for freelancers to track work hours per job and generate PDF invoices.

---

## Tech Stack

| Layer       | Technology                          |
|-------------|-------------------------------------|
| Frontend    | React 18 + Vite                     |
| Styling     | Tailwind CSS                        |
| Routing     | React Router v6                     |
| Auth        | Clerk                               |
| Backend + DB| Convex                              |
| PDF         | jsPDF + jspdf-autotable (in-browser)|

---

## Project Structure

```
convex/                       # Backend: everything here runs on Convex
├── schema.ts                 # Tables and indexes
├── auth.config.ts            # Trusts sign-in tokens from Clerk
├── jobs.ts                   # Job list, dashboard query, job settings
├── workItems.ts              # Add, edit, delete work items
├── invoices.ts               # Invoice page query, create, void
├── payments.ts               # Add and edit payments
├── importSupabase.ts         # One-time import from the old database
├── invoicer.test.ts          # Backend tests
└── lib/
    ├── access.ts             # Ownership checks used by every function
    └── billing.ts            # Totals, rounding, status, validation
scripts/
└── import-supabase.mjs       # Reads Supabase and runs the import
src/
├── lib/
│   ├── convex.js             # Convex client + error messages
│   ├── dates.js              # Shows saved dates without shifting the day
│   ├── generatePDF.js        # PDF invoice generation logic
│   └── totals.js             # Job totals and invoice balance
├── components/
│   └── ErrorBoundary.jsx     # Shown instead of a blank page after a crash
├── pages/
│   ├── AuthPage.jsx          # Clerk sign in / sign up
│   ├── JobsPage.jsx          # Job listing + create job
│   ├── JobDashboard.jsx      # Work log + invoice list for a job
│   ├── InvoicePage.jsx       # Invoice detail + payments + PDF export
│   └── NotFound.jsx          # Missing job or invoice
└── main.jsx                  # App entry, routes, auth guard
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

### 6. Bring over old Supabase data (optional)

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
npm test            # backend, totals and PDF tests
npm run typecheck
npm audit           # known security problems in packages
```

Every pull request runs the tests, the typecheck and a build.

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

```
Sign Up / Login
     ↓
Jobs Dashboard  ──→  Create New Job (name, client, hourly rate, currency)
     ↓
Job Dashboard
  ├── Log Work Hours  (description, date, hours → auto-calculates amount)
  ├── View Work Log   (see invoiced vs uninvoiced items)
  └── Create Invoice  (select items, set invoice # / dates / payment details)
         ↓
     Invoice Page
       ├── View line items & totals
       ├── Log Payments (tracks partial payments, running balance)
       ├── Status: unpaid → partial → paid (or void)
       └── Download PDF (branded invoice with jsPDF)
```

---

## Data Model

Invoicer stores four business objects in Convex. Every document also gets an `_id`
and a `_creationTime` from Convex. Dates are `YYYY-MM-DD` strings, and optional
text is saved as an empty string.

```
Clerk user
└── jobs
    ├── work_items
    └── invoices
        └── payments
```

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
| `status` | string | `unpaid`, `partial`, `paid`, or `void`. Starts as `unpaid`. |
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
- The checks in `convex/lib/access.ts` scope all reads and writes to the
  signed-in user's jobs and their related records.

---

## Extending the App

Ideas for next steps:
- **Edit job settings** (rate, client details)
- **Invoice templates** (logo upload, brand color)
- **Email invoice** via a Convex action + Resend
- **Recurring jobs / retainer** billing
- **Export CSV** of all work items
- **Dark mode** toggle
- **Multiple rates** per job (different task types)
