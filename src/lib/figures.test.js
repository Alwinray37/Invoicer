import { expect, test } from 'vitest'
import { billedRate } from '../components/WorkForm'
import { groupTodos } from '../components/TodoList'
import { clientFigures } from '../pages/ClientsPage'
import { inPeriod } from '../pages/InvoicesPage'
import { jobSummary } from '../pages/JobsPage'
import { billable } from '../pages/TodayPage'
import { dayLabel } from './dates'
import { mailtoLink, starterEmail } from './messages'
import { money, parseMoney, totalLines } from './money'
import { dueText, invoiceStatus, owed } from './status'

const today = '2026-12-31'
const noMoney = { paid: 0, awaiting: 0, ready: 0, unbilled: 0, unbilled_hours: 0, billed: 0, price: null, left: null }
const job = { _id: 'j', name: 'Website', client_name: 'Acme', client_id: 'c', status: 'active', currency: 'USD', due_date: '', done_date: '', _creationTime: Date.now(), estimate: null, money: noMoney }
const invoice = { _id: 'i', job_id: 'j', job, invoice_number: '1', status: 'unpaid', total_amount: 100, paid: 0, issued_date: '2026-12-01', due_date: '2026-12-29' }

test('typed money is read the way people write it, and nothing else is', () => {
  expect(['1,900.00', ' $95 ', '2.5', '1000000'].map(parseMoney)).toEqual([1900, 95, 2.5, 1000000])
  for (const bad of ['', 'abc', '1,9', '1.900,00', '12 34']) expect(parseMoney(bad), bad).toBeNaN()
})

test('amounts in different currencies are never added together', () => {
  expect(totalLines([[10, 'USD'], [5, 'EUR'], [0.1, 'USD'], [0.2, 'USD'], [0, 'GBP']])).toEqual(['$10.30', '€5.00'])
  expect(totalLines([], 'EUR')).toEqual(['€0.00'])
  expect(money(5, 'not a currency')).toBe('not a currency 5.00')
})

test('what is owed and how late it is', () => {
  expect(dueText(invoice, today)).toBe('2 days overdue')
  expect(invoiceStatus(invoice, today)).toBe('Overdue')
  expect(invoiceStatus({ ...invoice, due_date: today, paid: 40, status: 'partial' }, today)).toBe('Partly paid')
  expect(dueText({ due_date: '2027-01-04' }, today)).toBe('Due Monday')
  expect(owed({ ...invoice, paid: 40, status: 'partial' })).toBe(60)
  for (const status of ['draft', 'void', 'paid']) expect(owed({ ...invoice, status }), status).toBe(0)
})

test('dates show the year only when it could be mistaken', () => {
  expect(dayLabel('2027-01-15', today)).toBe('January 15')
  expect(dayLabel('2025-01-15', today)).toBe('January 15, 2025')
})

test('Today lists unbilled work and drafts, largest first', () => {
  const rows = billable(
    [{ ...job, money: { ...noMoney, unbilled: 50, unbilled_hours: 1 } }, { ...job, _id: 'k', status: 'archived', money: { ...noMoney, unbilled: 9 } }],
    [invoice, { ...invoice, _id: 'd', status: 'draft' }],
  )
  expect(rows.map(r => [r.action, r.to, r.sub])).toEqual([['Finish', '/invoices/d', 'Website'], ['Bill this', '/invoices/new?job=j', 'Acme, 1 hour']])
})

test('late to-dos stay under Today', () => {
  const todo = due_date => ({ due_date })
  const groups = groupTodos(['', '2027-02-01', '2027-01-07', '2027-01-01', '2026-12-30', today].map(todo), today)
  expect(groups.map(([label, list]) => [label, list.length])).toEqual([['Today', 2], ['Tomorrow', 1], ['Next 7 days', 1], ['Later', 1], ['No date', 1]])
})

test('a quote without an answer stands out after a week', () => {
  const quoted = days => ({ ...job, status: 'quoted', estimate: { total_amount: 760, sent_at: new Date(2026, 11, 31 - days).getTime() } })
  const book = { today, todos: [] }
  expect(jobSummary(quoted(3), book)).toEqual({ amount: '$760.00', note: 'Sent 3 days ago', hot: false })
  expect(jobSummary(quoted(8), book).hot).toBe(true)
  expect(jobSummary({ ...job, due_date: '2026-12-30' }, book)).toMatchObject({ amount: 'Nothing billed yet', hot: true })
})

test("a client's totals only count their own jobs", () => {
  const other = { ...invoice, _id: 'o', job_id: 'k' }
  const figures = clientFigures({ _id: 'c' }, { jobs: [job, { ...job, _id: 'k', client_id: 'x' }], invoices: [invoice, other], today })
  expect(figures).toMatchObject({ jobs: [job], invoices: [invoice], owed: [[100, 'USD']], overdue: true })
})

test('invoice periods', () => {
  expect(['3m', 'year', 'last', 'all'].map(p => inPeriod('2026-06-01', p, today))).toEqual([false, true, false, true])
})

test('billed work keeps the rate or amount it was billed at', () => {
  const hourly = { hourly_rate: 100 }
  expect(billedRate({ rate: 50, hours: 2, amount: 100 }, 3, hourly)).toBe(50)
  expect(billedRate({ hours: 2, amount: 90 }, 2, hourly)).toBe(45)
  expect(billedRate({ hours: 2, amount: 90 }, 3, hourly)).toBe(100)
})

test('the starter email says what is owed and when, and survives a mail link', () => {
  const doc = { type: 'invoice', number: '1042', currency: 'USD', total_amount: 1900, due_date: '2026-12-29', to: { contact_name: 'Priya Nair' } }
  const mail = starterEmail('reminder', doc, { balance: 900, today, businessName: 'Tom & Co' })
  expect(mail.subject).toBe('Invoice 1042 is overdue')
  expect(mail.message).toMatch(/^Hi Priya,\n\nInvoice 1042 for \$900\.00 was due on December 29\./)
  const url = new URL(mailtoLink({ to: 'a+b@c.example?bcc=x@y.example', ...mail }))
  expect([...url.searchParams.keys()]).toEqual(['subject', 'body'])
  expect(url.searchParams.get('body')).toContain('Tom & Co')
  expect(starterEmail('invoice', { ...doc, due_date: '', to: { contact_name: '' } }, { today }).message).toBe('Hi,\n\nHere is invoice 1042 for $1,900.00.\n\nThanks')
})
