import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatDate } from './dates'
import { invoiceBalance } from './totals'

const accent = [200, 240, 74]   // #c8f04a
const ink    = [14, 14, 14]
const muted  = [86, 90, 78]     // #565a4e

/**
 * Starts a page the way invoices and estimates both begin: a lime bar, then
 * who it is from and to. jsPDF works like a drawing canvas, so everything is
 * placed by hand from top to bottom. Returns where the next part can start.
 */
function startPage({ title, number, dates, stamp, from, to }) {
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()

  doc.setFillColor(...accent)
  doc.rect(0, 0, pageW, 38, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.setTextColor(...ink)
  doc.text(title, 14, 22)
  if (stamp) {
    doc.setTextColor(190, 30, 30)
    doc.text(stamp, pageW / 2, 22, { align: 'center' })
  }
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...ink)
  doc.text(number, 14, 31)
  doc.setFontSize(9)
  dates.filter(Boolean).forEach((line, i) => doc.text(line, pageW - 14, 18 + i * 8, { align: 'right' }))

  let y = 50
  doc.setFontSize(9)
  doc.setTextColor(...muted)
  doc.text('From', 14, y)
  doc.text('To', pageW / 2, y)

  y += 5
  doc.setTextColor(...ink)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text(from.name || '', 14, y)
  doc.text(to.name || '', pageW / 2, y)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...muted)
  const wrap = lines => lines.filter(Boolean).flatMap(text => doc.splitTextToSize(text, 80))
  const fromLines = wrap(from.lines)
  const toLines = wrap(to.lines)
  if (fromLines.length) doc.text(fromLines, 14, y + 6)
  if (toLines.length) doc.text(toLines, pageW / 2, y + 6)
  const lineHeight = doc.getLineHeight() / doc.internal.scaleFactor
  const blockEnd = y + 6 + Math.max(fromLines.length, toLines.length) * lineHeight
  return { doc, y: Math.max(80, blockEnd + 6), lineHeight }
}

/** Where to draw a block of this height: on a new page if there's no room above the footer. */
function makeRoom(doc, top, height) {
  if (top + height <= doc.internal.pageSize.getHeight() - 15) return top
  doc.addPage()
  return 20
}

/** A heading with text under it that can run over several pages. */
function addText(doc, top, title, text, lineHeight) {
  let y = makeRoom(doc, top, 12)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(9)
  doc.setTextColor(...muted)
  if (title) doc.text(title, 14, y)
  doc.setFont('helvetica', 'normal')
  doc.setTextColor(...ink)
  y += 5
  for (const line of doc.splitTextToSize(text, doc.internal.pageSize.getWidth() - 28)) {
    y = makeRoom(doc, y, lineHeight)
    doc.text(line, 14, y)
    y += lineHeight
  }
}

function addFooter(doc, text) {
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  doc.setFillColor(...ink)
  doc.rect(0, pageH - 10, pageW, 10, 'F')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(255, 255, 255)
  doc.text(text, pageW / 2, pageH - 4, { align: 'center' })
}

/** Column styles only reach the body, so line headings and totals up with their numbers. */
const alignRight = columns => ({ section, column, cell }) => {
  if (section !== 'body' && columns.includes(column.index)) cell.styles.halign = 'right'
}

