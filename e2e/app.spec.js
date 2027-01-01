import { test, expect } from './test.js'

// Installing and notifications. The browser makers' push services can't be used
// in a test, so signing up is replaced. What arrives afterwards is real: Chromium
// hands the message to the service worker just as it would on a phone.

// The smaller browser Playwright uses by default can't show notifications.
test.use({ channel: 'chromium', permissions: ['notifications'], userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile Safari/537.36' })

test.beforeEach(({ page }) => page.addInitScript(() => {
  let subscription = null
  PushManager.prototype.getSubscription = async () => subscription
  PushManager.prototype.subscribe = async options => {
    subscription = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/example', options, unsubscribe: async () => { subscription = null },
      toJSON: () => ({ endpoint: subscription.endpoint, keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) } }),
    }
    return subscription
  }
  Notification.requestPermission = async () => 'granted'
}))

test('turn notifications on, choose what for, and off again', async ({ page }) => {
  await page.goto('/settings/app')
  await page.getByRole('button', { name: 'Turn on notifications' }).click()
  await expect(page.getByText('Notifications are on for this device')).toBeVisible()
  const morning = page.getByRole('checkbox', { name: /What needs doing today/ })
  const was = await morning.isChecked()
  await morning.click()
  await expect(morning).toBeChecked({ checked: !was })
  await page.getByRole('button', { name: 'Turn off' }).click()
  await expect(page.getByRole('button', { name: 'Turn on notifications' })).toBeVisible()
})

test('signing out quiets this device even when the server does not answer', async ({ page }) => {
  await page.goto('/settings/app')
  await page.getByRole('button', { name: 'Turn on notifications' }).click()
  await expect(page.getByText('Notifications are on for this device')).toBeVisible()
  await page.evaluate(() => {
    return PushManager.prototype.getSubscription().then(found => {
      const stop = found.unsubscribe
      found.unsubscribe = () => { sessionStorage.setItem('quiet', '1'); return stop() }
    })
  })
  await page.route('**/__call', route => (route.request().postDataJSON().name === 'push:removeDevice' ? undefined : route.continue()))
  await page.getByRole('button', { name: 'Business' }).click()
  await page.getByRole('button', { name: 'Sign out' }).filter({ visible: true }).first().click()
  await page.waitForURL('**/auth')
  expect(await page.evaluate(() => sessionStorage.getItem('quiet'))).toBe('1')
})

test('a notification arrives and opens the right screen', async ({ page, context, ids }) => {
  await page.goto('/settings/app')
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))
  const cdp = await context.newCDPSession(page)
  const registered = new Promise(resolve => cdp.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => registrations[0] && resolve(registrations[0])))
  await cdp.send('ServiceWorker.enable')
  const { registrationId } = await registered
  const message = { title: 'Harbor Dental opened invoice 1042', body: '$1,900.00, 2 days overdue', path: `/invoices/${ids.overdue}`, tag: 'opened' }
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: new URL(page.url()).origin, registrationId, data: JSON.stringify(message) })
  const shown = () => worker.evaluate(async () => (await self.registration.getNotifications()).map(n => ({ title: n.title, body: n.body, path: n.data.path })))
  await expect.poll(shown).toEqual([{ title: message.title, body: message.body, path: message.path }])

  await worker.evaluate(async () => {
    const [notification] = await self.registration.getNotifications()
    self.dispatchEvent(new NotificationEvent('notificationclick', { notification }))
  })
  await expect(page.getByRole('heading', { level: 1, name: 'Invoice 1042' })).toBeVisible()
  await expect.poll(shown).toEqual([])
})

test('the browser offers to install it, once', async ({ page }, info) => {
  await page.goto('/')
  await page.getByRole('heading', { level: 1 }).waitFor()
  await page.evaluate(() => {
    const event = new Event('beforeinstallprompt', { cancelable: true })
    Object.assign(event, { prompt: () => { window.asked = true }, userChoice: Promise.resolve({ outcome: 'accepted' }) })
    window.dispatchEvent(event)
  })
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Add it' }).click()
  } else {
    await page.getByRole('link', { name: 'Settings' }).click()
    await page.getByRole('button', { name: 'App and alerts' }).click()
    await page.getByRole('button', { name: 'Install Invoicer' }).click()
  }
  expect(await page.evaluate(() => window.asked)).toBe(true)
  await expect(page.getByRole('button', { name: /^(Add it|Install Invoicer)$/ })).toHaveCount(0)
})

test.describe('on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1' })
  test('explains the Home Screen first', async ({ page }) => {
    await page.goto('/settings/app')
    await expect(page.getByText('only allow notifications from apps on the Home Screen')).toBeVisible()
    await expect(page.getByText('Add to Home Screen', { exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Turn on notifications' })).toHaveCount(0)
  })
})
