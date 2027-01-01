import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { termsOptions } from '../components/ClientForm'
import { CURRENCIES } from '../components/JobForm'
import { SignOutButton } from '../components/Layout'
import { Check, Field, FormError, PageHead } from '../components/ui'
import { parseMoney } from '../lib/money'
import { termsText } from '../lib/status'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { LegalLinks } from './LegalPage'

function Part({ title, about, children }) {
  return (
    <section className="card flex flex-wrap gap-x-8 gap-y-5">
      <div className="flex-1 basis-[220px] flex flex-col gap-1.5"><h2>{title}</h2><p className="text-sm text-muted">{about}</p></div>
      <div className="flex-[3] basis-[min(420px,100%)] min-w-0 flex flex-col gap-3.5">{children}</div>
    </section>
  )
}

export default function SettingsPage() {
  const { settings, can_email, is_admin } = useBook()
  const saveSettings = useMutation(api.account.saveSettings)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState({ ...settings, hourly_rate: settings.hourly_rate ? String(settings.hourly_rate) : '' })
  const [done, setDone] = useState(false)
  const change = fields => { setDone(false); setForm({ ...form, ...fields }) }
  const field = key => ({ value: form[key], onChange: e => change({ [key]: e.target.value }) })
  const box = key => ({ checked: form[key], disabled: !can_email && !form[key], onChange: e => change({ [key]: e.target.checked }) })

  async function submit(e) {
    e.preventDefault()
    setDone(await save(async () => {
      const hourly_rate = form.hourly_rate.trim() ? parseMoney(form.hourly_rate) : 0
      if (Number.isNaN(hourly_rate)) throw 'Please enter a valid rate.'
      // Suggested numbers follow on by themselves. Only keep one that was typed.
      const own = key => (form[key] === settings[key] ? '' : form[key])
      await saveSettings({
        ...form, hourly_rate, terms_days: Number(form.terms_days),
        next_invoice_number: own('next_invoice_number'), next_estimate_number: own('next_estimate_number'),
      })
    }))
  }

  return (
    <form className="contents" onSubmit={submit}>
      <PageHead title="Settings">
        <span role="status" className="self-center text-muted">{done && 'Saved'}</span>
        <button type="submit" disabled={busy} className="btn-primary">{busy ? 'Saving…' : 'Save changes'}</button>
      </PageHead>
      <FormError>{error}</FormError>
      <Part title="Your business" about="Shown on every invoice and estimate.">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label="Business name" maxLength={200} {...field('business_name')} />
          <Field label="Email" type="email" {...field('email')} />
        </div>
        <Field label="Address" as="textarea" rows={3} maxLength={1000} {...field('address')} />
      </Part>
      <Part title="Getting paid" about="Filled in for you on each new invoice.">
        <Field label="Payment details" as="textarea" rows={3} maxLength={2000} hint="How clients should pay you, such as a bank account or payment link. Clients can see this." {...field('payment_details')} />
        <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label="Payment terms" as="select" {...field('terms_days')}>{termsOptions(settings.terms_days).map(d => <option key={d} value={d}>{termsText(d)}</option>)}</Field>
          <Field label="Currency" as="select" {...field('currency')}>{[...new Set([...CURRENCIES, settings.currency])].map(c => <option key={c}>{c}</option>)}</Field>
          <Field label="Next invoice number" maxLength={50} {...field('next_invoice_number')} />
          <Field label="Next estimate number" maxLength={50} {...field('next_estimate_number')} />
        </div>
      </Part>
      <Part title="New jobs" about="You can change these on any job.">
        <div className="grid sm:grid-cols-2 gap-3.5">
          <Field label="Billing" as="select" {...field('billing_type')}><option value="hourly">Hourly</option><option value="flat">Flat fee</option></Field>
          <Field label="Hourly rate" inputMode="decimal" placeholder="0.00" {...field('hourly_rate')} />
        </div>
      </Part>
      <Part title="Reminders" about="Emails go to the client from Invoicer.">
        <div>
          {!can_email && <p className="text-muted mb-2">Automatic emails aren't set up yet, so these are off. You can still send invoices and reminders from your own email.</p>}
          <Check label="Remind clients on the due date" {...box('remind_on_due')} />
          <Check label="Remind clients every 7 days once overdue" {...box('remind_weekly')} />
          <Check label="Tell me when a client opens an invoice" {...box('notify_opened')} />
        </div>
      </Part>
      <div className="flex flex-wrap gap-2">
        {is_admin && <Link to="/admin" className="btn-secondary">Admin</Link>}
        <SignOutButton className="btn-secondary" />
      </div>
      <LegalLinks />
    </form>
  )
}
