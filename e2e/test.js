import { test as base, expect } from '@playwright/test'

export { expect }

/** Every test gets its own account, and fails if the page reports an error. */
export const test = base.extend({
  account: [async ({ context, baseURL }, use, info) => {
    const name = `${info.title.startsWith('new account') ? 'empty' : 'full'}-${info.project.name}-${info.testId}-${info.retry}`
    await context.addCookies([{ name: 'account', value: name.replace(/[^\w-]/g, '-'), url: baseURL }])
    await use(name)
  }, { auto: true }],

  ids: async ({ context, account }, use) => {
    await use(await (await context.request.get('/__ids')).json())
  },

  problems: [async ({ page }, use) => {
    const problems = []
    page.on('pageerror', error => problems.push(error.message))
    page.on('console', message => message.type() === 'error' && problems.push(message.text()))
    await use(problems)
    expect(problems, 'errors in the browser console').toEqual([])
  }, { auto: true }],
})

/** Waits for slides, sheets and counting numbers to come to rest. */
export async function settle(page) {
  await page.waitForFunction(() => document.getAnimations().every(a => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity))
  await page.waitForTimeout(350)
}

/** A swipe with one finger. */
export async function swipe(page, from, to, steps = 8) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type, point) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] })
  await touch('touchStart', from)
  for (let i = 1; i <= steps; i++) {
    await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps })
    await page.waitForTimeout(16)
  }
  await touch('touchEnd')
}
