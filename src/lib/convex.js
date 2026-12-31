import { ConvexReactClient } from 'convex/react'
import { ConvexError } from 'convex/values'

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

// Convex hides unexpected server errors in production, so only messages we
// threw on purpose (ConvexError) are worth showing.
export function errorMessage(err) {
  return err instanceof ConvexError ? err.data : 'Something went wrong. Please try again.'
}
