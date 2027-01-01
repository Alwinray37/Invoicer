import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { todayString } from './dates'

const BookContext = createContext(null)

/** The current date, also after the page has been left open overnight. */
export function useToday() {
  const [today, setToday] = useState(todayString)
  useEffect(() => {
    const check = () => setToday(todayString())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  return today
}

/**
 * One live copy of the user's jobs, invoices, clients, to-dos and settings for
 * every screen. `children` can use `useBook()` without checking for loading.
 */
export function BookProvider({ children, fallback }) {
  const data = useQuery(api.account.overview)
  const prepare = useMutation(api.account.prepare)
  const today = useToday()

  // Gives older and imported jobs their client records. If it fails the app
  // still works, and it runs again next time.
  useEffect(() => {
    prepare().catch(err => console.error('Could not link clients', err))
  }, [prepare])

  const book = useMemo(() => {
    if (!data) return null
    const jobs = new Map(data.jobs.map(job => [job._id, job]))
    return {
      ...data,
      today,
      jobById: jobs,
      clientById: new Map(data.clients.map(client => [client._id, client])),
      invoices: data.invoices.map(invoice => ({ ...invoice, job: jobs.get(invoice.job_id) })),
    }
  }, [data, today])

  return book ? <BookContext.Provider value={book}>{children}</BookContext.Provider> : fallback
}

export const useBook = () => useContext(BookContext)
