import { ConvexReactClient } from 'convex/react'

// Vite exposes env vars on import.meta.env. These must exist at build time.
const convexUrl = import.meta.env.VITE_CONVEX_URL
export const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY

if (!convexUrl || !clerkPublishableKey) {
  throw new Error(
    'Missing env vars. Run `npx convex dev` to set VITE_CONVEX_URL, add VITE_CLERK_PUBLISHABLE_KEY to .env.local, then restart the dev server.'
  )
}

// This single client instance is shared everywhere in the app.
export const convex = new ConvexReactClient(convexUrl)
