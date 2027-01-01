import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { DEFAULT_LOOK, palette, rgb } from '../../convex/lib/look'
import { formatDate } from './dates'
import { invoiceBalance } from './totals'

// Each template here has a twin in components/Paper.jsx. jsPDF works like a
// drawing canvas, so everything is placed by hand from top to bottom, in mm.

const BOTTOM = 15 // room kept free above the footer
const SIDEBAR = 58 // width of the colored column

/** One page set-up: the document, and the pieces every template draws with. */
function start({ look: saved, assets = {}, stamp, title, number, dates, from, to, sumLabel, sum, footer }) {
  const look = { ...DEFAULT_LOOK, ...saved }
  const color = Object.fromEntries(Object.entries(palette(look)).map(([name, hex]) => [name, rgb(hex)]))
  const doc = new jsPDF()
  const { fonts, logo } = assets ?? {}
  if (fonts) {
    for (const [name, style, data] of [['heading', 'bold', fonts.heading], ['text', 'normal', fonts.text], ['text', 'bold', fonts.bold]]) {
      doc.addFileToVFS(`${name}-${style}.ttf`, data)
      doc.addFont(`${name}-${style}.ttf`, name, style)
    }
  }
  const font = fonts ? { heading: 'heading', text: 'text' } : { heading: 'helvetica', text: 'helvetica' }
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const side = look.template === 'sidebar'
  const p = {
    doc, look, color, font, logo, pageW, pageH, stamp, title, number, footer, from, to, sumLabel, sum,
    dates: dates.filter(Boolean),
    left: side ? SIDEBAR + 8 : 14,
    right: pageW - 14,
  }
  p.write = (text, x, y, { size = 9, bold, heading, ink = color.ink, align } = {}) => {
    doc.setFont(heading ? font.heading : font.text, heading || bold ? 'bold' : 'normal')
    doc.setFontSize(size)
    doc.setTextColor(...ink)
    doc.text(text, x, y, align && { align })
  }
  p.box = (ink, x, y, w, h) => {
    doc.setFillColor(...ink)
    doc.rect(x, y, w, h, 'F')
  }
  p.line = (ink, y, width = 0.2, x1 = p.left, x2 = p.right) => {
    doc.setDrawColor(...ink)
    doc.setLineWidth(width)
    doc.line(x1, y, x2, y)
  }
  /** Returns the width used. */
  p.picture = (x, y, height, maxWidth = 70) => {
    const scale = Math.min(height / logo.height, maxWidth / logo.width)
    const [w, h] = [logo.width * scale, logo.height * scale]
    doc.addImage(logo.data, 'PNG', x, y + (height - h) / 2, w, h)
    return w
  }
  p.lineHeight = size => {
    doc.setFontSize(size)
    return doc.getLineHeight() / doc.internal.scaleFactor
  }
  /** A name with lines under it. Returns where it ends. */
  p.party = (label, { name, lines }, x, y, width, ink = color.ink, soft = color.muted) => {
    p.write(label, x, y, { size: 8.5, ink: soft })
    doc.setFont(font.text, 'bold')
    doc.setFontSize(10)
    const names = doc.splitTextToSize(name || '', width)
    p.write(names, x, y + 5, { size: 10, bold: true, ink })
    let end = y + 5 + (names.length - 1) * p.lineHeight(10)
    doc.setFont(font.text, 'normal')
    doc.setFontSize(9)
    const rest = lines.filter(Boolean).flatMap(text => doc.splitTextToSize(text, width))
    if (rest.length) {
      p.write(rest, x, end + 5, { ink: soft })
      end += 5 + (rest.length - 1) * p.lineHeight(9)
    }
    return end
  }
  p.parties = y => {
    const half = (p.right - p.left) / 2
    return Math.max(p.party('From', from, p.left, y, half - 8), p.party('To', to, p.left + half, y, half)) + 9
  }
  p.stamped = (x, y, align) => stamp && p.write(stamp, x, y, { size: 16, bold: true, ink: [190, 30, 30], align })
  return p
}

