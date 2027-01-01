import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { termsOptions } from '../components/ClientForm'
import { jobLabel } from '../components/TodoList'
import { Sheets } from '../components/Sheet'
import WorkForm from '../components/WorkForm'
import { CardHead, Check, Columns, Field, FormError, PageHead, Spinner } from '../components/ui'
import { addDays, daysBetween, formatDate } from '../lib/dates'
import { hoursText, money } from '../lib/money'
import { termsText } from '../lib/status'
import { sumMoney } from '../lib/totals'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

/** `/invoices/new?job=…` */
export function NewInvoicePage() {
  const { jobs } = useBook()
  const [params, setParams] = useSearchParams()
  const jobId = params.get('job') ?? jobs.find(job => job.money.unbilled > 0)?._id ?? jobs[0]?._id
  if (!jobId) return <><PageHead title="New invoice" /><p className="card">Add a job and log some work on it first. Then you can bill it here.</p></>
  // A new key starts the form again, so one job's work never ends up on another's invoice.
  return <Editor key={jobId} jobId={jobId} onPickJob={id => setParams({ job: id }, { replace: true })} />
}

/** `/invoices/:invoiceId/edit`, for drafts only. */
export function EditInvoicePage() {
  const { invoiceId } = useParams()
  const data = useQuery(api.invoices.get, { invoiceId })
  if (data === null || (data && data.invoice.status !== 'draft')) return <NotFound what="Draft" to="/invoices" />
  if (!data) return <Spinner />
  return <Editor jobId={data.job._id} draft={data.invoice} />
}

