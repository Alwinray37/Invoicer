import { useNavigate } from 'react-router-dom'
import { jobLabel } from '../components/TodoList'
import { DayPicker, useWorkForm } from '../components/WorkForm'
import { Field, FormError, PageHead } from '../components/ui'
import { money } from '../lib/money'

/** Logging work on a phone: one screen, big buttons. */
export default function LogPage() {
  const navigate = useNavigate()
  const work = useWorkForm({ onSaved: jobId => navigate(`/jobs/${jobId}`) })
  const { form, set, setForm, job, choices, hourly, hours, rate, priced, amount } = work
  const step = by => setForm({ ...form, hours: String(Math.max((Number(form.hours) || 0) + by, 0)) })
  const stepper = 'btn-secondary w-14 !min-h-[56px] !p-0 text-2xl'

  if (choices.length === 0) {
    return <><PageHead title="Log work" /><p className="card">Add a job first, then log your work on it here.</p></>
  }
  return (
    <form className="flex flex-col gap-4 w-full max-w-[520px]" onSubmit={e => { e.preventDefault(); work.submit() }}>
      <PageHead title="Log work" back={['Today', '/']} />
      <Field label="Job" as="select" value={form.jobId} onChange={set('jobId')}>
        {choices.map(j => <option key={j._id} value={j._id}>{jobLabel(j)}</option>)}
      </Field>
      <Field label="What did you do?" as="textarea" rows={3} required maxLength={2000} value={form.description} onChange={set('description')} />
      <DayPicker value={form.date} onChange={date => setForm({ ...form, date })} />
      <div>
        <label htmlFor="log-hours" className="label">{hourly ? 'Hours' : 'Hours (optional)'}</label>
        <div className="flex items-center gap-3 bg-white rounded-card p-3">
          <button type="button" aria-label="Quarter hour less" onClick={() => step(-0.25)} className={stepper}>−</button>
          <input id="log-hours" inputMode="decimal" placeholder="0" value={form.hours} onChange={set('hours')} className="flex-1 min-w-0 text-center text-[44px] font-semibold leading-none tracking-[-0.03em] bg-transparent rounded" />
          <button type="button" aria-label="Quarter hour more" onClick={() => step(0.25)} className={stepper}>+</button>
        </div>
      </div>
      {!priced && <Field label={hourly ? 'Or a set amount' : 'Amount'} inputMode="decimal" placeholder="0.00" value={form.amount} onChange={set('amount')} />}
      {priced && job && (
        <p className="flex justify-between text-[17px]"><span>At {money(rate, job.currency)} an hour</span><strong className="font-semibold">{money(hours > 0 ? amount : 0, job.currency)}</strong></p>
      )}
      <FormError>{work.error}</FormError>
      <button type="submit" disabled={work.busy} className="btn-primary !min-h-[52px]">{work.busy ? 'Saving…' : 'Save work'}</button>
    </form>
  )
}
