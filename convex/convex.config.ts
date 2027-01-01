import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declaring the variable here makes a deploy fail loudly if it has not been set.
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),

    // Sending email from the app. Optional: without the first three, the
    // app offers the user's own mail app instead.
    RESEND_API_KEY: v.optional(v.string()),
    EMAIL_FROM: v.optional(v.string()), // an address on a domain verified in Resend
    EMAIL_ACCOUNTS: v.optional(v.string()), // Clerk user ids allowed to send, or "*"
    // Notifications on phones and computers. Optional: `npm run push:setup`
    // makes the pair and sets both. The private one must stay secret.
    VAPID_PUBLIC_KEY: v.optional(v.string()),
    VAPID_PRIVATE_KEY: v.optional(v.string()),
    // The admin page. Optional: without ADMIN_ACCOUNTS nobody can open it, and
    // without the key it can't list or invite people.
    ADMIN_ACCOUNTS: v.optional(v.string()), // Clerk user ids
    CLERK_SECRET_KEY: v.optional(v.string()),
    // Where the site lives, for links in emails. No trailing slash.
    APP_URL: v.optional(v.string()),
  },
});

export default app;
