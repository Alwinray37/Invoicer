import { useEffect, useState } from 'react'
import { useMutation, useQuery } from 'convex/react'
import { toast } from 'sonner'
import { api } from '../../convex/_generated/api'
import { AppleSteps } from '../components/InstallCard'
import SettingsNav from '../components/SettingsNav'
import { Check, FormError, PageHead, Spinner } from '../components/ui'
import { canPush, subscriptionHere, turnOffHere, turnOnHere } from '../lib/push'
import { isApple, isInstalled, useInstall } from '../lib/pwa'
import { useSave } from '../lib/useSave'

function Install() {
  const install = useInstall()
  return (
    <section className="card flex flex-col gap-3">
      <h2>On your Home Screen</h2>
      {isInstalled() ? <p>You're using the installed app.</p>
        : isApple() ? <><p>Add Invoicer to your Home Screen and it opens full screen, like any other app.</p><AppleSteps /></>
        : install ? <><p>Install Invoicer and it opens in its own window, like any other app.</p><button type="button" className="btn-primary self-start" onClick={install}>Install Invoicer</button></>
        : <p>To install it, open your browser's menu and choose “Install app” or “Add to Home Screen”. If you already have it, open it from its icon.</p>}
    </section>
  )
}

function Alerts() {
  const status = useQuery(api.push.status)
  const addDevice = useMutation(api.push.addDevice)
  const removeDevice = useMutation(api.push.removeDevice)
  const choose = useMutation(api.push.choose)
  const test = useMutation(api.push.test)
  const { busy, error, save } = useSave()
  const [here, setHere] = useState(undefined) // this device's address, null when it has none

  useEffect(() => {
    subscriptionHere().then(found => setHere(found?.endpoint ?? null), () => setHere(null))
  }, [])
  if (!status || here === undefined) return <section className="card"><Spinner /></section>

  const on = status.devices.some(device => device.endpoint === here)
  const others = status.devices.filter(device => device.endpoint !== here)
  const needsInstall = isApple() && !isInstalled()
  const pick = change => save(() => choose({ opened: status.opened, morning: status.morning, ...change }))

  return (
    <section className="card flex flex-col gap-4">
      <h2>Notifications</h2>
      {!status.public_key ? <p className="text-muted">Notifications haven't been switched on for this website yet. The README says how.</p>
        : needsInstall ? <p>iPhones and iPads only allow notifications from apps on the Home Screen. Add Invoicer there first, then turn them on here.</p>
        : !canPush() ? <p>This browser can't show notifications. Try Chrome, Edge, Firefox or Safari.</p>
        : on ? (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 basis-[200px]">Notifications are on for this device.</p>
            <button type="button" disabled={busy} className="btn-secondary" onClick={async () => (await save(() => test())) && toast('Test on its way')}>Send a test</button>
            <button type="button" disabled={busy} className="btn-secondary" onClick={() => save(async () => { await turnOffHere(removeDevice); setHere(null) })}>Turn off</button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 basis-[200px]">Hear about it on this device, even when Invoicer is closed.</p>
            <button
              type="button" disabled={busy} className="btn-primary"
              onClick={() => save(async () => {
                await turnOnHere(status.public_key, addDevice)
                setHere((await subscriptionHere())?.endpoint ?? null)
                toast('Notifications are on')
              })}
            >{busy ? 'Turning on…' : 'Turn on notifications'}</button>
          </div>
        )}
      <FormError>{error}</FormError>
      {status.devices.length > 0 && (
        <div>
          <Check label="A client opens an invoice or estimate" sub="The first time they look" checked={status.opened} onChange={e => pick({ opened: e.target.checked })} />
          <Check label="What needs doing today" sub="Each morning there is something: to-dos, and invoices due or overdue" checked={status.morning} onChange={e => pick({ morning: e.target.checked })} />
        </div>
      )}
      {others.length > 0 && (
        <div>
          <h3 className="font-semibold">Also on</h3>
          <ul>
            {others.map(device => (
              <li key={device._id} className="flex items-center justify-between gap-3 border-t border-border first:border-0 min-h-[44px]">
                {device.name}
                <button type="button" className="link text-sm" aria-label={`Remove ${device.name}`} onClick={() => save(() => removeDevice({ endpoint: device.endpoint }))}>Remove</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

export default function DevicePage() {
  return (
    <>
      <PageHead title="Settings" back={['Today', '/']} />
      <SettingsNav />
      <div className="grid gap-4 md:gap-5 xl:grid-cols-2 items-start"><Alerts /><Install /></div>
    </>
  )
}
