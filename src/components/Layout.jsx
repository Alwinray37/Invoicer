import { Suspense } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useClerk } from '@clerk/react'
import { BookProvider } from '../lib/useBook'
import { Mark, Spinner } from './ui'

const ICONS = {
  Today: <><circle cx="10" cy="10" r="7" /><path d="M10 6v4l3 2" /></>,
  Jobs: <><rect x="3" y="4" width="4" height="12" rx="1" /><rect x="9" y="4" width="4" height="8" rx="1" /><path d="M16 4v5" /></>,
  Clients: <><circle cx="10" cy="7" r="3.2" /><path d="M3.8 17c.7-3.4 3-5 6.2-5s5.5 1.6 6.2 5" /></>,
  Invoices: <><path d="M5 3h10v14l-2.5-1.6L10 17l-2.5-1.6L5 17z" /><path d="M8 7h4M8 10.5h4" /></>,
  Settings: <><path d="M3 6h8M15 6h2M3 14h2M9 14h8" /><circle cx="13" cy="6" r="2" /><circle cx="7" cy="14" r="2" /></>,
  'Log work': <path d="M10 4v12M4 10h12" />,
}
const Icon = ({ name }) => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{ICONS[name]}</svg>
)

const SIDE = [['Today', '/'], ['Jobs', '/jobs'], ['Clients', '/clients'], ['Invoices', '/invoices'], ['Settings', '/settings']]
const TABS = [['Today', '/'], ['Jobs', '/jobs'], ['Log work', '/log'], ['Invoices', '/invoices'], ['Clients', '/clients']]

export function SignOutButton({ className }) {
  const { signOut } = useClerk()
  return <button type="button" onClick={() => signOut()} className={className}>Sign out</button>
}

export default function Layout() {
  const { pathname } = useLocation()
  // Estimates belong to a job, so keep Jobs marked while one is open.
  const active = (to, isActive) => isActive || (to === '/jobs' && pathname.startsWith('/estimates'))
  return (
    <div className="md:flex items-start">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-20 focus:m-3 focus:p-3 focus:bg-white">Skip to content</a>

      <nav aria-label="Main" className="hidden md:flex w-[220px] shrink-0 h-screen sticky top-0 flex-col gap-7 px-5 pt-10 pb-6 overflow-y-auto">
        <Link to="/" className="flex items-center gap-2.5 px-3">
          <Mark /><span className="font-display font-bold text-[21px]">Invoicer</span>
        </Link>
        <div className="flex flex-col gap-1">
          {SIDE.map(([name, to]) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 min-h-[44px] px-3 rounded-[10px] text-base font-semibold ${active(to, isActive) ? 'bg-white' : 'text-muted hover:text-ink'}`}>
              <Icon name={name} />{name}
            </NavLink>
          ))}
        </div>
        <SignOutButton className="mt-auto min-h-[44px] px-3 text-left text-muted hover:text-ink" />
      </nav>

      <main id="main" className="flex-1 min-w-0 px-4 pt-8 pb-28 md:pl-5 md:pr-10 md:pt-10 md:pb-12 flex flex-col gap-4 md:gap-6 max-w-[1240px]">
        <BookProvider fallback={<Spinner />}>
          <Suspense fallback={<Spinner />}><Outlet /></Suspense>
        </BookProvider>
      </main>

      <nav aria-label="Main" className="md:hidden fixed bottom-0 inset-x-0 z-10 flex bg-white border-t border-border px-2 pb-[max(env(safe-area-inset-bottom),6px)]">
        {TABS.map(([name, to]) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex-1 min-h-[60px] flex flex-col items-center justify-center gap-[3px] text-[13px] font-semibold border-t-[3px] ${active(to, isActive) ? 'border-ink' : 'border-transparent text-muted'}`}>
            <Icon name={name} />{name}
          </NavLink>
        ))}
      </nav>
    </div>
  )
}
