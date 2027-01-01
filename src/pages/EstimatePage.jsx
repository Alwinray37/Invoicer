import { useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import LinkCard from '../components/LinkCard'
import Paper from '../components/Paper'
import SendDialog from '../components/SendDialog'
import { Check, Columns, FormError, History, PageHead, Spinner, Tag } from '../components/ui'
import { downloadPDF, estimateDoc } from '../lib/documents'
import { money } from '../lib/money'
import { sumMoney } from '../lib/totals'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

export default function EstimatePage() {
  const { estimateId } = useParams()
  const { today } = useBook()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const data = useQuery(api.estimates.get, { estimateId })
  const accept = useMutation(api.estimates.accept)
  const remove = useMutation(api.estimates.remove)
  const { busy, error, save } = useSave()
  const [deposit, setDeposit] = useState(true)
  const [leaving, setLeaving] = useState(false)

  if (leaving) return <Spinner />
  if (data === null) return <NotFound what="Estimate" to="/jobs" />
  if (!data) return <Spinner />

  const { estimate, job, contact_name, activity } = data
  const doc = estimateDoc(data)
  const cash = value => money(value, job.currency)
  const { status } = estimate
  const who = contact_name.split(' ')[0] || job.client_name || 'Your client'
  const setSending = on => setParams(on ? { send: '1' } : {}, { replace: true })

  return (
    <>
      <PageHead title={`Estimate ${estimate.estimate_number}`} tag={<Tag>{{ draft: 'Draft', sent: 'Sent', accepted: 'Accepted' }[status]}</Tag>} crumbs={[['Jobs', '/jobs'], [job.name, `/jobs/${job._id}`]]}>
        {status !== 'accepted' && <Link to={`/estimates/${estimate._id}/edit`} className="btn-secondary">Edit</Link>}
        <button type="button" className="btn-secondary" onClick={() => save(() => downloadPDF(doc))}>Download PDF</button>
        {status === 'draft' && <button type="button" className="btn-primary" onClick={() => setSending(true)}>Send</button>}
        {status !== 'accepted' && (
          <button
            type="button" disabled={busy} className={status === 'sent' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => save(async () => {
              const invoiceId = await accept({ estimateId: estimate._id, deposit, today })
              navigate(invoiceId ? `/invoices/${invoiceId}` : `/jobs/${job._id}`)
            })}
          >Mark as accepted</button>
        )}
      </PageHead>
      <FormError>{error}</FormError>
      <Columns
        side={<>
          {status !== 'accepted' && (
            <section className="card flex flex-col gap-2.5">
              <h2>When {who} accepts</h2>
              <p>{job.name} moves to Active with a flat fee of {cash(estimate.total_amount)}.</p>
              <Check label={`Create a 50% invoice, ${cash(sumMoney([estimate.total_amount / 2]))}`} sub="As a draft, for you to check and send" checked={deposit} onChange={e => setDeposit(e.target.checked)} />
            </section>
          )}
          <section className="card flex flex-col gap-3">
            <h2>Sent and seen</h2>
            <History entries={[...activity].sort((a, b) => (b.last_at ?? b._creationTime) - (a.last_at ?? a._creationTime))} empty="Not sent yet." />
            {status === 'sent' && <button type="button" className="btn-secondary self-start" onClick={() => setSending(true)}>Send again</button>}
          </section>
          <LinkCard kind="estimate" id={estimate._id} token={estimate.share_token} />
          {status === 'draft' && (
            <button
              type="button" disabled={busy} className="btn-secondary self-start text-danger"
              onClick={async () => {
                setLeaving(true)
                if (await save(() => remove({ estimateId: estimate._id }))) navigate(`/jobs/${job._id}`, { replace: true })
                else setLeaving(false)
              }}
            >Delete draft</button>
          )}
        </>}
      >
        <Paper doc={doc} />
      </Columns>
      {params.get('send') && status !== 'accepted' && <SendDialog kind="estimate" id={estimate._id} doc={doc} onClose={() => setSending(false)} />}
    </>
  )
}
