import { Link } from 'react-router-dom'
import { dayLabel } from '../lib/dates'
import { money } from '../lib/money'
import { dueText, invoiceStatus, owed } from '../lib/status'
import SwipeRow from './SwipeRow'
import { Tag } from './ui'

/** Shortcuts behind an invoice's row. */
const shortcuts = invoice => (owed(invoice) > 0 ? [
  { label: 'Remind', icon: 'send', to: `/invoices/${invoice._id}?send=reminder` },
  { label: 'Paid', icon: 'coins', primary: true, to: `/invoices/${invoice._id}?pay=1` },
] : [])

/** Invoices as a list, for phones. */
export function InvoiceRows({ invoices, today, currency, title, sub, className }) {
  return (
    <ul className={className}>
      {invoices.map(invoice => (
        <li key={invoice._id} className="border-t border-border first:border-0">
          <SwipeRow acts={shortcuts(invoice)}><Link to={`/invoices/${invoice._id}`} draggable="false" className="flex justify-between gap-3 py-3 select-none">
            <span className="min-w-0 flex flex-col">
              <strong className="font-semibold">{title(invoice)}</strong>
              <span className="text-sm text-muted">{[sub?.(invoice), owed(invoice) > 0 && dueText(invoice, today)].filter(Boolean).join('. ')}</span>
            </span>
            <span className="flex flex-col items-end gap-1">
              <strong className="font-semibold">{money(invoice.total_amount, invoice.job?.currency ?? currency)}</strong>
              <Tag>{invoiceStatus(invoice, today)}</Tag>
            </span>
          </Link></SwipeRow>
        </li>
      ))}
    </ul>
  )
}

export function InvoiceTable({ invoices, today, currency, showJob }) {
  return (
    <>
    <div className="overflow-x-auto -mx-2.5 max-md:hidden">
      <table className="table min-w-[480px]">
        <thead><tr><th>Invoice</th>{showJob ? <th>Job</th> : <th>Issued</th>}<th>Due</th><th>Status</th><th className="num">Amount</th></tr></thead>
        <tbody>
          {invoices.map(invoice => (
            <tr key={invoice._id}>
              <th scope="row"><Link to={`/invoices/${invoice._id}`} className="link">{invoice.invoice_number}</Link></th>
              <td>{showJob ? invoice.job?.name : dayLabel(invoice.issued_date, today)}</td>
              <td>{invoice.due_date ? dayLabel(invoice.due_date, today) : 'Not set'}</td>
              <td><Tag>{invoiceStatus(invoice, today)}</Tag></td>
              <td className="num">{money(invoice.total_amount, invoice.job?.currency ?? currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <InvoiceRows invoices={invoices} today={today} currency={currency} title={invoice => `Invoice ${invoice.invoice_number}`} className="md:hidden" />
    </>
  )
}
