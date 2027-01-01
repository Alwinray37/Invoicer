import { test, expect } from '@playwright/test'

// The finished site at its real address, /Invoicer/.

// The keys are made up, so there is no sign-in service to reach.
test.beforeEach(({ context }) => context.route('https://example.clerk.accounts.dev/**', route => route.abort()))

test('the manifest and its icons are right', async ({ page, request }) => {
  await page.goto('/Invoicer/privacy')
  const href = await page.locator('link[rel=manifest]').evaluate(el => el.href)
  const manifest = await (await request.get(href)).json()
  expect(manifest).toMatchObject({ display: 'standalone' })
  expect(new URL(manifest.start_url, href).pathname).toBe('/Invoicer/')
  expect(manifest.icons.length).toBeGreaterThan(1)
  const pictures = [...manifest.icons.map(icon => new URL(icon.src, href).href), await page.locator('link[rel=apple-touch-icon]').evaluate(el => el.href)]
  for (const url of pictures) expect((await request.get(url)).headers()['content-type'], url).toContain('image/')
})

test('opens without a connection', async ({ page, context }) => {
  await page.goto('/Invoicer/privacy')
  await page.evaluate(async () => {
    await navigator.serviceWorker.register('/Invoicer/sw.js')
    await navigator.serviceWorker.ready
  })
  await page.reload() // now through the service worker, which keeps the files
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.evaluate(() => document.fonts.ready.then(() => null))
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy policy' })).toBeVisible()
  await expect(page.getByText(/offline/i)).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText(/offline/i)).toHaveCount(0)
})
