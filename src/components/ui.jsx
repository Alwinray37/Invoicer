import { useEffect, useId, useRef } from 'react'
import { Link } from 'react-router-dom'
import { formatDate } from '../lib/dates'
import { totalLines } from '../lib/money'

export function Mark({ size = 30 }) {
  return (
    <span aria-hidden="true" className="flex items-center justify-center bg-ink rounded-lg shrink-0" style={{ width: size, height: size }}>
      <span className="bg-accent rounded-[3px]" style={{ width: size * 0.42, height: size * 0.42 }} />
    </span>
  )
}

export function Spinner({ full }) {
  return (
    <div role="status" className={`flex items-center justify-center ${full ? 'min-h-screen' : 'py-24'}`}>
      <span className="sr-only">Loading</span>
      <div className="w-6 h-6 border-2 border-ink border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

const TAGS = {
  Lead: 'bg-white border-[#8b917d]',
  Active: 'bg-ink border-ink text-white',
  Overdue: 'bg-[#fbe4df] border-[#fbe4df] text-[#8c1d13]',
  Quoted: 'bg-soft border-soft',
  Unpaid: 'bg-soft border-soft',
  'Partly paid': 'bg-soft border-soft',
  Sent: 'bg-soft border-soft',
  Draft: 'bg-white border-dashed border-[#8b917d]',
  Ready: 'bg-accent border-accent',
}
export function Tag({ children, look = children }) {
  return <span className={`tag ${TAGS[look] ?? 'bg-white border-[#d0d4c4] text-muted'}`}>{children}</span>
}

const PARTS = [
  ['paid', 'Paid', 'bg-ink'],
  ['awaiting', 'Awaiting payment', 'bg-wait'],
  ['ready', 'Ready to bill', 'bg-accent'],
]

/** Where a job's money stands: paid, awaiting payment, ready to bill, not started. */
export function MoneyBar({ money, height = 12 }) {
  const total = Math.max(money.price ?? 0, money.paid + money.awaiting + money.ready)
  const share = key => (total ? (money[key] / total) * 100 : 0)
  return (
    <div
      role="img"
      aria-label={PARTS.map(([key, label]) => `${label} ${Math.round(share(key))}%`).join(', ')}
      className="flex w-full border border-[#a9af9b] rounded overflow-hidden bg-white"
      style={{ height }}
    >
      {PARTS.map(([key, , color]) => <span key={key} className={color} style={{ width: `${share(key)}%` }} />)}
    </div>
  )
}

export function Swatch({ color, children }) {
  return (
    <span className="inline-flex items-center gap-[7px] text-sm text-muted">
      <span className={`w-3 h-3 rounded-[3px] border border-[#a9af9b] ${color}`} />
      {children}
    </span>
  )
}

export function Legend() {
  return (
    <div className="flex flex-wrap gap-x-[18px] gap-y-1">
      {PARTS.map(([key, label, color]) => <Swatch key={key} color={color}>{label}</Swatch>)}
      <Swatch color="bg-white">Not started</Swatch>
    </div>
  )
}

/** A big total. Jobs in another currency get their own smaller line. */
export function Total({ pairs, currency, className = 'text-[40px] md:text-[52px]' }) {
  const [first, ...others] = totalLines(pairs, currency)
  return (
    <div>
      <p className={`money ${className}`}>{first}</p>
      {others.map(line => <p key={line} className="money text-2xl mt-1.5">{line}</p>)}
    </div>
  )
}

export function PageHead({ title, tag, crumbs, children }) {
  useEffect(() => {
    document.title = `${title} | Invoicer`
  }, [title])
  return (
    <header className="flex flex-col gap-3">
      {crumbs && (
        <nav aria-label="Breadcrumb" className="text-sm text-muted flex flex-wrap gap-1.5">
          {crumbs.map(([label, to], i) => (
            <span key={to}>{i > 0 && <span aria-hidden="true">/ </span>}<Link to={to} className="link">{label}</Link></span>
          ))}
        </nav>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0"><h1>{title}</h1>{tag}</div>
        {children && <div className="flex flex-wrap gap-2">{children}</div>}
      </div>
    </header>
  )
}

export function CardHead({ title, children }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

/** The main column with a narrower one beside it, stacked when there's no room. */
export function Columns({ children, side }) {
  return (
    <div className="grid gap-5 items-start xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex flex-col gap-5 min-w-0">{children}</div>
      <div className="flex flex-col gap-5 min-w-0">{side}</div>
    </div>
  )
}

/** Label and control, tied together. `as` is input, select or textarea. */
export function Field({ label, as: Control = 'input', className = '', hint, children, ...props }) {
  const id = useId()
  return (
    <div className={`min-w-0 ${className}`}>
      <label htmlFor={id} className="label">{label}</label>
      <Control id={id} aria-describedby={hint ? `${id}h` : undefined} {...props} className={`input ${Control === 'textarea' ? 'leading-[1.45]' : ''}`}>
        {children}
      </Control>
      {hint && <p id={`${id}h`} className="text-sm text-muted mt-1.5">{hint}</p>}
    </div>
  )
}

export function Check({ label, sub, subClass = 'text-muted', aside, ...props }) {
  const id = useId()
  return (
    <div className="flex gap-3 items-start min-h-[44px] py-[9px]">
      <input id={id} type="checkbox" {...props} className="w-5 h-5 mt-px shrink-0 accent-ink" />
      <label htmlFor={id} className="flex-1 min-w-0 flex flex-col gap-0.5 leading-[1.4]">
        <span className="[overflow-wrap:anywhere]">{label}</span>
        {sub && <span className={`text-sm ${subClass}`}>{sub}</span>}
      </label>
      {aside}
    </div>
  )
}

export function FormError({ children }) {
  return children ? <p role="alert" className="text-danger font-semibold">{children}</p> : null
}

/** A form over the page. The browser keeps focus inside and closes it on Escape. */
export function Dialog({ title, intro, onClose, onSubmit, submit, busy, busyText = 'Saving…', error, extra, children }) {
  const ref = useRef(null)
  const titleId = useId()
  useEffect(() => {
    const dialog = ref.current
    if (!dialog.open) dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-labelledby={titleId} onCancel={e => { e.preventDefault(); onClose() }}>
      <form
        className="flex flex-col gap-5"
        onSubmit={e => {
          e.preventDefault()
          e.stopPropagation()
          onSubmit?.(e)
        }}
      >
        <div>
          <h2 id={titleId} className="text-[26px]">{title}</h2>
          {intro && <p className="text-muted mt-1.5">{intro}</p>}
        </div>
        {children}
        <FormError>{error}</FormError>
        <div className="flex gap-2.5 pt-1">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">{submit ? 'Cancel' : 'Close'}</button>
          {submit && <button type="submit" disabled={busy} className="btn-primary flex-1">{busy ? busyText : submit}</button>}
        </div>
        {extra}
      </form>
    </dialog>
  )
}

export function History({ entries, onRemoveNote, empty = 'Nothing here yet.' }) {
  if (entries.length === 0) return <p className="text-muted">{empty}</p>
  return (
    <ul>
      {entries.map(entry => (
        <li key={entry._id} className="flex gap-3.5 py-3 border-t border-border">
          <span className="w-[52px] shrink-0 text-sm leading-[1.55] text-muted">
            {formatDate(entry.last_at ?? entry._creationTime, 'MMM d')}
          </span>
          <span className="flex-1 min-w-0 flex flex-col gap-0.5">
            <strong className="font-semibold">{entry.title}</strong>
            <span className="text-sm text-muted whitespace-pre-line [overflow-wrap:anywhere]">
              {entry.kind === 'opened' ? `Seen ${{ 1: 'once', 2: 'twice' }[entry.count ?? 1] ?? `${entry.count} times`}` : entry.detail}
            </span>
            {entry.kind === 'note' && onRemoveNote && (
              <button type="button" onClick={() => onRemoveNote(entry._id)} className="link text-sm self-start">Delete note</button>
            )}
          </span>
        </li>
      ))}
    </ul>
  )
}

export function Figure({ label, value, children, alert }) {
  return (
    <div className="flex-1 basis-[150px] flex flex-col gap-[3px]">
      <span className="text-sm text-muted">{label}</span>
      <strong className="text-[22px] font-semibold tracking-[-0.02em] leading-tight">{value}</strong>
      <span className={`text-sm ${alert ? 'text-danger font-semibold' : 'text-muted'}`}>{children}</span>
    </div>
  )
}

export function Search({ label, value, onChange }) {
  return (
    <input type="search" aria-label={label} placeholder={label} value={value} onChange={e => onChange(e.target.value)} className="input md:max-w-[420px] md:flex-1 md:basis-[260px]" />
  )
}

export function Pick({ label, value, onChange, options, className = 'w-[170px]' }) {
  return (
    <select aria-label={label} value={value} onChange={e => onChange(e.target.value)} className={`input ${className}`}>
      {options.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
    </select>
  )
}
