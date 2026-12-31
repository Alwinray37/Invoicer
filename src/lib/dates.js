import { addDays as addDaysTo, differenceInCalendarDays, format } from 'date-fns'

// Dates are stored as "YYYY-MM-DD". `new Date('2026-01-05')` means midnight
// UTC, which is still Jan 4 in the US, so parse them as local time instead.
const parse = date => new Date(`${date}T00:00:00`)
const toDate = value => (typeof value === 'number' ? new Date(value) : parse(value))

/** Takes a saved date, or a timestamp in ms. */
export function formatDate(date, pattern = 'MMM d, yyyy') {
  return format(toDate(date), pattern)
}

export const todayString = () => format(new Date(), 'yyyy-MM-dd')

export const addDays = (date, days) => format(addDaysTo(parse(date), days), 'yyyy-MM-dd')

/** Whole days from `from` to `to`. Negative when `to` is earlier. */
export const daysBetween = (from, to) => differenceInCalendarDays(toDate(to), toDate(from))

/** "January 12", with the year only when it is more than half a year away. */
export function dayLabel(date, today = todayString()) {
  return formatDate(date, Math.abs(daysBetween(today, date)) < 183 ? 'MMMM d' : 'MMMM d, yyyy')
}

export function plural(count, word, many = `${word}s`) {
  return `${count} ${count === 1 ? word : many}`
}
