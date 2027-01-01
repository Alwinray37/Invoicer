import { useCallback, useEffect, useState } from 'react'
import { useAction, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { CardHead, Check, Field, Figure, FormError, PageHead, Search, Spinner, Tag } from '../components/ui'
import { Dialog, Sheets } from '../components/Sheet'
import { dayLabel, plural } from '../lib/dates'
import { useBook } from '../lib/useBook'
import { useSave } from '../lib/useSave'
import NotFound from './NotFound'

const WEEK = 7 * 24 * 60 * 60 * 1000

/** Runs a server action when the page opens, and again after `reload()`. */
function useLoaded(action, args) {
  const run = useAction(action)
  const key = JSON.stringify(args)
  const [round, setRound] = useState(0)
  const [state, setState] = useState({ data: null, error: '' })
  useEffect(() => {
    let current = true
    run(JSON.parse(key)).then(
      data => current && setState({ data, error: '' }),
      err => current && setState(old => ({ ...old, error: typeof err?.data === 'string' ? err.data : 'This could not be loaded. Please try again.' })),
    )
    return () => { current = false }
  }, [run, key, round])
  return { ...state, reload: useCallback(() => setRound(n => n + 1), []) }
}

function LoadError({ error, reload }) {
  return error ? <div className="flex flex-wrap items-center gap-3"><FormError>{error}</FormError><button type="button" className="btn-secondary" onClick={reload}>Try again</button></div> : null
}

/** An invitation link, to copy or to hand to another app on a phone. */
function InviteLink({ email, url }) {
  const [note, setNote] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      setNote('Copied')
    } catch {
      setNote('Select the link and copy it')
    }
  }
  const share = () => navigator.share({ title: 'Invoicer', text: "You're invited to Invoicer. Open this link to set up your account:", url }).catch(() => {})
  return (
    <div className="flex flex-col gap-3">
      <Field label={`Link for ${email}`} readOnly value={url} onFocus={e => e.target.select()} hint="Only share it with them. Whoever opens it can set up this account." />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-secondary" onClick={copy}>Copy link</button>
        {navigator.share && <button type="button" className="btn-secondary" onClick={share}>Share</button>}
        <span role="status" className="text-sm text-muted">{note}</span>
      </div>
    </div>
  )
}

function InviteDialog({ onClose, onInvited }) {
  const invite = useAction(api.admin.invite)
  const { busy, error, save } = useSave()
  const [email, setEmail] = useState('')
  const [send, setSend] = useState(true)
  const [made, setMade] = useState(null)

  if (made) {
    return (
      <Dialog key="made" title="Invitation ready" onClose={onClose} intro={send ? `We emailed ${made.email}. You can also share the link yourself.` : `Nothing was emailed. Share this link with ${made.email}.`}>
        {made.url && <InviteLink {...made} />}
      </Dialog>
    )
  }
  return (
    <Dialog
      title="Invite someone" submit={send ? 'Send invitation' : 'Make link'} busyText="Inviting…" {...{ busy, error, onClose }}
      intro="They get their own separate account. Neither of you can see the other's records."
      onSubmit={() => save(async () => {
        setMade(await invite({ email, send }))
        onInvited()
      })}
    >
      <Field label="Their email" type="email" required maxLength={254} value={email} onChange={e => setEmail(e.target.value)} hint="They sign in with this address." />
      <Check label="Email them the invitation" sub="Either way, you get a link to share." checked={send} onChange={e => setSend(e.target.checked)} />
    </Dialog>
  )
}