function Editor({ jobId, draft, onPickJob }) {
  const { jobs, clientById, settings, today } = useBook()
  const navigate = useNavigate()
  const data = useQuery(api.jobs.dashboard, { jobId })
  const create = useMutation(api.invoices.create)
  const update = useMutation(api.invoices.updateDraft)
  const { busy, error, save } = useSave()
  const client = clientById.get(jobs.find(job => job._id === jobId)?.client_id)
  const terms = client?.terms_days ?? settings.terms_days

  // Remember what was changed by hand, so work logged meanwhile is included.
  const [picked, setPicked] = useState({})
  const [editPay, setEditPay] = useState(!settings.payment_details && !draft?.payable_details)
  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({
    invoice_number: draft?.invoice_number ?? settings.next_invoice_number,
    issued_date: draft?.issued_date ?? today,
    due_date: draft ? draft.due_date : addDays(today, terms),
    payable_to: draft?.payable_to ?? settings.business_name,
    payable_details: draft?.payable_details ?? settings.payment_details,
    notes: draft?.notes ?? '',
  })
  const set = key => e => setForm({ ...form, [key]: e.target.value })

  if (data === null) return <NotFound what="Job" to="/jobs" />
  if (!data) return <Spinner />

  const { job } = data
  const cash = value => money(value, job.currency)
  const available = data.workItems.filter(item => !item.invoice_id || item.invoice_id === draft?._id)
  const included = item => picked[item._id] ?? (draft ? item.invoice_id === draft._id : true)
  const chosen = available.filter(included)
  const total = sumMoney(chosen.map(item => item.amount))
  const hours = sumMoney(chosen.map(item => item.hours))
  const sameRate = hours > 0 && Math.abs(hours * job.hourly_rate - total) < 0.01
  const allOn = chosen.length === available.length
  const days = form.due_date && form.issued_date ? daysBetween(form.issued_date, form.due_date) : null
  const options = termsOptions(terms)

  async function submit(then) {
    let id = draft?._id
    const ok = await save(async () => {
      if (chosen.length === 0) throw 'Please choose some work to include.'
      if (form.due_date && form.due_date < form.issued_date) throw 'The due date is before the issue date.'
      const fields = { ...form, itemIds: chosen.map(item => item._id) }
      if (draft) await update({ invoiceId: draft._id, ...fields })
      else id = await create({ jobId: job._id, draft: true, ...fields })
    })
    if (ok) navigate(`/invoices/${id}${then}`, { replace: true })
  }

  return (
    <form className="contents" onSubmit={e => { e.preventDefault(); submit(e.nativeEvent.submitter?.value === 'draft' ? '' : '?send=invoice') }}>
      <PageHead title={draft ? `Draft invoice ${draft.invoice_number}` : 'New invoice'} bar back={['Back', draft ? `/invoices/${draft._id}` : `/jobs/${job._id}`]} acts={[
        { label: 'Cancel', to: draft ? `/invoices/${draft._id}` : `/jobs/${job._id}`, desk: true },
        { label: 'Save draft', short: 'Save', type: 'submit', value: 'draft', disabled: busy },
        { label: busy ? 'Saving…' : 'Review and send', short: 'Review', type: 'submit', value: 'send', disabled: busy, primary: true },
      ]} />
      <FormError>{error}</FormError>
      <Columns
        side={<>
          <section className="bg-accent text-on-accent rounded-card p-5 md:p-6 flex flex-col gap-3.5">
            <h2 className="font-body font-semibold text-[17px]">Invoice total</h2>
            <p className="money text-[42px]" role="status">{cash(total)}</p>
            {hours > 0 && <p>{hoursText(hours)}{sameRate && job.billing_type !== 'flat' && ` at ${cash(job.hourly_rate)}`}</p>}
          </section>
          <section className="card flex flex-col gap-3">
            <CardHead title="Bill to">{job.client_id && <Link to={`/clients/${job.client_id}`} className="link">Change</Link>}</CardHead>
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">{[client?.contact_name, job.client_name, job.client_address].filter(Boolean).join('\n') || 'This job has no client yet. Edit the job to add one.'}</p>
          </section>
          <section className="card flex flex-col gap-3">
            <CardHead title="Pay to">{!editPay && <button type="button" onClick={() => setEditPay(true)} className="link">Change</button>}</CardHead>
            {editPay ? (
              <>
                <Field label="Business name" maxLength={200} value={form.payable_to} onChange={set('payable_to')} />
                <Field label="Payment details" as="textarea" rows={3} maxLength={2000} value={form.payable_details} onChange={set('payable_details')} hint="Only for this invoice." />
              </>
            ) : <p className="whitespace-pre-line [overflow-wrap:anywhere]">{[form.payable_to, form.payable_details].filter(Boolean).join('\n')}</p>}
            <p className="text-sm text-muted">Save these in <Link to="/settings" className="link">Settings</Link> to have them filled in for you.</p>
          </section>
        </>}
      >
        <section className="card flex flex-col gap-4">
          <h2>Who and when</h2>
          <div className="grid sm:grid-cols-3 gap-3.5">
            <Field label="Job" as="select" className="sm:col-span-2" disabled={Boolean(draft)} value={job._id} onChange={e => onPickJob(e.target.value)}>
              {jobs.filter(j => j._id === job._id || j.status !== 'archived').map(j => <option key={j._id} value={j._id}>{jobLabel(j)}</option>)}
            </Field>
            <Field label="Invoice number" required maxLength={50} value={form.invoice_number} onChange={set('invoice_number')} />
            <Field
              label="Issue date" type="date" required value={form.issued_date}
              onChange={e => {
                const issued = e.target.value
                setForm({ ...form, issued_date: issued, due_date: issued && days !== null ? addDays(issued, days) : form.due_date })
              }}
            />
            <Field
              label="Payment terms" as="select" value={days === null ? 'none' : options.includes(days) ? days : 'other'}
              onChange={e => {
                const value = e.target.value
                if (value !== 'other') setForm({ ...form, due_date: value === 'none' ? '' : addDays(form.issued_date || today, Number(value)) })
              }}
            >
              {options.map(d => <option key={d} value={d}>{termsText(d)}</option>)}
              <option value="none">No due date</option>
              {days !== null && !options.includes(days) && <option value="other">Other</option>}
            </Field>
            <Field label="Due date" type="date" value={form.due_date} onChange={set('due_date')} />
          </div>
        </section>
        <section className="card flex flex-col gap-3">
          <CardHead title="Work to include">
            <div className="flex gap-2">
              {available.length > 0 && <button type="button" className="btn-secondary" onClick={() => setPicked(Object.fromEntries(available.map(item => [item._id, !allOn])))}>{allOn ? 'Select none' : 'Select all'}</button>}
              <button type="button" className="btn-secondary" onClick={() => setAdding(true)}>Add work</button>
            </div>
          </CardHead>
          {available.length === 0 && <p className="text-muted">Everything on this job is billed. Add the work you want to bill.</p>}
          {available.map(item => (
            <div key={item._id} className="border-t border-border">
              <Check
                label={item.description} sub={[formatDate(item.date, 'MMM d'), item.hours > 0 && hoursText(item.hours)].filter(Boolean).join(', ')}
                checked={included(item)} onChange={e => setPicked({ ...picked, [item._id]: e.target.checked })}
                aside={<strong className="font-semibold">{cash(item.amount)}</strong>}
              />
            </div>
          ))}
        </section>
        <section className="card flex flex-col gap-4">
          <h2>Message on the invoice</h2>
          <Field label="Notes (optional)" as="textarea" rows={3} maxLength={5000} value={form.notes} onChange={set('notes')} />
        </section>
      </Columns>
      <Sheets>{adding && <WorkForm key="work" jobId={job._id} onClose={() => setAdding(false)} />}</Sheets>
    </form>
  )
}
