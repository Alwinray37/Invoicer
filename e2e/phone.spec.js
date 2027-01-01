import { test, expect, settle, swipe } from './test.js'

const TABS = '[aria-label="Main"] a:visible'
const box = async locator => {
  const { x, y, width, height } = await locator.boundingBox()
  return { x, y, width, height, cx: x + width / 2, cy: y + height / 2 }
}

test('tabs and the + button reach everything', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator(TABS)).toHaveText(['Today', 'Jobs', 'Invoices', 'Clients'])
  for (const name of ['Jobs', 'Invoices', 'Clients']) {
    await page.getByRole('link', { name, exact: true }).filter({ visible: true }).click()
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  }
  await page.getByRole('navigation').getByRole('button', { name: 'Add' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'New client' }).click()
  await page.getByRole('dialog').getByLabel('Business or client name').fill('Corner Cafe')
  await page.getByRole('dialog').getByRole('button', { name: 'Add client' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Corner Cafe' })).toBeVisible()
})

test('everything to tap is big enough and above the tab bar', async ({ page, ids }) => {
  for (const screen of ['/', `/jobs/${ids.web}`, '/invoices', '/settings/look']) {
    await page.goto(screen)
    await page.getByRole('heading', { level: 1 }).waitFor()
    await settle(page)
    const small = await page.evaluate(() => [...document.querySelectorAll('button, select, a[class*="btn-"], nav a')]
      .filter(el => el.checkVisibility() && !el.classList.contains('link') && !el.closest('[inert]'))
      .filter(el => el.getBoundingClientRect().height < 43.5).map(el => el.textContent || el.ariaLabel))
    expect(small, screen).toEqual([])
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight))
    const clear = await page.evaluate(() => {
      const bar = [...document.querySelectorAll('nav')].find(el => getComputedStyle(el).position === 'fixed').getBoundingClientRect().top
      return bar - document.querySelector('main').firstElementChild.getBoundingClientRect().bottom
    })
    expect(clear, screen).toBeGreaterThanOrEqual(0)
  }
})

test('a sheet rises, can be swiped away, and lets a small pull spring back', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: 'Add' }).click()
  const sheet = page.locator('[data-sheet]')
  await expect(sheet).toBeVisible()
  await settle(page)
  const at = await box(sheet)
  expect(at.y + at.height).toBeCloseTo(page.viewportSize().height, 0)
  const handle = await box(page.locator('[data-handle]'))
  await swipe(page, { x: handle.cx, y: handle.cy }, { x: handle.cx, y: handle.cy + 40 }, 16)
  await expect.poll(async () => Math.round((await box(sheet)).y)).toBe(Math.round(at.y))
  await swipe(page, { x: handle.cx, y: handle.cy }, { x: handle.cx, y: handle.cy + 260 })
  await expect(sheet).toHaveCount(0)
  // The page behind works again.
  await page.getByRole('link', { name: 'Jobs', exact: true }).filter({ visible: true }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Jobs' })).toBeVisible()
})

test('swiping an invoice shows its shortcuts, without opening it', async ({ page }) => {
  await page.goto('/invoices')
  const row = page.locator('[data-swipe]').filter({ hasText: '1042' })
  await settle(page)
  await row.evaluate(el => el.scrollIntoView({ block: 'center' }))
  const at = await box(row)
  await swipe(page, { x: at.x + at.width - 40, y: at.cy }, { x: at.x + 60, y: at.cy })
  await settle(page)
  await expect(page).toHaveURL(/\/invoices$/)
  await row.getByRole('link', { name: 'Paid' }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Log payment' })).toBeVisible()
})

test('going back returns to the same place in the list', async ({ page }) => {
  await page.goto('/')
  const job = page.getByRole('link', { name: 'Website redesign', exact: true }).last()
  await settle(page)
  await job.evaluate(el => el.scrollIntoView({ block: 'center' }))
  await page.waitForTimeout(100)
  const y = await page.evaluate(() => scrollY)
  expect(y).toBeGreaterThan(100)
  await job.click()
  await expect(page.getByRole('heading', { level: 1, name: 'Website redesign' })).toBeVisible()
  expect(await page.evaluate(() => scrollY)).toBe(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(page.getByRole('heading', { level: 2, name: 'Ready to bill' })).toBeAttached()
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(y)
})

test('the title moves into the top bar when the page scrolls', async ({ page, ids }) => {
  await page.goto(`/jobs/${ids.web}`)
  const bar = page.locator('[data-topbar]')
  await expect(bar).not.toContainText('Website redesign')
  await page.evaluate(() => scrollTo(0, 400))
  await expect(bar).toContainText('Website redesign')
})

test('less motion for people who ask for it', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await page.getByRole('navigation').getByRole('button', { name: 'Add' }).click()
  await expect(page.getByRole('dialog').getByRole('heading', { name: 'Add' })).toBeVisible()
  const moving = await page.locator('[data-sheet]').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).m42)
  expect(moving).toBe(0)
})
