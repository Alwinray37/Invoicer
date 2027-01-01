import { useState } from 'react'
import { ConvexError } from 'convex/values'

// Convex hides unexpected server errors in production, so only messages we
// threw on purpose (ConvexError) are worth showing.
function errorMessage(err) {
  return err instanceof ConvexError ? err.data : 'Something went wrong. Please try again.'
}

/** Runs one save at a time and keeps the message to show if it fails. */
export function useSave() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  /** Resolves to true when it worked. Throw a string for a form mistake. */
  async function save(work) {
    if (busy) return false
    setBusy(true)
    setError('')
    try {
      await work()
      return true
    } catch (err) {
      setError(typeof err === 'string' ? err : errorMessage(err))
      return false
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, save, setError }
}
