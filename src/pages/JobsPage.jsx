import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import JobForm from '../components/JobForm'
import { Legend, MoneyBar, PageHead, Pick, Search, Tag } from '../components/ui'
import { dayLabel, daysBetween, plural } from '../lib/dates'
import { money, totalText } from '../lib/money'
import { agoText, byDue, JOB_STATUSES } from '../lib/status'
import { useBook } from '../lib/useBook'

const LANES = ['lead', 'quoted', 'active', 'done']
const QUIET = 7 // days without an answer before a quote stands out

/** The two short texts under a job: its money, and what is happening with it. */
export function jobSummary(job, { today, todos }) {
  const { money: m, currency, estimate } = job
  const next = todos.filter(t => t.job_id === job._id && t.due_date).sort(byDue)[0]
  if (job.status === 'lead' || job.status === 'quoted') {
    const price = estimate?.total_amount ?? m.price
    const sent = job.status === 'quoted' && estimate?.sent_at
    return {
      amount: price ? money(price, currency) : 'No price yet',
      note: sent ? `Sent ${agoText(sent, today)}` : next ? `To do ${dayLabel(next.due_date, today)}` : `Added ${agoText(job._creationTime, today)}`,
      hot: Boolean(sent) && daysBetween(sent, today) > QUIET,
    }
  }
  const amount = m.ready > 0 ? `${money(m.ready, currency)} to bill`
    : m.awaiting > 0 ? `${money(m.awaiting, currency)} owed`
    : m.paid > 0 ? 'Paid in full' : 'Nothing billed yet'
  if (job.status === 'done') return { amount, note: job.done_date ? `Finished ${dayLabel(job.done_date, today)}` : 'Finished' }
  return {
    amount,
    note: job.due_date ? `Due ${dayLabel(job.due_date, today)}` : 'Ongoing',
    hot: job.status === 'active' && Boolean(job.due_date) && job.due_date < today,
  }
}

function laneSummary(status, jobs) {
  const sum = key => totalText(jobs.map(j => [j.money[key], j.currency]))
  if (status === 'lead') return 'Someone has asked about work'
  if (status === 'quoted') {
    const quoted = jobs.map(j => [j.estimate?.total_amount ?? j.money.price, j.currency]).filter(([price]) => price)
    return quoted.length ? `${totalText(quoted)} waiting on an answer` : 'Waiting on an answer'
  }
  if (status === 'active') return `${sum('ready')} ready to bill`
  return jobs.some(j => j.money.awaiting) ? `${sum('awaiting')} still owed` : 'Finished work'
}

function JobCard({ job, book }) {
  const { amount, note, hot } = jobSummary(job, book)
  return (
    <article className="relative bg-white rounded-xl p-4 flex flex-col gap-2.5">
      <div>
        {/* The link covers the whole card, so anywhere on it opens the job. */}
        <h3 className="text-base font-semibold leading-snug [overflow-wrap:anywhere]"><Link to={`/jobs/${job._id}`} className="link after:absolute after:inset-0 after:rounded-xl">{job.name}</Link></h3>
        <p className="text-sm text-muted">{job.client_name || 'No client'}</p>
      </div>
      {(job.status === 'active' || job.status === 'done') && <MoneyBar money={job.money} height={10} />}
      <div className="flex flex-wrap justify-between gap-x-2.5 gap-y-1 text-sm">
        <strong className="font-semibold">{amount}</strong>
        <span className={hot ? 'text-danger font-semibold' : 'text-muted'}>{note}</span>
      </div>
    </article>
  )
}

