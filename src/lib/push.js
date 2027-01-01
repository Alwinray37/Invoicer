import { worker } from './pwa'

export const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

const registration = async () => canPush() ? (await navigator.serviceWorker.getRegistration()) ?? null : null

/** This browser's subscription, or null. */
export const subscriptionHere = async () => (await registration())?.pushManager.getSubscription() ?? null

/** "Safari on iPhone". Only so the user can tell their devices apart. */
export function deviceName(agent = navigator.userAgent, touch = navigator.maxTouchPoints > 1) {
  const device = /iPhone/.test(agent) ? 'iPhone' : /iPad/.test(agent) || (/Mac/.test(agent) && touch) ? 'iPad'
    : /Android/.test(agent) ? 'Android' : /Mac/.test(agent) ? 'Mac' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : 'this device'
  const browser = /Edg/.test(agent) ? 'Edge' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Chrome|CriOS/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : 'Browser'
  return `${browser} on ${device}`
}

const toBytes = key => Uint8Array.from(atob(key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
const sameKey = (buffer, key) => {
  const [a, b] = [new Uint8Array(buffer ?? 0), toBytes(key)]
  return a.length === b.length && a.every((byte, i) => byte === b[i])
}

/** Asks the user, then signs this device up. Call it straight from a tap: iPhones insist. */
export async function turnOnHere(publicKey, addDevice) {
  const answer = await Notification.requestPermission()
  if (answer !== 'granted') {
    throw answer === 'denied'
      ? "Notifications are blocked for this site. Allow them in your browser's or phone's settings, then try again."
      : 'Notifications were not turned on.'
  }
  await worker()
  const { pushManager } = await navigator.serviceWorker.ready
  let subscription = await pushManager.getSubscription()
  // One made with an older key would never receive anything.
  if (subscription && !sameKey(subscription.options?.applicationServerKey, publicKey)) {
    await subscription.unsubscribe()
    subscription = null
  }
  subscription ??= await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) })
  const { endpoint, keys } = subscription.toJSON()
  await addDevice({ name: deviceName(), endpoint, p256dh: keys.p256dh, auth: keys.auth })
}

export async function turnOffHere(removeDevice) {
  const subscription = await subscriptionHere()
  if (!subscription) return
  // This device first, so it goes quiet even if the server can't be told. The
  // server forgets an address on its own once a message to it bounces.
  await subscription.unsubscribe()
  await removeDevice({ endpoint: subscription.endpoint })
}
