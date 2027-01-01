import { useState } from 'react'
import { isApple, isInstalled, useInstall } from '../lib/pwa'
import { usePhone } from '../lib/usePhone'
import Icon from './Icon'
import { Mark } from './ui'

/** How to add the app by hand, for iPhones: they don't let a website ask. */
export function AppleSteps() {
  return (
    <ol className="flex flex-col gap-2 list-decimal pl-5">
      <li>Tap <strong className="font-semibold inline-flex items-baseline gap-1">Share <span className="self-center"><Icon name="share" size={17} /></span></strong> in the browser.</li>
      <li>Choose <strong className="font-semibold">Add to Home Screen</strong>, then <strong className="font-semibold">Add</strong>.</li>
      <li>Open Invoicer from its new icon and sign in.</li>
    </ol>
  )
}

const KEY = 'invoicer.install-later'

/** Offered once on phones. After "Not now", it's still in Settings. */
export default function InstallCard() {
  const install = useInstall()
  const phone = usePhone()
  const [hidden, setHidden] = useState(() => Boolean(localStorage.getItem(KEY)))
  const [steps, setSteps] = useState(false)
  if (!phone || hidden || isInstalled() || !(install || isApple())) return null
  return (
    <section className="card flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Mark size={44} />
        <div className="flex-1 min-w-0"><h2 className="font-body font-semibold text-[16px]">Put Invoicer on your Home Screen</h2><p className="text-sm text-muted">It opens full screen and can send you notifications.</p></div>
      </div>
      {steps && <AppleSteps />}
      <div className="flex gap-2">
        <button type="button" className="btn-secondary flex-1" onClick={() => { localStorage.setItem(KEY, '1'); setHidden(true) }}>{steps ? 'Done' : 'Not now'}</button>
        {!steps && <button type="button" className="btn-primary flex-1" onClick={install ?? (() => setSteps(true))}>{install ? 'Add it' : 'Show me how'}</button>}
      </div>
    </section>
  )
}
