import { ConvexError } from "convex/values";
import type { Auth } from "convex/server";
import { env } from "../_generated/server";

/** The Clerk user id at the end of an owner (`tokenIdentifier`). */
export const userIdOf = (owner: string) => owner.slice(owner.lastIndexOf("|") + 1);

/** The same format as `tokenIdentifier` on that user's sign-in token. */
export const ownerOf = (userId: string) => `${env.CLERK_JWT_ISSUER_DOMAIN}|${userId}`;

/** ADMIN_ACCOUNTS lists Clerk user ids, separated by commas. Unset means nobody. */
export function isAdminId(userId: string) {
  const admins = (env.ADMIN_ACCOUNTS ?? "").split(",").map((id) => id.trim());
  return userId !== "" && admins.includes(userId);
}

export const isAdmin = (owner: string) => isAdminId(userIdOf(owner));

/**
 * Every public function in `convex/admin.ts` starts with this. Being an admin
 * opens those functions and nothing else: every other function still only
 * returns the caller's own records.
 */
export async function requireAdmin(ctx: { auth: Auth }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Please sign in again.");
  if (!isAdmin(identity.tokenIdentifier)) throw new ConvexError("This page is only for admins.");
}
