import { useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { money, parseMoney } from '../lib/money'
import { starterEmail } from '../lib/messages'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { Dialog } from './Sheet'
import { Check, Field } from './ui'

/** Logs a payment, or edits `payment`. */
export default function PaymentForm({ invoiceId, doc, balance, payment, onClose }) {
  const { settings, today, can_email } = useBook()
  const add = useMutation(api.payments.add)
  const update = useMutation(api.payments.update)
  const send = useAction(api.email.send)
  const { busy, error, save, setError } = useSave()
  const canReceipt = !payment && can_email && Boolean(doc.to.email)
  const [form, setForm] = useState({
    amount: String(payment?.amount ?? (balance || '')),
    date: payment?.date ?? today,
    note: payment?.note ?? '',
  })
  const [receipt, setReceipt] = useState(false)
  const [saved, setSaved] = useState(false) // the payment is in, but its receipt failed
  const set = key => e => setForm({ ...form, [key]: e.target.value })
  const first = doc.to.contact_name.split(' ')[0] || doc.to.name

  async function submit() {
    const ok = await save(async () => {
      const amount = parseMoney(form.amount)
      if (!(amount > 0)) throw 'Please enter a valid payment amount.'
      if (payment) await update({ paymentId: payment._id, ...form, amount })
      else if (!saved) await add({ invoiceId, ...form, amount })
    })
    if (!ok) return
    if (receipt) {
      setSaved(true)
      const sent = await save(() =>
        send({ kind: 'receipt', id: invoiceId, to: doc.to.email, pdf: null, ...starterEmail('receipt', doc, { today, businessName: settings.business_name }) }))
      if (!sent) return setError("The payment is saved, but the receipt couldn't be sent. Try again, or close this.")
    }
    toast(receipt ? 'Payment saved and receipt sent' : 'Payment saved')
    onClose()
  }

  return (
    <Dialog
      title={payment ? 'Edit payment' : 'Log payment'} intro={`Invoice ${doc.number}${doc.to.name ? `, ${doc.to.name}` : ''}`}
      submit={saved ? 'Send receipt' : 'Save payment'} {...{ busy, error, onClose }} onSubmit={submit}
    >
      <p className="flex justify-between text-[17px]"><span>Balance due</span><strong className="font-semibold">{money(balance, doc.currency)}</strong></p>
      <fieldset disabled={saved} className="contents">
        <div className="grid grid-cols-2 gap-3.5">
          <Field label="Amount" inputMode="decimal" required value={form.amount} onChange={set('amount')} />
          <Field label="Date received" type="date" required value={form.date} onChange={set('date')} />
        </div>
        <Field label="Note" maxLength={5000} placeholder="Bank transfer, check, cash" value={form.note} onChange={set('note')} />
        {canReceipt && <Check label={`Email ${first} a receipt`} sub={doc.to.email} checked={receipt} onChange={e => setReceipt(e.target.checked)} />}
      </fieldset>
    </Dialog>
  )
}
