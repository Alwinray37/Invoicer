import { DEFAULT_LOOK } from '../../convex/lib/look'

// The invoice page, the estimate page and the client's page all show the same
// "paper". They use the shape that `api.share.get` returns.

export function invoiceDoc({ invoice, job, workItems, payments, business, contact_name }, paid, look) {
  return {
    look,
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

export function estimateDoc({ estimate, job, business, contact_name }, look) {
  return {
    look,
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

const asDataUrl = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(reader.result)
  reader.onerror = reject
  reader.readAsDataURL(blob)
})

async function fetchData(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${response.status} for ${url}`)
  return asDataUrl(await response.blob())
}

/**
 * The files a PDF needs inside it. Without one of them the PDF still works: it
 * uses a built-in font, or leaves the logo out.
 */
async function loadAssets(look) {
  const quiet = promise => promise.catch(err => console.error('Left out of the PDF:', err))
  const font = async (id, weight) => (await fetchData(`${import.meta.env.BASE_URL}fonts/${id}-${weight}.ttf`)).split(',')[1]
  const logo = async () => {
    const data = await fetchData(look.logo_url)
    const image = new Image()
    image.src = data
    await image.decode()
    return { data, width: image.naturalWidth, height: image.naturalHeight }
  }
  const [fonts, picture] = await Promise.all([
    quiet(Promise.all([font(look.heading, 700), font(look.text, 400), font(look.text, 700)])),
    look.logo_url ? quiet(logo()) : undefined,
  ])
  return { fonts: fonts && { heading: fonts[0], text: fonts[1], bold: fonts[2] }, logo: picture }
}

/** The PDF library is large, so it is only loaded when someone wants a PDF. */
async function buildPDF(doc) {
  const look = { ...DEFAULT_LOOK, ...doc.look }
  const [{ buildEstimatePDF, buildInvoicePDF }, assets] = await Promise.all([import('./generatePDF'), loadAssets(look)])
  const { type, from, to } = doc
  const job = {
    name: to.name || from.name,
    client_name: to.name,
    client_email: to.email,
    client_address: to.address,
    billing_type: doc.billing_type,
    currency: doc.currency,
  }
  const common = { job, business: from, contact_name: to.contact_name, look, assets }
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
