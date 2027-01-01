import { useSyncExternalStore } from 'react'

// The same width at which Tailwind's `md:` starts.
const query = () => window.matchMedia?.('(max-width: 767px)')

export const usePhone = () =>
  useSyncExternalStore(
    change => {
      const phone = query()
      phone?.addEventListener('change', change)
      return () => phone?.removeEventListener('change', change)
    },
    () => Boolean(query()?.matches),
  )
