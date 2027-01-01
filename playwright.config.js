import { defineConfig, devices } from '@playwright/test'

// `npm run e2e`. See e2e/vite.config.mjs for what these tests run against.
export default defineConfig({
  testDir: './e2e',
  outputDir: './node_modules/.e2e-results',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: { baseURL: 'http://localhost:5199', trace: 'on-first-retry' },
  projects: [
    { name: 'phone', testIgnore: ['**/desktop.spec.js', '**/built.spec.js'], use: { ...devices['iPhone 15'], defaultBrowserType: 'chromium' } },
    { name: 'desktop', testIgnore: ['**/phone.spec.js', '**/built.spec.js'], use: { ...devices['Desktop Chrome'], viewport: { width: 1360, height: 860 } } },
    { name: 'built', testMatch: '**/built.spec.js', use: { ...devices['Pixel 7'], baseURL: 'http://localhost:5198' } },
  ],
  webServer: [
    { command: 'npx vite --config e2e/vite.config.mjs', url: 'http://localhost:5199' },
    // The site exactly as it is deployed, with made-up keys.
    {
      command: 'npx vite build --outDir node_modules/.e2e-dist --logLevel warn && npx vite preview --base /Invoicer/ --outDir node_modules/.e2e-dist --port 5198 --strictPort',
      url: 'http://localhost:5198/Invoicer/',
      env: { VITE_CONVEX_URL: 'https://example.convex.cloud', VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_ZXhhbXBsZS5jbGVyay5hY2NvdW50cy5kZXYk' },
    },
  ],
})