export default function JobsPage() {
  const book = useBook()
  const { jobs, clients, settings, today } = book
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState('')
  const [client, setClient] = useState('')
  const [lane, setLane] = useState('active')
  const [adding, setAdding] = useState(false)
  const list = params.get('view') === 'list'
  const archived = params.get('show') === 'archived'
  const setParam = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const words = search.trim().toLowerCase()
  const shown = jobs.filter(job =>
    (job.status === 'archived') === archived &&
    (!client || job.client_id === client) &&
    (!words || `${job.name} ${job.client_name}`.toLowerCase().includes(words)))
  const inLane = status => shown.filter(job => job.status === status)
  const viewButton = (label, on) => (
    <button type="button" aria-pressed={list === on} onClick={() => setParam('view', on ? 'list' : '')} className={`min-h-[44px] px-4 rounded-lg font-semibold ${list === on ? 'bg-ink text-white' : ''}`}>{label}</button>
  )
  const sum = key => totalText(shown.map(j => [j.money[key], j.currency]), settings.currency)

  return (
    <>
      <PageHead title="Jobs"><button type="button" onClick={() => setAdding(true)} className="btn-primary">New job</button></PageHead>
      <div className="flex flex-wrap items-center gap-2">
        <Search label="Search jobs or clients" value={search} onChange={setSearch} />
        <Pick label="Client" value={client} onChange={setClient} options={[['', 'All clients'], ...clients.map(c => [c._id, c.name])]} className="flex-1 md:flex-none md:w-[170px]" />
        <Pick label="Archive" value={archived ? 'archived' : ''} onChange={v => setParam('show', v)} options={[['', 'Current jobs'], ['archived', 'Archived jobs']]} className="flex-1 md:flex-none md:w-[160px]" />
        {!archived && <div className="hidden md:flex gap-0.5 bg-white rounded-[10px] ml-auto">{viewButton('Board', false)}{viewButton('List', true)}</div>}
      </div>

      {shown.length === 0 && (
        <p className="card text-muted">{jobs.length === 0 ? 'No jobs yet. Add the first one to get started.' : archived ? 'No archived jobs here.' : 'No jobs match. Try a different search or client.'}</p>
      )}

      {/* On a phone: one lane at a time. */}
      {!archived && shown.length > 0 && (
        <div className="md:hidden flex flex-col gap-3">
          <div className="grid grid-cols-4 gap-1.5">
            {['active', 'quoted', 'lead', 'done'].map(status => (
              <button key={status} type="button" aria-pressed={lane === status} onClick={() => setLane(status)} className={`${lane === status ? 'btn-primary' : 'btn-secondary'} !px-1 text-sm`}>{JOB_STATUSES[status]} {inLane(status).length}</button>
            ))}
          </div>
          {inLane(lane).map(job => <JobCard key={job._id} job={job} book={book} />)}
          {inLane(lane).length === 0 && <p className="text-muted">Nothing here right now.</p>}
        </div>
      )}
      {archived && <div className="md:hidden flex flex-col gap-3">{shown.map(job => <JobCard key={job._id} job={job} book={book} />)}</div>}

      {shown.length > 0 && !list && !archived && (
        <div className="hidden md:grid grid-cols-2 xl:grid-cols-4 gap-5 items-start">
          {LANES.map(status => (
            <section key={status} className="flex flex-col gap-3 min-w-0">
              <div className="pt-3 pb-1 border-t-[3px] border-ink">
                <div className="flex justify-between items-baseline"><h2 className="text-lg">{JOB_STATUSES[status]}</h2><span className="font-semibold">{inLane(status).length}</span></div>
                <p className="text-sm text-muted">{laneSummary(status, inLane(status))}</p>
              </div>
              {inLane(status).map(job => <JobCard key={job._id} job={job} book={book} />)}
            </section>
          ))}
        </div>
      )}

      {shown.length > 0 && (list || archived) && (
        <section className="card hidden md:flex flex-col gap-4">
          <Legend />
          <div className="overflow-x-auto -mx-2.5">
            <table className="table min-w-[820px]">
              <thead><tr><th className="w-[26%]">Job</th><th>Status</th><th className="w-[24%]">Progress</th><th className="num">Ready to bill</th><th className="num">Owed</th><th className="num">Due</th></tr></thead>
              <tbody>
                {shown.map(job => (
                  <tr key={job._id}>
                    <th scope="row"><Link to={`/jobs/${job._id}`} className="link">{job.name}</Link><span className="block text-sm font-normal text-muted">{job.client_name}</span></th>
                    <td><Tag>{JOB_STATUSES[job.status]}</Tag></td>
                    <td>{job.status === 'lead' || job.status === 'quoted' ? jobSummary(job, book).amount : <div className="pt-1.5"><MoneyBar money={job.money} /></div>}</td>
                    <td className="num">{money(job.money.ready, job.currency)}</td>
                    <td className="num">{money(job.money.awaiting, job.currency)}</td>
                    <td className="num">{job.status === 'done' ? 'Finished' : job.due_date ? dayLabel(job.due_date, today) : job.status === 'active' ? 'Ongoing' : 'Not set'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th scope="row" colSpan={3}>{plural(shown.length, 'job')}</th><td className="num">{sum('ready')}</td><td className="num">{sum('awaiting')}</td><td /></tr></tfoot>
            </table>
          </div>
        </section>
      )}
      {shown.length > 0 && !list && !archived && <Legend />}
      {adding && <JobForm onClose={() => setAdding(false)} />}
    </>
  )
}
