import { useState } from 'react'
import { useMutation } from 'convex/react'
import { toast } from 'sonner'
import { AnimatePresence, motion } from 'motion/react'
import { api } from '../../convex/_generated/api'
import { addDays, dayLabel } from '../lib/dates'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import { Dialog, Sheets } from './Sheet'
import { CardHead, Check, Field, FormError } from './ui'

export function TodoForm({ todo, jobId, onClose }) {
  const { jobs, today } = useBook()
  const add = useMutation(api.todos.add)
  const update = useMutation(api.todos.update)
  const remove = useMutation(api.todos.remove)
  const { busy, error, save } = useSave()
  const [form, setForm] = useState({ text: todo?.text ?? '', due_date: todo ? todo.due_date : today, jobId: jobId ?? '' })
  const set = key => e => setForm({ ...form, [key]: e.target.value })

  async function submit() {
    const fields = { text: form.text, due_date: form.due_date }
    const ok = await save(() =>
      todo ? update({ todoId: todo._id, ...fields }) : add({ jobId: form.jobId || null, ...fields }))
    if (ok) onClose()
  }

  return (
    <Dialog
      title={todo ? 'Edit to-do' : 'New to-do'} submit={todo ? 'Save' : 'Add to-do'} {...{ busy, error, onClose }} onSubmit={submit}
      extra={todo && (
        <button type="button" className="link self-start text-danger" onClick={async () => (await save(() => remove({ todoId: todo._id }))) && onClose()}>Delete to-do</button>
      )}
    >
      <Field label="What needs doing?" required maxLength={500} value={form.text} onChange={set('text')} />
      <Field label="Date (optional)" type="date" value={form.due_date} onChange={set('due_date')} />
      {!todo && !jobId && (
        <Field label="Job (optional)" as="select" value={form.jobId} onChange={set('jobId')}>
          <option value="">No job</option>
          {jobs.filter(job => job.status !== 'archived').map(job => <option key={job._id} value={job._id}>{jobLabel(job)}</option>)}
        </Field>
      )}
    </Dialog>
  )
}

export const jobLabel = job => (job.client_name ? `${job.name}, ${job.client_name}` : job.name)

/** Splits to-dos by when they are due. Late ones stay under Today. */
export function groupTodos(todos, today) {
  const groups = [
    ['Today', t => t.due_date && t.due_date <= today],
    ['Tomorrow', t => t.due_date === addDays(today, 1)],
    ['Next 7 days', t => t.due_date > addDays(today, 1) && t.due_date <= addDays(today, 7)],
    ['Later', t => t.due_date > addDays(today, 7)],
    ['No date', t => !t.due_date],
  ]
  const sorted = [...todos].sort((a, b) => a.due_date.localeCompare(b.due_date))
  return groups.map(([label, test]) => [label, sorted.filter(test)]).filter(([, list]) => list.length)
}

/** `todos` for one job, or every open one when `jobId` is missing. */
export default function TodoList({ todos, jobId, limit = 12 }) {
  const { today, jobById } = useBook()
  const setDone = useMutation(api.todos.setDone)
  const { error, save } = useSave()
  const [form, setForm] = useState(null)
  const [all, setAll] = useState(false)
  const [ticked, setTicked] = useState(null)
  const shown = all ? todos : todos.slice(0, limit)

  const row = todo => {
    const late = !todo.done && todo.due_date && todo.due_date < today
    const job = !jobId && todo.job_id && jobById.get(todo.job_id)
    const sub = late || jobId ? todo.due_date && `${late ? 'Was due ' : ''}${dayLabel(todo.due_date, today)}` : job && jobLabel(job)
    return (
      <motion.div
        key={todo._id} layout="position" initial={false} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.22 }} className="overflow-hidden"
      ><Check
        checked={todo.done || ticked === todo._id} label={todo.text} sub={sub} subClass={late ? 'text-danger' : undefined}
        onChange={() => save(async () => {
          setTicked(todo.done ? null : todo._id) // at once, before the server answers
          navigator.vibrate?.(8)
          await setDone({ todoId: todo._id, done: !todo.done })
          if (todo.done) return
          toast(`Done: ${todo.text}`, { action: { label: 'Undo', onClick: () => { setTicked(null); save(() => setDone({ todoId: todo._id, done: false })) } } })
        })}
        aside={<button type="button" onClick={() => setForm({ todo })} aria-label={`Edit to-do: ${todo.text}`} className="link text-sm text-muted">Edit</button>}
      /></motion.div>
    )
  }

  return (
    <section className="card flex flex-col gap-3">
      <CardHead title="To do"><button type="button" onClick={() => setForm({})} className="btn-secondary">Add</button></CardHead>
      {todos.length === 0 && <p className="text-muted">Nothing to do. Add calls to make or work to finish.</p>}
      {jobId
        ? <div>{[...shown].sort((a, b) => a.done - b.done || a.due_date.localeCompare(b.due_date)).map(row)}</div>
        : groupTodos(shown, today).map(([label, list]) => <div key={label}><h3 className="font-semibold">{label}</h3><AnimatePresence>{list.map(row)}</AnimatePresence></div>)}
      {todos.length > shown.length && <button type="button" onClick={() => setAll(true)} className="btn-secondary self-start">Show all {todos.length}</button>}
      <FormError>{error}</FormError>
      <Sheets>{form && <TodoForm key="todo" {...form} jobId={jobId} onClose={() => setForm(null)} />}</Sheets>
    </section>
  )
}
