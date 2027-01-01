import { useEffect, useSyncExternalStore } from 'react'
import { useNavigate } from 'react-router-dom'
import { isOverdue } from './status'

// What makes the website behave like an app: installing it, its badge, and
// knowing whether there is a connection.

export const isInstalled = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true

/** iPads say they are Macs, but no Mac has a touch screen. */
export const isApple = () =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)

let offer = null
const listeners = new Set()
const tell = value => {
  offer = value
  for (const listener of listeners) listener()
}

/** Call once, early: browsers make this offer only once, soon after loading. */
export function listenForInstall() {
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    tell(event)
  })
  window.addEventListener('appinstalled', () => tell(null))
}

/** A function that opens the browser's own install window, or null. */
export function useInstall() {
  const event = useSyncExternalStore(
    listener => { listeners.add(listener); return () => listeners.delete(listener) },
    () => offer,
  )
  return event && (async () => {
    event.prompt()
    await event.userChoice
    tell(null)
  })
}

export function useOnline() {
  return useSyncExternalStore(
    listener => {
      window.addEventListener('online', listener)
      window.addEventListener('offline', listener)
      return () => {
        window.removeEventListener('online', listener)
        window.removeEventListener('offline', listener)
      }
    },
    () => navigator.onLine,
  )
}

export const worker = () => navigator.serviceWorker?.register(`${import.meta.env.BASE_URL}sw.js`)

/** For signed-in pages only: a client who opens a link gets none of this. */
export function useAppShell({ invoices, todos, today }) {
  const navigate = useNavigate()
  useEffect(() => {
    worker()?.catch(err => console.error('Could not start the app in the background', err))
    const open = ({ data }) => typeof data?.open === 'string' && data.open.startsWith('/') && navigate(data.open)
    navigator.serviceWorker?.addEventListener('message', open)
    return () => navigator.serviceWorker?.removeEventListener('message', open)
  }, [navigate])

  // The number on the app's icon: what needs doing today.
  const waiting = invoices.filter(i => isOverdue(i, today)).length + todos.filter(t => t.due_date && t.due_date <= today).length
  useEffect(() => {
    if (!isInstalled()) return
    navigator.setAppBadge?.(waiting).catch(() => {})
  }, [waiting])
}
