import { useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { parseMoney } from '../lib/money'
import { termsText } from '../lib/status'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { Dialog } from './Sheet'
import { Field } from './ui'

export const TERMS = [0, 7, 14, 30, 45, 60]

/** Terms to choose from, always including the ones already set. */
export const termsOptions = current =>
  [...new Set([...TERMS, ...(current == null ? [] : [current])])].sort((a, b) => a - b)

export default function ClientForm({ client, onClose, onCreated }) {
  const { settings } = useBook()
  const create = useMutation(api.clients.create)
  const update = useMutation(api.clients.update)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState({
    name: client?.name ?? '', contact_name: client?.contact_name ?? '', email: client?.email ?? '',
    phone: client?.phone ?? '', address: client?.address ?? '',
    hourly_rate: client?.hourly_rate == null ? '' : String(client.hourly_rate),
    terms_days: client?.terms_days == null ? '' : String(client.terms_days),
  })
  const set = key => e => setForm({ ...form, [key]: e.target.value })

  async function submit() {
    const ok = await save(async () => {
      const rate = form.hourly_rate.trim() ? parseMoney(form.hourly_rate) : null
      if (Number.isNaN(rate)) throw 'Please enter a valid rate.'
      const fields = { ...form, hourly_rate: rate, terms_days: form.terms_days === '' ? null : Number(form.terms_days) }
      if (client) await update({ clientId: client._id, ...fields })
      else onCreated?.(await create(fields))
    })
    if (ok) onClose()
  }

  return (
    <Dialog title={client ? 'Edit client' : 'New client'} submit={client ? 'Save client' : 'Add client'} {...{ busy, error, onClose }} onSubmit={submit}>
      <Field label="Business or client name" required maxLength={200} value={form.name} onChange={set('name')} />
      <div className="grid sm:grid-cols-2 gap-3.5">
        <Field label="Contact person" maxLength={200} value={form.contact_name} onChange={set('contact_name')} />
        <Field label="Phone" type="tel" maxLength={50} value={form.phone} onChange={set('phone')} />
      </div>
      <Field label="Email" type="email" value={form.email} onChange={set('email')} />
      <Field label="Address" as="textarea" rows={2} maxLength={1000} value={form.address} onChange={set('address')} />
      <div className="grid grid-cols-2 gap-3.5">
        <Field label="Usual rate" inputMode="decimal" placeholder={settings.hourly_rate ? String(settings.hourly_rate) : '0.00'} value={form.hourly_rate} onChange={set('hourly_rate')} />
        <Field label="Payment terms" as="select" value={form.terms_days} onChange={set('terms_days')}>
          <option value="">Same as Settings</option>
          {termsOptions(client?.terms_days).map(days => <option key={days} value={days}>{termsText(days)}</option>)}
        </Field>
      </div>
    </Dialog>
  )
}
