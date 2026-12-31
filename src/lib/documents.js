// The invoice page, the estimate page and the client's page all show the same
// "paper". They use the shape that `api.share.get` returns.

export function invoiceDoc({ invoice, job, workItems, payments, business, contact_name }, paid) {
  return {
    type: 'invoice',
    number: invoice.invoice_number,
    status: invoice.status,
    currency: job.currency,
    billing_type: job.billing_type,
    issued_date: invoice.issued_date,
    due_date: invoice.due_date,
    total_hours: invoice.total_hours,
    total_amount: invoice.total_amount,
    paid,
    notes: invoice.notes,
    items: workItems,
    payments,
    from: { ...business, name: invoice.payable_to || business.name, payment_details: invoice.payable_details },
    to: { name: job.client_name, contact_name, email: job.client_email, address: job.client_address },
  }
}

export function estimateDoc({ estimate, job, business, contact_name }) {
  return {
    type: 'estimate',
    number: estimate.estimate_number,
    status: estimate.status,
    currency: job.currency,
    due_date: estimate.good_until,
    sent_at: estimate.sent_at,
    total_amount: estimate.total_amount,
    notes: estimate.terms,
    items: estimate.items,
    from: { ...business, payment_details: '' },
    to: { name: job.client_name, contact_name, email: job.client_email, address: job.client_address },
  }
}

export const pdfName = doc => `${doc.type}-${doc.number}.pdf`

/** The PDF library is large, so it is only loaded when someone wants a PDF. */
async function buildPDF(doc) {
  const { buildEstimatePDF, buildInvoicePDF } = await import('./generatePDF')
  const { type, from, to } = doc
  const job = {
    name: to.name || from.name,
    client_name: to.name,
    client_email: to.email,
    client_address: to.address,
    billing_type: doc.billing_type,
    currency: doc.currency,
  }
  const common = { job, business: from, contact_name: to.contact_name }
  if (type === 'estimate') {
    return buildEstimatePDF({
      ...common,
      estimate: { ...doc, estimate_number: doc.number, good_until: doc.due_date, terms: doc.notes },
    })
  }
  return buildInvoicePDF({
    ...common,
    invoice: { ...doc, invoice_number: doc.number, payable_to: from.name, payable_details: from.payment_details },
    workItems: doc.items.map(item => ({ ...item, rate: item.rate ?? (item.hours > 0 ? item.amount / item.hours : 0) })),
    // A client's page only knows how much was paid, not when.
    payments: doc.payments ?? (doc.paid > 0 ? [{ date: '', note: 'Paid so far', amount: doc.paid }] : []),
  })
}

export async function downloadPDF(doc) {
  (await buildPDF(doc)).save(pdfName(doc))
}

/** The PDF as base64 text, for attaching to an email. */
export async function pdfAttachment(doc) {
  const uri = (await buildPDF(doc)).output('datauristring')
  return { filename: pdfName(doc), content: uri.slice(uri.indexOf('base64,') + 7) }
}
