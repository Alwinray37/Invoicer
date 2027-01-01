import { dayLabel, daysBetween, formatDate, plural } from './dates'
import { sumMoney } from './totals'

export const JOB_STATUSES = { lead: 'Lead', quoted: 'Quoted', active: 'Active', done: 'Done', archived: 'Archived' }

export const owed = invoice =>
  invoice.status === 'unpaid' || invoice.status === 'partial'
    ? Math.max(sumMoney([invoice.total_amount, -invoice.paid]), 0)
    : 0

export const isOverdue = (invoice, today) =>
  owed(invoice) > 0 && Boolean(invoice.due_date) && invoice.due_date < today

/** The word shown on an invoice. "Overdue" is worked out from today's date. */
export function invoiceStatus(invoice, today) {
  if (isOverdue(invoice, today)) return 'Overdue'
  return { draft: 'Draft', unpaid: 'Unpaid', partial: 'Partly paid', paid: 'Paid', void: 'Void' }[invoice.status]
}

/** "2 days overdue", "Due today", "Due Monday" or "Due January 22". */
export function dueText(invoice, today) {
  if (!invoice.due_date) return 'No due date'
  const days = daysBetween(today, invoice.due_date)
  if (days < 0) return `${plural(-days, 'day')} overdue`
  if (days === 0) return 'Due today'
  if (days === 1) return 'Due tomorrow'
  if (days < 7) return `Due ${formatDate(invoice.due_date, 'EEEE')}`
  return `Due ${dayLabel(invoice.due_date, today)}`
}

/** Overdue first, then by due date. Invoices without a date go last. */
export const byDue = (a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999')

export function agoText(timestamp, today) {
  const days = daysBetween(formatDate(timestamp, 'yyyy-MM-dd'), today)
  if (days <= 0) return 'today'
  if (days === 1) return 'yesterday'
  return `${days} days ago`
}

export function termsText(days) {
  return days === 0 ? 'On receipt' : plural(days, 'day')
}
