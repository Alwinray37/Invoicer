import { format } from 'date-fns'

// Dates are stored as "YYYY-MM-DD". `new Date('2026-01-05')` means midnight
// UTC, which is still Jan 4 in the US, so parse them as local time instead.
export function formatDate(date, pattern = 'MMM d, yyyy') {
  return format(new Date(`${date}T00:00:00`), pattern)
}