const HEADS = {
  banner(p) {
    const { doc, color, pageW } = p
    const top = p.logo ? 26 : 0
    if (p.logo) p.picture(14, 6, 14)
    p.box(color.accent, 0, top, pageW, 38)
    p.write(p.title, 14, top + 22, { size: 22, heading: true, ink: color.onAccent })
    p.write(p.number, 14, top + 31, { size: 10, ink: color.onAccent })
    if (p.stamp) {
      p.box([255, 255, 255], pageW / 2 - 14, top + 13, 28, 11)
      p.stamped(pageW / 2, top + 21, 'center')
    }
    p.dates.forEach((line, i) => p.write(line, pageW - 14, top + 18 + i * 8, { ink: color.onAccent, align: 'right' }))
    return p.parties(top + 50)
  },

  classic(p) {
    if (p.logo) p.picture(p.left, 14, 18)
    else p.write(p.doc.splitTextToSize(p.from.name || '', 85), p.left, 22, { size: 14, heading: true })
    p.write(p.title, p.right, 23, { size: 24, heading: true, ink: p.color.accentInk, align: 'right' })
    p.write(p.number, p.right, 30, { size: 10, bold: true, align: 'right' })
    p.dates.forEach((line, i) => p.write(line, p.right, 36 + i * 5, { align: 'right' }))
    p.stamped(p.pageW / 2, 23, 'center')
    p.line(p.color.accentInk, 50, 0.3)
    p.line(p.color.accentInk, 51, 0.3)
    return p.parties(60)
  },

  minimal(p) {
    let y = 20
    if (p.logo) {
      p.picture(p.left, 14, 12)
      y = 38
    }
    p.write(`${p.title} ${p.number}`, p.left, y, { size: 11, bold: true })
    p.stamped(p.right, y, 'right')
    p.write(p.sum, p.left, y + 15, { size: 32, bold: true })
    p.write([p.sumLabel, ...p.dates].join(', '), p.left, y + 23, { ink: p.color.muted })
    return p.parties(y + 38)
  },

  bold(p) {
    const { color, pageW } = p
    p.box(color.ink, 0, 0, pageW, 54)
    if (p.logo) {
      const w = Math.min((12 * p.logo.width) / p.logo.height, 60)
      p.box([255, 255, 255], 14, 9, w + 4, 16)
      p.picture(16, 11, 12, 60)
    } else p.write(p.from.name || '', 14, 19, { size: 12, bold: true, ink: [255, 255, 255] })
    p.write(p.number, p.right, 19, { size: 12, ink: [255, 255, 255], align: 'right' })
    p.write(p.title, 14, 46, { size: p.title.length > 14 ? 28 : 44, heading: true, ink: [255, 255, 255] })
    p.box(color.accent, 0, 54, pageW, 20)
    p.dates.forEach((line, i) => p.write(line, 14, 62 + i * 6, { ink: color.onAccent }))
    p.write(p.sumLabel, p.right, 60.5, { size: 8.5, ink: color.onAccent, align: 'right' })
    p.write(p.sum, p.right, 69.5, { size: 18, bold: true, ink: color.onAccent, align: 'right' })
    return p.parties(86)
  },

  sidebar(p) {
    const { color } = p
    const width = SIDEBAR - 20
    p.box(color.accent, 0, 0, SIDEBAR, p.pageH)
    let y = 24
    if (p.logo) {
      const w = Math.min((12 * p.logo.width) / p.logo.height, 42)
      p.box([255, 255, 255], 10, 12, w + 5, 17)
      p.picture(12.5, 14.5, 12, 42)
      y = 42
    }
    p.doc.setFont(p.font.heading, 'bold')
    p.doc.setFontSize(20)
    for (const line of p.doc.splitTextToSize(p.title, width)) {
      p.write(line, 10, y, { size: 20, heading: true, ink: color.onAccent })
      y += 8
    }
    p.write(p.number, 10, y, { size: 10, ink: color.onAccent })
    p.dates.forEach((line, i) => p.write(line, 10, y + 8 + i * 5, { ink: color.onAccent }))
    y += 8 + p.dates.length * 5 + 8
    y = p.party('From', p.from, 10, y, width, color.onAccent, color.onAccent)
    p.party('To', p.to, 10, y + 11, width, color.onAccent, color.onAccent)
    p.stamped(p.right, 20, 'right')
    return p.stamp ? 28 : 18
  },
}

/** Fills and rules of the items table. */
function tableStyle(p) {
  const { color } = p
  const plain = { fillColor: false, textColor: color.ink, fontStyle: 'bold' }
  const rule = (lineColor, width) => ({ lineColor, lineWidth: width })
  return {
    banner: {
      headStyles: { fillColor: color.ink, textColor: 255 },
      footStyles: { fillColor: color.soft },
      alternateRowStyles: { fillColor: color.soft.map(n => Math.round((n + 255 * 2) / 3)) },
    },
    classic: {
      headStyles: { ...plain, ...rule(color.ink, { top: 0.3, bottom: 0.3 }) },
      bodyStyles: rule(color.border, { bottom: 0.2 }),
      footStyles: { ...plain, ...rule(color.ink, { top: 0.5 }) },
    },
    minimal: {
      headStyles: { ...plain, textColor: color.muted, fontStyle: 'normal' },
      bodyStyles: rule(color.border, { top: 0.2 }),
      footStyles: { ...plain, ...rule(color.ink, { top: 0.3 }) },
    },
    bold: {
      headStyles: { fillColor: color.ink, textColor: 255 },
      bodyStyles: rule(color.border, { bottom: 0.2 }),
      footStyles: { ...plain, ...rule(color.ink, { top: 0.6 }) },
    },
    sidebar: {
      headStyles: { ...plain, ...rule(color.accent, { bottom: 0.6 }) },
      bodyStyles: rule(color.border, { bottom: 0.2 }),
      footStyles: plain,
    },
  }[p.look.template]
}

