import { expect, test } from 'vitest'
import { invoiceBalance, jobTotals } from './totals'

const invoice = (total_amount, paid, status) => ({ total_amount, paid, status })
const payments = (...amounts) => amounts.map((amount) => ({ amount }))

test('void invoices are left out of what a job has invoiced', () => {
  const totals = jobTotals([], [invoice(100, 100, 'paid'), invoice(40, 0, 'void')])
  expect(totals.invoiced).toBe(100)
})

test('money received on an invoice still counts after it is voided', () => {
  expect(jobTotals([], [invoice(40, 15, 'void')]).received).toBe(15)
})

test('only work that is not on an invoice counts as unbilled', () => {
  const items = [
    { hours: 1, amount: 33.33, invoice_id: null },
    { hours: 0.5, amount: 16.67, invoice_id: null },
    { hours: 8, amount: 800, invoice_id: 'inv' },
  ]
  expect(jobTotals(items, [])).toMatchObject({ unbilledHours: 1.5, unbilledAmount: 50 })
})

test('totals do not drift by fractions of a cent', () => {
  const items = [0.1, 0.2].map((amount) => ({ hours: 0, amount, invoice_id: null }))
  expect(jobTotals(items, []).unbilledAmount).toBe(0.3)
})

test('a fully paid invoice owes exactly zero', () => {
  const { paid, balance } = invoiceBalance(
    { total_amount: 0.3, status: 'paid' },
    payments(0.1, 0.1, 0.1),
  )
  expect(paid).toBe(0.3)
  expect(balance).toBe(0)
  expect(balance.toFixed(2)).toBe('0.00')
})

test('a void invoice owes nothing', () => {
  expect(invoiceBalance({ total_amount: 50, status: 'void' }, payments(20)).balance).toBe(0)
})
