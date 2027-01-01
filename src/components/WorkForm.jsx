import { useState } from 'react'
import { useMutation } from 'convex/react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { addDays, todayString } from '../lib/dates'
import { hoursText, money, parseMoney } from '../lib/money'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { jobLabel } from './TodoList'
import { Dialog } from './Sheet'
import { Field } from './ui'

/**
 * Work on an invoice keeps the rate it was billed at, and older work without a
 * saved rate keeps its amount until its hours change. The server does the same.
 */
export function billedRate(item, hours, job) {
  if (item.rate == null && hours > 0 && hours === item.hours) return item.amount / hours
  return item.rate ?? job?.hourly_rate ?? 0
}

/** The state and saving behind both the "Log work" window and the phone screen. */
export function useWorkForm({ jobId, item, onSaved }) {
  const { jobs, jobById } = useBook()
  const add = useMutation(api.workItems.add)
  const update = useMutation(api.workItems.update)
  const { busy, error, save } = useSave()
  const choices = jobs.filter(job => job._id === jobId || job.status === 'active' || job.status === 'lead' || job.status === 'quoted')
  const [form, setForm] = useState(() => ({
    jobId: jobId ?? choices.find(job => job.status === 'active')?._id ?? choices[0]?._id ?? '',
    description: item?.description ?? '',
    date: item?.date ?? todayString(),
    hours: item?.hours ? String(item.hours) : '',
    amount: item ? String(item.amount) : '',
  }))
  const set = key => e => setForm({ ...form, [key]: e.target?.value ?? e })

  const job = jobById.get(form.jobId)
  const hourly = job?.billing_type !== 'flat'
  const hours = form.hours.trim() ? Number(form.hours) : 0
  const rate = item?.invoice_id ? billedRate(item, hours, job) : job?.hourly_rate ?? 0
  const priced = hourly && hours > 0
  const amount = priced ? hours * rate : parseMoney(form.amount)

  async function submit() {
    const ok = await save(async () => {
      if (!job) throw 'Please choose a job.'
      if (Number.isNaN(hours) || hours < 0) throw 'Please enter a valid number of hours.'
      if (!priced && !(amount > 0)) throw hourly ? 'Please enter your hours, or an amount.' : 'Please enter an amount.'
      const fields = { description: form.description, date: form.date, hours, amount: priced ? 0 : amount }
      await (item ? update({ itemId: item._id, ...fields }) : add({ jobId: job._id, ...fields }))
    })
    if (!ok) return
    toast(item ? 'Work updated' : 'Work saved')
    onSaved(form.jobId)
  }
  return { form, set, setForm, job, choices, hourly, hours, rate, priced, amount, busy, error, save, submit }
}

export default function WorkForm({ jobId, item, onClose }) {
  const work = useWorkForm({ jobId, item, onSaved: onClose })
  const { form, set, job, choices, hourly, hours, rate, priced, amount, busy, error, save } = work
  const remove = useMutation(api.workItems.remove)
  return (
    <Dialog
      title={item ? 'Edit work' : 'Log work'} submit="Save work" {...{ busy, error, onClose }} onSubmit={work.submit}
      intro={item?.invoice_id ? 'This work is on an invoice. Saving also changes the invoice total.' : undefined}
      extra={item && !item.invoice_id && (
        <button type="button" className="link self-start text-danger" onClick={async () => (await save(() => remove({ itemId: item._id }))) && onClose()}>Delete this work</button>
      )}
    >
      {!item && (
        <Field label="Job" as="select" required value={form.jobId} onChange={set('jobId')}>
          {!form.jobId && <option value="">Choose a job</option>}
          {choices.map(j => <option key={j._id} value={j._id}>{jobLabel(j)}</option>)}
        </Field>
      )}
      <Field label="What did you do?" as="textarea" rows={3} required maxLength={2000} value={form.description} onChange={set('description')} />
      <div className="grid grid-cols-2 gap-3.5">
        <Field label="Date" type="date" required value={form.date} onChange={set('date')} />
        <Field label={hourly ? 'Hours' : 'Hours (optional)'} type="number" min="0" step="any" inputMode="decimal" value={form.hours} onChange={set('hours')} />
      </div>
      {!priced && <Field label={hourly ? 'Or a set amount' : 'Amount'} inputMode="decimal" placeholder="0.00" value={form.amount} onChange={set('amount')} />}
      {priced && job && (
        <p className="flex justify-between gap-3 text-[17px]">
          <span>{hoursText(hours)} at {money(rate, job.currency)}</span>
          <strong className="font-semibold">{money(amount, job.currency)}</strong>
        </p>
      )}
    </Dialog>
  )
}

/** Quick choices for the day, made for thumbs. */
export function DayPicker({ value, onChange }) {
  const today = todayString()
  const yesterday = addDays(today, -1)
  const [picking, setPicking] = useState(value !== today && value !== yesterday)
  const chip = (label, on, onClick) => (
    <button type="button" aria-pressed={on} onClick={onClick} className={`${on ? 'btn-primary' : 'btn-secondary'} flex-1 !px-1.5`}>{label}</button>
  )
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="label">Day</legend>
      <div className="flex gap-2">
        {chip('Today', !picking && value === today, () => { setPicking(false); onChange(today) })}
        {chip('Yesterday', !picking && value === yesterday, () => { setPicking(false); onChange(yesterday) })}
        {chip('Pick a date', picking, () => setPicking(true))}
      </div>
      {picking && <input type="date" aria-label="Date" required value={value} onChange={e => onChange(e.target.value)} className="input" />}
    </fieldset>
  )
}
