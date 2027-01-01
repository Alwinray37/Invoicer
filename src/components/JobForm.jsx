import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { parseMoney } from '../lib/money'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { Dialog } from './Sheet'
import { Field } from './ui'

export const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY']
const NEW = 'new'

/** New job, or "Edit job" when `job` is given (the full record from the job page). */
export default function JobForm({ job, clientId, onClose }) {
  const { clients, clientById, settings } = useBook()
  const navigate = useNavigate()
  const create = useMutation(api.jobs.create)
  const update = useMutation(api.jobs.update)
  const { busy, error, save } = useSave()

  const rateFor = id => clientById.get(id)?.hourly_rate ?? settings.hourly_rate
  const [form, setForm] = useState(() => ({
    name: job?.name ?? '',
    clientId: job?.client_id ?? clientId ?? (clients.length ? '' : NEW),
    client_name: '',
    client_email: '',
    status: 'lead',
    due_date: job?.due_date ?? '',
    billing_type: job?.billing_type ?? settings.billing_type,
    rate: String(job ? job.hourly_rate : settings.billing_type === 'flat' ? '' : rateFor(clientId) || ''),
    currency: job?.currency ?? settings.currency,
    estimate_amount: job?.estimate_amount ? String(job.estimate_amount) : '',
    estimate_hours: job?.estimate_hours ? String(job.estimate_hours) : '',
    note: '',
  }))
  const set = key => e => setForm({ ...form, [key]: e.target.value })
  const flat = form.billing_type === 'flat'
  const currencies = CURRENCIES.includes(form.currency) ? CURRENCIES : [form.currency, ...CURRENCIES]

  async function submit() {
    const number = (text, label) => {
      const value = text.trim() ? parseMoney(text) : 0
      if (Number.isNaN(value)) throw `Please enter a valid ${label}.`
      return value
    }
    const ok = await save(async () => {
      const common = {
        name: form.name,
        due_date: form.due_date,
        billing_type: form.billing_type,
        hourly_rate: number(form.rate, flat ? 'fee' : 'rate'),
        currency: form.currency,
      }
      if (job) {
        // A flat fee is the agreed price, so there is only one number to change.
        const estimate = flat ? 0 : number(form.estimate_amount, 'estimate')
        await update({
          jobId: job._id, clientId: form.clientId || null, ...common,
          estimate_amount: estimate || null,
          estimate_hours: (!flat && number(form.estimate_hours, 'number of hours')) || null,
        })
        return
      }
      const isNew = form.clientId === NEW
      const id = await create({
        ...common,
        ...(form.clientId && !isNew && { clientId: form.clientId }),
        client_name: isNew ? form.client_name : '',
        client_email: isNew ? form.client_email : '',
        client_address: '',
        status: form.status,
        note: form.note,
      })
      navigate(`/jobs/${id}`)
    })
    if (ok) onClose()
  }

  return (
    <Dialog title={job ? 'Edit job' : 'New job'} submit={job ? 'Save job' : 'Create job'} {...{ busy, error, onClose }} onSubmit={submit}>
      <Field label="Job name" required maxLength={200} placeholder="Website redesign" value={form.name} onChange={set('name')} />
      <Field
        label="Client" as="select" value={form.clientId} required={!job || Boolean(job.client_id)}
        onChange={e => {
          const id = e.target.value
          const keepRate = job || flat || form.rate !== String(rateFor(form.clientId) || '')
          setForm({ ...form, clientId: id, rate: keepRate ? form.rate : String(rateFor(id) || '') })
        }}
      >
        <option value="">Choose a client</option>
        {clients.map(client => <option key={client._id} value={client._id}>{client.name}</option>)}
        {!job && <option value={NEW}>Add a new client</option>}
      </Field>
      {form.clientId === NEW && (
        <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label="Client name" required maxLength={200} value={form.client_name} onChange={set('client_name')} />
          <Field label="Client email (optional)" type="email" value={form.client_email} onChange={set('client_email')} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-3.5">
        {!job && (
          <Field label="Status" as="select" value={form.status} onChange={set('status')}>
            <option value="lead">Lead</option><option value="quoted">Quoted</option><option value="active">Active</option>
          </Field>
        )}
        <Field label="Due date (optional)" type="date" value={form.due_date} onChange={set('due_date')} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
        <Field label="Billing" as="select" value={form.billing_type} onChange={set('billing_type')}>
          <option value="hourly">Hourly</option><option value="flat">Flat fee</option>
        </Field>
        <Field label={flat ? 'Flat fee' : 'Hourly rate'} inputMode="decimal" placeholder="0.00" value={form.rate} onChange={set('rate')} />
        <Field label="Currency" as="select" value={form.currency} onChange={set('currency')}>
          {currencies.map(c => <option key={c}>{c}</option>)}
        </Field>
      </div>
      {job && !flat && (
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Estimate (optional)" inputMode="decimal" placeholder="0.00" value={form.estimate_amount} onChange={set('estimate_amount')} />
          <Field label="Estimated hours" inputMode="decimal" placeholder="0" value={form.estimate_hours} onChange={set('estimate_hours')} />
        </div>
      )}
      {!job && <Field label="First note (optional)" as="textarea" rows={3} maxLength={5000} placeholder="What do they need?" value={form.note} onChange={set('note')} />}
    </Dialog>
  )
}
