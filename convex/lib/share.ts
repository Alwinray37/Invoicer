import { env } from "../_generated/server";

export const appUrl = () => (env.APP_URL || "https://alwinray37.github.io/Invoicer").replace(/\/+$/, "");

export const shareUrl = (token: string) => `${appUrl()}/view/${token}`;

/**
 * 244 random bits, so links can't be guessed. Call it from an action: random
 * values in a mutation come from a seed.
 */
export const newToken = () => (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
