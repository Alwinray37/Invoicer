import { DEFAULT_LOOK } from '../../convex/lib/look'
import { formatDate } from '../lib/dates'
import { lookStyle } from '../lib/look'
import { money } from '../lib/money'
import { sumMoney } from '../lib/totals'

// Each template here has a twin in lib/generatePDF.js. They share the words,
// columns and sums, and differ only in how those are laid out.

const LONG = 'MMMM d, yyyy'
const lines = 'whitespace-pre-line [overflow-wrap:anywhere]'

/** Everything a template prints, worked out once. */
function read(doc, look) {
  const invoice = doc.type === 'invoice'
  const isVoid = doc.status === 'void'
  const cash = value => money(value, doc.currency)
  const balance = invoice && !isVoid ? Math.max(sumMoney([doc.total_amount, -doc.paid]), 0) : 0
  return {
    invoice, isVoid, cash, balance,
    title: invoice ? look.invoice_title || 'Invoice' : 'Estimate',
    dates: [
      doc.issued_date && `Issued ${formatDate(doc.issued_date, LONG)}`,
      !invoice && doc.sent_at && `Sent ${formatDate(doc.sent_at, LONG)}`,
      doc.due_date && `${invoice ? 'Due' : 'Good until'} ${formatDate(doc.due_date, LONG)}`,
    ].filter(Boolean),
    // The one number the client is looking for.
    sumLabel: isVoid ? 'Void, nothing due' : invoice ? 'Balance due' : 'Total',
    sum: cash(invoice ? balance : doc.total_amount),
    showDates: invoice && look.show_dates,
    showHours: invoice && look.show_hours && doc.billing_type !== 'flat',
  }
}

function Logo({ look, name, className = 'h-12' }) {
  return look.logo_url ? <img src={look.logo_url} alt={name} className={`${className} w-auto max-w-[220px] object-contain object-left`} /> : null
}

function Title({ facts, className }) {
  return <h2 className={`[overflow-wrap:anywhere] ${className}`}>{facts.title}{facts.isVoid && <span className="ml-2 align-middle inline-block rounded bg-danger text-white px-2 py-0.5 text-sm font-body font-semibold">Void</span>}</h2>
}

function Party({ label, name, more }) {
  return (
    <div className={`flex-1 basis-[180px] flex flex-col gap-0.5 ${lines}`}>
      <span className="text-sm opacity-75">{label}</span>
      <strong className="font-semibold">{name}</strong>
      {more.filter(Boolean).map(line => <span key={line}>{line}</span>)}
    </div>
  )
}
const From = ({ doc }) => <Party label="From" name={doc.from.name} more={[doc.from.email, doc.from.address]} />
const To = ({ doc }) => <Party label="To" name={doc.to.name} more={[doc.to.contact_name, doc.to.address]} />

const TABLES = {
  banner: { head: 'text-muted border-b border-field', row: 'border-b border-border', foot: 'border-t border-field' },
  classic: { head: 'border-y border-ink', row: 'border-b border-border', foot: 'border-t-[3px] border-double border-ink' },
  minimal: { head: 'text-muted', row: 'border-t border-border', foot: 'border-t border-ink' },
  bold: { head: 'bg-ink text-white', row: 'border-b border-border even:bg-soft/50', foot: 'border-t-2 border-ink' },
  sidebar: { head: 'text-muted border-b-2 border-accent', row: 'border-b border-border', foot: '' },
}

