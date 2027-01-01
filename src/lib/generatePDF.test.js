// @vitest-environment node
import { expect, test } from 'vitest'
import { buildEstimatePDF, buildInvoicePDF } from './generatePDF'

const job = {
  name: 'Website', client_name: 'Acme', client_email: '', client_address: '',
  billing_type: 'hourly', hourly_rate: 50, currency: 'USD',
}
const invoice = {
  invoice_number: 'INV-1', issued_date: '2026-12-30', due_date: '', total_hours: 1,
  total_amount: 33.33, status: 'unpaid', notes: '', payable_to: 'Ray', payable_details: '',
}
const item = { description: 'Build', date: '2026-12-01', hours: 1, amount: 33.33, rate: 33.33 }
const items = (count) => Array.from({ length: count }, () => item)

/** Every piece of text in the PDF, with its page and its distance from the page top in mm. */
function textIn(data) {
  const doc = buildInvoicePDF({ invoice, job, workItems: [item], payments: [], ...data })
  const height = doc.internal.pageSize.getHeight()
  return doc.internal.pages.slice(1).flatMap((page, index) => {
    const found = []
    let y = 0
    let leading = 0
    for (const line of page.join('\n').split('\n')) {
      const move = line.match(/^([\d.-]+) ([\d.-]+) Td$/)
      if (move) y = height - Number(move[2]) / doc.internal.scaleFactor
      const spacing = line.match(/^([\d.-]+) TL$/)
      if (spacing) leading = Number(spacing[1]) / doc.internal.scaleFactor
      if (line.startsWith('T* ')) y += leading // next line of the same block
      const text = line.match(/^(?:T\* )?\((.*)\) Tj$/)
      if (text) found.push({ text: text[1], page: index + 1, y })
    }
    return found
  })
}
const words = (data) => textIn(data).map((t) => t.text)

test('the PDF shows the items, total and balance due', () => {
  const text = words({ payments: [{ date: '2026-12-31', note: 'Bank', amount: 10 }] })
  expect(text).toEqual(expect.arrayContaining(['Build', 'USD 33.33', 'BALANCE DUE', 'USD 23.33']))
})

test('the rate column shows the rate the work was billed at', () => {
  const text = words({})
  expect(text).toContain('33.33')
  expect(text).not.toContain('50.00')
})

test('a void invoice says so and never asks for money', () => {
  const text = words({ invoice: { ...invoice, status: 'void' } })
  expect(text).toContain('VOID')
  expect(text).not.toContain('BALANCE DUE')
})

test('the balance is never pushed off the page, however many items there are', () => {
  for (let count = 1; count <= 60; count++) {
    const balance = textIn({ workItems: items(count) }).find((t) => t.text === 'BALANCE DUE')
    expect(balance.y, `${count} items`).toBeLessThan(270)
  }
})

test('long notes continue on a new page', () => {
  const notes = Array.from({ length: 80 }, (_, i) => `Note line ${i + 1}`).join('\n')
  const lines = textIn({ invoice: { ...invoice, notes } }).filter((t) => t.text.startsWith('Note line'))
  expect(lines).toHaveLength(80)
  for (const line of lines) expect(line.y, line.text).toBeLessThan(287)
})

test('long payment details and addresses do not run into the table', () => {
  const details = Array.from({ length: 14 }, (_, i) => `Detail ${i + 1}`).join('\n')
  const address = 'A very long street address that keeps going '.repeat(8)
  const text = textIn({
    business: { email: '', address: details },
    job: { ...job, client_address: address },
  })
  const table = text.find((t) => t.text === 'Description').y
  expect(text.find((t) => t.text === 'Detail 14').y).toBeLessThan(table)
  const addressLines = text.filter((t) => /street|address|going/.test(t.text))
  expect(addressLines.length).toBeGreaterThan(1)
  for (const line of addressLines) expect(line.y).toBeLessThan(table)
})

test('an estimate PDF shows its lines, total and terms', () => {
  const estimate = {
    estimate_number: '207', good_until: '2027-01-30', sent_at: null, total_amount: 1850,
    items: [{ description: 'Design', amount: 600 }, { description: 'Page', amount: 1250 }], terms: 'Half now.',
  }
  const doc = buildEstimatePDF({ estimate, job, contact_name: '', business: { name: 'Ray', email: '', address: '' } })
  const page = doc.internal.pages[1].join('\n')
  for (const text of ['#207', 'Good until: Jan 30, 2027', 'Design', 'USD 600.00', 'USD 1850.00', 'Half now.']) {
    expect(page).toContain(`(${text})`)
  }
})

const TEMPLATES = ['banner', 'classic', 'minimal', 'bold', 'sidebar']
test.each(TEMPLATES)('the %s template keeps everything on the page', template => {
  const notes = Array.from({ length: 70 }, (_, i) => `Note line ${i + 1}`).join('\n')
  for (const count of [1, 12, 22, 60]) {
    const text = textIn({
      look: { template }, workItems: items(count), payments: [{ date: '2026-12-31', note: 'Bank', amount: 10 }],
      invoice: { ...invoice, notes, payable_details: 'Account 123' },
    })
    const all = text.map(t => t.text)
    expect(all.filter(t => t === 'Build')).toHaveLength(count)
    expect(all).toEqual(expect.arrayContaining(['BALANCE DUE', 'USD 23.33', 'Account 123', 'Note line 70']))
    for (const t of text) expect(t.y, `${t.text}, ${count} items`).toBeLessThan(294)
  }
})

test('the title, footer and columns follow the settings', () => {
  const text = words({ look: { template: 'classic', invoice_title: 'Tax invoice', invoice_footer: 'Thank you', show_hours: false, show_dates: false } })
  expect(text).toEqual(expect.arrayContaining(['Tax invoice', 'Thank you']))
  for (const gone of ['Hours', 'Date', 'Invoice']) expect(text).not.toContain(gone)
})

test('a paid invoice no longer says how to pay', () => {
  const paid = { invoice: { ...invoice, payable_details: 'Account 123' }, payments: [{ date: '2026-12-31', note: '', amount: 33.33 }] }
  expect(words(paid)).not.toContain('Account 123')
})
