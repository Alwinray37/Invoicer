import { useState } from 'react'
import { Link } from 'react-router-dom'
import JobForm from '../components/JobForm'
import TodoList from '../components/TodoList'
import WorkForm from '../components/WorkForm'
import { CardHead, Legend, MoneyBar, PageHead, Total } from '../components/ui'
import { dayLabel, formatDate, plural } from '../lib/dates'
import { hoursText, money } from '../lib/money'
import { byDue, dueText, isOverdue, owed } from '../lib/status'
import { useBook } from '../lib/useBook'

const SHOWN = 5

/** Everything that can be billed now: unbilled work, and drafts waiting to go out. */
export function billable(jobs, invoices) {
  const work = jobs
    .filter(job => job.status !== 'archived' && job.money.unbilled > 0)
    .map(job => ({
      key: job._id, title: job.name, amount: job.money.unbilled, currency: job.currency,
      sub: [job.client_name, job.money.unbilled_hours > 0 && hoursText(job.money.unbilled_hours)].filter(Boolean).join(', '),
      action: 'Bill this', to: `/invoices/new?job=${job._id}`,
    }))
  const drafts = invoices
    .filter(invoice => invoice.status === 'draft')
    .map(invoice => ({
      key: invoice._id, title: `Draft invoice ${invoice.invoice_number}`, amount: invoice.total_amount,
      currency: invoice.job?.currency, sub: invoice.job?.name, action: 'Finish', to: `/invoices/${invoice._id}`,
    }))
  return [...work, ...drafts].sort((a, b) => b.amount - a.amount)
}

function Row({ title, sub, amount, tint, children }) {
  return (
    <li className={`flex flex-wrap items-center gap-x-4 gap-y-2 py-3 border-t ${tint}`}>
      <div className="flex-1 basis-[160px] min-w-0 flex flex-col">
        <strong className="font-semibold [overflow-wrap:anywhere]">{title}</strong>
        <span className="text-sm">{sub}</span>
      </div>
      <strong className="font-semibold min-w-[86px] text-right">{amount}</strong>
      {children}
    </li>
  )
}

export default function TodayPage() {
  const { jobs, invoices, todos, settings, today } = useBook()
  const [form, setForm] = useState(null)
  const ready = billable(jobs, invoices)
  const open = invoices.filter(invoice => owed(invoice) > 0).sort(byDue)
  const active = jobs.filter(job => job.status === 'active').sort(byDue)

  return (
    <>
      <PageHead title={formatDate(today, 'EEEE, MMMM d')}>
        <Link to="/settings" className="btn-secondary md:hidden">Settings</Link>
        {jobs.length > 0 && <button type="button" onClick={() => setForm('work')} className="btn-secondary max-md:hidden">Log work</button>}
        {jobs.length > 0 && <Link to="/invoices/new" className="btn-primary max-md:hidden">New invoice</Link>}
      </PageHead>

      {jobs.length === 0 ? (
        <section className="rounded-[14px] bg-accent p-6 md:p-10 flex flex-col items-start gap-4">
          <h2 className="text-[26px]">Start with a job</h2>
          <p className="max-w-[56ch] text-base">Add a job and who it is for. Then log your work on it, and Invoicer keeps track of what you can bill and who owes you.</p>
          <button type="button" onClick={() => setForm('job')} className="btn-primary">New job</button>
        </section>
      ) : (
        <div className="grid gap-4 md:gap-5 xl:grid-cols-2 items-stretch">
          <section className="rounded-[14px] bg-accent p-4 md:p-[26px] flex flex-col gap-[18px]">
            <div className="flex flex-col gap-2">
              <h2 className="font-body font-semibold text-[17px]">Ready to bill</h2>
              <Total pairs={ready.map(r => [r.amount, r.currency])} currency={settings.currency} />
            </div>
            {ready.length === 0 && <p>All your work is billed. New work you log shows up here.</p>}
            <ul>
              {ready.slice(0, SHOWN).map(r => (
                <Row key={r.key} title={r.title} sub={r.sub} amount={money(r.amount, r.currency)} tint="border-ink/20">
                  <Link to={r.to} className="btn-primary min-w-[110px]" aria-label={`${r.action}: ${r.title}`}>{r.action}</Link>
                </Row>
              ))}
            </ul>
            {ready.length > SHOWN && <Link to="/jobs" className="link">{plural(ready.length - SHOWN, 'more job')} to bill</Link>}
          </section>

          <section className="card md:!p-[26px] flex flex-col gap-[18px]">
            <div className="flex flex-col gap-2">
              <h2 className="font-body font-semibold text-[17px]">Owed to you</h2>
              <Total pairs={open.map(i => [owed(i), i.job?.currency])} currency={settings.currency} />
            </div>
            {open.length === 0 && <p className="text-muted">Nobody owes you anything right now.</p>}
            <ul>
              {open.slice(0, SHOWN).map(invoice => {
                const late = isOverdue(invoice, today)
                return (
                  <Row
                    key={invoice._id} title={invoice.job?.client_name || invoice.job?.name} amount={money(owed(invoice), invoice.job?.currency)} tint="border-border"
                    sub={<span className="text-muted"><span className={late ? 'text-danger font-semibold' : ''}>{dueText(invoice, today)}</span>, invoice {invoice.invoice_number}</span>}
                  >
                    <Link to={`/invoices/${invoice._id}${late ? '?send=reminder' : ''}`} className="btn-secondary min-w-[110px] md:min-w-[138px]">{late ? 'Send reminder' : 'View'}</Link>
                  </Row>
                )
              })}
            </ul>
            {open.length > SHOWN && <Link to="/invoices?status=open" className="link">See all {open.length} unpaid invoices</Link>}
          </section>
        </div>
      )}

      <div className="grid gap-4 md:gap-5 items-start xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {jobs.length > 0 && (
          <section className="card flex flex-col gap-4">
            <CardHead title="Active jobs"><Link to="/jobs" className="link">See all jobs</Link></CardHead>
            {active.length === 0 ? <p className="text-muted">No active jobs. Set a job to Active when work starts.</p> : <Legend />}
            <ul>
              {active.slice(0, 6).map(job => (
                <li key={job._id} className="flex flex-col gap-2 py-3.5 border-t border-border">
                  <div className="flex flex-wrap justify-between gap-2">
                    <Link to={`/jobs/${job._id}`} className="link text-base font-semibold">{job.name}</Link>
                    <span className="text-sm text-muted">{job.due_date ? `Due ${dayLabel(job.due_date, today)}` : 'Ongoing'}</span>
                  </div>
                  <MoneyBar money={job.money} />
                  <div className="flex flex-wrap justify-between gap-2 text-sm text-muted">
                    <span>{job.client_name}</span>
                    <span>{priceText(job)}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <TodoList todos={todos} />
      </div>

      {form === 'work' && <WorkForm onClose={() => setForm(null)} />}
      {form === 'job' && <JobForm onClose={() => setForm(null)} />}
    </>
  )
}

/** "$3,200 flat fee", "$6,840 estimate" or "$85 an hour". */
export function priceText(job) {
  if (job.billing_type === 'flat') return job.money.price ? `${money(job.money.price, job.currency)} flat fee` : 'Flat fee'
  if (job.money.price) return `${money(job.money.price, job.currency)} estimate`
  return `${money(job.hourly_rate, job.currency)} an hour`
}
