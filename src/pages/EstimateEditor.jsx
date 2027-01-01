import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { CardHead, Columns, Field, FormError, PageHead, Spinner } from '../components/ui'
import { addDays } from '../lib/dates'
import { money, parseMoney } from '../lib/money'
import { sumMoney } from '../lib/totals'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

export function NewEstimatePage() {
  const { jobById } = useBook()
  const [params] = useSearchParams()
  const job = jobById.get(params.get('job'))
  return job ? <Editor job={job} /> : <NotFound what="Job" to="/jobs" />
}

export function EditEstimatePage() {
  const { estimateId } = useParams()
  const data = useQuery(api.estimates.get, { estimateId })
  if (data === null || data?.estimate.status === 'accepted') return <NotFound what="Estimate" to="/jobs" />
  if (!data) return <Spinner />
  return <Editor job={data.job} estimate={data.estimate} />
}

const newLine = (description = '', amount = '') => ({ key: crypto.randomUUID(), description, amount: String(amount) })

function Editor({ job, estimate }) {
  const { settings, today } = useBook()
  const navigate = useNavigate()
  const create = useMutation(api.estimates.create)
  const update = useMutation(api.estimates.update)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState({
    estimate_number: estimate?.estimate_number ?? settings.next_estimate_number,
    good_until: estimate ? estimate.good_until : addDays(today, 30),
    terms: estimate?.terms ?? '',
  })
  const [lines, setLines] = useState(() => estimate?.items.map(item => newLine(item.description, item.amount)) ?? [newLine()])
  const set = key => e => setForm({ ...form, [key]: e.target.value })
  const setLine = (key, change) => setLines(lines.map(line => (line.key === key ? { ...line, ...change } : line)))
  const total = sumMoney(lines.map(line => parseMoney(line.amount) || 0))

  async function submit(then) {
    let id = estimate?._id
    const ok = await save(async () => {
      const items = lines
        .filter(line => line.description.trim() || line.amount.trim())
        .map(line => ({ description: line.description, amount: parseMoney(line.amount) }))
      if (items.some(item => !(item.amount > 0))) throw 'Please enter an amount for each line.'
      if (estimate) await update({ estimateId: estimate._id, ...form, items })
      else id = await create({ jobId: job._id, ...form, items })
    })
    if (ok) navigate(`/estimates/${id}${then}`, { replace: true })
  }

  return (
    <form className="contents" onSubmit={e => { e.preventDefault(); submit(e.nativeEvent.submitter?.value === 'draft' ? '' : '?send=1') }}>
      <PageHead title={estimate ? `Edit estimate ${estimate.estimate_number}` : 'New estimate'} crumbs={[['Jobs', '/jobs'], [job.name, `/jobs/${job._id}`]]}>
        <Link to={estimate ? `/estimates/${estimate._id}` : `/jobs/${job._id}`} className="btn-secondary">Cancel</Link>
        <button type="submit" value="draft" disabled={busy} className="btn-secondary">{estimate ? 'Save changes' : 'Save draft'}</button>
        <button type="submit" value="send" disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Review and send'}</button>
      </PageHead>
      <FormError>{error}</FormError>
      <Columns
        side={
          <section className="bg-accent rounded-[14px] p-5 md:p-6 flex flex-col gap-3.5">
            <h2 className="font-body font-semibold text-[17px]">Estimate total</h2>
            <p className="money text-[42px]" role="status">{money(total, job.currency)}</p>
          </section>
        }
      >
        <section className="card flex flex-col gap-4">
          <CardHead title="Work and prices"><button type="button" className="btn-secondary" onClick={() => setLines([...lines, newLine()])}>Add a line</button></CardHead>
          {lines.map((line, i) => (
            <div key={line.key} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_130px_auto] gap-3 items-end">
              <Field className="max-sm:col-span-2" label="Work" aria-label={`Work, line ${i + 1}`} required maxLength={1000} value={line.description} onChange={e => setLine(line.key, { description: e.target.value })} />
              <Field label="Amount" aria-label={`Amount, line ${i + 1}`} required inputMode="decimal" placeholder="0.00" value={line.amount} onChange={e => setLine(line.key, { amount: e.target.value })} />
              <button type="button" className="btn-secondary" disabled={lines.length === 1} aria-label={`Remove line ${i + 1}`} onClick={() => setLines(lines.filter(l => l !== line))}>Remove</button>
            </div>
          ))}
        </section>
        <section className="card flex flex-col gap-4">
          <h2>Details</h2>
          <div className="grid sm:grid-cols-2 gap-3.5">
            <Field label="Estimate number" required maxLength={50} value={form.estimate_number} onChange={set('estimate_number')} />
            <Field label="Good until" type="date" value={form.good_until} onChange={set('good_until')} />
          </div>
          <Field label="Terms (optional)" as="textarea" rows={4} maxLength={5000} placeholder="When work starts, how long it takes, when payment is due" value={form.terms} onChange={set('terms')} />
        </section>
      </Columns>
    </form>
  )
}