function Items({ doc, facts, template, onEditItem }) {
  const { invoice, showDates, showHours, cash } = facts
  const style = TABLES[template]
  const cell = 'px-2.5 py-3 align-top'
  const wide = 'hidden @lg:table-cell whitespace-nowrap'
  return (
    <div className="overflow-x-auto -mx-2.5">
      <table className="w-full border-collapse text-left [&_.num]:text-right">
        <thead>
          <tr className={`${style.head} text-sm [&>th]:font-semibold`}>
            <th className={`${cell} !py-2`}>Work</th>
            {showDates && <th className={`${cell} !py-2 ${wide}`}>Date</th>}
            {showHours && <th className={`${cell} !py-2 num`}>Hours</th>}
            <th className={`${cell} !py-2 num`}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {doc.items.map((item, i) => (
            <tr key={item._id ?? i} className={style.row}>
              <td className={`${cell} ${lines}`}>
                {onEditItem ? <button type="button" onClick={() => onEditItem(item)} aria-label={`Edit: ${item.description}`} className="text-left hover:underline underline-offset-[3px]">{item.description}</button> : item.description}
                {showDates && <span className="@lg:hidden block text-sm text-muted">{formatDate(item.date, 'MMM d')}</span>}
              </td>
              {showDates && <td className={`${cell} ${wide}`}>{formatDate(item.date, 'MMM d')}</td>}
              {showHours && <td className={`${cell} num`}>{item.hours > 0 ? item.hours.toFixed(2) : ''}</td>}
              <td className={`${cell} num whitespace-nowrap`}>{cash(item.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className={`${style.foot} [&>*]:font-semibold`}>
            <th scope="row" className={cell}>Total</th>
            {showDates && <td className={`${cell} ${wide}`} />}
            {showHours && <td className={`${cell} num`}>{Number(doc.total_hours ?? 0).toFixed(2)}</td>}
            <td className={`${cell} num whitespace-nowrap`}>{cash(doc.total_amount)}</td>
          </tr>
        </tfoot>
      </table>
      {invoice && facts.isVoid && doc.items.length === 0 && <p className="text-muted px-2.5">This invoice was voided before its work was kept on record.</p>}
    </div>
  )
}

/** What is left to pay. An estimate has its total in the table already. */
function Due({ doc, facts, className = '', big = 'text-[34px]' }) {
  if (!facts.invoice) return null
  return (
    <div className={`self-end text-right flex flex-col gap-1 ${className}`}>
      {doc.paid > 0 && <span>Paid {facts.cash(doc.paid)}</span>}
      <span>{facts.sumLabel}</span>
      <strong className={`money ${big}`}>{facts.sum}</strong>
    </div>
  )
}

const PayTo = ({ doc, facts }) => doc.from.payment_details && facts.balance > 0 ? <p className={lines}>Pay to: {doc.from.payment_details}</p> : null

function Ending({ doc, look, className = '' }) {
  return (
    <>
      {doc.notes && <p className={`max-w-[60ch] ${lines}`}>{doc.notes}</p>}
      {look.invoice_footer && <p className={`text-sm text-muted border-t border-border pt-4 ${lines} ${className}`}>{look.invoice_footer}</p>}
    </>
  )
}

const BODY = 'px-5 py-6 @xl:px-9 @xl:pt-[30px] @xl:pb-9 flex flex-col gap-[26px]'

function Banner({ doc, look, facts, ...rest }) {
  return (
    <>
      {look.logo_url && <div className="px-5 @xl:px-9 py-5"><Logo look={look} name={doc.from.name} /></div>}
      <header className="bg-accent text-on-accent px-5 py-6 @xl:px-9 @xl:py-[30px] flex flex-wrap justify-between gap-4">
        <div className="flex flex-col gap-1"><Title facts={facts} className="text-[28px] !leading-[1.1]" /><span>{doc.number}</span></div>
        <div className="@xl:text-right flex flex-col gap-1">{facts.dates.map(date => <span key={date}>{date}</span>)}</div>
      </header>
      <div className={BODY}>
        <div className="flex flex-wrap gap-6"><From doc={doc} /><To doc={doc} /></div>
        <Items {...{ doc, facts }} template="banner" {...rest} />
        <Due {...{ doc, facts }} />
        <PayTo {...{ doc, facts }} />
        <Ending {...{ doc, look }} />
      </div>
    </>
  )
}

function Classic({ doc, look, facts, ...rest }) {
  return (
    <div className={BODY}>
      <header className="flex flex-wrap items-start justify-between gap-5">
        {look.logo_url ? <Logo look={look} name={doc.from.name} className="h-14" /> : <span className="font-display font-bold text-xl [overflow-wrap:anywhere]">{doc.from.name}</span>}
        <div className="@lg:text-right flex flex-col gap-0.5">
          <Title facts={facts} className="text-[32px] !leading-[1.1] text-accent-ink" />
          <span className="font-semibold">{doc.number}</span>
          {facts.dates.map(date => <span key={date}>{date}</span>)}
        </div>
      </header>
      <div className="flex flex-wrap gap-6 border-t-[3px] border-double border-accent-ink pt-5"><From doc={doc} /><To doc={doc} /></div>
      <Items {...{ doc, facts }} template="classic" {...rest} />
      <Due {...{ doc, facts }} />
      <PayTo {...{ doc, facts }} />
      <Ending {...{ doc, look }} className="text-center" />
    </div>
  )
}

function Minimal({ doc, look, facts, ...rest }) {
  return (
    <div className={`${BODY} !gap-9 @xl:!p-12`}>
      <Logo look={look} name={doc.from.name} className="h-9" />
      <header className="flex flex-col gap-2">
        <Title facts={{ ...facts, title: `${facts.title} ${doc.number}` }} className="!font-body !font-semibold text-[17px]" />
        <strong className="money text-[46px] @xl:text-[60px]">{facts.sum}</strong>
        <span className="text-muted">{[facts.isVoid ? facts.sumLabel : facts.invoice && doc.paid > 0 && `${facts.cash(doc.paid)} paid`, ...facts.dates].filter(Boolean).join(', ')}</span>
      </header>
      <div className="flex flex-wrap gap-6"><From doc={doc} /><To doc={doc} /></div>
      <Items {...{ doc, facts }} template="minimal" {...rest} />
      <PayTo {...{ doc, facts }} />
      <Ending {...{ doc, look }} />
    </div>
  )
}

function Bold({ doc, look, facts, ...rest }) {
  return (
    <>
      <header className="bg-ink text-white px-5 py-7 @xl:px-9 @xl:py-10 flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {look.logo_url ? <span className="bg-white rounded p-2"><Logo look={look} name={doc.from.name} className="h-9" /></span> : <span className="font-semibold text-lg [overflow-wrap:anywhere]">{doc.from.name}</span>}
          <span className="text-lg">{doc.number}</span>
        </div>
        <Title facts={facts} className="text-[46px] @xl:text-[76px] !leading-[0.95] tracking-[-0.03em]" />
      </header>
      <div className="bg-accent text-on-accent px-5 py-4 @xl:px-9 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <span className="flex flex-col">{facts.dates.map(date => <span key={date}>{date}</span>)}</span>
        <span className="flex flex-col @lg:items-end"><span className="text-sm">{facts.sumLabel}</span><strong className="money text-[32px]">{facts.sum}</strong></span>
      </div>
      <div className={BODY}>
        <div className="flex flex-wrap gap-6"><From doc={doc} /><To doc={doc} /></div>
        <Items {...{ doc, facts }} template="bold" {...rest} />
        {facts.invoice && doc.paid > 0 && <p className="self-end text-right">Paid {facts.cash(doc.paid)}</p>}
        <PayTo {...{ doc, facts }} />
        <Ending {...{ doc, look }} />
      </div>
    </>
  )
}

function Sidebar({ doc, look, facts, ...rest }) {
  return (
    <div className="@xl:grid @xl:grid-cols-[minmax(0,34%)_minmax(0,1fr)] flex-1">
      <header className="bg-accent text-on-accent px-5 py-6 @xl:px-7 @xl:py-9 flex flex-col gap-7">
        {look.logo_url && <span className="bg-white rounded p-2.5 self-start"><Logo look={look} name={doc.from.name} className="h-10" /></span>}
        <div className="flex flex-col gap-1">
          <Title facts={facts} className="text-[30px] !leading-[1.1]" />
          <span>{doc.number}</span>
          <span className="flex flex-col mt-2">{facts.dates.map(date => <span key={date}>{date}</span>)}</span>
        </div>
        <div className="flex flex-wrap @xl:flex-col gap-6 [&>*]:!basis-[130px] @xl:[&>*]:!basis-auto @xl:[&>*]:!flex-none"><From doc={doc} /><To doc={doc} /></div>
      </header>
      <div className="px-5 py-6 @xl:px-8 @xl:py-9 flex flex-col gap-[26px]">
        <Items {...{ doc, facts }} template="sidebar" {...rest} />
        <Due {...{ doc, facts }} big="text-[38px]" />
        <PayTo {...{ doc, facts }} />
        <Ending {...{ doc, look }} />
      </div>
    </div>
  )
}

const TEMPLATE = { banner: Banner, classic: Classic, minimal: Minimal, bold: Bold, sidebar: Sidebar }

/** An invoice or estimate as the client sees it. `doc` comes from lib/documents. */
export default function Paper({ doc, onEditItem }) {
  const look = { ...DEFAULT_LOOK, ...doc.look }
  const Template = TEMPLATE[look.template] ?? Banner
  return (
    <div className="@container">
      <article style={lookStyle(look)} data-template={look.template} className="bg-white text-ink font-body rounded shadow-[0_1px_2px_rgba(14,14,14,.16)] overflow-hidden flex flex-col">
        <Template {...{ doc, look, onEditItem }} facts={read(doc, look)} />
      </article>
    </div>
  )
}
