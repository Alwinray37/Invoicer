import { formatDate } from '../lib/dates'
import { money } from '../lib/money'
import { sumMoney } from '../lib/totals'

const LONG = 'MMMM d, yyyy'

/** An invoice or estimate as the client sees it. `doc` comes from lib/documents. */
export default function Paper({ doc, onEditItem }) {
  const invoice = doc.type === 'invoice'
  const hourly = invoice && doc.billing_type !== 'flat'
  const cash = value => money(value, doc.currency)
  const balance = invoice && doc.status !== 'void' ? Math.max(sumMoney([doc.total_amount, -doc.paid]), 0) : 0
  return (
    <article className="bg-white rounded shadow-[0_1px_2px_rgba(14,14,14,.16)] overflow-hidden flex flex-col">
      <header className="bg-accent px-5 py-6 md:px-9 md:py-[30px] flex flex-wrap justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="text-[28px] !leading-[1.1]">{invoice ? 'Invoice' : 'Estimate'}{doc.status === 'void' && <span className="text-danger"> (void)</span>}</h2>
          <span>{doc.number}</span>
        </div>
        <div className="md:text-right flex flex-col gap-1">
          {doc.issued_date && <span>Issued {formatDate(doc.issued_date, LONG)}</span>}
          {!invoice && doc.sent_at && <span>Sent {formatDate(doc.sent_at, LONG)}</span>}
          {doc.due_date && <span>{invoice ? 'Due' : 'Good until'} {formatDate(doc.due_date, LONG)}</span>}
        </div>
      </header>
      <div className="px-5 py-6 md:px-9 md:pt-[30px] md:pb-9 flex flex-col gap-[26px]">
        <div className="flex flex-wrap gap-6">
          {[['From', [doc.from.email, doc.from.address], doc.from.name], ['To', [doc.to.contact_name, doc.to.address], doc.to.name]].map(([label, lines, name]) => (
            <div key={label} className="flex-1 basis-[180px] flex flex-col gap-0.5 whitespace-pre-line [overflow-wrap:anywhere]">
              <span className="text-sm text-muted">{label}</span>
              <strong className="font-semibold">{name}</strong>
              {lines.filter(Boolean).map(line => <span key={line}>{line}</span>)}
            </div>
          ))}
        </div>
        <div className="overflow-x-auto -mx-2.5">
          <table className="table">
            <thead><tr><th>Work</th>{invoice && <th className="max-sm:hidden">Date</th>}{hourly && <th className="num">Hours</th>}<th className="num">Amount</th></tr></thead>
            <tbody>
              {doc.items.map((item, i) => (
                <tr key={item._id ?? i}>
                  <td className="whitespace-pre-line [overflow-wrap:anywhere]">
                    {onEditItem ? <button type="button" onClick={() => onEditItem(item)} aria-label={`Edit: ${item.description}`} className="text-left hover:underline underline-offset-[3px]">{item.description}</button> : item.description}
                    {invoice && <span className="sm:hidden block text-sm text-muted">{formatDate(item.date, 'MMM d')}</span>}
                  </td>
                  {invoice && <td className="max-sm:hidden whitespace-nowrap">{formatDate(item.date, 'MMM d')}</td>}
                  {hourly && <td className="num">{item.hours > 0 ? item.hours.toFixed(2) : ''}</td>}
                  <td className="num">{cash(item.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row">Total</th>
                {invoice && <td className="max-sm:hidden" />}
                {hourly && <td className="num">{Number(doc.total_hours ?? 0).toFixed(2)}</td>}
                <td className="num">{cash(doc.total_amount)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        {invoice && doc.status === 'void' && doc.items.length === 0 && <p className="text-muted">This invoice was voided before its work was kept on record.</p>}
        {invoice && (
          <div className="self-end text-right flex flex-col gap-1">
            {doc.paid > 0 && <span>Paid {cash(doc.paid)}</span>}
            <span>{doc.status === 'void' ? 'Void, nothing due' : 'Balance due'}</span>
            <strong className="money text-[34px]">{cash(balance)}</strong>
          </div>
        )}
        {doc.from.payment_details && balance > 0 && <p className="whitespace-pre-line [overflow-wrap:anywhere]">Pay to: {doc.from.payment_details}</p>}
        {doc.notes && <p className="whitespace-pre-line max-w-[60ch] [overflow-wrap:anywhere]">{doc.notes}</p>}
      </div>
    </article>
  )
}