/** `business` and `contact_name` are optional: older callers don't have them. */
export function buildInvoicePDF({ invoice, job, workItems, payments, business, contact_name }) {
  const isVoid = invoice.status === 'void'
  const billingType = job?.billing_type === 'flat' ? 'flat' : 'hourly'
  const start = startPage({
    title: 'Invoice',
    number: `#${invoice.invoice_number}`,
    stamp: isVoid && 'VOID',
    dates: [`Issued: ${formatDate(invoice.issued_date)}`, invoice.due_date && `Due: ${formatDate(invoice.due_date)}`],
    from: { name: invoice.payable_to, lines: [business?.email, business?.address, invoice.payable_details] },
    to: { name: job.client_name, lines: [contact_name, job.client_email, job.client_address] },
  })
  const { doc, y, lineHeight } = start
  const pageW = doc.internal.pageSize.getWidth()

  // ── Work items table ─────────────────────────────────────
  const tableHead = billingType === 'flat'
    ? [['Date', 'Description', 'Amount']]
    : [['Date', 'Description', 'Hours', `Rate (${job.currency || 'USD'})`, 'Amount']]

  const tableBody = billingType === 'flat'
    ? workItems.map(item => [
        formatDate(item.date),
        item.description,
        `${job.currency || 'USD'} ${Number(item.amount ?? item.hours).toFixed(2)}`,
      ])
    : workItems.map(item => [
        formatDate(item.date),
        item.description,
        Number(item.hours || 0) > 0 ? Number(item.hours).toFixed(2) : '',
        Number(item.hours || 0) > 0 ? Number(item.rate ?? job.hourly_rate).toFixed(2) : '',
        `${Number(item.amount ?? (Number(item.hours) * Number(job.hourly_rate))).toFixed(2)}`,
      ])

  const tableFoot = billingType === 'flat'
    ? [['', 'Total', `${job.currency || 'USD'} ${Number(invoice.total_amount).toFixed(2)}`]]
    : [[
        '',
        '',
        `${invoice.total_hours?.toFixed(2)}`,
        'Total',
        `${job.currency || 'USD'} ${Number(invoice.total_amount).toFixed(2)}`
      ]]

  autoTable(doc, {
    startY: y,
    head: tableHead,
    body: tableBody,
    foot: tableFoot,
    headStyles: { fillColor: ink, textColor: 255, fontStyle: 'bold', fontSize: 8 },
    footStyles: { fillColor: [228, 232, 218], textColor: ink, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9, textColor: ink },
    alternateRowStyles: { fillColor: [247, 248, 244] },
    didParseCell: alignRight(billingType === 'flat' ? [2] : [2, 3, 4]),
    columnStyles: billingType === 'flat'
      ? {
          0: { cellWidth: 28 },
          2: { halign: 'right', cellWidth: 32 },
        }
      : {
          0: { cellWidth: 28 },
          2: { halign: 'right', cellWidth: 18 },
          3: { halign: 'right', cellWidth: 26 },
          4: { halign: 'right', cellWidth: 26 },
        },
    margin: { left: 14, right: 14 },
  })

  // ── Payments table ───────────────────────────────────────
  if (payments?.length > 0) {
    // lastAutoTable.finalY tells us where the previous table ended so sections
    // can stack without overlapping.
    const afterTable = makeRoom(doc, doc.lastAutoTable.finalY + 12, 25)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...muted)
    doc.text('Payments received', 14, afterTable)

    autoTable(doc, {
      startY: afterTable + 4,
      head: [['Date', 'Note', 'Amount']],
      body: payments.map(p => [
        p.date ? formatDate(p.date) : '',
        p.note || '',
        `${job.currency || 'USD'} ${Number(p.amount).toFixed(2)}`,
      ]),
      headStyles: { fillColor: [228, 232, 218], textColor: ink, fontStyle: 'bold', fontSize: 8 },
      bodyStyles: { fontSize: 9, textColor: ink },
      margin: { left: 14, right: 14 },
    })
  }

  // ── Balance due ──────────────────────────────────────────
  const { balance } = invoiceBalance(invoice, payments || [])

  // This summary box acts like the visual "callout" for the amount still owed.
  const finalY = makeRoom(doc, doc.lastAutoTable.finalY + 10, 20)
  doc.setFillColor(...accent)
  doc.roundedRect(pageW - 80, finalY, 66, 20, 3, 3, 'F')
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...ink)
  doc.text(isVoid ? 'VOID, NOTHING DUE' : 'BALANCE DUE', pageW - 47, finalY + 7, { align: 'center' })
  doc.setFontSize(13)
  doc.text(
    `${job.currency || 'USD'} ${balance.toFixed(2)}`,
    pageW - 47, finalY + 16, { align: 'center' }
  )

  if (invoice.notes) addText(doc, finalY + 30, 'Notes', invoice.notes, lineHeight)
  addFooter(doc, `${job.name}, invoice ${invoice.invoice_number}`)
  return doc
}

/** Takes the same shape as `api.estimates.get` returns. */
export function buildEstimatePDF({ estimate, job, business, contact_name }) {
  const amount = value => `${job.currency} ${Number(value).toFixed(2)}`
  const { doc, y, lineHeight } = startPage({
    title: 'Estimate',
    number: `#${estimate.estimate_number}`,
    dates: [
      estimate.sent_at && `Sent: ${formatDate(estimate.sent_at)}`,
      estimate.good_until && `Good until: ${formatDate(estimate.good_until)}`,
    ],
    from: { name: business.name, lines: [business.email, business.address] },
    to: { name: job.client_name, lines: [contact_name, job.client_email, job.client_address] },
  })
  autoTable(doc, {
    startY: y,
    head: [['Work', 'Amount']],
    body: estimate.items.map(item => [item.description, amount(item.amount)]),
    foot: [['Total', amount(estimate.total_amount)]],
    headStyles: { fillColor: ink, textColor: 255, fontStyle: 'bold', fontSize: 8 },
    footStyles: { fillColor: accent, textColor: ink, fontStyle: 'bold', fontSize: 11 },
    bodyStyles: { fontSize: 9, textColor: ink },
    didParseCell: alignRight([1]),
    columnStyles: { 1: { halign: 'right', cellWidth: 40 } },
    showFoot: 'lastPage',
    margin: { left: 14, right: 14 },
  })
  if (estimate.terms) addText(doc, doc.lastAutoTable.finalY + 12, 'Terms', estimate.terms, lineHeight)
  addFooter(doc, `${job.name}, estimate ${estimate.estimate_number}`)
  return doc
}
