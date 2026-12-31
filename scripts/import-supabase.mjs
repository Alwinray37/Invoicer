// One-time copy of your data from Supabase to Convex.
//
//   npm run import:supabase              copies into your dev deployment
//   npm run import:supabase -- --prod    copies into production
//
// Reads VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY from .env. Supabase is only
// read, never changed. A backup is saved to supabase-export.json (gitignored).
import { spawnSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'

const { VITE_SUPABASE_URL: url, VITE_SUPABASE_ANON_KEY: anonKey } = process.env
if (!url || !anonKey) {
  console.error('Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env first.')
  process.exit(1)
}

async function ask(question, { hidden = false } = {}) {
  process.stdout.write(question)
  // Readline echoes what you type to its output, so give it one that goes nowhere.
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() })
  const rl = createInterface({
    input: process.stdin,
    output: hidden ? silent : process.stdout,
    terminal: hidden,
  })
  rl.once('SIGINT', () => process.exit(130))
  const value = (await rl.question('')).trim()
  rl.close()
  if (hidden) process.stdout.write('\n')
  return value
}

async function request(path, options = {}) {
  const res = await fetch(url + path, {
    ...options,
    headers: { apikey: anonKey, 'Content-Type': 'application/json', ...options.headers },
  })
  const body = await res.json()
  if (!res.ok) throw new Error(body.error_description ?? body.msg ?? body.message ?? res.statusText)
  return body
}

process.on('uncaughtException', (err) => {
  console.error(`Nothing was imported: ${err.message}`)
  process.exit(1)
})

async function readTable(name, token) {
  const rows = []
  const size = 1000 // Supabase returns at most 1000 rows per request
  for (;;) {
    const page = await request(
      `/rest/v1/${name}?select=*&order=created_at.asc,id.asc&limit=${size}&offset=${rows.length}`,
      { headers: { Authorization: `Bearer ${token}` } },
    )
    rows.push(...page)
    if (page.length < size) return rows
  }
}

const pick = (rows, keys) => rows.map((row) => Object.fromEntries(keys.map((k) => [k, row[k] ?? null])))

const email = await ask('Old Invoicer (Supabase) email: ')
const password = await ask('Old Invoicer password (hidden): ', { hidden: true })
const { access_token: token } = await request('/auth/v1/token?grant_type=password', {
  method: 'POST',
  body: JSON.stringify({ email, password }),
})

const [jobs, invoices, workItems, payments] = await Promise.all(
  ['jobs', 'invoices', 'work_items', 'payments'].map((name) => readTable(name, token)),
)
writeFileSync(
  'supabase-export.json',
  JSON.stringify({ jobs, invoices, work_items: workItems, payments }, null, 2),
)
console.log(
  `Found ${jobs.length} jobs, ${invoices.length} invoices, ${workItems.length} work items, ` +
    `${payments.length} payments. Backup saved to supabase-export.json.`,
)

const clerkUserId = await ask('Your Clerk user ID (Clerk dashboard > Users, starts with user_): ')
const args = {
  clerkUserId,
  jobs: pick(jobs, ['id', 'name', 'client_name', 'client_email', 'client_address', 'billing_type', 'hourly_rate', 'currency']),
  invoices: pick(invoices, ['id', 'job_id', 'invoice_number', 'issued_date', 'due_date', 'total_hours', 'total_amount', 'status', 'notes', 'payable_to', 'payable_details']),
  work_items: pick(workItems, ['job_id', 'description', 'date', 'hours', 'amount', 'invoice_id']),
  payments: pick(payments, ['invoice_id', 'amount', 'date', 'note']),
}
const result = spawnSync(
  'npx',
  ['convex', 'run', 'importSupabase:run', JSON.stringify(args), ...process.argv.slice(2)],
  { stdio: 'inherit' },
)
if (result.error) console.error(result.error.message)
process.exit(result.status ?? 1)