/** `right` lists the columns with numbers. Column styles alone only reach the body. */
function table(p, y, { head, body, foot, right, widths = {}, plain }) {
  const style = plain
    ? { headStyles: { fillColor: p.color.soft, textColor: p.color.ink } }
    : tableStyle(p)
  let first = true
  autoTable(p.doc, {
    startY: y,
    head,
    body,
    foot,
    showFoot: 'lastPage',
    theme: 'plain',
    styles: { font: p.font.text, textColor: p.color.ink, fontSize: 9, overflow: 'linebreak' },
    ...style,
    headStyles: { fontSize: 8, fontStyle: 'bold', ...style.headStyles },
    footStyles: { textColor: p.color.ink, fontStyle: 'bold', ...style.footStyles },
    columnStyles: Object.fromEntries(Object.entries(widths).map(([i, cellWidth]) => [i, { cellWidth }])),
    didParseCell: ({ column, cell }) => {
      if (right.includes(column.index)) cell.styles.halign = 'right'
    },
    margin: { left: p.left, right: p.pageW - p.right, bottom: BOTTOM + 3, top: 18 },
    // The colored column runs down every page.
    willDrawPage: () => {
      if (!first) newPage(p)
      first = false
    },
  })
  return p.doc.lastAutoTable.finalY
}

function newPage(p) {
  if (p.look.template === 'sidebar') p.box(p.color.accent, 0, 0, SIDEBAR, p.pageH)
}

/** Where to draw a block of this height: on a new page if there's no room above the footer. */
function makeRoom(p, top, height) {
  if (top + height <= p.pageH - BOTTOM) return top
  p.doc.addPage()
  newPage(p)
  return 20
}

/** A heading with text under it that can run over several pages. Returns where it ends. */
function addText(p, top, title, text, soft) {
  let y = makeRoom(p, top, 12)
  if (title) {
    p.write(title, p.left, y, { bold: true, ink: p.color.muted })
    y += 5
  }
  const step = p.lineHeight(9)
  p.doc.setFont(p.font.text, 'normal')
  for (const line of p.doc.splitTextToSize(text, p.right - p.left)) {
    y = makeRoom(p, y, step)
    p.write(line, p.left, y, soft && { ink: p.color.muted })
    y += step
  }
  return y
}

/** What is left to pay. Returns where the next part can start. */
function addSum(p, top) {
  const { doc, color, right } = p
  const y = makeRoom(p, top + 10, 20)
  const label = p.stamp ? 'VOID, NOTHING DUE' : 'BALANCE DUE'
  if (p.look.template === 'banner' || p.look.template === 'bold') {
    const round = { square: 0, soft: 3, round: 6 }[p.look.corners]
    doc.setFillColor(...color.accent)
    doc.roundedRect(right - 66, y, 66, 20, round, round, 'F')
    p.write(label, right - 33, y + 7, { size: 8, bold: true, ink: color.onAccent, align: 'center' })
    p.write(p.sum, right - 33, y + 16, { size: 13, bold: true, ink: color.onAccent, align: 'center' })
  } else {
    p.write(label, right - 2, y + 4, { size: 8, ink: color.muted, align: 'right' })
    p.write(p.sum, right - 2, y + 13, { size: 18, bold: true, align: 'right' })
    if (p.look.template === 'classic') {
      p.line(color.ink, y + 17, 0.3, right - 60)
      p.line(color.ink, y + 18, 0.3, right - 60)
    }
  }
  return y + 30
}

function finish(p, y) {
  if (p.look.invoice_footer) addText(p, y, '', p.look.invoice_footer, true)
  const pages = p.doc.getNumberOfPages()
  const filled = p.look.template === 'banner' || p.look.template === 'bold'
  for (let page = 1; page <= pages; page++) {
    p.doc.setPage(page)
    if (filled) p.box(p.color.ink, 0, p.pageH - 10, p.pageW, 10)
    p.write(
      pages > 1 ? `${p.footer}, page ${page} of ${pages}` : p.footer, (filled ? p.pageW : p.left + p.right) / 2, p.pageH - 4,
      { size: 7, ink: filled ? [255, 255, 255] : p.color.muted, align: 'center' },
    )
  }
  return p.doc
}

