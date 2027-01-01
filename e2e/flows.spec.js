import { test, expect, settle } from './test.js'

// What people come here to do, on a phone and on a computer.

test('new account: add a first client and job, then log work on it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New job' }).click()
  const form = page.getByRole('dialog')
  await form.getByLabel('Job name').fill('Kitchen shelves')
  await form.getByLabel('Client name').fill('Lee Park')
  await form.getByRole('button', { name: 'Create job' }).click()
  await expect(form).toBeHidden()
  await page.goto('/log')
  await page.getByLabel('What did you do?').fill('Measured the wall')
  await page.getByLabel('Or a set amount').fill('120')
  await page.getByRole('button', { name: /^Save/ }).click()
  await expect(page.getByText('Work saved')).toBeVisible()
  await page.goto('/')
  await expect(page.getByText('$120.00').first()).toBeVisible()
})

test('bill work, then open the invoice', async ({ page, ids }) => {
  await page.goto(`/invoices/new?job=${ids.web}`)
  await expect(page.getByText('$1,377.50').first()).toBeVisible()
  await page.getByRole('checkbox', { name: /Photo gallery/ }).uncheck()
  await expect(page.getByText('$997.50').first()).toBeVisible()
  await page.getByRole('button', { name: /^Save/ }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Invoice 1045' })).toBeVisible()
  await expect(page.getByRole('article').getByText('$997.50').first()).toBeVisible()
})

test('log a payment until the invoice is paid', async ({ page, ids }) => {
  await page.goto(`/invoices/${ids.overdue}`)
  await page.getByRole('button', { name: /payment/i }).filter({ visible: true }).first().click()
  const form = page.getByRole('dialog')
  await expect(form.getByLabel('Amount')).toHaveValue('1900')
  await form.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText('Payment saved')).toBeVisible()
  await expect(form).toBeHidden()
  await expect(page.getByText('Overdue', { exact: true })).toHaveCount(0)
})

test('download an invoice as a PDF', async ({ page, ids }) => {
  await page.goto(`/invoices/${ids.overdue}`)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: /PDF/ }).filter({ visible: true }).click()
  expect((await download).suggestedFilename()).toMatch(/1042.*\.pdf$/)
})

test('a client opens the private link', async ({ page, ids }) => {
  await page.goto(`/view/${ids.token}`)
  await expect(page.getByRole('article').getByText('Harbor Dental')).toBeVisible()
  await expect(page.getByRole('navigation', { name: 'Main' })).toHaveCount(0)
  await page.goto(`/invoices/${ids.overdue}`)
  await expect(page.getByText('Invoice 1042 opened')).toBeVisible()
})

test('no screen is wider than the window', async ({ page, ids }) => {
  const screens = ['/', '/jobs', `/jobs/${ids.web}`, '/clients', `/clients/${ids.harbor}`, '/invoices', `/invoices/${ids.overdue}`, `/invoices/new?job=${ids.web}`, `/estimates/${ids.estimate}`, '/settings', '/settings/look', '/settings/app', '/log', `/view/${ids.token}`]
  for (const screen of screens) {
    await page.goto(screen)
    await page.getByRole('heading', { level: 1 }).waitFor()
    await settle(page)
    expect(await page.evaluate(() => {
      // overflow-x: clip hides what sticks out, so ask the cards themselves.
      const wide = [...document.querySelectorAll('main section, main form, main article')].filter(el => !el.closest('[inert]') && el.getBoundingClientRect().right > innerWidth + 1)
      return [document.documentElement.scrollWidth - innerWidth, ...wide.map(el => el.textContent.slice(0, 40))]
    }), screen).toEqual([0])
  }
})
