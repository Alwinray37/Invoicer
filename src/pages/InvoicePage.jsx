import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import LinkCard from '../components/LinkCard'
import Paper from '../components/Paper'
import PaymentForm from '../components/PaymentForm'
import SendDialog from '../components/SendDialog'
import WorkForm from '../components/WorkForm'
import { Dialog, Sheets } from '../components/Sheet'
import { Columns, FormError, History, PageHead, Spinner, Tag } from '../components/ui'
import { formatDate } from '../lib/dates'
import { downloadPDF, invoiceDoc } from '../lib/documents'
import { hoursText, money } from '../lib/money'
import { dueText, invoiceStatus, isOverdue } from '../lib/status'
import { invoiceBalance } from '../lib/totals'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

export default function InvoicePage() {
  const { invoiceId } = useParams()
  const { today, look } = useBook()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  // Live query: totals and status are worked out on the server and update here
  // by themselves. Undefined while loading, null if the invoice isn't ours.
  const data = useQuery(api.invoices.get, { invoiceId })
  const voidInvoice = useMutation(api.invoices.voidInvoice)
  const removeDraft = useMutation(api.invoices.removeDraft)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState(() => (params.has('pay') ? 'payment' : null))
  const [leaving, setLeaving] = useState(false)

  if (leaving) return <Spinner />
  if (data === null) return <NotFound what="Invoice" to="/invoices" />
  if (!data) return <Spinner />

  const { invoice, job, payments, activity } = data
  const { paid, balance: left } = invoiceBalance(invoice, payments)
  const balance = Math.max(left, 0)
  const view = { ...invoice, paid }
  const doc = invoiceDoc(data, paid, look)
  const cash = value => money(value, job.currency)
  const draft = invoice.status === 'draft'
  const isVoid = invoice.status === 'void'
  const open = invoice.status === 'unpaid' || invoice.status === 'partial'
  const late = isOverdue(view, today)

  // "Send" is in the address, so other screens can link straight to it.
  const asked = params.get('send')
  const sending = asked && !isVoid && (draft ? 'invoice' : open || asked === 'invoice' ? asked : null)
  const setSending = kind => setParams(kind ? { send: kind } : {}, { replace: true })
  const kind = sending === 'reminder' ? 'reminder' : 'invoice'

  // A swipe on the list opens this page with the payment form already up.
  function closePay() {
    setForm(null)
    if (params.has('pay')) setParams({}, { replace: true })
  }

  async function deleteDraft() {
    // The page's own data disappears before the answer arrives.
    setLeaving(true)
    if (await save(() => removeDraft({ invoiceId: invoice._id }))) navigate(`/jobs/${job._id}`, { replace: true })
    else setLeaving(false)
  }

  return (
    <>
      <PageHead title={`Invoice ${invoice.invoice_number}`} tag={<Tag>{invoiceStatus(view, today)}</Tag>} crumbs={[['Invoices', '/invoices'], [job.name, `/jobs/${job._id}`]]} back={['Invoices', '/invoices']} acts={[
        { label: 'Download PDF', short: 'PDF', icon: 'download', onClick: () => save(() => downloadPDF(doc)) },
        draft && { label: 'Edit', icon: 'edit', to: `/invoices/${invoice._id}/edit` },
        draft && { label: 'Send', icon: 'send', primary: true, onClick: () => setSending('invoice') },
        open && { label: invoice.sent_at ? 'Send reminder' : 'Send', short: invoice.sent_at ? 'Remind' : 'Send', icon: 'send', onClick: () => setSending(invoice.sent_at ? 'reminder' : 'invoice') },
        !draft && !isVoid && { label: 'Log payment', short: 'Payment', icon: 'coins', primary: true, onClick: () => setForm('payment') },
      ]} />
      <FormError>{error}</FormError>

      <Columns
        side={<>
          {!draft && !isVoid && (
            <section className="card flex flex-col gap-2.5">
              <h2>Payment</h2>
              <p className="money text-[34px]">{cash(balance)}</p>
              {balance > 0
                ? <p className={late ? 'text-danger font-semibold' : 'text-muted'}>{dueText(view, today)}</p>
                : <p className="text-muted">{left < 0 ? `Paid in full, with ${cash(-left)} extra` : 'Paid in full'}</p>}
              {payments.length === 0 && balance > 0 && <p className="text-sm text-muted">No payments yet. Part payments are fine: log each one as it arrives.</p>}
              <ul>
                {payments.map(payment => (
                  <li key={payment._id} className="flex items-center gap-3 py-2 border-t border-border">
                    <span className="flex-1 min-w-0 [overflow-wrap:anywhere]">{formatDate(payment.date, 'MMM d')}{payment.note && <span className="block text-sm text-muted">{payment.note}</span>}</span>
                    <strong className="font-semibold">{cash(payment.amount)}</strong>
                    <button type="button" onClick={() => setForm({ payment })} aria-label={`Edit payment of ${cash(payment.amount)}`} className="link text-sm">Edit</button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {draft && (
            <section className="card flex flex-col gap-3">
              <h2>Not sent yet</h2>
              <p>Your client doesn't owe this until you send it.</p>
              <button type="button" disabled={busy} className="btn-secondary self-start text-danger" onClick={deleteDraft}>Delete draft</button>
            </section>
          )}
          <section className="card flex flex-col gap-2">
            <h2>History</h2>
            <History entries={[...activity].sort((a, b) => (b.last_at ?? b._creationTime) - (a.last_at ?? a._creationTime))} empty="Nothing sent yet." />
          </section>
          <LinkCard kind="invoice" id={invoice._id} token={invoice.share_token} />
          {!draft && !isVoid && (
            <section className="card flex flex-col gap-3">
              <h2>Fix a mistake</h2>
              <p>Voiding keeps the invoice on record and makes its {invoice.total_hours > 0 ? hoursText(invoice.total_hours) : 'work'} ready to bill again.</p>
              <button type="button" className="btn-secondary self-start text-danger" onClick={() => setForm('void')}>Void invoice</button>
            </section>
          )}
        </>}
      >
        <Paper doc={doc} onEditItem={isVoid ? undefined : item => setForm({ item: { ...item, invoice_id: invoice._id } })} />
      </Columns>

      <Sheets>
      {sending && <SendDialog key={kind} kind={kind} id={invoice._id} doc={doc} balance={balance} onClose={() => setSending(null)} />}
      {form === 'payment' && !draft && !isVoid && <PaymentForm key="pay" invoiceId={invoice._id} doc={doc} balance={balance} onClose={() => closePay()} />}
      {form?.payment && <PaymentForm key="payment" invoiceId={invoice._id} doc={doc} balance={balance} payment={form.payment} onClose={() => setForm(null)} />}
      {form?.item && <WorkForm key="item" jobId={job._id} item={form.item} onClose={() => setForm(null)} />}
      {form === 'void' && (
        <Dialog
          key="void" title={`Void invoice ${invoice.invoice_number}?`} submit="Void invoice" {...{ busy, error }} onClose={() => setForm(null)}
          onSubmit={async () => (await save(() => voidInvoice({ invoiceId: invoice._id }))) && setForm(null)}
        >
          <p>It stays on record as void and can't be un-voided. {payments.length > 0 && 'Its payments stay on record too. '}The work goes back to being ready to bill.</p>
        </Dialog>
      )}
      </Sheets>
    </>
  )
}
