import { Suspense, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import { useClerk } from '@clerk/react'
import { motion, MotionConfig } from 'motion/react'
import { Toaster } from 'sonner'
import { api } from '../../convex/_generated/api'
import { useMutation } from 'convex/react'
import { forgetLook, useLook } from '../lib/look'
import { turnOffHere } from '../lib/push'
import { useAppShell } from '../lib/pwa'
import { BookProvider, useBook } from '../lib/useBook'
import ClientForm from './ClientForm'
import Icon from './Icon'
import JobForm from './JobForm'
import { Sheet, Sheets } from './Sheet'
import { TodoForm } from './TodoList'
import { Mark, Skeleton, Spinner } from './ui'

const SIDE = [['Today', '/', 'today'], ['Jobs', '/jobs', 'jobs'], ['Clients', '/clients', 'clients'], ['Invoices', '/invoices', 'invoice'], ['Settings', '/settings', 'settings']]
const TABS = [SIDE[0], SIDE[1], null, SIDE[3], SIDE[2]]

export function SignOutButton({ className }) {
  const { signOut } = useClerk()
  const removeDevice = useMutation(api.push.removeDevice)
  async function leave() {
    // The next person on this device shouldn't get this account's notifications or colors.
    // Without a connection the server never answers, so don't wait for it long.
    const wait = new Promise(resolve => setTimeout(resolve, 3000))
    await Promise.race([turnOffHere(removeDevice), wait]).catch(err => console.error(err))
    forgetLook()
    signOut()
  }
  return <button type="button" onClick={leave} className={className}>Sign out</button>
}

/** What the + in the middle of the tab bar offers. */
function AddSheet({ onClose, onPick }) {
  const id = useId()
  const { jobs } = useBook()
  const choices = [
    jobs.length > 0 && ['Log work', 'Hours or a set price on a job', 'clock', { to: '/log' }],
    jobs.length > 0 && ['New invoice', 'Bill work you have logged', 'invoice', { to: '/invoices/new' }],
    ['New job', 'Something to work on and bill', 'jobs', { form: 'job' }],
    ['New client', 'Who you work for', 'clients', { form: 'client' }],
    ['New to-do', 'A call to make or work to finish', 'check', { form: 'todo' }],
  ].filter(Boolean)
  return (
    <Sheet labelledBy={id} onClose={onClose}>
      <h2 id={id} className="text-[26px] mb-2">Add</h2>
      <ul>
        {choices.map(([label, about, icon, pick]) => (
          <li key={label}>
            <button type="button" aria-label={label} onClick={() => onPick(pick)} className="w-full flex items-center gap-4 py-2.5 text-left active:opacity-60">
              <span className="w-12 h-12 rounded-full bg-soft flex items-center justify-center"><Icon name={icon} size={22} /></span>
              <span className="flex flex-col"><strong className="font-semibold text-[17px]">{label}</strong><span className="text-sm text-muted">{about}</span></span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  )
}

function TabBar({ active }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(null)
  const close = () => setOpen(null)
  return (
    <>
      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-10 flex items-stretch bg-white/90 backdrop-blur-xl border-t border-border px-1 h-[var(--tabs)] pb-[env(safe-area-inset-bottom)]">
        {TABS.map(tab => {
          if (!tab) {
            return (
              <button key="add" type="button" aria-label="Add" onClick={() => setOpen('add')} className="flex-1 flex items-center justify-center touch-manipulation group">
                <span className="w-[50px] h-[50px] rounded-full bg-button text-on-button flex items-center justify-center transition group-active:scale-90"><Icon name="plus" size={24} /></span>
              </button>
            )
          }
          const [name, to, icon] = tab
          return (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `relative flex-1 flex flex-col items-center justify-center gap-[3px] text-[12px] font-semibold touch-manipulation transition-colors ${active(to, isActive) ? '' : 'text-muted'}`}>
              {({ isActive }) => (
                <>
                  {active(to, isActive) && <motion.span layoutId="tab" className="absolute top-0 w-9 h-[3px] rounded-b-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                  <Icon name={icon} size={22} />{name}
                </>
              )}
            </NavLink>
          )
        })}
      </nav>
      <Sheets mode="wait">
        {open === 'add' && (
          <AddSheet
            key="add" onClose={close}
            onPick={({ to, form }) => {
              setOpen(form ?? null)
              if (to) navigate(to)
            }}
          />
        )}
        {open === 'job' && <JobForm key="job" onClose={close} />}
        {open === 'client' && <ClientForm key="client" onClose={close} onCreated={id => navigate(`/clients/${id}`)} />}
        {open === 'todo' && <TodoForm key="todo" onClose={close} />}
      </Sheets>
    </>
  )
}

/** Opening something slides in from the right, going back from the left, and tabs just fade. */
function Screen() {
  const { pathname, key } = useLocation()
  const pop = useNavigationType() === 'POP'
  const depth = pathname.split('/').filter(Boolean).length
  const last = useRef({ depth, pathname })
  const places = useRef(new Map())
  const from = last.current.pathname === pathname ? 0 : Math.sign(depth - last.current.depth)

  // Back returns to where the list was, and anything new starts at the top.
  useLayoutEffect(() => {
    last.current = { depth, pathname }
    window.scrollTo(0, pop ? places.current.get(key) ?? 0 : 0)
    const saved = places.current
    const remember = () => saved.set(key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => window.removeEventListener('scroll', remember)
    // Filters change the key but not the path, and shouldn't move the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname])

  return (
    <motion.div
      key={pathname} className="flex flex-col gap-4 md:gap-6"
      initial={{ opacity: 0, x: from * 36 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.24, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <Suspense fallback={<Spinner />}><Outlet /></Suspense>
    </motion.div>
  )
}

function SignedIn({ active }) {
  const { look, invoices, todos, today } = useBook()
  useLook(look, { remember: true })
  useAppShell({ invoices, todos, today })
  return <><Screen /><TabBar active={active} /></>
}

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 px-3">
      <Mark /><span className="font-display font-bold text-[21px]">Invoicer</span>
    </Link>
  )
}

export default function Layout() {
  const { pathname } = useLocation()
  // Estimates belong to a job, so keep Jobs marked while one is open.
  const active = (to, isActive) => isActive || (to === '/jobs' && pathname.startsWith('/estimates'))
  return (
    <MotionConfig reducedMotion="user">
      <div className="md:flex items-start">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-20 focus:m-3 focus:p-3 focus:bg-white">Skip to content</a>

        <nav aria-label="Main" className="hidden md:flex w-[220px] shrink-0 h-screen sticky top-0 flex-col gap-7 px-5 pt-10 pb-6 overflow-y-auto">
          <Brand />
          <div className="flex flex-col gap-1">
            {SIDE.map(([name, to, icon]) => (
              <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 min-h-[44px] px-3 rounded-btn text-base font-semibold ${active(to, isActive) ? 'bg-white' : 'text-muted hover:text-ink'}`}>
                <Icon name={icon} />{name}
              </NavLink>
            ))}
          </div>
          <SignOutButton className="mt-auto min-h-[44px] px-3 text-left text-muted hover:text-ink" />
        </nav>

        <main id="main" className="flex-1 min-w-0 max-w-[1240px] px-4 pb-[calc(var(--tabs)+28px)] md:pl-5 md:pr-10 md:pt-10 md:pb-12 overflow-x-clip">
          <BookProvider fallback={<Skeleton />}><SignedIn active={active} /></BookProvider>
        </main>
      </div>
      <Toaster
        position="bottom-center" offset={24} mobileOffset={{ bottom: 'calc(var(--tabs) + 12px)' }}
        toastOptions={{ unstyled: true, classNames: { toast: 'w-full flex items-center gap-3 bg-ink text-white rounded-card px-4 py-3.5 font-body text-[15px] shadow-lg', title: 'font-semibold', content: 'flex-1 min-w-0', actionButton: 'font-semibold underline underline-offset-[3px] min-h-[32px] px-1' } }}
      />
    </MotionConfig>
  )
}
