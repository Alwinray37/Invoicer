import { readFile } from 'node:fs/promises'
import { test, expect, settle } from './test.js'

const color = (page, name) => page.evaluate(variable => getComputedStyle(document.documentElement).getPropertyValue(variable).trim(), name)
const save = page => page.getByRole('button', { name: /^Save/ }).filter({ visible: true }).click()
const invoice = (page, ids) => page.goto(`/view/${ids.token}`)

test('colors, font, corners and template reach the app and the client', async ({ page, ids }) => {
  await page.goto('/settings/look')
  const before = await color(page, '--accent')
  await page.getByRole('button', { name: 'Harbor', exact: true }).click()
  await page.getByRole('group', { name: 'Headings' }).getByRole('button', { name: 'Poppins' }).click()
  await page.getByRole('group', { name: 'Corners' }).getByRole('button', { name: 'Square' }).click()
  await page.getByRole('button', { name: 'Sidebar' }).click()
  await page.getByLabel('Title').fill('Tax invoice')
  // Trying things out changes nothing until it is saved.
  expect(await color(page, '--accent')).toBe(before)
  await save(page)
  await expect(page.getByText('Look saved')).toBeVisible()
  await expect.poll(() => color(page, '--accent')).not.toBe(before)
  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Poppins/)

  await invoice(page, ids)
  const paper = page.getByRole('article')
  await expect(paper).toHaveAttribute('data-template', 'sidebar')
  await expect(paper.getByText('Tax invoice')).toBeVisible()
  await expect(paper.getByText('$1,900.00').first()).toBeVisible()
})

test('every template shows the same invoice', async ({ page, ids }) => {
  for (const name of ['Classic', 'Minimal', 'Bold', 'Sidebar', 'Banner']) {
    await page.goto('/settings/look')
    await page.getByRole('group', { name: 'Invoice template' }).getByRole('button', { name }).click()
    await save(page)
    await expect(page.getByText('Look saved')).toBeVisible()
    await invoice(page, ids)
    const paper = page.getByRole('article')
    await expect(paper).toHaveAttribute('data-template', name.toLowerCase())
    for (const text of ['1042', 'Sample Studio', 'Harbor Dental', 'Home page build', '$1,900.00', 'Sample Bank']) {
      await expect(paper.getByText(text).first(), `${name}: ${text}`).toBeVisible()
    }
    expect(await paper.evaluate(el => el.scrollWidth - el.clientWidth), name).toBeLessThanOrEqual(0)
  }
})

test('a logo brings its own colors', async ({ page }) => {
  await page.goto('/settings/look')
  const logo = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect width="200" height="100" fill="#1b66c9"/><rect x="200" width="100" height="100" fill="#e2452f"/></svg>')
  // Saved files have a real address only on Convex.
  await page.route('**/api/storage/**', route => route.fulfill({ contentType: 'image/svg+xml', body: logo, headers: { 'access-control-allow-origin': '*' } }))
  await page.getByLabel('Logo file').setInputFiles({ name: 'logo.svg', mimeType: 'image/svg+xml', buffer: logo })
  await expect(page.getByText('Logo saved')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Change logo' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Use #/ })).toHaveCount(2)
  await page.getByRole('button', { name: 'Use #1b66c9' }).click()
  await expect(page.getByLabel('Brand color', { exact: true })).toHaveValue('#1b66c9')
})

test('a file that is not a picture is explained', async ({ page }) => {
  await page.goto('/settings/look')
  await page.getByLabel('Logo file').setInputFiles({ name: 'notes.png', mimeType: 'image/png', buffer: await readFile('package.json') })
  await expect(page.getByText("That file isn't a picture")).toBeVisible()
})

test('a pale brand color still leaves readable buttons', async ({ page }) => {
  await page.goto('/settings/look')
  for (const name of ['Brand color', 'Buttons']) await page.getByLabel(name, { exact: true }).fill('#fff6b0')
  await save(page)
  await expect(page.getByText('Look saved')).toBeVisible()
  await settle(page)
  await page.goto('/')
  const ratio = await page.getByRole('button', { name: 'Add', exact: true }).first().evaluate(el => {
    const numbers = text => text.match(/[\d.]+/g).slice(0, 3).map(Number)
    const light = text => numbers(text).map(n => n / 255).map(n => (n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4)).reduce((sum, n, i) => sum + n * [0.2126, 0.7152, 0.0722][i], 0)
    const box = el.querySelector('span') ?? el
    const { color, backgroundColor } = getComputedStyle(box)
    const [a, b] = [light(color), light(backgroundColor)].sort((x, y) => y - x)
    return (a + 0.05) / (b + 0.05)
  })
  expect(ratio).toBeGreaterThan(4.5)
})
