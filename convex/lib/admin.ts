import { ConvexError } from "convex/values";
import type { Auth } from "convex/server";
import { env } from "../_generated/server";

/** The Clerk user id at the end of an owner (`tokenIdentifier`). */
export const userIdOf = (owner: string) => owner.slice(owner.lastIndexOf("|") + 1);

/**
 * The owner of another user's records. Built from the admin's own owner, because
 * both come from the same sign-in service. The address in the environment could
 * be written differently, and then nothing would match.
 */
export const ownerLike = (adminOwner: string, userId: string) =>
  adminOwner.slice(0, adminOwner.lastIndexOf("|") + 1) + userId;

/** ADMIN_ACCOUNTS lists Clerk user ids, separated by commas. Unset means nobody. */
export function isAdminId(userId: string) {
  const admins = (env.ADMIN_ACCOUNTS ?? "").split(",").map((id) => id.trim());
  return userId !== "" && admins.includes(userId);
}

export const isAdmin = (owner: string) => isAdminId(userIdOf(owner));

/**
 * Every public function in `convex/admin.ts` starts with this. Being an admin
 * opens those functions and nothing else: every other function still only
 * returns the caller's own records. Returns the admin's owner.
 */
export async function requireAdmin(ctx: { auth: Auth }) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new ConvexError("Please sign in again.");
  if (!isAdmin(identity.tokenIdentifier)) throw new ConvexError("This page is only for admins.");
  return identity.tokenIdentifier;
}
