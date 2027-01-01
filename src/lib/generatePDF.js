import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { formatDate } from './dates'
import { invoiceBalance } from './totals'

export function buildInvoicePDF({ invoice, job, workItems, payments }) {
  // jsPDF works like a drawing canvas: text, shapes, and tables are placed
  // manually from top to bottom.
  const doc = new jsPDF()
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const isVoid = invoice.status === 'void'
  const accent = [200, 240, 74]   // #c8f04a
  const ink    = [14, 14, 14]
  const muted  = [138, 138, 122]
  const billingType = job?.billing_type === 'flat' ? 'flat' : 'hourly'

  // Returns where to draw a block of this height, on a new page if the current
  // one has no room left above the footer.
  function makeRoom(top, height) {
    if (top + height <= pageH - 15) return top
    doc.addPage()
    return 20
  }

  // ── Header bar ──────────────────────────────────────────
  doc.setFillColor(...accent)
  doc.rect(0, 0, pageW, 38, 'F')

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(22)
  doc.setTextColor(...ink)
  doc.text('INVOICE', 14, 22)
  if (isVoid) {
    doc.setTextColor(190, 30, 30)
    doc.text('VOID', pageW / 2, 22, { align: 'center' })
  }

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(...ink)
  doc.text(`#${invoice.invoice_number}`, 14, 31)

  // Issued / Due dates top-right
  doc.setFontSize(9)
  doc.text(`Issued: ${formatDate(invoice.issued_date)}`, pageW - 14, 18, { align: 'right' })
  if (invoice.due_date) {
    doc.text(`Due: ${formatDate(invoice.due_date)}`, pageW - 14, 26, { align: 'right' })
  }

  // ── From / To block ─────────────────────────────────────
  let y = 50

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(8)
  doc.setTextColor(...muted)
  doc.text('FROM', 14, y)
  doc.text('BILL TO', pageW / 2, y)

  y += 5
  doc.setTextColor(...ink)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(10)
  doc.text(invoice.payable_to || 'Your Name / Business', 14, y)
  doc.text(job.client_name || 'Client Name', pageW / 2, y)

  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  doc.setTextColor(...muted)
  const wrap = text => (text ? doc.splitTextToSize(text, 80) : [])
  const fromLines = wrap(invoice.payable_details)
  const clientLines = [...wrap(job.client_email), ...wrap(job.client_address)]
  if (fromLines.length) doc.text(fromLines, 14, y + 6)
  if (clientLines.length) doc.text(clientLines, pageW / 2, y + 6)
  const lineHeight = doc.getLineHeight() / doc.internal.scaleFactor
  const blockEnd = y + 6 + Math.max(fromLines.length, clientLines.length) * lineHeight

  // ── Work items table ─────────────────────────────────────
  y = Math.max(95, blockEnd + 6)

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
        Number(item.hours || 0) > 0 ? Number(item.hours).toFixed(2) : '—',
        Number(item.hours || 0) > 0 ? Number(item.rate ?? job.hourly_rate).toFixed(2) : '—',
        `${Number(item.amount ?? (Number(item.hours) * Number(job.hourly_rate))).toFixed(2)}`,
      ])

  const tableFoot = billingType === 'flat'
    ? [['', 'Total', `${job.currency || 'USD'} ${Number(invoice.total_amount).toFixed(2)}`]]
    : [[
        '',
        '',
        `${invoice.total_hours?.toFixed(2)} hrs`,
        'Total',
        `${job.currency || 'USD'} ${Number(invoice.total_amount).toFixed(2)}`
      ]]

  autoTable(doc, {
    startY: y,
    head: tableHead,
    body: tableBody,
    foot: tableFoot,
    headStyles: { fillColor: ink, textColor: 255, fontStyle: 'bold', fontSize: 8 },
    footStyles: { fillColor: [240, 237, 228], textColor: ink, fontStyle: 'bold' },
    bodyStyles: { fontSize: 9, textColor: ink },
    alternateRowStyles: { fillColor: [250, 248, 243] },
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
    const afterTable = makeRoom(doc.lastAutoTable.finalY + 12, 25)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(9)
    doc.setTextColor(...muted)
    doc.text('PAYMENTS RECEIVED', 14, afterTable)

    autoTable(doc, {
      startY: afterTable + 4,
      head: [['Date', 'Note', 'Amount']],
      body: payments.map(p => [
        formatDate(p.date),
        p.note || '—',
        `${job.currency || 'USD'} ${Number(p.amount).toFixed(2)}`,
      ]),
      headStyles: { fillColor: [220, 216, 200], textColor: ink, fontStyle: 'bold', fontSize: 8 },
      bodyStyles: { fontSize: 9, textColor: ink },
      margin: { left: 14, right: 14 },
    })
  }

  // ── Balance due ──────────────────────────────────────────
  const { balance } = invoiceBalance(invoice, payments || [])

  // This summary box acts like the visual "callout" for the amount still owed.
  const finalY = makeRoom(doc.lastAutoTable.finalY + 10, 20)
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

  // ── Notes ────────────────────────────────────────────────
  if (invoice.notes) {
    const notesY = makeRoom(finalY + 30, 12)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(8)
    doc.setTextColor(...muted)
    doc.text('NOTES', 14, notesY)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(9)
    doc.setTextColor(...ink)
    const noteLines = doc.splitTextToSize(invoice.notes, pageW - 28)
    let lineY = notesY + 5
    for (const line of noteLines) {
      lineY = makeRoom(lineY, lineHeight)
      doc.text(line, 14, lineY)
      lineY += lineHeight
    }
  }

  // ── Footer ───────────────────────────────────────────────
  doc.setFillColor(...ink)
  doc.rect(0, pageH - 10, pageW, 10, 'F')
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(7)
  doc.setTextColor(255, 255, 255)
  doc.text(`${job.name} · Invoice ${invoice.invoice_number}`, pageW / 2, pageH - 4, { align: 'center' })

  return doc
}

export function generateInvoicePDF(data) {
  buildInvoicePDF(data).save(`invoice-${data.invoice.invoice_number}.pdf`)
}
