/** Adds up money without the stray fractions of a cent that plain sums leave. */
export function sumMoney(amounts) {
  return Math.round(amounts.reduce((total, n) => total + Number(n || 0), 0) * 100) / 100
}

/** The figures at the top of a job. `invoices` come from `api.jobs.dashboard`. */
export function jobTotals(workItems, invoices) {
  const unbilled = workItems.filter(item => !item.invoice_id)
  return {
    unbilledItems: unbilled,
    unbilledHours: sumMoney(unbilled.map(item => item.hours)),
    unbilledAmount: sumMoney(unbilled.map(item => item.amount)),
    // A void invoice was cancelled, so nobody owes it. Money that did arrive on
    // one before it was voided was still received.
    invoiced: sumMoney(invoices.filter(i => i.status !== 'void').map(i => i.total_amount)),
    received: sumMoney(invoices.map(i => i.paid)),
  }
}

export function invoiceBalance(invoice, payments) {
  const paid = sumMoney(payments.map(p => p.amount))
  return {
    paid,
    balance: invoice.status === 'void' ? 0 : sumMoney([invoice.total_amount, -paid]),
  }
}
