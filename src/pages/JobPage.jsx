import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { InvoiceTable } from '../components/Invoices'
import JobForm from '../components/JobForm'
import NotesCard from '../components/NotesCard'
import TodoList from '../components/TodoList'
import WorkForm from '../components/WorkForm'
import { CardHead, Columns, Figure, FormError, MoneyBar, PageHead, Pick, Spinner, Tag } from '../components/ui'
import { dayLabel, formatDate, plural } from '../lib/dates'
import { hoursText, money } from '../lib/money'
import { byDue, dueText, isOverdue, JOB_STATUSES, owed } from '../lib/status'
import { sumMoney } from '../lib/totals'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

const SHOWN = 8

export default function JobPage() {
  const { jobId } = useParams()
  const { today } = useBook()
  // Live query: undefined while loading, null if the job isn't ours.
  const data = useQuery(api.jobs.dashboard, { jobId })
  const setStatus = useMutation(api.jobs.setStatus)
  const { error, save } = useSave()
  const [form, setForm] = useState(null)
  const [all, setAll] = useState(false)

  if (data === null) return <NotFound what="Job" to="/jobs" />
  if (!data) return <Spinner />

  const { job, client, workItems, invoices, estimates, todos, activity, money: m } = data
  const status = job.status ?? 'active'
  const cash = value => money(value, job.currency)
  const hourly = job.billing_type !== 'flat'
  const numbers = new Map(invoices.map(i => [i._id, i]))
  const hoursIn = statuses => sumMoney(workItems.filter(w => statuses.includes(numbers.get(w.invoice_id)?.status)).map(w => w.hours))
  const late = invoices.filter(i => isOverdue(i, today)).sort(byDue)[0]
  const nextDue = invoices.filter(i => owed(i) > 0).sort(byDue)[0]
  const totalHours = sumMoney(workItems.map(w => w.hours))
  const shown = all ? workItems : workItems.slice(0, SHOWN)
  const earlier = workItems.slice(SHOWN)
  const billButton = m.unbilled > 0 && <Link to={`/invoices/new?job=${job._id}`} className="btn-primary max-md:flex-1">Bill {cash(m.unbilled)}</Link>
  const phone = client?.phone

  const billing = item => {
    const invoice = numbers.get(item.invoice_id)
    if (!invoice) return <Tag look="Ready">Ready to bill</Tag>
    return <Link to={`/invoices/${invoice._id}`} className="link">{invoice.status === 'draft' ? 'Draft' : 'Invoice'} {invoice.invoice_number}</Link>
  }

  return (
    <>
      <div className="flex flex-col gap-3">
        <PageHead title={job.name} crumbs={[['Jobs', '/jobs'], ...(client ? [[client.name, `/clients/${client._id}`]] : [])]}>
          <button type="button" onClick={() => setForm('work')} className="btn-secondary max-md:hidden">Log work</button>
          {billButton && <span className="max-md:hidden">{billButton}</span>}
        </PageHead>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-muted">
          <Pick
            label="Job status" value={status} className="w-[130px] !text-ink"
            options={Object.entries(JOB_STATUSES)}
            onChange={value => save(() => setStatus({ jobId: job._id, status: value, today }))}
          />
          {hourly ? <span>{cash(job.hourly_rate)} an hour</span> : <span>{m.price ? `${cash(m.price)} flat fee` : 'Flat fee'}</span>}
          <span className={status === 'active' && job.due_date && job.due_date < today ? 'text-danger font-semibold' : ''}>{job.due_date ? `Due ${dayLabel(job.due_date, today)}` : 'No due date'}</span>
          <button type="button" onClick={() => setForm('job')} className="btn-secondary">Edit job</button>
        </div>
        <FormError>{error}</FormError>
      </div>

      <section className="card flex flex-col gap-4">
        <MoneyBar money={m} height={28} />
        <div className="flex flex-wrap gap-4">
          <Figure label="Paid" value={cash(m.paid)}>{hourly && hoursIn(['paid']) > 0 && hoursText(hoursIn(['paid']))}</Figure>
          <Figure label="Awaiting payment" value={cash(m.awaiting)} alert={Boolean(late)}>{nextDue && dueText(nextDue, today)}</Figure>
          <Figure label="Ready to bill" value={cash(m.ready)}>
            {m.unbilled_hours > 0 ? hoursText(m.unbilled_hours) : m.ready > m.unbilled ? 'On a draft invoice' : ''}
          </Figure>
          {m.price !== null && (
            <Figure label={hourly ? 'Left in the estimate' : 'Left to do'} value={cash(m.left)}>
              {hourly && job.estimate_hours ? `${Math.max(sumMoney([job.estimate_hours, -totalHours]), 0)} of ${hoursText(job.estimate_hours)}` : `of ${cash(m.price)}`}
            </Figure>
          )}
        </div>
      </section>

      <div className="flex flex-wrap gap-2.5 md:hidden">
        <button type="button" onClick={() => setForm('work')} className={`${billButton ? 'btn-secondary' : 'btn-primary'} flex-1`}>Log work</button>
        {billButton}
        {phone && <a href={`tel:${phone}`} className="btn-secondary flex-1">Call {client.contact_name.split(' ')[0] || client.name}</a>}
      </div>

      <Columns
        side={<>
          <TodoList todos={todos} jobId={job._id} />
          <NotesCard title="Notes and contact" jobId={job._id} activity={activity} />
        </>}
      >
        {(estimates.length > 0 || status === 'lead' || status === 'quoted') && (
          <section className="card flex flex-col gap-4">
            <CardHead title="Estimates"><Link to={`/estimates/new?job=${job._id}`} className="btn-secondary">New estimate</Link></CardHead>
            {estimates.length === 0 && <p className="text-muted">Send a price before you start. When it's accepted, this job becomes active.</p>}
            <ul>
              {estimates.map(e => (
                <li key={e._id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 border-t border-border">
                  <Link to={`/estimates/${e._id}`} className="link font-semibold flex-1">Estimate {e.estimate_number}</Link>
                  <Tag>{{ draft: 'Draft', sent: 'Sent', accepted: 'Accepted' }[e.status]}</Tag>
                  <strong className="font-semibold min-w-[86px] text-right">{cash(e.total_amount)}</strong>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="card flex flex-col gap-4">
          <CardHead title="Work log"><button type="button" onClick={() => setForm('work')} className="btn-secondary max-md:hidden">Log work</button></CardHead>
          {workItems.length === 0 && <p className="text-muted">No work logged yet.</p>}
          {workItems.length > 0 && (
            <>
              <div className="overflow-x-auto -mx-2.5 max-md:hidden">
                <table className="table min-w-[600px]">
                  <thead><tr><th className="w-[44%]">Work</th><th>Date</th><th className="num">Hours</th><th className="num">Amount</th><th className="num">Billing</th></tr></thead>
                  <tbody>
                    {shown.map(item => (
                      <tr key={item._id}>
                        <th scope="row">
                          <button type="button" onClick={() => setForm({ item })} aria-label={`Edit: ${item.description}`} className="text-left font-semibold whitespace-pre-line [overflow-wrap:anywhere] hover:underline underline-offset-[3px]">{item.description}</button>
                        </th>
                        <td className="whitespace-nowrap">{formatDate(item.date, 'MMM d')}</td>
                        <td className="num">{item.hours ? item.hours.toFixed(2) : ''}</td>
                        <td className="num">{cash(item.amount)}</td>
                        <td className="num whitespace-nowrap">{billing(item)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="md:hidden">
                {shown.map(item => (
                  <li key={item._id} className="flex justify-between gap-3.5 py-2.5 border-t border-border">
                    <button type="button" onClick={() => setForm({ item })} aria-label={`Edit: ${item.description}`} className="text-left min-w-0 flex-1">
                      <span className="block [overflow-wrap:anywhere]">{item.description}</span>
                      <span className="text-sm text-muted">{formatDate(item.date, 'MMM d')}{item.hours > 0 && `, ${hoursText(item.hours)}`}</span>
                    </button>
                    <span className="text-right flex flex-col items-end gap-1 text-sm"><strong className="font-semibold text-[15px]">{cash(item.amount)}</strong>{billing(item)}</span>
                  </li>
                ))}
              </ul>
              {!all && earlier.length > 0 && (
                <button type="button" onClick={() => setAll(true)} className="btn-secondary self-start">
                  Show earlier work, {hourly ? hoursText(sumMoney(earlier.map(w => w.hours))) : plural(earlier.length, 'item')}
                </button>
              )}
            </>
          )}
        </section>

        <section className="card flex flex-col gap-4">
          <CardHead title="Invoices"><Link to={`/invoices/new?job=${job._id}`} className="btn-secondary">New invoice</Link></CardHead>
          {invoices.length === 0 ? <p className="text-muted">No invoices yet.</p> : <InvoiceTable invoices={invoices} today={today} currency={job.currency} />}
        </section>
      </Columns>

      {form === 'work' && <WorkForm jobId={job._id} onClose={() => setForm(null)} />}
      {form === 'job' && <JobForm job={job} onClose={() => setForm(null)} />}
      {form?.item && <WorkForm jobId={job._id} item={form.item} onClose={() => setForm(null)} />}
    </>
  )
}