const amount = (value, currency) => `${currency || 'USD'} ${Number(value).toFixed(2)}`

/** `business`, `contact_name`, `look` and `assets` are optional. */
export function buildInvoicePDF({ invoice, job, workItems, payments, business, contact_name, look, assets }) {
  const isVoid = invoice.status === 'void'
  const cash = value => amount(value, job.currency)
  const { balance } = invoiceBalance(invoice, payments || [])
  const p = start({
    look, assets,
    title: look?.invoice_title || 'Invoice',
    number: `#${invoice.invoice_number}`,
    stamp: isVoid && 'VOID',
    dates: [`Issued: ${formatDate(invoice.issued_date)}`, invoice.due_date && `Due: ${formatDate(invoice.due_date)}`],
    from: { name: invoice.payable_to, lines: [business?.email, business?.address] },
    to: { name: job.client_name, lines: [contact_name, job.client_email, job.client_address] },
    sumLabel: isVoid ? 'Void, nothing due' : 'Balance due',
    sum: cash(balance),
    footer: `${job.name}, invoice ${invoice.invoice_number}`,
  })

  const hourly = job.billing_type !== 'flat' && p.look.show_hours
  // Left to right. Each column: heading, text for an item, text for the total, width.
  const columns = [
    p.look.show_dates && ['Date', item => formatDate(item.date), '', 23],
    ['Description', item => item.description, 'Total'],
    hourly && ['Hours', item => (Number(item.hours) > 0 ? Number(item.hours).toFixed(2) : ''), Number(invoice.total_hours ?? 0).toFixed(2), 17],
    hourly && [`Rate (${job.currency || 'USD'})`, item => (Number(item.hours) > 0 ? Number(item.rate ?? job.hourly_rate).toFixed(2) : ''), '', 22],
    ['Amount', item => cash(item.amount), cash(invoice.total_amount), 30],
  ].filter(Boolean)
  let y = table(p, HEADS[p.look.template](p), {
    head: [columns.map(c => c[0])],
    body: workItems.map(item => columns.map(c => c[1](item))),
    foot: [columns.map(c => c[2])],
    right: columns.flatMap(([heading], i) => (heading === 'Date' || heading === 'Description' ? [] : [i])),
    widths: Object.fromEntries(columns.flatMap((c, i) => (c[3] ? [[i, c[3]]] : []))),
  })

  if (payments?.length > 0) {
    const top = makeRoom(p, y + 12, 25)
    p.write('Payments received', p.left, top, { bold: true, ink: p.color.muted })
    y = table(p, top + 4, {
      head: [['Date', 'Note', 'Amount']],
      body: payments.map(pay => [pay.date ? formatDate(pay.date) : '', pay.note || '', cash(pay.amount)]),
      right: [2], widths: { 0: 28, 2: 36 }, plain: true,
    })
  }

  y = addSum(p, y)
  // Once it's paid or void, nobody should pay it again.
  if (invoice.payable_details && balance > 0) y = addText(p, y, 'How to pay', invoice.payable_details) + 5
  if (invoice.notes) y = addText(p, y, 'Notes', invoice.notes) + 5
  return finish(p, y)
}

/** Takes the same shape as `api.estimates.get` returns. */
export function buildEstimatePDF({ estimate, job, business, contact_name, look, assets }) {
  const cash = value => amount(value, job.currency)
  const p = start({
    look, assets,
    title: 'Estimate',
    number: `#${estimate.estimate_number}`,
    dates: [
      estimate.sent_at && `Sent: ${formatDate(estimate.sent_at)}`,
      estimate.good_until && `Good until: ${formatDate(estimate.good_until)}`,
    ],
    from: { name: business.name, lines: [business.email, business.address] },
    to: { name: job.client_name, lines: [contact_name, job.client_email, job.client_address] },
    sumLabel: 'Total',
    sum: cash(estimate.total_amount),
    footer: `${job.name}, estimate ${estimate.estimate_number}`,
  })
  let y = table(p, HEADS[p.look.template](p), {
    head: [['Work', 'Amount']],
    body: estimate.items.map(item => [item.description, cash(item.amount)]),
    foot: [['Total', cash(estimate.total_amount)]],
    right: [1], widths: { 1: 40 },
  }) + 12
  if (estimate.terms) y = addText(p, y, 'Terms', estimate.terms) + 5
  return finish(p, y)
}
