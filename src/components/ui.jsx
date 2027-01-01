import { useEffect, useId, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { animate, AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { formatDate } from '../lib/dates'
import { totalLines } from '../lib/money'
import Icon from './Icon'

export function Mark({ size = 30 }) {
  return (
    <span aria-hidden="true" className="flex items-center justify-center bg-button rounded-btn shrink-0" style={{ width: size, height: size }}>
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
  Lead: 'bg-white border-wait',
  Active: 'bg-ink border-ink text-white',
  Overdue: 'bg-[#fbe4df] border-[#fbe4df] text-[#8c1d13]',
  Quoted: 'bg-soft border-soft',
  Unpaid: 'bg-soft border-soft',
  'Partly paid': 'bg-soft border-soft',
  Sent: 'bg-soft border-soft',
  Draft: 'bg-white border-dashed border-wait',
  Ready: 'bg-accent border-accent text-on-accent',
}
export function Tag({ children, look = children }) {
  return <span className={`tag ${TAGS[look] ?? 'bg-white border-border text-muted'}`}>{children}</span>
}

const PARTS = [
  ['paid', 'Paid', 'bg-ink'],
  ['awaiting', 'Awaiting payment', 'bg-wait'],
  ['ready', 'Ready to bill', 'bg-ready'],
]

/** Where a job's money stands: paid, awaiting payment, ready to bill, not started. */
export function MoneyBar({ money, height = 12 }) {
  const total = Math.max(money.price ?? 0, money.paid + money.awaiting + money.ready)
  const share = key => (total ? (money[key] / total) * 100 : 0)
  return (
    <div
      role="img"
      aria-label={PARTS.map(([key, label]) => `${label} ${Math.round(share(key))}%`).join(', ')}
      className="flex w-full border border-field rounded overflow-hidden bg-white"
      style={{ height }}
    >
      <span className="grow flex w-full">
        {PARTS.map(([key, , color]) => <span key={key} className={`${color} transition-[width] duration-500`} style={{ width: `${share(key)}%` }} />)}
      </span>
    </div>
  )
}

export function Swatch({ color, children }) {
  return (
    <span className="inline-flex items-center gap-[7px] text-sm text-muted">
      <span className={`w-3 h-3 rounded-[3px] border border-field ${color}`} />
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

/** Counts up to the amount the first time it's shown, then follows changes. */
function Rolling({ pairs, currency }) {
  const still = useReducedMotion()
  const [part, setPart] = useState(still ? 1 : 0)
  useEffect(() => {
    if (still) return setPart(1)
    const run = animate(0, 1, { duration: 0.9, ease: [0.2, 0.8, 0.2, 1], onUpdate: setPart })
    return () => run.stop()
  }, [still])
  const text = at => totalLines(pairs.map(([amount, code]) => [Math.round(amount * at * 100) / 100, code]), currency)
  // The final amount holds the space, so nothing around it moves.
  return totalLines(pairs, currency).map((line, i) => (
    <span key={i} className={`grid ${i ? 'text-2xl mt-1.5' : ''}`}>
      <span className={`col-start-1 row-start-1 ${part < 1 ? 'opacity-0' : ''}`}>{line}</span>
      {part < 1 && <span aria-hidden="true" className="col-start-1 row-start-1">{text(part)[i]}</span>}
    </span>
  ))
}

/** A big total. Jobs in another currency get their own smaller line. */
export function Total({ pairs, currency, className = 'text-[40px] md:text-[52px]' }) {
  return <p className={`money ${className}`}><Rolling pairs={pairs} currency={currency} /></p>
}

/** One thing to do on a page: a link, a phone or mail address, or a button. */
function Act({ act, className, children }) {
  const { to, href, onClick, disabled, type = 'button', value } = act
  if (to) return <Link to={to} className={className} aria-label={act.label}>{children}</Link>
  if (href) return <a href={href} className={className} aria-label={act.label}>{children}</a>
  return <button type={type} value={value} onClick={onClick} disabled={disabled} className={className} aria-label={act.label}>{children}</button>
}

/** The bar at the top of a phone screen. The title joins it once it has scrolled away. */
function TopBar({ title, back, acts, past }) {
  const navigate = useNavigate()
  const first = window.history.state?.idx > 0
  return (
    <div data-topbar className={`md:hidden sticky top-0 z-10 -mx-4 px-2 pt-[env(safe-area-inset-top)] transition-colors duration-200 border-b ${past ? 'bg-paper/85 backdrop-blur-xl border-border' : 'border-transparent'}`}>
      <div className="h-[50px] grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        {back ? (
          // Goes where the back gesture goes, and up a level when there is nothing to go back to.
          <button type="button" onClick={() => (first ? navigate(-1) : navigate(back[1]))} aria-label="Back" className="justify-self-start flex items-center min-h-[44px] pr-3 pl-1 font-semibold active:opacity-50">
            <Icon name="back" size={24} />
          </button>
        ) : <span />}
        <AnimatePresence initial={false}>
          {past && (
            <motion.span aria-hidden="true" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.16 }} className="col-start-2 font-semibold text-[17px] truncate max-w-[55vw]">{title}</motion.span>
          )}
        </AnimatePresence>
        <div className="col-start-3 justify-self-end flex items-center gap-1">
          {acts.map(act => (
            <Act key={act.label} act={act} className={act.icon ? 'w-11 h-11 flex items-center justify-center rounded-full active:bg-soft' : `min-h-[44px] px-3 font-semibold active:opacity-50 disabled:opacity-40 ${act.primary ? 'text-accent-ink' : ''}`}>
              {act.icon ? <Icon name={act.icon} size={23} /> : act.short ?? act.label}
            </Act>
          ))}
        </div>
      </div>
    </div>
  )
}

/**
 * The top of every screen. `acts` are what can be done here, most important
 * last. A computer shows them as buttons. A phone shows those of a list or form
 * in its top bar, and those of a record as tiles under the title. `desk` and
 * `phone` keep one to a single kind of screen.
 */
export function PageHead({ title, tag, crumbs, back = crumbs?.at(-1), acts = [], bar = !crumbs, children }) {
  const heading = useRef(null)
  const [past, setPast] = useState(false)
  useEffect(() => {
    document.title = `${title} | Invoicer`
  }, [title])
  useEffect(() => {
    if (!window.IntersectionObserver) return
    const watch = new IntersectionObserver(([entry]) => setPast(!entry.isIntersecting && entry.boundingClientRect.top < 90), { rootMargin: '-50px 0px 0px 0px' })
    watch.observe(heading.current)
    return () => watch.disconnect()
  }, [])
  const shown = acts.filter(Boolean)
  const tiles = bar ? [] : shown.filter(act => !act.desk).reverse()
  return (
    <>
      <TopBar title={title} back={back} acts={bar ? shown.filter(act => !act.desk) : []} past={past} />
      <header className="flex flex-col gap-3 max-md:-mt-1">
        {crumbs && (
          <nav aria-label="Breadcrumb" className="text-sm text-muted flex flex-wrap gap-1.5 max-md:hidden">
            {crumbs.map(([label, to], i) => (
              <span key={to}>{i > 0 && <span aria-hidden="true">/ </span>}<Link to={to} className="link">{label}</Link></span>
            ))}
          </nav>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 min-w-0"><h1 ref={heading}>{title}</h1>{tag}</div>
          <div className="flex flex-wrap gap-2 max-md:hidden empty:hidden">
            {children}
            {shown.filter(act => !act.phone).map(act => <Act key={act.label} act={act} className={act.primary ? 'btn-primary' : 'btn-secondary'}>{act.label}</Act>)}
          </div>
        </div>
        {tiles.length > 0 && (
          <div data-tiles className="md:hidden grid auto-cols-fr grid-flow-col gap-2">
            {tiles.map(act => (
              <Act key={act.label} act={act} className={`min-w-0 flex flex-col items-center justify-center gap-1 min-h-[64px] rounded-card text-[13px] leading-tight font-semibold px-1 touch-manipulation transition active:scale-[0.96] disabled:opacity-50 ${act.primary ? 'bg-button text-on-button' : 'bg-white'}`}>
                <Icon name={act.icon} size={22} /><span className="truncate max-w-full">{act.short ?? act.label}</span>
              </Act>
            ))}
          </div>
        )}
      </header>
    </>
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

/** Choices in a row, for phones: `options` is [value, label] pairs. */
export function Chips({ label, value, onChange, options }) {
  return (
    <div role="group" aria-label={label} className="scroller">
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className="chip">{text}</button>
      ))}
    </div>
  )
}

/** Two to four choices where the mark slides across to the one picked. */
export function Segments({ label, value, onChange, options, className = '' }) {
  const id = useId()
  return (
    <div role="group" aria-label={label} className={`flex bg-white rounded-btn p-[3px] ${className}`}>
      {options.map(([key, text]) => (
        <button key={key} type="button" aria-pressed={value === key} onClick={() => onChange(key)} className={`relative flex-1 min-w-0 min-h-[44px] px-2 text-sm font-semibold whitespace-nowrap touch-manipulation transition-colors ${value === key ? 'text-on-button' : ''}`}>
          {value === key && <motion.span layoutId={id} className="absolute inset-0 bg-button rounded-btn" transition={{ type: 'spring', stiffness: 500, damping: 38 }} />}
          <span className="relative">{text}</span>
        </button>
      ))}
    </div>
  )
}

/** The shape of a screen, while its data is on the way. */
export function Skeleton() {
  return (
    <div role="status" className="flex flex-col gap-4 pt-[58px] md:pt-0">
      <span className="sr-only">Loading</span>
      <div className="bone h-9 w-48" /><div className="bone h-52" /><div className="bone h-32" /><div className="bone h-32" />
    </div>
  )
}
