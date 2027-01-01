import { useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { useSave } from '../lib/useSave'
import { Dialog, Sheets } from './Sheet'

/** Shown once an invoice or estimate has a private link. */
export default function LinkCard({ kind, id, token }) {
  const turnOff = useMutation(api.share.turnOff)
  const { busy, error, save } = useSave()
  const [asking, setAsking] = useState(false)
  if (!token) return null
  return (
    <section className="card flex flex-col gap-3">
      <h2>Private link</h2>
      <p>Anyone with the link can see this {kind}.</p>
      <button type="button" className="btn-secondary self-start text-danger" onClick={() => setAsking(true)}>Turn off link</button>
      <Sheets>{asking && (
        <Dialog
          key="off"           title="Turn off the link?" submit="Turn off link" busyText="Turning off…" {...{ busy, error }} onClose={() => setAsking(false)}
          onSubmit={async () => (await save(() => turnOff({ document: { kind, id } }))) && setAsking(false)}
        >
          <p>The link you sent stops working, and it can't be turned back on. Sending this {kind} again makes a new one.</p>
        </Dialog>
      )}</Sheets>
    </section>
  )
}
