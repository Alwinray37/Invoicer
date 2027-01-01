import { dayLabel, daysBetween } from './dates'
import { money } from './money'

/**
 * The email each kind of message starts out as. The user can change all of it.
 * `doc` is an invoice or estimate from lib/documents.
 */
export function starterEmail(kind, doc, { balance, today, businessName }) {
  const first = doc.to.contact_name.split(' ')[0]
  const hello = first ? `Hi ${first},` : 'Hi,'
  const bye = businessName ? `\n\nThanks,\n${businessName}` : '\n\nThanks'
  const amount = money(balance ?? doc.total_amount, doc.currency)
  const day = date => dayLabel(date, today)
  const write = (subject, body) => ({ subject, message: `${hello}\n\n${body}${bye}` })

  if (kind === 'estimate') {
    const until = doc.due_date ? ` It's good until ${day(doc.due_date)}.` : ''
    return write(`Estimate ${doc.number}`, `Here is estimate ${doc.number} for ${amount}.${until} If you'd like to go ahead, just reply to say so.`)
  }
  if (kind === 'receipt') {
    return write(`Payment received for invoice ${doc.number}`, `Thank you for your payment on invoice ${doc.number}.`)
  }
  if (kind === 'reminder') {
    const days = doc.due_date ? daysBetween(doc.due_date, today) : null
    if (days > 0) {
      return write(`Invoice ${doc.number} is overdue`, `Invoice ${doc.number} for ${amount} was due on ${day(doc.due_date)}. Could you let me know when to expect payment?`)
    }
    const due = days === null ? '' : days === 0 ? ' is due today' : ` is due on ${day(doc.due_date)}`
    return write(`Reminder: invoice ${doc.number}`, due ? `A quick reminder that invoice ${doc.number} for ${amount}${due}.` : `A quick reminder about invoice ${doc.number} for ${amount}.`)
  }
  const due = doc.due_date ? ` It's due on ${day(doc.due_date)}.` : ''
  return write(`Invoice ${doc.number}`, `Here is invoice ${doc.number} for ${amount}.${due}`)
}

/** Opens the user's own mail app with everything filled in. */
export const mailtoLink = ({ to, subject, message }) =>
  `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message.replace(/\r?\n/g, '\r\n'))}`
