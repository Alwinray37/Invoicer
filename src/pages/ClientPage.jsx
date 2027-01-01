import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import ClientForm from '../components/ClientForm'
import { InvoiceTable } from '../components/Invoices'
import JobForm from '../components/JobForm'
import NotesCard from '../components/NotesCard'
import { Sheets } from '../components/Sheet'
import { CardHead, Columns, Figure, FormError, MoneyBar, PageHead, Spinner, Tag } from '../components/ui'
import { dayLabel, plural } from '../lib/dates'
import { money, totalText } from '../lib/money'
import { byDue, dueText, isOverdue, JOB_STATUSES, owed, termsText } from '../lib/status'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { clientFigures } from './ClientsPage'
import { jobSummary } from './JobsPage'
import NotFound from './NotFound'

function Detail({ label, children }) {
  return <div><dt className="text-sm text-muted">{label}</dt><dd className="whitespace-pre-line [overflow-wrap:anywhere]">{children || 'Not set'}</dd></div>
}

export default function ClientPage() {
  const { clientId } = useParams()
  const book = useBook()
  const { clientById, settings, today } = book
  const navigate = useNavigate()
  const history = useQuery(api.clients.history, { clientId })
  const removeClient = useMutation(api.clients.remove)
  const { error, save } = useSave()
  const [form, setForm] = useState(null)

  const client = clientById.get(clientId)
  if (!client) return <NotFound what="Client" to="/clients" />
  if (!history) return <Spinner />

  const { jobs, invoices, ...sums } = clientFigures(client, book)
  const text = key => totalText(sums[key], settings.currency)
  const next = invoices.filter(i => owed(i) > 0).sort(byDue)[0]
  const firstName = client.contact_name.split(' ')[0] || client.name
  const rate = client.hourly_rate ?? settings.hourly_rate

  return (
    <>
      <PageHead title={client.name} crumbs={[['Clients', '/clients']]} acts={[
        client.phone && { label: 'Call', icon: 'phone', href: `tel:${client.phone}` },
        client.email && { label: `Email ${firstName}`, short: 'Email', icon: 'mail', href: `mailto:${client.email}` },
        { label: 'New job', icon: 'jobs', primary: true, onClick: () => setForm('job') },
      ]} />
      <FormError>{error}</FormError>
      <Columns
        side={<>
          <section className="card flex flex-col gap-4">
            <CardHead title="Details"><button type="button" onClick={() => setForm('client')} className="btn-secondary">Edit</button></CardHead>
            <dl className="flex flex-col gap-3.5">
              <Detail label="Contact">{client.contact_name}</Detail>
              <Detail label="Email">{client.email && <a href={`mailto:${client.email}`} className="link">{client.email}</a>}</Detail>
              <Detail label="Phone">{client.phone && <a href={`tel:${client.phone}`} className="link">{client.phone}</a>}</Detail>
              <Detail label="Address">{client.address}</Detail>
              <Detail label="Usual rate">{rate > 0 && `${money(rate, settings.currency)} an hour`}</Detail>
              <Detail label="Payment terms">{termsText(client.terms_days ?? settings.terms_days)}</Detail>
            </dl>
            {jobs.length === 0 && (
              <button type="button" className="link self-start text-danger" onClick={async () => (await save(() => removeClient({ clientId: client._id }))) && navigate('/clients')}>Delete client</button>
            )}
          </section>
          <NotesCard title="History" clientId={client._id} activity={history} />
        </>}
      >
        <section className="card flex flex-wrap gap-4">
          <Figure label="Billed to date" value={text('billed')}>{plural(invoices.filter(i => i.status !== 'void' && i.status !== 'draft').length, 'invoice')}</Figure>
          <Figure label="Paid" value={text('paid')} />
          <Figure label="Owed" value={text('owed')} alert={Boolean(next) && isOverdue(next, today)}>{next && dueText(next, today)}</Figure>
          <Figure label="Ready to bill" value={text('ready')} />
        </section>
        <section className="card flex flex-col gap-4">
          <h2>Jobs</h2>
          {jobs.length === 0 && <p className="text-muted">No jobs for this client yet.</p>}
          <ul className="md:hidden flex flex-col">
            {jobs.map(job => (
              <li key={job._id} className="border-t first:border-t-0 border-border">
                <Link to={`/jobs/${job._id}`} className="flex flex-col gap-2 py-3 active:opacity-60">
                  <span className="flex items-center justify-between gap-3"><strong className="font-semibold">{job.name}</strong><Tag>{JOB_STATUSES[job.status]}</Tag></span>
                  {job.status === 'lead' || job.status === 'quoted' ? <span className="text-sm text-muted">{jobSummary(job, book).amount}</span> : <MoneyBar money={job.money} />}
                </Link>
              </li>
            ))}
          </ul>
          {jobs.length > 0 && (
            <div className="overflow-x-auto -mx-2.5 max-md:hidden">
              <table className="table">
                <thead><tr><th className="w-[34%]">Job</th><th>Status</th><th className="w-[28%]">Progress</th><th className="num">Due</th></tr></thead>
                <tbody>
                  {jobs.map(job => (
                    <tr key={job._id}>
                      <th scope="row"><Link to={`/jobs/${job._id}`} className="link">{job.name}</Link></th>
                      <td><Tag>{JOB_STATUSES[job.status]}</Tag></td>
                      <td>{job.status === 'lead' || job.status === 'quoted' ? jobSummary(job, book).amount : <div className="pt-1.5"><MoneyBar money={job.money} /></div>}</td>
                      <td className="num">{job.due_date ? dayLabel(job.due_date, today) : 'Not set'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <section className="card flex flex-col gap-4">
          <h2>Invoices</h2>
          {invoices.length === 0 ? <p className="text-muted">Nothing billed yet.</p> : <InvoiceTable invoices={invoices} today={today} showJob />}
        </section>
      </Columns>
      <Sheets>
      {form === 'client' && <ClientForm key="client" client={client} onClose={() => setForm(null)} />}
      {form === 'job' && <JobForm key="job" clientId={client._id} onClose={() => setForm(null)} />}
      </Sheets>
    </>
  )
}
