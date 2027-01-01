import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { InvoiceRows } from '../components/Invoices'
import { Chips, PageHead, Pick, Search, Tag } from '../components/ui'
import { addDays, dayLabel, plural } from '../lib/dates'
import { money, totalText } from '../lib/money'
import { byDue, dueText, invoiceStatus, isOverdue, owed } from '../lib/status'
import { useBook } from '../lib/useBook'

const STATUSES = [['', 'All invoices'], ['open', 'Not paid yet'], ['Overdue', 'Overdue'], ['Unpaid', 'Unpaid'], ['Partly paid', 'Partly paid'], ['Paid', 'Paid'], ['Draft', 'Draft'], ['Void', 'Void']]
const PERIODS = [['all', 'All time'], ['3m', 'Last 3 months'], ['year', 'This year'], ['last', 'Last year']]

export function inPeriod(date, period, today) {
  const year = Number(today.slice(0, 4))
  if (period === '3m') return date >= addDays(today, -92)
  if (period === 'year') return date.startsWith(String(year))
  if (period === 'last') return date.startsWith(String(year - 1))
  return true
}

function Tile({ label, invoices, today, alert }) {
  const next = [...invoices].sort(byDue)[0]
  return (
    <section className="flex-1 min-w-0 md:basis-[180px] bg-white md:rounded-card px-3.5 md:px-[22px] py-4 md:py-5 flex flex-col gap-1.5">
      <h2 className="font-body text-[13px] md:text-[15px] font-semibold">{label}</h2>
      <p className={`money text-[19px] md:text-[30px] !leading-[1.1] ${alert && invoices.length ? 'text-danger' : ''}`}>{totalText(invoices.map(i => [owed(i), i.job?.currency]))}</p>
      <p className="text-[13px] md:text-sm leading-snug text-muted">{plural(invoices.length, 'invoice')}{next && !alert && `, ${invoices.length > 1 ? 'next ' : ''}${dueText(next, today).replace(/^\w/, c => c.toLowerCase())}`}</p>
    </section>
  )
}

export default function InvoicesPage() {
  const { invoices, jobs, settings, today } = useBook()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [period, setPeriod] = useState('all')
  const status = params.get('status') ?? ''

  const open = invoices.filter(i => owed(i) > 0)
  const overdue = open.filter(i => isOverdue(i, today))
  const week = addDays(today, 7)
  const soon = open.filter(i => i.due_date && i.due_date >= today && i.due_date <= week)
  const later = open.filter(i => !i.due_date || i.due_date > week)

  const words = search.trim().toLowerCase()
  const shown = invoices.filter(i =>
    (!status || (status === 'open' ? owed(i) > 0 : invoiceStatus(i, today) === status)) &&
    inPeriod(i.issued_date, period, today) &&
    (!words || `${i.invoice_number} ${i.job?.name} ${i.job?.client_name}`.toLowerCase().includes(words)))
  const counted = shown.filter(i => i.status !== 'void' && i.status !== 'draft')
  const total = totalText(counted.map(i => [i.total_amount, i.job?.currency]), settings.currency)
  const stillOwed = totalText(shown.map(i => [owed(i), i.job?.currency]), settings.currency)

  return (
    <>
      <PageHead title="Invoices" acts={[jobs.length > 0 && { label: 'New invoice', icon: 'plus', to: '/invoices/new', primary: true }]} />
      <div className="flex max-md:divide-x divide-border md:gap-5 max-md:rounded-card max-md:overflow-hidden">
        <Tile label="Overdue" invoices={overdue} today={today} alert />
        <Tile label="Next 7 days" invoices={soon} today={today} />
        <Tile label="Due later" invoices={later} today={today} />
      </div>
      <div className="flex md:flex-wrap gap-2">
        <Search label="Search by client, job or number" value={search} onChange={setSearch} />
        <Pick label="Status" value={status} onChange={v => setParams(v ? { status: v } : {}, { replace: true })} options={STATUSES} className="max-md:hidden md:w-[170px]" />
        <Pick label="Period" value={period} onChange={setPeriod} options={PERIODS} className="!w-[142px] shrink-0 md:!w-[170px]" />
      </div>
      <div className="md:hidden"><Chips label="Status" value={status} onChange={v => setParams(v ? { status: v } : {}, { replace: true })} options={STATUSES.map(([key, text]) => [key, key ? text : 'All'])} /></div>
      {shown.length === 0 && <p className="card text-muted">{invoices.length === 0 ? 'No invoices yet. Log some work on a job, then bill it.' : 'No invoices match.'}</p>}
      {shown.length > 0 && (
        <>
          <section className="card max-md:hidden">
            <div className="overflow-x-auto -mx-2.5">
              <table className="table min-w-[820px]">
                <thead><tr><th>Number</th><th className="w-[26%]">Client</th><th>Issued</th><th>Due</th><th>Status</th><th className="num">Total</th><th className="num">Owed</th></tr></thead>
                <tbody>
                  {shown.map(i => (
                    <tr key={i._id}>
                      <th scope="row"><Link to={`/invoices/${i._id}`} className="link">{i.invoice_number}</Link></th>
                      <td>
                        {i.job?.client_id ? <Link to={`/clients/${i.job.client_id}`} className="link">{i.job.client_name}</Link> : 'No client'}
                        <span className="block text-sm text-muted">{i.job?.name}</span>
                      </td>
                      <td>{dayLabel(i.issued_date, today)}</td>
                      <td>{i.due_date ? dayLabel(i.due_date, today) : 'Not set'}</td>
                      <td><Tag>{invoiceStatus(i, today)}</Tag></td>
                      <td className="num">{money(i.total_amount, i.job?.currency)}</td>
                      <td className="num">{money(owed(i), i.job?.currency)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><th scope="row">Total</th><td colSpan={4} className="!font-normal text-muted">Drafts and void invoices not counted</td><td className="num">{total}</td><td className="num">{stillOwed}</td></tr></tfoot>
              </table>
            </div>
          </section>
          <InvoiceRows
            invoices={shown} today={today} title={i => i.job?.client_name || i.job?.name} sub={i => `Invoice ${i.invoice_number}`}
            className="md:hidden bg-white rounded-card px-4 py-1.5"
          />
        </>
      )}
    </>
  )
}