function Invitations({ invitations: { data, error, reload }, today }) {
  const cancel = useAction(api.admin.cancelInvitation)
  const saving = useSave()
  const [open, setOpen] = useState(null) // { kind: 'link' | 'cancel', invitation }
  const close = () => { setOpen(null); saving.setError('') }
  return (
    <section className="card flex flex-col gap-3">
      <CardHead title="Waiting to join" />
      <LoadError {...{ error, reload }} />
      {data?.length === 0 && <p className="text-muted">No open invitations.</p>}
      {data?.length > 0 && (
        <ul>
          {data.map(invitation => (
            <li key={invitation.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 border-t border-border">
              <span className="flex-1 basis-[220px] min-w-0 flex flex-col">
                <strong className="font-semibold [overflow-wrap:anywhere]">{invitation.email}</strong>
                <span className="text-sm text-muted">Invited {dayLabel(invitation.created_at, today)}</span>
              </span>
              <span className="flex gap-2">
                {invitation.url && <button type="button" className="btn-secondary" aria-label={`Get link for ${invitation.email}`} onClick={() => setOpen({ kind: 'link', invitation })}>Get link</button>}
                <button type="button" className="btn-secondary" aria-label={`Cancel invitation for ${invitation.email}`} onClick={() => setOpen({ kind: 'cancel', invitation })}>Cancel</button>
              </span>
            </li>
          ))}
        </ul>
      )}
      <Sheets>
      {open?.kind === 'link' && <Dialog key="link" title="Invitation link" onClose={close}><InviteLink {...open.invitation} /></Dialog>}
      {open?.kind === 'cancel' && (
        <Dialog key="cancel"
          title="Cancel this invitation?" submit="Cancel invitation" busyText="Cancelling…" busy={saving.busy} error={saving.error} onClose={close}
          onSubmit={async () => (await saving.save(() => cancel({ id: open.invitation.id }))) && (close(), reload())}
        >
          <p>The link sent to {open.invitation.email} stops working. You can invite them again later.</p>
        </Dialog>
      )}
      </Sheets>
    </section>
  )
}

/** Asks before suspending, restoring or deleting. Deleting needs the email typed out. */
function UserDialog({ kind, user, onClose, onDone }) {
  const setSuspended = useAction(api.admin.setSuspended)
  const removeUser = useAction(api.admin.removeUser)
  const { busy, error, save } = useSave()
  const [typed, setTyped] = useState('')
  const who = user.email || user.name || user.id
  const look = {
    suspend: ['Suspend this account?', 'Suspend', 'Suspending…'],
    restore: ['Restore this account?', 'Restore', 'Restoring…'],
    remove: ['Delete this account?', 'Delete for good', 'Deleting…'],
  }[kind]
  return (
    <Dialog
      title={look[0]} submit={look[1]} busyText={look[2]} {...{ busy, error, onClose }}
      onSubmit={async () => {
        const worked = await save(async () => {
          if (kind !== 'remove') return setSuspended({ id: user.id, suspended: kind === 'suspend' })
          if (typed.trim().toLowerCase() !== who.toLowerCase()) throw "That doesn't match the account."
          await removeUser({ id: user.id })
        })
        if (worked) onDone()
      }}
    >
      {kind === 'suspend' && <p><strong className="font-semibold">{who}</strong> is signed out and can't sign back in. Their automatic emails and notifications stop. Their records are kept, and links they already sent to clients still open.</p>}
      {kind === 'restore' && <p><strong className="font-semibold">{who}</strong> can sign in again and finds everything as they left it.</p>}
      {kind === 'remove' && (
        <>
          <p>This deletes the account and everything saved in it: clients, jobs, invoices and payments. Links sent to clients stop working. It can't be undone.</p>
          <Field label={`Type ${who} to confirm`} required autoComplete="off" autoCapitalize="none" value={typed} onChange={e => setTyped(e.target.value)} />
        </>
      )}
    </Dialog>
  )
}

function Accounts({ today, onChanged }) {
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState({ search: '', offset: 0 })
  const { data, error, reload } = useLoaded(api.admin.users, query)
  const [open, setOpen] = useState(null) // { kind, user }
  useEffect(() => {
    const timer = setTimeout(() => setQuery(old => (old.search === search.trim() ? old : { search: search.trim(), offset: 0 })), 300)
    return () => clearTimeout(timer)
  }, [search])

  const last = query.offset + (data?.users.length ?? 0)
  const turn = offset => setQuery({ ...query, offset })
  return (
    <section className="card flex flex-col gap-3">
      <CardHead title="Accounts"><Search label="Search accounts" value={search} onChange={setSearch} /></CardHead>
      <LoadError {...{ error, reload }} />
      {!data && !error && <Spinner />}
      {data?.users.length === 0 && <p className="text-muted">No accounts match.</p>}
      {data && (
        <ul>
          {data.users.map(user => {
            const who = user.email || user.name || user.id
            const button = (kind, label, look = '') => (
              <button type="button" className={`btn-secondary ${look}`} aria-label={`${label} ${who}`} onClick={() => setOpen({ kind, user })}>{label}</button>
            )
            return (
              <li key={user.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 border-t border-border">
                <span className="flex-1 basis-[240px] min-w-0 flex flex-col">
                  <span className="flex flex-wrap items-center gap-2">
                    <strong className="font-semibold [overflow-wrap:anywhere]">{user.name || who}</strong>
                    {user.admin && <Tag look="Active">Admin</Tag>}
                    {user.suspended && <Tag look="Overdue">Suspended</Tag>}
                  </span>
                  {user.name && <span className="text-muted [overflow-wrap:anywhere]">{user.email}</span>}
                  <span className="text-sm text-muted">Joined {dayLabel(user.created_at, today)}. {user.last_active_at ? `Last active ${dayLabel(user.last_active_at, today)}.` : 'Not active yet.'}</span>
                </span>
                {!user.admin && (
                  <span className="flex gap-2">
                    {user.suspended ? button('restore', 'Restore') : button('suspend', 'Suspend')}
                    {button('remove', 'Delete', 'text-danger')}
                  </span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {data && (query.offset > 0 || last < data.total) && (
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" disabled={!query.offset} onClick={() => turn(Math.max(0, query.offset - 25))}>Newer</button>
          <button type="button" className="btn-secondary" disabled={last >= data.total} onClick={() => turn(query.offset + 25)}>Older</button>
          <span className="text-sm text-muted">{plural(data.total, 'account')}</span>
        </div>
      )}
      <Sheets>{open && <UserDialog key={open.kind} {...open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); onChanged() }} />}</Sheets>
    </section>
  )
}

function Dashboard() {
  const { today } = useBook()
  const [since] = useState(() => Date.now() - WEEK)
  const health = useQuery(api.admin.health, { since })
  const activity = useLoaded(api.admin.activity, { since })
  const invitations = useLoaded(api.admin.invitations, {})
  const [inviting, setInviting] = useState(false)
  const count = value => value ?? '–'

  if (!health) return <Spinner />
  if (!health.ready) {
    return (
      <>
        <PageHead title="Admin" back={['Settings', '/settings']} />
        <section className="card flex flex-col gap-3">
          <h2>One step left</h2>
          <p>To list and invite people, Invoicer needs your Clerk secret key. Copy it from Clerk under API keys, then run this in your Invoicer folder and paste the key when asked:</p>
          <code className="bg-soft rounded-lg p-3 [overflow-wrap:anywhere]">npx convex env set CLERK_SECRET_KEY --prod</code>
        </section>
      </>
    )
  }
  return (
    <>
      <PageHead title="Admin" back={['Settings', '/settings']} acts={[{ label: 'Invite someone', icon: 'plus', primary: true, onClick: () => setInviting(true) }]} />
      <p className="text-muted">You can manage accounts here. Clients, jobs, invoices and payment details that people save are never shown.</p>
      <section className="card flex flex-col gap-4">
        <h2 className="sr-only">Last 7 days</h2>
        <div className="flex flex-wrap gap-5">
          <Figure label="Accounts" value={count(activity.data?.accounts)}>in total</Figure>
          <Figure label="Active" value={activity.data?.active >= 100 ? '100+' : count(activity.data?.active)}>in the last 7 days</Figure>
          <Figure label="Invited" value={count(invitations.data?.length)}>waiting to join</Figure>
          <Figure label="Emails sent" value={health.emails_sent} alert={health.emails_failed > 0}>{!health.email_ready ? 'email is not set up' : health.emails_failed ? `${health.emails_failed} failed this week` : 'in the last 7 days'}</Figure>
        </div>
        <LoadError {...activity} />
      </section>
      <Invitations {...{ invitations, today }} />
      <Accounts today={today} onChanged={activity.reload} />
      <Sheets>{inviting && <InviteDialog key="invite" onClose={() => setInviting(false)} onInvited={invitations.reload} />}</Sheets>
    </>
  )
}

/** The server checks again on every call. This only keeps the page out of the way. */
export default function AdminPage() {
  return useBook().is_admin ? <Dashboard /> : <NotFound />
}
