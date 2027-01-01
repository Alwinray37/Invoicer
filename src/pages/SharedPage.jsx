import { useEffect } from 'react'
import { useParams } from 'react-router-dom'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import Paper from '../components/Paper'
import { FormError, Mark, Spinner } from '../components/ui'
import { DEFAULT_LOOK } from '../../convex/lib/look'
import { downloadPDF } from '../lib/documents'
import { useLook } from '../lib/look'
import { useSave } from '../lib/useSave'
import { LegalLinks } from './LegalPage'

/** What a client sees from their private link. No sign-in. */
export default function SharedPage() {
  const { token } = useParams()
  const doc = useQuery(api.share.get, { token })
  const opened = useMutation(api.share.opened)
  const { busy, error, save } = useSave()

  useEffect(() => {
    // The address is a secret: keep it out of search engines and other sites' logs.
    const tags = [['robots', 'noindex, nofollow'], ['referrer', 'no-referrer']].map(([name, content]) => {
      const tag = Object.assign(document.createElement('meta'), { name, content })
      document.head.append(tag)
      return tag
    })
    return () => tags.forEach(tag => tag.remove())
  }, [])

  const title = doc && `${doc.type === 'invoice' ? 'Invoice' : 'Estimate'} ${doc.number}`
  useEffect(() => {
    if (!title) return
    document.title = title
    opened({ token }).catch(err => console.error(err))
  }, [title, token, opened])

  useLook(doc?.look ?? DEFAULT_LOOK)
  if (doc === undefined) return <Spinner full />
  return (
    <main className="max-w-[860px] mx-auto px-4 pt-[max(2rem,env(safe-area-inset-top))] pb-8 md:py-12 flex flex-col gap-5">
      {doc === null ? (
        <>
          <h1>This link doesn't work</h1>
          <p>Check that you copied all of it, or ask the person who sent it for a new one.</p>
        </>
      ) : (
        <>
          <header className="flex flex-wrap items-center justify-between gap-3">
            <h1>{title}</h1>
            <button type="button" disabled={busy} className="btn-primary" onClick={() => save(() => downloadPDF(doc))}>Download PDF</button>
          </header>
          <FormError>{error}</FormError>
          <Paper doc={doc} />
          {doc.from.email && <p>Questions? Email <a href={`mailto:${doc.from.email}`} className="link">{doc.from.email}</a>.</p>}
        </>
      )}
      <footer className="flex items-center gap-2 text-sm text-muted pt-4"><Mark size={20} />Sent with Invoicer<LegalLinks className="ml-auto" /></footer>
    </main>
  )
}
