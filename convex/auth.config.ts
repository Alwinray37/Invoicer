import type { AuthConfig } from "convex/server";
import { env } from "./_generated/server";

// Tells Convex to trust sign-in tokens issued by our Clerk app.
export default {
  providers: [
    {
      domain: env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
} satisfies AuthConfig;
