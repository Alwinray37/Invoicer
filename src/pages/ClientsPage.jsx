import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ClientForm from '../components/ClientForm'
import { Sheets } from '../components/Sheet'
import SwipeRow from '../components/SwipeRow'
import { PageHead, Search } from '../components/ui'
import { dayLabel, plural } from '../lib/dates'
import { totalText } from '../lib/money'
import { isOverdue, JOB_STATUSES, owed } from '../lib/status'
import { useBook } from '../lib/useBook'

/** One client's jobs, invoices and totals, worked out from the shared data. */
export function clientFigures(client, { jobs, invoices, today }) {
  const theirs = jobs.filter(job => job.client_id === client._id)
  const ids = new Set(theirs.map(job => job._id))
  const bills = invoices.filter(invoice => ids.has(invoice.job_id))
  const pairs = key => theirs.map(job => [job.money[key], job.currency])
  return {
    jobs: theirs,
    invoices: bills,
    billed: pairs('billed'),
    paid: pairs('paid'),
    ready: pairs('ready'),
    owed: bills.map(invoice => [owed(invoice), invoice.job.currency]),
    overdue: bills.some(invoice => isOverdue(invoice, today)),
  }
}

function jobCounts(jobs) {
  const parts = ['active', 'quoted', 'lead', 'done', 'archived']
    .map(status => [jobs.filter(job => job.status === status).length, JOB_STATUSES[status].toLowerCase()])
    .filter(([count]) => count)
  return parts.length ? parts.map(([count, name]) => `${count} ${name}`).join(', ') : 'No jobs'
}

export default function ClientsPage() {
  const book = useBook()
  const { clients, settings, today } = book
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [adding, setAdding] = useState(false)

  const words = search.trim().toLowerCase()
  const rows = clients
    .filter(c => !words || `${c.name} ${c.contact_name} ${c.email}`.toLowerCase().includes(words))
    .map(client => ({ client, ...clientFigures(client, book) }))
  const total = key => totalText(rows.flatMap(r => r[key]), settings.currency)
  const owes = r => r.owed.some(([amount]) => amount > 0)

  return (
    <>
      <PageHead title="Clients" acts={[{ label: 'New client', icon: 'plus', primary: true, onClick: () => setAdding(true) }]} />
      <div className="flex"><Search label="Search clients" value={search} onChange={setSearch} /></div>
      {rows.length === 0 && <p className="card text-muted">{clients.length === 0 ? 'No clients yet. Add one here, or while adding a job.' : 'No clients match that search.'}</p>}

      {rows.length > 0 && (
        <>
          <section className="card max-md:hidden">
            <div className="overflow-x-auto -mx-2.5">
              <table className="table min-w-[800px]">
                <thead><tr><th className="w-[26%]">Client</th><th>Contact</th><th>Jobs</th><th className="num">Billed to date</th><th className="num">Owed</th><th className="num">Last contact</th></tr></thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.client._id}>
                      <th scope="row"><Link to={`/clients/${r.client._id}`} className="link">{r.client.name}</Link></th>
                      <td>{r.client.contact_name}</td>
                      <td>{jobCounts(r.jobs)}</td>
                      <td className="num">{totalText(r.billed, settings.currency)}</td>
                      <td className={`num ${r.overdue ? 'text-danger font-semibold' : ''}`}>{totalText(r.owed, settings.currency)}</td>
                      <td className="num">{r.client.last_contact ? dayLabel(r.client.last_contact, today) : 'None yet'}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot><tr><th scope="row" colSpan={3}>{plural(rows.length, 'client')}</th><td className="num">{total('billed')}</td><td className="num">{total('owed')}</td><td /></tr></tfoot>
              </table>
            </div>
          </section>

          <ul className="md:hidden bg-white rounded-card px-4 py-1.5">
            {rows.map(r => (
              <li key={r.client._id} className="border-t border-border first:border-0">
                <SwipeRow acts={[
                  r.client.email && { label: 'Email', icon: 'mail', href: `mailto:${r.client.email}` },
                  r.client.phone && { label: 'Call', icon: 'phone', primary: true, href: `tel:${r.client.phone}` },
                ].filter(Boolean)}>
                <Link to={`/clients/${r.client._id}`} draggable="false" className="py-2.5 min-w-0 flex flex-col select-none">
                  <strong className="font-semibold">{r.client.name}</strong>
                  <span className="text-sm text-muted">{r.client.contact_name}</span>
                  <span className={`text-sm ${r.overdue ? 'text-danger' : 'text-muted'}`}>{owes(r) ? `${totalText(r.owed)} ${r.overdue ? 'overdue' : 'owed'}` : 'Nothing owed'}</span>
                </Link>
                </SwipeRow>
              </li>
            ))}
          </ul>
        </>
      )}
      <Sheets>{adding && <ClientForm key="client" onClose={() => setAdding(false)} onCreated={id => navigate(`/clients/${id}`)} />}</Sheets>
    </>
  )
}
