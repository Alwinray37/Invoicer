// Turns on notifications for a deployment:
//
//   npm run push:setup              # development
//   npm run push:setup -- --prod    # the live site
//
// It makes a key pair and sends it straight to Convex. The private key is never
// shown or saved here. Convex refuses if a different pair is already set, which
// matters: every device that signed up with the old one would stop hearing.
import { spawnSync } from 'node:child_process'
import { generateVAPIDKeys } from 'web-push'

const { publicKey, privateKey } = generateVAPIDKeys()
const { status } = spawnSync('npx', ['convex', 'env', 'set', ...process.argv.slice(2)], {
  input: `VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${privateKey}\n`,
  stdio: ['pipe', 'inherit', 'inherit'],
  shell: process.platform === 'win32',
})
console.log(status === 0
  ? '\nDone. Open Settings > App and alerts in Invoicer to turn notifications on.'
  : '\nNothing was changed. If keys are already set, notifications are already on for this deployment.')
process.exit(status ?? 1)
