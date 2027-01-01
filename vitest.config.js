import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['convex/**/*.test.ts', 'src/**/*.test.{js,jsx}'],
    environment: 'edge-runtime', // closest match to where Convex functions run
  },
})
