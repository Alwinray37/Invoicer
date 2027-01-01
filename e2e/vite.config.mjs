import { fileURLToPath } from 'node:url'
import { convexToJson, jsonToConvex } from 'convex/values'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Runs the real website and the real backend functions on this computer. Only
// signing in and the connection between the two are replaced (see ./mock).

const here = path => fileURLToPath(new URL(path, import.meta.url))

Object.assign(process.env, {
  CLERK_JWT_ISSUER_DOMAIN: 'https://test.clerk.accounts.dev',
  VITE_CONVEX_URL: 'https://example.convex.cloud',
  VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_placeholder',
  // Made for these tests. Nothing real uses it.
  VAPID_PUBLIC_KEY: 'BOLsBnmWEEIGJ5AZO-4jXNa_1SRhJAYRM4sKPeJyurvs4rgw8nLZKY7eOrwwp3IM7tfvxrjVTvtcpw4nrv5ApLs',
  VAPID_PRIVATE_KEY: 'not-a-key',
})

const backend = {
  name: 'backend-in-memory',
  configureServer(server) {
    const load = () => server.ssrLoadModule('/e2e/mock/server.ts')
    const who = request => /(?:^|; )account=([\w-]+)/.exec(request.headers.cookie ?? '')?.[1] ?? 'one'
    const answer = (response, body) => {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify(body))
    }
    server.middlewares.use('/__ids', async (request, response) => {
      const { account } = await load()
      answer(response, (await account(who(request))).ids)
    })
    server.middlewares.use('/__call', async (request, response) => {
      let body = ''
      for await (const part of request) body += part
      const { args, ...rest } = JSON.parse(body)
      try {
        const { call } = await load()
        const value = await call(who(request), { ...rest, args: jsonToConvex(args) })
        answer(response, { value: convexToJson(value ?? null) })
      } catch (error) {
        if (error.data === undefined) console.error(rest.name, error)
        answer(response, { error: error.data ?? error.message, expected: error.data !== undefined })
      }
    })
  },
}

export default defineConfig({
  root: here('..'),
  cacheDir: here('../node_modules/.vite-e2e'),
  plugins: [react(), backend],
  resolve: {
    alias: [
      { find: 'convex/react-clerk', replacement: here('./mock/convex-react.jsx') },
      { find: 'convex/react', replacement: here('./mock/convex-react.jsx') },
      { find: '@clerk/react', replacement: here('./mock/clerk.jsx') },
    ],
  },
  server: { port: 5199, strictPort: true, hmr: false, watch: null },
})
