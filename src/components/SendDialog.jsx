import { useState } from 'react'
import { useAction, useMutation } from 'convex/react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { downloadPDF, pdfAttachment, pdfName } from '../lib/documents'
import { mailtoLink, starterEmail } from '../lib/messages'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { Dialog } from './Sheet'
import { Check, Field } from './ui'

const TITLES = { invoice: 'Send invoice', reminder: 'Send reminder', estimate: 'Send estimate' }

/**
 * Sends an invoice, reminder or estimate. When email isn't set up on the
 * server, it helps the user send it from their own mail app instead.
 */
export default function SendDialog({ kind, id, doc, balance, onClose }) {
  const { settings, today, can_email: canEmail } = useBook()
  const send = useAction(api.email.send)
  const getLink = useAction(api.share.link)
  const invoiceSent = useMutation(api.invoices.markSent)
  const estimateSent = useMutation(api.estimates.markSent)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState(() => ({
    to: doc.to.email ?? '',
    ...starterEmail(kind, doc, { balance, today, businessName: settings.business_name }),
  }))
  const [attach, setAttach] = useState(true)
  const [link, setLink] = useState('')
  const [copied, setCopied] = useState(false)
  const set = key => e => setForm({ ...form, [key]: e.target.value })
  const what = kind === 'estimate' ? 'estimate' : 'invoice'

  async function submit() {
    const ok = await save(async () => {
      if (canEmail) return send({ kind, id, ...form, pdf: attach ? await pdfAttachment(doc) : null })
      if (kind === 'estimate') return estimateSent({ estimateId: id })
      return invoiceSent({ invoiceId: id, kind })
    })
    if (!ok) return
    toast(!canEmail ? 'Marked as sent' : { invoice: 'Invoice sent', reminder: 'Reminder sent', estimate: 'Estimate sent' }[kind])
    onClose()
  }

  const fields = (
    <>
      <Field label="To" type="email" required={canEmail} placeholder="client@example.com" value={form.to} onChange={set('to')} />
      <Field label="Subject" required maxLength={200} value={form.subject} onChange={set('subject')} />
      <Field label="Message" as="textarea" rows={7} required maxLength={5000} value={form.message} onChange={set('message')} />
    </>
  )
  const intro = `${what === 'estimate' ? 'Estimate' : 'Invoice'} ${doc.number}${doc.to.name ? `, ${doc.to.name}` : ''}`

  if (canEmail) {
    return (
      <Dialog title={TITLES[kind]} intro={intro} submit="Send email" busyText="Sending…" {...{ busy, error, onClose }} onSubmit={submit}>
        {fields}
        <Check label="Attach the PDF" sub={pdfName(doc)} checked={attach} onChange={e => setAttach(e.target.checked)} />
      </Dialog>
    )
  }

  const withLink = `${form.message}\n\nView the ${what}: ${link}`
  return (
    <Dialog title={TITLES[kind]} intro={intro} submit={link ? "I've sent it" : undefined} {...{ busy, error, onClose }} onSubmit={submit}>
      {fields}
      {!link ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm text-muted">This goes out from your own email. First make a private link that {doc.to.name || 'your client'} can open without signing in.</p>
          <button type="button" disabled={busy} className="btn-primary" onClick={() => save(async () => setLink(await getLink({ kind: what, id })))}>{busy ? 'Making the link…' : 'Make the link'}</button>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <Field label="Private link" readOnly value={link} onFocus={e => e.target.select()} />
          <div className="flex flex-wrap gap-2.5">
            <a href={mailtoLink({ ...form, message: withLink })} className="btn-secondary flex-1">Open in my email</a>
            <button type="button" className="btn-secondary flex-1" onClick={() => save(async () => { await navigator.clipboard.writeText(link); setCopied(true) })}>{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" className="btn-secondary flex-1" onClick={() => save(() => downloadPDF(doc))}>Get the PDF</button>
          </div>
          <p className="text-sm text-muted">Press “I've sent it” afterwards, so Invoicer keeps track.</p>
        </div>
      )}
    </Dialog>
  )
}
