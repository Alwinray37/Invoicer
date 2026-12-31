import { useState } from 'react'
import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { useSave } from '../lib/useSave'
import { Field, FormError, History } from './ui'

/** Notes and contact history for a job, or for a client. */
export default function NotesCard({ jobId, clientId, title, activity }) {
  const add = useMutation(api.notes.add)
  const remove = useMutation(api.notes.remove)
  const { busy, error, save } = useSave()
  const [text, setText] = useState('')
  return (
    <section className="card flex flex-col gap-4">
      <h2>{title}</h2>
      <form
        className="flex flex-col gap-3"
        onSubmit={async e => {
          e.preventDefault()
          if (await save(() => add({ ...(jobId ? { jobId } : { clientId }), text }))) setText('')
        }}
      >
        <Field label="Add a note" as="textarea" rows={3} required maxLength={5000} placeholder="What was said or decided?" value={text} onChange={e => setText(e.target.value)} />
        <button type="submit" disabled={busy} className="btn-secondary self-start">Save note</button>
        <FormError>{error}</FormError>
      </form>
      <History entries={activity} onRemoveNote={id => save(() => remove({ activityId: id }))} />
    </section>
  )
}
