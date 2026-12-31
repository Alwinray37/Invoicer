import { defineApp } from "convex/server";
import { v } from "convex/values";

// Declaring the variable here makes a deploy fail loudly if it has not been set.
const app = defineApp({
  env: {
    CLERK_JWT_ISSUER_DOMAIN: v.string(),
  },
});

export default app;
